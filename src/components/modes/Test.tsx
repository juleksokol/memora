import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import type { Card, Deck } from '../../lib/types'
import { logSession } from '../../lib/db'
import { shuffle } from '../../lib/util'
import { availableTypes, gradeAnswer, makeQuestion, type Answer, type Dir, type QType, type Question } from '../../lib/questions'
import QuestionView from '../QuestionView'
import Rich from '../Rich'
import { EmptyState, Label, Mastery, btnGhost, btnPrimary, field } from '../ui'

const TYPE_LABELS: Record<QType, string> = {
  type: 'Otwarte (wpisywanie)',
  mc: 'Wielokrotny wybór',
  tf: 'Prawda / fałsz',
  match: 'Dopasowanie',
}

export default function Test({ cards, deck, backTo }: { cards: Card[]; deck: Deck; backTo: string }) {
  const [phase, setPhase] = useState<'config' | 'run' | 'result'>('config')
  const [count, setCount] = useState(Math.min(10, cards.length))
  const [types, setTypes] = useState<Record<QType, boolean>>({ type: true, mc: true, tf: true, match: false })
  const [dir, setDir] = useState<Dir>('td')
  const [qs, setQs] = useState<Question[]>([])
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [scores, setScores] = useState<Record<string, number>>({})
  const [startedAt, setStartedAt] = useState(Date.now())

  const byId = new Map(cards.map((c) => [c.id, c]))

  function run(list: Question[]) {
    setQs(list)
    setAnswers({})
    setScores({})
    setStartedAt(Date.now())
    setPhase('run')
  }

  function generate() {
    const wanted = (Object.keys(types) as QType[]).filter((t) => types[t])
    const enabled = availableTypes(cards, wanted)
    run(shuffle(cards).slice(0, count).map((c) => makeQuestion(c, enabled[Math.floor(Math.random() * enabled.length)], cards, dir)))
  }

  function check() {
    const s: Record<string, number> = {}
    for (const q of qs) s[q.id] = gradeAnswer(q, answers[q.id])
    setScores(s)
    setPhase('result')
    const sum = Object.values(s).reduce((a, b) => a + b, 0)
    void logSession({ deckId: deck.id, mode: 'test', total: qs.length, correct: Math.round(sum), durationMs: Date.now() - startedAt })
    window.scrollTo({ top: 0 })
  }

  const header = (
    <div className="flex items-center gap-2">
      <Link to={backTo} className={btnGhost}>
        <ChevronLeft size={16} />
        Wróć
      </Link>
      <h1 className="truncate text-lg">Test: {deck.title}</h1>
    </div>
  )

  if (cards.length === 0) return <EmptyState title="Ten zestaw nie ma jeszcze kompletnych kart." />

  if (phase === 'config')
    return (
      <div className="space-y-5">
        {header}
        <div className="space-y-4 rounded-2xl border border-line bg-surface p-5">
          <Label text={`Liczba pytań (1–${cards.length})`} className="max-w-[12rem]">
            <input
              className={field}
              type="number"
              min={1}
              max={cards.length}
              value={count}
              onChange={(e) => setCount(Math.max(1, Math.min(cards.length, Number(e.target.value) || 1)))}
            />
          </Label>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-xs font-medium text-muted">Typy pytań</legend>
            {(Object.keys(TYPE_LABELS) as QType[]).map((t) => (
              <label key={t} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={types[t]} onChange={(e) => setTypes({ ...types, [t]: e.target.checked })} />
                {TYPE_LABELS[t]}
                {(t === 'mc' || t === 'match') && cards.length < 4 && <span className="text-xs text-muted">(wymaga min. 4 kart)</span>}
              </label>
            ))}
          </fieldset>
          <Label text="Kierunek" className="max-w-xs">
            <select className={field} value={dir} onChange={(e) => setDir(e.target.value as Dir)}>
              <option value="td">Termin → definicja</option>
              <option value="dt">Definicja → termin</option>
              <option value="mixed">Mieszany</option>
            </select>
          </Label>
          <button className={btnPrimary} onClick={generate}>
            Rozpocznij test
          </button>
        </div>
      </div>
    )

  if (phase === 'run')
    return (
      <div className="space-y-5">
        {header}
        {qs.map((q, i) => (
          <div key={q.id}>
            <p className="mb-1 text-xs text-muted">
              Pytanie {i + 1} z {qs.length}
            </p>
            <QuestionView q={q} value={answers[q.id]} onChange={(v) => setAnswers({ ...answers, [q.id]: v })} />
          </div>
        ))}
        <button className={btnPrimary} onClick={check}>
          Sprawdź test
        </button>
      </div>
    )

  const score = Object.values(scores).reduce((a, b) => a + b, 0)
  const wrong = qs.filter((q) => (scores[q.id] ?? 0) < 1)

  return (
    <div className="space-y-5">
      {header}
      <div className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-xl">
          Wynik: {Math.round((score / qs.length) * 100)}% ({Number.isInteger(score) ? score : score.toFixed(1)} / {qs.length})
        </h2>
        <Mastery value={score / qs.length} className="mt-3" />
        <div className="mt-4 flex flex-wrap gap-2">
          {wrong.length > 0 && (
            <button
              className={btnPrimary}
              onClick={() => run(wrong.map((q) => makeQuestion(byId.get(q.cardId)!, q.type, cards, dir)))}
            >
              Powtórz tylko błędne ({wrong.length})
            </button>
          )}
          <button className={btnGhost} onClick={() => setPhase('config')}>
            Nowy test
          </button>
        </div>
      </div>

      {wrong.length > 0 && <h3 className="text-base">Do poprawy</h3>}
      {wrong.map((q) => (
        <QuestionView key={q.id} q={q} value={answers[q.id]} onChange={() => undefined} reveal />
      ))}
      {wrong.length > 0 && (
        <div className="space-y-1 text-sm text-muted">
          {wrong
            .filter((q) => q.type !== 'match')
            .map((q) => (
              <div key={q.id} className="flex gap-2">
                <span className="font-medium text-good">Poprawnie:</span>
                <Rich text={q.type === 'tf' ? `${q.prompt} → ${q.isTrue ? 'prawda' : 'fałsz'}` : q.answer} />
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
