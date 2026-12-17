import {
  BookOpen,
  Coins,
  Contact,
  Gauge,
  Grid3X3,
  Hammer,
  Link2,
  Package,
  Route,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

export type NavKey =
  | '/'
  | '/tools/build'
  | '/traintrade'
  | '/managedtrade'
  | '/tools/traintrade-station'
  | '/utopia'
  | '/fusion'
  | '/reforge'
  | '/score'
  | '/tools/league-points'
  | '/autochess'
  | '/autochess/chess'
  | '/autochess/bonds'
  | '/autochess/items'
  | '/autochess/talents'
  | '/secretpartners'
  | '/fellows'
  | '/fellows/relations'
  | '/changelog'

export interface NavEntry {
  key: NavKey
  /** The label the menus use, and the home page tile's caption. */
  labelKey: string
  /**
   * The home tile's picture: a path under the resource repo, without the
   * extension. Real game art, one piece per page, chosen so a reader can find a
   * page by what it looks like before reading its name.
   */
  art: string
  /** The home page's one-line caption under the label; tools and wiki pages only. */
  descKey?: string
  /** The glyph the mobile strip's sheets use, where game art would be too busy. */
  icon: LucideIcon
}

export interface NavGroup {
  /** Not a route — the dropdown's own id, and the mobile group tab's. */
  key: string
  labelKey: string
  icon: LucideIcon
  children: NavEntry[]
}

/**
 * The site in three kinds of page, and the one mode big enough to be its own.
 *
 * Grouped by what a page *does* rather than which game system it covers: a
 * calculator you fill in is a tool, a catalogue you look things up in is the
 * wiki. The earlier bar grouped by system (Train Trade held both its goods list
 * and its planner) and then ran out of systems, which is how a Reference menu
 * came to hold a calculator. Routes are untouched, so every existing link still
 * lands.
 *
 * The desktop bar, the mobile strip and the home page all draw from this one
 * list. Three hand-kept copies is how they drifted apart before.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    key: 'tools',
    labelKey: 'nav.tools',
    icon: Wrench,
    children: [
      { key: '/tools/build', labelKey: 'builds.title', descKey: 'builds.description', art: 'builds/Bard_Skill_03', icon: Swords },
      // Goods art, since the planner is about what you carry between stations.
      { key: '/tools/traintrade-station', labelKey: 'nav.stationTool', descKey: 'home.desc.stationTool', art: 'icons/2000270', icon: Route },
      // Equipment, which is what the calculator scores.
      { key: '/score', labelKey: 'nav.score', descKey: 'home.desc.score', art: 'icons/3250455', icon: Gauge },
      { key: '/tools/league-points', labelKey: 'nav.league', descKey: 'home.desc.league', art: 'icons/3200663', icon: Trophy },
    ],
  },
  {
    key: 'wiki',
    labelKey: 'nav.wiki',
    icon: BookOpen,
    children: [
      { key: '/traintrade', labelKey: 'trainTrade.title', descKey: 'home.desc.traintrade', art: 'icons/2000235', icon: Package },
      // A trade-war specialty, so the two trade modes are told apart by their goods.
      { key: '/managedtrade', labelKey: 'managedtrade.title', descKey: 'home.desc.managedtrade', art: 'icons/2000292', icon: Coins },
      // One entry for both Connections pages: the menu is a single level, and
      // Roster and Relations switch between each other from their own tab control.
      { key: '/fellows', labelKey: 'nav.fellows', descKey: 'home.desc.fellows', art: 'fellows/7_Klein', icon: Contact },
      { key: '/secretpartners', labelKey: 'secretpartners.title', descKey: 'home.desc.secretpartners', art: 'secretpartners/100', icon: Users },
      { key: '/utopia', labelKey: 'nav.utopia', descKey: 'home.desc.utopia', art: 'utopia/Rogue_Common_05', icon: Users },
      { key: '/fusion', labelKey: 'fusion.title', descKey: 'fusion.desc', art: 'icons/2085102', icon: Sparkles },
      { key: '/reforge', labelKey: 'nav.reforge', descKey: 'home.desc.reforge', art: 'icons/3210613', icon: Hammer },
    ],
  },
  {
    key: 'autochess',
    labelKey: 'nav.autochess',
    icon: Grid3X3,
    children: [
      { key: '/autochess', labelKey: 'autochess.rules.navTitle', art: 'autochess/skills/Bard_Skill_04', icon: ScrollText },
      { key: '/autochess/chess', labelKey: 'autochess.pieces.title', art: 'autochess/skills/Rogue_Common_13', icon: Swords },
      { key: '/autochess/bonds', labelKey: 'autochess.bonds.title', art: 'autochess/items/2001892', icon: Link2 },
      { key: '/autochess/items', labelKey: 'autochess.items.title', art: 'autochess/items/2002125', icon: Shield },
      { key: '/autochess/talents', labelKey: 'autochess.talents.title', art: 'utopia/Rogue_Common_10', icon: Sparkles },
    ],
  },
]

/** Connections has one top-menu entry and two game-owned reference pages. */
export const FELLOW_REFERENCE_TABS = [
  { to: '/fellows', labelKey: 'fellows.title', icon: Contact },
  { to: '/fellows/relations', labelKey: 'fellows.relationsTitle', icon: Link2 },
] as const
export const ENCYCLOPEDIA_GROUPS = NAV_GROUPS.filter(group => group.key === 'wiki' || group.key === 'autochess')
export const isEncyclopediaSection = (active: NavKey, tab?: string) =>
  !(active === '/managedtrade' && tab === 'calculator') &&
  (active === '/fellows/relations' || ENCYCLOPEDIA_GROUPS.some(group => group.children.some(entry => entry.key === active)))

/**
 * Whether a menu entry is the page being shown. Exact match, except that the
 * single Connections entry stands for both of its pages.
 */
export function isCurrent(entry: NavKey, active: NavKey): boolean {
  if (entry === '/fellows') return active === '/fellows' || active === '/fellows/relations'
  return entry === active
}
