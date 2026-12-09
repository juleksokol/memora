import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { db } from '../lib/db'
import { isHard, isOverdue, priority } from '../lib/srs'
import type { Card, Deck } from '../lib/types'
import Flashcards from '../components/modes/Flashcards'

export default function Review() {
  const [params] = useSearchParams()
  const scope = params.get('scope') === 'hard' ? 'hard' : 'due'
  const [data, setData] = useState<{ cards: Card[]; decks: Deck[] } | undefined>()

  useEffect(() => {
    let alive = true
    ;(async () => {
      const [all, decks] = await Promise.all([db.cards.toArray(), db.decks.toArray()])
      const deckIds = new Set(decks.map((d) => d.id))
      const cards = all
        .filter((c) => deckIds.has(c.deckId) && c.term.trim() && c.definition.trim())
        .filter((c) => (scope === 'hard' ? isHard(c) : isOverdue(c)))
        .sort((a, b) => priority(b) - priority(a))
      if (alive) setData({ cards, decks })
    })()
    return () => {
      alive = false
    }
  }, [scope])

  if (!data) return null
  return (
    <Flashcards
      key={scope}
      cards={data.cards}
      decks={data.decks}
      title={scope === 'hard' ? 'Trudne karty' : 'Zaległe powtórki'}
      backTo="/"
      lockScope
    />
  )
}
