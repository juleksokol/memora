import { Maximize, Minimize, Pause, Pencil, Play, SkipBack, SkipForward, SlidersHorizontal, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { addSession, clearResume, saveResume } from '../db/repo'
import { updateSettings } from '../db/settings'
import type { Card, Grade, Side } from '../db/types'
import { opposite } from '../lib/questions'
import { gradeStep, startSession, undoStep } from '../lib/session'
import { stopSpeaking } from '../lib/tts'
import { t } from '../strings'
import { Button, Check, cx, IconButton, Modal } from '../ui/base'
import { Rich } from '../ui/bits'
import { preload, speakSide } from '../ui/media'
import { KEY_GRADES } from './Cards'
import type { RunnerProps, StudyContext } from './context'
import { useFullscreen, useKeys, useWakeLock } from './hooks'
import { Clock, EditDialog, Face, FaceTools, GradeButtons, isControl, StudyShell, Summary } from './parts'
import { useGradedSession } from './useGradedSession'

const TURBO_GRADES = { ...KEY_GRADES, ArrowDown: 2, ArrowUp: 4 } as Partial<Record<string, Grade>>
const AHEAD = 5

export function Turbo(props: RunnerProps) {
  const saved = props.start.saved as { autopilot?: true } | undefined
  // Wybór zapada na starcie: zmiana opcji w trakcie nie może przerwać sesji.
  const [autopilot] = useState(saved ? saved.autopilot === true : props.ctx.settings.turbo.autopilot)
  return autopilot ? <Autopilot {...props} /> : <Graded {...props} />
}

/** Pole o stałym miejscu i rozmiarze; zmienia się tylko jego zawartość. */
function Stage({ ctx, card, side, revealed, onTap }: { ctx: StudyContext; card: Card; side: Side; revealed: boolean; onTap: () => void }) {
  const isAnswer = side !== ctx.options.direction
  const showTerm = ctx.settings.turbo.showTerm && isAnswer && side === 'definition'
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Nowe przeglądarki zwracają tu obietnicę, której React nie przyjmie jako funkcji sprzątającej.
    void scroller.current?.scrollTo(0, 0)
  }, [card.id, side])
  return (
    <div data-testid="stage" onClick={(e) => !isControl(e.target) && onTap()} className="flex min-h-0 flex-1 cursor-pointer flex-col rounded-xl bg-surface shadow-[0_0_0_1px_var(--line)]">
      <div className="flex h-11 flex-none items-center justify-between pl-4 text-sm font-semibold text-muted">
        <span data-testid="side">{t.sides[side]}</span>
        <span className="flex">
          <button type="button" className="sr-only" onClick={onTap} aria-pressed={revealed}>
            {t.turbo.reveal}
          </button>
          <FaceTools card={card} deck={ctx.decks.get(card.deckId)} side={side} />
        </span>
      </div>
      <div className={cx('h-14 flex-none overflow-hidden px-5 text-center font-card text-lg text-muted', !ctx.settings.turbo.showTerm && 'hidden')}>{showTerm && <Rich text={card.term} />}</div>
      <div ref={scroller} className="flex min-h-0 flex-1 overflow-y-auto px-5 pb-8">
        <div aria-live="polite" className="m-auto w-full min-w-0">
          <Face card={card} side={side} isAnswer={isAnswer} />
        </div>
      </div>
    </div>
  )
}

function Options({ ctx, full, onClose, children }: { ctx: StudyContext; full: ReturnType<typeof useFullscreen>; onClose: () => void; children?: ReactNode }) {
  const { turbo, modes } = ctx.settings
  return (
    <Modal title={t.study.options} onClose={onClose}>
      <Check label={t.turbo.showTerm} checked={turbo.showTerm} onChange={(showTerm) => updateSettings({ turbo: { ...turbo, showTerm } })} />
      <Check label={t.study.tts} checked={modes.turbo.tts} onChange={(tts) => updateSettings({ modes: { ...modes, turbo: { ...modes.turbo, tts } } })} />
      <div className="mt-3 flex flex-wrap gap-2">
        {children}
        {full.supported && (
          <Button icon={full.on ? Minimize : Maximize} onClick={full.toggle}>
            {full.on ? t.study.exitFullscreen : t.study.fullscreen}
          </Button>
        )}
      </div>
      <p className="mt-4 hidden text-sm text-muted md:block">{t.study.keysTurbo}</p>
    </Modal>
  )
}

