import Dexie, { type Table } from 'dexie'
import type { AppData } from '../lib/backup'
import { emptyData } from '../lib/backup'
import { studyDayStart } from '../lib/day'
import type { CardFields, ImportPlan, MediaPayload } from '../lib/importParser'
import { fromPayload } from '../lib/mediaPayload'
import { applyGrade, applyPractice, freshSchedule } from '../lib/sm2'
import { db } from './db'
import {
  SYNC_TABLES,
  type Base,
  type Card,
  type CardState,
  type Deck,
  type Grade,
  type Media,
  type ResumeEntry,
  type ReviewLog,
  type Session,
  type StudyMode,
  type Subject,
  type SyncTable,
} from './types'

export type Undo = () => Promise<void>
type AnyTable = Table<Base, string>
type Ids = Partial<Record<SyncTable, string[]>>

const allTables = () => SYNC_TABLES.map((t) => db[t])
const isLive = (r: Base) => r.deletedAt === null

export function newBase(): Base {
  const now = Date.now()
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now, deletedAt: null, dirty: 1 }
}

/** Znacznik zmiany; zawsze rośnie, nawet gdy zegar urządzenia się cofnie. */
const touched = (r: Base) => ({ updatedAt: Math.max(Date.now(), r.updatedAt + 1), dirty: 1 as const })

async function patch<T extends Base>(table: Table<T, string>, id: string, change: Partial<T>) {
  await db.transaction('rw', table, async () => {
    const r = await table.get(id)
    if (r) await table.put({ ...r, ...change, ...touched(r) })
  })
}

async function patchMany(table: AnyTable, ids: string[], change: object) {
  const rows = (await table.bulkGet(ids)).filter((r) => r !== undefined)
  await table.bulkPut(rows.map((r) => ({ ...r, ...change, ...touched(r) })))
}

async function softDelete(ids: Ids): Promise<Undo> {
  const entries = Object.entries(ids) as [SyncTable, string[]][]
  const mark = (deletedAt: number | null) =>
    db.transaction('rw', allTables(), async () => {
      for (const [name, list] of entries) await patchMany(db[name] as unknown as AnyTable, list, { deletedAt })
    })
  await mark(Date.now())
  return () => mark(null)
}

/* ---------- Dane urządzenia ---------- */

export const getMeta = async <T>(key: string) => (await db.meta.get(key))?.value as T | undefined
export const setMeta = async (key: string, value: unknown) => void (await db.meta.put({ key, value }))

/* ---------- Przedmioty ---------- */

export async function createSubject(name: string, color: string): Promise<Subject> {
  const s = { ...newBase(), name, color }
  await db.subjects.add(s)
  return s
}

export const updateSubject = (id: string, change: Partial<Subject>) => patch(db.subjects, id, change)

const subjectDecks = async (id: string) => (await db.decks.where('subjectId').equals(id).toArray()).filter(isLive)

export async function deleteSubject(id: string, withDecks: boolean): Promise<Undo> {
  const decks = (await subjectDecks(id)).map((d) => d.id)
  if (withDecks) {
    const ids = await deckContents(decks)
    return softDelete({ ...ids, subjects: [id] })
  }
  const move = (subjectId: string | null) => patchMany(db.decks as unknown as AnyTable, decks, { subjectId })
  const undo = await softDelete({ subjects: [id] })
  await move(null)
  return async () => {
    await undo()
    await move(id)
  }
}

export async function duplicateSubject(id: string) {
  const s = await db.subjects.get(id)
  if (!s) return
  const copy = await createSubject(copyName(s.name), s.color)
  for (const d of await subjectDecks(id)) await duplicateDeck(d.id, copy.id)
}

const copyName = (name: string) => `${name} (kopia)`

/* ---------- Zestawy ---------- */

export async function createDeck(d: Partial<Deck> & { title: string }): Promise<Deck> {
  const deck: Deck = {
    description: '',
    subjectId: null,
    termLang: '',
    defLang: '',
    termVoice: '',
    defVoice: '',
    ...d,
    matchRecords: {},
    ...newBase(),
  }
  await db.decks.add(deck)
  return deck
}

export const updateDeck = (id: string, change: Partial<Deck>) => patch(db.decks, id, change)

