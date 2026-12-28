# NSH migration progress

Follow the [migration gates](superpowers/plans/2026-12-28-nsh-migration.md) in order. Phase 0 is open. React is the shipping application and rollback path. No NSH target has passed a route.

## Reference and inventory — 2026-12-28

- React reference: `41da73b779dfd9855ef796f043aa6478b7495ff3`. The draft plan commit `50e5d37ff5f41c567eb4968678e83ff631dfa70d` changes documentation only.
- [Coverage](../frontend/scripts/nsh-parity/coverage.json) includes ten deployed hosts and the separate Glimmith hash inside Meta. STS2 and Lost Ark are unpublished. From `frontend/`, run `node scripts/nsh-parity/inventory.mjs` to expand the route-by-target matrix. Each route starts unported. Record changes in `progress` by domain plus path and target, with evidence here. Legacy entries are retained for recovery and direct-entry tests.
- Run `pnpm exec vitest run scripts/nsh-parity scripts/deployed-game-directory.test.mjs --maxWorkers=2` to check publication, local and production cards, catalog classifications, menus, routers, sitemaps and edge sources. The inventory does not prove that a link works on the deployed host.
- Local arm64 macOS, Node 26.9.0, pnpm 11.20.0 frozen install, Playwright 1.62.1 Chromium 151.0.7922.34. Use the fixed Meta, AION2 and Palworld dev ports. With no sibling artifact repositories, set each game's `VITE_DATA_BASE_URL` and `VITE_RESOURCE_BASE_URL` from its deployment row. Do not point the portal at production apps.
- First `pnpm ui:verify --routes`: 22/29. Missing local dialog baseline left the overlay open during subsequent gallery checks. With no prior baselines, `pnpm ui:verify --update-baseline --routes` recorded React candidates, then `pnpm ui:verify --routes` passed 29/29. All seven gallery PNGs were byte-identical between runs. Visual inspection covered both themes and sizes, dialog, hover and focus. This is local evidence only; human baseline approval remains separate. The portal and map captures used live imagery and are not pixel references.

## Toolchain and outstanding gates

Rust 1.97.0 with `wasm32-unknown-unknown` and WeChat DevTools 2.02.2612010 installed. The Mini Program extension at `4818282b7ea42bb5611f1678e175d15293f82438` depends on NSH 0.6 from a moving branch. Its lockfile resolves `f1a9efd4488f368cb24e6fe51dc5ed1f4d1ba24d`; upstream main at `73a65255a7e7efd6df5344f8e415e7b1a46295f0` declares 0.11.1. Test the locked pair before claiming support.

- Phase 0: freeze actual pilot journeys, check replay stability and comparator rejection, and review reference images. Keep raw artifacts in ignored QA storage.
- Phases 1–2: qualify the shared catalog and interactive map on Windows, web and WeChat before expansion. No Windows runner, DevTools launch or physical device result is recorded yet.
- Phases 3–6: shared services, complete journeys, package qualification and recovery are outstanding. No production rollout or React retirement is authorized.
