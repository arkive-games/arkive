# Arkive NSH Migration Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Match the current React UI 1:1 first, then build all published Arkive experiences for native macOS, web and WeChat Mini Program from the same Native Shell (NSH) source revision.

**Architecture:** Keep React serving users and supplying comparison screens throughout migration. Build a Rust NSH application with shared screens and state, platform services, and interchangeable map drawing backends. Qualify one complete user journey on all three targets before expanding the port.

**Tech stack:** NSH Rust API, AppKit, NSH web (HTML/CSS and WebAssembly), a pinned WeChat platform extension, existing Go API and game artifacts, React/Vite and Playwright for references.

**Status:** Phase 1 in progress, 2026-12-29. React reference: `41da73b779dfd9855ef796f043aa6478b7495ff3`. Native macOS, web and WeChat are required. Windows work is deferred until explicitly resumed. Retain its existing implementation and evidence separately.

## What counts as migrated

1. **Appearance takes precedence.** Match the corresponding React desktop or mobile layout at the same usable content size. Preserve the existing information hierarchy, art, copy, icons, fonts, spacing, states, motion and interactions. No new launcher, tabs or native restyling. Exclude only OS or WeChat-owned chrome outside the Arkive content rectangle; verify its insets separately.
2. **All three builds must run.** A route counts only when NSH owns its UI and behavior in a packaged artifact. A platform-specific rendering surface inside an NSH screen is allowed. A React WebView, screenshot, redirect to the existing site or separate WXML application does not count. Keep any temporary bridge explicitly marked as unmigrated.
3. **All public surfaces count.** Include portal, game discovery, account, community and every published game route, tool, encyclopedia, map and history. Track each route family on each target as `unported`, `blocked`, `candidate` or `verified`. A missing target blocks completion. Existing Toy builds remain a separate delivery contract.

### Why Rust and why test WeChat first

