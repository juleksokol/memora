import { Pencil, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Grade } from '../db/types'
import { opposite } from '../lib/questions'
import { gradeStep, startSession, undoStep } from '../lib/session'
import { stopSpeaking } from '../lib/tts'
import { t } from '../strings'
import { Button, cx, IconButton } from '../ui/base'
import { DividerTab } from '../ui/bits'
import { preload, speakSide } from '../ui/media'
import type { RunnerProps } from './context'
import { useKeys, useWakeLock } from './hooks'
import { EditDialog, Face, FaceTools, GradeButtons, isControl, StudyShell, Summary } from './parts'
import { useGradedSession } from './useGradedSession'

export const KEY_GRADES: Partial<Record<string, Grade>> = { '1': 1, '2': 2, '3': 3, '4': 4, ArrowLeft: 1, ArrowRight: 3 }

export function Cards({ ctx, start, restart }: RunnerProps) {
  const s = useGradedSession({
    ctx,
    saved: start.saved,
    initial: () => ({ session: startSession(start.ids) }),
    undoState: (x) => ({ session: undoStep(x.session) }),
  })
  const [flipped, setFlipped] = useState(false)
  const [seen, setSeen] = useState(false)
  const [editing, setEditing] = useState(false)
  useWakeLock()
  const { card } = s
  const { session } = s.state
  const deck = card && ctx.decks.get(card.deckId)
  const prompt = ctx.options.direction

  const flip = () => {
    setFlipped(!flipped)
    setSeen(true)
  }
  const cover = () => {
    setFlipped(false)
    setSeen(false)
  }
  const grade = (g: Grade) => {
    if (!seen) return
    s.grade(g, (x) => ({ session: gradeStep(x.session, g) }))
    cover()
  }
  const undo = () => {
    s.undo()
    cover()
  }
  useKeys((key) => {
    if (key.toLowerCase() === 'z') {
      undo()
      return true
    }
    if (s.finished) return false
    if (key === ' ') {
      flip()
      return true
    }
    const g = KEY_GRADES[key]
    if (g) grade(g)
    return g !== undefined
  })

  const cardId = card?.id
  const step = session.answers
  useEffect(() => {
    if (ctx.options.tts && card) void speakSide(card, deck, flipped ? opposite(prompt) : prompt)
    return stopSpeaking
    // Czytamy tylko przy zmianie karty lub strony, nie przy każdej edycji treści.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, step, flipped])
  useEffect(() => void preload(session.queue.slice(1, 4).map((id) => ctx.cards.get(id))), [session.queue, ctx.cards])

  if (s.finished || !card) {
    return <Summary ctx={ctx} cards={session.total} answers={session.answers} correct={session.correct} durationMs={s.durationMs} missed={session.missed} restart={restart} {...(s.canUndo && { onUndo: undo })} />
  }
  const face = (side: 'front' | 'back') => {
    const shown = side === 'front' ? prompt : opposite(prompt)
    const visible = (side === 'back') === flipped
    return (
      <div data-side={side} inert={!visible} className="flip-face flex flex-col rounded-xl bg-surface shadow-[0_0_0_1px_var(--line)]">
        <div className="flex min-h-11 items-center justify-between pl-4 text-sm font-semibold text-muted">
          {t.sides[shown]}
          <FaceTools card={card} deck={deck} side={shown} />
        </div>
        <div className="flex min-h-0 flex-1 overflow-y-auto px-5 pb-8">
          <div className="m-auto w-full min-w-0">
            <Face card={card} side={shown} isAnswer={side === 'back'} />
          </div>
        </div>
      </div>
    )
  }
  return (
    <StudyShell
      ctx={ctx}
      done={session.total - session.queue.length}
      total={session.total}
      tools={
        <>
          <IconButton icon={Undo2} label={t.study.undo} disabled={!s.canUndo} onClick={undo} />
          <IconButton icon={Pencil} label={t.study.edit} onClick={() => setEditing(true)} />
        </>
      }
      footer={
        <>
          {seen ? (
            <GradeButtons days={s.preview()} enabled onGrade={grade} />
          ) : (
            <Button variant="primary" className="min-h-15 w-full max-sm:min-h-32" onClick={flip}>
              {t.study.flip}
            </Button>
          )}
          <p className="mt-2 hidden text-center text-sm text-muted md:block">{t.study.keysCards}</p>
        </>
      }
    >
      <div className="flex min-h-64 flex-1 flex-col pb-1">
        <div className="px-px">
          <DividerTab subject={undefined}>{deck?.title}</DividerTab>
        </div>
        <div className="flip-scene min-h-0 flex-1">
          {/* Klucz usuwa animację powrotu: nowa karta od razu leży przodem. */}
          <div key={`${card.id}-${step}`} data-flipped={flipped} data-testid="card" className={cx('flip-card h-full cursor-pointer')} onClick={(e) => !isControl(e.target) && flip()}>
            {face('front')}
            {face('back')}
          </div>
        </div>
      </div>
      {editing && <EditDialog card={card} onClose={() => setEditing(false)} />}
    </StudyShell>
  )
}
