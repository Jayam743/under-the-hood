import { conceptById, topoOrder, trackById, tracks } from '../content/index.ts'
import { navigate } from '../nav.ts'
import { useNow } from '../useNow.ts'
import { CheckIcon, LockIcon } from '../components/icons.tsx'
import { stationState, useProgress, type StationState } from '../storage/store.ts'

/** A link from a station to a concept on another track. */
export interface Interchange {
  trackId: string
  conceptId: string
}

const stateLabel: Record<StationState, string> = { locked: 'Locked', unlocked: 'Open', due: 'Due', done: 'Done' }
const stateTag: Record<StationState, string> = { locked: 'tag', unlocked: 'tag', due: 'tag tag-due', done: 'tag tag-done' }

/** Horizontal position of station i along the winding path, as a fraction of the free width (0 left, 0.35 right). */
const bend = (i: number): number => Math.round((0.18 + 0.17 * Math.sin(i * 1.15)) * 1000) / 1000

export function MapScreen() {
  const p = useProgress()
  const now = useNow()
  return (
    <div className="stack" style={{ gap: '1.75rem' }}>
      <h1>Map</h1>
      {tracks.map((t) => {
        const ids = topoOrder(t).filter((id) => conceptById.has(id))
        const states = ids.map((id) => stationState(p, id, now))
        const done = states.filter((s) => s === 'done').length
        return (
          <section key={t.id} aria-labelledby={`track-${t.id}`}>
            <h2 id={`track-${t.id}`}>{t.title}</h2>
            <p className="muted small path-cap mb-4">{done} of {ids.length} done</p>
            <ol className="path">
              {ids.map((id, i) => {
                const c = conceptById.get(id)!
                const state = states[i]!
                const interchanges: Interchange[] = c.prereqs.flatMap((pre) => {
                  const other = conceptById.get(pre)
                  return other && other.track !== c.track ? [{ trackId: other.track, conceptId: pre }] : []
                })
                const p0 = bend(i)
                const p1 = bend(i + 1)
                return (
                  <li key={id}>
                    {i < ids.length - 1 && (
                      <svg className="link" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                        <path d={`M ${p0} 0 C ${p0} 0.5, ${p1} 0.5, ${p1} 1`} />
                      </svg>
                    )}
                    <button className="station" data-state={state} style={{ '--p': p0 } as React.CSSProperties} onClick={() => navigate({ name: 'concept', id })}>
                      <span className="node" aria-hidden="true">
                        {state === 'done' ? <CheckIcon width={30} height={30} /> : state === 'locked' ? <LockIcon width={26} height={26} /> : i + 1}
                      </span>
                      <span className="flex flex-col py-1 min-w-0">
                        <span className="name">{c.title}</span>
                        <span className="meta">
                          <span className={stateTag[state]}>{stateLabel[state]}</span>
                          {c.placeholder && <span className="tag">Placeholder</span>}
                          {interchanges.map((x) => (
                            <span key={x.conceptId} className="tag">
                              From {trackById.get(x.trackId)?.title ?? x.trackId}
                            </span>
                          ))}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </div>
  )
}
