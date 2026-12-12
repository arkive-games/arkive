import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { prerenderedConfig, sitemapPaths } from "./prerender-lib.mjs"
import { checkConfig, probes, records, required, requireSnapshots } from "./snapshot-routes.mjs"
import { checkFirstHop, inspect } from "./snapshot-check.mjs"

// Every deployed site must be findable: a crawlable index.html carrying the
// brand, a robots.txt pointing at its sitemap, and a sitemap listing only pages
// that EdgeOne can actually serve. The deploy matrix is read rather than
// copied, so a newly deployed app is held to the same rules the day it ships.
const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), "..")
const DEPLOY = readFileSync(join(FRONTEND, "..", ".github", "workflows", "deploy.yml"), "utf8")

const SITES = [...DEPLOY.matchAll(/- app: (\S+)\s+project: \S+\s+domain: (\S+)/g)]
  .map(([, app, domain]) => ({ app, domain }))

const read = (app, file) => readFileSync(join(FRONTEND, "apps", app, file), "utf8")

describe("deployment regressions", () => {
  it("rejects a shell or redirect on shared code links without changing other deep links", () => {
    const app = "petit-planet"
    const config = prerenderedConfig(JSON.parse(read(app, "edgeone.json")), required[app])
    for (const source of ["/codes?*", "/codes/?*"]) {
      const rewrites = [{ source, destination: "/app-shell.html" }, ...config.rewrites]
      expect(() => checkConfig(app, { ...config, rewrites })).toThrow(/expected \/codes\/index.html/)
      const redirects = [{ source, destination: "/codes", statusCode: 301 }, ...config.redirects]
      expect(() => checkConfig(app, { ...config, redirects })).toThrow(/unexpected redirect/)
    }
    const paths = config.rewrites.filter(rule => rule.destination === "/codes/index.html")
    expect(paths.map(rule => rule.source).sort()).toEqual(["/codes", "/codes/?*", "/codes?*"])
  })

  it("requires a named PBZ item, not the loading page, toolbar or unrelated wiki links", () => {
    const url = "https://pbz.arkive.games/items"
    const inspectList = body => inspect(`<title>Items - Wiki</title><link rel="canonical" href="${url}">
      <script type="module" src="/assets/index-abc.js"></script>
      <div id="root"><h1>Items</h1><div>Search by name and filter by category</div>${body}</div>`,
      records.pbz["/items"], url)
    expect(() => inspectList("Loading...")).toThrow(/data-backed/)
    expect(() => inspectList('<a data-testid="wiki-tile" href="/enemies/1"><span>Enemy</span></a>')).toThrow(/data-backed/)
    expect(() => inspectList('<a data-testid="wiki-tile" href="/items/1"><span></span><span>Category</span></a>')).toThrow(/data-backed/)
    expect(inspectList('<a data-testid="wiki-tile" href="/items/1"><span>Stone</span></a>').title).toBe("Items - Wiki")
  })

  it("blocks a missing PBZ list while retaining dynamic detail links and reserving index.html", () => {
    expect(() => requireSnapshots("pbz", ["/changelog"])).toThrow(/Missing required snapshot/)
    const config = prerenderedConfig(JSON.parse(read("pbz", "edgeone.json")), required.pbz)
    expect(() => checkConfig("pbz", { ...config, redirects: config.redirects.filter(r => r.source !== "/items/index.html") })).toThrow(/301/)
    const wrongDetail = { source: "/items/Item_001", destination: "/items/index.html" }
    expect(() => checkConfig("pbz", { ...config, rewrites: [wrongDetail, ...config.rewrites] })).toThrow(/Item_001/)
  })

  it.each([["aion2", "/wiki"], ["gmzz", "/reforge"], ["petit-planet", "/codes"]])(
    "rejects a missing %s snapshot even if an SPA fallback exists",
    (app, route) => {
      const paths = sitemapPaths(read(app, "public/sitemap.xml")).filter(path => path !== route)
      expect(() => requireSnapshots(app, paths)).toThrow(/Missing required snapshot/)
      const config = JSON.parse(read(app, "edgeone.json"))
      expect(() => checkConfig(app, prerenderedConfig(config, paths))).toThrow()
      for (const suffix of ["*", "/*"]) {
        const broken = prerenderedConfig(config, [...paths, route])
        broken.rewrites.push({ source: route + suffix, destination: "/app-shell.html" })
        expect(() => checkConfig(app, broken)).toThrow(/shadowed/)
      }
    },
  )

  it("rejects a shell, wrong first hop and redirected canonical URL", () => {
    const url = "https://example.com/wiki/"
    const moved = new Response(null, { status: 301, headers: { location: "/" } })
    expect(() => checkFirstHop(new Response(""), url, "/wiki")).toThrow(/status/)
    expect(() => checkFirstHop(moved, url, "/wiki")).toThrow(/redirect/)
    expect(() => checkFirstHop(moved, url)).toThrow(/status/)
  })

  it("rejects the wrong canonical, generic title and a long placeholder without records", () => {
    const url = "https://example.com/wiki"
    const html = `<title>Wiki</title><link rel="canonical" href="${url}">
      <script type="module" src="/assets/index-abc.js"></script>
      <div id="root"><h1>Wiki</h1><a>Group name and item count</a></div>`
    expect(inspect(html, "a", url).title).toBe("Wiki")
    expect(() => inspect(html, "a", url + "/")).toThrow(/canonical/)
    expect(() => inspect(html.replace("Wiki", "Home"), "a", url)).toThrow(/Title/)
    expect(() => inspect(html, "article", url)).toThrow(/data-backed/)
  })
})

