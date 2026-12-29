import { backupNow } from '../db/backupFile'
import { getMeta, wipeLocal, setMeta } from '../db/repo'
import { db } from '../db/db'
import { t } from '../strings'
import { createStore } from '../ui/store'
import { cloudConfigured } from './config'

const INTERVAL = 120_000

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'conflict'

export interface SyncState {
  /** undefined = jeszcze nie wiadomo. */
  user: { uid: string; email: string | null } | null | undefined
  status: SyncStatus
  error: string
}

export const syncState = createStore<SyncState>({ user: cloudConfigured ? undefined : null, status: 'off', error: '' })
const update = (p: Partial<SyncState>) => syncState.set({ ...syncState.get(), ...p })

const load = () => Promise.all([import('./firebase'), import('./engine')])

export function errorText(e: unknown): string {
  const code = (e as { code?: string } | null)?.code ?? ''
  return t.account.errors[code] ?? (code || (e instanceof Error ? e.message : t.common.failed))
}

/** Kursor i pliki to nie dane użytkownika; pytamy tylko, gdy jest co pomieszać. */
const hasData = async () => (await db.decks.count()) + (await db.subjects.count()) > 0

export async function syncNow() {
  const user = syncState.get().user
  if (!user || syncState.get().status === 'syncing') return
  const owner = await getMeta<string>('syncUid')
  if (owner !== undefined && owner !== user.uid && (await hasData())) return update({ status: 'conflict' })
  if (!navigator.onLine) return update({ status: 'offline' })
  update({ status: 'syncing', error: '' })
  try {
    const [{ firestore }, engine] = await load()
    const run = async () => {
      if (owner !== user.uid) await engine.linkAccount(user.uid)
      await engine.syncOnce(firestore, user.uid)
    }
    // Dwie otwarte karty przeglądarki nie synchronizują się naraz.
    if (navigator.locks) await navigator.locks.request('memora-sync', run)
    else await run()
    update({ status: 'idle' })
  } catch (e) {
    const offline = !navigator.onLine || (e as { code?: string }).code === 'unavailable'
    update(offline ? { status: 'offline' } : { status: 'error', error: errorText(e) })
  }
}

export function startSync() {
  if (!cloudConfigured) return
  void import('./firebase').then(
    ({ onUser }) =>
      onUser((u) => {
        update({ user: u && { uid: u.uid, email: u.email }, status: u ? 'idle' : 'off', error: '' })
        void syncNow()
      }),
    () => update({ user: null }),
  )
  setInterval(() => {
    if (document.visibilityState === 'visible' && syncState.get().status !== 'conflict') void syncNow()
  }, INTERVAL)
  window.addEventListener('online', () => void syncNow())
}

export async function resolveConflict(choice: 'replace' | 'merge') {
  const user = syncState.get().user
  if (!user) return
  if (choice === 'replace') {
    await backupNow()
    await wipeLocal()
    await setMeta('legacyMigrated', true)
  }
  const { linkAccount } = await import('./engine')
  await linkAccount(user.uid)
  update({ status: 'idle' })
  await syncNow()
}

export async function signOut() {
  const { logOut } = await import('./firebase')
  await logOut()
}

export async function wipeEverything(cloudToo: boolean) {
  const user = syncState.get().user
  if (user) {
    if (cloudToo) {
      const [{ firestore }, { deleteCloud }] = await load()
      await deleteCloud(firestore, user.uid)
    }
    await signOut()
  }
  await wipeLocal()
}
