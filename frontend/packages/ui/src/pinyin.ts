/**
 * Lightweight, zero-dependency Mandarin Pinyin lookup powered by Unicode CLDR
 * pinyin collation (`Intl.Collator('zh-Hans-CN-u-co-pinyin')`) plus exact
 * syllable-boundary anchors and a compact multi-reading polyphone table.
 *
 * Covers the full BMP CJK Unified Ideographs block (U+4E00..U+9FA5) with ~5 KB
 * of pure-ASCII source and O(1) memoized lookups per unique character.
 */

const SYMBOLS =
  'a|ai|an|ang|ao|ba|bai|ban|bang|bao|bei|ben|beng|bi|bian|biao|bie|bin|bing|bo|bu|ca|cai|can|cang|cao|ce|cen|ceng|cha|chai|chan|chang|chao|che|chen|cheng|chi|chong|chou|chu|chuai|chuan|chuang|chui|chun|chuo|ci|cong|cou|cu|cuan|cui|cun|cuo|da|dai|dan|dang|dao|de|den|deng|di|dia|dian|diao|die|ding|diu|dong|dou|du|duan|dui|dun|duo|e|ei|en|eng|er|fa|fan|fang|fei|fen|feng|fiao|fo|fou|fu|ga|gai|gan|gang|gao|ge|gei|gen|geng|gong|gou|gu|gua|guai|guan|guang|gui|gun|guo|ha|hai|han|hang|hao|he|hei|hen|heng|hong|hou|hu|hua|huai|huan|huang|hui|hun|huo|ji|jia|jian|jiang|jiao|jie|jin|jing|jiong|jiu|ju|juan|jue|jun|ka|kai|kan|kang|kao|ke|kei|ken|keng|kong|kou|ku|kua|kuai|kuan|kuang|kui|kun|kuo|la|lai|lan|lang|lao|le|lei|leng|li|lia|lian|liang|liao|lie|lin|ling|liu|long|lou|lu|lu|luan|lue|lun|luo|m|ma|mai|man|mang|mao|me|mei|men|meng|mi|mian|miao|mie|min|ming|miu|mo|mou|mu|na|nai|nan|nang|nao|ne|nei|nen|neng|ng|ni|nian|niang|niao|nie|nin|ning|niu|nong|nou|nu|nu|nuan|nue|nuo|o|ou|pa|pai|pan|pang|pao|pei|pen|peng|pi|pian|piao|pie|pin|ping|po|pou|pu|qi|qia|qian|qiang|qiao|qie|qin|qing|qiong|qiu|qu|quan|que|qun|ran|rang|rao|re|ren|reng|ri|rong|rou|ru|rua|ruan|rui|run|ruo|sa|sai|san|sang|sao|se|sen|seng|sha|shai|shan|shang|shao|she|shei|shen|sheng|shi|shou|shu|shua|shuai|shuan|shuang|shui|shun|shuo|si|song|sou|su|suan|sui|sun|suo|ta|tai|tan|tang|tao|te|teng|ti|tian|tiao|tie|ting|tong|tou|tu|tuan|tui|tun|tuo|wa|wai|wan|wang|wei|wen|weng|wo|wu|xi|xia|xian|xiang|xiao|xie|xin|xing|xiong|xiu|xu|xuan|xue|xun|ya|yan|yang|yao|ye|yi|yin|ying|yo|yong|you|yu|yuan|yue|yun|za|zai|zan|zang|zao|ze|zei|zen|zeng|zha|zhai|zhan|zhang|zhao|zhe|zhei|zhen|zheng|zhi|zhong|zhou|zhu|zhua|zhuai|zhuan|zhuang|zhui|zhun|zhuo|zi|zong|zou|zu|zuan|zui|zun|zuo'.split(
    '|',
  )

