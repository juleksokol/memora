import { useEffect, useRef, useState } from 'react'
import { addSession, clearResume, gradeCard, saveResume, undoGrade, type Undo } from '../db/repo'
import type { CardState, Grade, ReviewLog } from '../db/types'
import { studyDaysBetween } from '../lib/day'
import { dropCard, type SessionState } from '../lib/session'
import { freshSchedule, previewDays } from '../lib/sm2'
import { t } from '../strings'
import { toast } from '../ui/feedback'
import type { StudyContext } from './context'

const MAX_CARD_MS = 60_000
const UNDO_LIMIT = 50

interface UndoEntry {
  cardId: string
  log: ReviewLog
  prev: CardState | null
}

/** Kolejka jest częścią stanu trybu: Fiszki i Turbo mają sam `session`, Nauka dokłada serie odpowiedzi. */
export interface WithSession {
  session: SessionState
}

interface Snapshot<S> {
  state: S
  undo: UndoEntry[]
  durationMs: number
}

interface Options<S extends WithSession> {
  ctx: StudyContext
  saved: unknown
  initial: () => S
  undoState: (s: S) => S
}

export function useGradedSession<S extends WithSession>({ ctx, saved, initial, undoState }: Options<S>) {
  const [snap, setSnap] = useState<Snapshot<S>>(() => (saved as Snapshot<S> | undefined) ?? { state: initial(), undo: [], durationMs: 0 })
  // Stany po ocenach z tej sesji: baza zapisuje je w tle, więc mogłyby się spóźnić.
  const [local, setLocal] = useState<ReadonlyMap<string, CardState>>(new Map())
  const [shownAt, setShownAt] = useState(() => Date.now())
  const removeSession = useRef<Promise<Undo> | null>(null)

  const { session } = snap.state
  const id = session.queue[0]
  const card = id === undefined ? undefined : ctx.cards.get(id)
  // Karta usunięta w trakcie sesji (np. na innym urządzeniu).
  if (id !== undefined && !card) setSnap({ ...snap, state: { ...snap.state, session: dropCard(session, id) } })

  useEffect(() => {
    const onFail = () => toast(t.common.failed)
    window.addEventListener('memora-save-failed', onFail)
    return () => window.removeEventListener('memora-save-failed', onFail)
  }, [])
  const watch = (p: Promise<unknown>) => void p.catch(() => window.dispatchEvent(new Event('memora-save-failed')))

  const stateOf = (cardId: string) => local.get(cardId) ?? ctx.states.get(cardId) ?? null

  const store = (next: Snapshot<S>) => {
    if (next.state.session.queue.length === 0) {
      const { answers, correct } = next.state.session
      removeSession.current = addSession({ mode: ctx.mode, deckId: ctx.deckId, total: answers, correct, durationMs: next.durationMs })
      watch(removeSession.current)
      watch(clearResume(ctx.resumeKey))
      return
    }
    if (removeSession.current) watch(removeSession.current.then((remove) => remove()))
    removeSession.current = null
    watch(saveResume({ key: ctx.resumeKey, mode: ctx.mode, deckId: ctx.deckId, options: ctx.options, data: next }))
  }
  const commit = (next: Snapshot<S>, states: Map<string, CardState>) => {
    setLocal(states)
    setSnap(next)
    setShownAt(Date.now())
    store(next)
  }

  const withGrade = (base: Snapshot<S>, states: Map<string, CardState>, grade: Grade, ms: number, next: (s: S) => S): Snapshot<S> => {
    const current = ctx.cards.get(base.state.session.queue[0]!)!
    const prev = states.get(current.id) ?? ctx.states.get(current.id) ?? null
    const first = !(current.id in base.state.session.rated)
    const { state, log, saved: write } = gradeCard({ card: current, prev, grade, ms, mode: ctx.mode, first })
    watch(write)
    states.set(current.id, state)
    return {
      state: next(base.state),
      undo: [...base.undo, { cardId: current.id, log, prev }].slice(-UNDO_LIMIT),
      durationMs: base.durationMs + ms,
    }
  }
  const withUndo = (base: Snapshot<S>, states: Map<string, CardState>): Snapshot<S> => {
    const last = base.undo.at(-1)!
    const target = ctx.cards.get(last.cardId)
    if (target) {
      const { state, saved: write } = undoGrade(target, last.log, last.prev)
      watch(write)
      states.set(target.id, state)
    }
    return { state: undoState(base.state), undo: base.undo.slice(0, -1), durationMs: base.durationMs - last.log.ms }
  }

  return {
    state: snap.state,
    card,
    shownAt,
    durationMs: snap.durationMs,
    finished: session.queue.length === 0,
    canUndo: snap.undo.length > 0,
    stateOf,
    /** Za ile dni karta wróci po każdej ocenie. */
    preview: (): Record<Grade, number> => {
      const s = card ? stateOf(card.id) : null
      if (!s || !card || !(card.id in session.rated)) return previewDays(s ?? freshSchedule(), shownAt)
      const days = studyDaysBetween(shownAt, s.due)
      return { 1: days, 2: days, 3: days, 4: days }
    },
    grade(grade: Grade, next: (s: S) => S) {
      if (!card) return
      const states = new Map(local)
      commit(withGrade(snap, states, grade, Math.min(MAX_CARD_MS, Date.now() - shownAt), next), states)
    },
    undo() {
      if (snap.undo.length === 0) return
      const states = new Map(local)
      commit(withUndo(snap, states), states)
    },
    /** Zmienia ostatnią ocenę bez pokazywania karty jeszcze raz. */
    amend(grade: Grade, next: (s: S) => S) {
      const last = snap.undo.at(-1)
      if (!last) return
      const states = new Map(local)
      commit(withGrade(withUndo(snap, states), states, grade, last.log.ms, next), states)
    },
    restartClock: () => setShownAt(Date.now()),
  }
}
