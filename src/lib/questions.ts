import type { Card, Side, TestOptions } from '../db/types'
import { fold, isCorrect } from './answer'
import { plainText } from './markdown'
import { shuffled } from './queue'

export type TestQuestion =
  | { kind: 'open'; cardId: string }
  | { kind: 'choice'; cardId: string; options: string[]; correct: string }
  | { kind: 'boolean'; cardId: string; shown: string; truth: boolean }
  | { kind: 'matching'; cardIds: string[]; answerIds: string[] }

/** Tekst odpowiedzi, 'true'/'false' albo dla dopasowania: id pytania -> id wybranej odpowiedzi. */
export type TestAnswers = Record<number, string | Record<string, string>>

export const opposite = (side: Side): Side => (side === 'term' ? 'definition' : 'term')
export const hasBothTexts = (c: Pick<Card, 'term' | 'definition'>) => c.term.trim() !== '' && c.definition.trim() !== ''

/** Odpowiedź złożona z kilku zdań, listy albo długiego polecenia: nikt nie wpisze jej słowo w słowo. */
export const isLong = (text: string) => text.trim().includes('\n') || plainText(text).trim().length > 60

const key = (s: string) => fold(plainText(s))

/** Różne błędne odpowiedzi z tego samego zestawu. `prompt` to strona widoczna w pytaniu. */
export function distractors(card: Card, pool: readonly Card[], prompt: Side): string[] {
  const side = opposite(prompt)
  const seen = new Set([key(card[side])])
  const out: string[] = []
  for (const c of pool) {
    // Karta z tym samym pytaniem mogłaby dać drugą poprawną odpowiedź.
    if (c.id === card.id || c.deckId !== card.deckId || key(c[prompt]) === key(card[prompt])) continue
    const k = key(c[side])
    if (k === '' || seen.has(k)) continue
    seen.add(k)
    out.push(c[side])
  }
  return out
}

export function makeChoice(card: Card, pool: readonly Card[], prompt: Side, random: () => number): string[] | null {
  const wrong = distractors(card, pool, prompt)
  if (wrong.length < 3) return null
  return shuffled([card[opposite(prompt)], ...shuffled(wrong, random).slice(0, 3)], random)
}

export function makeBoolean(card: Card, pool: readonly Card[], prompt: Side, random: () => number): { shown: string; truth: boolean } | null {
  const wrong = distractors(card, pool, prompt)
  if (wrong.length === 0) return null
  const truth = random() < 0.5
  return { truth, shown: truth ? card[opposite(prompt)] : wrong[Math.floor(random() * wrong.length)]! }
}

const MATCH_SIZE = 4

/** Wybiera karty, których terminy i definicje nie powtarzają się, żeby każda para była jednoznaczna. */
export function distinctPairs(cards: readonly Card[], limit: number): Card[] {
  const seen = new Set<string>()
  const out: Card[] = []
  for (const c of cards) {
    if (out.length === limit) break
    const k = [`t${key(c.term)}`, `d${key(c.definition)}`]
    if (k.some((x) => seen.has(x))) continue
    k.forEach((x) => seen.add(x))
    out.push(c)
  }
  return out
}

export function buildTest(cards: readonly Card[], pool: readonly Card[], o: TestOptions, prompt: Side, random: () => number): TestQuestion[] {
  const kinds = (['open', 'choice', 'boolean', 'matching'] as const).filter((k) => o[k])
  const rest = shuffled(cards.filter(hasBothTexts), random)
  const usable = pool.filter(hasBothTexts)
  const out: TestQuestion[] = []
  for (let i = 0; out.length < o.count && rest.length > 0; i++) {
    let kind = kinds[i % kinds.length] ?? 'open'
    if (kind === 'matching') {
      const group = distinctPairs(rest, MATCH_SIZE)
      if (group.length >= 2) {
        for (const c of group) rest.splice(rest.indexOf(c), 1)
        const ids = group.map((c) => c.id)
        out.push({ kind, cardIds: ids, answerIds: shuffled(ids, random) })
        continue
      }
    }
    const card = rest.shift()!
    // Długiej odpowiedzi nie da się rozsądnie wpisać, więc zastępuje ją inny wybrany typ pytania.
    if (kind === 'open' && isLong(card[opposite(prompt)])) kind = o.choice ? 'choice' : o.boolean ? 'boolean' : 'open'
    const options = kind === 'choice' ? makeChoice(card, usable, prompt, random) : null
    const bool = kind === 'boolean' ? makeBoolean(card, usable, prompt, random) : null
    if (options) out.push({ kind: 'choice', cardId: card.id, options, correct: card[opposite(prompt)] })
    else if (bool) out.push({ kind: 'boolean', cardId: card.id, ...bool })
    else out.push({ kind: 'open', cardId: card.id })
  }
  return shuffled(out, random)
}

export interface TestResult {
  /** Od 0 do 1 za każde pytanie. */
  points: number[]
  percent: number
  wrongIds: string[]
}

export function scoreTest(questions: readonly TestQuestion[], answers: TestAnswers, cards: ReadonlyMap<string, Card>, prompt: Side): TestResult {
  const wrongIds: string[] = []
  const side = opposite(prompt)
  const points = questions.map((q, i) => {
    const a = answers[i]
    if (q.kind === 'matching') {
      const picked = typeof a === 'object' ? a : {}
      const wrong = q.cardIds.filter((id) => picked[id] !== id)
      wrongIds.push(...wrong)
      return (q.cardIds.length - wrong.length) / q.cardIds.length
    }
    const expected = cards.get(q.cardId)?.[side] ?? ''
    const text = typeof a === 'string' ? a : ''
    const ok = q.kind === 'open' ? isCorrect(text, expected) : q.kind === 'choice' ? text === q.correct : text === String(q.truth)
    if (!ok) wrongIds.push(q.cardId)
    return ok ? 1 : 0
  })
  const sum = points.reduce((x, y) => x + y, 0)
  return { points, percent: points.length ? Math.round((sum / points.length) * 100) : 0, wrongIds }
}
