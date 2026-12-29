import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { isStudyable } from '../lib/queue'
import { isHard } from '../lib/sm2'
import { db } from './db'
import { introducedToday, liveCards } from './repo'
import { defaultSettings, readSettings } from './settings'
import type { Base, Card, CardState, Deck, Subject } from './types'

const live = <T extends Base>(rows: T[]) => rows.filter((r) => r.deletedAt === null)
const byName = new Intl.Collator('pl', { numeric: true, sensitivity: 'base' })

export const useSettings = () => useLiveQuery(readSettings) ?? defaultSettings

export const useSubjects = () =>
  useLiveQuery(async () => live(await db.subjects.toArray()).sort((a, b) => byName.compare(a.name, b.name)))

export const useDecks = () => useLiveQuery(async () => live(await db.decks.toArray()).sort((a, b) => byName.compare(a.title, b.title)))

export const useDeckCards = (deckId: string) => useLiveQuery(() => liveCards(deckId), [deckId])

export const useAllCards = () => useLiveQuery(async () => live(await db.cards.toArray()))

export const useStates = () => useLiveQuery(async () => new Map(live(await db.cardStates.toArray()).map((s) => [s.id, s])))

export const useIntroducedToday = () => useLiveQuery(() => introducedToday())

export interface Mastery {
  total: number
  learning: number
  mastered: number
  due: number
  hard: number
}

export const noMastery: Mastery = { total: 0, learning: 0, mastered: 0, due: 0, hard: 0 }
export const percent = (m: Mastery) => (m.total ? Math.round((m.mastered / m.total) * 100) : 0)

function count(cards: readonly Card[], states: ReadonlyMap<string, CardState>, now: number, key: (c: Card) => string) {
  const out = new Map<string, Mastery>()
  for (const c of cards) {
    if (!isStudyable(c)) continue
    const k = key(c)
    let m = out.get(k)
    if (!m) out.set(k, (m = { ...noMastery }))
    m.total++
    const s = states.get(c.id)
    if (!s || s.status === 'new') continue
    m[s.status]++
    if (s.due <= now) m.due++
    if (isHard(s)) m.hard++
  }
  return out
}

export const sumMastery = (list: Iterable<Mastery | undefined>) => {
  const sum = { ...noMastery }
  for (const m of list) for (const k of Object.keys(sum) as (keyof Mastery)[]) sum[k] += m?.[k] ?? 0
  return sum
}

export interface Overview {
  subjects: Subject[]
  decks: Deck[]
  cards: Card[]
  states: Map<string, CardState>
  byDeck: Map<string, Mastery>
  now: number
}

/** Wszystko, czego potrzebują listy i pulpit. undefined, dopóki dane się wczytują. */
export function useOverview(): Overview | undefined {
  const subjects = useSubjects()
  const decks = useDecks()
  const loaded = useLiveQuery(async () => ({
    cards: live(await db.cards.toArray()),
    states: new Map(live(await db.cardStates.toArray()).map((s) => [s.id, s])),
    now: Date.now(),
  }))
  return useMemo(() => {
    if (!subjects || !decks || !loaded) return undefined
    return { subjects, decks, ...loaded, byDeck: count(loaded.cards, loaded.states, loaded.now, (c) => c.deckId) }
  }, [subjects, decks, loaded])
}
