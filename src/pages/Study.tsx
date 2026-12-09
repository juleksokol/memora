import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { db } from '../lib/db'
import type { Card, Deck } from '../lib/types'
import Flashcards from '../components/modes/Flashcards'
import Learn from '../components/modes/Learn'
import Match from '../components/modes/Match'
import Test from '../components/modes/Test'
import { EmptyState, btnPrimary } from '../components/ui'

export default function Study() {
  const { id = '', mode = '' } = useParams()
  const [data, setData] = useState<{ deck: Deck; cards: Card[] } | null | undefined>(undefined)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const deck = await db.decks.get(id)
      if (!deck) return alive && setData(null)
      const all = await db.cards.where('deckId').equals(id).sortBy('order')
      if (alive) setData({ deck, cards: all.filter((c) => c.term.trim() && c.definition.trim()) })
    })()
    return () => {
      alive = false
    }
  }, [id])

  if (data === undefined) return null
  if (data === null)
    return (
      <EmptyState title="Nie znaleziono zestawu">
        <Link to="/decks" className={btnPrimary}>
          Wróć do zestawów
        </Link>
      </EmptyState>
    )

  const { deck, cards } = data
  const backTo = `/decks/${deck.id}`
  switch (mode) {
    case 'flashcards':
      return <Flashcards cards={cards} decks={[deck]} title={deck.title} backTo={backTo} />
    case 'learn':
      return <Learn cards={cards} deck={deck} backTo={backTo} />
    case 'test':
      return <Test cards={cards} deck={deck} backTo={backTo} />
    case 'match':
      return <Match cards={cards} deck={deck} backTo={backTo} />
    default:
      return <Navigate to={backTo} replace />
  }
}
