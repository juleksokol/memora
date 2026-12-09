import Dexie, { type Table } from 'dexie'
import type { Card, Deck, Grade, StudySession, Subject, Tombstone } from './types'
import { schedule } from './srs'
import { uid } from './util'

class MemoraDB extends Dexie {
  subjects!: Table<Subject, string>
  decks!: Table<Deck, string>
  cards!: Table<Card, string>
  sessions!: Table<StudySession, string>
  tombstones!: Table<Tombstone, string>

  constructor() {
    super('memora')
    this.version(1).stores({
      subjects: 'id, updatedAt',
      decks: 'id, subjectId, updatedAt',
      cards: 'id, deckId, due, status, updatedAt',
      sessions: 'id, ts, deckId',
      tombstones: 'id, table',
    })
  }
}

export const db = new MemoraDB()

type Removable = 'subjects' | 'decks' | 'cards'

async function remove(table: Removable, ids: string[]) {
  if (!ids.length) return
  const ts = Date.now()
  await (db[table] as unknown as Table<{ id: string }, string>).bulkDelete(ids)
  await db.tombstones.bulkPut(ids.map((id) => ({ id, table, ts })))
}

export interface CardInput {
  term: string
  definition: string
  example?: string
  note?: string
  image?: string
  audio?: string
}

export function newCard(deckId: string, order: number, p: CardInput | Partial<Card> = {}): Card {
  const t = Date.now()
  return {
    term: '',
    definition: '',
    example: '',
    note: '',
    image: '',
    audio: '',
    ...p,
    id: uid(),
    deckId,
    order,
    status: 'new',
    ease: 2.5,
    interval: 0,
    reps: 0,
    lapses: 0,
    due: 0,
    lastReviewed: null,
    correct: 0,
    wrong: 0,
    totalTimeMs: 0,
    history: [],
    createdAt: t,
    updatedAt: t,
  }
}

/* ---------- przedmioty ---------- */

export async function createSubject(name: string, color: string): Promise<Subject> {
  const t = Date.now()
  const s: Subject = { id: uid(), name, color, createdAt: t, updatedAt: t }
  await db.subjects.add(s)
  return s
}

