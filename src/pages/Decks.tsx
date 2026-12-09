import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Copy, Plus, Search, Trash2 } from 'lucide-react'
import { createDeck, deleteDeck, duplicateDeck } from '../lib/db'
import { useLibrary } from '../lib/hooks'
import { deckMastery } from '../lib/stats'
import DeckForm from '../components/DeckForm'
import { EmptyState, Mastery, PageTitle, btnIcon, btnPrimary, field } from '../components/ui'

export default function Decks() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { subjects, decks, byDeck } = useLibrary()
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const subjectFilter = params.get('subject') ?? ''

  const list = decks
    .filter((d) => !subjectFilter || (subjectFilter === 'none' ? d.subjectId === null : d.subjectId === subjectFilter))
    .filter((d) => !query.trim() || d.title.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.updatedAt - a.updatedAt)

  return (
    <div>
      <PageTitle
        right={
          <button className={btnPrimary} onClick={() => setCreating(true)}>
            <Plus size={16} />
            Nowy zestaw
          </button>
        }
      >
        Zestawy fiszek
      </PageTitle>

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search size={16} className="absolute left-3 top-2.5 text-muted" />
          <input className={`${field} pl-9`} placeholder="Szukaj zestawu" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select
          className={`${field} w-auto`}
          value={subjectFilter}
          onChange={(e) => (e.target.value ? setParams({ subject: e.target.value }) : setParams({}))}
          aria-label="Filtruj po przedmiocie"
        >
          <option value="">Wszystkie przedmioty</option>
          <option value="none">Bez przedmiotu</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {list.length === 0 ? (
        <EmptyState title={decks.length ? 'Brak zestawów dla tych filtrów' : 'Nie masz jeszcze żadnego zestawu'}>
          <button className={btnPrimary} onClick={() => setCreating(true)}>
            Nowy zestaw
          </button>
          <Link to="/import" className="self-center text-primary hover:underline">
            albo zaimportuj listę z AI
          </Link>
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.map((d) => {
            const cards = byDeck.get(d.id) ?? []
            const s = subjects.find((x) => x.id === d.subjectId)
            return (
              <li key={d.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <Link to={`/decks/${d.id}`} className="block truncate font-medium hover:underline">
                      {d.title}
                    </Link>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                      {s && <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />}
                      {s?.name ?? 'Bez przedmiotu'} · {cards.length} kart
                    </p>
                  </div>
                  <button className={btnIcon} aria-label="Duplikuj" onClick={() => void duplicateDeck(d.id)}>
                    <Copy size={16} />
                  </button>
                  <button
                    className={`${btnIcon} hover:text-bad`}
                    aria-label="Usuń"
                    onClick={() => confirm(`Usunąć zestaw „${d.title}” razem z kartami?`) && void deleteDeck(d.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <Mastery value={deckMastery(cards)} className="mt-3" />
              </li>
            )
          })}
        </ul>
      )}

      {creating && (
        <DeckForm
          subjects={subjects}
          initialSubjectId={subjectFilter && subjectFilter !== 'none' ? subjectFilter : null}
          onClose={() => setCreating(false)}
          onSave={async (v) => {
            const d = await createDeck(v)
            nav(`/decks/${d.id}`)
          }}
        />
      )}
    </div>
  )
}
