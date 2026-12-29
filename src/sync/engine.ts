/**
 * Synchronizacja z Firestore. Wszystkie rekordy leżą w jednej kolekcji `users/{uid}/records`,
 * więc sprawdzenie, czy są nowości, to jedno zapytanie. Dokument:
 *   t: tabela, p: rekord jako JSON, b: bajty pliku (tylko media), s: czas serwera (kursor).
 */
import {
  Bytes,
  collection,
  doc,
  documentId,
  getDocs,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import type { Table } from 'dexie'
import { db } from '../db/db'
import { getMeta, restore, setMeta } from '../db/repo'
import { SYNC_TABLES, type Base, type Media, type SyncTable } from '../db/types'
import { convertLegacy } from '../lib/legacy'
import { mergeRecord } from '../lib/merge'

const PAGE = 500
const MAX_BATCH_DOCS = 400
const MAX_BATCH_BYTES = 5_000_000

interface Cursor {
  seconds: number
  nanoseconds: number
  id: string
}

const table = (name: SyncTable) => db[name] as unknown as Table<Base, string>
const records = (fs: Firestore, uid: string) => collection(fs, 'users', uid, 'records')

function encode(name: SyncTable, row: Base) {
  const { dirty: _dirty, ...rest } = row
  void _dirty
  const data = name === 'media' ? (row as Media).data : null
  const p = JSON.stringify(name === 'media' ? { ...rest, data: null } : rest)
  return { size: p.length + (data?.length ?? 0) + 200, body: { t: name, p, ...(data && { b: Bytes.fromUint8Array(data) }) } }
}

function decode(d: Record<string, unknown>): { name: SyncTable; row: Base } | null {
  if (!SYNC_TABLES.includes(d.t as SyncTable) || typeof d.p !== 'string') return null
  const row = JSON.parse(d.p) as Base
  if (d.b instanceof Bytes) (row as Media).data = new Uint8Array(d.b.toUint8Array())
  return { name: d.t as SyncTable, row }
}

async function pull(fs: Firestore, uid: string): Promise<number> {
  let received = 0
  for (;;) {
    const cursor = await getMeta<Cursor>('syncCursor')
    const base = query(records(fs, uid), orderBy('s'), orderBy(documentId()), limit(PAGE))
    const page = await getDocsFromServer(cursor ? query(base, startAfter(new Timestamp(cursor.seconds, cursor.nanoseconds), cursor.id)) : base)
    const last = page.docs.at(-1)
    if (!last) return received
    received += page.size
    const incoming = page.docs.map((d) => decode(d.data())).filter((r) => r !== null)
    await db.transaction('rw', [...SYNC_TABLES.map((n) => db[n]), db.meta], async () => {
      for (const { name, row } of incoming) {
        const merged = mergeRecord(name, await table(name).get(row.id), row)
        if (merged) await table(name).put(merged)
      }
      const s = last.get('s') as Timestamp
      await setMeta('syncCursor', { seconds: s.seconds, nanoseconds: s.nanoseconds, id: last.id } satisfies Cursor)
    })
    if (page.size < PAGE) return received
  }
}

async function push(fs: Firestore, uid: string) {
  for (const name of SYNC_TABLES) {
    const rows = await table(name).where('dirty').equals(1).toArray()
    for (let i = 0; i < rows.length; ) {
      const batch = writeBatch(fs)
      const sent: Base[] = []
      for (let bytes = 0; i < rows.length && sent.length < MAX_BATCH_DOCS; i++) {
        const { size, body } = encode(name, rows[i]!)
        if (sent.length && bytes + size > MAX_BATCH_BYTES) break
        bytes += size
        batch.set(doc(records(fs, uid), `${name}_${rows[i]!.id}`), { ...body, s: serverTimestamp() })
        sent.push(rows[i]!)
      }
      await batch.commit()
      await db.transaction('rw', table(name), async () => {
        for (const r of sent) {
          const now = await table(name).get(r.id)
          // Rekord zmieniony w trakcie wysyłania poczeka na następną synchronizację.
          if (now && now.updatedAt === r.updatedAt) await table(name).update(r.id, { dirty: 0 })
        }
      })
    }
  }
}

const LEGACY = ['subjects', 'decks', 'cards', 'sessions', 'tombstones'] as const

/** Dane, które na to konto wysłała pierwsza wersja Memory. Niczego w nich nie zmienia. */
async function pullLegacy(fs: Firestore, uid: string) {
  const read = async (name: string) => (await getDocsFromServer(collection(fs, 'users', uid, name))).docs.map((d) => d.data())
  const [subjects, decks, cards, sessions, tombstones] = await Promise.all(LEGACY.map(read))
  const local = (await getMeta<object[]>('legacyTombstones')) ?? []
  await restore(convertLegacy({ subjects, decks, cards, sessions, tombstones: [...tombstones!, ...local] }), 'newer')
}

/** Przypisuje dane tego urządzenia do konta; pierwsza synchronizacja scali je z chmurą. */
export async function linkAccount(uid: string) {
  await db.transaction('rw', [...SYNC_TABLES.map((n) => db[n]), db.meta], async () => {
    for (const name of SYNC_TABLES) await table(name).toCollection().modify({ dirty: 1 })
    await db.meta.delete('syncCursor')
    await setMeta('syncUid', uid)
  })
}

export async function syncOnce(fs: Firestore, uid: string) {
  const first = (await getMeta('syncCursor')) === undefined
  const received = await pull(fs, uid)
  if (first && received === 0) await pullLegacy(fs, uid)
  await push(fs, uid)
  await setMeta('lastSyncAt', Date.now())
}

export async function deleteCloud(fs: Firestore, uid: string) {
  for (const name of ['records', ...LEGACY]) {
    for (;;) {
      const page = await getDocs(query(collection(fs, 'users', uid, name), limit(MAX_BATCH_DOCS)))
      if (page.empty) break
      const batch = writeBatch(fs)
      page.docs.forEach((d) => batch.delete(d.ref))
      await batch.commit()
    }
  }
}
