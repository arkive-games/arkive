import { areHomophoneHan, extractHanSyllables, isHanCodePoint } from './pinyin'

/**
 * Shared client-side fuzzy search engine for Arkive.
 *
 * Ranking strictly preserves precision-first ordering:
 *   1. Exact match (primary field > secondary field)
 *   2. Prefix match (field-start > word-start)
 *   3. Contiguous substring match
 *   4. Chinese pinyin (full pinyin > initials / shorthand)
 *   5. Chinese homophones & tight subsequence (skipped characters)
 *   6. Damerau-Levenshtein typo tolerance (strictly thresholded on short terms)
 *
 * Multi-term whitespace-separated queries combine with AND semantics.
 * Blank queries are zero-intrusion and preserve the caller's exact order.
 */

export interface WeightedSearchField {
  text: string | null | undefined
  /** Relative field importance in (0, 1]. Default 1.0 (title/name). */
  weight?: number
}

export type SearchFieldInput = string | null | undefined | WeightedSearchField

export interface FuzzyFilterOptions<T> {
  /** Keep the original item order instead of sorting by relevance score. */
  preserveOrder?: boolean
  /** Tie-breaker when two items achieve the same relevance score. */
  tieBreak?: (a: T, b: T) => number
  /** Disable fuzzy tiers (Exact / Prefix / Substring only). */
  strict?: boolean
  /**
   * How multiple space-separated query tokens are combined.
   * Defaults to `'AND'` (every token must match); `'OR'` matches any token
   * while still ranking items that match more tokens higher.
   */
  combineWith?: 'AND' | 'OR'
  /** Cap returned result count after ranking. */
  limit?: number
  /**
   * Keep subsequence, homophone, and edit-distance typo hits even when direct
   * (exact/prefix/substring) matches already exist. Defaults to false so
   * clean exact queries are not cluttered by fuzzy neighbors.
   */
  includeFuzzyWithDirect?: boolean
  /**
   * Require all space-separated tokens to match within the same field rather
   * than across different fields. Defaults to false (cross-field AND).
   */
  matchAllTokensInSameField?: boolean
}

export interface PreparedQueryToken {
  raw: string
  norm: string
  compact: string
  pinyinQuery: string
  isNumeric: boolean
  isAsciiAlpha: boolean
  hasHan: boolean
  hanOnly: string
  charCounts: Map<string, number>
}

export interface PreparedQuery {
  raw: string
  norm: string
  compact: string
  tokens: readonly PreparedQueryToken[]
  isEmpty: boolean
}

interface PreparedField {
  norm: string
  compact: string
  words: readonly string[]
  cjkSegments: readonly string[]
  hasHan: boolean
  hanOnly: string
  syllables: readonly (readonly string[])[] | null
}

const MAX_FIELD_CACHE = 30000
const MAX_QUERY_TOKENS = 32
const MAX_FUZZY_TOKEN_LEN = 64
const fieldCache = new Map<string, PreparedField>()

const NON_WORD_RE = /[^\p{L}\p{N}]+/gu
const NON_COMPACT_RE = /[^\p{L}\p{N}≥≤><=]+/gu
const OPERATOR_RE = /[≥≤><=]/
const COMBINING_DIACRITICS_RE = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\ufe20-\ufe2f]+/g
const ZERO_WIDTH_RE = /[\u200b-\u200d\ufeff]+/g
const WHITESPACE_RE = /\s+/g
const NUMERIC_RE = /^\d+$/
const ASCII_ALPHA_RE = /^[a-z]+$/
const HAN_SEGMENT_RE = /[\u4e00-\u9fff]+/g
const HAS_HAN_RE = /[\u4e00-\u9fff]/

// Reusable scratch buffers for Damerau-Levenshtein to avoid per-call allocations.
let dlPrev2 = new Int32Array(64)
let dlPrev1 = new Int32Array(64)
let dlCurr = new Int32Array(64)

function ensureDlBuffers(size: number) {
  if (dlCurr.length >= size) return
  const next = Math.max(size, dlCurr.length * 2)
  dlPrev2 = new Int32Array(next)
  dlPrev1 = new Int32Array(next)
  dlCurr = new Int32Array(next)
}

