import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, ChevronLeft, Shuffle } from 'lucide-react'
import type { Card, Deck, Grade } from '../../lib/types'
import { isDue, isHard, priority } from '../../lib/srs'
import { logSession, reviewCard } from '../../lib/db'
import { shuffle } from '../../lib/util'
import { CardFace } from '../CardFace'
import { EmptyState, Mastery, btnGhost, btnPrimary } from '../ui'

type Scope = 'due' | 'hard' | 'all'

interface Props {
  cards: Card[]
  decks: Deck[]
  title: string
  backTo: string
  /** gdy true, karty są już przefiltrowane (np. ekran powtórek) i nie pokazujemy wyboru zakresu */
  lockScope?: boolean
}

const RATINGS: { grade: Grade; label: string; key: string; cls: string }[] = [
  { grade: 0, label: 'Nie umiem', key: '1', cls: 'border-bad/50 text-bad hover:bg-bad/10' },
  { grade: 1, label: 'Trudne', key: '2', cls: 'border-line hover:bg-ink/5' },
  { grade: 2, label: 'Umiem', key: '3', cls: 'border-good/50 text-good hover:bg-good/10' },
  { grade: 3, label: 'Łatwe', key: '4', cls: 'border-primary/50 text-primary hover:bg-primary/10' },
]

