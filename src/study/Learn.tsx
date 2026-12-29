import { Check as CheckIcon, Pencil, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { Card, Side } from '../db/types'
import { isCorrect } from '../lib/answer'
import { chooseForm, learnStep, needed, startLearn, undoLearn, type LearnState, type QuestionForm } from '../lib/learn'
import { distractors, hasBothTexts, isLong, makeBoolean, makeChoice, opposite } from '../lib/questions'
import { seeded } from '../lib/random'
import { isHard } from '../lib/sm2'
import { stopSpeaking } from '../lib/tts'
import { t } from '../strings'
import { Button, cx, IconButton } from '../ui/base'
import { Rich } from '../ui/bits'
import { CardImage, speakSide } from '../ui/media'
import type { RunnerProps } from './context'
import { useKeys, useWakeLock } from './hooks'
import { EditDialog, FaceTools, StudyShell, Summary } from './parts'
import { useGradedSession } from './useGradedSession'

interface Question {
  form: QuestionForm
  options: string[]
  /** Dla prawda/fałsz: pokazana odpowiedź i czy jest prawdziwa. */
  shown: string
  truth: boolean
}

function makeQuestion(card: Card, pool: readonly Card[], prompt: Side, status: Parameters<typeof chooseForm>[0], streak: number, seed: string): Question {
  const random = seeded(seed)
  const form = chooseForm(status, streak, distractors(card, pool, prompt).length, isLong(card[opposite(prompt)]))
  const question: Question = { form, options: [], shown: '', truth: false }
  if (form === 'choice') question.options = makeChoice(card, pool, prompt, random)!
  if (form === 'boolean') Object.assign(question, makeBoolean(card, pool, prompt, random))
  return question
}

interface Feedback {
  card: Card
  question: Question
  given: string
  ok: boolean
  streak: number
  need: number
}

function OpenAnswer({ onAnswer }: { onAnswer: (text: string) => void }) {
  const [text, setText] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) onAnswer(text)
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <input className="field font-card text-xl" aria-label={t.learn.answer} placeholder={t.learn.answer} value={text} onChange={(e) => setText(e.target.value)} autoFocus autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => onAnswer('')}>{t.learn.dontKnow}</Button>
        <Button type="submit" variant="primary" disabled={!text.trim()}>
          {t.learn.check}
        </Button>
      </div>
    </form>
  )
}