/**
 * Normalize a string for search: NFKC (full-width -> half-width), NFD + strip
 * combining diacritical marks (e.g. "café" -> "cafe", "Pokémon" -> "pokemon"),
 * NFC (keeps Korean Hangul and Japanese Kana intact), lowercase, and collapsed
 * whitespace.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFKC')
    .normalize('NFD')
    .replace(COMBINING_DIACRITICS_RE, '')
    .normalize('NFC')
    .replace(ZERO_WIDTH_RE, '')
    .toLowerCase()
    .replace(WHITESPACE_RE, ' ')
    .trim()
}

function compactText(norm: string): string {
  return norm.replace(NON_COMPACT_RE, '')
}

function extractHanOnly(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    if (isHanCodePoint(text.charCodeAt(i))) out += text[i]
  }
  return out
}

function countChars(text: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    counts.set(ch, (counts.get(ch) ?? 0) + 1)
  }
  return counts
}

function prepareField(text: string): PreparedField {
  const cached = fieldCache.get(text)
  if (cached) return cached

  const norm = normalizeSearchText(text)
  const compact = compactText(norm)
  const words = norm ? norm.split(NON_WORD_RE).filter(Boolean) : []
  const hasHan = HAS_HAN_RE.test(norm)
  const cjkSegments = hasHan ? (norm.match(HAN_SEGMENT_RE) ?? []) : []
  const hanOnly = hasHan ? extractHanOnly(norm) : ''

  const entry: PreparedField = {
    norm,
    compact,
    words,
    cjkSegments,
    hasHan,
    hanOnly,
    syllables: null,
  }

  if (fieldCache.size >= MAX_FIELD_CACHE) fieldCache.clear()
  fieldCache.set(text, entry)
  return entry
}

function getFieldSyllables(field: PreparedField): readonly (readonly string[])[] {
  if (field.syllables !== null) return field.syllables
  field.syllables = field.hasHan ? extractHanSyllables(field.hanOnly) : []
  return field.syllables
}

function prepareToken(raw: string): PreparedQueryToken | null {
  const norm = normalizeSearchText(raw)
  if (!norm) return null
  const compact = compactText(norm)
  const effective = compact || norm
  const isAsciiAlpha = ASCII_ALPHA_RE.test(effective)
  const hasHan = HAS_HAN_RE.test(effective)
  return {
    raw,
    norm,
    compact: effective,
    pinyinQuery: isAsciiAlpha && effective.length <= MAX_FUZZY_TOKEN_LEN ? effective.replace(/v/g, 'u') : '',
    isNumeric: NUMERIC_RE.test(effective),
    isAsciiAlpha,
    hasHan,
    hanOnly: hasHan && effective.length <= MAX_FUZZY_TOKEN_LEN ? extractHanOnly(effective) : '',
    charCounts: effective.length <= MAX_FUZZY_TOKEN_LEN ? countChars(effective) : new Map(),
  }
}

/** Pre-parse a search query so it can be reused across many items. */
export function prepareFuzzyQuery(query: string): PreparedQuery {
  const norm = normalizeSearchText(query)
  if (!norm) {
    return { raw: query, norm: '', compact: '', tokens: [], isEmpty: true }
  }
  const parts = norm.split(' ').filter(Boolean)
  const limit = Math.min(parts.length, MAX_QUERY_TOKENS)
  const tokens: PreparedQueryToken[] = []
  for (let i = 0; i < limit; i += 1) {
    const token = prepareToken(parts[i])
    if (token) tokens.push(token)
  }
  return {
    raw: query,
    norm,
    compact: compactText(norm),
    tokens,
    isEmpty: tokens.length === 0,
  }
}

/**
 * Optimal String Alignment (restricted Damerau-Levenshtein) distance with a
 * strict upper bound `maxDist`. Returns `maxDist + 1` as soon as the bound is
 * guaranteed to be exceeded.
 */
export function damerauLevenshtein(a: string, b: string, maxDist: number): number {
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > maxDist) return maxDist + 1
  if (m === 0) return n <= maxDist ? n : maxDist + 1
  if (n === 0) return m <= maxDist ? m : maxDist + 1
  if (a === b) return 0

  ensureDlBuffers(n + 1)
  for (let j = 0; j <= n; j += 1) dlPrev1[j] = j

  for (let i = 1; i <= m; i += 1) {
    dlCurr[0] = i
    let rowMin = i
    const ca = a.charCodeAt(i - 1)
    const prevCa = i > 1 ? a.charCodeAt(i - 2) : -1

    for (let j = 1; j <= n; j += 1) {
      const cb = b.charCodeAt(j - 1)
      const cost = ca === cb ? 0 : 1
      let val = dlPrev1[j] + 1
      const ins = dlCurr[j - 1] + 1
      if (ins < val) val = ins
      const sub = dlPrev1[j - 1] + cost
      if (sub < val) val = sub

      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && prevCa === cb) {
        const trans = dlPrev2[j - 2] + 1
        if (trans < val) val = trans
      }
      dlCurr[j] = val
      if (val < rowMin) rowMin = val
    }

    if (rowMin > maxDist) return maxDist + 1

    const tmp = dlPrev2
    dlPrev2 = dlPrev1
    dlPrev1 = dlCurr
    dlCurr = tmp
  }

  return dlPrev1[n] <= maxDist ? dlPrev1[n] : maxDist + 1
}

