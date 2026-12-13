import { useEffect, useRef, useState } from 'react'
import { conceptById, trackById } from '../content/index.ts'
import { navigate } from '../nav.ts'
import { useNow } from '../useNow.ts'
import { CheckIcon, LockIcon } from '../components/icons.tsx'
import { recentDays } from '../storage/streak.ts'
import {
  applyImport,
  buildSession,
  currentCounts,
  dueCounts,
  exportProgressJson,
  parseProgressJson,
  stats,
  upNext,
  useProgress,
  type Progress,
  type StationState,
} from '../storage/store.ts'

const MAX_IMPORT_BYTES = 20 * 1024 * 1024

const stateTag: Record<StationState, { label: string; cls: string }> = {
  due: { label: 'Due', cls: 'tag tag-due' },
  unlocked: { label: 'Open', cls: 'tag' },
  locked: { label: 'Locked', cls: 'tag' },
  done: { label: 'Done', cls: 'tag tag-done' },
}

const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

export function Today() {
  const p = useProgress()
  const now = useNow()
  const s = stats(p, now)
  const counts = dueCounts(p, now)
  const sessionSize = buildSession(p, now).length
  const days = recentDays(p.logs, now, 14)
  const reviewedDays = days.filter((d) => d.reviewed).length
  const next = upNext(p, now)
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState<Progress | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const importBtn = useRef<HTMLButtonElement>(null)
  const importHeading = useRef<HTMLHeadingElement>(null)
  const dialogWasOpen = useRef(false)

  // Move focus into the import confirm when it opens, and back to the Import button when it closes.
  useEffect(() => {
    if (pending) importHeading.current?.focus()
    else if (dialogWasOpen.current) importBtn.current?.focus()
    dialogWasOpen.current = pending !== null
  }, [pending])

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportProgressJson()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `under-the-hood-progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    // Revoking synchronously can cancel the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setStatus('Progress exported.')
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (fileRef.current) fileRef.current.value = ''
    if (file.size > MAX_IMPORT_BYTES) return setStatus('That file is too large to be progress.')
    const res = parseProgressJson(await file.text())
    if (!res.ok) return setStatus(res.error)
    setStatus('')
    setPending(res.progress)
  }

  const confirmImport = (mode: 'merge' | 'replace') => {
    if (!pending) return
    applyImport(pending, mode)
    setPending(null)
    setStatus(mode === 'merge' ? 'Progress merged.' : 'Progress replaced.')
  }

  return (
    <div className="stack">
      <header className="bar">
        <h1>under-the-hood</h1>
        <span className="pill">{s.today} reviewed today</span>
      </header>

      <section className="card flex flex-col gap-4" aria-labelledby="streak-h">
        <div className="streak">
          <span className="streak-num" aria-hidden="true">{s.streak}</span>
          <div>
            <h2 id="streak-h"><span className="sr-only">{s.streak} </span>day streak</h2>
            <p className="muted small">{s.total} {s.total === 1 ? 'review' : 'reviews'} so far</p>
          </div>
        </div>
        <div>
          <ol className="strip" aria-label="Last 14 days">
            {days.map((d) => (
              <li key={d.id} data-reviewed={d.reviewed} data-today={d.today}>
                {d.reviewed && <CheckIcon strokeWidth={4} />}
                <span className="sr-only">
                  {dayLabel.format(d.date)}{d.today ? ', today' : ''}: {d.reviewed ? 'reviewed' : 'no review'}
                </span>
              </li>
            ))}
          </ol>
          <p className="muted small mt-2">Reviewed {reviewedDays} of the last 14 days</p>
        </div>
      </section>

      <section className="card" aria-labelledby="due-h">
        <h2 id="due-h" className="mb-1">Due now</h2>
        <ul className="rows">
          <li><span>Due today</span><span className="tag tag-due tag-big">{counts.due}</span></li>
          <li><span>Late</span><span className="tag tag-late tag-big">{counts.late}</span></li>
          <li><span>New cards</span><span className="tag tag-new tag-big">{counts.fresh}</span></li>
        </ul>
      </section>

      <div className="flex flex-col gap-2">
        <button className="btn btn-primary btn-block" disabled={sessionSize === 0} onClick={() => navigate({ name: 'session' })}>
          {sessionSize === 0 ? 'No cards to review' : `Start ${sessionSize} ${sessionSize === 1 ? 'card' : 'cards'}`}
        </button>
        {sessionSize === 0 && <p className="muted small text-center">Nothing due. Open a concept on the map to unlock more.</p>}
      </div>

      {next.length > 0 && (
        <section aria-labelledby="next-h" className="flex flex-col gap-2">
          <h2 id="next-h">Up next</h2>
          <ul className="snap-row" aria-label="Up next concepts, swipe sideways">
            {next.map(({ conceptId, state }) => {
              const c = conceptById.get(conceptId)
              if (!c) return null
              const tag = stateTag[state]
              return (
                <li key={conceptId}>
                  <button className="snap-card" data-state={state} onClick={() => navigate({ name: 'concept', id: conceptId })}>
                    <span className={tag.cls}>
                      {state === 'locked' && <LockIcon width={14} height={14} />}
                      {tag.label}
                    </span>
                    <h3 className="grow">{c.title}</h3>
                    <span className="muted small">
                      {trackById.get(c.track)?.title ?? c.track}, {c.questions.length} cards
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="well flex flex-col gap-3" aria-labelledby="settings-h">
        <h2 id="settings-h">Settings</h2>
        <p className="muted small">Progress lives on this device. Export it to back it up or move it.</p>
        <div className="flex flex-wrap gap-3">
          <button className="btn" onClick={download}>Export progress</button>
          <button ref={importBtn} className="btn" onClick={() => fileRef.current?.click()}>Import progress</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
        </div>
        {pending && (
          <div role="alertdialog" aria-labelledby="import-h" className="card flex flex-col gap-3">
            <h3 id="import-h" ref={importHeading} tabIndex={-1}>Import this progress?</h3>
            <p>
              File: {Object.keys(pending.cards).length} cards, {pending.logs.length} reviews. On this device: {currentCounts().cards} cards,{' '}
              {currentCounts().logs} reviews.
            </p>
            <p className="muted small">Merge keeps the newer review state for each card. Replace discards what is on this device.</p>
            <div className="flex flex-wrap gap-3">
              <button className="btn btn-primary" onClick={() => confirmImport('merge')}>Merge</button>
              <button className="btn" onClick={() => confirmImport('replace')}>Replace</button>
              <button className="btn" onClick={() => setPending(null)}>Cancel</button>
            </div>
          </div>
        )}
        <p role="status" className="muted small">{status}</p>
      </section>
    </div>
  )
}
