import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, Copy, Download, GripVertical, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { noMastery, percent, useOverview } from '../db/hooks'
import { addCard, deleteCard, moveCard, removeBlankCards } from '../db/repo'
import type { Card, StudyMode } from '../db/types'
import { t } from '../strings'
import { Button, cx, IconButton, Loading, PageHeader } from '../ui/base'
import { DividerTab, MasteryBar, Rich } from '../ui/bits'
import { CardEditor } from '../ui/CardEditor'
import { askDeleteDeck, askResetDeck, copyDeck } from '../ui/deckActions'
import { ExportDialog } from '../ui/ExportDialog'
import { confirmDelete, toastUndo } from '../ui/feedback'
import { DeckForm } from '../ui/forms'
import { Menu } from '../ui/Menu'

const PAGE = 50
const MODES: StudyMode[] = ['cards', 'turbo', 'learn', 'test', 'match']

function CardRow({ card, index, count, focus, onMove }: { card: Card; index: number; count: number; focus: boolean; onMove: (to: number) => void }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: card.id })
  useEffect(() => {
    if (focus) document.getElementById(`karta-${card.id}`)?.scrollIntoView({ block: 'center' })
  }, [focus, card.id])

  const remove = async () => {
    const blank = !(card.term + card.definition + card.example + card.note).trim() && !card.imageId && !card.audioId
    if (!blank && !(await confirmDelete(t.editor.deleteTitle, t.editor.deleteBody))) return
    toastUndo(t.editor.deleted, await deleteCard(card.id))
  }
  return (
    <li
      ref={setNodeRef}
      id={`karta-${card.id}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cx('relative rounded-xl bg-surface p-3 sm:p-4', isDragging && 'z-10 shadow-xl')}
    >
      <div className="mb-1 flex items-center">
        <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t.editor.drag} title={t.editor.drag} className="btn btn-quiet btn-icon -ml-2 cursor-grab touch-none text-muted">
          <GripVertical size={20} aria-hidden />
        </button>
        <span className="flex-1 text-sm font-semibold text-muted">{index + 1}</span>
        <IconButton icon={ArrowUp} label={t.editor.up} disabled={index === 0} onClick={() => onMove(index - 1)} />
        <IconButton icon={ArrowDown} label={t.editor.down} disabled={index === count - 1} onClick={() => onMove(index + 1)} />
        <IconButton icon={Trash2} label={t.editor.deleteCard} onClick={remove} />
      </div>
      <CardEditor card={card} autoFocus={focus} />
    </li>
  )
}

function CardList({ deckId, cards, wanted }: { deckId: string; cards: Card[]; wanted: string | null }) {
  const [focusId, setFocusId] = useState(wanted)
  const [shown, setShown] = useState(PAGE)
  // Nowa kolejność jest widoczna od razu, zanim baza potwierdzi zapis.
  const [move, setMove] = useState<{ base: Card[]; from: number; to: number } | null>(null)
  const list = move?.base === cards ? arrayMove(cards, move.from, move.to) : cards
  const focusIndex = focusId ? list.findIndex((c) => c.id === focusId) : -1
  const visible = list.slice(0, Math.max(shown, focusIndex + 1))
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  useEffect(() => () => void removeBlankCards(deckId), [deckId])

  const add = async () => setFocusId((await addCard(deckId)).id)
  const moveTo = (id: string, to: number) => {
    const from = list.findIndex((c) => c.id === id)
    if (from < 0 || to < 0 || from === to) return
    setMove({ base: cards, from: cards.findIndex((c) => c.id === id), to })
    void moveCard(deckId, id, to)
  }
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over) moveTo(String(active.id), list.findIndex((c) => c.id === over.id))
  }
  return (
    <section
      aria-labelledby="karty"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.repeat) {
          e.preventDefault()
          void add()
        }
      }}
    >
      <h2 id="karty" className="mt-8 mb-3">
        {t.decks.cardsHeading}
      </h2>
      {cards.length === 0 && <p className="mb-4 text-muted">{t.editor.empty}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={visible.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          <ol className="space-y-3">
            {visible.map((c, i) => (
              <CardRow key={c.id} card={c} index={i} count={list.length} focus={c.id === focusId} onMove={(to) => moveTo(c.id, to)} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {visible.length < list.length && (
        <Button className="mt-4 w-full" onClick={() => setShown(visible.length + PAGE)}>
          {t.editor.showMore(Math.min(PAGE, list.length - visible.length))}
        </Button>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="primary" icon={Plus} onClick={add}>
          {t.editor.add}
        </Button>
        <span className="hidden text-sm text-muted md:inline">{t.editor.addHint}</span>
      </div>
    </section>
  )
}

export function DeckPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const data = useOverview()
  const [dialog, setDialog] = useState<'edit' | 'export' | null>(null)
  if (!data) return <Loading />
  const deck = data.decks.find((d) => d.id === id)
  if (!deck) {
    return (
      <>
        <p className="mb-4">{t.decks.notFound}</p>
        <Link to="/zestawy" className="btn btn-primary">
          {t.decks.toList}
        </Link>
      </>
    )
  }
  const cards = data.cards.filter((c) => c.deckId === id).sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
  const m = data.byDeck.get(id) ?? noMastery
  return (
    <>
      <div className="mb-2">
        <DividerTab subject={data.subjects.find((s) => s.id === deck.subjectId)} />
      </div>
      <PageHeader title={deck.title}>
        <Menu
          items={[
            { label: t.decks.editTitle, icon: Pencil, onSelect: () => setDialog('edit') },
            { label: t.decks.importInto, icon: Upload, onSelect: () => navigate(`/import?zestaw=${id}`) },
            { label: t.decks.export, icon: Download, onSelect: () => setDialog('export') },
            { label: t.common.duplicate, icon: Copy, onSelect: () => copyDeck(deck) },
            { label: t.decks.reset, icon: RotateCcw, onSelect: () => askResetDeck(deck) },
            { label: t.common.delete, icon: Trash2, danger: true, onSelect: async () => (await askDeleteDeck(deck)) && navigate('/zestawy') },
          ]}
        />
      </PageHeader>
      {deck.description && <Rich text={deck.description} className="-mt-3 mb-4 text-muted" />}
      <MasteryBar m={m} />
      <p className="mt-2 text-sm text-muted">
        {t.cards(m.total)}, {t.common.mastered(percent(m))}
        {m.due > 0 && <strong className="text-accent">, {t.decks.due(m.due)}</strong>}
      </p>
      {m.total > 0 && (
        <nav aria-label={t.decks.learnHeading} className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {MODES.map((mode, i) => (
            <Link key={mode} to={`/ucz/${mode}?zestaw=${id}`} title={t.modeHints[mode]} className={cx('btn', i === 0 ? 'btn-primary max-sm:col-span-2' : 'btn-plain')}>
              {t.modes[mode]}
            </Link>
          ))}
        </nav>
      )}
      <CardList key={id} deckId={id} cards={cards} wanted={params.get('karta')} />
      {dialog === 'edit' && <DeckForm deck={deck} subjects={data.subjects} onClose={() => setDialog(null)} />}
      {dialog === 'export' && <ExportDialog deck={deck} subject={data.subjects.find((s) => s.id === deck.subjectId)} cards={cards} onClose={() => setDialog(null)} />}
    </>
  )
}