export function Learn({ ctx, start, restart }: RunnerProps) {
  const s = useGradedSession<LearnState>({ ctx, saved: start.saved, initial: () => startLearn(start.ids), undoState: undoLearn })
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [editing, setEditing] = useState(false)
  useWakeLock()
  const prompt = ctx.options.direction
  const answer = opposite(prompt)
  const { session, streaks } = s.state
  const pool = useMemo(() => [...ctx.cards.values()].filter(hasBothTexts), [ctx.cards])
  // Trudność pytań zależy od stanu karty sprzed sesji; w trakcie rośnie z serią odpowiedzi.
  const [startStates] = useState(ctx.states)

  const card = feedback?.card ?? s.card
  const live = card && (ctx.cards.get(card.id) ?? card)
  const streak = card ? (streaks[card.id] ?? 0) : 0
  const next = useMemo(
    () => (s.card ? makeQuestion(s.card, pool, prompt, startStates.get(s.card.id)?.status ?? 'new', streaks[s.card.id] ?? 0, `${s.card.id}-${session.answers}`) : null),
    [s.card, pool, prompt, startStates, streaks, session.answers],
  )
  const question = feedback?.question ?? next
  const need = card ? needed(isHard(startStates.get(card.id) ?? { lapses: 0, ease: 2.5 })) : 2

  const respond = (given: string) => {
    if (!card || !question || feedback) return
    const ok = question.form === 'open' ? isCorrect(given, card[answer]) : question.form === 'choice' ? given === card[answer] : given === String(question.truth)
    s.grade(ok ? 3 : 1, (x) => learnStep(x, ok, need))
    setFeedback({ card, question, given, ok, streak: ok ? streak + 1 : 0, need })
  }
  const override = () => {
    if (!feedback) return
    const before = s.state.previous.at(-1) ?? 0
    s.amend(3, (x) => learnStep(x, true, feedback.need))
    setFeedback({ ...feedback, ok: true, streak: before + 1 })
  }
  const proceed = () => {
    setFeedback(null)
    s.restartClock()
  }
  const undo = () => {
    s.undo()
    setFeedback(null)
  }
  useKeys((key) => {
    if (key.toLowerCase() === 'z') {
      undo()
      return true
    }
    if (feedback && (key === 'Enter' || key === ' ')) {
      proceed()
      return true
    }
    if (feedback || !question) return false
    const i = Number(key) - 1
    const values = question.form === 'choice' ? question.options : question.form === 'boolean' ? ['true', 'false'] : []
    const value = values[i]
    if (value !== undefined) respond(value)
    return value !== undefined
  })

  const cardId = card?.id
  useEffect(() => {
    if (ctx.options.tts && card) void speakSide(card, ctx.decks.get(card.deckId), feedback ? answer : prompt)
    return stopSpeaking
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko nowe pytanie albo odsłonięta odpowiedź
  }, [cardId, session.answers, feedback === null])

  if (!live || !question || (s.finished && !feedback)) {
    return <Summary ctx={ctx} cards={session.total} answers={session.answers} correct={session.correct} durationMs={s.durationMs} missed={session.missed} restart={restart} {...(s.canUndo && { onUndo: undo })} />
  }
  const deck = ctx.decks.get(live.deckId)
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
    >
      <div className="rounded-xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
        <div className="flex items-center justify-between text-sm font-semibold text-muted">
          {t.sides[prompt]}
          <FaceTools card={live} deck={deck} side={prompt} />
        </div>
        <div className="space-y-3 px-1 pb-4 text-center">
          {prompt === 'definition' && <CardImage id={live.imageId} className="max-h-48 rounded-lg" />}
          <Rich text={live[prompt]} className="font-card text-2xl leading-snug" />
        </div>
      </div>
      <div key={`${live.id}-${session.answers}`} className="mt-5 space-y-3">
        <h1 className="text-lg">{t.learn.forms[question.form]}</h1>
        {question.form === 'boolean' && <Rich text={question.shown} className="rounded-lg bg-sunken p-4 text-center font-card text-xl" />}
        {!feedback && question.form === 'open' && <OpenAnswer onAnswer={respond} />}
        {!feedback && question.form === 'boolean' && (
          <div className="grid grid-cols-2 gap-2">
            <Button className="min-h-15" onClick={() => respond('true')}>
              {t.learn.yes}
            </Button>
            <Button className="min-h-15" onClick={() => respond('false')}>
              {t.learn.no}
            </Button>
          </div>
        )}
        {question.form === 'choice' && (
          <div className="grid grid-cols-1 gap-2">
            {question.options.map((o, i) => (
              <button
                key={o}
                type="button"
                disabled={feedback !== null}
                onClick={() => respond(o)}
                className={cx(
                  'btn btn-plain min-h-15 justify-start gap-3 text-left font-normal disabled:opacity-100',
                  feedback && o === feedback.card[answer] && '!shadow-[inset_0_0_0_3px_var(--good)]',
                  feedback && !feedback.ok && o === feedback.given && '!shadow-[inset_0_0_0_3px_var(--again)]',
                )}
              >
                <span className="text-sm text-muted" aria-hidden>
                  {i + 1}
                </span>
                <Rich text={o} className="min-w-0 font-card text-lg" />
              </button>
            ))}
          </div>
        )}
        {feedback && (
          <div className="space-y-3">
            <div role="status" className={cx('rounded-lg border-2 p-4', feedback.ok ? 'border-good' : 'border-again')}>
              <p className={cx('flex items-center gap-2 text-lg font-bold', feedback.ok ? 'text-good' : 'text-again')}>
                {feedback.ok ? <CheckIcon aria-hidden /> : <X aria-hidden />}
                {feedback.ok ? t.learn.correct : t.learn.wrong}
              </p>
              {question.form === 'open' && feedback.given.trim() && (
                <p className="mt-1 text-muted">
                  {t.learn.answer}: {feedback.given}
                </p>
              )}
              <p className="mt-2 text-sm font-semibold">{t.learn.correctIs}</p>
              {answer === 'definition' && <CardImage id={live.imageId} className="mx-0 my-2 max-h-40 rounded-lg" />}
              <Rich text={live[answer]} className="font-card text-xl" />
              {live.example.trim() && <Rich text={live.example} className="mt-2 font-card italic" />}
              {live.note.trim() && <Rich text={live.note} className="mt-2 text-muted" />}
              <p className="mt-3 text-sm text-muted">{feedback.streak >= feedback.need ? t.learn.consolidated : t.learn.streak(feedback.streak, feedback.need)}</p>
            </div>
            <div className="flex gap-2">
              {!feedback.ok && question.form === 'open' && <Button onClick={override}>{t.learn.override}</Button>}
              <Button variant="primary" className="flex-1" onClick={proceed} autoFocus>
                {t.learn.next}
              </Button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-auto hidden pt-4 text-center text-sm text-muted md:block">{t.study.keysLearn}</p>
      {editing && <EditDialog card={live} onClose={() => setEditing(false)} />}
    </StudyShell>
  )
}
