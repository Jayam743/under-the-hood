import { useCallback, useEffect, useRef, useState } from 'react'
import { Rating } from 'ts-fsrs'
import { questionIndex } from '../content/index.ts'
import { back, navigate } from '../nav.ts'
import { buildSession, recordReview, useProgress } from '../storage/store.ts'
import { gradeToRating, type Graded } from '../srs/schedule.ts'
import { ratioToGrade } from '../grading/rubric.ts'
import { QuestionView, type Outcome } from '../components/QuestionView.tsx'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from '../components/icons.tsx'

const ratingName: Record<number, string> = { [Rating.Again]: 'Again', [Rating.Hard]: 'Hard', [Rating.Good]: 'Good', [Rating.Easy]: 'Easy' }
const SCROLL_FALLBACK_MS = 500
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function Session() {
  const progress = useProgress()
  const [queue] = useState(() => buildSession(progress))
  const [results, setResults] = useState<Record<string, Graded>>({})
  const [cur, setCur] = useState(0)
  const [height, setHeight] = useState<number>()
  const deck = useRef<HTMLDivElement>(null)
  const slides = useRef<(HTMLElement | null)[]>([])
  const curRef = useRef(0)
  const focusSlide = useRef(false)
  // True while a goTo scroll is animating: scroll events then say nothing about which card the user wants.
  const programmatic = useRef(false)
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  const total = queue.length
  const answered = Object.keys(results).length
  const finished = total > 0 && answered === total

  curRef.current = cur

  const armSettle = useCallback(() => {
    clearTimeout(settle.current)
    settle.current = setTimeout(() => {
      programmatic.current = false
    }, SCROLL_FALLBACK_MS)
  }, [])
  useEffect(() => () => clearTimeout(settle.current), [])

  const goTo = useCallback(
    (i: number) => {
      const el = deck.current
      if (!el) return
      const n = Math.max(0, Math.min(total - 1, i))
      // Ignore onScroll until scrollend (or, where it is unsupported, until scrolling has been quiet for SCROLL_FALLBACK_MS).
      programmatic.current = true
      armSettle()
      el.scrollTo({ left: n * el.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      setCur(n)
    },
    [total, armSettle],
  )

  // Swiping scrolls the deck; the slide nearest the left edge is the current one.
  const onScroll = () => {
    const el = deck.current
    if (!el || !el.clientWidth) return
    if (programmatic.current) {
      armSettle()
      return
    }
    const n = Math.round(el.scrollLeft / el.clientWidth)
    if (n !== curRef.current) setCur(Math.max(0, Math.min(total - 1, n)))
  }

  const onScrollEnd = () => {
    clearTimeout(settle.current)
    programmatic.current = false
  }

  // Left/right arrows move between cards, except where they belong to a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const t = e.target
      if (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== 'checkbox') || (t instanceof HTMLElement && t.isContentEditable)) return
      e.preventDefault()
      goTo(curRef.current + (e.key === 'ArrowRight' ? 1 : -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo])

  // The deck is only as tall as the card in view, so a short card is not followed by a tall card's empty space.
  useEffect(() => {
    const el = slides.current[cur]
    if (!el) return
    const measure = () => setHeight(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [cur, finished])

  // After an answer the tapped control is gone; land focus on the next card.
  useEffect(() => {
    if (!focusSlide.current) return
    focusSlide.current = false
    slides.current[cur]?.focus({ preventScroll: true })
  }, [cur])

  if (total === 0 || finished) {
    const good = Object.values(results).filter((r) => r >= Rating.Good).length
    return (
      <div className="stack">
        <h1>{total ? 'Session done' : 'Nothing to review'}</h1>
        {total > 0 && <p>{good} of {total} rated Good or better.</p>}
        <button className="btn btn-primary btn-block" onClick={() => navigate({ name: 'today' })}>Back to today</button>
      </div>
    )
  }

  const onDone = (index: number, o: Outcome) => {
    const entry = questionIndex.get(queue[index]!)
    if (!entry) return
    const rating: Graded = o.kind === 'rating' ? o.rating : gradeToRating(ratioToGrade(o.ratio))
    recordReview(entry.question.id, rating, o.kind === 'rubric' ? { ratio: o.ratio, answer: o.answer } : o.answer ? { answer: o.answer } : {})
    const next = { ...results, [entry.question.id]: rating }
    setResults(next)
    const open = queue.map((id, i) => ({ id, i })).filter(({ id }) => next[id] === undefined)
    const target = open.find(({ i }) => i > index) ?? open[0]
    if (target) {
      focusSlide.current = true
      goTo(target.i)
    }
  }

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="flex items-center gap-3">
        <button className="btn" onClick={back}>Exit</button>
        <div className="progress flex-1" role="progressbar" aria-label="Cards answered" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered}>
          <div style={{ transform: `scaleX(${answered / total})` }} />
        </div>
      </div>

      <div className="deck-nav">
        <button className="btn btn-round" aria-label="Previous card" disabled={cur === 0} onClick={() => goTo(cur - 1)}>
          <ChevronLeftIcon />
        </button>
        <p role="status" aria-live="polite" className="font-semibold">Card {cur + 1} of {total}</p>
        <button className="btn btn-round" aria-label="Next card" disabled={cur === total - 1} onClick={() => goTo(cur + 1)}>
          <ChevronRightIcon />
        </button>
      </div>

      <div
        ref={deck}
        className="deck"
        role="group"
        aria-roledescription="carousel"
        aria-label="Question cards. Swipe or use the arrow keys to move between them."
        style={height ? { height } : undefined}
        onScroll={onScroll}
        onScrollEnd={onScrollEnd}
      >
        {queue.map((id, i) => {
          const entry = questionIndex.get(id)
          if (!entry) return null
          const done = results[id]
          return (
            <section
              key={id}
              ref={(el) => {
                slides.current[i] = el
              }}
              role="group"
              aria-roledescription="slide"
              aria-label={`Card ${i + 1} of ${total}`}
              tabIndex={-1}
              inert={i !== cur}
            >
              <div className="card flex flex-col gap-4">
                <p className="muted small">{entry.concept.title}</p>
                {done !== undefined ? (
                  <div className="flex flex-col gap-3">
                    <span className="tag tag-done self-start"><CheckIcon width={14} height={14} />Saved</span>
                    <h2>{entry.question.prompt}</h2>
                    <p className="muted">Rated {ratingName[done]}.</p>
                  </div>
                ) : (
                  <QuestionView concept={entry.concept} question={entry.question} onDone={(o) => onDone(i, o)} />
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
