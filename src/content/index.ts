import type { Concept, Track } from './types.ts'

const conceptModules = import.meta.glob<Concept>('../../content/concepts/*.json', { eager: true, import: 'default' })
const trackModules = import.meta.glob<Track>('../../content/tracks/*.json', { eager: true, import: 'default' })

export const concepts: Concept[] = Object.values(conceptModules)
export const tracks: Track[] = Object.values(trackModules)
export const conceptById = new Map(concepts.map((c) => [c.id, c]))
export const trackById = new Map(tracks.map((t) => [t.id, t]))

export interface QuestionRef {
  conceptId: string
  questionId: string
}
export const questionIndex = new Map(
  concepts.flatMap((c) => c.questions.map((q) => [q.id, { concept: c, question: q }] as const)),
)

/** Concept ids of a track in prerequisite order (Kahn; ties keep the track's listed order). */
export function topoOrder(track: Track): string[] {
  const inTrack = new Set(track.concepts)
  const remaining = [...track.concepts]
  const done = new Set<string>()
  const out: string[] = []
  while (remaining.length) {
    const idx = remaining.findIndex((id) =>
      (conceptById.get(id)?.prereqs ?? []).every((p) => !inTrack.has(p) || done.has(p)),
    )
    const next = remaining.splice(idx === -1 ? 0 : idx, 1)[0]
    if (next === undefined) break
    done.add(next)
    out.push(next)
  }
  return out
}
