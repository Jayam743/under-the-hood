export interface KeyPoint {
  id: string
  text: string
  /** Phrases the rubric matcher also accepts for this point. */
  synonyms: string[]
}

export interface Source {
  title: string
  url: string
}

interface QuestionBase {
  id: string
  prompt: string
}

export interface McqQuestion extends QuestionBase {
  type: 'mcq'
  choices: string[]
  answerIndex: number
  explanation: string
}

export interface OrderQuestion extends QuestionBase {
  type: 'order'
  /** Steps in the correct order. The UI shuffles them. */
  steps: string[]
}

export interface TeachbackQuestion extends QuestionBase {
  type: 'teachback'
  keyPointIds: string[]
}

export interface FollowupStep {
  prompt: string
  keyPointIds: string[]
}

export interface FollowupQuestion extends QuestionBase {
  type: 'followup'
  chain: FollowupStep[]
}

export interface CodeQuestion extends QuestionBase {
  type: 'code'
  code: string
  language: string
  answer: string
  explanation: string
}

export type Question =
  | McqQuestion
  | OrderQuestion
  | TeachbackQuestion
  | FollowupQuestion
  | CodeQuestion

export type QuestionType = Question['type']

export interface Concept {
  id: string
  title: string
  track: string
  prereqs: string[]
  summary: string
  keyPoints: KeyPoint[]
  questions: Question[]
  sources: Source[]
  uncertain?: string[]
  placeholder?: boolean
}

export interface Track {
  id: string
  title: string
  concepts: string[]
}
