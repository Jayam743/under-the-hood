import { useSyncExternalStore } from 'react'
import { Rating } from 'ts-fsrs'
import { idbGet, idbSet } from './idb.ts'
import { newStoredCard, review, type Graded, type StoredCard } from '../srs/schedule.ts'
import { conceptById, concepts, questionIndex } from '../content/index.ts'

const KEY = 'progress'
export const SCHEMA_VERSION = 1

export interface ReviewEntry {
  q: string
  c: string
  /** ISO time of the review. */
  t: string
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

export async function initStore(): Promise<void> {
  const raw = await idbGet<unknown>(KEY)
  const parsed = parseProgress(raw)
  // Unreadable data (e.g. a newer schema after a rollback) would be overwritten by the next review: park a copy first.
  if (raw !== undefined && !parsed) await idbSet(`${KEY}-unreadable-${Date.now()}`, raw)
  state = parsed ?? empty()
  try {
    // Ask the browser not to evict our data; harmless if denied or unsupported.
    if (navigator.storage?.persist) void navigator.storage.persist()
  } catch {
    /* ignore */
  }
}

const persist = () => void idbSet(KEY, state)

export const useProgress = (): Progress =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )

export function recordReview(questionId: string, rating: Graded, extra: { ratio?: number; answer?: string } = {}, now = new Date()) {
  const hit = questionIndex.get(questionId)
  if (!hit) return
  const prev = state.cards[questionId] ?? newStoredCard(now)
  const entry: ReviewEntry = { q: questionId, c: hit.concept.id, t: now.toISOString(), rating, ...extra }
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
  persist()
  emit()
}

export const exportProgressJson = (): string => JSON.stringify(state, null, 2)

export function importProgressJson(text: string): { ok: true } | { ok: false; error: string } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' }
  }
  const p = parseProgress(raw)
  if (!p) return { ok: false, error: 'That file is not under-the-hood progress (wrong version or shape).' }
  replaceProgress(p)
  return { ok: true }
}

// ---- derived stats ----

export const dayKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

export interface Stats {
  streak: number
  today: number
  total: number
}

export function stats(p: Progress, now = new Date()): Stats {
  const days = new Set(p.logs.map((l) => dayKey(new Date(l.t))))
  const today = p.logs.filter((l) => dayKey(new Date(l.t)) === dayKey(now)).length
  // The streak stays alive through today until the day ends: start from yesterday if nothing yet today.
  const cursor = new Date(now)
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (days.has(dayKey(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return { streak, today, total: p.logs.length }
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

export type StationState = 'locked' | 'unlocked' | 'due'

export function stationState(p: Progress, conceptId: string, now = new Date()): StationState {
  if (!isUnlocked(p, conceptId)) return 'locked'
  const c = conceptById.get(conceptId)
  const due = c?.questions.some((q) => {
    const card = p.cards[q.id]
    return card ? isDue(card, now) : false
  })
  return due ? 'due' : 'unlocked'
}
