import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../src/db/db'
import { applyDrafts, saveDraft } from '../../src/db/drafts'
import { migrateLegacyDb } from '../../src/db/migrateLegacy'
import * as repo from '../../src/db/repo'
import { deckToJson } from '../../src/lib/exporter'
import { parseImport, planImport } from '../../src/lib/importParser'

const row = (term: string, definition = 'd') => ({ term, definition, example: 'e', note: 'n' })
const live = async (deckId: string) => repo.liveCards(deckId)

beforeEach(async () => {
  await repo.wipeLocal()
  localStorage.clear()
})

describe('zestawy i przedmioty', () => {
  it('usunięcie zestawu i cofnięcie przywraca karty z postępem', async () => {
    const deck = await repo.createDeck({ title: 'T' })
    const card = await repo.addCard(deck.id, row('a'))
    await repo.gradeCard({ card, prev: null, grade: 3, ms: 5, mode: 'cards', first: true }).saved
    const undo = await repo.deleteDeck(deck.id)
    expect(await live(deck.id)).toHaveLength(0)
    expect((await db.cardStates.get(card.id))!.deletedAt).not.toBeNull()
    await undo()
    expect(await live(deck.id)).toHaveLength(1)
    expect(await db.cardStates.get(card.id)).toMatchObject({ deletedAt: null, interval: 1 })
  })
  it('usunięcie przedmiotu przenosi zestawy albo je usuwa', async () => {
    for (const withDecks of [false, true]) {
      const s = await repo.createSubject('S', '#fff')
      const d = await repo.createDeck({ title: 'T', subjectId: s.id })
      const undo = await repo.deleteSubject(s.id, withDecks)
      expect(await db.decks.get(d.id)).toMatchObject(withDecks ? { subjectId: s.id } : { subjectId: null, deletedAt: null })
      expect((await db.decks.get(d.id))!.deletedAt !== null).toBe(withDecks)
      await undo()
      expect(await db.decks.get(d.id)).toMatchObject({ subjectId: s.id, deletedAt: null })
      expect((await db.subjects.get(s.id))!.deletedAt).toBeNull()
    }
  })
  it('duplikat ma własne karty i media, bez postępu', async () => {
    const s = await repo.createSubject('S', '#fff')
    const d = await repo.createDeck({ title: 'T', subjectId: s.id })
    const c = await repo.addCard(d.id, row('a'))
    await repo.setCardMedia(c.id, { kind: 'image', mime: 'image/webp', data: new Uint8Array([1]), url: null })
    await repo.duplicateSubject(s.id)
    const copy = (await db.decks.toArray()).find((x) => x.id !== d.id)!
    const cards = await live(copy.id)
    expect(cards[0]).toMatchObject({ term: 'a', deckId: copy.id })
    expect(cards[0]!.imageId).not.toBe((await db.cards.get(c.id))!.imageId)
    expect((await db.media.get(cards[0]!.imageId!))!.data).toEqual(new Uint8Array([1]))
    expect(await db.cardStates.count()).toBe(0)
  })
  it('przesuwanie kart zmienia tylko pozycję przesuniętej', async () => {
    const d = await repo.createDeck({ title: 'T' })
    for (const t of ['a', 'b', 'c']) await repo.addCard(d.id, row(t))
    const [, b, c] = await live(d.id)
    await repo.moveCard(d.id, c!.id, 0)
    expect((await live(d.id)).map((x) => x.term)).toEqual(['c', 'a', 'b'])
    expect((await db.cards.get(b!.id))!.updatedAt).toBe(b!.updatedAt)
  })
})

describe('oceny', () => {
  it('druga ocena w sesji nie zmienia harmonogramu, a cofnięcie przywraca stan', async () => {
    const d = await repo.createDeck({ title: 'T' })
    const card = await repo.addCard(d.id, row('a'))
    const one = repo.gradeCard({ card, prev: null, grade: 1, ms: 5, mode: 'turbo', first: true })
    const two = repo.gradeCard({ card, prev: one.state, grade: 4, ms: 5, mode: 'turbo', first: false })
    expect(two.state).toMatchObject({ interval: 0, lapses: 1, correct: 1, wrong: 1 })
    await repo.undoGrade(card, two.log, one.state).saved
    await repo.undoGrade(card, one.log, null).saved
    expect(await db.cardStates.get(card.id)).toMatchObject({ status: 'new', introducedAt: null })
    expect(await db.reviewLogs.count()).toBe(4)
    expect(await repo.introducedToday()).toBe(0)
  })
  it('reset postępu można cofnąć', async () => {
    const d = await repo.createDeck({ title: 'T' })
    const card = await repo.addCard(d.id, row('a'))
    await repo.gradeCard({ card, prev: null, grade: 3, ms: 5, mode: 'cards', first: true }).saved
    const undo = await repo.resetProgress(d.id)
    expect((await db.cardStates.get(card.id))!.status).toBe('new')
    await undo()
    expect((await db.cardStates.get(card.id))!.interval).toBe(1)
  })
})

