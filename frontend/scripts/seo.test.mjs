import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { JSDOM } from "jsdom"
import { describe, expect, it } from "vitest"
import { prerenderedConfig, sitemapPaths } from "./prerender-lib.mjs"
import { checkConfig, probes, records, required, requireSnapshots } from "./snapshot-routes.mjs"
import { checkFirstHop, inspect } from "./snapshot-check.mjs"
import { indexPolicy, linkedPages, linkMissingEntries, readIndex, sites as SITES, withCanonicals, writeIndex } from "./search-index.mjs"

// Every deployed site must be findable: a crawlable index.html carrying the
// brand, a robots.txt pointing at its sitemap, and a sitemap listing only pages
// that EdgeOne can actually serve. The deploy matrix is read rather than
// copied, so a newly deployed app is held to the same rules the day it ships.
const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), "..")

const read = (app, file) => readFileSync(join(FRONTEND, "apps", app, file), "utf8")

describe("public search index", () => {
  const config = JSON.parse(read("pbz", "edgeone.json"))
  const policy = indexPolicy("pbz", read("pbz", "public/robots.txt"), config)
  it("updates the canonical on same-document navigation without promoting private or query URLs", () => {
    const origin = policy.origin
    const shell = '<head><link rel="canonical" href="' + origin + '/items"></head><body></body>'
    const html = withCanonicals(shell, "pbz", origin, ["/", "/items", "/items/Stone"])
    const { window } = new JSDOM(html, {
      url: origin + "/items",
      runScripts: "dangerously",
      beforeParse(window) { window.navigation = new window.EventTarget() },
    })
    try {
      const links = () => [...window.document.querySelectorAll('link[rel="canonical"]')].map(link => link.href)
      const old = window.document.querySelector("link")
      window.history.pushState({}, "", "/items/Stone?lng=en-US")
      window.navigation.dispatchEvent(new window.Event("currententrychange"))
      old.remove()
      expect(links()).toEqual([origin + "/items/Stone"])
      window.history.pushState({}, "", "/user")
      window.navigation.dispatchEvent(new window.Event("currententrychange"))
      expect(links()).toEqual([])
      window.history.replaceState({}, "", "/items")
      window.dispatchEvent(new window.Event("popstate"))
      expect(links()).toEqual([origin + "/items"])
    } finally {
      window.close()
    }
    for (const app of ["meta", "petit-planet"]) expect(withCanonicals(shell, app, origin, [])).toBe(shell)
  })

  it("outputs only successful snapshots, without invented dates or aliases", () => {
    const paths = ["/", "/items", "/items/Stone"]
    const xml = writeIndex(paths, policy)
    expect(readIndex(xml, policy)).toEqual(paths)
    expect(xml).not.toMatch(/lastmod|medicines/)
    expect(() => writeIndex([...paths, "/items"], policy)).toThrow()
    expect(() => readIndex(xml.replace("pbz.", "data-pbz."), policy)).toThrow()
    for (const path of ["/items/", "/items/index.html", "/items?filter=a", "/items#list", "/user", "/items/../items"]) {
      expect(() => writeIndex(["/", path], policy), path).toThrow()
    }
  })

  it("respects existing exclusions, exact redirects and deployment shell probes", () => {
    const robots = read("pbz", "public/robots.txt") + "\nDisallow: /items/Hidden"
    const rules = { ...config, redirects: [...config.redirects, { source: "/items/Old", destination: "/items" }] }
    const blocked = indexPolicy("pbz", robots, rules)
    const pages = [
      { route: "/items", links: ["/items/Old", "/items/Hidden", "/items/Item_001", "/items/Stone", "/items/Stone", "/items/Fake?lng=en", "/items/sub/id", "/weapons/Other", "https://example.com/"] },
      { route: "/weapons", links: ["/weapons/Sword"] },
    ]
    expect(linkedPages("pbz", pages, ["/", "/items", "/weapons"], blocked, rules)).toEqual(["/items/Stone", "/weapons/Sword"])
    const gmzz = JSON.parse(read("gmzz", "edgeone.json"))
    const publicTools = indexPolicy("gmzz", read("gmzz", "public/robots.txt"), gmzz)
    expect(publicTools.allowed("/score")).toBe(true)
    for (const route of ["/score/c/draft", "/tools/build/c/draft"]) expect(publicTools.allowed(route)).toBe(false)
  })

  it("takes AION2 IDs only from a matching group and leaves required SPA probes alone", () => {
    const rules = JSON.parse(read("aion2", "edgeone.json"))
    const wiki = indexPolicy("aion2", read("aion2", "public/robots.txt"), rules)
    const pages = [
      { route: "/wiki", links: ["/wiki/item", "/wiki/item/material", "/wiki/item/42"] },
      { route: "/wiki/item/material", links: ["/wiki/item/1", "/wiki/item/42", "/wiki/quest/99", "/wiki/item/42#other"] },
    ]
    expect(linkedPages("aion2", pages, ["/", "/wiki"], wiki, rules)).toEqual(["/wiki/item/material", "/wiki/item/42"])
  })

  it("shares the remaining EdgeOne budget across catalogs in stable order", () => {
    const pages = ["items", "enemies"].map(name => ({
      route: "/" + name,
      links: Array.from({ length: 100 }, (_, id) => "/" + name + "/" + id),
    }))
    const seeds = ["/", "/items", "/enemies"]
    const paths = linkedPages("pbz", pages, seeds, policy, config)
    expect(paths.slice(0, 4)).toEqual(["/items/0", "/enemies/0", "/items/1", "/enemies/1"])
    expect(prerenderedConfig(config, [...seeds, ...paths]).rewrites).toHaveLength(100)
  })

  it("links every published game without duplicating existing links or injecting markup", () => {
    const home = { route: "/", rootHtml: "", links: ["https://pbz.arkive.games"] }
    linkMissingEntries("meta", [home])
    expect(home.rootHtml).not.toContain("pbz.arkive.games")
    for (const { app, domain } of SITES.filter(site => !["meta", "pbz"].includes(site.app))) {
      expect(home.rootHtml, app).toContain('href="https://' + domain + '/"')
    }
    linkMissingEntries("pbz", [home, { route: "/items", links: [], heading: "<img>" }])
    expect(home.rootHtml).toContain('href="/items">&lt;img&gt;</a>')
  })
})

