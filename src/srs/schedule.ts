import { Rating, createEmptyCard, fsrs, type Card, type Grade } from 'ts-fsrs'
import type { Grade as RubricGrade } from '../grading/rubric.ts'

const scheduler = fsrs()

export const gradeToRating = (g: RubricGrade): Graded =>
  ({ again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy })[g]

export type Graded = Grade

/** JSON-safe card (dates as ISO strings). */
export interface StoredCard extends Omit<Card, 'due' | 'last_review'> {
  due: string
  last_review?: string
}

export const newStoredCard = (now: Date): StoredCard => toStored(createEmptyCard(now))

export function toStored(c: Card): StoredCard {
  const { due, last_review, ...rest } = c
  return { ...rest, due: due.toISOString(), ...(last_review ? { last_review: last_review.toISOString() } : {}) }
}

export function fromStored(c: StoredCard): Card {
  const { due, last_review, ...rest } = c
  return { ...rest, due: new Date(due), ...(last_review ? { last_review: new Date(last_review) } : {}) }
}

export function review(card: StoredCard, rating: Graded, now: Date): StoredCard {
  return toStored(scheduler.next(fromStored(card), now, rating).card)
}
