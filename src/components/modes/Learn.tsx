import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import type { Card, Deck } from '../../lib/types'
import { isHard } from '../../lib/srs'
import { logSession, reviewCard } from '../../lib/db'
import { shuffle } from '../../lib/util'
import { gradeAnswer, makeQuestion, type Answer, type Dir, type QType, type Question } from '../../lib/questions'
import QuestionView from '../QuestionView'
import { SpeakButton } from '../CardFace'
import { EmptyState, Label, Mastery, btnGhost, btnPrimary, field } from '../ui'

const SEQUENCE: QType[] = ['mc', 'type', 'tf']

export default function Learn({ cards, deck, backTo }: { cards: Card[]; deck: Deck; backTo: string }) {
  const [dir, setDir] = useState<Dir>('td')
  const [started, setStarted] = useState(false)
  const byId = useRef<Record<string, Card>>({})
  const [queue, setQueue] = useState<string[]>([])
  const progress = useRef<Record<string, number>>({})
  const need = useRef<Record<string, number>>({})
  const firstDone = useRef(new Set<string>())
  const stats = useRef({ answered: 0, correct: 0, start: Date.now(), saved: false })
  const shownAt = useRef(Date.now())
  const [q, setQ] = useState<Question | null>(null)
  const [value, setValue] = useState<Answer | undefined>()
  const [result, setResult] = useState<{ ok: boolean } | null>(null)
  const [doneCount, setDoneCount] = useState(0)
  const hardCount = useMemo(() => cards.filter(isHard).length, [cards])

  const ask = useCallback(
    (id: string) => {
      const card = byId.current[id]
      const p = progress.current[id] ?? 0
      let type = SEQUENCE[Math.min(p, SEQUENCE.length - 1)]
      if (type === 'mc' && cards.length < 4) type = cards.length >= 2 ? 'tf' : 'type'
      if (type === 'tf' && cards.length < 2) type = 'type'
      setQ(makeQuestion(card, type, cards, dir))
      setValue(undefined)
      setResult(null)
      shownAt.current = Date.now()
    },
    [cards, dir],
  )

  function start() {
    byId.current = Object.fromEntries(cards.map((c) => [c.id, c]))
    progress.current = {}
    need.current = Object.fromEntries(cards.map((c) => [c.id, isHard(c) ? 3 : 2]))
    firstDone.current = new Set()
    stats.current = { answered: 0, correct: 0, start: Date.now(), saved: false }
    const ids = shuffle(cards.map((c) => c.id))
    setQueue(ids)
    setDoneCount(0)
    setStarted(true)
    if (ids.length) ask(ids[0])
  }

  const persist = useCallback(() => {
    const s = stats.current
    if (s.saved || s.answered === 0) return
    s.saved = true
    void logSession({ deckId: deck.id, mode: 'learn', total: s.answered, correct: s.correct, durationMs: Date.now() - s.start })
  }, [deck.id])
  useEffect(() => () => persist(), [persist])

  const submit = useCallback(
    (override?: Answer) => {
      if (!q || result) return
      setResult({ ok: gradeAnswer(q, override ?? value) === 1 })
    },
    [q, value, result],
  )

  const advance = useCallback(() => {
    if (!q || !result) return
    const id = q.cardId
    const ok = result.ok
    const ms = Date.now() - shownAt.current
    stats.current.answered++
    if (ok) stats.current.correct++

    if (!firstDone.current.has(id)) {
      firstDone.current.add(id)
      void reviewCard(byId.current[id], ok ? 2 : 0, ms).then((next) => {
        byId.current[id] = next
      })
    }

    progress.current[id] = ok ? (progress.current[id] ?? 0) + 1 : 0
    const finished = progress.current[id] >= need.current[id]
    const rest = queue.slice(1)
    if (!finished) rest.splice(Math.min(ok ? 4 : 2, rest.length), 0, id)
    else setDoneCount((n) => n + 1)
    setQueue(rest)
    if (rest.length) ask(rest[0])
    else {
      setQ(null)
      persist()
    }
  }, [q, result, queue, ask, persist])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && result) {
        e.preventDefault()
        advance()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [result, advance])

  const header = (
    <div className="flex items-center gap-2">
      <Link to={backTo} className={btnGhost} onClick={persist}>
        <ChevronLeft size={16} />
        Wróć
      </Link>
      <h1 className="truncate text-lg">Nauka: {deck.title}</h1>
    </div>
  )

  if (cards.length === 0) return <EmptyState title="Ten zestaw nie ma jeszcze kompletnych kart." />

  if (!started)
    return (
      <div className="space-y-5">
        {header}
        <div className="space-y-4 rounded-2xl border border-line bg-surface p-5">
          <p className="text-sm text-muted">
            Pytania zmieniają formę (wybór, wpisywanie, prawda/fałsz). Błędnie odpowiedziana karta wraca, aż ją utrwalisz.
            {hardCount > 0 && ` ${hardCount} trudnych kart wymaga trzech poprawnych odpowiedzi.`}
          </p>
          <Label text="Kierunek pytań" className="max-w-xs">
            <select className={field} value={dir} onChange={(e) => setDir(e.target.value as Dir)}>
              <option value="td">Termin → definicja</option>
              <option value="dt">Definicja → termin</option>
              <option value="mixed">Mieszany</option>
            </select>
          </Label>
          <button className={btnPrimary} onClick={start}>
            Zacznij naukę ({cards.length} kart)
          </button>
        </div>
      </div>
    )

  if (!q)
    return (
      <div className="space-y-5">
        {header}
        <div className="rounded-2xl border border-line bg-surface p-8 text-center">
          <h2 className="text-xl">Wszystkie karty utrwalone</h2>
          <p className="mt-2 text-muted">
            Odpowiedzi: {stats.current.answered}, poprawne: {stats.current.correct}.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button className={btnPrimary} onClick={start}>
              Jeszcze raz
            </button>
            <Link to={backTo} className={btnGhost}>
              Wróć
            </Link>
          </div>
        </div>
      </div>
    )

  const speakLang = q.promptLang === 'term' ? deck.termLang : deck.defLang
  const speakVoice = q.promptLang === 'term' ? deck.termVoice : deck.defVoice

  return (
    <div className="space-y-4">
      {header}
      <div className="flex items-center gap-3 text-sm text-muted">
        <span className="tabular-nums">
          {doneCount} / {cards.length}
        </span>
        <Mastery value={doneCount / cards.length} className="flex-1" />
      </div>
      <QuestionView q={q} value={value} onChange={setValue} onCommit={submit} reveal={Boolean(result)} />
      <div className="flex items-center gap-2">
        {q.type !== 'match' && <SpeakButton text={q.prompt} lang={speakLang} voice={speakVoice} />}
        {!result ? (
          q.type !== 'mc' && q.type !== 'tf' && (
            <button className={btnPrimary} onClick={() => submit()} disabled={value === undefined || value === ''}>
              Sprawdź
            </button>
          )
        ) : (
          <>
            <span className={`text-sm font-medium ${result.ok ? 'text-good' : 'text-bad'}`}>
              {result.ok ? 'Dobrze!' : q.type === 'type' ? `Poprawna odpowiedź: ${q.answer}` : 'Niepoprawnie'}
            </span>
            <span className="flex-1" />
            {!result.ok && q.type === 'type' && (
              <button className={btnGhost} onClick={() => setResult({ ok: true })}>
                Mimo to poprawne
              </button>
            )}
            <button className={btnPrimary} onClick={advance}>
              Dalej (Enter)
            </button>
          </>
        )}
      </div>
    </div>
  )
}
