# Bootstrap Arkive

Clone `arkive-games/arkive` once. This monorepo contains the frontend, Go API
and extractors. Start work in a dedicated worktree from `origin/master`; see
[AGENTS.md](AGENTS.md) for signing and branch requirements. Check the current
root, branch and worktree list before installing dependencies.

## Web workspace

Use the Node release in [CI](.github/workflows/ci.yml) and the pnpm version
pinned by [the workspace](frontend/package.json). Run from `frontend/`:

```sh
pnpm install --frozen-lockfile
node scripts/app-inventory.mjs
pnpm test
pnpm dev:meta
```

Probe the fixed ports first. Use the portal at http://localhost:15172 and
start the target with `pnpm dev:<app>` in another terminal. Verify the target
in its `vite.config.ts` and the card in [sites.ts](frontend/apps/meta/src/sites.ts);
check local environment overrides if they disagree. For data-backed games,
obtain authorized artifact checkouts separately and set the paths supported
by that Vite config (for example `DATA_DIR` and `RESOURCE_UI_DIR`). Do not
commit credentials or private exports. A bundled guide may need neither repo.

Use `pnpm lint:<app>` and `pnpm build:<app>` for focused checks. For directory
changes build every app, then run the [launch checks](docs/ui-system/product-structure.md).
CI discovery does not grant permission to deploy.

## Optional services and tools

- Follow [the Go setup](backend-go/README.md) and [release order](docs/backend-capability-handoff.md).
  Never start or deploy the retired Python service. Do not shut down the
  whole legacy compose project: Go shares its PostgreSQL and Redis.
- For extraction use Python and uv per [tools/pyproject.toml](tools/pyproject.toml).
  From `tools/`, run `uv sync --locked` and `uv run pytest tests/test_public_sample.py`.
  CI collects both encyclopedia modules in importlib mode and runs export-free
  samples. In authorized environments also verify real versions, stable IDs,
  locale joins and referenced resources against the corresponding export.
- Edit agent rules in `.apm/instructions/`, compile with the APM release pinned
  in CI, and review both root and tools outputs. CI compares regenerated files
  in a fresh checkout, ignoring only the generated build identifier.
