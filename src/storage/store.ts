import { useSyncExternalStore } from 'react'
import { Rating } from 'ts-fsrs'
import { idbGet, idbSet, onDbVersionChange } from './idb.ts'
import { dayKey, streakAndToday, utcOffsetMinutes } from './streak.ts'
import { newStoredCard, review, type Graded, type StoredCard } from '../srs/schedule.ts'
import { conceptById, concepts, questionIndex } from '../content/index.ts'

const KEY = 'progress'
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
  cards: Record<string, StoredCard>
  logs: ReviewEntry[]
}

const empty = (): Progress => ({ v: SCHEMA_VERSION, cards: {}, logs: [] })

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
  return { v: SCHEMA_VERSION, cards, logs: r.logs.filter(validLog) }
}

// In-memory copy, rendered synchronously; IndexedDB is the durable mirror.
let state: Progress = empty()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

// ---- storage health (drives the banner) ----

export interface StorageStatus {
  /** The last save failed and has not been followed by a good one. */
  saveFailed: boolean
  /** The user dismissed the save-failed banner (resets on the next failure). */
  dismissed: boolean
  /** Another tab upgraded/deleted the database; this tab must reload. */
  needsReload: boolean
}
let status: StorageStatus = { saveFailed: false, dismissed: false, needsReload: false }
const setStatus = (patch: Partial<StorageStatus>) => {
  status = { ...status, ...patch }
  emit()
}
export const dismissSaveError = () => setStatus({ dismissed: true })
export const useStorageStatus = (): StorageStatus => useSyncExternalStore(subscribe, () => status)

// ---- multi-tab sync ----

const CHANNEL = 'under-the-hood-progress'
let channel: BroadcastChannel | null = null
const notifyOthers = (type: 'saved' | 'replaced') => {
  try {
    channel?.postMessage({ type })
  } catch {
    /* ignore */
  }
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
  return { v: SCHEMA_VERSION, cards, logs }
}

async function readStored(): Promise<Progress | null> {
  return parseProgress(await idbGet<unknown>(KEY))
}

/** Pull in whatever other tabs saved. Cheap no-op if storage is unavailable. */
async function reloadFromDb(replace = false) {
  const stored = await readStored()
  if (!stored) return
  state = replace ? stored : mergeProgress(state, stored)
  emit()
}

export async function initStore(): Promise<void> {
  const raw = await idbGet<unknown>(KEY)
  const parsed = parseProgress(raw)
  // Unreadable data (e.g. a newer schema after a rollback) would be overwritten by the next review: park a copy first.
  if (raw !== undefined && !parsed) await idbSet(`${KEY}-unreadable-${Date.now()}`, raw)
  state = parsed ?? empty()
  onDbVersionChange(() => setStatus({ needsReload: true }))
  // BroadcastChannel is missing in some older browsers; without it we still merge on every write and on tab focus.
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(CHANNEL)
      channel.onmessage = (e: MessageEvent) => void reloadFromDb((e.data as { type?: string } | null)?.type === 'replaced')
    } catch {
      channel = null
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void reloadFromDb()
    })
  }
  try {
    // Ask the browser not to evict our data; harmless if denied or unsupported.
    if (navigator.storage?.persist) void navigator.storage.persist()
  } catch {
    /* ignore */
  }
}

// Saves run one at a time. Each non-replacing save first merges what other tabs wrote, so tabs never clobber each other.
let saveChain: Promise<void> = Promise.resolve()
function persist(replace = false) {
  saveChain = saveChain.then(async () => {
    if (!replace) {
      const stored = await readStored()
      if (stored) {
        state = mergeProgress(state, stored)
        emit()
      }
    }
    const ok = await idbSet(KEY, state)
    setStatus(ok ? { saveFailed: false, dismissed: false } : { saveFailed: true, dismissed: false })
    if (ok) notifyOthers(replace ? 'replaced' : 'saved')
  })
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useProgress = (): Progress => useSyncExternalStore(subscribe, () => state)

export function recordReview(questionId: string, rating: Graded, extra: { ratio?: number; answer?: string } = {}, now = new Date()) {
  const hit = questionIndex.get(questionId)
  if (!hit) return
  const prev = state.cards[questionId] ?? newStoredCard(now)
  const entry: ReviewEntry = { q: questionId, c: hit.concept.id, t: now.toISOString(), d: dayKey(now), o: utcOffsetMinutes(now), rating, ...extra }
  state = {
    ...state,
    cards: { ...state.cards, [questionId]: review(prev, rating, now) },
    logs: [...state.logs, entry],
  }
  persist()
  emit()
}

export function replaceProgress(p: Progress) {
  state = p
  persist(true)
  emit()
}

export const exportProgressJson = (): string => JSON.stringify(state, null, 2)

/** Parse and validate an import file without applying it. */
export function parseProgressJson(text: string): { ok: true; progress: Progress } | { ok: false; error: string } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' }
  }
  const progress = parseProgress(raw)
  if (!progress) return { ok: false, error: 'That file is not under-the-hood progress (wrong version or shape).' }
  return { ok: true, progress }
}

