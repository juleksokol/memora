import { Pencil } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { addSession, clearResume, saveResume } from '../db/repo'
import type { Card, Side } from '../db/types'
import { plainText } from '../lib/markdown'
import { buildTest, opposite, scoreTest, type TestAnswers, type TestQuestion } from '../lib/questions'
import { seeded } from '../lib/random'
import { t } from '../strings'
import { Button, cx, IconButton, Panel } from '../ui/base'
import { Rich } from '../ui/bits'
import { choose } from '../ui/feedback'
import { CardImage } from '../ui/media'
import type { RunnerProps, StudyContext } from './context'
import { EditDialog, FaceTools, StudyShell } from './parts'

interface TestData {
  questions: TestQuestion[]
  answers: TestAnswers
  startedAt: number
}

const answered = (q: TestQuestion, a: TestAnswers[number] | undefined) =>
  q.kind === 'matching' ? typeof a === 'object' && q.cardIds.every((id) => a[id]) : typeof a === 'string' && a.trim() !== ''

function Prompt({ ctx, card, side }: { ctx: StudyContext; card: Card; side: Side }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        {side === 'definition' && <CardImage id={card.imageId} className="mx-0 mb-2 max-h-40 rounded-lg" />}
        <Rich text={card[side]} className="font-card text-xl" />
      </div>
      {ctx.options.tts && <FaceTools card={card} deck={ctx.decks.get(card.deckId)} side={side} />}
    </div>
  )
}

interface QuestionProps {
  ctx: StudyContext
  q: TestQuestion
  n: number
  answer: TestAnswers[number] | undefined
  points: number | null
  onAnswer: (a: TestAnswers[number]) => void
  onEdit: (id: string) => void
  total: number
}