// Exact first BMP codepoint of each pinyin syllable in CLDR zh-u-co-pinyin order.
// Paired 1:1 with SYMBOLS above. Syllables with u-umlaut (lv/nv/lve/nve) are
// stored as lu/nu/lue/nue because queries normalize 'v' -> 'u' for pinyin lookup.
const ANCHOR_CODES = [
  0x5416, 0x54ce, 0x5b89, 0x80ae, 0x51f9, 0x4e37, 0x63b0, 0x6273, 0x90a6, 0x52f9, 0x5351, 0x5954,
  0x4f3b, 0x5c44, 0x8fb9, 0x6753, 0x618b, 0x6c43, 0x51ab, 0x7676, 0x5cec, 0x5693, 0x5072, 0x53c2,
  0x4ed3, 0x64a1, 0x518c, 0x5d7e, 0x66fd, 0x53c9, 0x62c6, 0x8fbf, 0x4f25, 0x6284, 0x8f66, 0x62bb,
  0x9637, 0x5403, 0x5145, 0x62bd, 0x51fa, 0x63e3, 0x5ddb, 0x5205, 0x5439, 0x65fe, 0x9034, 0x5472,
  0x5306, 0x51d1, 0x7c97, 0x6c46, 0x5d14, 0x4e7c, 0x6413, 0x5491, 0x5446, 0x4e39, 0x5f53, 0x5200,
  0x561a, 0x6265, 0x706f, 0x6c10, 0x55f2, 0x6541, 0x5201, 0x7239, 0x4e01, 0x4e1f, 0x4e1c, 0x543a,
  0x53be, 0x8011, 0x5796, 0x5428, 0x591a, 0x59b8, 0x8bf6, 0x5940, 0x97a5, 0x513f, 0x53d1, 0x5e06,
  0x531a, 0x98de, 0x5206, 0x4e30, 0x8985, 0x4ecf, 0x7f36, 0x592b, 0x65ee, 0x4f85, 0x7518, 0x5188,
  0x768b, 0x6208, 0x7ed9, 0x6839, 0x522f, 0x5de5, 0x52fe, 0x4f30, 0x74dc, 0x4e56, 0x5173, 0x5149,
  0x5f52, 0x4e28, 0x5459, 0x54c8, 0x548d, 0x4f44, 0x516f, 0x8320, 0x8bc3, 0x9ed2, 0x62eb, 0x4ea8,
  0x53ff, 0x9f41, 0x4e4e, 0x82b1, 0x6000, 0x6b22, 0x5ddf, 0x7070, 0x660f, 0x5419, 0x4e0c, 0x52a0,
  0x620b, 0x6c5f, 0x827d, 0x9636, 0x5dfe, 0x5755, 0x518f, 0x4e29, 0x51e5, 0x59e2, 0x5658, 0x519b,
  0x5494, 0x5f00, 0x520a, 0x5ffc, 0x5c3b, 0x533c, 0x524b, 0x808e, 0x52a5, 0x7a7a, 0x62a0, 0x625d,
  0x5938, 0x84af, 0x5bbd, 0x5321, 0x4e8f, 0x5764, 0x6269, 0x5783, 0x6765, 0x5170, 0x5577, 0x635e,
  0x4ec2, 0x96f7, 0x5d1a, 0x5215, 0x4fe9, 0x5941, 0x826f, 0x64a9, 0x54a7, 0x62ce, 0x4f36, 0x6e9c,
  0x9f99, 0x5245, 0x565c, 0x9a74, 0x5a08, 0x63a0, 0x62a1, 0x5570, 0x5463, 0x5988, 0x57cb, 0x5ada,
  0x7264, 0x732b, 0x5692, 0x5445, 0x691a, 0x753f, 0x54aa, 0x5b80, 0x55b5, 0x4e5c, 0x6c11, 0x578a,
  0x8c2c, 0x6478, 0x54de, 0x6bcd, 0x62cf, 0x5b7b, 0x56e1, 0x56d4, 0x5b6c, 0x8bb7, 0x5a1e, 0x6041,
  0x80fd, 0x55ef, 0x59ae, 0x62c8, 0x5a18, 0x9e1f, 0x634f, 0x56dc, 0x5b81, 0x599e, 0x519c, 0x5542,
  0x5974, 0x5973, 0x597b, 0x759f, 0x632a, 0x5594, 0x8bb4, 0x5991, 0x62cd, 0x7705, 0x4e53, 0x629b,
  0x5478, 0x55b7, 0x5309, 0x4e15, 0x56e8, 0x527d, 0x6c15, 0x59d8, 0x4e52, 0x948b, 0x5256, 0x4ec6,
  0x4e03, 0x6390, 0x5343, 0x7f8c, 0x6084, 0x4e14, 0x4eb2, 0x9751, 0x536d, 0x4e18, 0x533a, 0x594d,
  0x7094, 0x590b, 0x7136, 0x5134, 0x5a06, 0x60f9, 0x4eba, 0x6254, 0x65e5, 0x620e, 0x53b9, 0x5982,
  0x633c, 0x962e, 0x5a51, 0x95f0, 0x53d2, 0x4ee8, 0x6be2, 0x4e09, 0x6852, 0x63bb, 0x8272, 0x68ee,
  0x50e7, 0x6740, 0x7b5b, 0x5c71, 0x4f24, 0x5f30, 0x5962, 0x8c01, 0x7533, 0x5347, 0x5c38, 0x53ce,
  0x4e66, 0x5237, 0x8870, 0x95e9, 0x53cc, 0x6c34, 0x542e, 0x8bf4, 0x53b6, 0x5fea, 0x51c1, 0x82cf,
  0x72fb, 0x590a, 0x5b59, 0x5506, 0x4ed6, 0x56fc, 0x574d, 0x6c64, 0x5932, 0x5fd1, 0x71a5, 0x5254,
  0x5929, 0x65eb, 0x5e16, 0x5385, 0x56f2, 0x5077, 0x51f8, 0x6e4d, 0x63a8, 0x541e, 0x4e47, 0x5c72,
  0x6b6a, 0x5f2f, 0x5c22, 0x5371, 0x6637, 0x7fc1, 0x631d, 0x4e4c, 0x5915, 0x5477, 0x4ed9, 0x4e61,
  0x547a, 0x4e9b, 0x5fc3, 0x5fc4, 0x51f6, 0x4f11, 0x5401, 0x5405, 0x524a, 0x5743, 0x4e2b, 0x6079,
  0x592e, 0x5e7a, 0x503b, 0x4e00, 0x56d9, 0x5e94, 0x54df, 0x4f63, 0x4f18, 0x625c, 0x56e6, 0x66f0,
  0x6655, 0x5e00, 0x707d, 0x5142, 0x5328, 0x50ae, 0x5219, 0x8d3c, 0x600e, 0x56ce, 0x624e, 0x5908,
  0x67ac, 0x5f20, 0x4f4b, 0x8707, 0x8fd9, 0x8d1e, 0x51e7, 0x4e4b, 0x4e2d, 0x5dde, 0x6731, 0x6293,
  0x62fd, 0x4e13, 0x5986, 0x96b9, 0x5b92, 0x62d9, 0x4e72, 0x5b97, 0x90b9, 0x79df, 0x94bb, 0x539c,
  0x5c0a, 0x6628,
] as const

