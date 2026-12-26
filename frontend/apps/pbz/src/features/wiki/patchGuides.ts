import type { Language } from '../../i18n'

export const patchSources = {
  '1.0302256': 'https://store.steampowered.com/news/app/4115450/view/698779962638863174',
  '1.0304629': 'https://store.steampowered.com/news/app/4115450/view/698782503191709241',
}

type Guide = { version: keyof typeof patchSources } & Record<Language, { title: string; text: string }>

// Editorial guidance stays separate from versioned client exports.
export const guides: Partial<Record<string, Guide>> = {
  'weapons:SlitheringSword': {
    version: '1.0304629',
    'zh-CN': { title: '剑花如盾', text: '按住<key id="Execution"/>施展剑花如盾。进入架势后，<key id="Dodge"/>会变为闪身，闪身的无敌时间已延长。' },
    'zh-TW': { title: '劍花如盾', text: '按住<key id="Execution"/>施展劍花如盾。進入架勢後，<key id="Dodge"/>會變為閃身，閃身的無敵時間已延長。' },
    'en-US': { title: 'Sword Blossom Shield', text: 'Hold <key id="Execution"/> to perform Sword Blossom Shield. In Guard Stance, <key id="Dodge"/> becomes a sidestep. You now stay invulnerable longer during that sidestep.' },
  },
  'weapons:Long': {
    version: '1.0304629',
    'zh-CN': { title: '炽杀', text: '长形黑伤可解锁进阶技能炽杀。双手武器施展炽杀时，不再每次都能让敌人硬直。' },
    'zh-TW': { title: '熾殺', text: '長形黑傷可解鎖進階技能熾殺。雙手武器施展熾殺時，不再每次都能讓敵人硬直。' },
    'en-US': { title: 'Fatal Execution', text: 'Sanguine Reach unlocks Fatal Execution. The move no longer guarantees a stagger with any two-handed weapon.' },
  },
  'phantomEdges:NiTouChe': {
    version: '1.0304629',
    'zh-CN': { title: '力荡四方', text: '每次施展只结算一次伤害，重复命中不会叠加。' },
    'zh-TW': { title: '力蕩四方', text: '每次施展只結算一次傷害，重複命中不會疊加。' },
    'en-US': { title: 'Earthshaking Slam', text: 'Each use deals damage once. Repeated hits during the same slam do not stack.' },
  },
  'phantomEdges:ZhuoBiDun': {
    version: '1.0304629',
    'zh-CN': { title: '举盾回气', text: '拙壁盾升至 25 级后，举盾会回满杀气。持续举盾仍会消耗杀气。' },
    'zh-TW': { title: '舉盾回氣', text: '拙壁盾升至 25 級後，舉盾會回滿殺氣。持續舉盾仍會消耗殺氣。' },
    'en-US': { title: 'Sha-Chi recovery', text: 'At level 25, raising Bastion refills your Sha-Chi. Keeping it raised still drains Sha-Chi.' },
  },
  'accessories:AC_AnimMovement': {
    version: '1.0304629',
    'zh-CN': { title: '增伤条件', text: '仅限单次位移的技能。每次施展只加成一次，增伤不会延续到后续招式。' },
    'zh-TW': { title: '增傷條件', text: '僅限單次位移的技能。每次施展只加成一次，增傷不會延續到後續招式。' },
    'en-US': { title: 'Damage bonus', text: 'Only skills that move you once qualify. The bonus applies once per use and does not carry over to later attacks.' },
  },
  'accessories:AC_MagicWeapon': {
    version: '1.0304629',
    'zh-CN': { title: '暗源减免', text: '只减免召唤类影之武装的暗源消耗，奇门类不享受减免。' },
    'zh-TW': { title: '暗源減免', text: '只減免召喚類影之武裝的暗源消耗，奇門類不享受減免。' },
    'en-US': { title: 'Remnant Spark cost', text: 'The discount applies only to Summon-type Phantom Edges. Artifice-type Phantom Edges still cost the full amount.' },
  },
  'enemies:BP_Monster_AHua_GuiTouDao': {
    version: '1.0302256',
    'zh-CN': { title: '投技频率', text: '「入阵者」和「破局者」难度下，阿花使用投技的频率降低。其他难度不变。' },
    'zh-TW': { title: '投技頻率', text: '「入陣者」和「破局者」難度下，阿花使用投技的頻率降低。其他難度不變。' },
    'en-US': { title: 'Grab attacks', text: 'Hua uses fewer grabs on Wayfarer and Pathbreaker. Grab frequency is unchanged on other difficulties.' },
  },
  'skills:controls': {
    version: '1.0304629',
    'zh-CN': { title: '战斗辅助', text: '在设置中关闭「自动强视角辅助」后，只有主动攻击敌人时镜头才会强力跟随，平时只作小幅调整。PC 端把「鼠标切换锁定目标灵敏度」设为 0，可避免鼠标移动切换锁定目标。' },
    'zh-TW': { title: '戰鬥輔助', text: '在設定中關閉「自動強視角輔助」後，只有主動攻擊敵人時鏡頭才會強力跟隨，平時只作小幅調整。PC 端將「滑鼠切換鎖定目標靈敏度」設為 0，可避免滑鼠移動切換鎖定目標。' },
    'en-US': { title: 'Combat Assist', text: 'Turn off Automatic Strong Camera Assist to limit strong tracking to attacks. The camera still makes small adjustments at other times. On PC, set Mouse Lock-On Target Switching Sensitivity to 0 to stop mouse movement from switching targets.' },
  },
  'skills:interaction': {
    version: '1.0302256',
    'zh-CN': { title: '交互改键', text: 'PC 端可以分别为键盘和手柄重新绑定<key id="Interaction"/>。' },
    'zh-TW': { title: '互動改鍵', text: 'PC 端可以分別為鍵盤和手把重新綁定<key id="Interaction"/>。' },
    'en-US': { title: 'Remapping controls', text: 'On PC, you can remap <key id="Interaction"/> for both keyboard and controller.' },
  },
  'weapons:RenOuQingTongJian': {
    version: '1.0304629',
    'zh-CN': { title: '道剑佛心', text: '二周目可以正常完成「使用青铜精华给天玄青铜剑铸魂」这一步了。' },
    'zh-TW': { title: '道劍佛心', text: '二周目可以正常完成「使用青銅精華給天玄青銅劍鑄魂」這一步了。' },
    'en-US': { title: 'The Sword and the Way', text: 'In New Game+, use Bronze Essence to Soul Temper the Tianxuan Bronze Sword. This now counts toward the quest objective.' },
  },
}

export function patchGuide(key: string, locale: string | undefined) {
  const guide = guides[key]
  if (!guide) return
  const language = locale === 'zh-CN' || locale === 'zh-TW' ? locale : 'en-US'
  return { ...guide[language], version: guide.version, source: patchSources[guide.version] }
}
