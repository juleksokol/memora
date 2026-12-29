import { useDeferredValue, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAllCards, useDecks, useSubjects } from '../db/hooks'
import { fold } from '../lib/answer'
import { plainText } from '../lib/markdown'
import { t } from '../strings'
import { Loading, PageHeader } from '../ui/base'
import { DividerTab } from '../ui/bits'

const LIMIT = 100

export function Search() {
  const cards = useAllCards()
  const decks = useDecks()
  const subjects = useSubjects()
  const [query, setQuery] = useState('')
  const q = fold(useDeferredValue(query))
  const index = useMemo(
    () => cards?.map((c) => ({ card: c, term: plainText(c.term), definition: plainText(c.definition) })).map((x) => ({ ...x, text: fold(`${x.term}\n${x.definition}`) })),
    [cards],
  )
  if (!index || !decks || !subjects) return <Loading />
  const deckOf = new Map(decks.map((d) => [d.id, d]))
  const found = q.length < 2 ? [] : index.filter((x) => x.text.includes(q) && deckOf.has(x.card.deckId))
  return (
    <>
      <PageHeader title={t.search.title} />
      <input type="search" className="field text-lg" aria-label={t.search.label} placeholder={t.search.label} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      <p role="status" className="mt-3 mb-4 text-muted">
        {q.length < 2 ? t.search.hint : found.length ? t.search.found(found.length, LIMIT) : t.search.none}
      </p>
      <ul className="space-y-3">
        {found.slice(0, LIMIT).map(({ card, term, definition }) => {
          const deck = deckOf.get(card.deckId)!
          return (
            <li key={card.id}>
              <Link to={`/zestawy/${deck.id}?karta=${card.id}`} className="block rounded-xl bg-surface p-4 hover:bg-sunken">
                <span className="block font-card text-lg font-semibold">{term}</span>
                <span className="line-clamp-2 font-card">{definition}</span>
                <span className="mt-2 block">
                  <DividerTab subject={subjects.find((s) => s.id === deck.subjectId)}>{deck.title}</DividerTab>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </>
  )
}
