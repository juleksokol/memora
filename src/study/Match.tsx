import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { addSession, clearResume, saveResume, updateDeck } from '../db/repo'
import type { Side } from '../db/types'
import { distinctPairs } from '../lib/questions'
import { shuffled } from '../lib/queue'
import { stopSpeaking } from '../lib/tts'
import { seconds } from '../lib/time'
import { t } from '../strings'
import { Button, cx, Panel } from '../ui/base'
import { Rich } from '../ui/bits'
import { speakSide } from '../ui/media'
import type { RunnerProps } from './context'
import { useElapsed } from './hooks'
import { MissedList, StudyShell } from './parts'

export const MIN_PAIRS = 4
export const MAX_PAIRS = 10
const PENALTY_MS = 2000

interface Tile {
  id: string
  side: Side
}
interface MatchData {
  tiles: Tile[]
  matched: string[]
  mistakes: number
  missed: string[]
  /** Czas gry sprzed ostatniego wznowienia. */
  playedMs: number
}

const same = (a: Tile | null, b: Tile) => a?.id === b.id && a.side === b.side

function Timer({ base, since }: { base: number; since: number }) {
  return <>{seconds(base + useElapsed(since, 100))}</>
}

export function Match({ ctx, start, restart }: RunnerProps) {
  const [data, setData] = useState<MatchData>(() => {
    if (start.saved) return start.saved as MatchData
    const pairs = distinctPairs(start.ids.map((id) => ctx.cards.get(id)!), ctx.settings.matchPairs)
    const tiles = pairs.flatMap((c): Tile[] => [{ id: c.id, side: 'term' }, { id: c.id, side: 'definition' }])
    return { tiles: shuffled(tiles), matched: [], mistakes: 0, missed: [], playedMs: 0 }
  })
  const [since] = useState(() => Date.now())
  const [selected, setSelected] = useState<Tile | null>(null)
  const [wrong, setWrong] = useState<Tile[]>([])
  const [result, setResult] = useState<{ ms: number; record: boolean } | null>(null)
  const timer = useRef(0)
  const tiles = data.tiles.filter((x) => ctx.cards.has(x.id))
  const pairs = tiles.length / 2
  const deck = ctx.deckId ? ctx.decks.get(ctx.deckId) : undefined
  const best = deck?.matchRecords[pairs]
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      stopSpeaking()
    },
    [],
  )

  const save = (next: MatchData, now: number) => {
    setData(next)
    const playedMs = next.playedMs + now - since
    if (next.matched.length < pairs) {
      void saveResume({ key: ctx.resumeKey, mode: 'match', deckId: ctx.deckId, options: ctx.options, data: { ...next, playedMs } })
      return
    }
    const ms = playedMs + next.mistakes * PENALTY_MS
    const record = best === undefined || ms < best
    setResult({ ms, record })
    void clearResume(ctx.resumeKey)
    void addSession({ mode: 'match', deckId: ctx.deckId, total: pairs + next.mistakes, correct: pairs, durationMs: playedMs })
    if (deck && record) void updateDeck(deck.id, { matchRecords: { ...deck.matchRecords, [pairs]: ms } })
  }

  const pick = (tile: Tile, now: number) => {
    const card = ctx.cards.get(tile.id)!
    if (ctx.options.tts) void speakSide(card, deck, tile.side)
    setWrong([])
    if (!selected || selected.side === tile.side) return setSelected(same(selected, tile) ? null : tile)
    setSelected(null)
    if (selected.id === tile.id) return save({ ...data, matched: [...data.matched, tile.id] }, now)
    setWrong([selected, tile])
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setWrong([]), 700)
    const missed = [...new Set([...data.missed, selected.id, tile.id])]
    save({ ...data, mistakes: data.mistakes + 1, missed }, now)
  }

  if (result) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8">
        <Panel>
          <h1>
            {t.match.result}: {seconds(result.ms)}
          </h1>
          {result.record && <p className="mt-1 text-lg font-bold text-accent">{t.match.newRecord}</p>}
          <p className="mt-1 text-muted">
            {t.match.mistakes(data.mistakes)}
            {!result.record && best !== undefined && `. ${t.match.best(seconds(best))}`}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => restart()} autoFocus>
              {t.match.again}
            </Button>
            <Link to={ctx.exitTo} className="btn btn-plain">
              {t.study.toDeck}
            </Link>
          </div>
        </Panel>
        {data.missed.length > 0 && (
          <Panel className="mt-4">
            <h2 className="mb-1">{t.study.missed}</h2>
            <MissedList ctx={ctx} ids={data.missed} />
          </Panel>
        )}
      </main>
    )
  }
  return (
    <StudyShell ctx={ctx} done={data.matched.length} total={pairs} time={<Timer base={data.playedMs + data.mistakes * PENALTY_MS} since={since} />}>
      <div role="group" aria-label={t.match.board} className="grid flex-1 auto-rows-fr grid-cols-2 gap-2 p-1 sm:grid-cols-4">
        {tiles.map((tile) => {
          const gone = data.matched.includes(tile.id)
          const active = same(selected, tile)
          const bad = wrong.some((w) => same(w, tile))
          return (
            <button
              key={tile.id + tile.side}
              type="button"
              disabled={gone}
              aria-pressed={active}
              onClick={() => pick(tile, Date.now())}
              className={cx(
                'flex max-h-40 min-h-16 min-w-0 items-center justify-center overflow-hidden rounded-lg bg-surface p-2 text-center font-card shadow-[inset_0_0_0_1px_var(--edge)]',
                gone && 'invisible',
                active && 'bg-accent text-on-accent',
                bad && 'bg-again/20 !shadow-[inset_0_0_0_3px_var(--again)]',
              )}
            >
              {/* Odnośniki w treści nie mogą przechwycić kliknięcia w kafelek. */}
              <Rich text={ctx.cards.get(tile.id)![tile.side]} className="pointer-events-none max-h-full min-w-0 leading-snug" />
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-center text-sm text-muted">{t.match.hint}</p>
    </StudyShell>
  )
}
