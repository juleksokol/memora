import { describe, expect, it } from 'vitest'
import type { Card, ReviewLog } from '../../src/db/types'
import { learnStep, needed, chooseForm, startLearn, undoLearn } from '../../src/lib/learn'
import { buildTest, makeChoice, scoreTest, type TestAnswers } from '../../src/lib/questions'
import { seeded } from '../../src/lib/random'
import { accuracy, activity, streak, withoutUndone } from '../../src/lib/stats'
import { buildAiPrompt } from '../../src/lib/aiPrompt'
import { parseImport } from '../../src/lib/importParser'

const card = (n: number, def = `def ${n}`) => ({ id: `c${n}`, term: `term ${n}`, definition: def, deckId: 'd', imageId: null }) as Card
const cards = Array.from({ length: 12 }, (_, i) => card(i))

describe('nauka adaptacyjna', () => {
  it('utrwala po 2 poprawnych z rzędu, trudną po 3', () => {
    expect([needed(false), needed(true)]).toEqual([2, 3])
    let s = startLearn(['a'])
    s = learnStep(s, true, 2)
    expect(s.session.queue).toEqual(['a'])
    s = learnStep(s, true, 2)
    expect(s.session.queue).toEqual([])
  })
  it('błąd zeruje serię', () => {
    let s = learnStep(learnStep(startLearn(['a']), true, 2), false, 2)
    expect(s.streaks.a).toBe(0)
    s = learnStep(s, true, 2)
    expect(s.session.queue).toEqual(['a'])
  })
  it('cofnięcie przywraca serię i kolejkę', () => {
    const one = learnStep(startLearn(['a', 'b']), true, 2)
    const back = undoLearn(learnStep(one, false, 2))
    expect(back).toEqual(one)
  })
  it('forma trudnieje z postępem', () => {
    expect(chooseForm('new', 0, 9)).toBe('boolean')
    expect(chooseForm('new', 1, 9)).toBe('choice')
    expect(chooseForm('learning', 1, 9)).toBe('open')
    expect(chooseForm('mastered', 0, 9)).toBe('open')
    expect(chooseForm('new', 0, 0)).toBe('open')
    expect(chooseForm('learning', 0, 2)).toBe('open')
  })
})

describe('pytania', () => {
  it('opcje są różne i zawierają poprawną dokładnie raz', () => {
    const pool = [...cards, card(90, 'DEF 0'), card(91, 'def 1')]
    const o = makeChoice(cards[0]!, pool, 'term', seeded('x'))!
    expect(o).toHaveLength(4)
    expect(new Set(o.map((x) => x.toLowerCase())).size).toBe(4)
    expect(o).toContain('def 0')
  })
  it('za mało kart: brak wyboru', () => expect(makeChoice(cards[0]!, cards.slice(0, 3), 'term', seeded('x'))).toBeNull())
  it('test bez powtórzonych kart i z żądanymi typami', () => {
    const t = buildTest(cards, cards, { count: 6, open: true, choice: true, boolean: true, matching: true }, 'term', seeded('t'))
    expect(t).toHaveLength(6)
    expect(new Set(t.map((q) => q.kind)).size).toBe(4)
    const ids = t.flatMap((q) => (q.kind === 'matching' ? q.cardIds : [q.cardId]))
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('punkty częściowe za dopasowanie', () => {
    const t = buildTest(cards.slice(0, 4), cards, { count: 1, open: false, choice: false, boolean: false, matching: true }, 'term', seeded('t'))
    const q = t[0]!
    if (q.kind !== 'matching') throw new Error('zły typ')
    const a: TestAnswers = { 0: { [q.cardIds[0]!]: q.cardIds[0]!, [q.cardIds[1]!]: q.cardIds[0]! } }
    const r = scoreTest(t, a, new Map(cards.map((c) => [c.id, c])), 'term')
    expect(r.percent).toBe(25)
    expect(r.wrongIds).toHaveLength(3)
  })
  it('otwarte i prawda/fałsz', () => {
    const t = [{ kind: 'open' as const, cardId: 'c0' }, { kind: 'boolean' as const, cardId: 'c1', shown: 'def 2', truth: false }]
    const map = new Map(cards.map((c) => [c.id, c]))
    expect(scoreTest(t, { 0: 'Def 0', 1: 'false' }, map, 'term').percent).toBe(100)
    expect(scoreTest(t, { 0: 'x' }, map, 'term')).toMatchObject({ percent: 0, wrongIds: ['c0', 'c1'] })
  })
})

describe('statystyki', () => {
  const now = new Date(2026, 4, 10, 12).getTime()
  const day = 86_400_000
  const log = (id: string, createdAt: number, grade = 3, undoOf?: string) => ({ id, createdAt, grade, undoOf }) as ReviewLog
  it('streak liczy dni z rzędu i nie pęka przed dzisiejszą nauką', () => {
    expect(streak([now, now - day, now - 3 * day], now)).toBe(2)
    expect(streak([now - day, now - 2 * day], now)).toBe(2)
    expect(streak([now - 2 * day], now)).toBe(0)
  })
  it('cofnięte oceny się nie liczą', () => {
    expect(withoutUndone([log('a', now), log('b', now), log('u', now, 1, 'a')]).map((l) => l.id)).toEqual(['b'])
  })
  it('skuteczność i aktywność', () => {
    const logs = [log('a', now), log('b', now, 1), log('c', now - 40 * day, 1)]
    expect(accuracy(logs, now)).toBe(50)
    expect(accuracy([], now)).toBeNull()
    const a = activity(logs, now)
    expect(a).toHaveLength(14)
    expect(a.at(-1)!.count).toBe(2)
  })
})

it('prompt dla AI zawiera przykład, który parser rozumie', () => {
  const o = { topic: 'Biologia', count: 30, level: 'liceum', termLang: 'en-US', defLang: 'pl-PL', extras: true }
  const p = buildAiPrompt({ ...o, format: 'json' })
  for (const s of ['Biologia', '30', 'liceum', '"termLang":"en-US"', '"example"']) expect(p).toContain(s)
  expect(parseImport(p.slice(p.indexOf('{"title"'))).meta.termLang).toBe('en-US')
  expect(buildAiPrompt({ ...o, format: 'lines' })).toContain('termin | definicja')
})
