import { describe, expect, it } from 'vitest'
import { addStudyDays, studyDayStart } from '../../src/lib/day'
import { applyGrade, freshSchedule, isHard, previewDays } from '../../src/lib/sm2'
import type { Grade, Schedule } from '../../src/db/types'

const now = new Date(2026, 4, 10, 12).getTime()
const at = (p: Partial<Schedule>): Schedule => ({ ...freshSchedule(), ...p })
const go = (s: Schedule, g: Grade, t = now) => applyGrade(s, g, 1000, t)

describe('tabela SM-2', () => {
  it.each([[1, 0], [2, 1], [3, 1], [4, 4]] as [Grade, number][])('nowa karta, ocena %i: %i dni', (g, d) => {
    expect(go(freshSchedule(), g).interval).toBe(d)
  })
  it.each([[1, 0], [2, 3], [3, 6], [4, 8]] as [Grade, number][])('druga udana, ocena %i: %i dni', (g, d) => {
    expect(go(at({ reps: 1, interval: 1, status: 'learning' }), g).interval).toBe(d)
  })
  it.each([[1, 0], [2, 12], [3, 25], [4, 33]] as [Grade, number][])('kolejne przy 10 dniach i EF 2,5, ocena %i: %i dni', (g, d) => {
    expect(go(at({ reps: 2, interval: 10, status: 'learning' }), g).interval).toBe(d)
  })
  it.each([[1, 2.3], [2, 2.35], [3, 2.5], [4, 2.65]] as [Grade, number][])('ocena %i zmienia EF na %f', (g, ef) => {
    expect(go(freshSchedule(), g).ease).toBeCloseTo(ef)
  })
  it('EF nie spada poniżej 1,3', () => expect(go(at({ ease: 1.35 }), 1).ease).toBe(1.3))
  it('Umiem wydłuża interwał co najmniej o dzień', () => {
    expect(go(at({ reps: 3, interval: 1, ease: 1.3 }), 3).interval).toBe(2)
  })
  it('po pomyłce interwał liczy się od zera', () => {
    const lapse = go(at({ reps: 5, interval: 40, status: 'mastered' }), 1)
    expect(lapse).toMatchObject({ interval: 0, reps: 0, lapses: 1, status: 'learning' })
    expect(lapse.due).toBeLessThanOrEqual(now)
    expect(go(lapse, 3).interval).toBe(1)
  })
  it('status opanowana od 21 dni', () => {
    expect(go(at({ reps: 2, interval: 20, ease: 1.3 }), 2).status).toBe('mastered')
    expect(go(at({ reps: 2, interval: 8, ease: 2.5 }), 3)).toMatchObject({ interval: 20, status: 'learning' })
  })
  it('pamięta tylko 20 ostatnich odpowiedzi', () => {
    let s = freshSchedule()
    for (let i = 0; i < 25; i++) s = go(s, 3, now + i)
    expect(s.recent).toHaveLength(20)
    expect(s.recent.at(-1)!.at).toBe(now + 24)
    expect(s.correct).toBe(25)
  })
  it('podgląd dni zgadza się z oceną', () => expect(previewDays(freshSchedule(), now)).toEqual({ 1: 0, 2: 1, 3: 1, 4: 4 }))
  it('druga udana powtórka tego samego dnia nie zawyża interwału', () => {
    const first = go(freshSchedule(), 3)
    const again = go(first, 3, now + 60_000)
    expect(again).toMatchObject({ interval: 1, reps: 1, due: first.due, correct: 2 })
  })
  it('trudna: 3 pomyłki lub EF < 2', () => {
    expect(isHard(at({ lapses: 3 }))).toBe(true)
    expect(isHard(at({ ease: 1.99 }))).toBe(true)
    expect(isHard(at({ ease: 2, lapses: 2 }))).toBe(false)
  })
})

describe('dzień nauki', () => {
  it('zaczyna się o 4:00', () => {
    expect(new Date(studyDayStart(new Date(2026, 4, 10, 3, 59).getTime())).getDate()).toBe(9)
    expect(new Date(studyDayStart(new Date(2026, 4, 10, 4).getTime())).getDate()).toBe(10)
  })
  it('dodaje dni kalendarzowe także przez zmianę czasu', () => {
    const d = new Date(addStudyDays(new Date(2026, 2, 28, 10).getTime(), 2))
    expect([d.getDate(), d.getHours()]).toEqual([30, 4])
  })
})
