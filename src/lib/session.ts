import type { Grade } from '../db/types'

interface Step {
  id: string
  first: boolean
  newlyMissed: boolean
  correct: boolean
}

export interface SessionState {
  /** Pierwszy element to bieżąca karta. */
  queue: string[]
  total: number
  /** Pierwsza ocena każdej karty; tylko ona zmienia harmonogram. */
  rated: Record<string, Grade>
  answers: number
  correct: number
  missed: string[]
  history: Step[]
}

const UNDO_LIMIT = 50

export function startSession(ids: readonly string[]): SessionState {
  return { queue: [...ids], total: ids.length, rated: {}, answers: 0, correct: 0, missed: [], history: [] }
}

/** Wstawia kartę 3–5 pozycji dalej albo na koniec krótszej kolejki. */
export function reinsert(queue: readonly string[], id: string, random: () => number = Math.random): string[] {
  const at = Math.min(queue.length, 3 + Math.floor(random() * 3))
  return [...queue.slice(0, at), id, ...queue.slice(at)]
}

export function gradeStep(s: SessionState, grade: Grade, random: () => number = Math.random): SessionState {
  const [id, ...rest] = s.queue
  if (id === undefined) return s
  const first = !(id in s.rated)
  const newlyMissed = grade === 1 && !s.missed.includes(id)
  return {
    queue: grade === 1 ? reinsert(rest, id, random) : rest,
    total: s.total,
    rated: first ? { ...s.rated, [id]: grade } : s.rated,
    answers: s.answers + 1,
    correct: s.correct + (grade > 1 ? 1 : 0),
    missed: newlyMissed ? [...s.missed, id] : s.missed,
    history: [...s.history, { id, first, newlyMissed, correct: grade > 1 }].slice(-UNDO_LIMIT),
  }
}

export function undoStep(s: SessionState): SessionState {
  const last = s.history.at(-1)
  if (!last) return s
  const rated = { ...s.rated }
  if (last.first) delete rated[last.id]
  return {
    queue: [last.id, ...s.queue.filter((id) => id !== last.id)],
    total: s.total,
    rated,
    answers: s.answers - 1,
    correct: s.correct - (last.correct ? 1 : 0),
    missed: last.newlyMissed ? s.missed.filter((id) => id !== last.id) : s.missed,
    history: s.history.slice(0, -1),
  }
}

/** Usuwa z kolejki kartę skasowaną w trakcie sesji. */
export function dropCard(s: SessionState, id: string): SessionState {
  return { ...s, queue: s.queue.filter((x) => x !== id), total: s.total - 1, history: s.history.filter((h) => h.id !== id) }
}
