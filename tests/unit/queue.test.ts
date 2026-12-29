import { describe, expect, it } from 'vitest'
import type { Card, CardState } from '../../src/db/types'
import { buildQueue } from '../../src/lib/queue'
import { gradeStep, startSession, undoStep } from '../../src/lib/session'
import { freshSchedule } from '../../src/lib/sm2'

const now = new Date(2026, 4, 10, 12).getTime()
const card = (id: string, position = 0) =>
  ({ id, position, deckId: 'd', term: id, definition: 'x', example: '', note: '', imageId: null, audioId: null }) as Card
const state = (id: string, p: Partial<CardState>) =>
  ({ ...freshSchedule(), id, deckId: 'd', status: 'learning', introducedAt: 1, due: now - 1, ...p }) as CardState
const map = (...s: CardState[]) => new Map(s.map((x) => [x.id, x]))
const base = { now, scope: 'due' as const, newLimit: 20, shuffle: false }

describe('kolejka', () => {
  it('najpierw zaległe według pomyłek i EF, potem nowe', () => {
    const cards = ['n1', 'a', 'b', 'c'].map(card)
    const states = map(state('a', { lapses: 1 }), state('b', { lapses: 2 }), state('c', { lapses: 1, ease: 1.8 }))
    expect(buildQueue(cards, states, base)).toEqual(['b', 'c', 'a', 'n1'])
  })
  it('pomija karty zaplanowane na później i puste', () => {
    const cards = [card('a'), card('b'), { ...card('e'), term: ' ' }]
    expect(buildQueue(cards, map(state('a', { due: now + 1 })), base)).toEqual(['b'])
  })
  it('limit nowych nie dotyczy zaległych', () => {
    const cards = ['n1', 'n2', 'a'].map(card)
    expect(buildQueue(cards, map(state('a', {})), { ...base, newLimit: 1 })).toEqual(['a', 'n1'])
  })
  it('zakres trudne i wszystkie', () => {
    const cards = ['a', 'b'].map(card)
    const states = map(state('a', { lapses: 3, due: now + 1e9 }))
    expect(buildQueue(cards, states, { ...base, scope: 'hard' })).toEqual(['a'])
    expect(buildQueue(cards, states, { ...base, scope: 'all', newLimit: 0 })).toHaveLength(2)
  })
})

describe('sesja', () => {
  const ids = 'abcdefgh'.split('')
  it('Nie umiem wraca 3–5 pozycji dalej', () => {
    for (const r of [0, 0.5, 0.99]) {
      const s = gradeStep(startSession(ids), 1, () => r)
      expect(s.queue.indexOf('a')).toBe(3 + Math.floor(r * 3))
    }
  })
  it('w krótkiej kolejce wraca na koniec', () => {
    expect(gradeStep(startSession(['a', 'b']), 1).queue).toEqual(['b', 'a'])
    expect(gradeStep(startSession(['a']), 1).queue).toEqual(['a'])
  })
  it('udana kończy kartę, a harmonogram zmienia tylko pierwsza ocena', () => {
    let s = gradeStep(startSession(['a', 'b']), 1)
    expect(s.rated).toEqual({ a: 1 })
    s = gradeStep(gradeStep(s, 3), 3)
    expect(s.queue).toEqual([])
    expect(s.rated).toEqual({ a: 1, b: 3 })
    expect(s.answers).toBe(3)
    expect(s.missed).toEqual(['a'])
  })
  it('cofa ocenę do poprzedniego stanu', () => {
    const start = startSession(ids)
    const s = undoStep(gradeStep(start, 1))
    expect({ ...s }).toEqual({ ...start })
    expect(undoStep(start)).toEqual(start)
  })
})