function Question({ ctx, q, n, answer, points, onAnswer, onEdit, total }: QuestionProps) {
  const prompt = ctx.options.direction
  const side = opposite(prompt)
  const locked = points !== null
  const card = q.kind === 'matching' ? undefined : ctx.cards.get(q.cardId)
  const text = typeof answer === 'string' ? answer : ''
  const picked = typeof answer === 'object' ? answer : {}
  if (q.kind !== 'matching' && !card) return null

  const radio = (value: string, label: React.ReactNode) => (
    <label
      key={value}
      className={cx(
        'flex min-h-12 items-center gap-3 rounded-lg px-3 py-2 shadow-[inset_0_0_0_1px_var(--edge)] has-focus-visible:outline-3 has-focus-visible:outline-accent',
        !locked && 'cursor-pointer',
        text === value && 'bg-sunken',
        locked && q.kind === 'choice' && value === q.correct && '!shadow-[inset_0_0_0_3px_var(--good)]',
        locked && points === 0 && text === value && '!shadow-[inset_0_0_0_3px_var(--again)]',
      )}
    >
      <input type="radio" name={`pytanie-${n}`} className="size-5 flex-none accent-accent" checked={text === value} disabled={locked} onChange={() => onAnswer(value)} />
      {label}
    </label>
  )
  return (
    <Panel role="group" aria-label={t.test.question(n + 1, total)} className={cx(locked && 'border-l-6', locked && (points === 1 ? 'border-good' : 'border-again'))}>
      <div className="mb-2 flex min-h-11 items-center justify-between text-sm font-semibold text-muted">
        <span>
          {t.test.question(n + 1, total)}
          {locked && `, ${t.test.points(points, 1)}`}
        </span>
        {card && <IconButton icon={Pencil} label={t.study.edit} onClick={() => onEdit(card.id)} />}
      </div>
      {card && <Prompt ctx={ctx} card={card} side={prompt} />}

      {q.kind === 'open' && (
        <>
          <input className="field font-card text-lg" aria-label={t.learn.answer} placeholder={t.learn.answer} value={text} readOnly={locked} autoComplete="off" spellCheck={false} onChange={(e) => onAnswer(e.target.value)} />
        </>
      )}
      {q.kind === 'choice' && <div className="grid grid-cols-1 gap-2">{q.options.map((o) => radio(o, <Rich text={o} className="min-w-0 font-card" />))}</div>}
      {q.kind === 'boolean' && (
        <>
          <Rich text={q.shown} className="mb-3 rounded-lg bg-sunken p-3 font-card text-lg" />
          <div className="grid grid-cols-2 gap-2">
            {radio('true', t.learn.yes)}
            {radio('false', t.learn.no)}
          </div>
        </>
      )}
      {q.kind === 'matching' && (
        <>
          <p className="mb-2 font-semibold">{t.test.matchPrompt}</p>
          <ul className="space-y-3">
            {q.cardIds.map((id) => {
              const c = ctx.cards.get(id)
              if (!c) return null
              const ok = picked[id] === id
              return (
                <li key={id} className="grid items-center gap-2 sm:grid-cols-2">
                  <Rich text={c[prompt]} className="font-card text-lg" />
                  <div>
                    <select
                      className={cx('field', locked && (ok ? '!border-2 !border-good' : '!border-2 !border-again'))}
                      aria-label={plainText(c[prompt])}
                      value={picked[id] ?? ''}
                      disabled={locked}
                      onChange={(e) => onAnswer({ ...picked, [id]: e.target.value })}
                    >
                      <option value="">{t.test.pick}</option>
                      {q.answerIds.map((a) => (
                        <option key={a} value={a}>
                          {plainText(ctx.cards.get(a)?.[side] ?? '')}
                        </option>
                      ))}
                    </select>
                    {locked && !ok && (
                      <p className="mt-1 text-sm">
                        <strong className="text-good">{t.test.expected}:</strong> {plainText(c[side])}
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {locked && points === 0 && card && (
        <div className="mt-3">
          {!answered(q, answer) && <p className="text-muted">{t.test.empty}</p>}
          <p className="text-sm font-semibold text-good">{t.test.expected}</p>
          <Rich text={card[side]} className="font-card text-lg" />
        </div>
      )}
    </Panel>
  )
}

export function Test({ ctx, start, restart }: RunnerProps) {
  const prompt = ctx.options.direction
  const [data, setData] = useState<TestData>(() => {
    if (start.saved) return start.saved as TestData
    const cards = start.ids.map((id) => ctx.cards.get(id)).filter((c) => c !== undefined)
    return { questions: buildTest(cards, [...ctx.cards.values()], ctx.settings.test, prompt, seeded(crypto.randomUUID())), answers: {}, startedAt: Date.now() }
  })
  // Wynik liczymy raz, żeby późniejsza poprawka karty go nie zmieniła.
  const [result, setResult] = useState<ReturnType<typeof scoreTest> | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const { questions, answers } = data
  const done = useMemo(() => questions.filter((q, i) => answered(q, answers[i])).length, [questions, answers])

  useEffect(() => {
    if (result) return
    const id = setTimeout(() => void saveResume({ key: ctx.resumeKey, mode: 'test', deckId: ctx.deckId, options: ctx.options, data }), 300)
    return () => clearTimeout(id)
  }, [data, result, ctx.resumeKey, ctx.deckId, ctx.options])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const missing = questions.length - done
    if (missing > 0 && !(await choose({ title: t.test.unanswered(missing), options: [{ label: t.test.submit, value: 'yes' }] }))) return
    const score = scoreTest(questions, answers, ctx.cards, prompt)
    setResult(score)
    void clearResume(ctx.resumeKey)
    void addSession({ mode: 'test', deckId: ctx.deckId, total: questions.length, correct: score.points.reduce((a, b) => a + b, 0), durationMs: Date.now() - data.startedAt })
    requestAnimationFrame(() => document.getElementById('wynik')?.focus())
  }
  const card = editing ? ctx.cards.get(editing) : undefined
  return (
    <StudyShell ctx={ctx} done={result ? questions.length : done} total={questions.length}>
      {result && (
        <Panel className="mb-4 flex-none">
          <h1 id="wynik" tabIndex={-1} className="outline-none">
            {t.test.result(result.percent)}
          </h1>
          <p className="mt-1">{t.test.points(result.points.reduce((a, b) => a + b, 0), questions.length)}</p>
          <p className="text-sm text-muted">{t.test.noSchedule}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {result.wrongIds.length > 0 && (
              <Button variant="primary" onClick={() => restart(result.wrongIds)}>
                {t.test.retryWrong}
              </Button>
            )}
            <Button onClick={() => restart()}>{t.test.newTest}</Button>
            <Link to={ctx.exitTo} className="btn btn-plain">
              {ctx.deckId ? t.study.toDeck : t.study.toHome}
            </Link>
          </div>
        </Panel>
      )}
      <form onSubmit={submit} className="space-y-4 pb-4">
        {questions.map((q, i) => (
          <Question key={i} ctx={ctx} q={q} n={i} total={questions.length} answer={answers[i]} points={result ? result.points[i]! : null} onAnswer={(a) => setData((d) => ({ ...d, answers: { ...d.answers, [i]: a } }))} onEdit={setEditing} />
        ))}
        {!result && (
          <Button type="submit" variant="primary" className="w-full">
            {t.test.submit}
          </Button>
        )}
      </form>
      {card && <EditDialog card={card} onClose={() => setEditing(null)} />}
    </StudyShell>
  )
}
