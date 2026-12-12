# Product Structure

Goal: quick information lookup and tool use. Shared visual identity is owned by
[visual foundations](visual-direction.md); game artwork and schemas may differ.

| Surface | User task and boundary |
| --- | --- |
| Homepage | Curated discovery; preserve its existing composition and direct destinations |
| All Games | Complete live-game directory, independent of homepage promotion |
| Game space | Reach its content through hierarchical navigation; homepage is optional and entry may open a map |
| Game homepage | When present, expose the same parents, children, names and targets as navigation |
| Tool Library | Complete tool directory, including tools without an Arkive game page and general utilities |
| Encyclopedia | Structured category lookup; presentation follows the game's data |
| Map / tool | Spatial exploration / focused task completion |
| Community | Player discussion; detailed forum work deferred |

## Content registration

| Addition | Required placement |
| --- | --- |
| New game | Register for launch in All Games and game navigation; keep announcements hidden under the site visibility rule |
| Game content | Appropriate navigation parent, plus matching homepage branch if present |
| Game tool with a game entry | The same game surfaces plus Tool Library |
| Tool for a game without an entry | Tool Library, with association/types and Other membership |
| Unassociated utility | Tool Library under Other |

Use shared content definitions for navigation/homepage parity. Do not create a
homepage just to add content. Inventories remain expandable; an encyclopedia
child is not automatically a separate tool. Carousel, shelf and selected-tool
promotion are independent editorial decisions, never automatic registration.

See [catalogs](catalogs.md) for membership/targets and [portal](portal.md) for
curation. Current game/tool counts belong only in [dated evidence](evidence.md).

## New game and new tool launch checklist

Choose the host before registering a destination. An existing branch or tool
inherits its host; it needs neither a new domain nor an empty homepage.

| Hosting model | Required evidence |
| --- | --- |
| Standalone domain, external data and resources | Check approved project and HTTPS, nonempty data/resource bases, CORS, matching versions, stable IDs, locale joins, tiles and icons. |
| Standalone domain, bundled content | Check build root, static assets, indexable snapshots, legacy links and redirect targets; do not require external artifact hosts. |
| Portal-native view or hash | Register the exact adopted portal route, back behavior and pageview. Verify the navigation locale and any declared content-language notice. Hash fragments have no server rewrite. |
| Independent build mounted under the portal | Before enabling, prove build base, copy step, mount ownership, nested entry, assets and back links under the prefix. A test branch alone does not deploy a mount. |

Keep announcements hidden everywhere per the [site visibility rule](../ARKIVE_SITE_SPEC.yaml).
For an approved directory-only or external listing, document its exact owner,
URL and task endpoint before adding an explicit contract; do not infer exemption
from a nonempty URL. For migrations test the old address and the final target.

1. Register backend game keys in the migration and Go registry together. Verify
   the HTTP schema, regenerate OpenAPI and the API client, then consume its
   `GameId` in the portal. Never patch generated types. Follow the
   [backend-first release order](../backend-capability-handoff.md).
2. Keep `comingSoon` hidden and without a public link. Build and verify on an
   isolated preview first. Provision and verify the target artifacts and HTTPS
   independently before enabling discovery. If staging cannot serve the final
   target, stop for an approved separate prelaunch deployment; do not silently
   add a hidden site to the public matrix or expose an unready card.
3. Once verified, land the explicitly approved public deployment ownership and
   visible card together. CI checks both directions. Recheck the frozen build
   and, separately after release, the official domain: homepage to All Games,
   search by localized name, open the correct site and section, reach a real
   detail or complete a core task, then return and verify restored state. Test
   both locales and viewports in [visual acceptance](visual-regression.md).
   Check a carousel only if promoted. Production review is read-only.
4. For new routes record one pageview on adopted SPA entry and one on back,
   none for duplicate resolution or rejected navigation. Full document loads
   use the vendor entry view. Exercise the changed route in the browser check.

**Desktop navigation, including portal-hosted game routes:** Follow the
[game identity rule](../ARKIVE_SITE_SPEC.yaml) and the
[Palworld TopNav implementation](../../frontend/apps/palworld/src/components/TopNav.tsx).
Use the shared `ArkiveMapTopBar` with both the localized game name and the
game icon. This applies equally to a standalone game app and a game inside
the portal (such as Glimmith); the portal homepage itself has no game chip.
Before launch, run `pnpm check:game-navigation` from `frontend/` after building
the apps and installing Playwright Chromium. PR CI checks each open entry in
the site registry, using local builds and synthetic external data; this does not verify live content.

| Surface | Required wiring and verification |
| --- | --- |
| New game app (`frontend/apps/<game>`) | Add a fixed Vite port, dev/build/lint scripts, game history, portal `SiteCard` and `GAME_LOGOS`, and the Project board option. Validate discovery with `node scripts/app-inventory.mjs`. Use shared shell, mobile header/menu, theme and dark variant, account, footer or map About, and state records (`pnpm memory:keys`). Initialize analytics and declare `VITE_TOY` (`pnpm check:analytics`). Provide branded metadata, robots and sitemap. Follow the route rules in [AGENTS.md](../../AGENTS.md) for host config and direct entry. |
| New tool or calculator | 1. Place under the game's navigation and game homepage (if the game has one), using shared content definitions.<br>2. Register in `frontend/apps/meta/src/toolCatalog.ts` with accurate game association, game types, and `Other` membership when applicable (editorial `HOME_TOOL_IDS` promotion is separate).<br>3. Choose persistence contract in [State memory](../ARKIVE_STATE_MEMORY_SPEC.yaml): automatic device draft for stateless calculators, or [explicit save/leave guard](tool-saving.md) for scheme editors; run `pnpm memory:keys`.<br>4. Update host rules and sitemap in the same commit where required by route intent. |
| New encyclopedia category | 1. Register in the game's shared navigation/directory inventory and `frontend/apps/meta/src/featureCatalog.ts` if exposed at portal level.<br>2. Reuse `ArkiveEncyclopediaWorkspace`, `CatalogSearchInput`, shared facet popovers, and `space-4` filter-to-content rhythm; omit `Showing N records` result-total rows and attach `data-pagination-anchor` to the persistent results wrapper when paginated.<br>3. Check host rules and sitemap together for indexable routes. |
