# NSH migration progress

Follow the [migration gates](superpowers/plans/2026-12-28-nsh-migration.md) in order. The first desktop React control is reproducible. React is the shipping application and rollback path. No NSH target has passed a route.

## Reference and inventory — 2026-12-28

- React reference: `41da73b779dfd9855ef796f043aa6478b7495ff3`. The draft plan commit `50e5d37ff5f41c567eb4968678e83ff631dfa70d` changes documentation only.
- [Coverage](../frontend/scripts/nsh-parity/coverage.json) includes ten deployed hosts and the separate Glimmith hash inside Meta. STS2 and Lost Ark are unpublished. From `frontend/`, run `node scripts/nsh-parity/inventory.mjs` to expand the route-by-target matrix. Each route starts unported. Record changes in `progress` by domain plus path and target, with evidence here. Legacy entries are retained for recovery and direct-entry tests.
- Run `pnpm exec vitest run scripts/nsh-parity scripts/deployed-game-directory.test.mjs --maxWorkers=2` to check publication, local and production cards, catalog classifications, menus, routers, sitemaps and edge sources. The inventory does not prove that a link works on the deployed host.
- Local arm64 macOS, Node 26.9.0, pnpm 11.20.0 frozen install, Playwright 1.62.1 Chromium 151.0.7922.34. Use the fixed Meta, AION2 and Palworld dev ports. With no sibling artifact repositories, set each game's `VITE_DATA_BASE_URL` and `VITE_RESOURCE_BASE_URL` from its deployment row. Do not point the portal at production apps.
- First `pnpm ui:verify --routes`: 22/29. Missing local dialog baseline left the overlay open during subsequent gallery checks. With no prior baselines, `pnpm ui:verify --update-baseline --routes` recorded React candidates, then `pnpm ui:verify --routes` passed 29/29. All seven gallery PNGs were byte-identical between runs. Visual inspection covered both themes and sizes, dialog, hover and focus. This is local evidence only; human baseline approval remains separate. The portal and map captures used live imagery and are not pixel references.

## Pilot replay

The [case manifest](../frontend/scripts/nsh-parity/cases.json) pins the expectations file by SHA-256. It covers guest catalog idle, search focus, filtering to Palworld and opening MainWorld from the real card in zh-CN light at 1440 x 1000 and en-US dark at 1280 x 900. Both are Chromium at 1x on macOS. The card goes directly to the map; the catalog has no intermediate detail sheet. Use an actual detail surface for the sheet control.

1. From `frontend/`, start `pnpm dev:meta` and `VITE_DATA_BASE_URL=https://data-palworld.arkive.games VITE_RESOURCE_BASE_URL=https://resource-palworld.arkive.games pnpm dev:palworld` in separate terminals. Check that the fixed ports serve the reference checkout.
2. Use `node scripts/nsh-parity/react.mjs` with the matching QA bundle in `output/playwright/nsh-parity/<react-sha>/v3/` at repository root. The bundle contains per-profile response indexes and hashed blobs, and `react/expectations.json` with image hashes, text lines, rectangles, transitions, camera, layer IDs, font and fixture hashes. Captures, diffs and replay reports stay outside Git. A fresh machine needs this bundle or a separately reviewed reference.
3. Only for a new React candidate, use `node scripts/nsh-parity/react.mjs --record-react` with an unused version. Review the data, images and geometry before pinning the resulting digest. Do not record against NSH. The script refuses to overwrite an existing reference. A changed digest requires explicit review.

Two fresh replays matched all eight images with zero exact differences. The component gallery is independent. Before capture, wait for the footer's resize observer after filtering and force a full catalog repaint at the requested viewport after image decoding. Otherwise the ship can be on the wrong side or corners can vary with image arrival order. No pixels are masked or rescaled. The focused suite passed 40 checks, including the displaced icon, changed CJK wrap, missing tile, stale fixture, viewport and threshold cases.

