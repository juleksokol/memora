import { Copy, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { percent, sumMastery, useOverview } from '../db/hooks'
import { deleteSubject, duplicateSubject } from '../db/repo'
import type { Subject } from '../db/types'
import { t } from '../strings'
import { Button, Loading, PageHeader } from '../ui/base'
import { DividerTab, MasteryBar } from '../ui/bits'
import { choose, toast, toastUndo } from '../ui/feedback'
import { SubjectForm } from '../ui/forms'
import { Menu } from '../ui/Menu'

export function Subjects() {
  const data = useOverview()
  const navigate = useNavigate()
  const [form, setForm] = useState<{ subject?: Subject } | null>(null)
  if (!data) return <Loading />

  const remove = async (s: Subject, deckCount: number) => {
    const options = deckCount
      ? [
          { label: t.subjects.moveDecks, value: 'move' },
          { label: t.subjects.deleteDecks, value: 'delete', danger: true },
        ]
      : [{ label: t.common.delete, value: 'move', danger: true }]
    const answer = await choose({ title: t.subjects.deleteTitle(s.name), body: t.subjects.deleteBody(deckCount), options })
    if (answer) toastUndo(t.subjects.deleted, await deleteSubject(s.id, answer === 'delete'))
  }
  return (
    <>
      <PageHeader title={t.subjects.title}>
        <Button variant="primary" icon={Plus} onClick={() => setForm({})}>
          {t.subjects.add}
        </Button>
      </PageHeader>
      {data.subjects.length === 0 && <p className="text-muted">{t.subjects.empty}</p>}
      <ul className="grid gap-4 sm:grid-cols-2">
        {data.subjects.map((s) => {
          const decks = data.decks.filter((d) => d.subjectId === s.id)
          const m = sumMastery(decks.map((d) => data.byDeck.get(d.id)))
          const list = `/zestawy?przedmiot=${s.id}`
          return (
            <li key={s.id} className="min-w-0">
              <DividerTab subject={s}>{t.subjects.deckCount(decks.length)}</DividerTab>
              <div className="rounded-xl rounded-tl-none bg-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 pt-2">
                    <Link to={list} className="hover:underline">
                      {s.name}
                    </Link>
                  </h2>
                  <Menu
                    items={[
                      { label: t.subjects.show, icon: FolderOpen, onSelect: () => navigate(list) },
                      { label: t.common.edit, icon: Pencil, onSelect: () => setForm({ subject: s }) },
                      { label: t.common.duplicate, icon: Copy, onSelect: () => duplicateSubject(s.id).then(() => toast(t.subjects.duplicated)) },
                      { label: t.common.delete, icon: Trash2, danger: true, onSelect: () => remove(s, decks.length) },
                    ]}
                  />
                </div>
                <MasteryBar m={m} className="mt-3" />
                <p className="mt-2 text-sm text-muted">
                  {t.cards(m.total)}, {t.common.mastered(percent(m))}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
      {form && <SubjectForm {...form} onClose={() => setForm(null)} />}
    </>
  )
}
