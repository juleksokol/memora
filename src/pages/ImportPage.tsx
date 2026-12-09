import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { addCards, createDeck, createSubject } from '../lib/db'
import { useLibrary } from '../lib/hooks'
import { norm } from '../lib/questions'
import { SUBJECT_COLORS } from '../lib/types'
import ImportPanel from '../components/ImportPanel'
import { Label, PageTitle, field } from '../components/ui'

export default function ImportPage() {
  const nav = useNavigate()
  const { subjects, decks, byDeck } = useLibrary()
  const [target, setTarget] = useState<'new' | 'existing'>('new')
  const [title, setTitle] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [newSubject, setNewSubject] = useState('')
  const [deckId, setDeckId] = useState('')

  const existingTerms = useMemo(
    () => (target === 'existing' && deckId ? new Set((byDeck.get(deckId) ?? []).map((c) => norm(c.term))) : undefined),
    [target, deckId, byDeck],
  )

  return (
    <div>
      <PageTitle>Szybki import z AI</PageTitle>
      <ImportPanel
        existingTerms={existingTerms}
        submitLabel={target === 'new' ? 'Utwórz zestaw' : 'Dodaj do zestawu'}
        disabled={target === 'existing' && !deckId}
        onImport={async (rows) => {
          if (target === 'existing') {
            await addCards(deckId, rows)
            nav(`/decks/${deckId}`)
            return
          }
          let sid: string | null = subjectId || null
          if (!sid && newSubject.trim()) {
            sid = (await createSubject(newSubject.trim(), SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length])).id
          }
          const d = await createDeck({ title: title.trim() || 'Zaimportowany zestaw', subjectId: sid })
          await addCards(d.id, rows)
          nav(`/decks/${d.id}`)
        }}
      >
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
          <h3 className="text-sm">4. Gdzie zapisać?</h3>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" checked={target === 'new'} onChange={() => setTarget('new')} />
              Nowy zestaw
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" checked={target === 'existing'} onChange={() => setTarget('existing')} disabled={decks.length === 0} />
              Istniejący zestaw
            </label>
          </div>
          {target === 'new' ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <Label text="Tytuł zestawu">
                <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="np. Czasowniki frazowe" />
              </Label>
              <Label text="Przedmiot">
                <select className={field} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                  <option value="">Bez przedmiotu</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Label>
              <Label text="…albo nowy przedmiot">
                <input className={field} value={newSubject} disabled={Boolean(subjectId)} onChange={(e) => setNewSubject(e.target.value)} />
              </Label>
            </div>
          ) : (
            <Label text="Zestaw" className="max-w-sm">
              <select className={field} value={deckId} onChange={(e) => setDeckId(e.target.value)}>
                <option value="">Wybierz zestaw…</option>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </Label>
          )}
        </section>
      </ImportPanel>
    </div>
  )
}