// EdgeOne serves `/` from index.html and every other client route only through
// an enumerated rewrite; `/x/*` covers anything nested under `/x/`.
function servable(path, sources) {
  if (path === "/") return true
  return sources.some((source) =>
    source === path || (source.endsWith("/*") && path.startsWith(source.slice(0, -1))))
}

describe("search engine discovery", () => {
  it("finds the deployed sites", () => {
    expect(SITES.map(({ app }) => app).sort()).toEqual(Object.keys(required).sort())
    expect(SITES.map((site) => site.app)).toContain("meta")
    expect(SITES).toContainEqual({ app: "oss", domain: "oss.arkive.games" })
    expect(SITES.length).toBeGreaterThan(1)
  })

  for (const { app, domain } of SITES) {
    describe(app, () => {
      it("has an indexable, branded index.html", () => {
        const html = read(app, "index.html")
        expect(html).not.toMatch(/name="robots"[^>]*noindex/)
        expect(html).toMatch(/<title>[^<]*藏舟[^<]*<\/title>/)
        expect(html).toMatch(/<meta name="description"/)
      })

      it("points robots.txt at its own sitemap", () => {
        const robots = read(app, "public/robots.txt")
        expect(robots).toContain(`Sitemap: https://${domain}/sitemap.xml`)
        expect(robots).not.toMatch(/^Disallow:\s*\/\s*$/m)
      })

      it("lists only servable pages on its own host", () => {
        const sources = JSON.parse(read(app, "edgeone.json")).rewrites?.map((rule) => rule.source) ?? []
        const locs = [...read(app, "public/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc)
        expect(locs).toContain(`https://${domain}/`)
        for (const loc of locs) {
          const url = new URL(loc)
          expect(url.host).toBe(domain)
          expect(servable(url.pathname, sources), loc).toBe(true)
        }
      })

      // The deploy prerenders every sitemap page and gives each its own rewrite;
      // EdgeOne rejects the whole config once that pushes it past its limit.
      it("serves required snapshots, redirects and SPA routes within the rewrite limit", () => {
        const config = JSON.parse(read(app, "edgeone.json"))
        const paths = sitemapPaths(read(app, "public/sitemap.xml"))
        requireSnapshots(app, paths)
        checkConfig(app, prerenderedConfig(config, paths))
        checkConfig(app, prerenderedConfig(config, required[app]))
        expect(probes(app).every(({ path }) => !path.includes("#"))).toBe(true)
      })

      // A prerendered page arrives with #root already filled, so an app that
      // only mounts into an empty root never boots and is left as dead HTML.
      it("mounts over a prerendered root", () => {
        expect(read(app, "src/main.tsx")).not.toMatch(/if\s*\(\s*!\s*\w+\.innerHTML\s*\)/)
      })
    })
  }

  it("ships complete brand and guide SEO metadata for petit-planet and meta", () => {
    const ppHtml = read("petit-planet", "index.html")
    expect(ppHtml).toContain("星布谷地")
    expect(ppHtml).toContain("藏舟攻略")
    expect(ppHtml).toMatch(/<meta name="keywords"/)
    expect(ppHtml).toMatch(/<meta property="og:description"/)
    expect(ppHtml).toMatch(/<meta property="og:url" content="https:\/\/petit-planet\.arkive\.games\/"/)
    expect(ppHtml).toMatch(/<meta property="og:image" content="https:\/\/petit-planet\.arkive\.games\/assets\/store-icon\/game-icon\.jpg"/)
    expect(ppHtml).toMatch(/<meta name="twitter:card" content="summary"/)
    expect(ppHtml).toMatch(/<link rel="canonical" href="https:\/\/petit-planet\.arkive\.games\/"/)
    const ppLdMatch = ppHtml.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)
    expect(ppLdMatch).not.toBeNull()
    const ppLd = JSON.parse(ppLdMatch[1])
    const ppWebsite = ppLd["@graph"].find((node) => node["@type"] === "WebSite")
    expect(ppWebsite.url).toBe("https://petit-planet.arkive.games/")
    expect(ppWebsite.alternateName).toEqual(expect.arrayContaining(["星布谷地藏舟攻略", "藏舟攻略", "Petit Planet Guide", "Petit Planet Wiki"]))

    const ppPaths = sitemapPaths(read("petit-planet", "public/sitemap.xml"))
    expect(ppPaths).toEqual(expect.arrayContaining([
      "/",
      "/recipes",
      "/plants",
      "/plants/crop",
      "/plants/flowers",
      "/plants/scenery",
      "/plants/forage",
      "/creatures",
      "/creatures/water",
      "/creatures/land",
      "/creatures/coast",
      "/codes",
      "/changelog",
    ]))

    const metaHtml = read("meta", "index.html")
    expect(metaHtml).toContain("藏舟攻略")
    expect(metaHtml).toContain("星布谷地")
    expect(metaHtml).toMatch(/<meta name="keywords"/)
    expect(metaHtml).toMatch(/<meta name="baidu-site-verification" content="codeva-8DT7tLqTLq"/)
    const metaLdMatch = metaHtml.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)
    expect(metaLdMatch).not.toBeNull()
    const metaLd = JSON.parse(metaLdMatch[1])
    const metaWebsite = metaLd["@graph"].find((node) => node["@type"] === "WebSite")
    expect(metaWebsite.hasPart.some((part) => part.url === "https://petit-planet.arkive.games/")).toBe(true)
  })
})
