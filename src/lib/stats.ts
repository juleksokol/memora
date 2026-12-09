import type { Card, StudySession } from './types'
import { DAY } from './util'

export function dayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function streak(sessions: StudySession[]): number {
  const days = new Set(sessions.map((s) => dayKey(s.ts)))
  let cursor = Date.now()
  if (!days.has(dayKey(cursor))) cursor -= DAY
  let n = 0
  while (days.has(dayKey(cursor))) {
    n++
    cursor -= DAY
  }
  return n
}

export function lastDays(sessions: StudySession[], n: number) {
  const out: { key: string; label: string; answers: number; correct: number }[] = []
  for (let i = n - 1; i >= 0; i--) {
    const ts = Date.now() - i * DAY
    out.push({
      key: dayKey(ts),
      label: new Date(ts).toLocaleDateString('pl-PL', { weekday: 'short' }),
      answers: 0,
      correct: 0,
    })
  }
  for (const s of sessions) {
    const row = out.find((r) => r.key === dayKey(s.ts))
    if (row) {
      row.answers += s.total
      row.correct += s.correct
    }
  }
  return out
}

export function accuracy(sessions: StudySession[], days = 30): number | null {
  const from = Date.now() - days * DAY
  let total = 0
  let correct = 0
  for (const s of sessions) {
    if (s.ts >= from) {
      total += s.total
      correct += s.correct
    }
  }
  return total ? correct / total : null
}

export function cardMastery(c: Card): number {
  if (c.status === 'new') return 0
  if (c.status === 'mastered') return 1
  return Math.min(0.8, 0.15 + c.interval / 30)
}

export function deckMastery(cards: Card[]): number {
  if (!cards.length) return 0
  return cards.reduce((sum, c) => sum + cardMastery(c), 0) / cards.length
}