// High-frequency multi-syllable Mandarin polyphones (codepoint -> readings).
const POLYPHONES = new Map<number, readonly string[]>([
  [0x5730, ['di', 'de']],
  [0x8304, ['qie', 'jia']],
  [0x957f, ['chang', 'zhang']],
  [0x91cd, ['zhong', 'chong']],
  [0x4e50, ['le', 'yue']],
  [0x884c, ['xing', 'hang']],
  [0x85cf, ['cang', 'zang']],
  [0x8840, ['xue', 'xie']],
  [0x5f39, ['dan', 'tan']],
  [0x8c03, ['tiao', 'diao']],
  [0x9732, ['lu', 'lou']],
  [0x5947, ['qi', 'ji']],
  [0x79d8, ['mi', 'bi']],
  [0x89d2, ['jiao', 'jue']],
  [0x58f3, ['ke', 'qiao']],
  [0x964d, ['jiang', 'xiang']],
  [0x89e3, ['jie', 'xie']],
  [0x89c9, ['jue', 'jiao']],
  [0x7387, ['lu', 'shuai']],
  [0x843d, ['luo', 'la']],
  [0x8109, ['mai', 'mo']],
  [0x6a21, ['mo', 'mu']],
  [0x5f3a, ['qiang', 'jiang']],
  [0x5239, ['sha', 'cha']],
  [0x6298, ['zhe', 'she']],
  [0x5bbf, ['su', 'xiu']],
  [0x7cfb, ['xi', 'ji']],
  [0x524a, ['xue', 'xiao']],
  [0x7740, ['zhe', 'zhao', 'zhuo']],
  [0x722a, ['zhua', 'zhao']],
  [0x4f20, ['chuan', 'zhuan']],
  [0x53c2, ['can', 'shen']],
  [0x66fe, ['ceng', 'zeng']],
  [0x5355, ['dan', 'shan']],
  [0x90fd, ['dou', 'du']],
  [0x4f5b, ['fo', 'fu']],
  [0x7ed9, ['gei', 'ji']],
  [0x548c, ['he', 'huo']],
  [0x4f1a, ['hui', 'kuai']],
  [0x8d3e, ['jia', 'gu']],
  [0x6821, ['xiao', 'jiao']],
  [0x52b2, ['jin', 'jing']],
  [0x6ca1, ['mei', 'mo']],
  [0x70ae, ['pao', 'bao']],
  [0x5c4f, ['ping', 'bing']],
  [0x6734, ['pu', 'piao']],
  [0x533a, ['qu', 'ou']],
  [0x585e, ['sai', 'se']],
  [0x7701, ['sheng', 'xing']],
  [0x77f3, ['shi', 'dan']],
  [0x8bf4, ['shuo', 'shui']],
  [0x63d0, ['ti', 'di']],
  [0x851a, ['wei', 'yu']],
  [0x5413, ['xia', 'he']],
  [0x62e9, ['ze', 'zhai']],
  [0x7c98, ['zhan', 'nian']],
  [0x4e86, ['le', 'liao']],
  [0x5f97, ['de', 'dei']],
  [0x671d, ['chao', 'zhao']],
  [0x76db, ['sheng', 'cheng']],
  [0x4e58, ['cheng', 'sheng']],
  [0x8fd8, ['hai', 'huan']],
  [0x8584, ['bao', 'bo']],
  [0x4fbf, ['bian', 'pian']],
  [0x5265, ['bo', 'bao']],
  [0x6cca, ['bo', 'po']],
  [0x5dee, ['cha', 'chai', 'ci']],
  [0x79f0, ['cheng', 'chen']],
  [0x81ed, ['chou', 'xiu']],
  [0x755c, ['chu', 'xu']],
  [0x9f9f, ['gui', 'jun']],
  [0x5361, ['ka', 'qia']],
  [0x8513, ['man', 'wan']],
  [0x80d6, ['pang', 'pan']],
  [0x6816, ['qi', 'xi']],
  [0x7ea4, ['xian', 'qian']],
  [0x96c0, ['que', 'qiao']],
  [0x6749, ['shan', 'sha']],
  [0x4ec0, ['shen', 'shi']],
  [0x719f, ['shu', 'shou']],
  [0x5df7, ['xiang', 'hang']],
  [0x54bd, ['yan', 'ye']],
  [0x5458, ['yuan', 'yun']],
  [0x624e, ['zha', 'za']],
  [0x8f67, ['zha', 'ya']],
  [0x8f74, ['zhou', 'zhu']],
  [0x5e62, ['zhuang', 'chuang']],
  [0x7422, ['zhuo', 'zuo']],
  [0x963f, ['a', 'e']],
  [0x67cf, ['bai', 'bo']],
  [0x66b4, ['bao', 'pu']],
  [0x8f9f, ['bi', 'pi']],
  [0x6241, ['bian', 'pian']],
  [0x8f66, ['che', 'ju']],
  [0x6f84, ['cheng', 'deng']],
  [0x5319, ['chi', 'shi']],
  [0x4ec7, ['chou', 'qiu']],
  [0x5927, ['da', 'dai']],
  [0x6076, ['e', 'wu']],
  [0x51af, ['feng', 'ping']],
  [0x6838, ['he', 'hu']],
  [0x9888, ['jing', 'geng']],
  [0x70d9, ['lao', 'luo']],
  [0x52d2, ['le', 'lei']],
  [0x62b9, ['mo', 'ma']],
  [0x54ea, ['na', 'ne']],
  [0x5c3f, ['niao', 'sui']],
  [0x5f04, ['nong', 'long']],
  [0x94c5, ['qian', 'yan']],
  [0x4ed4, ['zi', 'zai']],
  [0x5480, ['ju', 'zui']],
  [0x7011, ['pu', 'bao']],
  [0x66dd, ['pu', 'bao']],
  [0x827e, ['ai', 'yi']],
  [0x6570, ['shu', 'shuo']],
  [0x7f29, ['suo', 'su']],
  [0x65e0, ['wu', 'mo']],
  [0x8bc6, ['shi', 'zhi']],
  [0x89c1, ['jian', 'xian']],
  [0x6bb7, ['yin', 'yan']],
  [0x5708, ['quan', 'juan']],
  [0x85c9, ['jie', 'ji']],
  [0x82a5, ['jie', 'gai']],
  [0x6e83, ['kui', 'hui']],
])