function Graded({ ctx, start, restart }: RunnerProps) {
  const s = useGradedSession({
    ctx,
    saved: start.saved,
    initial: () => ({ session: startSession(start.ids) }),
    undoState: (x) => ({ session: undoStep(x.session) }),
  })
  const prompt = ctx.options.direction
  const [side, setSide] = useState<Side>(prompt)
  const [revealed, setRevealed] = useState(false)
  const [dialog, setDialog] = useState<'options' | 'edit' | null>(null)
  useWakeLock()
  const full = useFullscreen()
  const { card } = s
  const { session } = s.state
  const tts = ctx.settings.modes.turbo.tts

  const toggle = () => {
    setSide(opposite(side))
    setRevealed(true)
  }
  const cover = () => {
    setSide(prompt)
    setRevealed(false)
  }
  const grade = (g: Grade) => {
    if (!revealed) return
    s.grade(g, (x) => ({ session: gradeStep(x.session, g) }))
    cover()
  }
  const undo = () => {
    s.undo()
    cover()
    setDialog(null)
  }
  useKeys((key) => {
    if (key.toLowerCase() === 'z') {
      undo()
      return true
    }
    if (s.finished) return false
    if (key === ' ' || key === 'Enter') {
      toggle()
      return true
    }
    const g = TURBO_GRADES[key]
    if (g) grade(g)
    return g !== undefined
  })

  const cardId = card?.id
  const step = session.answers
  useEffect(() => {
    if (tts && card) void speakSide(card, ctx.decks.get(card.deckId), side)
    return stopSpeaking
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko zmiana karty lub strony
  }, [cardId, step, side, tts])
  useEffect(() => void preload(session.queue.slice(0, AHEAD + 1).map((id) => ctx.cards.get(id))), [session.queue, ctx.cards])

  if (s.finished || !card) {
    return <Summary ctx={ctx} cards={session.total} answers={session.answers} correct={session.correct} durationMs={s.durationMs} missed={session.missed} restart={restart} {...(s.canUndo && { onUndo: undo })} />
  }
  return (
    <StudyShell
      ctx={ctx}
      className="turbo"
      done={session.total - session.queue.length}
      total={session.total}
      time={<Clock baseMs={s.durationMs} since={s.shownAt} />}
      tools={<IconButton icon={SlidersHorizontal} label={t.study.options} onClick={() => setDialog('options')} />}
      footer={<GradeButtons days={s.preview()} enabled={revealed} onGrade={grade} smallEasy />}
    >
      <Stage ctx={ctx} card={card} side={side} revealed={revealed} onTap={toggle} />
      {dialog === 'options' && (
        <Options ctx={ctx} full={full} onClose={() => setDialog(null)}>
          <Button icon={Undo2} disabled={!s.canUndo} onClick={undo}>
            {t.study.undo}
          </Button>
          <Button icon={Pencil} onClick={() => setDialog('edit')}>
            {t.study.edit}
          </Button>
        </Options>
      )}
      {dialog === 'edit' && <EditDialog card={card} onClose={() => setDialog(null)} />}
    </StudyShell>
  )
}

interface AutopilotData {
  autopilot: true
  ids: string[]
  index: number
  durationMs: number
}