it('eksport JSON, usunięcie i import odtwarzają zestaw z mediami', async () => {
  const d = await repo.createDeck({ title: 'T', termLang: 'en-US' })
  const c = await repo.addCard(d.id, row('a', ''))
  await repo.addCard(d.id, row('b'))
  await repo.setCardMedia(c.id, { kind: 'image', mime: 'image/webp', data: new Uint8Array([1, 2, 255]), url: null })
  await repo.setCardMedia(c.id, { kind: 'audio', mime: 'audio/mpeg', data: new Uint8Array([9]), url: null })
  const json = deckToJson(d, null, await live(d.id), await repo.deckMedia(await live(d.id)))
  await repo.deleteDeck(d.id)
  const parsed = parseImport(json)
  const copy = await repo.createDeck({ title: parsed.meta.title!, termLang: parsed.meta.termLang! })
  const r = await repo.importCards(copy.id, planImport([], parsed.rows, 'skip'))
  expect(r).toEqual({ added: 2, updated: 0, mediaFailed: 0 })
  const cards = await live(copy.id)
  expect(cards.map((x) => [x.term, x.definition, x.example, x.note])).toEqual([['a', '', 'e', 'n'], ['b', 'd', 'e', 'n']])
  expect((await db.media.get(cards[0]!.imageId!))!.data).toEqual(new Uint8Array([1, 2, 255]))
  expect(await db.media.get(cards[0]!.audioId!)).toMatchObject({ mime: 'audio/mpeg' })
})

describe('kopia', () => {
  it('scalanie przywraca usunięte i nie nadpisuje nowszych', async () => {
    const d = await repo.createDeck({ title: 'T' })
    const a = await repo.addCard(d.id, row('a'))
    const b = await repo.addCard(d.id, row('b'))
    const copy = await repo.readAll()
    await repo.deleteCard(a.id)
    await repo.updateCard(b.id, { term: 'b2' })
    await repo.restore(copy, 'merge')
    expect((await live(d.id)).map((x) => x.term)).toEqual(['a', 'b2'])
  })
  it('zastąpienie zostawia tylko dane z kopii i propaguje usunięcia do chmury', async () => {
    const d = await repo.createDeck({ title: 'T' })
    const copy = await repo.readAll()
    const extra = await repo.createDeck({ title: 'X' })
    await repo.setMeta('syncUid', 'u')
    await repo.restore(copy, 'replace')
    expect(await db.decks.get(extra.id)).toMatchObject({ dirty: 1, deletedAt: expect.any(Number) })
    expect(await db.decks.get(d.id)).toMatchObject({ dirty: 1, deletedAt: null })
  })
})

it('niezapisany tekst wraca po zamknięciu karty przeglądarki', async () => {
  const d = await repo.createDeck({ title: 'T' })
  const c = await repo.addCard(d.id, row('a'))
  saveDraft(c.id, { term: 'dopisane', definition: 'd', example: '', note: '' })
  await applyDrafts()
  expect((await db.cards.get(c.id))!.term).toBe('dopisane')
  expect(Object.keys(localStorage)).toHaveLength(0)
})

it('dane z poprzedniej wersji aplikacji są przenoszone raz', async () => {
  const old = new Dexie('memora')
  old.version(1).stores({ subjects: 'id, updatedAt', decks: 'id, subjectId, updatedAt', cards: 'id, deckId, due, status, updatedAt', sessions: 'id, ts, deckId', tombstones: 'id, table' })
  await old.table('decks').add({ id: 'd', title: 'Stary', createdAt: 1, updatedAt: 1 })
  await old.table('cards').add({ id: 'c', deckId: 'd', order: 0, term: 'a', definition: 'b', status: 'new', createdAt: 1, updatedAt: 1 })
  old.close()
  await migrateLegacyDb()
  expect(await live('d')).toMatchObject([{ term: 'a' }])
  await repo.deleteDeck('d')
  await migrateLegacyDb()
  expect(await live('d')).toHaveLength(0)
  expect(await Dexie.exists('memora')).toBe(true)
})
