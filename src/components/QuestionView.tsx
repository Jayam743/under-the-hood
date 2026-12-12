import { useState } from 'react'
import { Rating } from 'ts-fsrs'
import type { Concept, KeyPoint, Question } from '../content/types.ts'
import { gradeAnswer, ratioToGrade, type PointResult } from '../grading/rubric.ts'
import type { Graded } from '../srs/schedule.ts'

export type Outcome =
  | { kind: 'rating'; rating: Graded; answer?: string }
  | { kind: 'rubric'; ratio: number; answer: string }

interface Props {
  concept: Concept
  question: Question
  onDone: (o: Outcome) => void
}

export function QuestionView({ concept, question, onDone }: Props) {
  switch (question.type) {
    case 'mcq':
      return <Mcq q={question} onDone={onDone} />
    case 'order':
      return <Order q={question} onDone={onDone} />
    case 'code':
      return <Code q={question} onDone={onDone} />
    case 'teachback':
      return <Chain prompts={[{ prompt: question.prompt, keyPointIds: question.keyPointIds }]} concept={concept} onDone={onDone} />
    case 'followup':
      return <Chain lead={question.prompt} prompts={question.chain} concept={concept} onDone={onDone} />
  }
}

function Mcq({ q, onDone }: { q: Extract<Question, { type: 'mcq' }>; onDone: Props['onDone'] }) {
  const [picked, setPicked] = useState<number | null>(null)
  const done = picked !== null
  return (
    <div className="flex flex-col gap-3">
      <h2>{q.prompt}</h2>
      <div className="flex flex-col gap-2" role="group" aria-label="Choices">
        {q.choices.map((c, i) => (
          <button
            key={c}
            className={`btn ${done ? (i === q.answerIndex ? 'is-right' : i === picked ? 'is-wrong' : '') : ''}`}
            disabled={done}
            onClick={() => setPicked(i)}
          >
            {c}
          </button>
        ))}
      </div>
      {done && (
        <>
          <p role="status" className="prose">{picked === q.answerIndex ? 'Correct. ' : 'Not quite. '}{q.explanation}</p>
          <button className="btn btn-primary" onClick={() => onDone({ kind: 'rating', rating: picked === q.answerIndex ? Rating.Good : Rating.Again })}>
            Continue
          </button>
        </>
      )}
    </div>
  )
}

function shuffled<T>(a: readonly T[], avoid: readonly T[]): T[] {
  for (let tries = 0; tries < 10; tries++) {
    const out = [...a]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[out[i], out[j]] = [out[j] as T, out[i] as T]
    }
    if (out.some((x, i) => x !== avoid[i])) return out
  }
  return [...a].reverse()
}