function sharedCharCount(queryCounts: Map<string, number>, candidate: string): number {
  if (queryCounts.size === 0 || !candidate) return 0
  let matched = 0
  const seen = new Map<string, number>()
  for (let i = 0; i < candidate.length; i += 1) {
    const ch = candidate[i]
    const limit = queryCounts.get(ch)
    if (!limit) continue
    const next = (seen.get(ch) ?? 0) + 1
    if (next <= limit) {
      seen.set(ch, next)
      matched += 1
    }
  }
  return matched
}

function scoreDirectMatch(field: PreparedField, normQuery: string, compactQuery: string, weight: number): number {
  if (!field.norm || !normQuery) return 0
  const primary = weight >= 0.9
  const isShortAscii = normQuery.length <= 3 && ASCII_ALPHA_RE.test(normQuery)
  // Avoid gluing unrelated words across spaces for 1-3 char ASCII queries
  // (e.g. "Electric Yellow" must not glue into a fake "cy" match).
  const allowCompact = Boolean(compactQuery) && !isShortAscii

  // Tier 6: Exact match
  if (field.norm === normQuery || (allowCompact && field.compact === compactQuery)) {
    return primary ? 6500 + weight * 400 : 4600 + weight * 300
  }

  // Tier 5: Prefix match (field-start > word-start)
  if (field.norm.startsWith(normQuery) || (allowCompact && field.compact.startsWith(compactQuery))) {
    const ratio = Math.min(1, normQuery.length / Math.max(1, field.norm.length))
    return primary ? 6000 + weight * 350 + ratio * 50 : 4350 + weight * 250 + ratio * 40
  }

  for (let i = 0; i < field.words.length; i += 1) {
    const w = field.words[i]
    if (w.startsWith(normQuery) || (allowCompact && w.startsWith(compactQuery))) {
      const posPenalty = Math.min(40, i * 8)
      return primary ? 5600 + weight * 300 - posPenalty : 4200 + weight * 160 - posPenalty
    }
  }

  // Tier 4: Contiguous substring match
  let idx = field.norm.indexOf(normQuery)
  let baseLen = field.norm.length
  if (idx < 0 && allowCompact) {
    idx = field.compact.indexOf(compactQuery)
    baseLen = field.compact.length
  }
  if (idx >= 0) {
    const ratio = Math.min(1, normQuery.length / Math.max(1, baseLen))
    const posBonus = Math.max(0, 40 - idx * 2)
    // Short 2-3 letter ASCII fragments buried mid-word (e.g. "cy" in "Dascyllus")
    // rank below exact complete pinyin initials (e.g. "cy" === "草鱼"), while
    // exact/prefix/word-start matches stay at the top.
    if (isShortAscii) {
      return primary
        ? 4150 + weight * 200 + ratio * 40 + posBonus * 0.5
        : 3500 + weight * 150 + ratio * 30
    }
    return primary
      ? 5000 + weight * 350 + ratio * 60 + posBonus
      : 3900 + weight * 200 + ratio * 40 + posBonus * 0.5
  }

  return 0
}

/**
 * Match a normalized ASCII pinyin query (`v` -> `u`) against a sequence of
 * Han-character syllable option lists. Returns the match kind or 0.
 *   3 = full exact (covers entire Han string from start to end)
 *   2 = full prefix (starts at Han index 0, ends on full or partial syllable)
 *   1 = full substring (aligned to a Han character boundary)
 */
