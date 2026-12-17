# ArcheAge Chronicles

Local Arkive atlas and searchable client database. The first screen is the map;
/wiki contains the localized catalogs and the complete CMS database.

## Development

From frontend, run pnpm dev:archeage and open http://localhost:15182.
The Arkive homepage at http://localhost:15172 links here in development only.
Production keeps this game hidden until its data hosts and deployment exist.

Vite finds the sibling data-archeage and resource-archeage directories from the
main Git checkout, including when launched inside a worktree. Override them with
ARCHEAGE_DATA_DIR and ARCHEAGE_RES_DIR. Production uses VITE_DATA_BASE_URL and
VITE_RESOURCE_BASE_URL; it does not bundle the client data or art.

The six locales with translated client catalogs are en-US, ja-JP, ko-KR, pt-BR,
zh-CN and zh-TW. Site controls cover all six. An untranslated source string falls
back to English when available. The de/fr/es-ES/ru CMS folders in this export are
Korean placeholders and have no corresponding translated locres, so they are not
presented as translated languages.

## Content

The app uses the shared Arkive shell, WebGL map engine, account control, theme,
language preferences and state-memory storage. Completion is durable device
progress; filters are preferences, and the camera is recent activity. Catalog
filters live in the URL, and marker links carry the group and stable marker ID.

The data pipeline owns all world coordinates and map metadata. Gathering points
require their sector offset; NPCs and authored spot objects already have absolute
positions. Multiple quest/world phases can occupy the same location. The client
is the source for presence and text, not proof of current in-game availability.

Source fields, unresolved references and unfinished client text remain available
in the complete database. Character abilities are in PerkNode; Skill contains
lower-level combat records. Recipes link to Item for outputs and ingredients.

## Validation

- pnpm --filter archeage build
- pnpm --filter archeage lint
- pnpm exec vitest run apps/archeage/src
- pnpm check:analytics

Public deployment requires the artifact hosts, a direct-upload EdgeOne project,
DNS, the project-board App option, and the backend game-key migration. No
production deployment is configured by this local preview.