function Order({ q, onDone }: { q: Extract<Question, { type: 'order' }>; onDone: Props['onDone'] }) {
  const [items, setItems] = useState(() => shuffled(q.steps, q.steps))
  const [checked, setChecked] = useState(false)
  const correct = items.filter((s, i) => s === q.steps[i]).length
  const move = (i: number, d: -1 | 1) =>
    setItems((cur) => {
      const j = i + d
      if (j < 0 || j >= cur.length) return cur
      const n = [...cur]
      ;[n[i], n[j]] = [n[j] as string, n[i] as string]
      return n
    })
  const rating: Graded = correct === items.length ? Rating.Good : correct * 2 >= items.length ? Rating.Hard : Rating.Again

  return (
    <div className="flex flex-col gap-3">
      <h2>{q.prompt}</h2>
      <ol className="m-0 p-0 list-none flex flex-col gap-2">
        {items.map((s, i) => (
          <li key={s} className="flex items-stretch gap-2">
            <span className="surface-quiet flex-1 prose flex items-center">
              <span className="mono mr-2">{i + 1}.</span>
              {s}
              {checked && <span className="mono ml-auto pl-2">{s === q.steps[i] ? 'Right' : 'Wrong'}</span>}
            </span>
            {!checked && (
              <span className="flex flex-col gap-1">
                <button className="btn" aria-label={`Move up: ${s}`} disabled={i === 0} onClick={() => move(i, -1)}>Up</button>
                <button className="btn" aria-label={`Move down: ${s}`} disabled={i === items.length - 1} onClick={() => move(i, 1)}>Down</button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {!checked ? (
        <button className="btn btn-primary" onClick={() => setChecked(true)}>Check order</button>
      ) : (
        <>
          <p role="status" className="prose">{correct} of {items.length} in the right place.</p>
          {correct < items.length && (
            <div className="surface-quiet">
              <h3 className="mb-1">Correct order</h3>
              <ol className="prose m-0 pl-5">{q.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
          )}
          <button className="btn btn-primary" onClick={() => onDone({ kind: 'rating', rating })}>Continue</button>
        </>
      )}
    </div>
  )
}

function Code({ q, onDone }: { q: Extract<Question, { type: 'code' }>; onDone: Props['onDone'] }) {
  const [answer, setAnswer] = useState('')
  const [shown, setShown] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      <h2>{q.prompt}</h2>
      <pre className="code" aria-label={`${q.language} code`}><code>{q.code}</code></pre>
      <label className="label" htmlFor="code-answer">Your answer</label>
      <textarea id="code-answer" rows={3} value={answer} disabled={shown} onChange={(e) => setAnswer(e.target.value)} />
      {!shown ? (
        <button className="btn btn-primary" onClick={() => setShown(true)}>Reveal answer</button>
      ) : (
        <>
          <div className="surface-quiet prose">
            <p><strong>{q.answer}</strong></p>
            <p>{q.explanation}</p>
          </div>
          <div className="flex gap-2">
            <button className="btn flex-1" onClick={() => onDone({ kind: 'rating', rating: Rating.Again, answer })}>I missed it</button>
            <button className="btn btn-primary flex-1" onClick={() => onDone({ kind: 'rating', rating: Rating.Good, answer })}>I got it</button>
          </div>
        </>
      )}
    </div>
  )
}

interface Step {
  prompt: string
  keyPointIds: string[]
}

/** Teach-back and followup share this: write, see the model answer, confirm each point, next. */
function Chain({ concept, prompts, lead, onDone }: { concept: Concept; prompts: Step[]; lead?: string; onDone: Props['onDone'] }) {
  const [step, setStep] = useState(0)
  const [acc, setAcc] = useState<{ confirmed: number; total: number; answers: string[] }>({ confirmed: 0, total: 0, answers: [] })
  const cur = prompts[step]
  if (!cur) return null
  const kps = cur.keyPointIds.flatMap((id) => concept.keyPoints.find((k) => k.id === id) ?? [])

  const finishStep = (answer: string, confirmed: number) => {
    const next = { confirmed: acc.confirmed + confirmed, total: acc.total + kps.length, answers: [...acc.answers, answer] }
    if (step + 1 < prompts.length) {
      setAcc(next)
      setStep(step + 1)
    } else {
      onDone({ kind: 'rubric', ratio: next.total ? next.confirmed / next.total : 0, answer: next.answers.join('\n---\n') })
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {lead && step === 0 && prompts.length > 1 && <p className="label">{lead}</p>}
      {prompts.length > 1 && <p className="label mono">Question {step + 1} of {prompts.length}</p>}
      <RubricStep key={step} prompt={cur.prompt} keyPoints={kps} last={step + 1 === prompts.length} onDone={finishStep} />
    </div>
  )
}

function highlight(text: string, results: PointResult[]) {
  const ranges = results
    .flatMap((r) => (r.span ? [[r.span.start, r.span.end] as const] : []))
    .sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const [s, e] of ranges) {
    const last = merged[merged.length - 1]
    if (last && s <= last[1]) last[1] = Math.max(last[1], e)
    else merged.push([s, e])
  }
  const out: React.ReactNode[] = []
  let pos = 0
  merged.forEach(([s, e], i) => {
    if (s > pos) out.push(text.slice(pos, s))
    out.push(<mark key={i}>{text.slice(s, e)}</mark>)
    pos = e
  })
  out.push(text.slice(pos))
  return out
}

function RubricStep({ prompt, keyPoints, last, onDone }: { prompt: string; keyPoints: KeyPoint[]; last: boolean; onDone: (answer: string, confirmed: number) => void }) {
  const [answer, setAnswer] = useState('')
  const [results, setResults] = useState<PointResult[] | null>(null)
  const [ticked, setTicked] = useState<Record<string, boolean>>({})

  const submit = () => {
    const r = gradeAnswer(answer, keyPoints)
    setResults(r)
    setTicked(Object.fromEntries(r.map((x) => [x.id, x.hit])))
  }

  if (!results)
    return (
      <>
        <h2>{prompt}</h2>
        <label className="label" htmlFor="tb-answer">Your explanation</label>
        <textarea id="tb-answer" rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        <button className="btn btn-primary" onClick={submit}>Check my answer</button>
      </>
    )

  const confirmed = keyPoints.filter((k) => ticked[k.id]).length
  const grade = ratioToGrade(keyPoints.length ? confirmed / keyPoints.length : 0)

  return (
    <>
      <h2>{prompt}</h2>
      <div className="grid gap-3">
        <section className="surface-quiet" aria-labelledby="mine-h">
          <h3 id="mine-h" className="mb-1">Your answer</h3>
          <p className="prose whitespace-pre-wrap">{answer.trim() ? highlight(answer, results) : 'No answer written.'}</p>
        </section>
        <section className="surface" aria-labelledby="model-h">
          <h3 id="model-h" className="mb-1">Model answer</h3>
          <p className="label mb-2">The matcher ticked what it found. You decide: tap a point to toggle it.</p>
          <ul className="m-0 p-0 list-none flex flex-col gap-2">
            {keyPoints.map((k) => {
              const r = results.find((x) => x.id === k.id)
              return (
                <li key={k.id}>
                  <button className="btn w-full" aria-pressed={!!ticked[k.id]} onClick={() => setTicked((t) => ({ ...t, [k.id]: !t[k.id] }))}>
                    <span className="mono mr-2">{ticked[k.id] ? '[x]' : '[ ]'}</span>
                    <span className="prose">{k.text}</span>
                    {r?.span && <span className="block label">Matched: {r.span.text}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
      <p role="status" className="label">{confirmed} of {keyPoints.length} confirmed{last ? `. Rating: ${grade}.` : '.'}</p>
      <button className="btn btn-primary" onClick={() => onDone(answer, confirmed)}>{last ? 'Save and continue' : 'Next question'}</button>
    </>
  )
}
