import type { Card } from './types'
import { shuffle, uid } from './util'

export type QType = 'mc' | 'tf' | 'type' | 'match'
export type Dir = 'td' | 'dt' | 'mixed'
export type Answer = string | Record<string, string>

export interface Question {
  id: string
  type: QType
  cardId: string
  prompt: string
  answer: string
  promptLang: 'term' | 'def'
  image?: string
  options?: string[]
  shown?: string
  isTrue?: boolean
  pairs?: { cardId: string; left: string; right: string }[]
  choices?: string[]
}

const side = (c: Card, d: 'td' | 'dt') => (d === 'td' ? { q: c.term, a: c.definition } : { q: c.definition, a: c.term })

export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function matches(input: string, answer: string): boolean {
  const n = norm(input)
  if (!n) return false
  if (n === norm(answer)) return true
  return answer.split(/\s*[;/|]\s*/).some((alt) => norm(alt) === n)
}

export function availableTypes(pool: Card[], wanted: QType[]): QType[] {
  const out = wanted.filter((t) => (t === 'mc' || t === 'match' ? pool.length >= 4 : t === 'tf' ? pool.length >= 2 : true))
  return out.length ? out : ['type']
}

export function makeQuestion(card: Card, type: QType, pool: Card[], dir: Dir): Question {
  const d: 'td' | 'dt' = dir === 'mixed' ? (Math.random() < 0.5 ? 'td' : 'dt') : dir
  const { q, a } = side(card, d)
  const others = pool.filter((c) => c.id !== card.id)
  const base = {
    id: uid(),
    cardId: card.id,
    prompt: q,
    answer: a,
    promptLang: (d === 'td' ? 'term' : 'def') as 'term' | 'def',
    image: d === 'td' && card.image ? card.image : undefined,
  }

  if (type === 'mc') {
    const wrong = shuffle(others.map((c) => side(c, d).a).filter((x, i, arr) => x !== a && arr.indexOf(x) === i)).slice(0, 3)
    return { ...base, type: 'mc', options: shuffle([a, ...wrong]) }
  }
  if (type === 'tf') {
    const useTrue = others.length === 0 || Math.random() < 0.5
    const shown = useTrue ? a : side(shuffle(others)[0], d).a
    return { ...base, type: 'tf', shown, isTrue: shown === a }
  }
  if (type === 'match') {
    const group = [card, ...shuffle(others).slice(0, 3)]
    const pairs = group.map((c) => ({ cardId: c.id, left: side(c, d).q, right: side(c, d).a }))
    return { ...base, type: 'match', pairs, choices: shuffle(pairs.map((p) => p.right).filter((x, i, arr) => arr.indexOf(x) === i)) }
  }
  return { ...base, type: 'type' }
}

/** Zwraca 0..1 (dopasowanie daje punkty częściowe). */
export function gradeAnswer(q: Question, v: Answer | undefined): number {
  if (v === undefined) return 0
  switch (q.type) {
    case 'mc':
      return v === q.answer ? 1 : 0
    case 'tf':
      return v === 'true' || v === 'false' ? ((v === 'true') === q.isTrue ? 1 : 0) : 0
    case 'type':
      return typeof v === 'string' && matches(v, q.answer) ? 1 : 0
    case 'match': {
      if (typeof v === 'string' || !q.pairs) return 0
      return q.pairs.filter((p) => v[p.cardId] === p.right).length / q.pairs.length
    }
  }
}
