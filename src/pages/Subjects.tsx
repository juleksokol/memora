import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { createSubject, deleteSubject, duplicateSubject, updateSubject } from '../lib/db'
import { useLibrary } from '../lib/hooks'
import { deckMastery } from '../lib/stats'
import { SUBJECT_COLORS, type Subject } from '../lib/types'
import { EmptyState, Label, Mastery, Modal, PageTitle, btnGhost, btnIcon, btnPrimary, field } from '../components/ui'

function SubjectForm({ subject, onClose }: { subject?: Subject; onClose: () => void }) {
  const [name, setName] = useState(subject?.name ?? '')
  const [color, setColor] = useState(subject?.color ?? SUBJECT_COLORS[0])
  return (
    <Modal title={subject ? 'Edytuj przedmiot' : 'Nowy przedmiot'} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!name.trim()) return
          if (subject) await updateSubject(subject.id, { name: name.trim(), color })
          else await createSubject(name.trim(), color)
          onClose()
        }}
      >
        <Label text="Nazwa">
          <input className={field} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="np. Angielski, Anatomia" />
        </Label>
        <div>
          <span className="mb-1 block text-xs font-medium text-muted">Kolor</span>
          <div className="flex gap-2">
            {SUBJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Kolor ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={`h-8 w-8 rounded-full ${color === c ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''}`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>
            Anuluj
          </button>
          <button type="submit" className={btnPrimary}>
            Zapisz przedmiot
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function Subjects() {
  const { subjects, decks, byDeck } = useLibrary()
  const [edit, setEdit] = useState<Subject | 'new' | null>(null)

  return (
    <div>
      <PageTitle
        right={
          <button className={btnPrimary} onClick={() => setEdit('new')}>
            <Plus size={16} />
            Nowy przedmiot
          </button>
        }
      >
        Przedmioty i dziedziny
      </PageTitle>

      {subjects.length === 0 ? (
        <EmptyState title="Dodaj pierwszy przedmiot, np. Angielski albo Anatomia">
          <button className={btnPrimary} onClick={() => setEdit('new')}>
            Nowy przedmiot
          </button>
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {subjects.map((s) => {
            const sd = decks.filter((d) => d.subjectId === s.id)
            const sc = sd.flatMap((d) => byDeck.get(d.id) ?? [])
            return (
              <li key={s.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 rounded-full" style={{ background: s.color }} />
                  <Link to={`/decks?subject=${s.id}`} className="flex-1 truncate font-medium hover:underline">
                    {s.name}
                  </Link>
                  <button className={btnIcon} aria-label="Edytuj" onClick={() => setEdit(s)}>
                    <Pencil size={16} />
                  </button>
                  <button className={btnIcon} aria-label="Duplikuj" onClick={() => void duplicateSubject(s.id)}>
                    <Copy size={16} />
                  </button>
                  <button
                    className={`${btnIcon} hover:text-bad`}
                    aria-label="Usuń"
                    onClick={() => {
                      if (confirm(`Usunąć przedmiot „${s.name}”? Jego zestawy zostaną zachowane, ale bez przedmiotu.`)) void deleteSubject(s.id)
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {sd.length} zestawów · {sc.length} kart
                </p>
                <Mastery value={deckMastery(sc)} className="mt-2" />
              </li>
            )
          })}
        </ul>
      )}
      {edit && <SubjectForm subject={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
