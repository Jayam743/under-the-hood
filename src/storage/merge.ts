// Pure progress shape, validation and cross-tab merge logic (no browser or content imports) so it can be unit tested.
import type { StoredCard } from '../srs/schedule.ts'

export const SCHEMA_VERSION = 1

export interface ReviewEntry {
  q: string
  c: string
  /** ISO time of the review. */
  t: string
  /** Local calendar day at review time ("Y-M-D"); keeps streaks stable across time-zone changes. */
  d?: string
  /** Local UTC offset in minutes (east positive) at review time; lets streaks tell a time-zone change from a skipped day. */
  o?: number
  /** 1 Again, 2 Hard, 3 Good, 4 Easy. */
  rating: number
  /** Confirmed ratio for rubric-graded questions. */
  ratio?: number
  /** Raw learner answer, kept so a later AI grader can re-grade it. */
  answer?: string
}

export interface Progress {
  v: number
  /** Time (ms) of the last Replace import. A tab holding an older epoch adopts stored data instead of merging it back. */
  epoch?: number
  cards: Record<string, StoredCard>
  logs: ReviewEntry[]
}

export const empty = (): Progress => ({ v: SCHEMA_VERSION, cards: {}, logs: [] })

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isCount = (x: unknown): x is number => isNum(x) && Number.isInteger(x) && x >= 0
const isDateStr = (x: unknown): x is string => typeof x === 'string' && !Number.isNaN(Date.parse(x))

function validCard(c: unknown): c is StoredCard {
  if (typeof c !== 'object' || c === null) return false
  const r = c as Record<string, unknown>
  return (
    isDateStr(r.due) &&
    isNum(r.stability) &&
    isNum(r.difficulty) &&
    isCount(r.scheduled_days) &&
    isCount(r.learning_steps) &&
    isCount(r.reps) &&
    isCount(r.lapses) &&
    isCount(r.state) &&
    r.state <= 3 &&
    (r.last_review === undefined || isDateStr(r.last_review))
  )
}

function validLog(l: unknown): l is ReviewEntry {
  if (typeof l !== 'object' || l === null) return false
  const r = l as Record<string, unknown>
  return (
    typeof r.q === 'string' &&
    typeof r.c === 'string' &&
    isDateStr(r.t) &&
    (r.d === undefined || (typeof r.d === 'string' && /^\d{1,5}-\d{1,2}-\d{1,2}$/.test(r.d))) &&
    (r.o === undefined || (isNum(r.o) && Number.isInteger(r.o) && Math.abs(r.o) <= 1440)) &&
    isCount(r.rating) &&
    r.rating >= 1 &&
    r.rating <= 4 &&
    (r.ratio === undefined || isNum(r.ratio)) &&
    (r.answer === undefined || typeof r.answer === 'string')
  )
}

/** Returns a clean Progress or null when the input is not usable. Drops malformed entries. */
export function parseProgress(raw: unknown): Progress | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (r.v !== SCHEMA_VERSION || typeof r.cards !== 'object' || r.cards === null || !Array.isArray(r.logs)) return null
  // fromEntries defines own properties, so a "__proto__" key cannot swap the object's prototype.
  const cards: Record<string, StoredCard> = Object.fromEntries(Object.entries(r.cards).filter(([, v]) => validCard(v)))
  const out: Progress = { v: SCHEMA_VERSION, cards, logs: r.logs.filter(validLog) }
  if (isNum(r.epoch) && r.epoch >= 0) out.epoch = r.epoch
  return out
}

const newer = (a: StoredCard, b: StoredCard): StoredCard => {
  const ta = a.last_review ? Date.parse(a.last_review) : -1
  const tb = b.last_review ? Date.parse(b.last_review) : -1
  if (ta !== tb) return ta > tb ? a : b
  return b.reps > a.reps ? b : a
}

/** Union of two progress sets: per card the more recently reviewed state wins, logs are unioned by (question, time). */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const cards: Record<string, StoredCard> = { ...a.cards }
  for (const [id, c] of Object.entries(b.cards)) {
    const mine = Object.hasOwn(cards, id) ? cards[id] : undefined
    cards[id] = mine ? newer(mine, c) : c
  }
  const seen = new Set<string>()
  const logs = [...a.logs, ...b.logs]
    .filter((l) => {
      const k = `${l.q}|${l.t}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .sort((x, y) => Date.parse(x.t) - Date.parse(y.t))
  const epoch = Math.max(a.epoch ?? 0, b.epoch ?? 0)
  return epoch > 0 ? { v: SCHEMA_VERSION, epoch, cards, logs } : { v: SCHEMA_VERSION, cards, logs }
}

/** The part of a progress set reviewed after `epoch`. */
function since(p: Progress, epoch: number): Progress {
  const cards = Object.fromEntries(Object.entries(p.cards).filter(([, c]) => c.last_review !== undefined && Date.parse(c.last_review) > epoch))
  return { v: SCHEMA_VERSION, cards, logs: p.logs.filter((l) => Date.parse(l.t) > epoch) }
}

/**
 * Fold what is stored into this tab's state. Same epoch: union merge. Stored epoch newer (a Replace happened
 * elsewhere): adopt the stored data and keep only local reviews made after the replace. Local epoch newer:
 * the store is lagging, keep local plus anything a stale tab stored after our replace.
 */
export function reconcile(local: Progress, stored: Progress): Progress {
  const le = local.epoch ?? 0
  const se = stored.epoch ?? 0
  if (se > le) return { ...mergeProgress(stored, since(local, se)), epoch: se }
  if (le > se) return { ...mergeProgress(local, since(stored, le)), epoch: le }
  return mergeProgress(local, stored)
}

