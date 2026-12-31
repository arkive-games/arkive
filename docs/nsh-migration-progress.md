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
node package-miniprogram.mjs
node ../scripts/nsh-parity/miniprogram-smoke.mjs --compare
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

### Category typography and responsive footer

- Matching the document language to the selected catalog locale resolved differences in Chinese digit rasterization. The category counts use tabular numbers. All eight filtered category crops match the visible button rectangles and have zero pixels above tolerance. All 31 visible search crops and 56 visible idle cards remain within limits.
- The shared Rust footer uses the original wordmark paths and localized navigation and measures its own height. Returning to the top by tapping the wordmark passed in landscape. The other four actions and filing link still need behavior. The 844 x 390 dismissed card now matches React at y = 32.140625; the lower detail crop has 69 exact differences and zero above tolerance.
- All eight sets of footer control rectangles match. The crops at 320, 390, 430, 767 and 768 are bit-identical. Landscape has 1,549 exact differences and zero above tolerance. The wave crosses the top of the desktop footer crops: 325 pixels exceed tolerance at 1440 and 280 at 1280. Full filtered screens still fail, including 1.25% at 1440 and 2.58% at 1280. The top navigation and sign-in dialog still require work.
- The Mini Program extension forwarded an internal NSH SVG key directly to the image component. The build now generates local wordmarks from the source SVG. Both simulations verified their theme and original paths plus the 20 game images. English now loads ten font registrations to cover the filing text, Chinese 49. Generated files total 3,882,652 bytes (954,063 compressed / 3,322,225 raw WASM). Dynamic inline SVG on a wider Mini Program viewport still needs support.
- Three Rust tests, 28 focused Vitest checks, formatting and interaction checks passed. The [Windows scroll indicator capture](https://github.com/arkive-games/arkive/actions/runs/52304466704) shows the boat and wave at the beginning of the grid on a 1028 x 749 client. This is not a scale or pixel match.

### Voyage rendering and Windows measurement failures

- The browser now draws the route paths inline from the Rust coordinates, clips the completed stroke and anchors the ship by its bottom center. All 16 desktop and landscape ship rectangles match the frozen controls with zero pixels above tolerance. All eight footer crops meet the pixel limit: the two wide desktops each have one pixel above tolerance. Full filtered screens still fail (17,325 pixels above tolerance at 1440 and 29,074 at 1280). Navigation and all eight sign-in dialog comparisons remain open.
- Both simulated Mini Program locales retained the query through 390, 430 and 844 landscape. The extension now forwards three SVG data URLs instead of unresolved NSH image keys. This verifies the data sent to the host only. Generated files total 3,883,522 bytes (954,727 compressed / 3,322,030 raw WASM). Three Rust tests, 28 focused Vitest checks, formatting and actionlint passed.
- Windows [a94fa52a](https://github.com/arkive-games/arkive/actions/runs/52306771653) and [79155fbb](https://github.com/arkive-games/arkive/actions/runs/52309761692) packaged successfully but both failed capture. The client stayed at 1028 x 749 after a request for 1280 x 900. The workflow now records the desktop and maximum tracking size, restores maximized windows and retries a constrained resize without the window-position-changing notification. The exact client size and DPI checks still gate capture. Verify the next run; the cause is not yet proven.

### Mobile header and guest menu

- The Rust pilot now has the portal mobile header, three controls and choice sheets. Chromium verified keyboard focus on open, Tab wrapping, Escape, changing the theme and language with the query intact, and opening and dismissing sign-in from the menu. Width changes and a height-only resize retained search focus. Switching is session-local. The pilot supports English and Simplified Chinese; the remaining three language choices and unported menu destinations are disabled. The menu focuses All Games because Discover Games is unavailable. The open sheets still need visual controls, motion, full navigation, preference storage and device checks.
- At 320, 390, 430 and 767, all 16 header crops for idle, focused, filtered and dismissed states match the measured labels and rectangles and have zero pixels over tolerance. All 16 corresponding full screens meet the per-image limit (203 to 2,852 exact differences and zero to six pixels above tolerance in this run). The React capture moved the pointer away before dismissal while the NSH replay left the bookmark hovered. Replaying the same pointer movement removed 26,428 over-tolerance pixels at 767. No reference changed. The desktop top bar and all eight sign-in comparisons still fail, so the comparison command remains red.
- Three Rust tests, 28 focused Vitest checks and both Mini Program simulations passed. The package contains the original mobile icon paths in both colors and both wordmarks. Generated files total 3,973,950 bytes (959,669 compressed / 3,344,183 raw WASM). Startup registered 52 fonts in Chinese and ten in English. Rendering, changing languages on a device and loading additional subsets after switching are unverified.
- The [Windows footer run](https://github.com/arkive-games/arkive/actions/runs/52314708687) predates the retry and again measured 1028 x 749 when requesting 1280 x 900. Inspect the revised workflow separately.

### Responsive desktop catalog header

- The shared Rust header now switches at 768. Desktop uses the original wordmark, navigation labels, theme and language artwork. The web renderer rounds the flexible navigation midpoint separately from the footer and paints the selected pill using the rounded horizontal offsets and widths of the React indicator. Other destinations remain disabled and the preference panels still need desktop dropdown behavior.
- Compared the names, roles and rectangles of all nine desktop controls and icons and all seven mobile controls and icons across idle, focus, filtered and dismissed states. All 32 header crops match those measurements and meet the rejection limits. Desktop crops have 198–596 differing pixels, including 0–10 above tolerance. The 32 complete screens without a modal have 203–4,274 differing pixels, including 0–13 above tolerance. None is bit-identical. All eight sign-in screens still fail, and the 844 filtered title and summary need explicit measurement in the scrolled state. The strict comparison remains red.
- Three native Rust tests and 28 focused Vitest checks passed. The two simulated Mini Program locales loaded the landscape header assets and three voyage vectors. Generated files total 3,977,816 bytes (960,737 compressed / 3,350,707 raw WASM). This does not establish device rendering or package acceptance.

### Windows capture at 100% scaling

- [Run 52319399070](https://github.com/arkive-games/arkive/actions/runs/52319399070) reports a 1024 x 768 desktop with a 1044 x 788 maximum tracking size at 96 DPI. The normal resize yielded a 1028 x 749 client both times. The retry measured the requested 1280 x 900 and 1440 x 1000. Inspected both downloaded PNGs: four and five columns respectively, with all ten cards, voyage and footer visible at 1440. These captures predate the desktop header.
- Glimmith was hovered in both captures. The next workflow moves the pointer to the top left before resizing. These English light captures lack a matching Windows React control. Both larger scales remain open.

### Guest sign-in and scrolled catalog checks

- The original heading reserves 2.5 rem on the right. Restoring this space wraps the 390 English title onto two lines and fixes the missing 38.25 CSS pixels. The shared dialog now uses the original field icons, wordmark and responsive text sizes. The browser uses the React centering transform, field hit areas, gradient and shadows. Login, registration and recovery remain disabled.
- Replayed the 40 frozen catalog states. All 248 screen and crop comparisons meet the rejection limits and all 200 recorded geometry checks align. Only 51 images match exactly. The strict comparator still exits nonzero. Sign-in screens have 26,671–100,424 differing pixels, including 0–9 above tolerance. All eight dialog crops meet limits and match visible control bounds, labels, icon positions, line breaks, type sizes, weights and line heights. The residual variation across the warm gradients and overlay still needs investigation.
- At 844 x 390, the partial title before scrolling and the complete title and summary after dismissal match the respective React crops exactly. The summary is below the viewport before scrolling on both sides. The harness requires the separate scrolled reference for this case.
- All 2,514 frontend tests in 231 files passed. The packaged Mini Program totals 3,981,689 bytes (961,531 compressed / 3,353,455 raw WASM). Both locale simulations verified the account icons, password visibility toggle and dismissal. Device checks remain open.

### Mini Program package split and startup

- The generated main package contains the catalog page and original artwork. It uses asynchronous module loading for the unchanged Arkive font files and the Brotli engine. The adapter checks each directory against a conservative 2,000,000-byte local budget. Measured before DevTools compilation: main 1,633,898 bytes, typefaces 1,387,317 bytes, engine 961,482 bytes. See the WeChat [package rules](https://developers.weixin.qq.com/miniprogram/dev/framework/subpackages.html) and [asynchronous loading contract](https://developers.weixin.qq.com/miniprogram/dev/framework/subpackages/async.html).
- The CLI can retain previously generated files. A stale `dist/nsh/subsets.js` from the unsplit adapter caused the first size check to reject the main package at 3,020,471 bytes. After confirming it was an identical generated duplicate, removed it and repackaged. Use a clean generated output directory when changing layouts. The simulation checks for both legacy copies.
- The simulated page handles unload during package or font loading. A failed engine download followed by a retry starts one packaged WASM instance. Both starting languages now register 69 faces, including weight 700 and the other catalog language's subsets. Switching between English and Simplified Chinese and back preserves the search query and uses the same font stack for text measurement and drawing. Timeout and rejection still trigger system fallback. Measure startup cost on devices.
- The pinned extension reports skipped `LayoutDirection`, `Keymap` and `ViewProps` operations from its `skipped` handler. Investigate the missing behavior before parity. Real subpackage injection, compiled sizes, actual font selection, IME, drawing and device behavior remain unverified.

### Ranked guest search

- Shared Rust now ranks localized names, site IDs, aliases and descriptions with the portal weights. It normalizes full-width input and accents, handles phonetic readings, initials, acronyms, homophones and transpositions, and suppresses weak matches independently for the full and selected category lists. A Vitest check compares `locales/pinyin.txt` with `hanPinyinReadings` from the shared UI for all 20,992 code points from U+4E00 to U+9FFF. The table stores comma-separated readings or a dash per code point, in ascending order, 32 entries per line.
- Chromium returned the same ordered guest results for 41 queries in each of English and Simplified Chinese, including `palwrold`, `plwrld`, `huanshoupalu`, `maps`, `of`, full-width text, a homophone, comparison operators and clearing. This sample does not establish parity for arbitrary queries. Six Rust tests and 29 focused frontend checks passed. The 248 catalog comparisons still meet limits with 51 exact matches. Both packaged Mini Program simulations passed; engine size is now 998,379 bytes before compilation.
- Inspected both [Windows captures for dc9c2003](https://github.com/arkive-games/arkive/actions/runs/52334282163). The desktop header is present and neither grid has an unintended hover. The 1280 x 900 window has four columns; the 1440 x 1000 window has five. Both are 96 DPI, English light, idle only and predate ranked search. Windows comparisons against React and interaction checks are outstanding.

### Empty results and clearing the query

- The shared catalog displays the localized search icon, heading and recovery hint in a status region when no records match. Clearing restores all ten games and retains keyboard focus. The browser centers each line within its full text box to preserve subpixel placement.
- Added a separate React `empty-v1` suite for empty and cleared states at all eight sizes. All 16 images reproduced exactly on replay. From the repository root run `node frontend/scripts/nsh-parity/react.mjs --empty` and `node frontend/scripts/nsh-parity/web-smoke.mjs --empty --compare` with their respective packages available. The original catalog and map expectations remain pinned separately.
- All 16 NSH screens and eight status crops meet limits. The eight regions, icon rectangles, line positions, sizes and weights align. Seven crops match exactly. The 844 landscape crop has 1,232 differing pixels, none above tolerance. The original 248 comparisons retain 51 exact matches and no rejection-limit failures. Both NSH comparison commands still report exact differences.
- Six Rust tests and 2,515 frontend tests passed. Both Mini Program locale simulations show the empty state and recover on a new query. Uncompiled bytes: main 1,634,412, typefaces 1,387,317, engine 999,230. [Windows run 52350566529](https://github.com/arkive-games/arkive/actions/runs/52350566529) built and launched the earlier search change; its idle captures do not verify search interaction.

### Windows React comparison

- The Windows workflow now checks the React source against the pinned revision and opens the real portal on the capture runner. It compares the English light guest catalog at each measured DPI with the packaged client. Each viewport, header, search form and first card has its own exact and over-tolerance counts. The workflow retains the raw native captures and uploads the React images, resources, layout, report and overlays even on a pixel failure. Native control geometry and interactive states still need separate evidence.
- A macOS dry run against the earlier Windows PNGs from `dc9c2003` generated both reports and six crops, then rejected the OS mismatch. These mixed-platform images do not qualify. The Windows run is pending.
- All 40 frozen catalog captures replayed exactly after sharing the React setup and waiting for the voyage endpoint on non-scrolling desktop layouts starting at 768 pixels. The 29 focused parity tests and workflow lint passed. No React expectations changed.

### Native macOS and interaction feedback — 2026-12-29

- The active targets are macOS, web and WeChat. Windows is deferred. Its captures remain historical evidence; the pilot job requires an explicit `NSH_WINDOWS_PILOT` opt-in.
- With the pinned CLI and Rust 1.97.0 first on `PATH`, run `CARGO_PROFILE_RELEASE_STRIP=none CARGO_TARGET_DIR="$PWD/.nsh/macos-target" nsh package --target macos` from `frontend/nsh`. The default release profile failed with `E0463` loading the `rustversion` procedural macro during `encoding_rs` compilation, even with a new target directory. Disabling stripping allowed the build. The 32 MB arm64 app passed local signature verification and launched with the real artwork. Distribution signing and notarization remain open.
- With the English light app open and Meta on 15172, run `node frontend/scripts/nsh-parity/desktop.mjs --macos` from the repository root. It requires Screen Recording and Accessibility access, one visible app window, and an empty `output/playwright/nsh-parity/macos` directory. Move the pointer outside the catalog. The Swift helper measures the client via the scroll area, captures only the app window, crops out the measured title bar without scaling and restores the window. The report rejects missing required viewports even when the measured size can be compared.
- At 1x the native grid and voyage initially retained their 1200 x 800 launch dimensions after resize. Reading the rendered root bounds reduced pixels over tolerance from 521,035 to 52,482 of 1,152,000 at 1280 x 900. The Mac constrained the larger client to 1440 x 906 (71,128 of 1,304,640 above tolerance). Both screens and all six crops fail. Required 1440 x 1000, 2x, native interaction timing, detailed geometry and the remaining native raster differences are open.
- Desktop language and theme controls now open anchored menus. The shared catalog adds a moving navigation highlight, animated icon and search feedback, category and card transitions, hand cursors and keyboard outlines. The web adapter adds the original glass effect. With the NSH preview on 15192, run `node frontend/scripts/nsh-parity/motion.mjs` alongside the React portal. Four 1440 x 1000 English profiles (both themes with normal and reduced motion) matched six cursor targets, two focus outlines, navigation and submit geometry, intermediate movement and overshoot. Precise frame timing and the remaining interaction states need further verification.
- Web: 272 comparisons remain within limits, 208 geometry checks align and 58 comparisons are exact. The strict comparison still fails. The search field retained focus, category and query across the resize sequence. Six Rust tests and 2,515 frontend tests passed. Both Mini Program simulations passed; the extension still skips layout direction, keymap and view properties. Main, fonts and engine measured 1,634,838, 1,387,317 and 1,003,713 uncompiled bytes respectively.

### macOS keyboard order and visible interaction checks — 2026-12-29

- AppKit previously moved from submit straight to the first bookmark. Desktop macOS now follows search, optional clear, submit and all five categories in either direction. The next available stop is the first bookmark, or footer home for an empty list. Card links are still missing. The final theme choice and the dismissed theme trigger both lead to search. The overrides apply only at these boundaries while the corresponding control has focus and the guest dialog is closed.
- From the repository root run `swift frontend/scripts/nsh-parity/mac-interaction.swift` with the default packaged 1200 x 800 client foreground, unobstructed, English, light, at the top with no query or filters, 1x and normal motion. The replay requires Accessibility and Screen Recording access. It moves the pointer, reads system cursor dimensions and hotspots, samples only the pilot window, and checks keyboard focus in both directions including a no-results query. It restores the pointer on exit.
- Six system cursor checks passed. Search, submit and the first category showed visible blue rings. The navigation indicator moved from x=535 through x=764 to x=761, settling at 474 ms in this sample. The submit button grew from 42 to 44 rendered pixels. At 1x this does not resolve its subpixel overshoot. The replay checks movement, not exact frame timing against React. Native reduced motion and other display profiles remain open.
- Local signing verification, six Rust tests, four Chromium motion profiles and both simulated Mini Program locales with fallback passed. Main, font and engine packages measured 1,634,838, 1,387,317 and 1,004,082 uncompiled bytes. The extension still skips layout direction, keymap and view properties.

### Native cover reflection — 2026-12-29

- Mac cards now clip the moving reflection to the rounded cover with separate 200 ms opacity and 750 ms transform transitions. The Mac interaction replay checks three 16 x 16 patches across the first cover, verifies that the right side brightens before the center and that the left stays clear, then checks restoration on pointer exit.
- At 1200 x 800, English light 1x, Chromium React and NSH web both went from mean RGB intensities `[110, 130, 79]` to `[110, 139, 95]` at client y=278 and x=65, 150, 240. Native went from `[110, 132, 79]` to `[110, 138, 91]`. The pinned `nsh-platform-macos/src/visual.rs` only uses blur from the backdrop filter list, leaving brightness and contrast unresolved. The sweep is present; these samples do not establish full pixel or timing parity.

### Desktop dropdown interaction — 2026-12-29

- Language and theme now use React's keyboard highlight and arrow cursor on the trigger. Arrow Down enters the menu. Escape on an item returns focus to the trigger; Escape again dismisses the menu. Web releases focus to the page, while macOS retains the trigger as the starting point for Tab to search.
- `motion.mjs` compared both dropdowns with React in light and dark modes with normal and reduced motion. It checks the trigger and item cursors, focused row color, active element and menu visibility. The native replay passed the theme key sequence and subsequent Tab. Six Rust tests, formatting, signature verification, both simulated WeChat locales and fallback passed. Uncompiled main, fonts and engine now measure 1,634,838, 1,387,317 and 1,004,341 bytes.

### Catalog links and bookmark focus — 2026-12-29

- Web and Mac now expose the game link and bookmark as separate stops. After the last category, Tab moves to Petit Planet and then its bookmark. The native replay checked this sequence in both directions. On Mac, game links request the system browser using published destinations by default. Build with `ARKIVE_NSH_LOCAL_SITES=1` for local ports. The web preview selects local destinations on loopback hosts. Both support the portal's per-game `VITE_*_URL` build overrides. Glimmith goes to the portal's tutorial hash.
- Chromium compared all ten local destinations, link and bookmark outlines, and reverse Tab against React in four motion profiles. Mouse click and Enter separately opened the existing Palworld React site on 15174 from NSH; Back returned to the pilot. The same route was checked from Meta. Mac browser activation, recent-game tracking, state restoration, WeChat navigation and a real NSH map are still open.
- The catalog comparison kept 248 images within tolerance, 51 exact and all 200 geometry checks aligned. The strict comparison remains red. Six Rust tests and both simulated Mini Program locales passed; the uncompiled engine measured 1,003,725 bytes.

### Web catalog session and recent visits — 2026-12-29

- The browser package now bundles the existing state-memory core without React. The guest catalog restores its tab's query and visible category, resets page on edits, flushes pending search writes when leaving and records game visits separately in device storage. It uses the portal's stable keys, expiry rules, deduplication and ten-entry cap.
- With Meta, Palworld and the NSH preview running on 15172, 15174 and 15192, run `node frontend/scripts/nsh-parity/catalog-memory.mjs`. Both Chromium journeys filtered for Palworld under Survival adventure, opened it using Enter and click, returned twice and reloaded. They matched on displayed results, storage scopes and retention, duplicate visits, a fresh tab with the same recent history, and expired query and malformed category fallback. A separate check blocked both Web Storage properties: both apps still filtered and navigated. Strict adapter type checking, formatting and six Rust tests passed.
- This covers the guest web catalog only. Scroll restoration, cross-account cases, native and Mini Program persistence and the portal's recent activity UI remain open. The Palworld destination still runs React.

### Browser preferences — 2026-12-29

- Web now restores the portal's shared theme and language using its existing storage helpers. The build resolves the theme helper's dependencies directly to state-memory core and preferences and rejects a React runtime in the adapter. The adapter measured 20.84 kB before compression.
- `catalog-memory.mjs` switched the light English catalog to dark and Simplified Chinese, reloaded, applied a temporary `?lng=en-US` override and returned to the saved language. The card background, search prompt, page language and stored theme matched React. English and Simplified Chinese are the only enabled pilot languages. Strict TypeScript checks, six Rust tests, formatting, the packaged Mac signature and the Mac interaction replay passed. Native preference restoration is still open.

### Mac preferences and menu scrolling — 2026-12-29

- Explicit theme and language choices now use the native NSH device store. On the packaged Mac, switching to dark mode and Simplified Chinese, quitting and relaunching restored the localized submit label and the dark client margin (RGB 17, 17, 17). English and Follow System were restored for the preview. Search text remains per session.
- Arrow Down previously moved focus to the first menu row and scrolled the catalog 40 pixels underneath the menu. Both desktop triggers now consume that keystroke on macOS. The native replay checks the submit position before and after Arrow Down. It passed alongside the cursor, focus and motion checks, six Rust tests, formatting and local signature verification.

### WeChat preference restoration — 2026-12-29

- The Mini Program now reads saved language and theme before the Rust catalog starts. Explicit menu choices write to device storage. An invalid or unavailable record falls back to device language and automatic theme. Startup errors use the same language selection even if fonts cannot load.
- The pinned extension rejects new WebAssembly imports outside its provided runtime. The adapted host instead calls exported Rust functions to initialize preferences and collect explicit changes after presses. The adapter still checks the upstream source hashes before patching.
- Both simulated locales passed a cold start with opposite device defaults: the rendered search prompt, theme icon and wordmark used the saved choices. Neither startup nor unrelated interactions wrote device defaults. Retry, font rejection and timeout checks passed. Uncompiled sizes: main 1,636,022 bytes, fonts 1,387,317 and engine 1,005,712. This does not qualify DevTools or physical devices.

### Mac catalog typography — 2026-12-29

- Applied the portal's 0.54 font size adjustment to the bundled Noto Sans SC face on Mac. Core Text reports the same nominal x-height across weights. Chromium measurements of the same Latin sample at 1,000 CSS pixels, with and without adjustment, gave effective x-heights of 0.54338, 0.55052, 0.555144 and 0.559771 for weights 400 through 700. Keep the original line boxes. All 18 visible desktop game names were one pixel below React at 1x, so their desktop baseline moved up one point. Retina and CJK measurements remain open.
- The same React image hashes at 1x yielded 46,015 pixels above tolerance at 1280 x 900 (3.994%, previously 52,482) and 62,949 at 1440 x 906 (4.825%, previously 71,128). Header counts fell from 4,414 and 4,574 to 3,324 and 3,484; search counts fell from 1,497 and 1,500 to 1,282 and 1,288. First-card counts rose from 5,465 and 3,887 to 5,495 and 3,916. Small text positioning and artwork sampling remain unresolved. Both screens and all six crops still fail; 1440 x 1000 was again constrained. Native interaction replay, signing verification, Rust formatting and six Rust tests passed.

### Catalog category motion — 2026-12-29

- Applying the transition only to the category container animated its fill but let the separately painted text jump to the selected color. The shared Rust view now gives the label and count the same 200 ms easing as the fill.
- Chromium compared All to MMORPG and back against the frozen React source in light and dark. Pressing held the previous selection until release. The selected state, fill, label and count matched at 0, 25, 50, 100, 150 and 200 ms. Reduced motion was checked separately: React can apply its global 0.01 ms transition to the inherited count color, so the check bounds durations and compares two consecutive frames after any such transition finishes.
- The packaged Mac at 1x held its colors during a 100 ms press and showed intermediate values for all three samples in both directions. The first captured changes arrived 57 ms after sending mouse-up and final samples at 254 and 243 ms, including dispatch and capture latency. This does not establish exact timing or reduced motion. The remaining native cursor, focus, menu, navigation, submit and cover replay passed, as did signature verification, formatting and six Rust tests.
- Both simulated WeChat locales, preference restoration and font fallbacks passed. Raw and compressed WASM are 3,540,991 and 1,004,794 bytes. Uncompiled main, typefaces and engine packages are 1,636,022, 1,387,317 and 1,004,833 bytes. WeChat motion remains unverified.

### Desktop navigation focus — 2026-12-29

- Tab used to skip three links, and the text jumped between colors while the indicator moved. The Mac and browser catalog now expose four keyboard stops with rings and a 180 ms label transition. Discover, tools and forum hand off to the React portal; All games keeps the pilot and scrolls up. The pinned Link component lacks the focus event needed for tracking the indicator, so the web view uses the same underlying href binding as Link. The Mac uses the system URL opener; activation there still needs verification.
- The web adapter now rounds the indicator's layout frame before animation, matching React's integer offset and width. It uses the portal's Oklab interpolation and restores 70% alpha from the packed color on supporting browsers. In both Chromium themes, Tab from All games to Tool library matched React's label RGBA, indicator position and width at 0, 45, 90, 180, 300 and 450 ms, including easing and durations. Reduced motion, all four local URLs and Enter to the tool library matched separately. The destination is still React.
- The native replay checked all four navigation links in both directions and counted 502 blue ring pixels on Tool library. The other three focus targets and six cursors passed. Native timing, reduced motion and 2x still need evidence. Both browser screenshot suites retained 208 matching geometry checks and 58 exact images of 272, all within rejection limits. The strict assertions still fail. Signature verification, Rust formatting and six tests passed. Both simulated Mini Program locales passed; engine package 1,004,142 bytes, WASM 1,004,103 compressed and 3,541,326 raw. This does not verify device interaction.

### Sign-in focus and cursors — 2026-12-29

- Opening the guest bookmark dialog now gives Close a pointer and keyboard ring. Email, password and Show password have separate focus treatments. Moving to the reveal button releases the password field ring. The browser keeps the input shadow in its own layer so the growing ring does not move it.
- Chromium compared four cursor targets and the focus order against React. At 45, 90, 135 and 180 ms the three controls matched the reference border and shadow samples, duration and easing in both themes. Reduced motion passed separately. All 248 populated catalog comparisons stayed within limits, 200 geometry checks aligned and 51 images matched exactly. The strict comparison still fails.
- In the signed local Mac build, activating a bookmark focused Close. Tab reached two text fields and Show password; Escape returned to the window. This checks keyboard order only. Native dialog pixels, hover icon colors and motion remain open. No credentials were entered. Six Rust tests and formatting passed. Both simulated Mini Program locales passed with 1,005,111 engine bytes and WASM of 1,005,072 compressed and 3,543,482 raw bytes.

### Mac reflection filters — 2026-12-29

- The pinned Mac renderer supports color matrices for images. Filter the same cover using the original crop and zoom, keep it stationary inside the moving mask with an inverse translation and paint the translucent gradient above it. The filtered image mounts on hover and unmounts after the 200 ms fade unless the pointer returned. One local RSS reading after replay was 154,944 KiB, compared with 167,488 KiB with all filtered images mounted. These are individual readings, not a memory benchmark.
- At 1200 x 800 English light 1x the three native mean intensity samples now go from `[110, 132, 79]` to `[110, 142, 96]`. The changes `[0, 10, 17]` are closer to React's `[0, 9, 16]` than the earlier `[0, 6, 12]`. Absolute colors still differ. Re-entering after 90 ms restored the same final samples, then leaving returned to idle. The native replay, signature check, six Rust tests, formatting and all four Chromium motion profiles passed. Both simulated Mini Program locales passed; engine 1,004,999 bytes, WASM 1,004,960 compressed and 3,543,538 raw.

### Native reduced motion replay — 2026-12-29

- Run `swift frontend/scripts/nsh-parity/mac-interaction.swift --reduced-motion` with the same 1x client and macOS Reduce Motion enabled. The flag checks the actual workspace preference before replay. It rejects movement through intermediate category colors, navigation positions, submit widths or cover intensities. The normal replay still requires intermediate frames for the categories, navigation and cover, and overshoot for navigation.
- With Reduce Motion off, the reduced replay correctly refused to start and the normal replay passed. No system setting changed. A successful native reduced-motion run is still required.

### Mac handoff and interrupted browser hover — 2026-12-29

- Packaged the Mac client with `ARKIVE_NSH_LOCAL_SITES=1` and verified its signature. Pressing Tool library and Palworld through macOS Accessibility opened Chrome. The focused browser window reported `http://localhost:15172/#tools` and `http://localhost:15174/` respectively. These destinations are the existing React applications. This verifies local browser activation, not the native map journey or production routing.
- Leaving the first cover 100 ms into the sweep now has a browser comparison that measures the background, opacity and transform through the reversal and a second full hover. The hidden reflection retained its translated position with reduced motion; it now resets to no transform like React. All four Chromium profiles matched including the shortened reverse durations.

### Five catalog languages on Mac and web — 2026-12-29

- Enabled Traditional Chinese, Japanese and Korean alongside English and Simplified Chinese. Six fixture checks compare the ten entries, 38 controls and language order with the portal, shared auth and settings translations. Chromium used Noto Sans TC for Traditional Chinese, Noto Sans SC for Japanese and Apple SD Gothic Neo for Hangul on this Mac. The web package is 11.6 MB.
- In Chromium the five category widths matched React across all five languages at 1440 x 1000. The language menu, reload, temporary language URL and Palworld filtering checks passed. The local signed Mac build switched through all five languages and exposed the matching submit label in Accessibility. Full visual comparisons in the three new languages remain open. The existing English and Simplified Chinese checks kept 208 matching geometry comparisons and 58 exact images of 272, with no image outside the rejection limits. The strict checks still fail.
- Rust tests, formatting and strict TypeScript passed. The two existing simulated Mini Program locales passed. Additional SC and TC subsets require 1,205,180 and 1,660,256 base64 bytes respectively, too large to add to the existing 1,387,317-byte typefaces package. Separate packaging and host verification are needed before enabling them.

### Five-language WeChat catalog — 2026-12-29

- The Mini Program uses the same five language fixtures as Mac and web. English and Simplified Chinese share the base package. Traditional Chinese loads Noto Sans TC separately. Japanese and Korean share extra SC subsets, with system fallback for missing Hangul. Measurement and drawing use the same stack, including on package failure or timeout.
- All five simulated locales passed cold starts with saved preferences, artwork, search, filters, dialog and resize. A newer Japanese choice superseded a delayed Traditional Chinese download. Closing the language picker during a download preserved the Palworld query and result without writing preferences. Both rejected and stalled downloads exercised fallback. Six Rust tests, formatting and 33 parity tests passed.
- Before DevTools compilation: main 1,638,802 bytes, typefaces 1,387,391, additional 1,205,352, traditional 1,660,447 and engine 1,007,350. WASM is 1,007,311 bytes compressed and 3,551,985 raw. Real device font coverage, package loading and rendering remain unverified.

### Sign-in icon motion and field hit areas — 2026-12-29

- Close and Show password now animate from muted to foreground on Mac and web. In Chromium the actual SVG strokes matched React on hover and exit at 0, 45, 90, 135 and 180 ms with the same easing in light and dark mode. Both reduced-motion profiles matched too.
- The 1x light Mac replay checked the pointer on Close, the arrow on Show password and the I-beam over the padding, icon and text in both fields. Clicking the email padding or password icon focuses the corresponding input. One Escape closes the dialog from the native password editor.
- The packaged Mac showed intermediate shades on both icons (100 to 32) and the email, password and reveal halos (red channel to 204, 204 and 127). Previous rings disappeared after Tab. Accessibility reported close focus asynchronously, so the replay now waits for it. This verifies progression and endpoints, not exact native timing or easing. Native dark and reduced-motion captures remain open.
- Strict local code signature verification, six Rust tests, formatting, four Chromium profiles and all five simulated WeChat locales passed. The Mini Program engine is now 1,007,721 bytes before compilation, including 1,007,682 bytes of compressed WASM (3,552,038 raw).

### Card and bookmark keyboard focus — 2026-12-29

- The bookmark now follows its card's summary color on hover and keyboard focus. It had stayed muted when the link or bookmark was focused. Chromium matched the React stroke and summary colors through Tab and Shift+Tab, including the card background at 0, 50, 100, 150, 200 and 300 ms. Both themes and both motion preferences passed. CSS `ease` and its equivalent cubic Bezier are compared as the same curve.
- On the packaged 1x light Mac, the first bookmark darkened by 20 levels at both keyboard stops and returned to its original shade on exit. The native replay also passed the cursor, selection, reflection and dialog checks. All 2,519 frontend tests and six Rust tests passed. All five WeChat simulations passed. The engine is 1,007,786 uncompiled bytes, including 1,007,747 compressed WASM bytes (3,552,096 raw).

### Header keyboard focus — 2026-12-29

- Language and Switch theme previously changed their background without showing React's keyboard focus halo. They now share the sign-in control's 3 px halo and 180 ms easing. Chromium compared the radius and shadow at 45, 90, 135 and 180 ms in light and dark mode. Both reduced-motion profiles passed separately.
- The packaged light Mac replay measured the red channel two pixels outside each button as focus arrived. Switch theme went from 249 through 163 and 140 to 130; Language went from 249 through 148 and 135 to 130. Native event timing, dark mode and reduced motion remain open.
- Six Rust tests, formatting, strict local signature verification and all five Mini Program simulations passed. The uncompiled engine is 1,008,046 bytes, including WASM of 1,008,007 compressed and 3,552,253 raw bytes.

### Browser search focus handoff — 2026-12-29

- The NSH web host retained input focus on mouse down and suppressed the equivalent touch event. Search and category controls now allow browser focus on activation. Clear still explicitly returns focus to the input.
- React and NSH matched in Chromium at 1440 by 844 with a mouse and 390 by 844 with simulated touch. Enter kept the Palworld query and focus. Activating Search focused the submit control, Tab reached All, choosing MMORPG moved focus out of the search field and Clear returned it. The replay also compared the enclosing outline. Four motion profiles and the catalog memory replay passed. Physical keyboard dismissal on mobile remains open.

### Native zoomed cover — 2026-12-29

- The Mac client now sizes the zoomed artwork before decoding and clips it inside the original frame. Both the base image and moving reflection use the source crop anchor, with its origin aligned to the backing pixel grid. The desktop comparison now measures the visible RO3 cover using the React clipping rectangle. The enlarged image bounds extend outside the card and would include unrelated pixels.
- The same React screenshot hashes were verified before and after. At 1280 x 900, RO3 changed from 48,446 exact differences and 7,121 above tolerance to 46,156 and 2,842. At 1440 x 906, the counts went from 38,143 and 12,026 to 36,016 and 3,395. A separate native hover check sampled a 205 x 141 interior area; after the reflection faded the pixels matched idle exactly.
- Full screens now differ in 568,368 and 558,215 pixels respectively, with 41,736 (3.62%) and 54,269 (4.16%) above tolerance. Both screens and all eight crops fail. The larger requested height was again constrained. Signing verification, formatting and six Rust tests passed. Native image filtering, text rasterization, 2x and 1440 x 1000 remain open.

### WeChat cover positioning — 2026-12-29

- The extension's `aspectFill` centers every image and loses each game's crop anchor. The Mini Program now uses source dimensions from the build to fit and position the artwork inside a rounded clip. This preserves the separate portrait and landscape anchors and RO3 zoom.
- `node frontend/scripts/nsh-parity/miniprogram-smoke.mjs --compare` first remeasures the frozen React covers in Chromium. The reference matched at 390 x 844 and 844 x 390 at 2x. All simulated covers fill their clips. The strict comparison fails: 17 of 20 rectangles matched; Silver Palace and Order of the Sinking Star in portrait and Phantom Blade Zero in landscape differ by one physical pixel. The simulated host uses approximate text widths. These are geometry checks, not device captures.
- All five simulated languages, six Rust tests and 33 parity tests passed. The uncompiled engine is 1,007,174 bytes with 1,007,135 compressed WASM bytes (3,552,318 raw). The main and font package sizes are unchanged.

### Mobile header motion and cursors — 2026-12-29

- The mobile logo now shares the desktop hover and focus fade. The logo, three controls and enabled choices use pointer cursors. Mobile buttons shrink to 92% on press and turn the icon 90 degrees when expanded. The browser sheet enters from its top right corner. The desktop focus halo no longer replaces the mobile browser outline.
- Chromium at 390 x 844 matched React for five cursor locations, keyboard focus, a logo fade interrupted at 45 ms, press and release, Language icon rotation and sheet entrance. The replay compares transform matrices, opacity and transition timing at seven points through 450 ms. Light and dark mode passed with both normal and reduced motion. The desktop replay and search focus checks passed as well.
- The signed local Mac package passed the 1x light desktop replay, including system cursors and intermediate focus colors. Six Rust tests and all five simulated WeChat locales passed. The uncompiled engine is 1,008,007 bytes (1,007,968 compressed WASM, 3,552,939 raw). The WeChat host does not establish visual motion parity. The three simulated crop differences remain.

### Mobile menu keyboard navigation — 2026-12-29

- Discover games, All games, Tools and Forum now share the desktop portal links. The browser menu opens on Discover games, wraps focus to the sign-in button with Shift+Tab and returns to Open menu on Escape. Enabled links and choices show a keyboard outline. Site settings remains disabled. External destinations still use React and are unavailable in WeChat.
- Chromium matched the four mobile labels, destinations, cursors, Tab outlines and Enter handoff to Tools at 390 x 844 in both themes with normal and reduced motion. The desktop comparison, 1x light Mac replay, six Rust tests and five simulated WeChat locales passed. The uncompiled engine is 1,007,314 bytes with 1,007,275 compressed WASM bytes (3,554,382 raw). Three of twenty WeChat cover rectangles still differ.

### Catalog Site settings — 2026-12-29

- The mobile menu and footer open the same Rust settings dialog. Theme cards and language choices use the existing device preference paths. Language changes keep settings open. The dialog includes the local-data controls and a separate confirmation for clearing all data. Browser actions use the shared memory client. Only language and theme have persistent records in the native pilots; their reset removes those two keys.
- `node frontend/scripts/nsh-parity/settings.mjs --compare` passed against the frozen React portal in isolated Chromium contexts. The collapsed English dialog matched outer bounds at 1440 x 844 (544 x 457.421875) and 390 x 844 (356 x 564.21875). The replay checked initial focus, Tab, theme selection, cancellation, class-specific removal, confirmation, focus return, unrelated storage preservation, switching to Japanese and reload. This is not a screenshot pass. Escape from the nested confirmation closed both dialogs in a React probe but only the confirmation in NSH. Exact motion, nested dismissal, short screens and pixel comparisons remain open.
- The packaged Mac passed strict local signing verification and its 1x light interaction replay. Accessibility opened settings from the footer with Close focused, found all four local actions and cancelled Clear all with Keep it. No real user data was cleared. Six Rust tests, 2,519 frontend tests, browser motion and memory checks passed.
- All five WeChat simulations selected a theme, returned to Follow system, cancelled Clear all, reset preferences and preserved the active search. The uncompiled main package is 1,639,517 bytes, the three font packages are 1,387,391, 1,376,586 and 1,660,447 bytes, and the engine is 1,015,057 bytes (1,015,018 compressed WASM, 3,591,794 raw). Three simulated cover differences remain. Device checks are still needed.

### Dialog motion and clear confirmation — 2026-12-29

- The frozen portal opens dialogs in place. The NSH host defaulted to sliding the entire overlay for 350 ms. Settings, sign-in and the nested alert now request immediate presentation. The browser host reads the final configuration when scheduling focus. The settings title follows React through a theme change, and the clear confirmation now includes the rotating dashed warning badge and struck-through data labels.
- `node frontend/scripts/nsh-parity/settings.mjs --compare` passed at 1440 x 844 and 390 x 844. The alert matched React at 544 x 372.140625 and 356 x 411.984375 respectively, including the badge and four label rectangles. The title matched at five points from 0 to 180 ms. The warning ring matched at six points over 18 seconds and stopped under reduced motion. After the alert settled, Escape returned focus to Clear all and kept all records in both implementations. The earlier immediate Escape result is not evidence about a settled dialog. Rapid dismissal and complete pixel comparisons remain open.
- On the packaged 1x light Mac, four ring samples differed from idle by 178, 368, 481 and 316 pixels. Keep it dismissed only the confirmation. This verifies motion, not precise speed or reduced motion on Mac. The full native interaction replay, all four browser motion profiles, six Rust tests and five simulated WeChat locales passed. The main package is 1,639,794 uncompiled bytes, the engine 1,015,863 bytes (1,015,824 compressed WASM, 3,592,463 raw). Physical WeChat motion is unverified.

### WeChat focus and usable viewport — 2026-12-29

- The packaged engine acknowledged focus but left the search decoration unchanged. The Mini Program now draws the two-pixel ring with a two-pixel gap and restores the sign-in field border, resting shadow and 180 ms halo. Reduced motion disables CSS transitions and animations where supported. Search requests the search key, retains focus on confirmation and accepts a final value supplied only with the confirmation event.
- The runtime and page now use one rectangle for the root and overlays. The adapter intersects reported screen bounds with the visible window, accounting for the native navigation bar and windows already shortened by a keyboard. Missing, invalid or incompatible metrics fall back to the window. Horizontal safe-area offsets require a full-width window.
- The packaged page and component simulation at 2x passed a 390 x 844 full screen (763 usable height), native navigation (719), a 440-high resized window, independent scroll events, final Chinese input on confirmation, search blur, sign-in focus, and rotation with the overlay open (750 x 369 usable). All five simulated languages, six Rust tests and 33 parity tests passed. The strict comparison still fails on the same three of twenty cover rectangles. Main package 1,641,385 uncompiled bytes; engine 1,016,005 (1,015,966 compressed WASM, 3,593,912 raw).
- This checks emitted styles and event handling. Physical IME composition, keyboard dismissal and occlusion without resize, scrolling gestures, orientation metrics, intermediate focus frames and reduced motion remain unverified.

### Settings keyboard and hover states — 2026-12-29

- The theme shadow belongs on the full card, and the selected language has a smaller warm shadow. The web client now follows React's effective focus decoration: theme cards and selected language retain their own shadows; other languages and the local data toggle show a two-pixel blue ring. Native keyboard outlines are retained.
- The Chromium settings replay matched pointer cursors, pressed flags, outlines and visible shadow layers at nine tab stops at both 1440 x 844 and 390 x 844. At desktop width it compared the light card's incoming and outgoing transform at 0, 45, 90, 135 and 180 ms, including easing and a separate reduced-motion pass. All four catalog motion profiles passed.
- The rebuilt 1x light Mac app passed signature verification, all six system cursor checks and the native interaction replay, including sign-in focus frames and settings cancellation. This does not qualify exact native settings timing. Six Rust tests and all five simulated Mini Program languages passed. The engine is 1,016,495 uncompiled bytes (1,016,456 compressed WASM, 3,594,094 raw). Three simulated covers still differ.

### Confirmation button focus and cursors — 2026-12-29

- Both actions use the arrow cursor. A pointer opening the alert no longer forces a keyboard halo. Tab and Shift+Tab move between Clear data and Keep it. The cancel button has a resting shadow, animated three-pixel halo and matching border. NSH paints the border on a separate layer, so the browser comparison reads both layers at the same time.
- Chromium matched React at 1440 x 844 and 390 x 844 in both themes. The replay checks initial focus visibility, immediate Tab then Shift+Tab, the focus transition and desktop hover in both directions at 0, 45, 90, 135 and 180 ms, and reduced motion. The packaged 1x light Mac passed both arrow checks, both keyboard directions and cancellation. Six Rust tests and the five simulated WeChat languages passed. Engine 1,017,133 uncompiled bytes (1,017,094 compressed WASM, 3,595,481 raw).
- Immediate Escape after the alert received focus left settings open in one of seven repeated React trials and all seven NSH trials. A separate probe after one, two and four frames returned to Clear all in both. Rapid Escape remains divergent. Exact native motion, physical devices and the three simulated artwork differences remain open.

### Mini Program cover geometry with loaded fonts — 2026-12-29

- Run `node package-miniprogram.mjs` from `frontend/nsh` for the adapted build. The raw CLI command is only a stock build check. Both web and Mini Program scripts stage separate copies of the locked NSH tree. The Mini Program build resolves the extension's floating Git dependencies to the staged core and engine (0.6.0), preserves fractional text measurements and snaps edges once to the actual device scale. The previous intermediate rounding changed the landscape PBZ artwork origin from -24.25086 to the other side of the half-pixel boundary.
- `node ../scripts/nsh-parity/miniprogram-smoke.mjs --compare` runs the packaged Mini Program engine and fonts in Chromium, then replays the measured widths in the Node host. All 20 cover origins, clipping sizes and image rectangles matched frozen React at 390 x 844 and 844 x 390 at 2x. The original expected rectangles are unchanged. Without `--compare` the approximate nine-pixel character width wraps a notice onto a second line; one of twenty crops differs. That simulation is useful for event handling only.
- All five simulated languages, 33 parity tests and the rebuilt web settings comparison in both themes and widths passed. Main package 1,641,385 uncompiled bytes; engine 1,016,466 (1,016,427 compressed WASM, 3,602,324 raw). Actual WeChat font rendering, screenshots, compiled sizes and physical device interaction remain open.

### WeChat DevTools catalog launch and interaction — 2026-12-29

- Imported `frontend/nsh/dist` in DevTools 2.02.2612010 Stable using its built-in test account and no cloud backend. The GUI rejected `touristappid`. The CLI service port remains disabled. Keep the test account and private project files local in ignored build output. On a clean checkout run the stock Mini Program package check first to install the pinned extension, then `node package-miniprogram.mjs` for the adapted build.
- The iPhone 12/13 simulator exposed two defects that a direct event replay missed. Redrawing the card list reset the displayed query. The full-screen header layer also intercepted controls below it because the renderer skipped pointer rules. The adapter now keeps the displayed input value current, forwards native taps to the nearest pressable ancestor and stages the extension's pointer handling. Native inputs behind a modal are removed from display and restored with their value when it closes.
- The simulator displayed the blue focus ring and the full `palworld` query, filtered to one card and retained the query and focus on Enter. Tapping the clear icon restored all ten games and input focus. Site settings opened from the header menu and the footer. The query no longer covered the dialog, and returned on dismissal with its filtered result. All five simulated languages and the strict 20-cover geometry comparison passed. Main package 1,643,583 uncompiled bytes including local DevTools configuration, engine 1,017,983 (1,017,944 compressed WASM, 3,602,798 raw).
- Long card titles and summaries end early without an ellipsis in the simulator. Check actual typography, gestures, input composition, keyboard occlusion, and animation frames on devices. Domain checks, signed distribution and compiled size limits remain open.

### WeChat title overflow and category motion — 2026-12-29

- The extension discarded words at the first line break. For single-line labels with one untransformed style and no attachments or links, the staged encoder now sends the full string and content width. The native text element draws the ellipsis. DevTools showed ellipses on the Glimmith title and the Petit Planet and Palworld summaries. Typing `palworld` after Clear without tapping the field again filtered to one result. Simulated checks cover all five locales, title and summary clipping widths and wrapping notices. The 20 React cover positions and crops still match.
- In the iPhone 12/13 simulator the category label and count jumped to white while the background was still light. Text runs now inherit the container transition. Window captures of All to MMORPG showed intermediate label and count intensities of 133 and 134, then 188 and 187, before settling at 252 and 250. Both faded back on the return tap.
- A Chromium simulation applies the packaged stylesheet to the Mini Program engine's actual button and text styles. Label, count and background colors matched React in both directions at 0, 25, 50, 100, 150 and 200 ms and separately with reduced motion. This does not establish precise timing or reduced motion on WeChat devices. All four web motion profiles and 33 parity tests passed. Main package 1,643,818 uncompiled bytes with local DevTools settings; engine 1,017,234 (1,017,195 compressed WASM, 3,604,960 raw).

### WeChat sign-in field focus — 2026-12-29

- Tapping the envelope in DevTools left the field idle. The simulated icon tap also failed to request focus. The Mini Program now shares the Mac field press handler, so tapping an icon or the field padding focuses the associated input. The password reveal control keeps its own action.
- The simulator opened sign-in from a catalog bookmark. Tapping the envelope and lock moved focus. Outside the solid border the blue minus red channel difference rose through 20, 33, 35 and 37 to 38 for email and through 2, 33, 37 and 38 to 39 for password. Tapping reveal changed the icon and the halo faded. Device timing, interruption and reduced motion remain open. The simulated focus checks, all five locales, category color comparison, 20 cover positions and crops, six Rust tests and formatting passed. Engine 1,017,452 uncompiled bytes (1,017,413 compressed WASM, 3,605,246 raw).

### Interrupted card hover on macOS — 2026-12-29

- The English light React reference at 1200 x 800 and 1x changed the first card's left padding from mean intensity 249 to 242 by 100 ms and 237 at rest under the pointer. The top-right reflection was absent at 100 ms and visible at 150 ms. The Mac replay now exits at 100 ms to check that the tint reverses before the reflection reaches the corner. A second exit at 250 ms checks the visible reflection. On the packaged Mac the corner faded from 117 through 101 to 100 and the padding returned from 237 to 249.
- The 1x Mac replay also passed the six system cursor checks, category and header motion, keyboard focus order, sign-in and settings checks. This establishes the order of the changes and intermediate frames. Exact timing, 2x, native reduced motion and the failing visual comparisons remain open.

### Mac settings cursor and focus order — 2026-12-29

- The 1200 x 800 English light React catalog and the packaged Mac at 1x followed the same ten settings stops: Close, three themes, five languages in catalog order and Local data. The Mac replay checks the focused accessibility element and moves to its center to verify the system hand cursor at each stop. Both confirmation buttons retained arrow cursors. The full interaction replay passed, including both interrupted hovers.

### Mobile menu entrance and stacking — 2026-12-29

- Web and WeChat now share the mobile trigger transition and the 400 ms sheet entrance. The Mini Program renderer uses the Rust controls' identifiers to apply these styles. A separate native input layer previously painted the search placeholder across Discover games. While a sheet is open, a noninteractive text copy draws the query or placeholder behind it. Dismissal restores the input.
- Packaged WXSS in Chromium matched React's menu opacity and transform at 0, 50, 100, 200, 300, 400 and 450 ms, including the 1.00874 scale at 200 ms. Both stayed still with reduced motion. All four web motion profiles passed after rebuilding. Simulated WeChat press, release, dismissal and query preservation passed alongside the five locales and 20 cover comparisons.
- In DevTools the menu background over the orange search button passed through channel values 111, 169, 192, 212 and 229 before settling at 252. The placeholder stopped at the sheet edge. After dismissal, typing `palworld` showed one result with the blue focus ring. These observations do not establish device timing or reduced motion. Main 1,645,072 uncompiled bytes with local configuration; engine 1,017,287 (1,017,248 compressed WASM, 3,605,566 raw).

### Mac search and category text baselines — 2026-12-29

- At both desktop widths the 1x Mac search placeholder and category text sat a pixel below React. The desktop controls now shift up one point at that scale. The capture script parks the pointer in the gutter during idle comparisons and restores it afterwards. The pointer had hovered the fourth card in a trial, invalidating the idle measurement.
- With the same React reference hash at 1280 x 900, search pixels over tolerance fell from 1,282 to 512 and full-screen pixels from 41,736 to 40,707 (3.53%). Exact differences: 567,863 pixels. The larger client was constrained to 1440 x 908 this time: 515 search pixels and 53,241 screen pixels (4.07%) above tolerance, 557,730 exact screen differences. Both screens and eight crops still fail. Category spacing, artwork sampling, font rendering, 1440 x 1000 and Retina checks remain open. The local app signature, full normal-motion interaction replay, formatting and six Rust tests passed.

### Mac category spacing — 2026-12-29

- NSH rounds each text box up to a device pixel. Across five category labels and five counts this made the row 662 points wide instead of React's 655.7. The Mac layout now subtracts the rounded excess from the trailing margin using the localized font advance. At 1x the controls total 655 points. Both captures showed all five complete labels and counts.
- With unchanged React hashes, pixels over tolerance fell from 40,707 to 38,537 (3.35%) at 1280 x 900 and from 53,241 to 51,076 (3.91%) at 1440 x 908. Exact differences: 566,302 and 556,163 pixels respectively. The two screens and eight crops still fail. Native cursor, focus, category, interrupted hover, sign-in and settings checks passed along with signature verification, formatting and six Rust tests.

### Mac artwork crop origins — 2026-12-29

- The Mac now uses the original image dimensions and the same cover calculation as the Mini Program for unzoomed artwork. This places the crop before the renderer rounds the frame. Zoomed covers retain the previous backing-pixel alignment. With the same React hashes, RO3 still has 2,842 and 3,395 pixels above tolerance at the two sizes.
- At 1280 x 900, full-screen pixels above tolerance fell from 38,537 to 32,271 (2.80%). At 1440 x 908 they fell from 51,076 to 44,591 (3.41%). Exact differences: 564,849 and 552,936 pixels. Both screens and all eight crops fail. Two unzoomed covers in the larger sample regressed: Order of the Sinking Star from 491 to 493 pixels and Palworld from 1,510 to 1,748. Inspect image filtering and fractional placement before qualification.
- The Mac interaction replay, local signature, formatting and six Rust tests passed. The rebuilt Mini Program matched all 20 measured cover comparisons, both directions of the category color transition and all five simulated locales. Main 1,645,072 uncompiled bytes with local configuration, engine 1,017,717 (1,017,678 compressed WASM, 3,605,628 raw).

### Interrupted submit motion and Clear search — 2026-12-29

- Chromium matched the submit button scale, arrow displacement, shadow and easing at 0, 50 and 100 ms. On pointer exit at 100 ms, the shadow reversed over 169.62 ms and the transforms over 309.23 ms. The return frames matched React through 350 ms. All four light, dark, normal and reduced motion profiles passed. The desktop search replay also compares the Clear button's cursor and keyboard ring.
- The 1x Mac replay typed a query, tabbed to Clear, checked its blue ring and hand cursor, and pressed Return. The button disappeared, the query emptied and the search field regained focus and its ring. The remaining normal-motion replay passed. Exact Mac submit timing and reduced motion remain open.

### Independent Mac submit easing — 2026-12-29

- The Mac submit shadow used the same overshooting curve as the arrow and button. A separate noninteractive layer now follows React's 350 ms ease while the arrow and button retain their spring curve. The packaged 1x replay tracked button area, arrow position and shadow intensity. The arrow moved 2.17 points at rest on hover. On both entry and exit the transforms passed their destinations while the shadow was still approaching its final intensity. The full normal-motion replay passed. Exact interruption timing and a system Reduce Motion run remain open.
- With the same React reference hashes, search pixels over tolerance fell from 512 to 500 at 1280 x 900 and from 515 to 501 at 1440 x 908. The full screens still fail at 32,252 and 44,570 pixels respectively, as do all eight crops. The rebuilt web package passed all four motion profiles. The catalog and empty-state comparisons remain at 272 within tolerance, 208 aligned geometry checks and 58 exact matches. Both strict suites still fail.

### Footer controls and link feedback — 2026-12-29

- The packaged Mac and web catalog now have six footer tab stops. The wordmark and filing link use a hand cursor; the four dialog buttons use an arrow. The Mac replay checked both tab directions and each cursor. Chromium matched React's focus outline and offset, cursors, filing URL, hover color and underline in light and dark modes with normal and reduced motion. The filing link opened one new tab with the external response intercepted locally.
- About Arkive, Contact us and Update history use temporary React handoffs on Mac and web. Enter opened each expected dialog on the local React site in Chromium. Native dialog implementations, Mac destination verification and WeChat access to these actions remain open. Site settings stays in Rust.
- A wrapped filing link initially displaced the footer by one line at 768 pixels. Constraining the link to its column restored the exact crop and scroll indicator. All eight footer layouts match. The strict web catalog suite still fails. The rebuilt Mini Program passed the simulated interaction checks and all 20 cover rectangles; main and engine packages measure 1,645,072 and 1,017,949 uncompiled bytes respectively.

### Desktop logo focus — 2026-12-29

- Shift+Tab from Discover games now gives the desktop logo a rounded two-pixel ring while its wordmark fades. In the packaged Mac replay, 536 blue pixels appeared around the logo and none remained after Tab returned to Discover games. The remaining normal-motion checks passed.
- Chromium compared desktop and mobile wordmark opacity at 0, 20 and 45 ms, then at the beginning, midpoint and end of the interrupted return. The desktop hand cursor, ring and fade matched React in both themes. Both reduced-motion checks passed separately, including the reference's 0.01 ms ring transition. Mac Reduce Motion remains unverified.

### Desktop dropdown focus — 2026-12-29

- Language and Switch theme now animate the two-pixel inset ring with the row background. Chromium matched React's colors, shadow spread, timing and easing on the first two rows at 0, 45, 90, 135 and 180 ms. Both themes passed, with separate reduced-motion checks. The replay compares the default trigger cursor and the hand on both choices.
- The 1x Mac replay tabbed through Follow system, Light mode and Dark mode. Each row had a blue inset ring and the previous row returned to zero blue pixels. Exact native row animation timing is still open.

### Mac footer line height and spacing — 2026-12-29

- At 1440 x 908 the four Mac footer actions measured 22 points high instead of React's 21.25. Setting the line height on the buttons brought the wave down one pixel. The buttons also use the same measured width correction as the categories, with the footer's normal weight. The two changes reduced the full-screen count above tolerance from 44,570 to 39,553 and then to 38,726 (2.96%, 549,574 exact differences).
- At 1280 x 900 the count was 32,259 (2.80%, 565,256 exact differences). The seven additional pixels since the earlier capture are in the header and category strip. The entire area below those controls was unchanged. React hashes matched at both sizes. Both screens and all eight crops still fail. The packaged 1x replay, signing verification, formatting and six Rust tests passed.

### Mac sign-in field shadows — 2026-12-29

- Both Mac inputs retain their resting shadow under the animated three-pixel halo. At 1200 x 800 in light mode, React's halo, shadow edge and border red channels changed from 252, 249 and 240 to 204, 202 and 13. On the packaged 1x Mac the three samples matched within one level on each field. The replay also checked the inactive field, transfer to Show password, email padding and the password icon. The full normal-motion replay passed.
- The frozen React sign-in panel and NSH both opened and closed in place. Authentication, registration and recovery remain disabled in the pilot pending service integration.

### Mobile menu interruption — 2026-12-29

- The web header now mixes the foreground at 6% and 12% directly. The previous packed alpha rounded the intermediate shades. Chromium compared the button fill and scale, icon rotation, sheet opacity and position on press, open and dismissal. Escape at 100 ms removed the sheet, returned focus to Language and reversed the background over 160.48 ms and the icon over 340.30 ms, matching React. Light and dark modes passed with separate reduced-motion checks.
- The rebuilt web catalog retained 248 comparisons within limits, 200 aligned geometry checks and 51 exact matches. Strict comparison still fails. This browser replay does not establish Mini Program or physical device motion.

### Mobile Menu icon and packaged motion — 2026-12-29

- React replaces the Menu icon with Close immediately, while the Language and Theme icons rotate over 450 ms. The shared header now applies that distinction on entry and exit. The button and sheet keep their own transitions.
- Chromium compared both themes and both motion preferences on web. The Mini Program replay used the actual button and icon styles from the packaged runtime, the measured sheet dimensions and packaged WXSS. At 390 x 844 its light-mode button fill, scale, icon and sheet matched React at 0, 50, 100, 200, 300, 400 and 450 ms, including dismissal and a separate reduced-motion check. This is a Chromium simulation. The five locale simulations and all 20 cover rectangles passed. The main package measured 1,645,072 uncompiled bytes and the engine 1,018,556 bytes.

### Interrupted desktop dropdown hover — 2026-12-29

- The web Language and Switch theme buttons now mix their backgrounds in Oklab at 6% and 10%, matching the React controls. Four intermediate shades had differed by one level on a light background. The replay compares the fill and icon rotation and scale every 30 ms through entry, pointer exit at 90 ms and reversal through 240 ms. Chromium matched both controls in light and dark mode. Both reduced-motion runs passed independently.
- All 248 catalog comparisons stayed within limits, 200 geometry checks aligned and 51 images matched exactly. Header crops retained their previous pixel counts. The strict web comparison remains red.

### Native dropdown hover and cursors — 2026-12-29

- The 1x Mac replay moved from each desktop trigger through the gap to the first two rows. The menu stayed open, the arrow changed to a hand over the choices and moving away closed the menu. Both button fills changed from 236 to 227 in the red channel and back. Both the fill and the icon showed intermediate frames on entry and exit. This does not measure exact native easing or timing. The full normal-motion replay passed.
- A trial fractional translation on the Mac card labels improved the first card but increased pixels over tolerance to 32,341 and 38,955 across the two screens. The trial was removed. The current captures remain at 32,259 and 38,726. Future work should check glyph positioning before rasterization rather than shifting the rendered layer.

### Native Mac dark catalog — 2026-12-29

- Select Dark mode in the English Mac client and run `node frontend/scripts/nsh-parity/desktop.mjs --macos --dark`. This uses a separate `macos-dark` directory, checks the native gutter color and requests dark mode from Chromium. The capture helper positions the window at the top of the usable display before resizing, then restores the original size and position. The app was returned to Follow system after capture.
- At 1x, 33,319 pixels exceeded tolerance at 1280 x 900 (2.89%) and 40,087 at 1440 x 944 (2.95%). Both screens and all eight crops failed. The display still cannot fit the 1440 x 1000 client. The light results are retained separately.

### Web keyboard activation — 2026-12-29

- Holding Space over Clear data, pressing Shift+Tab to Keep it and releasing Space deleted four disposable records in NSH while React preserved them. The web runtime now cancels a pending press on blur and verifies the focused control on release. All four records survived the replay at 1440 and 390 in light and dark mode. Intentional clearing still worked in the isolated contexts.
- Space and Shift+Space on the first game link scrolled down and back without leaving the catalog in Chromium. Enter still opened Palworld. The navigation and memory replay matched React.

### Desktop dropdown dismissal — 2026-12-29

- With the pointer parked on Language or Switch theme, Escape used to reset the icon and change the fill from 10% to 6%. React keeps the tilt, scale and fill until pointer exit. Both controls now match in Chromium under light and dark themes, normal and reduced motion. The 1x Mac retained the hovered fill and icon ink after dismissal and showed intermediate frames on exit.
- The first Mac replay sampled a peak of 114 instead of 116 during the 250 ms card reflection reversal. The complete normal-motion replay passed unchanged on a second run. Native interruption timing remains open. Bundle verification, formatting and six Rust tests passed.
- The Mini Program now limits the mobile transition override to mobile controls. At 844 x 390, the packaged simulation dismissed both dropdowns using the outside layer, reopened them and selected a language and theme in all five locales. The search text survived dismissal. Physical hit testing, timing and non-input focus remain open. The main package measured 1,645,088 uncompiled bytes and the engine 1,018,413 bytes.

### Sign-in label focus and dismissal — 2026-12-29

- Clicking Email or Password focuses the corresponding editor without adding a Tab stop. Chromium matched the React label cursors and focus in both themes and motion profiles. Escape now dismisses the web dialog from the password editor as well as Show password. The 1x Mac normal-motion replay passed both label clicks, checked each field halo, and closed the dialog from the password editor.
- In the packaged Mini Program simulation both labels requested focus for the correct input. Five locale simulations and all 20 cover comparisons passed. The main package measured 1,645,088 uncompiled bytes and the engine 1,017,883 bytes. Keyboard behavior on physical devices remains open.

## Outstanding gates

- WeChat DevTools 2.02.2612010 is installed. The pinned CLI build reported yanked transitive dependencies in the upstream lockfile; review them before release.
- Extend the desktop controls with detail, mobile, breakpoint, error, gesture, accessibility and platform-specific cases as the corresponding pilots are developed. Do not extrapolate the desktop replay to devices.
- Phases 1–2: qualify the shared catalog and interactive map on macOS, web and WeChat before expansion. Mac parity and physical device checks remain open.
- Phases 3–6: shared services, complete journeys, package qualification and recovery are outstanding. No production rollout or React retirement is authorized.
