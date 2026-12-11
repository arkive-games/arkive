# Encyclopedia

## Desktop shell and search

Reference: [Ragnarok 3 Talents](https://ro3.arkive.games/talents).
After shared top navigation: left category/subsection directory beside right
category filters/search, then game-owned content. Do not repeat the selected
category as a right-side title/intro. Search only the current category, e.g.
Talents searches talents, not the whole encyclopedia.
Use the shared capsule search and quiet directory toggle from the visual
foundations. Every new game encyclopedia uses the shared quiet directory
appearance by default; the framed appearance is a reviewed legacy exception.
Do not add click/hover tutorials, implementation commentary or visible
result-total summaries. Actual game descriptions and progress remain.

Reuse the actual game shell, not an older local approximation: wordmark, game
icon/name chip, then game-owned links (RO3: Home, Encyclopedia, Build Manual),
with current section active. Flush-top geometry and ordinary footer follow
[Visual foundations](visual-direction.md#shells-footers-and-boundaries).

One primary document scroller; detail surfaces may scroll internally. At the
desktop directory breakpoint, use the full workspace width for the directory
and results together. Use single-edge `scrollbar-gutter: stable` and bind the
left outer gutter, the rail-to-content column gap, and the right outer gutter
(measured to the scrollbar inner edge) to the same `--arkive-encyclopedia-desktop-gutter`
token, fluid between `space-4` and `space-6`. When the directory is hidden,
retain the ordinary mobile page gutters.
Folding a directory keeps its leading guide and each top-level icon left edge
and center on the same horizontal coordinate; nested entries retain their hierarchy.
Shared states come from [States](state-matrix.md);
loading reserves geometry and errors retain query/filters.
The complete filter region, including any selected-condition row, ends one
`space-4` below the first result surface. This 1rem/17px rhythm is calibrated
from the production Paldeck and applies to every encyclopedia page; page-owned
tables, cards and detail panels must not add a second top margin.

The Palworld pal catalog shows 64 records per desktop page and 24 per phone
page, with independent resumable paging. Desktop facets share one muted pill
track on the left, with the shared capsule search on the right. Both use the
catalog control geometry and text-sm labels. Elements, work suitability,
reaction, size and sleeplessness remain directly available on the same row;
keep the drop picker as a peer entry. Mouse hover opens a facet without stealing
input focus, and leaving the trigger/panel closes it after a short transit delay.
Keyboard focus, Arrow Down and Escape work, while touch opens by activation.
Only one facet panel opens at a time. Show aligned options without redundant visible
panel titles. Inline options have no decorative icons, checkmarks, label borders or
local button variants; opened popover options retain their thin surface border.
Selected facets remain visible below
with individual removal and Clear filters. Pagination belongs below the results;
search and filter changes start at page one. Do not add a grid/list switch.
When multiple facets are selected, show the localized selected-condition summary
inside the same filter region; its Clear action follows the active site locale.
Keep original Pal thumbnails and compact metadata/name regions.
Palworld finite filter groups reuse the catalog facet primitives from
`@gamemap/ui` across Paldeck, skills, items, buildings, merchants, quests,
raids, research and fishing. Row counts follow measured localized content,
including selection indicators, rather than category-specific column counts.
Active Skills supplies element, type and skill-fruit choices on the left and
keeps category search on the right; it must not fork the interaction or styling.
Facet popover sizing and balanced row layout follow
`catalog_controls_and_copy.facet_popovers` in the
[UI foundations](../ARKIVE_UI_FOUNDATIONS_SPEC.yaml): content-sized surfaces,
a 19.5rem outer width cap, and automatic row counts instead of per-facet columns.
Searchable drop results use the documented large-set exception. The current
single-facet rule is authoritative: item, building, merchant and research pages
render their options directly in the shared track and omit the repeated facet
label; multi-facet pages keep first-level labels as their menu controls.
The directory uses collapsible parent groups with indented child links and
game-owned artwork. When the quiet directory collapses, retain each parent's
artwork and directly available child icon links with accessible names/tooltips.
Parent toggles still fold their own children, without navigation or filter reset.
Use a simple directional chevron for the overall expand/collapse control.
Encyclopedia remains the highest directory level, with its original text-2xl
title and orange leading bar. Align that title box with the desktop toolbar top;
both inherit the shared content-page top-space token below navigation.
The directory rail uses the content-page start directly and does not add a local
top offset. Every page uses `space-4` between the complete filter region and its
first result surface, including any page-owned tab row; cards and detail panels
must not introduce a second page-level gap.
The shared `arkive-content-page` utility owns the top-space token. Game-owned
encyclopedia wrappers must not add local top padding or margin before their first
filter, tab, or content surface.

## Desktop sidebar

Start expanded with icons, labels and relevant children. Adjustable provisional
values, initially calibrated from RO3:

```css
--arkive-encyclopedia-rail-expanded: 11.5rem;
--arkive-encyclopedia-rail-collapsed: 2.75rem;
```

Collapse shows only primary icons, hides labels/inline children and releases
content width. Keep expand control, selected indication and accessible icon
names. Presentation collapse/loading must retain selected branch, search and
filters. Hide the directory scrollbar while retaining wheel, touch and keyboard
scrolling so long game directories remain fully reachable.
Structural reference: supplied [ZCOOL](https://www.zcool.com.cn/recommend#tab_anchor)
screenshots; do not borrow its branding.

The shared owner is `frontend/packages/map-shell/src/ArkiveEncyclopediaWorkspace.tsx`.
The component owns rail geometry, selected state, collapse behavior, and the
quiet appearance. Each game owns only its directory inventory, localized labels,
artwork, and link renderer. A new game must use the quiet appearance and may use
the framed appearance only after an explicit reviewed exception is added here.

For a new game, mount one `ArkiveEncyclopediaWorkspace` inside
`ArkiveContentPage`. Pass localized `groups`, the current route key as
`active`, the desktop fold preference and its setter, localized accessible
labels, and a `renderLink` that forwards the supplied class and children.
Put the existing toolbar and results in the workspace children. Do not wrap
the rail in a second width cap, set per-game edge padding, or center individual
folded links. The shared `--arkive-encyclopedia-desktop-gutter` token applies
only when the desktop rail is present. Embedded directories keep their host
geometry; phones retain their existing navigation and document scroller.

## Details and returning

Content schemas, graphs/tables/cards, detail page/panel/dialog and information
layout remain game/content-specific. Related-record links remain open.
Returning or closing detail restores game/category/subsection, query, filters,
page/reveal depth and stable scroll position. Restore data/depth before position.
Use `session_context` and precedence/lifetimes in
[State memory](../ARKIVE_STATE_MEMORY_SPEC.yaml); no extra cross-device promise.

## Mobile

Composition is deferred. Do not specify a drawer, icon rail, toolbar reflow or
content schema from the desktop design. Existing mobile pages are retained references, not a finished shared standard
or authorization to reconstruct them now.

## Local adoption status

The six scoped game spaces use the shared desktop directory/search shell and
applicable return-memory adapters. Local closeout covers 47 category routes for
shell/overflow and representative collapse/query/reload/no-match flows; it does
not certify every record, future category or mobile design. New categories must
bind their own browsing scope and readiness before scroll restoration.
See [Adoption](adoption.md) for remaining acceptance and the
[implementation archive](reconciliation.md#local-implementation-evidence-through-2026-11-15)
for per-game coverage, migration details and historical STS2 fixture limitations.
