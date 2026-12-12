import { useState } from 'react'
import { Rating } from 'ts-fsrs'
import { questionIndex } from '../content/index.ts'
import { back, navigate } from '../nav.ts'
import { dueQuestions, newQuestions, recordReview, useProgress } from '../storage/store.ts'
import { gradeToRating, type Graded } from '../srs/schedule.ts'
import { ratioToGrade } from '../grading/rubric.ts'
import { QuestionView, type Outcome } from '../components/QuestionView.tsx'

const SESSION_SIZE = 10
const MAX_NEW = 5

export function Session() {
  const progress = useProgress()
  const [queue] = useState(() => [...dueQuestions(progress), ...newQuestions(progress).slice(0, MAX_NEW)].slice(0, SESSION_SIZE))
  const [i, setI] = useState(0)
  const [good, setGood] = useState(0)

  const entry = queue[i] === undefined ? undefined : questionIndex.get(queue[i])

  if (!entry)
    return (
      <div className="flex flex-col gap-4">
        <h1>{queue.length ? 'Session done' : 'Nothing to review'}</h1>
        {queue.length > 0 && <p className="prose">{good} of {queue.length} rated Good or better.</p>}
        <button className="btn btn-primary" onClick={() => navigate({ name: 'today' })}>Back to today</button>
      </div>
    )

  const onDone = (o: Outcome) => {
    const rating: Graded = o.kind === 'rating' ? o.rating : gradeToRating(ratioToGrade(o.ratio))
    recordReview(entry.question.id, rating, o.kind === 'rubric' ? { ratio: o.ratio, answer: o.answer } : o.answer ? { answer: o.answer } : {})
    if (rating >= Rating.Good) setGood((g) => g + 1)
    setI((n) => n + 1)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <button className="btn" onClick={back}>Exit</button>
        <div className="progress flex-1" role="progressbar" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={i}>
          <div style={{ width: `${(i / queue.length) * 100}%` }} />
        </div>
        <span className="label mono">{i + 1}/{queue.length}</span>
      </div>
      <p className="label">{entry.concept.title}</p>
      <QuestionView key={entry.question.id} concept={entry.concept} question={entry.question} onDone={onDone} />
    </div>
  )
}
