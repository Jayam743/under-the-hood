import { useRef, useState } from 'react'
import { navigate } from '../nav.ts'
import { dueQuestions, exportProgressJson, importProgressJson, newQuestions, stats, useProgress } from '../storage/store.ts'

const MAX_IMPORT_BYTES = 20 * 1024 * 1024

export function Today() {
  const p = useProgress()
  const s = stats(p)
  const due = dueQuestions(p).length
  const fresh = newQuestions(p).length
  const [status, setStatus] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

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
    const res = importProgressJson(await file.text())
    setStatus(res.ok ? 'Progress imported.' : res.error)
  }

  return (
    <div className="flex flex-col gap-4">
      <h1>under-the-hood</h1>

      <section className="plate" aria-label="Departure board">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="fig">{s.streak}</div>
            <div className="label">Day streak</div>
          </div>
          <div>
            <div className="fig">{due}</div>
            <div className="label">Due</div>
          </div>
          <div>
            <div className="fig">{fresh}</div>
            <div className="label">New</div>
          </div>
        </div>
        <div className="label mono mt-3">
          {s.today} reviewed today, {s.total} total
        </div>
      </section>

      <button className="btn btn-primary" disabled={due + fresh === 0} onClick={() => navigate({ name: 'session' })}>
        Start session
      </button>
      {due + fresh === 0 && <p className="prose label">Nothing due. Unlock more concepts on the map.</p>}

      <section className="surface-quiet flex flex-col gap-2" aria-labelledby="settings-h">
        <h2 id="settings-h">Settings</h2>
        <p className="prose label">Progress lives on this device. Export it to back it up or move it.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={download}>Export progress</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import progress</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
        </div>
        <p role="status" className="prose label">{status}</p>
      </section>
    </div>
  )
}