const reviewed = JSON.parse(readFileSync(join(FRONTEND, "scripts", "snapshot-zh-CN.json"), "utf8"))
function snapshot(url, body) {
  const { title, description, heading } = reviewed[url]
  return `<title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${url}">
    <script type="module" src="/assets/index-abc.js"></script>
    <div id="root">${heading ? `<h1>${heading}</h1>` : ""}<main>${body}</main></div>`
}

describe("deployment regressions", () => {
  it("requires a selectable Pal even when the optional simulator has rendered its picker", () => {
    const route = "/stat-simulator"
    const selector = records.palworld[route]
    const { window } = new JSDOM('<main><h1>Stat Simulator</h1><div role="status"></div></main>')
    try {
      const main = window.document.querySelector("main")
      expect(main.querySelector(selector)).toBeNull()
      main.lastElementChild.outerHTML = '<button data-testid="sim-pal-picker" role="combobox">Choose a Pal</button>'
      expect(main.querySelector(selector)).toBeNull()
      main.lastElementChild.dataset.hasOptions = "false"
      expect(main.querySelector(selector)).toBeNull()
      main.lastElementChild.dataset.hasOptions = "true"
      expect(main.querySelector(selector)?.textContent).toBe("Choose a Pal")
      main.lastElementChild.outerHTML = '<div>Failed to load map data</div>'
      expect(main.querySelector(selector)).toBeNull()
      expect(() => requireSnapshots("palworld", ["/", "/breeding"])).not.toThrow()
    } finally {
      window.close()
    }
  })

  it("waits for the complete RO3 skill path without making it a required snapshot", () => {
    const selector = records.ro3["/skills"]
    const { window } = new JSDOM('<main><div class="profession-wiki"><ol><li>Loading</li></ol></div></main>')
    try {
      const list = window.document.querySelector("ol")
      expect(list.matches(selector)).toBe(false)
      list.dataset.skillsReady = "false"
      expect(list.matches(selector)).toBe(false)
      list.textContent = "Skill descriptions"
      list.dataset.skillsReady = "true"
      expect(list.matches(selector)).toBe(true)
      expect(() => requireSnapshots("ro3", ["/changelog", "/builds"])).not.toThrow()
    } finally {
      window.close()
    }
  })

  it("requires both RO3 snapshots and distinguishes the build manual from shared links", () => {
    expect(() => requireSnapshots("ro3", ["/changelog"])).toThrow(/builds/)
    expect(() => requireSnapshots("ro3", ["/builds"])).toThrow(/changelog/)
    const config = prerenderedConfig(JSON.parse(read("ro3", "edgeone.json")), required.ro3)
    expect(() => checkConfig("ro3", config)).not.toThrow()
    const rewrites = [{ source: "/builds", destination: "/app-shell.html" }, ...config.rewrites]
    expect(() => checkConfig("ro3", { ...config, rewrites })).toThrow(/builds/)
  })

  it("rejects session faults and private content in a neutral RO3 manual", () => {
    const copy = JSON.parse(read("ro3", "src/locales/zh-CN.json"))
    const { cloud, manual: m } = copy.builds
    const buttons = names => names.map((name, i) => `<button class="${i ? "" : "on"}">${name}</button>`).join("")
    const jobs = ["swordman", "magician", "archer", "acolyte", "thief", "merchant"]
    const url = "https://ro3.arkive.games/builds"
    const html = snapshot(url, `<button data-testid="account-loading" disabled></button>
      <div class="ro3-bm"><div class="bm-track sm">${buttons([m.rec, m.mine, m.fav])}</div>
      <div class="bm-controls"><div class="bm-track cls">${buttons([m.all, ...jobs.map(id => copy.wiki.professions.stages[id])])}</div>
      ${buttons([m.allJobs, m.newBuild])}<label class="bm-search"><input placeholder="${m.searchPlaceholder}" aria-label="${m.searchPlaceholder}"></label></div>
      <p role="status" class="bm-note">${cloud.loading}</p></div>`)
    expect(inspect(html, undefined, url).title).toBe(reviewed[url].title)
    for (const extra of [`<div role="alert">${cloud.unauthorized}</div>`, `<button>${cloud.retry}</button>`, "<article>Player draft</article>"]) {
      expect(() => inspect(html.replace('class="ro3-bm">', 'class="ro3-bm">' + extra), undefined, url)).toThrow()
    }
    expect(() => inspect(html.replace("bm-search", "other"), undefined, url)).toThrow()
    expect(() => inspect(html.replace("<input", '<input value="private"'), undefined, url)).toThrow()
  })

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
    const inspectList = body => inspect(snapshot(url, `<div>Search by name and filter by category</div>${body}`),
      records.pbz["/items"], url)
    expect(() => inspectList("Loading...")).toThrow(/data-backed/)
    expect(() => inspectList('<a data-testid="wiki-tile" href="/enemies/1"><span>Enemy</span></a>')).toThrow(/data-backed/)
    expect(() => inspectList('<a data-testid="wiki-tile" href="/items/1"><span></span><span>Category</span></a>')).toThrow(/data-backed/)
    expect(inspectList('<a data-testid="wiki-tile" href="/items/1"><span>Stone</span></a>').title).toBe(reviewed[url].title)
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

  it.each(Object.entries(reviewed))("rejects error text in place of records at %s", (url, page) => {
    const route = new URL(url).pathname
    expect(required[page.app]).toContain(route)
    expect(records[page.app][route]).toBeTruthy()
    const html = snapshot(url, "Unable to load the version history. Please try again later.")
    expect(() => inspect(html, undefined, url)).toThrow(/data-backed|submission/)
  })

  it("rejects stale history even when the page contains a release-shaped record", () => {
    const url = "https://petit-planet.arkive.games/changelog"
    const html = snapshot(url, '<li data-testid="changelog-entry" data-version="0.0.0"><ul><li>Old release notes</li></ul></li>')
    expect(() => inspect(html, undefined, url)).toThrow(/release version/)
  })

  it("checks metadata against the route and rejects account state independently of a build", () => {
    const url = "https://petit-planet.arkive.games/codes"
    const html = snapshot(url, `<div data-testid="codes-grid"><article data-code="SAMPLE"><code>SAMPLE</code>
      <button disabled aria-pressed="false" data-testid="code-owned-SAMPLE">Collected</button></article>
      <button disabled data-testid="code-submit-card">Submit a code</button></div>`)
    const validate = source => inspect(source, records["petit-planet"]["/codes"], url)
    expect(validate(html).title).toBe(reviewed[url].title)
    expect(() => validate(html.replace(url, url + "/"))).toThrow(/canonical/)
    expect(() => validate(html.replace(/<title>.*?<\/title>/, "<title>Recipes</title>")
      .replace(/<h1>.*?<\/h1>/, "<h1>Recipes</h1>"))).toThrow(/Title/)
    expect(() => validate(html.replace(/<h1>.*?<\/h1>/, "<h1>Recipes</h1>"))).toThrow(/heading/)
    expect(() => validate(html.replace(reviewed[url].description, "Wrong page"))).toThrow(/description/)
    for (const id of ["account-menu", "collection-auth-retry", "collection-auth-unknown", "collection-sync-error"]) {
      expect(() => validate(html.replace("<main>", `<main><button data-testid="${id}">Retry</button>`))).toThrow(/account state/)
    }
    expect(() => validate(html.replace('aria-pressed="false"', 'aria-pressed="true"'))).toThrow(/collection stamp/)
    expect(() => validate(html.replace("disabled ", ""))).toThrow(/collection stamp/)
    expect(() => validate(html.replace("disabled data-testid", "data-testid"))).toThrow(/submission/)
    expect(inspect('<script type="module" src="/assets/entry.js"></script><div id="root"></div>')).toEqual({ entry: "/assets/entry.js" })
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
    const urls = SITES.flatMap(({ app, domain }) => required[app].map(route => `https://${domain}${route}`))
    expect(Object.keys(reviewed).sort()).toEqual(urls.sort())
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
        const config = JSON.parse(read(app, "edgeone.json"))
        const sources = config.rewrites?.map((rule) => rule.source) ?? []
        const policy = indexPolicy(app, read(app, "public/robots.txt"), config)
        expect(readIndex(read(app, "public/sitemap.xml"), policy)).toContain("/")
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
