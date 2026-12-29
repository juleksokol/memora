import { Copy, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { noMastery, percent, useOverview } from '../db/hooks'
import type { Deck } from '../db/types'
import { fold } from '../lib/answer'
import { t } from '../strings'
import { Button, Loading, PageHeader } from '../ui/base'
import { DividerTab, MasteryBar } from '../ui/bits'
import { askDeleteDeck, askResetDeck, copyDeck } from '../ui/deckActions'
import { DeckForm } from '../ui/forms'
import { Menu } from '../ui/Menu'

export function Decks() {
  const data = useOverview()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<{ deck?: Deck } | null>(null)
  if (!data) return <Loading />

  const filter = params.get('przedmiot') ?? ''
  const subjectOf = new Map(data.subjects.map((s) => [s.id, s]))
  const q = fold(query)
  const decks = data.decks.filter((d) => {
    const subject = d.subjectId && subjectOf.has(d.subjectId) ? d.subjectId : 'brak'
    return (!filter || subject === filter) && fold(d.title).includes(q)
  })
  return (
    <>
      <PageHeader title={t.decks.title}>
        <Button variant="primary" icon={Plus} onClick={() => setForm({})}>
          {t.decks.add}
        </Button>
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <input type="search" className="field" aria-label={t.decks.search} placeholder={t.decks.search} value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="field" aria-label={t.decks.filter} value={filter} onChange={(e) => setParams(e.target.value ? { przedmiot: e.target.value } : {}, { replace: true })}>
          <option value="">{t.decks.allSubjects}</option>
          <option value="brak">{t.common.noSubject}</option>
          {data.subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      {decks.length === 0 && <p className="text-muted">{data.decks.length ? t.decks.noMatch : t.decks.empty}</p>}
      <ul className="space-y-4">
        {decks.map((d) => {
          const m = data.byDeck.get(d.id) ?? noMastery
          return (
            <li key={d.id}>
              <DividerTab subject={subjectOf.get(d.subjectId ?? '')} />
              <div className="flex items-start gap-2 rounded-xl rounded-tl-none bg-surface p-4">
                <Link to={`/zestawy/${d.id}`} className="group min-w-0 flex-1">
                  <h2 className="group-hover:underline">{d.title}</h2>
                  <p className="mt-1 text-sm text-muted">
                    {t.cards(m.total)}, {t.common.mastered(percent(m))}
                    {m.due > 0 && <strong className="text-accent">, {t.decks.due(m.due)}</strong>}
                  </p>
                  <MasteryBar m={m} className="mt-3" />
                </Link>
                <Menu
                  items={[
                    { label: t.common.edit, icon: Pencil, onSelect: () => setForm({ deck: d }) },
                    { label: t.common.duplicate, icon: Copy, onSelect: () => copyDeck(d) },
                    { label: t.decks.reset, icon: RotateCcw, onSelect: () => askResetDeck(d) },
                    { label: t.common.delete, icon: Trash2, danger: true, onSelect: () => askDeleteDeck(d) },
                  ]}
                />
              </div>
            </li>
          )
        })}
      </ul>
      {form && (
        <DeckForm {...form} subjects={data.subjects} subjectId={subjectOf.has(filter) ? filter : null} onClose={() => setForm(null)} onCreated={(d) => navigate(`/zestawy/${d.id}`)} />
      )}
    </>
  )
}
