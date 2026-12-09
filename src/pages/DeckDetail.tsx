import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Copy, Plus, RotateCcw, Settings2, Trash2 } from 'lucide-react'
import { addCards, db, deleteCard, deleteDeck, duplicateDeck, newCard, reorderCards, resetDeckProgress, updateDeck } from '../lib/db'
import { deckMastery } from '../lib/stats'
import { norm } from '../lib/questions'
import CardRow from '../components/CardEditor'
import DeckForm from '../components/DeckForm'
import ExportPanel from '../components/ExportPanel'
import ImportPanel from '../components/ImportPanel'
import { EmptyState, Mastery, btnDanger, btnGhost, btnPrimary } from '../components/ui'

type Tab = 'cards' | 'import' | 'export'

export default function DeckDetail() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const deck = useLiveQuery(async () => (await db.decks.get(id)) ?? null, [id])
  const cards = useLiveQuery(() => db.cards.where('deckId').equals(id).sortBy('order'), [id])
  const subjects = useLiveQuery(() => db.subjects.toArray(), []) ?? []
  const [tab, setTab] = useState<Tab>('cards')
  const [editing, setEditing] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(null)
  const dragId = useRef<string | null>(null)
  const existingTerms = useMemo(() => new Set((cards ?? []).map((c) => norm(c.term))), [cards])

  if (deck === undefined || cards === undefined) return null
  if (deck === null)
    return (
      <EmptyState title="Nie znaleziono zestawu">
        <Link to="/decks" className={btnPrimary}>
          Wróć do zestawów
        </Link>
      </EmptyState>
    )

  const subject = subjects.find((s) => s.id === deck.subjectId)
  const complete = cards.filter((c) => c.term.trim() && c.definition.trim()).length
  const modes = [
    { mode: 'flashcards', label: 'Fiszki', min: 1 },
    { mode: 'learn', label: 'Nauka', min: 1 },
    { mode: 'test', label: 'Test', min: 1 },
    { mode: 'match', label: 'Dopasowanie', min: 2 },
  ]

  async function move(cardId: string, dir: -1 | 1) {
    const ids = cards!.map((c) => c.id)
    const i = ids.indexOf(cardId)
    const j = i + dir
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    await reorderCards(ids)
  }

  async function dropOn(targetId: string) {
    const from = dragId.current
    dragId.current = null
    if (!from || from === targetId) return
    const ids = cards!.map((c) => c.id).filter((x) => x !== from)
    ids.splice(ids.indexOf(targetId), 0, from)
    await reorderCards(ids)
  }

  async function addEmpty() {
    const c = newCard(deck!.id, cards!.reduce((m, x) => Math.max(m, x.order), -1) + 1)
    await db.cards.add(c)
    setFocusId(c.id)
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to={subject ? `/decks?subject=${subject.id}` : '/decks'} className="text-sm text-muted hover:underline">
          ← {subject?.name ?? 'Zestawy'}
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl">{deck.title}</h1>
            {deck.description && <p className="mt-1 max-w-prose text-sm text-muted">{deck.description}</p>}
          </div>
          <div className="flex gap-2">
            <button className={btnGhost} onClick={() => setEditing(true)}>
              <Settings2 size={16} />
              Ustawienia
            </button>
            <button
              className={btnGhost}
              onClick={async () => {
                const copy = await duplicateDeck(deck.id)
                if (copy) nav(`/decks/${copy.id}`)
              }}
            >
              <Copy size={16} />
              Duplikuj
            </button>
          </div>
        </div>
        <Mastery value={deckMastery(cards)} className="mt-3 max-w-sm" />
      </div>

      <div className="flex flex-wrap gap-2">
        {modes.map((m) =>
          complete >= m.min ? (
            <Link key={m.mode} to={`/study/${deck.id}/${m.mode}`} className={btnPrimary}>
              {m.label}
            </Link>
          ) : (
            <span key={m.mode} className={`${btnPrimary} opacity-40`} aria-disabled>
              {m.label}
            </span>
          ),
        )}
      </div>

      <div className="flex gap-1 border-b border-line text-sm" role="tablist">
        {(
          [
            ['cards', `Karty (${cards.length})`],
            ['import', 'Import'],
            ['export', 'Eksport'],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-4 py-2 font-medium ${tab === t ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'cards' && (
        <div className="space-y-3">
          {cards.length === 0 && (
            <EmptyState title="Ten zestaw jest pusty">
              <button className={btnPrimary} onClick={addEmpty}>
                Dodaj pierwszą kartę
              </button>
              <button className={btnGhost} onClick={() => setTab('import')}>
                Zaimportuj listę
              </button>
            </EmptyState>
          )}
          {cards.map((c, i) => (
            <CardRow
              key={c.id}
              card={c}
              index={i}
              total={cards.length}
              autoFocus={c.id === focusId}
              onMove={(d) => void move(c.id, d)}
              onDelete={() => void deleteCard(c.id)}
              onDragStart={() => (dragId.current = c.id)}
              onDropOn={() => void dropOn(c.id)}
            />
          ))}
          {cards.length > 0 && (
            <button className={btnGhost} onClick={addEmpty}>
              <Plus size={16} />
              Dodaj kartę
            </button>
          )}
        </div>
      )}

      {tab === 'import' && (
        <ImportPanel
          existingTerms={existingTerms}
          submitLabel="Dodaj do zestawu"
          onImport={async (rows) => {
            await addCards(deck.id, rows)
            setTab('cards')
          }}
        />
      )}

      {tab === 'export' && <ExportPanel deck={deck} cards={cards} />}

      <div className="flex flex-wrap gap-2 border-t border-line pt-5">
        <button
          className={btnGhost}
          onClick={() => confirm('Zresetować postęp nauki wszystkich kart w tym zestawie?') && void resetDeckProgress(deck.id)}
        >
          <RotateCcw size={16} />
          Resetuj postęp
        </button>
        <button
          className={btnDanger}
          onClick={async () => {
            if (!confirm(`Usunąć zestaw „${deck.title}” razem z kartami?`)) return
            await deleteDeck(deck.id)
            nav('/decks')
          }}
        >
          <Trash2 size={16} />
          Usuń zestaw
        </button>
      </div>

      {editing && (
        <DeckForm
          deck={deck}
          subjects={subjects}
          onClose={() => setEditing(false)}
          onSave={async (v) => {
            await updateDeck(deck.id, v)
            setEditing(false)
          }}
        />
      )}
    </div>
  )
}