async function deckContents(deckIds: string[]): Promise<Ids> {
  const cards = (await db.cards.where('deckId').anyOf(deckIds).toArray()).filter(isLive)
  const states = (await db.cardStates.where('deckId').anyOf(deckIds).toArray()).filter(isLive)
  return { decks: deckIds, cards: cards.map((c) => c.id), cardStates: states.map((s) => s.id), media: cards.flatMap(mediaIds) }
}

const mediaIds = (c: Card) => [c.imageId, c.audioId].filter((x) => x !== null)

export const deleteDeck = async (id: string) => softDelete(await deckContents([id]))

/** Kopiuje zestaw z kartami i mediami, bez postępu. */
export async function duplicateDeck(id: string, subjectId?: string): Promise<Deck | undefined> {
  const d = await db.decks.get(id)
  if (!d) return
  const copy = await createDeck({ ...d, title: subjectId ? d.title : copyName(d.title), subjectId: subjectId ?? d.subjectId })
  const cards = await liveCards(id)
  const media = await deckMedia(cards)
  const newMedia: Media[] = []
  const clone = (mediaId: string | null) => {
    const m = mediaId && media.get(mediaId)
    if (!m) return null
    const c = { ...m, ...newBase() }
    newMedia.push(c)
    return c.id
  }
  const newCards = cards.map((c) => ({ ...c, ...newBase(), deckId: copy.id, imageId: clone(c.imageId), audioId: clone(c.audioId) }))
  await db.transaction('rw', db.cards, db.media, async () => {
    await db.media.bulkAdd(newMedia)
    await db.cards.bulkAdd(newCards)
  })
  return copy
}

export async function resetProgress(deckId: string): Promise<Undo> {
  const states = (await db.cardStates.where('deckId').equals(deckId).toArray()).filter(isLive)
  const ids = states.map((s) => s.id)
  await patchMany(db.cardStates as unknown as AnyTable, ids, freshSchedule())
  await db.resume.filter((r) => r.deckId === deckId).delete()
  return async () => {
    const now = await db.cardStates.bulkGet(ids)
    await db.cardStates.bulkPut(states.map((s, i) => ({ ...s, ...touched(now[i] ?? s) })))
  }
}

/* ---------- Karty ---------- */

export async function liveCards(deckId: string): Promise<Card[]> {
  const cards = await db.cards.where('deckId').equals(deckId).toArray()
  return cards.filter(isLive).sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
}

async function nextPosition(deckId: string) {
  return ((await liveCards(deckId)).at(-1)?.position ?? 0) + 1
}

const newCard = (deckId: string, f: CardFields, position: number): Card => ({
  ...newBase(),
  deckId,
  term: f.term,
  definition: f.definition,
  example: f.example,
  note: f.note,
  position,
  imageId: null,
  audioId: null,
})

export async function addCard(deckId: string, fields: Partial<CardFields> = {}): Promise<Card> {
  const card = newCard(deckId, { term: '', definition: '', example: '', note: '', ...fields }, await nextPosition(deckId))
  await db.cards.add(card)
  return card
}

export const updateCard = (id: string, change: Partial<Card>) => patch(db.cards, id, change)

export async function deleteCard(id: string): Promise<Undo> {
  const c = await db.cards.get(id)
  return softDelete({ cards: [id], cardStates: [id], media: c ? mediaIds(c) : [] })
}

/** Usuwa puste karty zostawione po edycji. */
export async function removeBlankCards(deckId: string) {
  const blank = (await liveCards(deckId)).filter((c) => !(c.term + c.definition + c.example + c.note).trim() && !c.imageId && !c.audioId)
  if (blank.length) await softDelete({ cards: blank.map((c) => c.id) })
}

export async function moveCard(deckId: string, cardId: string, toIndex: number) {
  await db.transaction('rw', db.cards, async () => {
    const cards = await liveCards(deckId)
    const card = cards.find((c) => c.id === cardId)
    if (!card) return
    const rest = cards.filter((c) => c.id !== cardId)
    const before = rest[toIndex - 1]?.position
    const after = rest[toIndex]?.position
    const position =
      before === undefined ? (after ?? 1) - 1 : after === undefined ? before + 1 : (before + after) / 2
    if (position !== before && position !== after) {
      await db.cards.put({ ...card, position, ...touched(card) })
      return
    }
    // Zabrakło miejsca między pozycjami: ponumeruj karty od nowa.
    rest.splice(toIndex, 0, card)
    await db.cards.bulkPut(rest.map((c, i) => ({ ...c, position: i + 1, ...touched(c) })))
  })
}

