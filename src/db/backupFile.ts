import { serializeBackup } from '../lib/backup'
import { downloadText } from '../ui/feedback'
import { getMeta, readAll, setMeta } from './repo'
import { db } from './db'

const DAY = 86_400_000
const REMIND_AFTER = 14 * DAY

export async function backupNow() {
  const now = Date.now()
  const day = new Date(now).toLocaleDateString('sv-SE')
  downloadText(`memora-kopia-${day}.json`, serializeBackup(await readAll(), now), 'application/json')
  await setMeta('lastBackupAt', now)
}

export const snoozeBackup = () => setMeta('backupSnoozedUntil', Date.now() + 7 * DAY)

export async function backupReminderDue(): Promise<boolean> {
  const now = Date.now()
  if (((await getMeta<number>('backupSnoozedUntil')) ?? 0) > now) return false
  const last = await getMeta<number>('lastBackupAt')
  if (last !== undefined) return now - last > REMIND_AFTER
  const firstUse = await getMeta<number>('firstUseAt')
  return firstUse !== undefined && now - firstUse > REMIND_AFTER && (await db.cards.count()) > 0
}