function matchFullPinyin(
  syllables: readonly (readonly string[])[],
  query: string,
): { kind: number; start: number } | null {
  const n = syllables.length
  const qLen = query.length
  if (n === 0 || qLen < 2 || qLen > MAX_FUZZY_TOKEN_LEN || n > 64) return null

  const matchFrom = (start: number): { endIdx: number; partial: boolean } | null => {
    // Bounded DFS with visited set to avoid blowup on repeated polyphones.
    const visited = new Set<number>()
    const dfs = (idx: number, pos: number, matchedFull: number): { endIdx: number; partial: boolean } | null => {
      if (pos === qLen) return { endIdx: idx, partial: false }
      if (idx >= n) return null
      const key = (idx << 10) | pos
      if (visited.has(key)) return null
      visited.add(key)

      const options = syllables[idx]
      const remaining = qLen - pos
      for (let i = 0; i < options.length; i += 1) {
        const syl = options[i]
        if (syl.length <= remaining && query.startsWith(syl, pos)) {
          const hit = dfs(idx + 1, pos + syl.length, matchedFull + 1)
          if (hit) return hit
        } else if (
          remaining < syl.length &&
          (matchedFull >= 1 || remaining >= 3) &&
          syl.startsWith(query.slice(pos))
        ) {
          return { endIdx: idx + 1, partial: true }
        }
      }
      return null
    }
    return dfs(start, 0, 0)
  }

  for (let start = 0; start < n; start += 1) {
    const res = matchFrom(start)
    if (!res) continue
    if (start === 0 && res.endIdx === n && !res.partial) return { kind: 3, start: 0 }
    if (start === 0) return { kind: 2, start: 0 }
    return { kind: 1, start }
  }
  return null
}

function matchInitialsPinyin(
  syllables: readonly (readonly string[])[],
  query: string,
  weight: number,
): { kind: number; start: number } | null {
  const n = syllables.length
  const qLen = query.length
  if (qLen < 2 || qLen > n || qLen > MAX_FUZZY_TOKEN_LEN) return null

  // Guard 2-3 letter shorthands against mid-paragraph and secondary-field noise
  // while keeping exact/prefix initials on concise titles and bilingual aliases.
  let maxStart: number
  if (weight < 0.8) {
    if (qLen <= 3) {
      if (n > 6) return null
      maxStart = 0
    } else {
      maxStart = n - qLen
    }
  } else if (qLen === 2) {
    if (n > 8) return null
    maxStart = n <= 5 ? n - qLen : 0
  } else if (qLen === 3) {
    if (n > 12) return null
    maxStart = n <= 7 ? n - qLen : 0
  } else {
    maxStart = n - qLen
  }

  for (let start = 0; start <= maxStart; start += 1) {
    let ok = true
    for (let k = 0; k < qLen; k += 1) {
      const ch = query[k]
      const opts = syllables[start + k]
      let matched = false
      for (let j = 0; j < opts.length; j += 1) {
        if (opts[j][0] === ch) {
          matched = true
          break
        }
      }
      if (!matched) {
        ok = false
        break
      }
    }
    if (ok) {
      if (start === 0 && qLen === n) return { kind: 3, start: 0 }
      if (start === 0) return { kind: 2, start: 0 }
      return { kind: 1, start }
    }
  }
  return null
}

function scorePinyinMatch(field: PreparedField, token: PreparedQueryToken, weight: number): number {
  if (!field.hasHan || !token.isAsciiAlpha || token.pinyinQuery.length < 2) return 0
  const syllables = getFieldSyllables(field)
  if (syllables.length === 0) return 0

  // Treat both primary titles (>= 0.9) and bilingual name aliases (>= 0.8) as
  // name-level matches so exact pinyin shorthands like "cy" === "草鱼" rank
  // ahead of accidental mid-word 2-letter fragments on English titles.
  const nameField = weight >= 0.8
  const full = matchFullPinyin(syllables, token.pinyinQuery)
  if (full) {
    if (full.kind === 3) return (nameField ? 4700 : 3900) + weight * 200
    if (full.kind === 2) return (nameField ? 3850 : 3450) + weight * 180
    return 3300 + weight * 150 - Math.min(30, full.start * 3)
  }

  const initials = matchInitialsPinyin(syllables, token.pinyinQuery, weight)
  if (initials) {
    if (initials.kind === 3) return (nameField ? 4500 : 3350) + weight * 180
    if (initials.kind === 2) return (nameField ? 3450 : 3100) + weight * 140
    return 3000 + weight * 80 - Math.min(20, initials.start * 2)
  }

  return 0
}