let collator: Intl.Collator | null | undefined
let anchorChars: string[] | null = null
const charCache = new Map<number, readonly string[]>()

function getCollator(): Intl.Collator | null {
  if (collator !== undefined) return collator
  try {
    const candidate = new Intl.Collator('zh-Hans-CN-u-co-pinyin')
    // Sanity-check that the runtime actually supports pinyin collation (A < B < Z).
    if (
      candidate.compare(String.fromCodePoint(0x5416), String.fromCodePoint(0x516b)) < 0 &&
      candidate.compare(String.fromCodePoint(0x516b), String.fromCodePoint(0x6628)) < 0
    ) {
      collator = candidate
      anchorChars = ANCHOR_CODES.map((code) => String.fromCodePoint(code))
      return collator
    }
  } catch {
    // Fall through to null in stripped-ICU runtimes.
  }
  collator = null
  return null
}

/** True when `code` falls in the CJK Unified Ideographs BMP range. */
export function isHanCodePoint(code: number): boolean {
  return code >= 0x4e00 && code <= 0x9fff
}

/**
 * Resolve all toneless Mandarin pinyin readings for a single BMP Han character.
 * Returns an empty array for non-Han characters or unsupported runtimes.
 */
export function hanPinyinReadings(char: string): readonly string[] {
  const code = char.charCodeAt(0)
  if (!isHanCodePoint(code)) return []
  const cached = charCache.get(code)
  if (cached) return cached

  const poly = POLYPHONES.get(code)
  if (poly) {
    charCache.set(code, poly)
    return poly
  }

  const col = getCollator()
  if (!col || !anchorChars) return []

  // First anchor ('a') check; characters before it are non-pinyin.
  if (col.compare(char, anchorChars[0]) < 0) {
    charCache.set(code, [])
    return []
  }

  let lo = 0
  let hi = anchorChars.length - 1
  let best = 0
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    if (col.compare(char, anchorChars[mid]) >= 0) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }

  const result = [SYMBOLS[best]]
  charCache.set(code, result)
  return result
}

/**
 * Extract per-character pinyin reading lists for the Han characters in `text`.
 * Non-Han characters are omitted so contiguous Han spans can be matched cleanly.
 */
export function extractHanSyllables(text: string): readonly (readonly string[])[] {
  const out: (readonly string[])[] = []
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (isHanCodePoint(code)) {
      const readings = hanPinyinReadings(text[i])
      if (readings.length > 0) out.push(readings)
    }
  }
  return out
}

/** True when two Han characters share at least one pinyin syllable. */
export function areHomophoneHan(a: string, b: string): boolean {
  if (a === b) return true
  const ra = hanPinyinReadings(a)
  if (ra.length === 0) return false
  const rb = hanPinyinReadings(b)
  if (rb.length === 0) return false
  for (let i = 0; i < ra.length; i += 1) {
    if (rb.includes(ra[i])) return true
  }
  return false
}