/* ---------- Media ---------- */

export type MediaContent = Pick<Media, 'kind' | 'mime' | 'data' | 'url'>

/** `content === null` usuwa plik z karty. */
export async function setCardMedia(cardId: string, content: MediaContent | null, kind = content?.kind) {
  const field = kind === 'audio' ? 'audioId' : 'imageId'
  await db.transaction('rw', db.cards, db.media, async () => {
    const card = await db.cards.get(cardId)
    if (!card) return
    const old = card[field]
    if (old) await patch(db.media, old, { deletedAt: Date.now(), data: null })
    const media = content && { ...content, ...newBase() }
    if (media) await db.media.add(media)
    await db.cards.put({ ...card, [field]: media?.id ?? null, ...touched(card) })
  })
}

export async function deckMedia(cards: readonly Card[]): Promise<Map<string, Media>> {
  const rows = await db.media.bulkGet(cards.flatMap(mediaIds))
  return new Map(rows.filter((m) => m !== undefined && isLive(m)).map((m) => [m!.id, m!]))
}

/* ---------- Import ---------- */

export async function importCards(deckId: string, plan: ImportPlan) {
  const start = await nextPosition(deckId)
  const media: Media[] = []
  let mediaFailed = 0
  const attach = (kind: Media['kind'], p: MediaPayload | undefined) => {
    if (!p) return null
    const content = fromPayload(kind, p)
    if (!content) {
      mediaFailed++
      return null
    }
    const m = { ...content, ...newBase() }
    media.push(m)
    return m.id
  }
  const cards = plan.add.map((r, i) => ({
    ...newCard(deckId, r, start + i),
    imageId: attach('image', r.image),
    audioId: attach('audio', r.audio),
  }))
  await db.transaction('rw', db.cards, db.media, async () => {
    const old = await db.cards.bulkGet(plan.update.map((u) => u.id))
    const updated = plan.update.flatMap(({ row }, i): Card[] => {
      const c = old[i]
      if (!c) return []
      return [
        {
          ...c,
          term: row.term,
          definition: row.definition,
          example: row.example || c.example,
          note: row.note || c.note,
          imageId: attach('image', row.image) ?? c.imageId,
          audioId: attach('audio', row.audio) ?? c.audioId,
          ...touched(c),
        },
      ]
    })
    const replaced = updated.flatMap((c, i) => mediaIds(old.filter((o) => o !== undefined)[i]!).filter((id) => id !== c.imageId && id !== c.audioId))
    await patchMany(db.media as unknown as AnyTable, replaced, { deletedAt: Date.now(), data: null })
    await db.cards.bulkAdd(cards)
    await db.cards.bulkPut(updated)
    await db.media.bulkAdd(media)
  })
  return { added: cards.length, updated: plan.update.length, mediaFailed }
}

/* ---------- Oceny ---------- */

interface GradeInput {
  card: Card
  prev: CardState | null
  grade: Grade
  ms: number
  mode: StudyMode
  /** Tylko pierwsza ocena karty w sesji zmienia harmonogram. */
  first: boolean
}

/** Wynik jest dostępny od razu, a zapis trwa w tle (`saved`), żeby nie opóźniać następnej karty. */
export function gradeCard({ card, prev, grade, ms, mode, first }: GradeInput): { state: CardState; log: ReviewLog; saved: Promise<unknown> } {
  const base = prev ?? { ...newBase(), ...freshSchedule(), id: card.id, deckId: card.deckId }
  const now = Date.now()
  const schedule = (first ? applyGrade : applyPractice)(base, grade, ms, now)
  const state: CardState = { ...base, ...schedule, deletedAt: null, ...touched(base) }
  const log: ReviewLog = { ...newBase(), cardId: card.id, deckId: card.deckId, grade, ms, mode }
  return { state, log, saved: saveGrade(state, log) }
}

