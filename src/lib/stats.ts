import type { ReviewLog } from '../db/types'
import { addStudyDays, studyDayStart } from './day'

type Log = Pick<ReviewLog, 'id' | 'createdAt' | 'grade' | 'undoOf'>

/** Historia jest tylko dopisywana, więc cofnięta ocena ma osobny wpis wycofujący. */
export function withoutUndone<T extends Log>(logs: readonly T[]): T[] {
  const undone = new Set(logs.flatMap((l) => (l.undoOf ? [l.undoOf] : [])))
  return logs.filter((l) => !l.undoOf && !undone.has(l.id))
}

export function streak(times: readonly number[], now: number): number {
  const days = new Set(times.map(studyDayStart))
  let day = studyDayStart(now)
  if (!days.has(day)) day = addStudyDays(day, -1)
  let n = 0
  for (; days.has(day); day = addStudyDays(day, -1)) n++
  return n
}

/** Procent odpowiedzi innych niż „Nie umiem” z ostatnich 30 dni. */
export function accuracy(logs: readonly Log[], now: number): number | null {
  const from = addStudyDays(now, -29)
  const recent = logs.filter((l) => l.createdAt >= from)
  if (recent.length === 0) return null
  return Math.round((recent.filter((l) => l.grade > 1).length / recent.length) * 100)
}

export function activity(logs: readonly Log[], now: number, days = 14): { day: number; count: number }[] {
  const counts = new Map<number, number>()
  for (const l of logs) {
    const d = studyDayStart(l.createdAt)
    counts.set(d, (counts.get(d) ?? 0) + 1)
  }
  return Array.from({ length: days }, (_, i) => {
    const day = addStudyDays(now, i - days + 1)
    return { day, count: counts.get(day) ?? 0 }
  })
}
