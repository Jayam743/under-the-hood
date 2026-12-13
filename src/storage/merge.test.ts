import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeProgress, parseProgress, reconcile, type Progress } from './merge.ts'
import type { StoredCard } from '../srs/schedule.ts'

const card = (last: string, reps = 1): StoredCard =>
  ({ due: last, stability: 1, difficulty: 5, scheduled_days: 1, learning_steps: 0, reps, lapses: 0, state: 2, last_review: last }) as StoredCard
const entry = (q: string, t: string) => ({ q, c: 'c', t, rating: 3 })
const prog = (ids: string[], t: string, epoch?: number): Progress => ({
  v: 1,
  ...(epoch === undefined ? {} : { epoch }),
  cards: Object.fromEntries(ids.map((id) => [id, card(t)])),
  logs: ids.map((id) => entry(id, t)),
})

// A tiny stand-in for the shared database plus the persist() algorithm in store.ts.
const makeDb = (initial: Progress) => {
  let stored = initial
  return {
    read: () => stored,
    save: (state: Progress): Progress => {
      const next = reconcile(state, stored)
      stored = next
      return next
    },
    write: (state: Progress) => {
      stored = state
    },
  }
}

test('epoch is optional on old data and validated when present', () => {
  assert.equal(parseProgress({ v: 1, cards: {}, logs: [] })?.epoch, undefined)
  assert.equal(parseProgress({ v: 1, cards: {}, logs: [], epoch: 5 })?.epoch, 5)
  assert.equal(parseProgress({ v: 1, cards: {}, logs: [], epoch: 'x' })?.epoch, undefined)
  assert.equal(parseProgress({ v: 1, cards: {}, logs: [], epoch: -3 })?.epoch, undefined)
})

test('merge keeps the larger epoch', () => {
  assert.equal(mergeProgress(prog(['a'], '2026-01-01T00:00:00Z', 10), prog(['b'], '2026-01-01T00:00:00Z')).epoch, 10)
})

test('a replace from tab A is not undone by a stale tab B saving with no channel message', () => {
  const old = prog(['a', 'b', 'c'], '2026-01-01T00:00:00Z')
  const db = makeDb(old)
  const replaced = prog(['x'], '2026-01-02T00:00:00Z', Date.parse('2026-01-03T00:00:00Z'))
  db.write(replaced) // tab A: replaceProgress
  const staleB = old // tab B never heard about it
  const afterB = db.save(staleB) // tab B persist()
  assert.deepEqual(db.read(), replaced)
  assert.deepEqual(afterB, replaced)
})

test('a stale tab keeps only its own reviews made after the replace', () => {
  const epoch = Date.parse('2026-01-03T00:00:00Z')
  const replaced = prog(['x'], '2026-01-02T00:00:00Z', epoch)
  const db = makeDb(replaced)
  const staleB = mergeProgress(prog(['a'], '2026-01-01T00:00:00Z'), prog(['n'], '2026-01-04T00:00:00Z'))
  const out = db.save(staleB)
  assert.deepEqual(Object.keys(out.cards).sort(), ['n', 'x'])
  assert.deepEqual(out.logs.map((l) => l.q).sort(), ['n', 'x'])
  assert.equal(out.epoch, epoch)
})

test('a review recorded during a replaced reload survives', () => {
  const epoch = Date.parse('2026-01-03T00:00:00Z')
  const replaced = prog(['x'], '2026-01-02T00:00:00Z', epoch)
  // The reload is queued on the save chain; a review lands in local state before it runs.
  const local = mergeProgress(prog(['a'], '2026-01-01T00:00:00Z'), prog(['fresh'], '2026-01-05T00:00:00Z'))
  const out = reconcile(local, replaced)
  assert.ok(out.cards.fresh)
  assert.ok(out.cards.x)
  assert.equal(out.cards.a, undefined)
  assert.equal(out.epoch, epoch)
})

test('the replacing tab keeps its state when the store lags', () => {
  const replaced = prog(['x'], '2026-01-02T00:00:00Z', Date.parse('2026-01-03T00:00:00Z'))
  assert.deepEqual(reconcile(replaced, prog(['a'], '2026-01-01T00:00:00Z')), replaced)
})

test('equal epochs union-merge', () => {
  const out = reconcile(prog(['a'], '2026-01-01T00:00:00Z'), prog(['b'], '2026-01-01T00:00:00Z'))
  assert.deepEqual(Object.keys(out.cards).sort(), ['a', 'b'])
})

test('the replacing tab keeps stored reviews made after its epoch', () => {
  const epoch = Date.parse('2026-01-03T00:00:00Z')
  const replaced = prog(['x'], '2026-01-02T00:00:00Z', epoch)
  // A stale tab saved a review after the replace epoch, plus old pre-replace data.
  const stored = mergeProgress(prog(['old'], '2026-01-01T00:00:00Z'), prog(['late'], '2026-01-04T00:00:00Z'))
  const out = reconcile(replaced, stored)
  assert.ok(out.cards.x)
  assert.ok(out.cards.late)
  assert.equal(out.cards.old, undefined)
  assert.equal(out.logs.some((l) => l.q === 'late'), true)
  assert.equal(out.logs.some((l) => l.q === 'old'), false)
  assert.equal(out.epoch, epoch)
})