function scoreHomophoneMatch(field: PreparedField, token: PreparedQueryToken, weight: number): number {
  if (!field.hasHan || !token.hasHan || token.hanOnly.length < 2 || token.hanOnly.length > MAX_FUZZY_TOKEN_LEN) return 0
  const q = token.hanOnly
  const qLen = q.length
  const target = field.hanOnly
  if (target.length < qLen) return 0

  for (let start = 0; start <= target.length - qLen; start += 1) {
    let ok = true
    let exactChars = 0
    for (let k = 0; k < qLen; k += 1) {
      if (q[k] === target[start + k]) {
        exactChars += 1
      } else if (!areHomophoneHan(q[k], target[start + k])) {
        ok = false
        break
      }
    }
    if (ok) {
      // Homophones sit below verbatim-character subsequences (Tier 5), and
      // sharing at least one exact character outranks a 0-exact coincidence.
      const exactBonus = (exactChars / qLen) * 140
      if (start === 0 && target.length === qLen) return 2050 + weight * 180 + exactBonus
      if (start === 0) return 1950 + weight * 160 + exactBonus
      return 1850 + weight * 140 + exactBonus - Math.min(30, start * 3)
    }
  }
  return 0
}

/**
 * Find the tightest in-order subsequence window for `query` inside `target`.
 * Returns `{ start, span }` or null.
 */
function findTightestSubsequence(query: string, target: string, maxSpan: number): { start: number; span: number } | null {
  const qLen = query.length
  const tLen = target.length
  if (qLen < 2 || qLen >= tLen) return null

  const firstChar = query[0]
  let bestStart = -1
  let bestSpan = maxSpan + 1

  for (let s = 0; s <= tLen - qLen; s += 1) {
    if (target[s] !== firstChar) continue
    let qi = 1
    let ti = s + 1
    const limit = Math.min(tLen, s + bestSpan - 1)
    while (qi < qLen && ti < limit) {
      if (target[ti] === query[qi]) qi += 1
      ti += 1
    }
    if (qi === qLen) {
      const span = ti - s
      if (span < bestSpan) {
        bestSpan = span
        bestStart = s
        if (span === qLen) break
      }
    }
  }

  return bestStart >= 0 && bestSpan <= maxSpan ? { start: bestStart, span: bestSpan } : null
}

function scoreSubsequenceMatch(field: PreparedField, token: PreparedQueryToken, weight: number): number {
  const q = token.compact
  const qLen = q.length
  if (qLen < 2 || qLen > MAX_FUZZY_TOKEN_LEN || token.isNumeric) return 0

  if (token.hasHan && field.hasHan) {
    if (field.compact.length > 160) return 0
    const maxSpan = Math.max(qLen * 3, qLen + 4)
    const hit = findTightestSubsequence(q, field.compact, maxSpan)
    if (hit) {
      const tightness = qLen / hit.span
      const startBonus = hit.start === 0 ? 60 : Math.max(0, 40 - hit.start * 3)
      return 2450 + weight * 260 + tightness * 160 + startBonus
    }
    return 0
  }

  // For pure ASCII Latin queries, prefer anchored word-initial acronym matching
  // (e.g. "om" -> "Orchid Mantis") and strictly gate short <= 3 char acronyms
  // to concise name/alias fields so descriptions and multi-word landmarks do
  // not emit noisy hits. Arbitrary subsequence requires length >= 4.
  if (token.isAsciiAlpha) {
    if (field.words.length >= qLen && qLen >= 2) {
      if (qLen <= 3) {
        const allowShortAcronym =
          weight >= 0.8 && (field.words.length === qLen || (qLen === 3 && field.words.length <= 4))
        if (allowShortAcronym) {
          let ok = true
          for (let k = 0; k < qLen; k += 1) {
            if (field.words[k][0] !== q[k]) {
              ok = false
              break
            }
          }
          if (ok) {
            const exactWords = field.words.length === qLen
            return 2550 + weight * 240 + (exactWords ? 80 : 40)
          }
        }
      } else {
        for (let start = 0; start <= field.words.length - qLen; start += 1) {
          let ok = true
          for (let k = 0; k < qLen; k += 1) {
            if (field.words[start + k][0] !== q[k]) {
              ok = false
              break
            }
          }
          if (ok) {
            const exactWords = start === 0 && field.words.length === qLen
            return 2550 + weight * 240 + (exactWords ? 80 : start === 0 ? 40 : 0)
          }
        }
      }
    }
    if (qLen >= 4 && field.compact.length <= 160) {
      const hit = findTightestSubsequence(q, field.compact, qLen + 3)
      if (hit) {
        const tightness = qLen / hit.span
        return 2400 + weight * 220 + tightness * 120
      }
    }
  }

  return 0
}