/** Przegląd bierny: nie zapisuje ocen ani harmonogramu. */
function Autopilot({ ctx, start, restart }: RunnerProps) {
  const [data, setData] = useState<AutopilotData>(() => (start.saved as AutopilotData | undefined) ?? { autopilot: true, ids: start.ids, index: 0, durationMs: 0 })
  const prompt = ctx.options.direction
  const [side, setSide] = useState<Side>(prompt)
  const [paused, setPaused] = useState(false)
  const [dialog, setDialog] = useState<'options' | 'edit' | null>(null)
  const [shownAt, setShownAt] = useState(() => Date.now())
  useWakeLock()
  const full = useFullscreen()
  const ids = data.ids.filter((id) => ctx.cards.has(id))
  const card = ctx.cards.get(ids[data.index] ?? '')
  const finished = !card
  const { termSeconds, defSeconds } = ctx.settings.turbo
  const tts = ctx.settings.modes.turbo.tts
  const stopped = paused || dialog !== null || finished

  const go = (index: number) => {
    const now = Date.now()
    const next = { ...data, index: Math.max(0, index), durationMs: data.durationMs + (stopped ? 0 : Math.min(60_000, now - shownAt)) }
    setData(next)
    setSide(prompt)
    setShownAt(now)
    if (next.index < ids.length) void saveResume({ key: ctx.resumeKey, mode: 'turbo', deckId: ctx.deckId, options: ctx.options, data: next })
    else {
      void clearResume(ctx.resumeKey)
      void addSession({ mode: 'autopilot', deckId: ctx.deckId, total: ids.length, correct: 0, durationMs: next.durationMs })
    }
  }
  const advance = () => (side === prompt ? setSide(opposite(prompt)) : go(data.index + 1))
  const latest = useRef(advance)
  useEffect(() => {
    latest.current = advance
  })

  const cardId = card?.id
  useEffect(() => {
    if (stopped || !card) return
    let active = true
    const wait = new Promise((r) => setTimeout(r, (side === 'term' ? termSeconds : defSeconds) * 1000))
    const read = tts ? speakSide(card, ctx.decks.get(card.deckId), side) : Promise.resolve()
    void Promise.all([wait, read]).then(() => active && latest.current())
    return () => {
      active = false
      stopSpeaking()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- edycja treści nie może zaczynać odliczania od nowa
  }, [cardId, data.index, side, stopped, tts, termSeconds, defSeconds])
  useEffect(() => void preload(data.ids.slice(data.index, data.index + AHEAD + 1).map((id) => ctx.cards.get(id))), [data.ids, data.index, ctx.cards])

  useKeys((key) => {
    if (finished) return false
    if (key === ' ') setPaused(!paused)
    else if (key === 'ArrowLeft') go(data.index - 1)
    else if (key === 'ArrowRight') go(data.index + 1)
    else if (key === 'Enter') advance()
    else return false
    return true
  })

  if (!card) return <Summary ctx={ctx} cards={ids.length} answers={0} correct={null} durationMs={data.durationMs} missed={[]} restart={restart} />
  return (
    <StudyShell
      ctx={ctx}
      className="turbo"
      done={data.index}
      total={ids.length}
      time={<Clock key={String(stopped)} baseMs={data.durationMs} since={shownAt} />}
      tools={<IconButton icon={SlidersHorizontal} label={t.study.options} onClick={() => setDialog('options')} />}
      footer={
        <>
          <div className="grid min-h-20 grid-cols-[1fr_2fr_1fr] gap-2">
            <Button aria-label={t.turbo.previous} onClick={() => go(data.index - 1)}>
              <SkipBack aria-hidden />
            </Button>
            <Button variant="primary" icon={paused ? Play : Pause} onClick={() => setPaused(!paused)}>
              {paused ? t.turbo.play : t.turbo.pause}
            </Button>
            <Button aria-label={t.turbo.next} onClick={() => go(data.index + 1)}>
              <SkipForward aria-hidden />
            </Button>
          </div>
          <p className="mt-2 text-center text-sm text-muted">{t.turbo.passive}</p>
        </>
      }
    >
      <Stage ctx={ctx} card={card} side={side} revealed={side !== prompt} onTap={() => setSide(opposite(side))} />
      {dialog === 'options' && (
        <Options ctx={ctx} full={full} onClose={() => setDialog(null)}>
          <Button icon={Pencil} onClick={() => setDialog('edit')}>
            {t.study.edit}
          </Button>
        </Options>
      )}
      {dialog === 'edit' && <EditDialog card={card} onClose={() => setDialog(null)} />}
    </StudyShell>
  )
}
