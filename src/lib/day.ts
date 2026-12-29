/** Dzień nauki zaczyna się o 4:00 czasu lokalnego. */
const START_HOUR = 4

export function studyDayStart(t: number): number {
  const d = new Date(t)
  if (d.getHours() < START_HOUR) d.setDate(d.getDate() - 1)
  d.setHours(START_HOUR, 0, 0, 0)
  return d.getTime()
}

export function addStudyDays(t: number, days: number): number {
  const d = new Date(studyDayStart(t))
  d.setDate(d.getDate() + days)
  d.setHours(START_HOUR, 0, 0, 0)
  return d.getTime()
}

/** Liczba dni nauki od `from` do `to` (odporna na zmianę czasu). */
export function studyDaysBetween(from: number, to: number): number {
  return Math.round((studyDayStart(to) - studyDayStart(from)) / 86_400_000)
}