function scoreTypoMatch(field: PreparedField, token: PreparedQueryToken, weight: number): number {
  const q = token.compact
  const qLen = q.length
  if (token.isNumeric || qLen < 2 || qLen > MAX_FUZZY_TOKEN_LEN) return 0

  if (token.hasHan) {
    if (!field.hasHan) return 0
    // Chinese terms allow 1 wrong character (2 only on very long 8+ char phrases).
    const maxDist = qLen >= 8 ? 2 : 1
    const minShared = qLen === 2 ? 1 : qLen - maxDist
    let bestDist = maxDist + 1
    let bestLenDiff = 99

    const evaluate = (candidate: string) => {
      if (Math.abs(candidate.length - qLen) > maxDist) return
      if (sharedCharCount(token.charCounts, candidate) < minShared) return
      const dist = damerauLevenshtein(q, candidate, Math.min(maxDist, bestDist - 1))
      if (dist < bestDist || (dist === bestDist && Math.abs(candidate.length - qLen) < bestLenDiff)) {
        bestDist = dist
        bestLenDiff = Math.abs(candidate.length - qLen)
      }
    }

    // For 2-char CJK queries, restrict DL typo matching to short whole fields/segments
    // (length 2..3) to prevent 1-char overlap from flooding long descriptions.
    if (qLen === 2) {
      if (field.compact.length >= 2 && field.compact.length <= 3) evaluate(field.compact)
      for (let i = 0; i < field.cjkSegments.length; i += 1) {
        const seg = field.cjkSegments[i]
        if (seg.length >= 2 && seg.length <= 3) evaluate(seg)
      }
    } else {
      // Never shrink a 3-char CJK query down to a 2-char word via deletion.
      const minCandLen = qLen === 3 ? 3 : Math.max(2, qLen - maxDist)
      if (field.compact.length >= minCandLen && field.compact.length <= qLen + maxDist) {
        evaluate(field.compact)
      } else if (qLen >= 4 && field.compact.length > qLen + maxDist && field.compact.length <= 80) {
        // Sliding windows over longer CJK fields require qLen >= 4 so 3-char
        // queries cannot match arbitrary 2-char prefixes like "AB*" via 1-char edit.
        const winMin = qLen
        const winMax = Math.min(field.compact.length, qLen + 1)
        for (let wLen = winMin; wLen <= winMax; wLen += 1) {
          for (let start = 0; start <= field.compact.length - wLen; start += 1) {
            evaluate(field.compact.slice(start, start + wLen))
            if (bestDist === 1 && bestLenDiff === 0) break
          }
          if (bestDist === 1 && bestLenDiff === 0) break
        }
      }
    }

    if (bestDist <= maxDist) {
      const base = bestDist === 1 ? 1450 : 1050
      const simBonus = Math.max(0, 120 - bestLenDiff * 40)
      return base + weight * 300 + simBonus
    }
    return 0
  }

  // Non-CJK (Latin / alphanumeric): strict length floor of 4 to avoid short-word noise.
  if (qLen < 4) return 0
  const maxDist = qLen >= 7 ? 2 : 1
  const minShared = qLen - maxDist
  let bestDist = maxDist + 1
  let bestLenDiff = 99

  const evaluateWord = (candidate: string) => {
    if (candidate.length < 3 || Math.abs(candidate.length - qLen) > maxDist) return
    if (sharedCharCount(token.charCounts, candidate) < minShared) return
    const dist = damerauLevenshtein(q, candidate, Math.min(maxDist, bestDist - 1))
    if (dist < bestDist || (dist === bestDist && Math.abs(candidate.length - qLen) < bestLenDiff)) {
      bestDist = dist
      bestLenDiff = Math.abs(candidate.length - qLen)
    }
  }

  for (let i = 0; i < field.words.length; i += 1) {
    const word = field.words[i]
    evaluateWord(word)
    // Allow typo'd prefix of a longer English word (e.g. "tomto" -> "tomatoes").
    if (qLen >= 5 && word.length > qLen + maxDist) {
      evaluateWord(word.slice(0, qLen + 1))
      evaluateWord(word.slice(0, qLen))
    }
    if (bestDist === 1 && bestLenDiff === 0) break
  }

  // Also check compact field for multi-word typos without spaces (e.g. "orchildmantis").
  if (bestDist > 1 && Math.abs(field.compact.length - qLen) <= maxDist) {
    evaluateWord(field.compact)
  }

  if (bestDist <= maxDist) {
    const base = bestDist === 1 ? 1450 : 1050
    const simBonus = Math.max(0, 120 - bestLenDiff * 35)
    return base + weight * 300 + simBonus
  }

  return 0
}