[NSH](https://nsh.dev/) TSX uses a different runtime from React. macOS and [web](https://nsh.dev/docs/web) are built-in targets. The [external Mini Program platform](https://github.com/huacnlee/nsh-platform-miniprogram#status) currently runs Rust apps only. Its author describes it as a demonstration without committed long-term maintenance. It lacks app font files, drag/pinch, images on canvas and WebViews. Its example canvas replays drawings as pictures. A successful counter build says little about a map.

Use Rust for the shared UI from the first pilot. Retain the Go service, HTTP contracts, source artwork and data pipelines. Use the current TypeScript code as a behavioral reference with shared test vectors; do not assume React, npm packages or Three.js run in the Mini Program engine. Budget for owning the [platform extension](https://nsh.dev/docs/platform-extensions) if upstream support is insufficient.

## Phase 0 - Freeze the React reference and measure it

**Deliverable:** a versioned coverage manifest and a repeatable comparison, before any UI port.

- [ ] Inventory `frontend/apps/meta/src/sites.ts`, each router, navigation, sitemap, EdgeOne rules and `.github/workflows/deploy.yml`. Start with meta and nine independent game sites (AION2, Palworld, V Rising, RO3, GMZZ, PBZ, OSS, Petit Planet, Silver Palace), plus Glimmith inside meta. Check its hash route separately. Exclude unpublished STS2 and Lost Ark unless publication changes. Fail inventory validation on missing, duplicate or unclassified surfaces.
- [ ] Create `frontend/scripts/nsh-parity/cases.json` and `compare.mjs`. Key cases by host, route, state, record IDs, locale, theme, viewport, scale, input and user scope. Pin the React SHA, data and asset versions, font hashes, clock, map camera and loaded layers. Store expected text, line breaks, rectangles, state transitions and a reviewed image reference for each case. Keep captures and diffs in ignored QA storage, never in source.
- [ ] Start from the local portal at `http://localhost:15172` and its real links. Follow [visual acceptance](../../ui-system/visual-regression.md), including the real component gallery, fixed ports and worktree resource configuration. From `frontend/`, run `pnpm ui:verify --routes`. Treat dynamic captures as evidence only; replay pinned data and decoded images for pixel comparisons. Report missing assets as failures.
- [ ] Prove the comparator rejects a shifted icon, wrong CJK wrap, missing tile, stale fixture and mismatched viewport, and accepts two stable reference runs. Run the existing gallery and the new cases separately. Review React changes during migration as explicit baseline revisions and rerun affected cases before rollout.

**Exit:** reproducible React references for the pilot and complete inventory for later waves. A gallery pass alone cannot certify a game page.

### Acceptance applied in every subsequent phase

| Check | Required evidence |
| --- | --- |
| Viewports | Desktop 1440x1000 and 1280x900; 767/768 breakpoint pair; 320x844, 390x844, 430x932 and 844x390. Use matching real device content sizes in addition. Check macOS at 1x and 2x backing scales. |
| Content | Both themes, zh-CN and en-US where supported, long labels and CJK fallback, real shortest/longest and missing values. Check every supported locale before release. Respect language-limited routes. |
| Pixels | Compare each stable screen and critical crop to React at matching physical dimensions. Target zero visual differences. Apply the existing per-channel tolerance of 16 and maximum 0.1% changed pixels per image as rejection limits. Also report exact changed pixels and inspect overlays. Never average failures across screens. |
| Geometry | Require identical logical positions, dimensions, line breaks, icon alignment, artwork crops, marker anchors and stacking. Report fractional device rounding separately. Fail even below pixel limits for a displaced control, wrong font, clipped text or visible mismatch. |
| Interaction | Capture idle, hover/focus where applicable, pressed, selected, disabled, loading, empty, error, retry and overlay states. Compare scrolling, back, keyboard, touch, pointer cursors, focus rings and motion. Compare timing, easing, intermediate frames, interruption and endpoints with normal motion; test reduced motion separately. Test focus order, contrast and accessible names. |

Compare React on the same OS/device wherever possible. Wait for actual fonts, data, images and tile readiness. Capture raw and aligned images without scaling or masking Arkive pixels. Different text rasterizers may prevent bit-identical output. Record those differences separately; an unexplained diff or failed limit blocks parity. Any proposed change to acceptance needs an explicit product decision. Never regenerate React expectations from NSH.

## Phase 1 - Build one real screen three ways

**Deliverable:** the same game catalog card, search input, focus state and detail sheet on macOS, web and WeChat, using real artwork, icons and localized labels.

- [ ] Create the pilot in `frontend/nsh/`, outside automatic Vite app discovery. Pin Rust, the NSH CLI/crates and the matching extension revision in toolchain and lock files. Record the supported version pair and who will maintain the extension. Put shared composition in `src/screens/`, token mapping in `src/ui/` and device services in `src/platform/`.
- [ ] Extract a small catalog fixture from the Phase 0 data. Render the exact sizes, type weights, corners, image crop, search behavior and transitions. Compare macOS and browser captures against React before completing the remaining components.
- [ ] In the WeChat extension, prove both measurement and drawing use the same Arkive font versions and CJK subsets. Test fallback, late font loading, scroll, safe areas, input method composition and keyboard dismissal. If missing, implement and test the necessary font and input support in a pinned extension fork before proceeding.
- [ ] From the pilot directory, verify the pinned CLI commands below. Record commit, lock versions, package sizes, logs and runtime screenshots. Test a clean macOS install, static web server and imported WeChat DevTools project plus real Android and iOS devices. Validate request/download domains and actual package limits with checks enabled.

```text
nsh run --target macos
nsh package --target macos
nsh package --target web
nsh package --target miniprogram --out dist
```

**Exit:** all three packages launch and pass the same card and interaction cases. If the Mini Program cannot reproduce typography or fit a representative package, stop expansion. Measure the gap and cost of a maintained extension before committing to more screens.

## Phase 2 - Prove the hardest journey: portal to Palworld map and back

**Deliverable:** an interactive, tiled map with live input and deterministic replay, driven by the Phase 1 catalog on every target.

- [ ] Export reference cases from `frontend/packages/map-engine-gl/src/core/` for camera bounds, coordinate transforms, cursor-centered zoom, pinch anchoring, tile selection, marker priority and hit testing. Include edges, fractional zoom, high DPI and resize. Port the math into `frontend/nsh/src/map/` and require identical selected IDs and projected anchors before drawing.
- [ ] Define one frame description: camera, ordered visible tiles, marker sprites, vectors and labels. Prototype a native macOS drawing surface and a web canvas inside the NSH view. For WeChat, extend the platform with an actual on-screen canvas, decoded tile images and touch start/move/end/cancel. Keep frame updates on the rendering side; measure bridge traffic instead of sending the full view tree or a new screenshot per frame.
- [ ] Replay a fixed route: enter from the portal, search, filter, drag, wheel or pinch, select a dense marker, open and dismiss its detail, rotate or resize, return and reopen. Check late tiles, lost touches, interrupted zoom and background/resume. Compare both settled frames and intermediate gesture positions with React.
- [ ] On matched devices and data, record cold and warm time to usable map, p95 frame time and input latency, peak memory and package growth. Compare multiple runs to React, using mobile web on the same phone for the Mini Program. Block regressions outside measured run-to-run variation, memory growth across repeated visits or any missing interaction.

**Decision:** advance only with passing visuals and functional evidence from all three targets. If a target fails, publish a gap list, keep React active and limit further work to fixing that blocker. Reassess with an explicit engineering estimate for extension ownership, delivery size and the measured cost per screen family. Do not extrapolate a completion date from a desktop-only demo.

## Phase 3 - Turn pilot code into shared Arkive UI and services

- [ ] Use the [site specification](../../ARKIVE_SITE_SPEC.yaml) and [UI index](../../ARKIVE_UI_INDEX.md) to locate the authoritative tokens, breakpoints, map, mobile, state and moderation rules. Generate Rust values from existing semantic tokens and reuse original SVGs and font assets. Record any React/spec conflict separately; resolve the reference before porting the disputed state.
- [ ] Rebuild the actual `frontend/packages/ui/` and `map-shell/` components in dependency order: typography and icons, controls, search, cards, navigation, dialogs and map sheets. Add each to an NSH gallery opposite the React gallery. Replay keyboard, pointer and touch state sequences with the same case IDs.
- [ ] Generate a platform-neutral registry from the portal's existing publication data. Preserve IDs, host and path, hash/query semantics, locale constraints, asset roots and device-specific links. Verify direct entry and round-trip navigation for each route, including Glimmith. Keep platform code out of game screens.
- [ ] Implement API, asset, session, navigation and storage adapters against `api-core`, `auth`, `data-contract` and `state-memory` fixtures. Replay stale sessions, storage denial, failed saves and account switching. Preserve current device versus account scopes. Verify real Go endpoint enablement separately from generated types. Test a reversible migration of stored browser progress before changing any production keys.

**Exit:** shared components match their React counterparts, pilot screens still pass, and all three builds use the same route and state contracts.

## Phase 4 - Migrate complete journeys in waves

For each wave, add a failing React-derived case first, port one route family at a time, run its parity checks on each target and commit the tested slice separately. A shared fix reruns every affected host plus an unaffected control. Keep deployment independent from these commits.

| Wave | Scope | Proof before closing |
| --- | --- | --- |
| A | Meta home, All Games, Tool Library, navigation and Glimmith | Follow every visible card and tool, restore filters and scroll, exercise hash back/refresh and test unpublished exclusions. Track still-unported destinations. |
| B | Petit Planet content and tools, Palworld and AION2 full map flows | Search to record and back, calculator results against stored examples, saved progress, layer switches, dense markers, mobile sheets and missing assets. |
| C | V Rising, RO3, GMZZ, PBZ, OSS and Silver Palace | Run every registered route family and unique tool against real data. Verify each host's resource paths, guide languages, About and histories. Recheck all earlier links end to end. |
| D | Account, favorites, settings, community, reporting and moderation across hosts | Test guest, real login, role restrictions, logout, interrupted writes, retry, draft recovery and visibility transitions. Separate fixtures from real-service evidence. |

- [ ] Reconcile the matrix against current publication data after each wave. Add any newly shipped feature before declaring coverage. For WeChat, verify the permitted account and content scope early; a restricted feature remains blocked, never silently removed from the denominator.

**Exit:** every published journey passes on all three targets with no React dependency in the migrated path.

## Phase 5 - Qualify release artifacts

- [ ] **macOS:** build a signed, notarized app on a clean Mac. Exercise clean install, upgrade, deep links, standard and Retina displays, keyboard, mouse and trackpad, resume, update failure and downgrade with existing data.
- [ ] **Web:** generate per-host outputs from the shared app. Verify direct loads, refresh, history, first response, canonical URL, title, indexable content, sitemap, snapshot rules, static asset headers and navigation analytics against the owning router, EdgeOne config and prerender scripts. Test bare, query, slash and index variants. Treat missing indexed content or a blank initial page as blocking.
- [ ] **WeChat:** package the full registry with remote game data and images. Measure compressed code, WASM and subpackages with DevTools; verify supported splitting before relying on it. Test production domain checks, sharing to a specific record, cold restart, low memory, device back, touch and login on iOS and Android. Resolve filing, category, privacy and review requirements before publication.
- [ ] Add a three-target CI matrix tied to one SHA and lock set. Attach a route coverage summary, diff reports, package sizes and manual device evidence. Run the existing React controls from `frontend/`: `pnpm check:ui`, `pnpm check:analytics`, `pnpm test --maxWorkers=2`, affected builds, `pnpm check:game-navigation` and `pnpm ui:verify --routes`. These controls complement the NSH checks; they cannot certify NSH.

**Exit:** three independently installable or servable artifacts from one revision, no missing matrix entries, no unreviewed differences, and a rehearsed recovery path.

## Phase 6 - Release gradually and retain rollback

- [ ] Start with internal builds, then an opt-in macOS cohort, isolated web preview and WeChat experience build. Compare crashes, failed loads, login, completed journeys, map responsiveness and lost progress with the established controls before widening any release.
- [ ] Rehearse restoring the prior web artifact per host, reverting the macOS channel and disabling or reverting the Mini Program release through available platform controls. Preserve old data readers. Stop rollout on a visual regression, broken public link, data loss or unqualified target.
- [ ] Retain React through at least one full release cycle with successful upgrades and restores. Retire a route only after its three targets pass, its recovery window closes and remaining consumers such as Toy have their own supported path.

**Completion:** a clean checkout builds all three targets, every public case is verified against the approved React reference, and no user journey requires React to render an NSH screen.

## Review focus

Check for false matches caused by different font metrics (Phase 1), a picture replacing interactive tiles (Phase 2), progress leaking between accounts (Phase 3), missed hash-only content (Phase 4), and a web build that looks correct after navigation but fails direct entry (Phase 5).