export async function updateSubject(id: string, patch: Partial<Subject>) {
  await db.subjects.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteSubject(id: string) {
  const decks = await db.decks.where('subjectId').equals(id).toArray()
  const t = Date.now()
  await db.decks.bulkPut(decks.map((d) => ({ ...d, subjectId: null, updatedAt: t })))
  await remove('subjects', [id])
}

export async function duplicateSubject(id: string) {
  const s = await db.subjects.get(id)
  if (!s) return
  const copy = await createSubject(`${s.name} (kopia)`, s.color)
  const decks = await db.decks.where('subjectId').equals(id).toArray()
  for (const d of decks) await duplicateDeck(d.id, copy.id)
}

/* ---------- zestawy ---------- */

export async function createDeck(p: Partial<Deck> = {}): Promise<Deck> {
  const t = Date.now()
  const d: Deck = {
    subjectId: null,
    title: 'Nowy zestaw',
    description: '',
    termLang: '',
    defLang: '',
    termVoice: '',
    defVoice: '',
    bestMatchMs: null,
    ...p,
    id: uid(),
    createdAt: t,
    updatedAt: t,
  }
  await db.decks.add(d)
  return d
}

export async function updateDeck(id: string, patch: Partial<Deck>) {
  await db.decks.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteDeck(id: string) {
  const ids = (await db.cards.where('deckId').equals(id).primaryKeys()) as string[]
  await remove('cards', ids)
  await remove('decks', [id])
}

export async function duplicateDeck(id: string, subjectId?: string | null): Promise<Deck | undefined> {
  const d = await db.decks.get(id)
  if (!d) return
  const { id: _id, ...rest } = d
  const copy = await createDeck({
    ...rest,
    title: subjectId === undefined ? `${d.title} (kopia)` : d.title,
    subjectId: subjectId === undefined ? d.subjectId : subjectId,
    bestMatchMs: null,
  })
  const cards = await db.cards.where('deckId').equals(id).sortBy('order')
  await db.cards.bulkAdd(
    cards.map((c, i) =>
      newCard(copy.id, i, {
        term: c.term,
        definition: c.definition,
        example: c.example,
        note: c.note,
        image: c.image,
        audio: c.audio,
      }),
    ),
  )
  return copy
}

export async function resetDeckProgress(id: string) {
  const cards = await db.cards.where('deckId').equals(id).toArray()
  const t = Date.now()
  await db.cards.bulkPut(
    cards.map((c) => ({
      ...c,
      status: 'new' as const,
      ease: 2.5,
      interval: 0,
      reps: 0,
      lapses: 0,
      due: 0,
      lastReviewed: null,
      correct: 0,
      wrong: 0,
      totalTimeMs: 0,
      history: [],
      updatedAt: t,
    })),
  )
}

/* ---------- karty ---------- */

export async function addCards(deckId: string, rows: CardInput[]) {
  const existing = await db.cards.where('deckId').equals(deckId).toArray()
  const base = existing.reduce((m, c) => Math.max(m, c.order), -1) + 1
  await db.cards.bulkAdd(rows.map((r, i) => newCard(deckId, base + i, r)))
  await db.decks.update(deckId, { updatedAt: Date.now() })
}

export async function updateCard(id: string, patch: Partial<Card>) {
  await db.cards.update(id, { ...patch, updatedAt: Date.now() })
}

export async function deleteCard(id: string) {
  await remove('cards', [id])
}

export async function reorderCards(ids: string[]) {
  const t = Date.now()
  await db.transaction('rw', db.cards, async () => {
    for (let i = 0; i < ids.length; i++) await db.cards.update(ids[i], { order: i, updatedAt: t })
  })
}

export async function reviewCard(card: Card, grade: Grade, ms: number): Promise<Card> {
  const patch = schedule(card, grade, ms)
  await db.cards.update(card.id, patch)
  return { ...card, ...patch }
}

export async function logSession(p: Omit<StudySession, 'id' | 'ts'>) {
  if (p.total <= 0) return
  await db.sessions.add({ ...p, id: uid(), ts: Date.now() })
}

/* ---------- kopia zapasowa ---------- */

export async function exportAll() {
  return {
    app: 'memora',
    version: 1,
    exportedAt: new Date().toISOString(),
    subjects: await db.subjects.toArray(),
    decks: await db.decks.toArray(),
    cards: await db.cards.toArray(),
    sessions: await db.sessions.toArray(),
  }
}

export async function importAll(data: unknown) {
  const d = data as Record<string, unknown>
  if (!d || d.app !== 'memora' || !Array.isArray(d.decks) || !Array.isArray(d.cards)) {
    throw new Error('To nie jest plik kopii zapasowej Memora.')
  }
  await db.transaction('rw', [db.subjects, db.decks, db.cards, db.sessions], async () => {
    await db.subjects.bulkPut((d.subjects as Subject[]) ?? [])
    await db.decks.bulkPut(d.decks as Deck[])
    await db.cards.bulkPut(d.cards as Card[])
    await db.sessions.bulkPut((d.sessions as StudySession[]) ?? [])
  })
}

export async function wipeAll() {
  await db.transaction('rw', [db.subjects, db.decks, db.cards, db.sessions, db.tombstones], async () => {
    const ts = Date.now()
    const tombs: Tombstone[] = [
      ...((await db.subjects.toCollection().primaryKeys()) as string[]).map((id) => ({ id, table: 'subjects' as const, ts })),
      ...((await db.decks.toCollection().primaryKeys()) as string[]).map((id) => ({ id, table: 'decks' as const, ts })),
      ...((await db.cards.toCollection().primaryKeys()) as string[]).map((id) => ({ id, table: 'cards' as const, ts })),
    ]
    await db.tombstones.bulkPut(tombs)
    await Promise.all([db.subjects.clear(), db.decks.clear(), db.cards.clear(), db.sessions.clear()])
  })
}