The frontend regression suite passed 2,512 tests across 230 files with `NODE_OPTIONS=--no-experimental-webstorage pnpm test --maxWorkers=2`. Without that option on Node 26.9.0, 38 tests failed across three files with a `localStorage` warning. CI uses Node 22.

### Responsive catalog reference

With the Meta dev server running, `node scripts/nsh-parity/react.mjs --catalog` replays a separate `catalog-v1` bundle alongside `v3`. The original six desktop catalog images are byte-identical between the two bundles. Two independent runs reproduced all 40 catalog captures with zero changed pixels. The focused inventory, directory and comparator suite passed 40 tests.

The catalog control adds 767 and 768 x 900 and simulated touch at 320 x 844, 390 x 844, 430 x 932 and 844 x 390. Each profile visits the portal link, focuses search, filters to Palworld, opens the guest bookmark dialog and dismisses it. React focuses Close on opening. Escape or tapping Close preserves the query, returns focus to the page body and leaves the bookmark unselected. This is guest UI evidence only. It does not exercise login, keyboard composition or a physical touchscreen.

## Phase 1: Rust catalog pilot

The first shared slice is in `frontend/nsh/`: a localized Palworld record, the original artwork, light and dark colors, a search field and reactive filtering. The complete controls, card interactions, favorites, full catalog, navigation, responsive behavior and detail sheet are outstanding. Keep the route unported.

Use Rust 1.97.0 and `wasm32-unknown-unknown` from the toolchain file. In `frontend/nsh/`, run:

```sh
rustup component add llvm-tools-preview
rustup run 1.97.0 cargo install --git https://github.com/longbridge/nsh --rev d1a1ba79ab332b86a97fa5d666817e0b004bcef0 --locked nsh-cli --root .nsh/toolchain
rustup run 1.97.0 cargo install wasm-bindgen-cli --version 0.2.131 --locked --root .nsh/toolchain
export PATH="$PWD/.nsh/toolchain/bin:$(rustc --print sysroot)/lib/rustlib/$(rustc -vV | sed -n 's/^host: //p')/bin:$PATH"
nsh --version
cargo test --locked
nsh package --target web
node package-web.mjs
nsh package --target miniprogram --out dist
node miniprogram/adapt.mjs
node ../scripts/nsh-parity/miniprogram-smoke.mjs
```

On a Mac with Homebrew Rust ahead of rustup, put the directory containing `rustup which rustc` first before invoking `rustc` or packaging. The web build needs `llvm-ar` from the LLVM tools. `nsh --version` must identify `0.6.0 (d1a1ba7)`. The extension at `4818282b7ea42bb5611f1678e175d15293f82438` has an older lockfile referencing `f1a9efd4`, which rejected the extension as a UI module. The pinned NSH commit fixes platform detection. The generated Mini Program runner used the same checkout for core and engine. Arkive must own any required extension changes; a long-term maintainer has not been confirmed.