function scoreTokenOnField(
  field: PreparedField,
  token: PreparedQueryToken,
  weight: number,
  strict: boolean,
): number {
  const direct = scoreDirectMatch(field, token.norm, token.compact, weight)
  if (direct > 0 || strict) return direct

  // Explicit comparison operators (e.g. ">=Purple") require a direct match.
  if (OPERATOR_RE.test(token.norm)) return 0

  const pinyin = scorePinyinMatch(field, token, weight)
  if (pinyin > 0) return pinyin

  const subseq = scoreSubsequenceMatch(field, token, weight)
  if (subseq > 0) return subseq

  const homophone = scoreHomophoneMatch(field, token, weight)
  if (homophone > 0) return homophone

  return scoreTypoMatch(field, token, weight)
}

function unwrapField(input: SearchFieldInput): { text: string; weight: number } | null {
  if (!input) return null
  if (typeof input === 'string') {
    return input.trim() ? { text: input, weight: 1 } : null
  }
  if (!input.text || !input.text.trim()) return null
  const w = input.weight ?? 1
  return { text: input.text, weight: w > 0 ? Math.min(1, w) : 0.1 }
}

interface DetailedScore {
  score: number
  minTokenScore: number
}

function scoreFuzzyFieldsDetailed(
  fields: readonly SearchFieldInput[],
  prepared: PreparedQuery,
  options?: { strict?: boolean; combineWith?: 'AND' | 'OR'; matchAllTokensInSameField?: boolean },
): DetailedScore {
  if (prepared.isEmpty) return { score: 1, minTokenScore: 1 }

  const strict = options?.strict ?? false
  const combineWith = options?.combineWith ?? 'AND'
  const sameField = options?.matchAllTokensInSameField ?? false
  const readyFields: Array<{ field: PreparedField; weight: number }> = []
  for (let i = 0; i < fields.length; i += 1) {
    const unwrapped = unwrapField(fields[i])
    if (!unwrapped) continue
    const pf = prepareField(unwrapped.text)
    if (pf.norm) readyFields.push({ field: pf, weight: unwrapped.weight })
  }
  if (readyFields.length === 0) return { score: 0, minTokenScore: 0 }

  if (sameField && prepared.tokens.length > 1) {
    let bestScore = 0
    let bestMin = 0
    for (let f = 0; f < readyFields.length; f += 1) {
      const { field, weight } = readyFields[f]
      let fieldTotal = 0
      let fieldMin = Infinity
      let allMatched = true
      for (let t = 0; t < prepared.tokens.length; t += 1) {
        const s = scoreTokenOnField(field, prepared.tokens[t], weight, strict)
        if (s <= 0) {
          allMatched = false
          break
        }
        fieldTotal += s
        if (s < fieldMin) fieldMin = s
      }
      if (!allMatched) continue
      let fieldScore = fieldTotal / prepared.tokens.length
      const phraseScore = scoreDirectMatch(field, prepared.norm, prepared.compact, weight)
      if (phraseScore > 0) fieldScore += 600 + phraseScore * 0.1
      if (fieldScore > bestScore) {
        bestScore = fieldScore
        bestMin = fieldMin
      }
    }
    return { score: bestScore, minTokenScore: bestScore > 0 ? bestMin : 0 }
  }

  let totalScore = 0
  let matchedCount = 0
  let minTokenScore = Infinity
  for (let t = 0; t < prepared.tokens.length; t += 1) {
    const token = prepared.tokens[t]
    let bestForToken = 0
    for (let f = 0; f < readyFields.length; f += 1) {
      const { field, weight } = readyFields[f]
      const s = scoreTokenOnField(field, token, weight, strict)
      if (s > bestForToken) bestForToken = s
    }
    if (bestForToken <= 0) {
      if (combineWith === 'AND') return { score: 0, minTokenScore: 0 }
      continue
    }
    matchedCount += 1
    totalScore += bestForToken
    if (bestForToken < minTokenScore) minTokenScore = bestForToken
  }

  if (matchedCount === 0) return { score: 0, minTokenScore: 0 }

  let finalScore =
    combineWith === 'OR' && matchedCount < prepared.tokens.length
      ? (totalScore / matchedCount) * (0.65 + 0.35 * (matchedCount / prepared.tokens.length))
      : totalScore / prepared.tokens.length

  // Multi-term phrase bonus: a direct match of the full phrase on one field
  // outranks scattered token hits across unrelated fields.
  if (prepared.tokens.length > 1 && matchedCount === prepared.tokens.length) {
    let bestPhrase = 0
    for (let f = 0; f < readyFields.length; f += 1) {
      const { field, weight } = readyFields[f]
      const phraseScore = scoreDirectMatch(field, prepared.norm, prepared.compact, weight)
      if (phraseScore > bestPhrase) bestPhrase = phraseScore
    }
    if (bestPhrase > 0) finalScore += 600 + bestPhrase * 0.1
  }

  return { score: finalScore, minTokenScore }
}

