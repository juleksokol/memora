import type { Card, CardState, Scope } from '../db/types'
import { isHard } from './sm2'

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

/** Karta nadaje się do nauki, gdy ma obie strony (definicją może być sam obrazek). */
export function isStudyable(c: Pick<Card, 'term' | 'definition' | 'imageId'>): boolean {
  return c.term.trim() !== '' && (c.definition.trim() !== '' || c.imageId !== null)
}

interface QueueOptions {
  now: number
  scope: Scope
  /** Ile nowych kart zostało na dziś. */
  newLimit: number
  shuffle: boolean
}

export function buildQueue(cards: readonly Card[], states: ReadonlyMap<string, CardState>, o: QueueOptions): string[] {
  const due: CardState[] = []
  const fresh: Card[] = []
  const all = cards.filter(isStudyable)
  for (const c of all) {
    const s = states.get(c.id)
    if (!s || s.status === 'new') fresh.push(c)
    else if (o.scope === 'hard' ? isHard(s) : o.scope === 'all' || s.due <= o.now) due.push(s)
  }
  if (o.scope === 'all') {
    const ids = all.map((c) => c.id)
    return o.shuffle ? shuffled(ids) : ids
  }
  due.sort((a, b) => b.lapses - a.lapses || a.ease - b.ease || a.due - b.due)
  const dueIds = due.map((s) => s.id)
  const newIds = o.scope === 'due' ? fresh.slice(0, Math.max(0, o.newLimit)).map((c) => c.id) : []
  return o.shuffle ? [...shuffled(dueIds), ...shuffled(newIds)] : [...dueIds, ...newIds]
}
