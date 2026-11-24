import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { createLanguagePreference, detectLanguagePreference } from '@gamemap/state-memory'
import { bindArkiveDocumentLocale } from '@gamemap/map-shell'

/**
 * Languages offered in the switcher.
 *
 * These are the languages the game itself ships text for, plus zh-TW — which
 * the game does not ship, so its game data falls back to zh-CN (see
 * `loadBundle`). UI strings exist for en-US / zh-CN / zh-TW; the rest fall back
 * to English chrome around fully localized game text, which is the useful half.
 */
export const LANGUAGES = [
  'en-US', 'zh-CN', 'zh-TW', 'ja-JP', 'ko-KR', 'de-DE', 'es-ES', 'es-MX',
  'fr-FR', 'it-IT', 'pl-PL', 'pt-BR', 'ru-RU', 'th-TH', 'tr-TR',
] as const
export type Language = (typeof LANGUAGES)[number]

export const LANGUAGE_LABELS: Record<Language, string> = {
  'en-US': 'English',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  'ja-JP': '日本語',
  'ko-KR': '한국어',
  'de-DE': 'Deutsch',
  'es-ES': 'Español',
  'es-MX': 'Español (LA)',
  'fr-FR': 'Français',
  'it-IT': 'Italiano',
  'pl-PL': 'Polski',
  'pt-BR': 'Português (BR)',
  'ru-RU': 'Русский',
  'th-TH': 'ไทย',
  'tr-TR': 'Türkçe',
}

const en = {
  siteTitle: 'Slay the Spire 2 Wiki',
  brand: 'Arkive.games',
  brandSlogan: 'Sail Games With Us.',
  brandHome: 'Arkive guide home',
  login: 'Log in',
  more: 'More',
  back: 'Back',
  loadError: 'Failed to load data. Please try again later.',
  loading: 'Loading…',
  notFound: 'Not found.',
  themeAuto: 'Auto',
  themeLight: 'Light',
  themeDark: 'Dark',
  themeMenu: 'Theme',
  languageMenu: 'Language',
  encyclopedia: { title: 'Spire Wiki', collapse: 'Collapse directory', expand: 'Expand directory', gameVersion: 'Game {{version}}' },
  taxonomy: {
    colorless: 'Colorless', curse: 'Curse', event: 'Event', quest: 'Quest', status: 'Status', token: 'Token',
    attack: 'Attack', skill: 'Skill', power: 'Power', ancient: 'Ancient', basic: 'Basic', common: 'Common',
    uncommon: 'Uncommon', rare: 'Rare', self: 'Self', anyenemy: 'One enemy', allenemies: 'All enemies',
    none: 'None', random: 'Random', anyally: 'One ally', allallies: 'All allies',
  },
  nav: { home: 'Home', cards: 'Cards', characters: 'Characters', changelog: 'Changelog' },
  siteInfo: {
    tab: 'About',
    aboutTitle: 'About this site',
    arkiveName: 'Arkive',
    gameName: 'Slay the Spire 2',
    introTemplate: 'This unofficial {game} interactive database is built and maintained by {arkive}. All game data is extracted from the game files, and the site will always remain free to use.',
    disclaimerTemplate: 'This site is not affiliated with, authorized, or endorsed by {developer}. All rights to {game} and related game content belong to {developer}.',
    versionTitle: 'Version updates',
    viewVersionTemplate: 'View version {version}',
    recentUpdatesTitle: 'Recent updates',
    noRecentUpdates: 'No updates yet.',
    feedbackTitle: 'Community and feedback',
    feedbackHint: 'Use the feedback QQ group below to suggest improvements or report problems.',
    feedbackGroupLabel: 'Feedback QQ group',
    copy: 'Copy',
    copied: 'Copied',
    close: 'Close',
  },
  home: {
    tagline: 'Cards and characters, straight from the game files.',
    browseCards: 'Browse all cards',
    dataNote: 'Data extracted from game build {{version}}.',
  },
  card: {
    title: 'Cards',
    count: '{{count}} cards',
    searchPlaceholder: 'Search cards…',
    unlock: {
      title: 'How to unlock', timeline: 'Timeline: {{name}}', character: 'Character unlock: {{name}}',
      score: 'Earn {{score}} points at this step of the end-of-run unlock track, then reveal the epoch.',
      default: 'Available from the start. No Timeline unlock is required.',
      event: 'Obtained from special encounters or rewards during a run, not a regular card reward.',
      quest: 'Obtained during a quest in a run.',
      curse: 'Added as a Curse during a run. No independent Timeline unlock.',
      status: 'Added during combat or by other run effects. No independent Timeline unlock.',
      token: 'Created by other game effects. No independent Timeline unlock.',
      unknown: 'No verified unlock method is available.',
    },
    clearSearch: 'Clear card search',
    selectedFilters: 'Selected filters',
    noResults: 'No cards match these filters.',
    cost: 'Cost',
    starCost: 'Star cost',
    energy: 'Energy',
    star: 'Star',
    costX: 'X',
    unplayable: '—',
    type: 'Type',
    rarity: 'Rarity',
    target: 'Target',
    pool: 'Deck',
    keywords: 'Keywords',
    upgraded: 'Upgraded',
    base: 'Base',
    values: 'Values',
    description: 'Description',
    noArt: 'No art in this build',
    clearFilters: 'Clear filters',
    filters: { pool: 'Deck', type: 'Type', rarity: 'Rarity', cost: 'Cost' },
  },
  character: {
    title: 'Characters',
    count: '{{count}} characters',
    startingHp: 'Starting HP',
    startingGold: 'Starting gold',
    maxEnergy: 'Energy per turn',
    orbSlots: 'Orb slots',
    cardCount: 'Cards',
    unplayable: 'Not playable',
    cardsModifier: 'Card pool',
    viewCards: 'View {{name}} cards',
    stats: 'Stats',
  },
  changelog: {
    title: 'Changelog',
    current: 'Current',
    empty: 'No entries yet.',
    kind: { feature: 'Feature', improvement: 'Improvement', fix: 'Fix', data: 'Data' },
  },
}

