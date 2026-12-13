import { useEffect, useId, useRef, useState } from 'react'
import { Rating } from 'ts-fsrs'
import type { Concept, KeyPoint, Question } from '../content/types.ts'
import { MAX_ANSWER_LENGTH, gradeAnswer, ratioToGrade, type PointResult } from '../grading/rubric.ts'
import type { Graded } from '../srs/schedule.ts'
import { CheckIcon, CrossIcon } from './icons.tsx'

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
    <div className="flex flex-col gap-4">
      <h2>{q.prompt}</h2>
      <div className="flex flex-col gap-3" role="group" aria-label="Choices">
        {q.choices.map((c, i) => (
          <button
            key={c}
            className={`btn choice ${done ? (i === q.answerIndex ? 'is-right' : i === picked ? 'is-wrong' : '') : ''}`}
            disabled={done}
            onClick={() => setPicked(i)}
          >
            <span className="flex-1">{c}</span>
            {done && i === q.answerIndex && <><CheckIcon /><span className="sr-only">Correct answer</span></>}
            {done && i === picked && i !== q.answerIndex && <><CrossIcon /><span className="sr-only">Your answer, not correct</span></>}
          </button>
        ))}
      </div>
      {done && (
        <>
          <p role="status" className="well"><strong>{picked === q.answerIndex ? 'Correct. ' : 'Not quite. '}</strong>{q.explanation}</p>
          <button className="btn btn-primary btn-block" onClick={() => onDone({ kind: 'rating', rating: picked === q.answerIndex ? Rating.Good : Rating.Again })}>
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

/** Tap-to-order: tap steps in sequence to build the order, tap a placed step to take it back, then check. */
function Order({ q, onDone }: { q: Extract<Question, { type: 'order' }>; onDone: Props['onDone'] }) {
  const [items] = useState(() => shuffled(q.steps, q.steps))
  const [placed, setPlaced] = useState<number[]>([])
  const [checked, setChecked] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const focusNext = useRef<string | null>(null)
  const statusId = useId()
  const total = items.length

  // A tapped tile unmounts, so hand focus to the tile that takes its place (or the check button).
  useEffect(() => {
    if (!focusNext.current) return
    root.current?.querySelector<HTMLElement>(`[data-focus="${focusNext.current}"]`)?.focus()
    focusNext.current = null
  })

  const pool = items.map((_, i) => i).filter((i) => !placed.includes(i))
  const correct = placed.filter((idx, pos) => items[idx] === q.steps[pos]).length
  const allPlaced = placed.length === total
  const rating: Graded = correct === total ? Rating.Good : correct * 2 >= total ? Rating.Hard : Rating.Again

  const place = (i: number) => {
    const rest = pool.filter((x) => x !== i)
    const after = rest.find((x) => x > i) ?? rest[0]
    focusNext.current = after === undefined ? 'check' : `pool-${after}`
    setPlaced([...placed, i])
  }
  const remove = (i: number) => {
    focusNext.current = `pool-${i}`
    setPlaced(placed.filter((x) => x !== i))
  }

  return (
    <div ref={root} className="flex flex-col gap-4">
      <h2>{q.prompt}</h2>
      {!checked && <p className="muted small">Tap the steps in the order they happen. Tap a placed step to take it back.</p>}

      <ol className="slots" aria-label="Your order">
        {items.map((_, pos) => {
          const idx = placed[pos]
          if (idx === undefined)
            return (
              <li key={pos} className="slot">
                <span className="num" aria-hidden="true">{pos + 1}</span>
                <span className="sr-only">Step {pos + 1}, empty</span>
              </li>
            )
          const text = items[idx]!
          const right = items[idx] === q.steps[pos]
          if (checked)
            return (
              <li key={pos}>
                <div className="tile" data-result={right ? 'right' : 'wrong'}>
                  <span className="num" aria-hidden="true">{pos + 1}</span>
                  <span>{text}</span>
                  <span className="verdict">
                    {right ? <CheckIcon width={18} height={18} /> : <CrossIcon width={18} height={18} />}
                    {right ? 'Right' : 'Wrong'}
                  </span>
                </div>
              </li>
            )
          return (
            <li key={pos}>
              <button className="tile" data-focus={`placed-${idx}`} aria-label={`Step ${pos + 1}: ${text}. Tap to remove.`} onClick={() => remove(idx)}>
                <span className="num" aria-hidden="true">{pos + 1}</span>
                <span>{text}</span>
              </button>
            </li>
          )
        })}
      </ol>

      {!checked && pool.length > 0 && (
        <ul className="pool" aria-label="Steps left to place">
          {pool.map((i) => (
            <li key={i}>
              <button className="tile" data-focus={`pool-${i}`} aria-label={`Add to order: ${items[i]}`} onClick={() => place(i)}>
                {items[i]}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p id={statusId} role="status" aria-live="polite" className={checked ? 'well' : 'muted small'}>
        {checked
          ? `${correct} of ${total} in the right place.`
          : allPlaced
            ? 'All steps placed. Check your order.'
            : `${placed.length} of ${total} placed.`}
      </p>

      {!checked ? (
        <button className="btn btn-primary btn-block" data-focus="check" disabled={!allPlaced} aria-describedby={statusId} onClick={() => setChecked(true)}>
          Check order
        </button>
      ) : (
        <>
          {correct < total && (
            <div className="well">
              <h3 className="mb-2">Correct order</h3>
              <ol className="m-0 pl-6 flex flex-col gap-1 list-decimal">{q.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
          )}
          <button className="btn btn-primary btn-block" onClick={() => onDone({ kind: 'rating', rating })}>Continue</button>
        </>
      )}
    </div>
  )
}

function Code({ q, onDone }: { q: Extract<Question, { type: 'code' }>; onDone: Props['onDone'] }) {
  const [answer, setAnswer] = useState('')
  const [shown, setShown] = useState(false)
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <h2>{q.prompt}</h2>
      <pre className="code" aria-label={`${q.language} code`}><code>{q.code}</code></pre>
      <label className="field-label" htmlFor={id}>Your answer</label>
      <textarea id={id} className="field" rows={3} maxLength={MAX_ANSWER_LENGTH} value={answer} disabled={shown} onChange={(e) => setAnswer(e.target.value)} />
      {!shown ? (
        <button className="btn btn-primary btn-block" onClick={() => setShown(true)}>Reveal answer</button>
      ) : (
        <>
          <div className="well flex flex-col gap-2">
            <p><strong>{q.answer}</strong></p>
            <p>{q.explanation}</p>
          </div>
          <div className="flex gap-3">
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
    <div className="flex flex-col gap-4">
      {lead && step === 0 && prompts.length > 1 && <p className="muted">{lead}</p>}
      {prompts.length > 1 && <p className="muted small">Question {step + 1} of {prompts.length}</p>}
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
  const id = useId()

  const submit = () => {
    const r = gradeAnswer(answer, keyPoints)
    setResults(r)
    setTicked(Object.fromEntries(r.map((x) => [x.id, x.hit])))
  }

  if (!results)
    return (
      <>
        <h2>{prompt}</h2>
        <label className="field-label" htmlFor={id}>Your explanation, in your own words</label>
        <textarea id={id} className="field" rows={6} maxLength={MAX_ANSWER_LENGTH} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        <button className="btn btn-primary btn-block" onClick={submit}>Check my answer</button>
      </>
    )

  const confirmed = keyPoints.filter((k) => ticked[k.id]).length
  const grade = ratioToGrade(keyPoints.length ? confirmed / keyPoints.length : 0)

  return (
    <>
      <h2>{prompt}</h2>
      <section className="well" aria-labelledby={`${id}-mine`}>
        <h3 id={`${id}-mine`} className="mb-1">Your answer</h3>
        <p className="whitespace-pre-wrap">{answer.trim() ? highlight(answer, results) : 'No answer written.'}</p>
      </section>
      <section aria-labelledby={`${id}-model`}>
        <h3 id={`${id}-model`}>Key points</h3>
        <p className="muted small mb-2">Ticked where your answer matched. You decide: tick or untick each point.</p>
        <ul className="m-0 p-0 list-none">
          {keyPoints.map((k) => {
            const r = results.find((x) => x.id === k.id)
            return (
              <li key={k.id}>
                <label className="kp">
                  <input type="checkbox" className="sr-only" checked={!!ticked[k.id]} onChange={() => setTicked((t) => ({ ...t, [k.id]: !t[k.id] }))} />
                  <span className="box" aria-hidden="true"><CheckIcon strokeWidth={4} /></span>
                  <span className="flex-1">
                    {k.text}
                    {r?.span && <span className="block muted small">Matched: {r.span.text}</span>}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      </section>
      <p role="status" className="muted">{confirmed} of {keyPoints.length} confirmed{last ? `. Rating: ${grade}.` : '.'}</p>
      <button className="btn btn-primary btn-block" onClick={() => onDone(answer, confirmed)}>{last ? 'Save and continue' : 'Next question'}</button>
    </>
  )
}
