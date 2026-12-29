import type { Base, SyncTable } from '../db/types'

/**
 * Łączy rekord z chmury z lokalnym. Zwraca rekord do zapisania albo null, gdy nic się nie zmienia.
 * Wygrywa nowszy `updatedAt`; wpisy historii są niezmienne, więc tylko się sumują.
 */
export function mergeRecord<T extends Base>(table: SyncTable, local: T | undefined, remote: T): T | null {
  if (!local) return { ...remote, dirty: 0 }
  if (table === 'reviewLogs') {
    if (remote.deletedAt && !local.deletedAt) return { ...local, deletedAt: remote.deletedAt, dirty: 0 }
    return null
  }
  if (remote.updatedAt > local.updatedAt) return { ...remote, dirty: 0 }
  // Chmura ma starszą wersję niż to urządzenie: wyślij swoją ponownie.
  if (remote.updatedAt < local.updatedAt && local.dirty === 0) return { ...local, dirty: 1 }
  return null
}
