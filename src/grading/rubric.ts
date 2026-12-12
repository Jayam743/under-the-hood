import type { KeyPoint } from '../content/types.ts'

export type Grade = 'again' | 'hard' | 'good' | 'easy'

export interface PointResult {
  id: string
  hit: boolean
  /** Matched stretch of the original answer (when hit). */
  span?: { start: number; end: number; text: string }
}

interface Tok {
  stem: string
  start: number
  end: number
}

/** Words the suffix rules would mangle into a different term (https -> http). */
const KEEP = new Set(['https', 'wss'])

export function stem(word: string): string {
  // Acronyms (HTTPS, TCP, DNS) are already a root form.
  if (/^\p{Lu}[\p{Lu}\p{N}]+$/u.test(word)) return word.toLowerCase()
  let w = word.toLowerCase()
  if (KEEP.has(w)) return w
  if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y'
  else if (w.length > 4 && w.endsWith('sses')) w = w.slice(0, -2)
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) w = w.slice(0, -1)
  // -ing / -ed, undoubling the final consonant (running -> run) but not l/s/z (calling -> call, passing -> pass).
  const suffix = w.length > 5 && w.endsWith('ing') ? 3 : w.length > 4 && w.endsWith('ed') && !w.endsWith('eed') ? 2 : 0
  if (suffix) {
    w = w.slice(0, -suffix)
    if (/([^aeiouslz])\1$/.test(w)) w = w.slice(0, -1)
  }
  // Silent e and y -> i so route/routing/routed and cookie/cookies/cooky land on one stem.
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1)
  if (w.length > 2 && w.endsWith('y')) w = w.slice(0, -1) + 'i'
  return w
}

// Stored stemmed so they match stemmed tokens (stem('this') is 'thi').
const STOP = new Set(
  'a an the of to in on at for and or is are was were be been it its this that these those with as by from so than then'
    .split(' ')
    .map((w) => stem(w)),
)

/** Lowercase, strip punctuation, stem. Keeps original offsets for span reporting. */
export function tokenize(text: string): Tok[] {
  const out: Tok[] = []
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    // Acronym plurals (IPs, URLs, APIs) -> singular; the generic rule skips words this short.
    const word = /^\p{Lu}{2,}s$/u.test(m[0]) ? m[0].slice(0, -1) : m[0]
    out.push({ stem: stem(word), start: m.index, end: m.index + m[0].length })
  }
  return out
}

export function normalize(text: string): string {
  return tokenize(text)
    .map((t) => t.stem)
    .join(' ')
}

const TOKEN_COVERAGE = 0.6

/** Longest answer the UI accepts (also bounds matcher work). */
export const MAX_ANSWER_LENGTH = 4000

/**
 * Proximity: keyword coverage only counts when the matched keywords sit inside one window of answer
 * tokens (stop words included). Window = max(12, 3 x number of keywords), so a long key point gets more
 * room but keywords scattered across an essay no longer add up to a hit. Synonym phrases are exempt.
 */
export const proximityWindow = (keywordCount: number): number => Math.max(12, keywordCount * 3)

/** Best window of answer tokens: the matching tokens of the most distinct wanted stems within `size` tokens. */
function bestWindow(answer: Tok[], wanted: string[], size: number): { distinct: number; toks: Tok[] } {
  const want = new Set(wanted)
  let best: { distinct: number; toks: Tok[] } = { distinct: 0, toks: [] }
  for (let i = 0; i < answer.length; i++) {
    const toks = answer.slice(i, i + size).filter((t) => want.has(t.stem))
    const distinct = new Set(toks.map((t) => t.stem)).size
    if (distinct > best.distinct) best = { distinct, toks }
  }
  return best
}

function phraseSpan(answer: Tok[], phrase: string[]): Tok[] | null {
  if (phrase.length === 0) return null
  for (let i = 0; i + phrase.length <= answer.length; i++) {
    if (phrase.every((p, j) => answer[i + j]?.stem === p)) return answer.slice(i, i + phrase.length)
  }
  return null
}

export function matchKeyPoint(answerText: string, kp: KeyPoint, answerToks = tokenize(answerText)): PointResult {
  const toResult = (toks: Tok[]): PointResult => {
    const start = Math.min(...toks.map((t) => t.start))
    const end = Math.max(...toks.map((t) => t.end))
    return { id: kp.id, hit: true, span: { start, end, text: answerText.slice(start, end) } }
  }

  for (const syn of kp.synonyms) {
    const hit = phraseSpan(answerToks, tokenize(syn).map((t) => t.stem))
    if (hit) return toResult(hit)
  }

  const wanted = [...new Set(tokenize(kp.text).map((t) => t.stem).filter((s) => !STOP.has(s)))]
  if (wanted.length > 0) {
    const best = bestWindow(answerToks, wanted, proximityWindow(wanted.length))
    if (best.distinct / wanted.length >= TOKEN_COVERAGE) return toResult(best.toks)
  }
  return { id: kp.id, hit: false }
}

export function gradeAnswer(answerText: string, keyPoints: KeyPoint[]): PointResult[] {
  const toks = tokenize(answerText)
  return keyPoints.map((kp) => matchKeyPoint(answerText, kp, toks))
}

/** Confirmed ratio -> grade. 0-25% Again, 25-60% Hard, 60-90% Good, 90%+ Easy. */
export function ratioToGrade(ratio: number): Grade {
  if (ratio < 0.25) return 'again'
  if (ratio < 0.6) return 'hard'
  if (ratio < 0.9) return 'good'
  return 'easy'
}
