import { conceptById } from '../content/index.ts'
import { navigate } from '../nav.ts'

export function ConceptDetail({ id }: { id: string }) {
  const c = conceptById.get(id)
  if (!c)
    return (
      <div className="flex flex-col gap-3">
        <h1>Unknown concept</h1>
        <button className="btn" onClick={() => navigate({ name: 'map' })}>Back to map</button>
      </div>
    )
  return (
    <div className="flex flex-col gap-4">
      <button className="btn self-start" onClick={() => navigate({ name: 'map' })}>Map</button>
      <h1>{c.title}</h1>
      {c.placeholder && <p className="label">Placeholder content.</p>}
      <p className="prose">{c.summary}</p>

      <section className="surface" aria-labelledby="kp-h">
        <h2 id="kp-h" className="mb-2">Key points</h2>
        <ul className="prose m-0 pl-5 flex flex-col gap-1">
          {c.keyPoints.map((k) => <li key={k.id}>{k.text}</li>)}
        </ul>
      </section>

      {c.prereqs.length > 0 && (
        <section aria-labelledby="pre-h">
          <h2 id="pre-h" className="mb-2">Needs first</h2>
          <div className="flex flex-wrap gap-2">
            {c.prereqs.map((pre) => (
              <button key={pre} className="btn" onClick={() => navigate({ name: 'concept', id: pre })}>
                {conceptById.get(pre)?.title ?? pre}
              </button>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="src-h">
        <h2 id="src-h" className="mb-2">Sources</h2>
        <ul className="prose m-0 pl-5 flex flex-col gap-1">
          {c.sources.map((s) => (
            <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a></li>
          ))}
        </ul>
      </section>

      {c.uncertain && c.uncertain.length > 0 && (
        <section className="surface-quiet" aria-labelledby="unc-h">
          <h2 id="unc-h" className="amber-text mb-1">Flagged for review</h2>
          <ul className="prose m-0 pl-5">{c.uncertain.map((u) => <li key={u}>{u}</li>)}</ul>
        </section>
      )}
    </div>
  )
}