type Strings = typeof en

const zhCN: Strings = {
  siteTitle: '杀戮尖塔 2 资料库',
  brand: '藏舟游戏攻略网',
  brandSlogan: '万千攻略，藏于一舟',
  brandHome: '藏舟攻略首页',
  login: '登录',
  more: '更多',
  back: '返回',
  loadError: '数据加载失败，请稍后重试。',
  loading: '加载中…',
  notFound: '未找到。',
  themeAuto: '跟随系统',
  themeLight: '浅色模式',
  themeDark: '深色模式',
  themeMenu: '主题',
  languageMenu: '语言',
  encyclopedia: { title: '尖塔图鉴', collapse: '收起目录', expand: '展开目录', gameVersion: '游戏版本 {{version}}' },
  taxonomy: {
    colorless: '无色', curse: '诅咒', event: '事件', quest: '任务', status: '状态', token: '衍生',
    attack: '攻击', skill: '技能', power: '能力', ancient: '先古', basic: '基础', common: '普通',
    uncommon: '罕见', rare: '稀有', self: '自身', anyenemy: '单个敌人', allenemies: '全部敌人',
    none: '无', random: '随机', anyally: '单个队友', allallies: '全部队友',
  },
  nav: { home: '首页', cards: '卡牌', characters: '角色', changelog: '更新日志' },
  siteInfo: {
    tab: '关于',
    aboutTitle: '关于本站',
    arkiveName: '藏舟攻略网',
    gameName: '杀戮尖塔 2',
    introTemplate: '本站是由{arkive}搭建与维护的{game}非官方互动资料库，游戏数据均从游戏文件中提取，永久免费开放。',
    disclaimerTemplate: '本站与{developer}无隶属关系，也未获其授权或背书。{game}及相关游戏内容的一切权利均归{developer}所有。',
    versionTitle: '版本更新记录',
    viewVersionTemplate: '查看版本 {version}',
    recentUpdatesTitle: '近期更新',
    noRecentUpdates: '暂无更新记录。',
    feedbackTitle: '交流与反馈',
    feedbackHint: '欢迎通过下方反馈 QQ 群提出建议、反馈问题或报告错误。',
    feedbackGroupLabel: '反馈 QQ 群',
    copy: '复制',
    copied: '已复制',
    close: '关闭',
  },
  home: {
    tagline: '直接从游戏文件提取的卡牌与角色资料。',
    browseCards: '浏览全部卡牌',
    dataNote: '数据提取自游戏版本 {{version}}。',
  },
  card: {
    title: '卡牌',
    count: '{{count}} 张卡牌',
    searchPlaceholder: '搜索卡牌…',
    unlock: {
      title: '解锁方式', timeline: '时间线：{{name}}', character: '角色解锁：{{name}}',
      score: '在结算解锁进度的当前阶段获得 {{score}} 分，再揭示这个历史节点。',
      default: '初始可用，无需解锁时间线节点。',
      event: '通过一局游戏中的特殊遭遇或奖励获得，不属于常规卡牌奖励。',
      quest: '在一局游戏中通过任务获得。',
      curse: '在一局游戏中作为诅咒加入，没有独立的时间线解锁条件。',
      status: '由战斗或其他局内效果加入，没有独立的时间线解锁条件。',
      token: '由其他游戏效果生成，没有独立的时间线解锁条件。',
      unknown: '暂无已核实的解锁方式。',
    },
    clearSearch: '清除卡牌搜索',
    selectedFilters: '已选条件',
    noResults: '没有符合条件的卡牌。',
    cost: '费用',
    starCost: '星能费用',
    energy: '能量',
    star: '星能',
    costX: 'X',
    unplayable: '—',
    type: '类型',
    rarity: '稀有度',
    target: '目标',
    pool: '牌组',
    keywords: '关键字',
    upgraded: '升级后',
    base: '基础',
    values: '数值',
    description: '描述',
    noArt: '此版本暂无卡图',
    clearFilters: '清除筛选',
    filters: { pool: '牌组', type: '类型', rarity: '稀有度', cost: '费用' },
  },
  character: {
    title: '角色',
    count: '{{count}} 个角色',
    startingHp: '初始生命',
    startingGold: '初始金币',
    maxEnergy: '每回合能量',
    orbSlots: '充能球槽位',
    cardCount: '卡牌数',
    unplayable: '不可游玩',
    cardsModifier: '卡池',
    viewCards: '查看{{name}}的卡牌',
    stats: '属性',
  },
  changelog: {
    title: '更新日志',
    current: '当前版本',
    empty: '暂无记录。',
    kind: { feature: '新功能', improvement: '改进', fix: '修复', data: '数据' },
  },
}

