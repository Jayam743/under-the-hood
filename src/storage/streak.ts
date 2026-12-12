// Pure day/streak logic (no browser or content imports) so it can be unit tested.

export const dayKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

/** Calendar-day number of a "Y-M-D" key. UTC arithmetic on the calendar fields, so DST never skews the gap. */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number]
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}

export interface DayLog {
  /** ISO instant of the review. */
  t: string
  /** Local calendar day ("Y-M-D") at review time; absent on logs written before this field existed. */
  d?: string
  /** Local UTC offset in minutes (east positive) at review time; absent on older logs. */
  o?: number
}

/** A time-zone jump can hide at most one calendar day, so a 2-day gap is bridged if under this many real hours. */
const BRIDGE_HOURS = 36

/** One end of an active day: the instant of a review and the UTC offset it was logged under. */
interface Edge {
  ms: number
  o: number | undefined
}

export const logDay = (l: DayLog): string => l.d ?? dayKey(new Date(l.t))

/** Local UTC offset of a date in minutes, east positive (the opposite sign of Date#getTimezoneOffset). */
export const utcOffsetMinutes = (d: Date): number => -d.getTimezoneOffset()

export function streakAndToday(logs: DayLog[], now: Date, nowOffset: number = utcOffsetMinutes(now)): { streak: number; today: number } {
  const nowKey = dayKey(now)
  // Group by the local day recorded when the review happened, not today's zone's reading of the instant.
  const days = new Map<number, { first: Edge; last: Edge }>()
  let today = 0
  for (const l of logs) {
    const key = logDay(l)
    if (key === nowKey) today++
    const n = dayNumber(key)
    const e: Edge = { ms: Date.parse(l.t), o: l.o }
    const cur = days.get(n)
    if (cur) {
      if (e.ms < cur.first.ms) cur.first = e
      if (e.ms > cur.last.ms) cur.last = e
    } else days.set(n, { first: e, last: e })
  }
  const sorted = [...days.entries()].sort((a, b) => a[0] - b[0])
  // Flying east can push the local date forward by a whole day (review at 23:00, land, next review at 01:00
  // two "days" later but hours apart). So consecutive active days are linked when the calendar gap is 1, or
  // when it is 2 and the user demonstrably changed time zone: both reviews carry a UTC offset, the offsets
  // differ, and less than BRIDGE_HOURS of real time passed. Without that evidence (same zone, or a log with
  // no offset) a 2-day gap is a genuinely skipped day and never bridges.
  const linked = (earlierN: number, earlier: Edge, laterN: number, later: Edge) => {
    const gap = laterN - earlierN
    if (gap <= 1) return true
    return (
      gap === 2 &&
      earlier.o !== undefined &&
      later.o !== undefined &&
      earlier.o !== later.o &&
      later.ms - earlier.ms < BRIDGE_HOURS * 3_600_000
    )
  }
  const tail = sorted[sorted.length - 1]
  if (!tail) return { streak: 0, today }
  const nowN = dayNumber(nowKey)
  // The streak stays alive through today until the day ends.
  if (tail[0] !== nowN && !linked(tail[0], tail[1].last, nowN, { ms: now.getTime(), o: nowOffset })) return { streak: 0, today }
  let streak = 1
  for (let i = sorted.length - 1; i > 0; i--) {
    const a = sorted[i - 1]!
    const b = sorted[i]!
    if (!linked(a[0], a[1].last, b[0], b[1].first)) break
    streak++
  }
  return { streak, today }
}

export interface RecentDay {
  /** "Y-M-D" calendar key. */
  id: string
  date: Date
  reviewed: boolean
  today: boolean
}

/** The last `count` calendar days ending today, oldest first, each marked reviewed when a log falls on it. */
export function recentDays(logs: DayLog[], now: Date, count = 14): RecentDay[] {
  const reviewed = new Set(logs.map((l) => dayNumber(logDay(l))))
  const todayN = dayNumber(dayKey(now))
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - i))
    const id = dayKey(date)
    const n = dayNumber(id)
    return { id, date, reviewed: reviewed.has(n), today: n === todayN }
  })
}
