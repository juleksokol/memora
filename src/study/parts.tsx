import { X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Card, Deck, Grade, Side } from '../db/types'
import { plainText } from '../lib/markdown'
import { clock, seconds } from '../lib/time'
import { t } from '../strings'
import { Button, cx, IconButton, Modal, Panel } from '../ui/base'
import { Rich } from '../ui/bits'
import { CardEditor } from '../ui/CardEditor'
import { AudioButton, CardImage, SpeakButton } from '../ui/media'
import type { StudyContext } from './context'
import { useElapsed } from './hooks'

export function StudyShell({ ctx, done, total, tools, time, children, footer, className }: { ctx: StudyContext; done: number; total: number; tools?: ReactNode; time?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string }) {
  const navigate = useNavigate()
  useEffect(() => {
    document.title = `${t.modes[ctx.mode]}, ${t.app}`
  }, [ctx.mode])
  return (
    <div className={cx('mx-auto flex h-dvh max-w-3xl flex-col px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]', className)}>
      <header className="flex items-center gap-1 py-1.5">
        <IconButton icon={X} label={t.study.exit} onClick={() => navigate(ctx.exitTo)} className="-ml-2" />
        <span className="flex-1 font-semibold tabular-nums">
          {t.study.progress(done, total)}
          {time && <span className="ml-3 font-normal text-muted">{time}</span>}
        </span>
        {tools}
      </header>
      <div role="progressbar" aria-label={t.study.progressLabel} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="mb-3 h-1.5 flex-none overflow-hidden rounded-full bg-sunken">
        <div className="h-full bg-accent" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
      {footer && <div className="flex-none pt-3">{footer}</div>}
    </div>
  )
}

export function Clock({ baseMs, since }: { baseMs: number; since: number }) {
  return <span aria-label={t.study.time}>{clock(baseMs + Math.min(60_000, useElapsed(since)))}</span>
}

const textSize = (text: string) => {
  const n = plainText(text).length
  return n <= 40 ? 'text-3xl sm:text-4xl' : n <= 140 ? 'text-2xl' : 'text-lg'
}

/** Treść jednej strony. Obrazek należy do definicji, nagranie do terminu, przykład i notatka do odpowiedzi. */
export function Face({ card, side, isAnswer }: { card: Card; side: Side; isAnswer: boolean }) {
  return (
    <div className="space-y-4 text-center font-card">
      {side === 'definition' && <CardImage id={card.imageId} className="max-h-[32dvh] rounded-lg" />}
      <Rich text={card[side]} className={cx('leading-snug', textSize(card[side]))} />
      {isAnswer && card.example.trim() && <Rich text={card.example} className="text-lg italic" />}
      {isAnswer && card.note.trim() && <Rich text={card.note} className="font-sans text-base text-muted" />}
    </div>
  )
}

export function FaceTools({ card, deck, side }: { card: Card; deck: Deck | undefined; side: Side }) {
  return (
    <span className="flex">
      {side === 'term' && <AudioButton id={card.audioId} />}
      <SpeakButton card={card} deck={deck} side={side} />
    </span>
  )
}

/** Kliknięcie w odnośnik lub przycisk na karcie nie może jej odwracać. */
export const isControl = (target: EventTarget) => target instanceof Element && target.closest('a, button') !== null

const GRADE_COLOR: Record<Grade, string> = {
  1: 'text-again shadow-[inset_0_0_0_2px_var(--again)]',
  2: 'text-hard shadow-[inset_0_0_0_2px_var(--hard)]',
  3: 'text-good shadow-[inset_0_0_0_2px_var(--good)]',
  4: 'text-easy shadow-[inset_0_0_0_2px_var(--easy)]',
}

export function GradeButtons({ days, enabled, onGrade, smallEasy }: { days: Record<Grade, number>; enabled: boolean; onGrade: (g: Grade) => void; smallEasy?: boolean }) {
  return (
    <div role="group" aria-label={t.study.gradeGroup} className={cx('grid gap-2', smallEasy ? 'grid-cols-[3fr_3fr_3fr_2fr]' : 'grid-cols-2 sm:grid-cols-4')}>
      {([1, 2, 3, 4] as const).map((g) => (
        <button
          key={g}
          type="button"
          disabled={!enabled}
          onClick={(e) => {
            // Bez tego spacja po kliknięciu myszą wciskałaby ten sam przycisk.
            e.currentTarget.blur()
            onGrade(g)
          }}
          className={cx('btn flex-col gap-0.5 bg-surface px-1', GRADE_COLOR[g], smallEasy ? 'min-h-20' : 'min-h-15', smallEasy && g === 4 && 'self-end text-sm !min-h-14')}
        >
          {t.grades[g]}
          <span className="text-xs font-normal text-muted">{t.study.returns(days[g])}</span>
        </button>
      ))}
    </div>
  )
}

export function EditDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  return (
    <Modal title={t.study.editTitle} onClose={onClose} wide>
      <CardEditor card={card} />
      <Button variant="primary" className="mt-2 w-full" onClick={onClose}>
        {t.common.close}
      </Button>
    </Modal>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  )
}

export function MissedList({ ctx, ids }: { ctx: StudyContext; ids: string[] }) {
  const [editing, setEditing] = useState<string | null>(null)
  const card = editing ? ctx.cards.get(editing) : undefined
  return (
    <>
      <ul className="divide-y divide-line">
        {ids.flatMap((id) => {
          const c = ctx.cards.get(id)
          if (!c) return []
          return [
            <li key={id} className="flex items-start gap-2 py-2">
              <div className="min-w-0 flex-1 font-card">
                <Rich text={c.term} className="font-semibold" />
                <Rich text={c.definition} />
              </div>
              <Button variant="quiet" onClick={() => setEditing(id)} aria-label={`${t.common.edit}: ${plainText(c.term)}`}>
                {t.common.edit}
              </Button>
            </li>,
          ]
        })}
      </ul>
      {card && <EditDialog card={card} onClose={() => setEditing(null)} />}
    </>
  )
}

interface SummaryProps {
  ctx: StudyContext
  cards: number
  answers: number
  /** null = przegląd bez ocen. */
  correct: number | null
  durationMs: number
  missed: string[]
  restart: (ids?: string[]) => void
  onUndo?: () => void
}

export function Summary({ ctx, cards, answers, correct, durationMs, missed, restart, onUndo }: SummaryProps) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="mb-5">{t.study.summary}</h1>
      <Panel>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label={t.study.sumCards} value={String(cards)} />
          <Stat label={t.study.sumTime} value={clock(durationMs)} />
          <Stat label={t.study.sumAverage} value={seconds(cards ? durationMs / cards : 0)} />
          {correct !== null && <Stat label={t.study.sumAccuracy} value={`${answers ? Math.round((correct / answers) * 100) : 0}%`} />}
        </dl>
      </Panel>
      {correct !== null && (
        <Panel className="mt-4">
          <h2 className="mb-1">{t.study.missed}</h2>
          {missed.length ? <MissedList ctx={ctx} ids={missed} /> : <p>{t.study.noMissed}</p>}
        </Panel>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        {missed.length > 0 && (
          <Button variant="primary" onClick={() => restart(missed)}>
            {t.study.repeatMissed}
          </Button>
        )}
        <Button onClick={() => restart()}>{t.study.another}</Button>
        <Link to={ctx.exitTo} className="btn btn-plain">
          {ctx.deckId ? t.study.toDeck : t.study.toHome}
        </Link>
        {onUndo && (
          <Button variant="quiet" onClick={onUndo}>
            {t.study.undo}
          </Button>
        )}
      </div>
    </main>
  )
}

