import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../src/db/db'
import * as repo from '../../src/db/repo'
import type { AppData } from '../../src/lib/backup'
import { SYNC_TABLES } from '../../src/db/types'
import { deleteCloud, linkAccount, syncOnce } from '../../src/sync/engine'

let env: RulesTestEnvironment
const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore
const row = (term: string) => ({ term, definition: 'd', example: '', note: '' })

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-memora', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } })
})
afterAll(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await repo.wipeLocal()
})

/** Udaje drugie urządzenie: zapisuje stan bazy i podmienia go na inny. */
type Device = Record<string, object[]>
async function snapshot(): Promise<Device> {
  const out: Device = {}
  for (const t of [...SYNC_TABLES, 'meta'] as const) out[t] = await db.table(t).toArray()
  return out
}
async function switchTo(device: Device | null) {
  await repo.wipeLocal()
  if (device) for (const [t, rows] of Object.entries(device)) await db.table(t).bulkPut(rows)
}
async function firstLogin(uid = 'ala') {
  await linkAccount(uid)
  await syncOnce(as(uid), uid)
}
const sync = (uid = 'ala') => syncOnce(as(uid), uid)
const terms = async () => (await db.cards.toArray()).filter((c) => !c.deletedAt).map((c) => c.term).sort()
const cloudSize = async () => (await getDocs(collection(as('ala'), 'users/ala/records'))).size

describe('reguły', () => {
  it('dostęp ma tylko zalogowany właściciel', async () => {
    const path = 'users/ala/records/x'
    await assertSucceeds(setDoc(doc(as('ala'), path), { a: 1 }))
    await assertSucceeds(getDoc(doc(as('ala'), path)))
    await assertFails(getDoc(doc(as('ola'), path)))
    await assertFails(setDoc(doc(as('ola'), path), { a: 2 }))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, path)))
    await assertFails(setDoc(doc(as('ala'), 'inne/x'), { a: 1 }))
  })
})

describe('synchronizacja', () => {
  it('pierwsze logowanie scala dane z dwóch urządzeń, razem z plikami', async () => {
    const d1 = await repo.createDeck({ title: 'Telefon' })
    const c = await repo.addCard(d1.id, row('a'))
    const bytes = new Uint8Array(500_000).map((_, i) => i % 251)
    await repo.setCardMedia(c.id, { kind: 'image', mime: 'image/webp', data: bytes, url: null })
    await firstLogin()
    const phone = await snapshot()

    await switchTo(null)
    await repo.addCard((await repo.createDeck({ title: 'Komputer' })).id, row('b'))
    await firstLogin()
    expect(await terms()).toEqual(['a', 'b'])
    const media = (await db.media.toArray())[0]!
    expect(Buffer.from(media.data!).equals(Buffer.from(bytes))).toBe(true)

    await switchTo(phone)
    await sync()
    expect(await terms()).toEqual(['a', 'b'])
  })

  it('wysyła tylko zmiany, a własny zapis nie wraca jako zmiana', async () => {
    const d = await repo.createDeck({ title: 'T' })
    const cards = []
    for (const x of ['a', 'b', 'c']) cards.push(await repo.addCard(d.id, row(x)))
    await firstLogin()
    expect(await db.cards.where('dirty').equals(1).count()).toBe(0)
    await sync()
    const cursor = await repo.getMeta('syncCursor')
    await sync()
    expect(await repo.getMeta('syncCursor')).toEqual(cursor)
    await repo.updateCard(cards[0]!.id, { term: 'a2' })
    expect(await db.cards.where('dirty').equals(1).count()).toBe(1)
    await sync()
    expect(await db.cards.where('dirty').equals(1).count()).toBe(0)
    expect(await cloudSize()).toBe(4)
  })

  it('konflikt: wygrywa nowsza zmiana, usunięcia się propagują, historia się sumuje', async () => {
    const d = await repo.createDeck({ title: 'T' })
    const [a, b] = [await repo.addCard(d.id, row('a')), await repo.addCard(d.id, row('b'))]
    await firstLogin()
    const phone = await snapshot()

    await repo.updateCard(a.id, { term: 'starsza' })
    await repo.deleteCard(b.id)
    await repo.gradeCard({ card: a, prev: null, grade: 3, ms: 1, mode: 'cards', first: true }).saved
    await sync()
    const computer = await snapshot()

    await switchTo(phone)
    await new Promise((r) => setTimeout(r, 5))
    await repo.updateCard(a.id, { term: 'nowsza' })
    await repo.gradeCard({ card: a, prev: null, grade: 1, ms: 1, mode: 'cards', first: true }).saved
    await sync()
    expect(await terms()).toEqual(['nowsza'])
    expect(await db.reviewLogs.count()).toBe(2)

    await switchTo(computer)
    await sync()
    expect(await terms()).toEqual(['nowsza'])
    expect(await db.reviewLogs.count()).toBe(2)
    expect((await db.cardStates.get(a.id))!.lapses).toBe(1)
  })

  it('ponad 500 rekordów przechodzi przez stronicowanie', async () => {
    const d = await repo.createDeck({ title: 'T' })
    const add = Array.from({ length: 1200 }, (_, i) => row(`t${i}`))
    await repo.importCards(d.id, { add, update: [], valid: 1200, invalid: 0, duplicates: 0, duplicateRows: new Set() })
    await firstLogin()
    await switchTo(null)
    await firstLogin()
    expect(await terms()).toHaveLength(1200)
  })

  it('przejmuje dane zapisane w chmurze przez pierwszą wersję aplikacji', async () => {
    const fs = as('ala')
    await setDoc(doc(fs, 'users/ala/decks/d'), { id: 'd', title: 'Stary', createdAt: 1, updatedAt: 1 })
    for (const id of ['c1', 'c2']) await setDoc(doc(fs, `users/ala/cards/${id}`), { id, deckId: 'd', order: 0, term: id, definition: 'x', status: 'new', createdAt: 1, updatedAt: 1 })
    await setDoc(doc(fs, 'users/ala/tombstones/c2'), { id: 'c2', table: 'cards', ts: 5 })
    await firstLogin()
    expect(await terms()).toEqual(['c1'])
    expect(await cloudSize()).toBe(2)
    await repo.deleteDeck('d')
    await sync()
    await switchTo(null)
    await firstLogin()
    expect(await terms()).toEqual([])
  })

  it('zastąpienie danych z kopii usuwa resztę także na drugim urządzeniu', async () => {
    const d = await repo.createDeck({ title: 'T' })
    await repo.addCard(d.id, row('a'))
    const copy: AppData = await repo.readAll()
    await repo.addCard(d.id, row('b'))
    await firstLogin()
    const phone = await snapshot()
    await repo.restore(copy, 'replace')
    await sync()
    await switchTo(phone)
    await sync()
    expect(await terms()).toEqual(['a'])
  })

  it('usunięcie danych z chmury', async () => {
    await repo.createDeck({ title: 'T' })
    await firstLogin()
    await deleteCloud(as('ala'), 'ala')
    expect(await cloudSize()).toBe(0)
  })
})