export function undoGrade(card: Card, log: ReviewLog, prev: CardState | null) {
  const base = prev ?? { ...newBase(), ...freshSchedule(), id: card.id, deckId: card.deckId }
  const state = { ...base, ...touched({ ...base, updatedAt: Date.now() }) }
  const reversal: ReviewLog = { ...log, ...newBase(), undoOf: log.id }
  return { state, saved: saveGrade(state, reversal) }
}

const saveGrade = (state: CardState, log: ReviewLog) =>
  db.transaction('rw', db.cardStates, db.reviewLogs, async () => {
    await db.cardStates.put(state)
    await db.reviewLogs.add(log)
  })

/** Ile nowych kart zaczęto już dziś (limit jest wspólny dla wszystkich zestawów). */
export async function introducedToday(now = Date.now()) {
  const rows = await db.cardStates.where('introducedAt').aboveOrEqual(studyDayStart(now)).toArray()
  return rows.filter(isLive).length
}

export async function addSession(s: Omit<Session, keyof Base>): Promise<Undo> {
  const row = { ...s, ...newBase() }
  await db.sessions.add(row)
  return () => patch(db.sessions, row.id, { deletedAt: Date.now() })
}

export const saveResume = (r: Omit<ResumeEntry, 'updatedAt'>) => db.resume.put({ ...r, updatedAt: Date.now() })
export const clearResume = (key: string) => db.resume.delete(key)

/* ---------- Kopia i czyszczenie ---------- */

export async function readAll(): Promise<AppData> {
  const data = emptyData() as unknown as Record<SyncTable, Base[]>
  for (const t of SYNC_TABLES) data[t] = (await (db[t] as unknown as AnyTable).toArray()).filter(isLive)
  return data as unknown as AppData
}

/** `newer` działa jak `merge`, ale nie przywraca rekordów usuniętych później na tym urządzeniu. */
export async function restore(data: AppData, how: 'merge' | 'replace' | 'newer') {
  const linked = (await getMeta('syncUid')) !== undefined
  await db.transaction('rw', [...allTables(), db.resume], async () => {
    for (const name of SYNC_TABLES) {
      const table = db[name] as unknown as AnyTable
      const incoming = data[name] as Base[]
      const local = new Map((await table.toArray()).map((r) => [r.id, r]))
      if (how !== 'replace') {
        await table.bulkPut(
          incoming.flatMap((r): Base[] => {
            const mine = local.get(r.id)
            if (mine && (mine.deletedAt === null || how === 'newer') && mine.updatedAt >= r.updatedAt) return []
            // Kopia przywraca także to, co w międzyczasie usunięto.
            return [{ ...r, deletedAt: null, dirty: 1, updatedAt: mine?.deletedAt ? touched(mine).updatedAt : r.updatedAt }]
          }),
        )
        continue
      }
      if (linked) {
        const keep = new Set(incoming.map((r) => r.id))
        await patchMany(table, [...local.values()].filter((r) => isLive(r) && !keep.has(r.id)).map((r) => r.id), { deletedAt: Date.now() })
      } else await table.clear()
      await table.bulkPut(incoming.map((r) => ({ ...r, deletedAt: null, ...touched(local.get(r.id) ?? r) })))
    }
    if (how === 'replace') await db.resume.clear()
  })
}

/** Usuwa wszystkie dane z tego urządzenia, razem z bazą pierwszej wersji aplikacji. */
export async function wipeLocal() {
  await db.transaction('rw', [...allTables(), db.meta, db.resume], async () => {
    for (const t of [...allTables(), db.meta, db.resume]) await (t as unknown as AnyTable).clear()
  })
  for (const k of Object.keys(localStorage)) if (k.startsWith('memora.draft.')) localStorage.removeItem(k)
  await Dexie.delete('memora')
}

/** Bez synchronizacji ślady po usuniętych rekordach nie są potrzebne; zostają dobę na „Cofnij”. */
export async function purgeDeleted() {
  if ((await getMeta('syncUid')) !== undefined) return
  const limit = Date.now() - 86_400_000
  await db.transaction('rw', allTables(), async () => {
    for (const t of allTables()) await (t as unknown as AnyTable).filter((r) => r.deletedAt !== null && r.deletedAt < limit).delete()
  })
}
