import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { Card } from './types'

export function useLibrary() {
  const subjects = useLiveQuery(() => db.subjects.toArray(), [])
  const decks = useLiveQuery(() => db.decks.toArray(), [])
  const cards = useLiveQuery(() => db.cards.toArray(), [])
  const byDeck = useMemo(() => {
    const m = new Map<string, Card[]>()
    for (const c of cards ?? []) {
      const list = m.get(c.deckId)
      if (list) list.push(c)
      else m.set(c.deckId, [c])
    }
    return m
  }, [cards])
  return {
    subjects: subjects ?? [],
    decks: decks ?? [],
    cards: cards ?? [],
    byDeck,
    ready: subjects !== undefined && decks !== undefined && cards !== undefined,
  }
}
