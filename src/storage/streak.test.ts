import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayKey, recentDays, streakAndToday } from './streak.ts'

const at = (iso: string) => new Date(iso)
const log = (iso: string, d: string) => ({ t: iso, d })

test('consecutive days build a streak, alive through today', () => {
  const logs = [log('2026-12-10T12:00:00', '2026-12-10'), log('2026-12-11T12:00:00', '2026-12-11')]
  assert.equal(streakAndToday(logs, at('2026-12-12T08:00:00')).streak, 2)
})

test('a missed day breaks the streak', () => {
  const logs = [log('2026-12-08T12:00:00Z', '2026-12-08'), log('2026-12-11T12:00:00Z', '2026-12-11')]
  assert.equal(streakAndToday(logs, at('2026-12-12T08:00:00Z')).streak, 1)
  assert.equal(streakAndToday(logs, at('2026-12-14T08:00:00Z')).streak, 0)
})

const olog = (iso: string, d: string, o: number) => ({ t: iso, d, o })

test('flying east does not create a false gap when the offset changed', () => {
  // 23:00 local on the 10th at UTC-10, land at UTC+12, next review 01:00 local on the 12th: only 4h of real time apart.
  const logs = [olog('2026-12-11T09:00:00Z', '2026-12-10', -600), olog('2026-12-11T13:00:00Z', '2026-12-12', 720)]
  assert.equal(streakAndToday(logs, at('2026-12-11T14:00:00Z'), 720).streak, 2)
})

test('a true eastward flight under 24h of real time is a link', () => {
  // 23:00 New York (UTC-5) on Dec 10 = 04:00Z Dec 11; 12:00 Tokyo (UTC+9) on Dec 12 = 03:00Z Dec 12 (23h elapsed).
  const logs = [olog('2026-12-11T04:00:00Z', '2026-12-10', -300), olog('2026-12-12T03:00:00Z', '2026-12-12', 540)]
  assert.equal(streakAndToday(logs, at('2026-12-12T04:00:00Z'), 540).streak, 2)
})

test('a daylight-saving change does not bridge a skipped day', () => {
  // Sat 23:00 EDT (UTC-4) then Mon 00:30 EST (UTC-5): Sunday had no review.
  const logs = [olog('2026-03-01T03:00:00Z', '2026-2-28', -240), olog('2026-03-02T05:30:00Z', '2026-3-2', -300)]
  assert.equal(streakAndToday(logs, at('2026-03-02T06:00:00Z'), -300).streak, 1)
})

test('the tail-vs-now check uses the same offset rule', () => {
  const logs = [olog('2026-03-01T03:00:00Z', '2026-2-28', -240)]
  // Mon 00:30 EST, Sunday skipped: streak is gone. Sun 00:30 EST is only one day on: alive.
  assert.equal(streakAndToday(logs, at('2026-03-02T05:30:00Z'), -300).streak, 0)
  assert.equal(streakAndToday(logs, at('2026-03-01T05:30:00Z'), -300).streak, 1)
})

test('a skipped day in the same time zone never bridges', () => {
  // 23:50 on day 1, then 00:10 on day 3: 24h20m apart, but day 2 had no review and the offset is unchanged.
  const logs = [olog('2026-12-08T23:50:00Z', '2026-12-08', 0), olog('2026-12-10T00:10:00Z', '2026-12-10', 0)]
  assert.equal(streakAndToday(logs, at('2026-12-10T01:00:00Z'), 0).streak, 1)
})

test('logs without an offset never bridge a 2-day gap', () => {
  const logs = [log('2026-12-10T09:00:00Z', '2026-12-10'), log('2026-12-11T13:00:00Z', '2026-12-12')]
  assert.equal(streakAndToday(logs, at('2026-12-11T14:00:00Z'), 720).streak, 1)
  const oneSided = [olog('2026-12-11T09:00:00Z', '2026-12-10', -600), log('2026-12-11T13:00:00Z', '2026-12-12')]
  assert.equal(streakAndToday(oneSided, at('2026-12-11T14:00:00Z'), 720).streak, 1)
})

test('a real two-day gap still breaks', () => {
  const logs = [log('2026-12-08T12:00:00Z', '2026-12-08'), log('2026-12-10T12:00:00Z', '2026-12-10')]
  assert.equal(streakAndToday(logs, at('2026-12-10T13:00:00Z')).streak, 1)
})

test('today count and legacy logs without d', () => {
  const now = new Date(2026, 11, 12, 9)
  const legacy = [{ t: new Date(2026, 11, 12, 8).toISOString() }]
  assert.equal(streakAndToday(legacy, now).today, 1)
  assert.equal(dayKey(now), '2026-12-12')
})

test('recentDays marks reviewed days and today across a month boundary', () => {
  const now = new Date(2026, 11, 2, 9)
  const logs = [{ t: '2026-11-30T10:00:00', d: '2026-11-30' }, { t: '2026-12-02T08:00:00', d: '2026-12-02' }]
  const days = recentDays(logs, now, 14)
  assert.equal(days.length, 14)
  assert.equal(days[0]?.id, '2026-11-19')
  assert.equal(days[13]?.today, true)
  assert.deepEqual(days.filter((d) => d.reviewed).map((d) => d.id), ['2026-11-30', '2026-12-2'])
})