const zhTW: Strings = {
  ...zhCN,
  siteTitle: '殺戮尖塔 2 資料庫',
  brand: '藏舟遊戲攻略網',
  brandSlogan: '萬千攻略，藏於一舟',
  brandHome: '藏舟攻略首頁',
  login: '登入',
  more: '更多',
  back: '返回',
  loadError: '資料載入失敗，請稍後再試。',
  loading: '載入中…',
  notFound: '找不到。',
  themeAuto: '跟隨系統',
  themeLight: '淺色模式',
  themeDark: '深色模式',
  themeMenu: '主題',
  languageMenu: '語言',
  encyclopedia: { title: '尖塔圖鑑', collapse: '收起目錄', expand: '展開目錄', gameVersion: '遊戲版本 {{version}}' },
  taxonomy: {
    colorless: '無色', curse: '詛咒', event: '事件', quest: '任務', status: '狀態', token: '衍生',
    attack: '攻擊', skill: '技能', power: '能力', ancient: '先古', basic: '基礎', common: '普通',
    uncommon: '罕見', rare: '稀有', self: '自身', anyenemy: '單個敵人', allenemies: '全部敵人',
    none: '無', random: '隨機', anyally: '單個隊友', allallies: '全部隊友',
  },
  nav: { home: '首頁', cards: '卡牌', characters: '角色', changelog: '更新日誌' },
  siteInfo: {
    tab: '關於',
    aboutTitle: '關於本站',
    arkiveName: '藏舟攻略網',
    gameName: '殺戮尖塔 2',
    introTemplate: '本站是由{arkive}搭建與維護的{game}非官方互動資料庫，遊戲資料均從遊戲檔案中擷取，永久免費開放。',
    disclaimerTemplate: '本站與{developer}無隸屬關係，也未獲其授權或背書。{game}及相關遊戲內容的一切權利均歸{developer}所有。',
    versionTitle: '版本更新記錄',
    viewVersionTemplate: '查看版本 {version}',
    recentUpdatesTitle: '近期更新',
    noRecentUpdates: '暫無更新記錄。',
    feedbackTitle: '交流與回饋',
    feedbackHint: '歡迎透過下方回饋 QQ 群提出建議、回報問題或提交錯誤。',
    feedbackGroupLabel: '回饋 QQ 群',
    copy: '複製',
    copied: '已複製',
    close: '關閉',
  },
  home: {
    tagline: '直接從遊戲檔案擷取的卡牌與角色資料。',
    browseCards: '瀏覽全部卡牌',
    dataNote: '資料擷取自遊戲版本 {{version}}。',
  },
  card: {
    ...zhCN.card,
    title: '卡牌',
    count: '{{count}} 張卡牌',
    searchPlaceholder: '搜尋卡牌…',
    unlock: {
      title: '解鎖方式', timeline: '時間線：{{name}}', character: '角色解鎖：{{name}}',
      score: '在結算解鎖進度的目前階段獲得 {{score}} 分，再揭示這個歷史節點。',
      default: '初始可用，不需解鎖時間線節點。',
      event: '透過一局遊戲中的特殊遭遇或獎勵取得，不屬於一般卡牌獎勵。',
      quest: '在一局遊戲中透過任務取得。',
      curse: '在一局遊戲中作為詛咒加入，沒有獨立的時間線解鎖條件。',
      status: '由戰鬥或其他局內效果加入，沒有獨立的時間線解鎖條件。',
      token: '由其他遊戲效果生成，沒有獨立的時間線解鎖條件。',
      unknown: '暫無已核實的解鎖方式。',
    },
    clearSearch: '清除卡牌搜尋',
    starCost: '星能費用',
    selectedFilters: '已選條件',
    noResults: '沒有符合條件的卡牌。',
    rarity: '稀有度',
    pool: '牌組',
    keywords: '關鍵字',
    upgraded: '升級後',
    base: '基礎',
    values: '數值',
    description: '描述',
    noArt: '此版本暫無卡圖',
    clearFilters: '清除篩選',
    filters: { pool: '牌組', type: '類型', rarity: '稀有度', cost: '費用' },
  },
  character: {
    ...zhCN.character,
    startingHp: '初始生命',
    startingGold: '初始金幣',
    maxEnergy: '每回合能量',
    orbSlots: '充能球槽位',
    cardCount: '卡牌數',
    unplayable: '不可遊玩',
    cardsModifier: '卡池',
    viewCards: '檢視{{name}}的卡牌',
    stats: '屬性',
  },
  changelog: {
    title: '更新日誌',
    current: '目前版本',
    empty: '暫無紀錄。',
    kind: { feature: '新功能', improvement: '改進', fix: '修復', data: '資料' },
  },
}

const UI: Partial<Record<Language, Strings>> = { 'en-US': en, 'zh-CN': zhCN, 'zh-TW': zhTW }

const languagePreference = createLanguagePreference(LANGUAGES, 'en-US')

/**
 * The top-bar and sheet language switchers.
 *
 * Writes this site's override and, while nothing has ever chosen a shared
 * language, seeds that too -- so a first-time visitor picking a language here
 * still sees it on the other Arkive sites, while a later change stays local.
 * The settings panel writes the layers explicitly instead.
 */
export function changeLanguagePreference(code: string) {
  languagePreference.setFromSiteControl(code as Language)
  return i18n.changeLanguage(code)
}

/** Switches the displayed language without writing a preference. */
export function applyLanguage(code: string) {
  return i18n.changeLanguage(code)
}

void i18n.use(initReactI18next).init({
  lng: detectLanguagePreference(LANGUAGES, 'en-US'),
  resources: Object.fromEntries(
    LANGUAGES.map((lng) => [lng, { translation: UI[lng] ?? en }]),
  ),
  supportedLngs: [...LANGUAGES],
  fallbackLng: 'en-US',
  interpolation: { escapeValue: false },
})

bindArkiveDocumentLocale(i18n)

export default i18n