/**
 * Score an item's fields against a query string or pre-prepared query.
 * Returns 0 when the item does not match; positive numbers rank higher = better.
 */
export function scoreFuzzyFields(
  fields: readonly SearchFieldInput[],
  query: string | PreparedQuery,
  options?: { strict?: boolean; combineWith?: 'AND' | 'OR'; matchAllTokensInSameField?: boolean },
): number {
  const prepared = typeof query === 'string' ? prepareFuzzyQuery(query) : query
  return scoreFuzzyFieldsDetailed(fields, prepared, options).score
}

/** Boolean convenience wrapper around `scoreFuzzyFields`. */
export function matchesFuzzy(
  fields: readonly SearchFieldInput[],
  query: string | PreparedQuery,
  options?: { strict?: boolean; combineWith?: 'AND' | 'OR'; matchAllTokensInSameField?: boolean },
): boolean {
  return scoreFuzzyFields(fields, query, options) > 0
}

const DIRECT_SCORE_THRESHOLD = 3900
const PINYIN_SCORE_FLOOR = 3000

/**
 * Filter and rank a list of items using the shared fuzzy search engine.
 * When `query` is empty/whitespace, returns a shallow copy in original order.
 */
export function fuzzyFilter<T>(
  items: readonly T[],
  query: string,
  getFields: (item: T) => readonly SearchFieldInput[],
  options?: FuzzyFilterOptions<T>,
): T[] {
  const prepared = prepareFuzzyQuery(query)
  if (prepared.isEmpty) {
    return options?.limit !== undefined ? items.slice(0, options.limit) : items.slice()
  }

  const strict = options?.strict ?? false
  const combineWith = options?.combineWith ?? 'AND'
  const sameField = options?.matchAllTokensInSameField ?? false
  const scored: Array<{ item: T; score: number; minTokenScore: number; index: number }> = []
  let hasDirect = false
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    const { score, minTokenScore } = scoreFuzzyFieldsDetailed(getFields(item), prepared, {
      strict,
      combineWith,
      matchAllTokensInSameField: sameField,
    })
    if (score > 0) {
      if (minTokenScore >= DIRECT_SCORE_THRESHOLD) hasDirect = true
      scored.push({ item, score, minTokenScore, index: i })
    }
  }

  // When clean direct hits exist, keep direct and pinyin matches while dropping
  // subsequence/homophone/typo fallbacks so exact searches stay noise-free.
  const filtered =
    hasDirect && !options?.includeFuzzyWithDirect
      ? scored.filter((entry) => entry.minTokenScore >= PINYIN_SCORE_FLOOR)
      : scored

  if (!options?.preserveOrder) {
    const tieBreak = options?.tieBreak
    filtered.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (tieBreak) {
        const cmp = tieBreak(a.item, b.item)
        if (cmp !== 0) return cmp
      }
      return a.index - b.index
    })
  }

  const limited = options?.limit !== undefined ? filtered.slice(0, options.limit) : filtered
  return limited.map((entry) => entry.item)
}

/**
 * Drop-in `cmdk` filter callback returning a normalized relevance score in [0, 1].
 * Returns 1 when search is blank, 0 when unmatched, and higher positive scores
 * for exact/prefix matches than fuzzy matches so cmdk sorts exact hits first.
 */
export function cmdkFuzzyFilter(value: string, search: string): number {
  const prepared = prepareFuzzyQuery(search)
  if (prepared.isEmpty) return 1
  const score = scoreFuzzyFields([value], prepared)
  if (score <= 0) return 0
  return Math.min(1, score / 7600)
}
