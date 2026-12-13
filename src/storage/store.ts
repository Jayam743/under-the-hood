import { useSyncExternalStore } from 'react'
import { Rating } from 'ts-fsrs'
import { idbGet, idbSet, idbUpdate, onDbVersionChange } from './idb.ts'
import { dayKey, streakAndToday, utcOffsetMinutes } from './streak.ts'
import { newStoredCard, review, type Graded, type StoredCard } from '../srs/schedule.ts'
import { SCHEMA_VERSION, empty, mergeProgress, parseProgress, reconcile, type Progress, type ReviewEntry } from './merge.ts'
import { conceptById, concepts, questionIndex } from '../content/index.ts'

const KEY = 'progress'

export { SCHEMA_VERSION, mergeProgress, parseProgress, type Progress, type ReviewEntry }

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

async function readStored(): Promise<Progress | null> {
  return parseProgress(await idbGet<unknown>(KEY))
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
      channel.onmessage = () => reloadFromDb()
    } catch {
      channel = null
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reloadFromDb()
    })
  }
  try {
    // Ask the browser not to evict our data; harmless if denied or unsupported.
    if (navigator.storage?.persist) void navigator.storage.persist()
  } catch {
    /* ignore */
  }
}

// Saves and reloads run one at a time on this chain, so a review recorded mid-reload is never lost.
// Every pass reconciles with what is stored first (see reconcile): tabs never clobber each other, and a
// Replace import (newer epoch) is adopted rather than merged back, even by a stale tab with no channel message.
let saveChain: Promise<void> = Promise.resolve()
function persist(replace = false) {
  saveChain = saveChain.then(async () => {
    // Read + reconcile + write happen in one IDB transaction, so two tabs can never both reconcile against the same snapshot.
    // For a replace, our newer epoch makes reconcile keep local and only fold in stored reviews made after it.
    const res = await idbUpdate(KEY, (raw) => {
      const stored = parseProgress(raw)
      return stored ? reconcile(state, stored) : state
    })
    if (res.ok && res.value) {
      // Reviews recorded while the transaction was pending are in `state` already; union keeps them.
      state = reconcile(state, res.value)
      emit()
    }
    setStatus(res.ok ? { saveFailed: false, dismissed: false } : { saveFailed: true, dismissed: false })
    if (res.ok) notifyOthers(replace ? 'replaced' : 'saved')
  })
}

/** Pull in whatever other tabs saved. Cheap no-op if storage is unavailable. */
function reloadFromDb() {
  saveChain = saveChain.then(async () => {
    const stored = await readStored()
    if (!stored) return
    const before = state
    state = reconcile(state, stored)
    emit()
    // Our replace epoch is newer than what is stored (a stale tab overwrote it): write ours back.
    if ((before.epoch ?? 0) > (stored.epoch ?? 0)) persist(true)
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
  state = { ...p, epoch: Math.max(Date.now(), (state.epoch ?? 0) + 1) }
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
  // A file's own epoch is never trusted: it could be stale or far in the future.
  delete progress.epoch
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