- Two Rust tests passed for the desktop card tracks and localized search. The 7.8 MB web output opened in local Chromium. From `frontend/`, `node scripts/nsh-parity/web-smoke.mjs` checks artwork decoding, the rendered title face and search recovery in both desktop profiles. Add `--compare` for the blocking screen and card pixel checks against React.
- Web parity **fails**. Stock NSH rounded the 1440 cover to 233 x 175, with 8.05% and 8.12% over tolerance on the two cards. `node package-web.mjs` packages a web variant from the locked Git tree in `.nsh/fractional-web`, preserving fractional frame edges in WASM without changing device scale or editing the Cargo checkout. Run it after the stock CLI test because both commands write the same web output.
- Fractional web build with React's font adjustment, smoothing and line boxes: 2.55% screen and 0.191% card over tolerance in zh-CN light; 6.47% screen and 0.156% card in en-US dark. Both covers and icons have identical rectangles to React. Both icons, titles and summaries match exactly, including label line positions. The covers differ by at most three channel levels on 80 and 94 pixels respectively. The missing bookmark accounts for 125 pixels over tolerance in each card. React opens the sign-in dialog when a guest selects this action. Keep the 0.1% limit and check native platforms separately. The web variant uses DOM measurement for the adjusted type; profile long lists before expanding this approach.
- `node scripts/nsh-parity/web-smoke.mjs --catalog --compare` checks the filtered Rust pilot across all eight sizes. The web encoder now preserves fractional coordinates rather than serializing them to three decimal places. The cover and icon rectangles match across all eight profiles. All seven fully visible cards have exact title and summary crops, including the 320 and 390 ellipses. The browser keeps the full single-line text and uses CSS ellipsis. The Latin subset follows the numbered subsets as in React because both Latin and subset 114 contain the ellipsis. The 844 x 390 card needs a scrolled reference for its bottom edge. The full category controls and guest bookmark flow remain unported, so the overall comparison still fails.
- The web platform registered all 17 Noto Sans SC variable subsets at weight 100. The browser adapter restores their weight range before composing the screen. Chromium's actual rendered face changed from the system fallback to `NotoSansSC-Thin_SemiBold` for all four Chinese and eight Latin title glyphs. Other controls and native platforms need separate checks.
- The Mini Program package uses `touristappid` and `urlCheck: false`. The generated files total 2,065,178 bytes, including 938,287 bytes of compressed WASM (3,255,252 raw). DevTools CLI import stopped at the disabled IDE service port (Settings > Security > Service Port). The file total is not a DevTools package-size result. Permitted domains, physical devices and review submission remain unverified.
- The stock Mini Program host failed to load every font and sent internal image cache keys to WXML. The shared app now registers five image assets directly. Run the adapter after every Mini Program package build, before opening `dist`. It checks the pinned runtime and page hashes, uses the Meta stylesheet to select the 12 original WOFF2 files needed by these labels, and sets the language before Rust starts. It requests weights 400 and 600 in both native canvas and webview scopes and uses the same ordered family list in measurement and rendering. A timeout or rejection selects system fonts for the entire session and fails typography qualification.
- Node simulation with the packaged WASM passed both locales (24 and two font registrations respectively), filter and recovery, byte checks on fonts and images, delayed registration, timeout and rejection. The simulated host returns synthetic widths; it cannot verify glyph selection, drawing, platform font support, IME or real mobile layout. No device parity is claimed.
- [Windows run 52268941384](https://github.com/arkive-games/arkive/actions/runs/52268941384) passed Rust tests and packaging, then failed at `GetClientRect` before producing a screenshot. The capture step now waits for a nonzero window handle and a positive client rectangle and reports process output. `actionlint` passed. Confirm a launch and inspect the artifact before claiming any rendering result.

### Catalog search and focus

- Both Rust tests, formatting and the packaged Chromium smoke across eight sizes passed. The slash shortcut focuses search outside an editor, a literal slash still types, Enter retains focus, Escape clears then blurs, and clear restores focus after click or tap. Chromium composition simulation hides the card for unfinished input and restores it for the committed Chinese prefix. This covers one real record, not the complete fuzzy search or category filter.
- The filtered search comparison now checks six controls including accessible names. All match React geometry on both desktops and all four narrow profiles. The 768 and 844 layouts need the adjoining category strip to shrink the field. Search crops still fail: 400 and 399 pixels over tolerance on desktops, 106–117 on narrow screens and 949–996 on tablets. Desktop query text is one pixel low. The full desktop screens fail at 2.26% and 6.12% respectively.
- Rebuilt Mini Program files total 2,068,280 bytes (940,927 compressed / 3,266,737 raw WASM). The Node simulation passed clear and focus recovery, both color schemes, packaged image checks, delayed fonts and fallback. Physical keyboard, IME, glyphs and touch remain unverified.

### Guest bookmark and Windows capture

- `node scripts/nsh-parity/web-smoke.mjs --catalog --compare` reached the visual gate after all eight Chromium profiles exercised the guest flow. Saving opens sign-in with Close focused. Escape or a tap dismisses it, leaving the query in place, focus on the page and `aria-pressed=false`. Password reveal preserves input; reopening clears it. The catalog and dialog scroll in landscape. Sign-in, registration and recovery actions are disabled pending service integration.
- Browser input tracing caught a synthetic click on the search field underneath Close after a touch dismissal. The pinned adapter suppresses that compatibility event on NSH press buttons. It also draws local path icons as inline vectors, matching React's fractional SVG rasterization. All seven fully visible cards now have **zero pixels over tolerance**, with maximum channel differences of four for the card and two for the bookmark. All seven bookmark button rectangles match. The 844 x 390 card still needs a scrolled control.
- Desktop filtered screens still fail at 2.25% and 6.10%. Search, page chrome, categories, dialog typography, field decoration, colors and line breaks remain visibly different. The dialog is 1.5 CSS pixels too tall in six profiles; the English 390 title should wrap. The landscape dialog rectangle matches but the crop fails. No reference or threshold changed.
- Mini Program files total 2,159,800 bytes (943,976 compressed / 3,283,274 raw WASM). The Node simulation passed both locales including guest open and close, 37 and four font registrations and the rounded title font in measurement and rendering. These are simulated calls, not device results. Recheck size and font support in DevTools.
- [Windows run 52278660771](https://github.com/arkive-games/arkive/actions/runs/52278660771) passed after the capture fix. Inspected the [Windows artifact for b9cbb8a8](https://github.com/arkive-games/arkive/actions/runs/52281795073): the 1028 x 749 client shows the English light search field, Palworld cover, icon and labels. It predates the guest flow. Matching React captures at the required sizes and DPI settings are outstanding.

### Category controls and catalog data

- Localized fixtures now carry the ten published Meta records, category memberships, names, IDs, descriptions and aliases. Two drift tests compare them with the portal's translation and site modules. The pilot renders only Palworld. Direct terms and aliases drive counts; fuzzy ranking, pinyin, homophones, the remaining cards, empty results and persistence are outstanding.
- Three Rust tests and all 28 focused Vitest checks passed. Chromium across eight profiles verified category selection, retained query, hiding and restoring the Palworld card, and counts of 10/3/4/3/1 after clearing. All visible filtered category button rectangles match React. The 767 and 390 strips have no pixels over tolerance; other strips still differ. The tablet inputs now match React widths but sit 1/64 CSS pixel left. Seven dialog rectangles match; English 390 still wraps differently. Seven fully visible cards retain zero over-tolerance pixels. The full desktop screens still fail (1.86% and 3.30%).
- The browser adapter preserves fractional text measurements and measures whole category labels in the browser font. Each upstream file is adapted once: applying a second block from the pristine copy previously erased the first change. Mini Program simulation passed category changes and query retention in both locales. File total: 2,164,002 bytes (948,178 compressed / 3,292,778 raw WASM). Size remains a device qualification risk.

### Published catalog grid

- All ten published games now render in the Rust grid with original covers, icons, crop anchors, RO3 zoom, language notices, summaries and localized guest bookmark names. Direct search and categories change which cards render. The responsive tracks distribute fractional width at the column edges. Card navigation, fuzzy ordering, empty results, hover effects, persistence and the surrounding shell remain open.
- The 9.3 MB browser package decoded all artwork and passed the interaction checks in eight profiles. All 56 visible idle card rectangles match the frozen React captures. Of the 56 individual image crops, 46 have zero pixels over tolerance, two have one or two pixels over tolerance, and eight exceed 0.1%. All eight failures intersect the viewport bottom (1280, 768 and 844). Investigate the edge overlay and capture scrolled React controls. All ten Chinese desktop card crops have zero over-tolerance pixels. Full screens still fail.
- Three Rust tests, 28 focused Vitest checks, `actionlint` and formatting passed. Mini Program simulation verified all 20 artwork files byte-for-byte in both locales, 49 and four font registrations, category changes, guest dialog and fallback. Generated files total 3,871,529 bytes (950,296 compressed / 3,303,286 raw WASM). The current packaging needs device qualification and likely asset partitioning before delivery.

### Scroll indicator and cover clipping

- The shared desktop wave follows the catalog scroll position. Chromium verified the boat at the start, middle and end in landscape and its absence below 768. The indicator resolved seven failures where the wave crossed the bottom of the visible card. The final RO3 mismatch was a 129-pixel column at the right edge of its scaled image. Removing the redundant inner browser clip preserves the rounded outer clip.
- All 56 idle card rectangles match. All 56 visible crops are now within the per-image limit: 54 have zero pixels over tolerance, OSS at 1280 has two and Glimmith at 430 has one. All eight visible filtered card crops have zero pixels over tolerance. The landscape crop covers only the visible portion and still requires a scrolled reference. Full filtered desktop screens fail at 1.59% and 3.01%. The footer content and navigation remain open.
- Three Rust tests, formatting, the eight-size browser smoke and both mobile Mini Program simulations passed. Generated Mini Program files total 3,873,438 bytes (952,205 compressed / 3,311,773 raw WASM). The simulated mobile width does not exercise desktop SVG rendering.

### Live resizing and native capture dimensions

- A running Chromium catalog previously kept the original 1028-wide layout even after shrinking to 390. It now reacts to width changes and updates the content height independently. The browser regression passed through 1280, 1440, 390, 767 and 768 with the query, focus and selected category preserved. The 56 idle crop and geometry checks remain within limits. Full visual comparison still fails.
- Both Mini Program simulations passed the host resize callback from 390 to 430, retained the query and category, and released the resize callback on unload. Generated files total 3,873,951 bytes (952,718 compressed / 3,312,832 raw WASM).
- The [Windows 8dc2b449 capture](https://github.com/arkive-games/arkive/actions/runs/52294647591) shows the category controls, search and single bookmarked-game control at 1028 x 749. The revised workflow requests 1280 x 900 and 1440 x 1000 logical client areas, verifies physical dimensions and names the captures with actual DPI. `actionlint` passed. Inspect the new artifacts before accepting any dimensions; one measured scale cannot certify the other two.

### Search geometry and visible state comparisons

- Chromium now uses the natural single-line input height, the original search icon paths and the React submit gradient and radius. The web adapter rounds horizontal frame coordinates and widths to the nearest layout unit before CSS can truncate them. This fixes a 1/64 CSS pixel error for the shrinking field at 768 and 844 without changing the grid measurements.
- Compared all 40 catalog screens. Search has 31 visible crops across idle, focus, filtered and dismissed states. All match the measured control rectangles and accessible names and meet the per-image limit. None is bit-identical. Of these, 27 have zero pixels above tolerance; the remaining crops have 13 (1440 filtered), six (767 focus), seven (768 focus) and eight (320 filtered). All 56 idle card crops and eight filtered crops remain within limits. Full filtered screens still fail, including 1.57% at 1440 and 2.98% at 1280.
- After dismissal at 844 x 390, the React reference shows the lower card details with the search input outside the viewport. The new comparison measures this scroll position. NSH is 17 CSS pixels too low because the footer reservation does not account for wrapped filing text. The dialog and surrounding navigation also remain open.
- The [Windows grid pilot](https://github.com/arkive-games/arkive/actions/runs/52299628460) showed two complete rows of artwork and the beginning of the third at 1028 x 749. This predates the measured client-area workflow. The web package is 9.3 MB. All 28 focused tests and both Mini Program simulations passed. Generated Mini Program files total 3,874,023 bytes (952,718 compressed / 3,312,832 raw WASM). Device rendering is unverified.

## Outstanding gates

- WeChat DevTools 2.02.2612010 is installed. The pinned CLI build reported yanked transitive dependencies in the upstream lockfile; review them before release.
- Extend the desktop controls with detail, mobile, breakpoint, error, gesture, accessibility and platform-specific cases as the corresponding pilots are developed. Do not extrapolate the desktop replay to devices.
- Phases 1–2: qualify the shared catalog and interactive map on Windows, web and WeChat before expansion. Windows parity, DevTools import and physical device checks remain open.
- Phases 3–6: shared services, complete journeys, package qualification and recovery are outstanding. No production rollout or React retirement is authorized.
