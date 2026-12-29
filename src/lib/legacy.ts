/**
 * Dane z pierwszej wersji Memory (baza Dexie „memora”, kopia z `app: 'memora'`, osobne kolekcje w Firestore).
 * Konwersja jest powtarzalna: te same dane wejściowe dają te same id i daty, więc można ją bezpiecznie ponowić.
 */
import type { Card, CardState, Deck, Grade, Media, ReviewLog, Session, SessionMode, Subject } from '../db/types'
import type { AppData } from './backup'
import { fromBase64 } from './bytes'
import { freshSchedule } from './sm2'

type Row = Record<string, unknown>

export interface LegacyData {
  subjects?: unknown
  decks?: unknown
  cards?: unknown
  sessions?: unknown
  /** Usunięcia zapisane przez starą wersję: { id, ts }. */
  tombstones?: unknown
}

export function isLegacyBackup(v: unknown): v is LegacyData & { exportedAt: unknown } {
  const o = v as Row | null
  return typeof o === 'object' && o !== null && o.app === 'memora' && Array.isArray(o.decks) && Array.isArray(o.cards)
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const list = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((r) => typeof r?.id === 'string') : [])
const base = (r: Row) => ({
  id: str(r.id),
  createdAt: num(r.createdAt),
  updatedAt: num(r.updatedAt),
  deletedAt: null,
  dirty: 1 as const,
})

function media(card: Row, kind: Media['kind']): Media | null {
  const src = str(card[kind])
  if (!src) return null
  const row = { ...base(card), id: `${str(card.id)}-${kind}`, kind }
  const m = /^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/s.exec(src)
  if (!m) return /^https?:/i.test(src) ? { ...row, mime: '', data: null, url: src } : null
  try {
    return { ...row, mime: m[1]!, data: fromBase64(m[2]!), url: null }
  } catch {
    return null
  }
}

const MODES: Record<string, SessionMode> = { flashcards: 'cards', learn: 'learn', test: 'test', match: 'match' }

export function convertLegacy(old: LegacyData): AppData {
  const removed = new Map(list(old.tombstones).map((r) => [str(r.id), num(r.ts)]))
  const kept = (rows: unknown) => list(rows).filter((r) => num(r.updatedAt) > (removed.get(str(r.id)) ?? -1))
  return convert({
    subjects: kept(old.subjects),
    decks: kept(old.decks),
    cards: kept(old.cards),
    sessions: old.sessions,
  })
}

function convert(old: LegacyData): AppData {
  const subjects = list(old.subjects).map((s): Subject => ({ ...base(s), name: str(s.name), color: str(s.color) }))
  const decks = list(old.decks).map(
    (d): Deck => ({
      ...base(d),
      title: str(d.title),
      description: str(d.description),
      subjectId: str(d.subjectId) || null,
      termLang: str(d.termLang),
      defLang: str(d.defLang),
      termVoice: str(d.termVoice),
      defVoice: str(d.defVoice),
      matchRecords: {},
    }),
  )
  const cards: Card[] = []
  const cardStates: CardState[] = []
  const reviewLogs: ReviewLog[] = []
  const allMedia: Media[] = []
  for (const c of list(old.cards)) {
    const image = media(c, 'image')
    const audio = media(c, 'audio')
    if (image) allMedia.push(image)
    if (audio) allMedia.push(audio)
    const deckId = str(c.deckId)
    cards.push({
      ...base(c),
      deckId,
      term: str(c.term),
      definition: str(c.definition),
      example: str(c.example),
      note: str(c.note),
      position: num(c.order),
      imageId: image?.id ?? null,
      audioId: audio?.id ?? null,
    })
    if (c.status !== 'learning' && c.status !== 'mastered') continue
    const recent = (Array.isArray(c.history) ? (c.history as Row[]) : []).map((h) => ({
      grade: Math.min(4, Math.max(1, num(h.g) + 1)) as Grade,
      ms: num(h.ms),
      at: num(h.t),
    }))
    cardStates.push({
      ...freshSchedule(),
      ...base(c),
      deckId,
      status: c.status,
      ease: Math.max(1.3, num(c.ease, 2.5)),
      interval: num(c.interval),
      reps: num(c.reps),
      lapses: num(c.lapses),
      correct: num(c.correct),
      wrong: num(c.wrong),
      totalMs: num(c.totalTimeMs),
      due: num(c.due),
      recent: recent.slice(-20),
      lastReviewedAt: num(c.lastReviewed) || null,
      introducedAt: recent[0]?.at ?? (num(c.lastReviewed) || num(c.createdAt)),
    })
    for (const h of recent) {
      reviewLogs.push({ ...base(c), id: `${str(c.id)}-${h.at}`, createdAt: h.at, updatedAt: h.at, cardId: str(c.id), deckId, grade: h.grade, ms: h.ms, mode: 'cards' })
    }
  }
  const sessions = list(old.sessions).map(
    (s): Session => ({
      ...base(s),
      createdAt: num(s.ts),
      updatedAt: num(s.ts),
      mode: MODES[str(s.mode)] ?? 'cards',
      deckId: str(s.deckId) || null,
      total: num(s.total),
      correct: num(s.correct),
      durationMs: num(s.durationMs),
    }),
  )
  return { subjects, decks, cards, cardStates, reviewLogs, sessions, media: allMedia, settings: [] }
}
