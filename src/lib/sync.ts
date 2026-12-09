import { useEffect, useSyncExternalStore } from 'react'
import { collection, doc, getDocs, writeBatch } from 'firebase/firestore'
import type { Table } from 'dexie'
import { db } from './db'
import { firestore } from './firebase'
import { useAuthUser } from './auth'
import type { Tombstone } from './types'

const LAST_KEY = 'memora.lastSync'

interface Snap {
  status: 'idle' | 'syncing' | 'error'
  last: number
  error: string
}

let snap: Snap = { status: 'idle', last: Number(localStorage.getItem(LAST_KEY) || 0), error: '' }
const subs = new Set<() => void>()
function set(p: Partial<Snap>) {
  snap = { ...snap, ...p }
  subs.forEach((f) => f())
}

export function useSyncStatus(): Snap {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => {
        subs.delete(cb)
      }
    },
    () => snap,
  )
}

type Row = { id: string; updatedAt?: number; ts?: number }
const version = (r: Row | undefined) => r?.updatedAt ?? r?.ts ?? 0

async function pushDocs(uid: string, name: string, items: Row[]) {
  const fs = firestore!
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(fs)
    for (const item of items.slice(i, i + 400)) {
      // JSON round-trip usuwa pola undefined, których Firestore nie przyjmuje
      batch.set(doc(fs, 'users', uid, name, item.id), JSON.parse(JSON.stringify(item)))
    }
    await batch.commit()
  }
}

let running = false

export async function syncNow(uid: string) {
  if (!firestore || running) return
  running = true
  set({ status: 'syncing', error: '' })
  try {
    const fs = firestore
    const col = (name: string) => collection(fs, 'users', uid, name)

    // 1) usunięcia (tombstones)
    const remoteTombs = (await getDocs(col('tombstones'))).docs.map((d) => d.data() as Tombstone)
    const localTombs = await db.tombstones.toArray()
    const tombs = new Map<string, Tombstone>()
    for (const t of [...remoteTombs, ...localTombs]) {
      const old = tombs.get(t.id)
      if (!old || old.ts < t.ts) tombs.set(t.id, t)
    }
    for (const t of tombs.values()) {
      const tbl = db[t.table] as unknown as Table<Row, string>
      const row = await tbl.get(t.id)
      if (row && (row.updatedAt ?? 0) <= t.ts) await tbl.delete(t.id)
    }
    await db.tombstones.bulkPut([...tombs.values()])
    const remoteIds = new Set(remoteTombs.map((t) => t.id))
    await pushDocs(uid, 'tombstones', localTombs.filter((t) => !remoteIds.has(t.id)))

    // 2) dane: wygrywa nowszy updatedAt
    for (const name of ['subjects', 'decks', 'cards', 'sessions'] as const) {
      const tbl = db[name] as unknown as Table<Row, string>
      const remote = (await getDocs(col(name))).docs.map((d) => d.data() as Row)
      const local = await tbl.toArray()
      const lMap = new Map(local.map((r) => [r.id, r]))
      const rMap = new Map(remote.map((r) => [r.id, r]))
      const down = remote.filter((r) => !tombs.has(r.id) && version(r) > version(lMap.get(r.id)))
      const up = local.filter((r) => !rMap.has(r.id) || version(r) > version(rMap.get(r.id)))
      if (down.length) await tbl.bulkPut(down)
      if (up.length) await pushDocs(uid, name, up)
    }

    const now = Date.now()
    localStorage.setItem(LAST_KEY, String(now))
    set({ status: 'idle', last: now })
  } catch (e) {
    set({ status: 'error', error: e instanceof Error ? e.message : String(e) })
  } finally {
    running = false
  }
}

export function useAutoSync() {
  const user = useAuthUser()
  const uid = user?.uid
  useEffect(() => {
    if (!uid) return
    const run = () => void syncNow(uid)
    run()
    const id = window.setInterval(run, 120_000)
    window.addEventListener('online', run)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('online', run)
    }
  }, [uid])
}