/** Apply a confirmed import. Merge keeps the newer review state per card; replace discards current progress. */
export function applyImport(p: Progress, mode: 'merge' | 'replace') {
  if (mode === 'replace') return replaceProgress(p)
  state = mergeProgress(state, p)
  persist()
  emit()
}

export const currentCounts = (): { cards: number; logs: number } => ({ cards: Object.keys(state.cards).length, logs: state.logs.length })

// ---- derived stats ----

export interface Stats {
  streak: number
  today: number
  total: number
}

export function stats(p: Progress, now = new Date()): Stats {
  return { ...streakAndToday(p.logs, now), total: p.logs.length }
}

export function isUnlocked(p: Progress, conceptId: string): boolean {
  const c = conceptById.get(conceptId)
  if (!c) return false
  return c.prereqs.every((pre) => p.logs.some((l) => l.c === pre && l.rating >= Rating.Good))
}

export const isDue = (card: StoredCard, now: Date): boolean => new Date(card.due) <= now

export function dueQuestions(p: Progress, now = new Date()): string[] {
  return concepts
    .filter((c) => isUnlocked(p, c.id))
    .flatMap((c) => c.questions.map((q) => q.id))
    .filter((id) => {
      const card = p.cards[id]
      return card !== undefined && isDue(card, now)
    })
}

export function newQuestions(p: Progress): string[] {
  return concepts
    .filter((c) => isUnlocked(p, c.id))
    .flatMap((c) => c.questions.map((q) => q.id))
    .filter((id) => p.cards[id] === undefined)
}

export const SESSION_SIZE = 10
export const MAX_NEW = 5

/** Questions for one session: everything due first, then a few new ones, capped. */
export function buildSession(p: Progress, now = new Date()): string[] {
  return [...dueQuestions(p, now), ...newQuestions(p).slice(0, MAX_NEW)].slice(0, SESSION_SIZE)
}

export interface DueCounts {
  /** Due today. */
  due: number
  /** Due before today began. */
  late: number
  /** Unlocked and never reviewed. */
  fresh: number
}

export function dueCounts(p: Progress, now = new Date()): DueCounts {
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const ids = dueQuestions(p, now)
  const late = ids.filter((id) => Date.parse(p.cards[id]!.due) < dayStart).length
  return { due: ids.length - late, late, fresh: newQuestions(p).length }
}

export type StationState = 'locked' | 'unlocked' | 'due' | 'done'

export function stationState(p: Progress, conceptId: string, now = new Date()): StationState {
  if (!isUnlocked(p, conceptId)) return 'locked'
  const c = conceptById.get(conceptId)
  if (!c) return 'unlocked'
  const due = c.questions.some((q) => {
    const card = p.cards[q.id]
    return card ? isDue(card, now) : false
  })
  if (due) return 'due'
  return c.questions.length > 0 && c.questions.every((q) => p.cards[q.id] !== undefined) ? 'done' : 'unlocked'
}

export interface UpNext {
  conceptId: string
  state: StationState
}

/** Concepts worth opening next: due ones first, then open ones with unseen cards, then the nearest locked ones. */
export function upNext(p: Progress, now = new Date(), limit = 8): UpNext[] {
  const all = concepts.map((c) => ({ conceptId: c.id, state: stationState(p, c.id, now) }))
  const rank: Record<StationState, number> = { due: 0, unlocked: 1, locked: 2, done: 3 }
  return all
    .filter((x) => x.state !== 'done')
    .sort((a, b) => rank[a.state] - rank[b.state])
    .slice(0, limit)
}
