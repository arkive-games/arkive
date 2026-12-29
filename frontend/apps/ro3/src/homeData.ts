import type { NavKey, WikiView } from './navigation'
import homeSkills from './assets/home/skills.webp'
import homeTalents from './assets/home/talents.webp'
import homeCards from './assets/home/cards.webp'
import homePets from './assets/home/pets.webp'
import homeMonsters from './assets/home/monsters.webp'
import homeEquipment from './assets/home/equipment.webp'
import homeSouls from './assets/home/souls.webp'
import emblemSwordman from './assets/home/emblems/swordman.webp'
import emblemMagician from './assets/home/emblems/magician.webp'
import emblemArcher from './assets/home/emblems/archer.webp'
import emblemAcolyte from './assets/home/emblems/acolyte.webp'
import emblemThief from './assets/home/emblems/thief.webp'
import emblemMerchant from './assets/home/emblems/merchant.webp'

export const OFFICIAL_SITE_URL = 'https://game.bilibili.com/ro3/'
export const OFFICIAL_NEWS_URL = 'https://game.bilibili.com/ro3/news/'
export const OFFICIAL_GUILD_RALLY_URL = 'https://game.bilibili.com/ro3/GuildRally'

/**
 * Origin Test milestone cutoffs in China Standard Time (UTC+08:00).
 * Guild rally recruitment closes at the end of 2027-01-10 (or earlier if full),
 * and the Origin Test opens on 2027-01-15.
 */
const RECRUITMENT_DEADLINE_MS = Date.parse('2027-01-10T23:59:59+08:00')
const ORIGIN_TEST_START_MS = Date.parse('2027-01-15T00:00:00+08:00')

export type OfficialMilestonePhase = 'recruiting' | 'upcoming' | 'expired'

export function resolveOfficialMilestone(now: Date = new Date()): OfficialMilestonePhase {
  const time = now.getTime()
  if (time <= RECRUITMENT_DEADLINE_MS) return 'recruiting'
  if (time < ORIGIN_TEST_START_MS) return 'upcoming'
  return 'expired'
}

export type OfficialNewsKind = 'preview' | 'event' | 'notice'

export interface OfficialNewsItem {
  id: string
  kind: OfficialNewsKind
  date: string
  shortDate: string
  url: string
}

export const OFFICIAL_NEWS: readonly OfficialNewsItem[] = [
  {
    id: '18752',
    kind: 'preview',
    date: '2026-12-22',
    shortDate: '12-22',
    url: 'https://game.bilibili.com/ro3/news/#news_detail_id=18752',
  },
  {
    id: '18751',
    kind: 'event',
    date: '2026-12-22',
    shortDate: '12-22',
    url: 'https://game.bilibili.com/ro3/news/#news_detail_id=18751',
  },
  {
    id: '18748',
    kind: 'notice',
    date: '2026-12-21',
    shortDate: '12-21',
    url: 'https://game.bilibili.com/ro3/news/#news_detail_id=18748',
  },
]

export interface HomeWikiEntry {
  view: WikiView
  key: NavKey
  art: string
  tone: 'amber' | 'sky' | 'slate' | 'rose' | 'violet' | 'gold' | 'teal'
  tier: 'primary' | 'secondary'
}

export const PRIMARY_WIKI_ENTRIES: readonly HomeWikiEntry[] = [
  { view: 'skills', key: 'wiki-skills', art: homeSkills, tone: 'amber', tier: 'primary' },
  { view: 'cards', key: 'wiki-cards', art: homeCards, tone: 'sky', tier: 'primary' },
  { view: 'equipment', key: 'wiki-equipment', art: homeEquipment, tone: 'slate', tier: 'primary' },
]

export const SECONDARY_WIKI_ENTRIES: readonly HomeWikiEntry[] = [
  { view: 'talents', key: 'wiki-talents', art: homeTalents, tone: 'rose', tier: 'secondary' },
  { view: 'pets', key: 'wiki-pets', art: homePets, tone: 'violet', tier: 'secondary' },
  { view: 'monsters', key: 'wiki-monsters', art: homeMonsters, tone: 'gold', tier: 'secondary' },
  { view: 'souls', key: 'wiki-souls', art: homeSouls, tone: 'teal', tier: 'secondary' },
]

export const ALL_HOME_WIKI_ENTRIES: readonly HomeWikiEntry[] = [
  ...PRIMARY_WIKI_ENTRIES,
  ...SECONDARY_WIKI_ENTRIES,
]

export type ClassLineId = 'swordman' | 'magician' | 'archer' | 'acolyte' | 'thief' | 'merchant'

export interface HomeClassEntry {
  id: ClassLineId
  defaultRouteId: string
  emblem: string
}

export const HOME_CLASS_ENTRIES: readonly HomeClassEntry[] = [
  { id: 'swordman', defaultRouteId: 'blade', emblem: emblemSwordman },
  { id: 'magician', defaultRouteId: 'fireEarth', emblem: emblemMagician },
  { id: 'archer', defaultRouteId: 'marksman', emblem: emblemArcher },
  { id: 'acolyte', defaultRouteId: 'support', emblem: emblemAcolyte },
  { id: 'thief', defaultRouteId: 'cross', emblem: emblemThief },
  { id: 'merchant', defaultRouteId: 'artillery', emblem: emblemMerchant },
]
