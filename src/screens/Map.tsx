import { conceptById, topoOrder, trackById, tracks } from '../content/index.ts'
import { navigate } from '../nav.ts'
import { stationState, useProgress, type StationState } from '../storage/store.ts'

/** A link from a station to a concept on another track. */
export interface Interchange {
  trackId: string
  conceptId: string
}

const stateLabel: Record<StationState, string> = { locked: 'Locked', unlocked: 'Open', due: 'Due' }

export function MapScreen() {
  const p = useProgress()
  return (
    <div className="flex flex-col gap-6">
      <h1>Map</h1>
      {tracks.map((t) => (
        <section key={t.id} aria-labelledby={`track-${t.id}`}>
          <h2 id={`track-${t.id}`} className="mb-2">{t.title}</h2>
          <ol className="line">
            {topoOrder(t).map((id) => {
              const c = conceptById.get(id)
              if (!c) return null
              const state = stationState(p, id)
              const interchanges: Interchange[] = c.prereqs.flatMap((pre) => {
                const other = conceptById.get(pre)
                return other && other.track !== c.track ? [{ trackId: other.track, conceptId: pre }] : []
              })
              return (
                <li key={id}>
                  <button className="station" data-state={state} onClick={() => navigate({ name: 'concept', id })}>
                    <span className="dot" aria-hidden="true" />
                    <span className="flex flex-col py-1">
                      <span className="font-bold">{c.title}</span>
                      <span className="flex flex-wrap gap-1 items-center">
                        <span className={state === 'due' ? 'badge badge-live' : 'badge'}>{stateLabel[state]}</span>
                        {c.placeholder && <span className="badge">Placeholder</span>}
                        {interchanges.map((x) => (
                          <span key={x.conceptId} className="badge">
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
      ))}
    </div>
  )
}
