import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, Trophy } from 'lucide-react'
import type { Card, Deck } from '../../lib/types'
import { logSession, updateDeck } from '../../lib/db'
import { fmtTime, shuffle, uid } from '../../lib/util'
import { EmptyState, Label, btnGhost, btnPrimary, field } from '../ui'

interface Tile {
  key: string
  cardId: string
  kind: 't' | 'd'
  text: string
}

const PENALTY = 2000

export default function Match({ cards, deck, backTo }: { cards: Card[]; deck: Deck; backTo: string }) {
  const [pairsN, setPairsN] = useState(Math.min(6, cards.length))
  const [tiles, setTiles] = useState<Tile[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [matched, setMatched] = useState<Set<string>>(new Set())
  const [bad, setBad] = useState<string[]>([])
  const [mistakes, setMistakes] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [running, setRunning] = useState(false)
  const [finalMs, setFinalMs] = useState<number | null>(null)
  const [best, setBest] = useState<number | null>(deck.bestMatchMs)
  const startRef = useRef(0)
  const total = tiles.length / 2

  const start = useCallback(() => {
    const picked = shuffle(cards).slice(0, Math.min(pairsN, cards.length))
    setTiles(
      shuffle(
        picked.flatMap<Tile>((c) => [
          { key: uid(), cardId: c.id, kind: 't', text: c.term },
          { key: uid(), cardId: c.id, kind: 'd', text: c.definition },
        ]),
      ),
    )
    setSel(null)
    setMatched(new Set())
    setBad([])
    setMistakes(0)
    setElapsed(0)
    setFinalMs(null)
    startRef.current = performance.now()
    setRunning(true)
  }, [cards, pairsN])

  useEffect(() => {
    if (cards.length >= 2) start()
  }, [start, cards.length])

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setElapsed(performance.now() - startRef.current), 100)
    return () => window.clearInterval(id)
  }, [running])

  function click(t: Tile) {
    if (!running || matched.has(t.cardId) || sel === t.key) return
    if (!sel) return setSel(t.key)
    const a = tiles.find((x) => x.key === sel)!
    if (a.cardId === t.cardId && a.kind !== t.kind) {
      const next = new Set(matched).add(t.cardId)
      setMatched(next)
      setSel(null)
      if (next.size === total) {
        const ms = performance.now() - startRef.current + mistakes * PENALTY
        setRunning(false)
        setElapsed(ms)
        setFinalMs(ms)
        void logSession({ deckId: deck.id, mode: 'match', total, correct: total, durationMs: ms })
        if (best === null || ms < best) {
          setBest(ms)
          void updateDeck(deck.id, { bestMatchMs: ms })
        }
      }
    } else {
      setMistakes((m) => m + 1)
      setBad([sel, t.key])
      setSel(null)
      window.setTimeout(() => setBad([]), 400)
    }
  }

  if (cards.length < 2)
    return (
      <div className="space-y-4">
        <Link to={backTo} className={btnGhost}>
          <ChevronLeft size={16} />
          Wróć
        </Link>
        <EmptyState title="Dopasowanie wymaga co najmniej 2 kompletnych kart." />
      </div>
    )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={backTo} className={btnGhost}>
          <ChevronLeft size={16} />
          Wróć
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-lg">Dopasowanie: {deck.title}</h1>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="rounded-lg border border-line bg-surface px-4 py-2 font-mono text-xl tabular-nums">{fmtTime(elapsed)}</div>
        <span className="text-sm text-muted">
          Błędy: {mistakes} (+{PENALTY / 1000} s każdy)
        </span>
        {best !== null && (
          <span className="flex items-center gap-1 text-sm">
            <Trophy size={16} className="text-mark" />
            Rekord: {fmtTime(best)}
          </span>
        )}
        <span className="flex-1" />
        <Label text="Liczba par" className="w-28">
          <select className={field} value={pairsN} onChange={(e) => setPairsN(Number(e.target.value))}>
            {Array.from(new Set([4, 6, 8, 10, pairsN].filter((n) => n <= cards.length)))
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
          </select>
        </Label>
        <button className={btnGhost} onClick={start}>
          Od nowa
        </button>
      </div>

      {finalMs !== null && (
        <div className="rounded-xl border border-good/40 bg-good/10 p-4 text-center">
          <p className="text-lg font-semibold">Gotowe: {fmtTime(finalMs)}</p>
          {best !== null && finalMs <= best && <p className="text-sm">Nowy rekord dla tego zestawu!</p>}
          <button className={`${btnPrimary} mt-3`} onClick={start}>
            Zagraj ponownie
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {tiles.map((t) => {
          const isDone = matched.has(t.cardId)
          const isSel = sel === t.key
          const isBad = bad.includes(t.key)
          return (
            <button
              key={t.key}
              onClick={() => click(t)}
              disabled={isDone}
              className={`flex min-h-[6rem] items-center justify-center rounded-xl border p-3 text-center text-sm transition-all ${
                isDone
                  ? 'pointer-events-none border-transparent opacity-0'
                  : isBad
                    ? 'shake border-bad bg-bad/10'
                    : isSel
                      ? 'border-primary bg-primary/10 ring-2 ring-primary/40'
                      : 'border-line bg-surface hover:bg-ink/5'
              } ${t.kind === 't' ? 'font-serif text-base' : ''}`}
            >
              <span className="line-clamp-5">{t.text}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
