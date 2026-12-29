import type { CardStatus } from '../db/types'
import { gradeStep, reinsert, startSession, undoStep, type SessionState } from './session'

export type QuestionForm = 'boolean' | 'choice' | 'open'

export interface LearnState {
  session: SessionState
  /** Poprawne odpowiedzi z rzędu. */
  streaks: Record<string, number>
  previous: number[]
}

export const needed = (hard: boolean) => (hard ? 3 : 2)

export function startLearn(ids: readonly string[]): LearnState {
  return { session: startSession(ids), streaks: {}, previous: [] }
}

export function learnStep(s: LearnState, correct: boolean, need: number, random: () => number = Math.random): LearnState {
  const id = s.session.queue[0]
  if (id === undefined) return s
  const before = s.streaks[id] ?? 0
  const streak = correct ? before + 1 : 0
  const session = gradeStep(s.session, correct ? 3 : 1, random)
  return {
    session: correct && streak < need ? { ...session, queue: reinsert(session.queue, id, random) } : session,
    streaks: { ...s.streaks, [id]: streak },
    previous: [...s.previous, before].slice(-50),
  }
}

export function undoLearn(s: LearnState): LearnState {
  const last = s.session.history.at(-1)
  if (!last) return s
  const streaks = { ...s.streaks }
  const before = s.previous.at(-1) ?? 0
  if (before > 0) streaks[last.id] = before
  else delete streaks[last.id]
  return {
    session: undoStep(s.session),
    streaks,
    previous: s.previous.slice(0, -1),
  }
}

const FORMS: QuestionForm[] = ['boolean', 'choice', 'open']
const START: Record<CardStatus, number> = { new: 0, learning: 1, mastered: 2 }

/** `distractors` to liczba różnych błędnych odpowiedzi dostępnych w zestawie. Długich odpowiedzi nie trzeba wpisywać. */
export function chooseForm(status: CardStatus, streak: number, distractors: number, long = false): QuestionForm {
  if (distractors < 3) return 'open'
  if (long) return FORMS[Math.min(1, START[status] + streak)]!
  return FORMS[Math.min(2, START[status] + streak)]!
}