export default function Flashcards({ cards, decks, title, backTo, lockScope }: Props) {
  const deckMap = useMemo(() => new Map(decks.map((d) => [d.id, d])), [decks])
  const [state, setState] = useState<Record<string, Card>>(() => Object.fromEntries(cards.map((c) => [c.id, c])))
  const [scope, setScope] = useState<Scope>(lockScope ? 'all' : cards.some((c) => isDue(c)) ? 'due' : 'all')
  const [reversed, setReversed] = useState(false)
  const [shuffled, setShuffled] = useState(false)
  const [queue, setQueue] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const stats = useRef({ answered: 0, correct: 0, start: Date.now(), saved: false })
  const shownAt = useRef(Date.now())
  const singleDeckId = decks.length === 1 ? decks[0].id : null

  const build = useCallback(() => {
    let list = cards.slice()
    if (scope === 'due') list = list.filter((c) => isDue(c)).sort((a, b) => priority(b) - priority(a))
    else if (scope === 'hard') list = list.filter(isHard).sort((a, b) => priority(b) - priority(a))
    if (shuffled) list = shuffle(list)
    setQueue(list.map((c) => c.id))
    setTotal(list.length)
    setFlipped(false)
    stats.current = { answered: 0, correct: 0, start: Date.now(), saved: false }
  }, [cards, scope, shuffled])

  useEffect(() => {
    build()
  }, [build])

  const headId = queue[0]
  const current = headId ? state[headId] : undefined
  useEffect(() => {
    shownAt.current = Date.now()
  }, [headId])

  const persist = useCallback(() => {
    const s = stats.current
    if (s.saved || s.answered === 0) return
    s.saved = true
    void logSession({ deckId: singleDeckId, mode: 'flashcards', total: s.answered, correct: s.correct, durationMs: Date.now() - s.start })
  }, [singleDeckId])

  useEffect(() => () => persist(), [persist])
  useEffect(() => {
    if (total > 0 && queue.length === 0) persist()
  }, [queue.length, total, persist])

  const rate = useCallback(
    async (grade: Grade) => {
      if (!current || !flipped) return
      ;(document.activeElement as HTMLElement | null)?.blur()
      const ms = Date.now() - shownAt.current
      stats.current.answered++
      if (grade > 0) stats.current.correct++
      setFlipped(false)
      setQueue((q) => {
        const rest = q.slice(1)
        if (grade === 0) rest.splice(Math.min(3, rest.length), 0, q[0])
        return rest
      })
      const next = await reviewCard(current, grade, ms)
      setState((s) => ({ ...s, [next.id]: next }))
    },
    [current, flipped],
  )

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return
      if (e.key === ' ') {
        e.preventDefault()
        setFlipped((f) => !f)
      } else if (flipped) {
        const map: Record<string, Grade> = { '1': 0, '2': 1, '3': 2, '4': 3, ArrowLeft: 0, ArrowRight: 2 }
        if (e.key in map) {
          e.preventDefault()
          void rate(map[e.key])
        }
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [flipped, rate])

  const remainingUnique = new Set(queue).size
  const done = total > 0 && queue.length === 0
  const front: 'term' | 'def' = reversed ? 'def' : 'term'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={backTo} className={btnGhost}>
          <ChevronLeft size={16} />
          Wróć
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-lg">{title}</h1>
        <button className={`${btnGhost} ${reversed ? 'ring-2 ring-primary/50' : ''}`} onClick={() => setReversed(!reversed)} title="Odwróć kierunek">
          <ArrowLeftRight size={16} />
          <span className="hidden sm:inline">{reversed ? 'Definicja → termin' : 'Termin → definicja'}</span>
        </button>
        <button className={`${btnGhost} ${shuffled ? 'ring-2 ring-primary/50' : ''}`} onClick={() => setShuffled(!shuffled)} title="Tasuj">
          <Shuffle size={16} />
          <span className="hidden sm:inline">Tasuj</span>
        </button>
      </div>

      {!lockScope && (
        <div className="flex gap-1 rounded-lg bg-ink/5 p-1 text-sm" role="tablist">
          {(
            [
              ['due', 'Zaległe i nowe'],
              ['hard', 'Trudne'],
              ['all', 'Wszystkie'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={scope === id}
              onClick={() => setScope(id)}
              className={`flex-1 rounded-md px-3 py-1.5 font-medium ${scope === id ? 'bg-surface shadow-sm' : 'text-muted'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {total === 0 ? (
        <EmptyState title="Brak kart w tym zakresie">
          {!lockScope && scope !== 'all' && (
            <button className={btnPrimary} onClick={() => setScope('all')}>
              Pokaż wszystkie karty
            </button>
          )}
        </EmptyState>
      ) : done ? (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center">
          <h2 className="text-xl">Sesja zakończona</h2>
          <p className="mt-2 text-muted">
            Oceniono {stats.current.answered} kart, w tym {stats.current.correct} jako znane.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button className={btnPrimary} onClick={build}>
              Jeszcze raz
            </button>
            <Link className={btnGhost} to={backTo}>
              Wróć
            </Link>
          </div>
        </div>
      ) : (
        current && (
          <>
            <div className="flex items-center gap-3 text-sm text-muted">
              <span className="tabular-nums">
                {total - remainingUnique} / {total}
              </span>
              <Mastery value={(total - remainingUnique) / total} className="flex-1" />
            </div>

            <div className="[perspective:1400px]">
              <div
                role="button"
                tabIndex={0}
                aria-label="Obróć kartę (spacja)"
                onClick={() => setFlipped((f) => !f)}
                className={`relative h-[22rem] w-full cursor-pointer transition-transform duration-500 [transform-style:preserve-3d] sm:h-[26rem] ${
                  flipped ? '[transform:rotateY(180deg)]' : ''
                }`}
              >
                <div className="absolute inset-0 [backface-visibility:hidden]">
                  <CardFace card={current} deck={deckMap.get(current.deckId)} show={front} back={false} />
                </div>
                <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  <CardFace card={current} deck={deckMap.get(current.deckId)} show={front === 'term' ? 'def' : 'term'} back />
                </div>
              </div>
            </div>

            {flipped ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {RATINGS.map((r) => (
                  <button key={r.grade} className={`${btnGhost} flex-col gap-0 py-3 ${r.cls}`} onClick={() => void rate(r.grade)}>
                    {r.label}
                    <kbd className="text-[10px] opacity-60">{r.key}</kbd>
                  </button>
                ))}
              </div>
            ) : (
              <button className={`${btnPrimary} w-full py-3`} onClick={() => setFlipped(true)}>
                Pokaż odpowiedź (spacja)
              </button>
            )}
            <p className="text-center text-xs text-muted">Skróty: spacja – obrót, ← Nie umiem, → Umiem, 1–4 – szybka ocena</p>
          </>
        )
      )}
    </div>
  )
}
