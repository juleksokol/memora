import type { Grade, Schedule } from '../db/types'
import { addStudyDays, studyDayStart, studyDaysBetween } from './day'

export const MASTERED_DAYS = 21
const MIN_EASE = 1.3
const RECENT_LIMIT = 20
const EASE_DELTA: Record<Grade, number> = { 1: -0.2, 2: -0.15, 3: 0, 4: 0.15 }
const FIRST: Record<Grade, number> = { 1: 0, 2: 1, 3: 1, 4: 4 }
const SECOND: Record<Grade, number> = { 1: 0, 2: 3, 3: 6, 4: 8 }

export function freshSchedule(): Schedule {
  return {
    status: 'new',
    interval: 0,
    ease: 2.5,
    reps: 0,
    lapses: 0,
    correct: 0,
    wrong: 0,
    totalMs: 0,
    recent: [],
    due: 0,
    lastReviewedAt: null,
    introducedAt: null,
  }
}

function nextInterval(s: Schedule, grade: Grade): number {
  if (grade === 1) return 0
  if (s.reps === 0) return FIRST[grade]
  if (s.reps === 1) return SECOND[grade]
  if (grade === 2) return Math.max(1, Math.round(s.interval * 1.2))
  const factor = grade === 3 ? s.ease : s.ease * 1.3
  return Math.max(s.interval + 1, Math.round(s.interval * factor))
}

/** Udana powtórka karty, którą już dziś zaplanowano na później, nie może drugi raz wydłużyć interwału. */
function alreadyDoneToday(s: Schedule, now: number): boolean {
  return s.lastReviewedAt !== null && s.due > now && studyDayStart(s.lastReviewedAt) === studyDayStart(now)
}

/** Utrwalanie: zmienia tylko statystyki odpowiedzi, nie harmonogram. */
export function applyPractice(s: Schedule, grade: Grade, ms: number, now: number): Schedule {
  return {
    ...s,
    correct: s.correct + (grade > 1 ? 1 : 0),
    wrong: s.wrong + (grade === 1 ? 1 : 0),
    totalMs: s.totalMs + ms,
    recent: [...s.recent, { grade, ms, at: now }].slice(-RECENT_LIMIT),
  }
}

/** Pierwsza ocena karty w sesji: statystyki i harmonogram. */
export function applyGrade(s: Schedule, grade: Grade, ms: number, now: number): Schedule {
  const base = applyPractice(s, grade, ms, now)
  if (grade > 1 && alreadyDoneToday(s, now)) return base
  const interval = nextInterval(s, grade)
  return {
    ...base,
    interval,
    ease: Math.max(MIN_EASE, Math.round((s.ease + EASE_DELTA[grade]) * 100) / 100),
    reps: grade === 1 ? 0 : s.reps + 1,
    lapses: s.lapses + (grade === 1 ? 1 : 0),
    status: interval >= MASTERED_DAYS ? 'mastered' : 'learning',
    due: addStudyDays(now, interval),
    lastReviewedAt: now,
    introducedAt: s.introducedAt ?? now,
  }
}

/** Za ile dni karta wróci po każdej z ocen. */
export function previewDays(s: Schedule, now: number): Record<Grade, number> {
  const days = (g: Grade) => studyDaysBetween(now, applyGrade(s, g, 0, now).due)
  return { 1: days(1), 2: days(2), 3: days(3), 4: days(4) }
}

export function isHard(s: Pick<Schedule, 'lapses' | 'ease'>): boolean {
  return s.lapses >= 3 || s.ease < 2
}
