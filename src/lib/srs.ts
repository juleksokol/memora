import type { Card, Grade } from './types'
import { DAY } from './util'

export const isDue = (c: Card, now = Date.now()) => c.status === 'new' || c.due <= now
export const isOverdue = (c: Card, now = Date.now()) => c.status !== 'new' && c.due <= now
export const isHard = (c: Card) =>
  c.status !== 'new' && ((c.lapses > 0 && c.status !== 'mastered') || c.ease < 2.2)

/** Im wyższy wynik, tym wcześniej karta powinna wrócić. */
export function priority(c: Card, now = Date.now()): number {
  const overdueDays = c.status === 'new' ? 0 : Math.max(0, (now - c.due) / DAY)
  const total = c.correct + c.wrong
  const errRate = total > 0 ? c.wrong / total : 0
  return overdueDays + c.lapses * 0.7 + errRate * 2 + (3 - Math.min(3, c.ease)) + (c.status === 'new' ? 0.5 : 0)
}

/** Wariant SM-2 z czterema ocenami. Interwał >= 21 dni = opanowana. */
export function schedule(card: Card, grade: Grade, ms: number): Partial<Card> {
  const t = Date.now()
  let { ease, interval, reps, lapses } = card
  let due: number

  if (grade === 0) {
    lapses += 1
    reps = 0
    interval = 0
    ease = Math.max(1.3, ease - 0.2)
    due = t + 10 * 60 * 1000
  } else {
    if (reps === 0) interval = grade === 3 ? 3 : 1
    else if (reps === 1) interval = grade === 1 ? 3 : grade === 3 ? 8 : 6
    else {
      const factor = grade === 1 ? 1.2 : grade === 2 ? ease : ease * 1.3
      interval = Math.max(interval + 1, Math.round(interval * factor))
    }
    reps += 1
    ease = Math.max(1.3, ease + (grade === 3 ? 0.15 : grade === 1 ? -0.15 : 0))
    due = t + interval * DAY
  }

  return {
    ease,
    interval,
    reps,
    lapses,
    due,
    status: grade !== 0 && interval >= 21 ? 'mastered' : 'learning',
    lastReviewed: t,
    correct: card.correct + (grade > 0 ? 1 : 0),
    wrong: card.wrong + (grade === 0 ? 1 : 0),
    totalTimeMs: card.totalTimeMs + ms,
    history: [...card.history.slice(-19), { t, g: grade, ms }],
    updatedAt: t,
  }
}
