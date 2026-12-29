import type { Card, CardState, Deck, Media, ReviewLog, Session, Settings, Subject } from '../db/types'
import { SYNC_TABLES } from '../db/types'
import { fromBase64, toBase64 } from './bytes'
import { convertLegacy, isLegacyBackup } from './legacy'

export const BACKUP_VERSION = 2

export interface AppData {
  subjects: Subject[]
  decks: Deck[]
  cards: Card[]
  cardStates: CardState[]
  reviewLogs: ReviewLog[]
  sessions: Session[]
  media: Media[]
  settings: Settings[]
}

export const emptyData = (): AppData => ({
  subjects: [], decks: [], cards: [], cardStates: [], reviewLogs: [], sessions: [], media: [], settings: [],
})

export interface Backup {
  exportedAt: number
  data: AppData
}

export class BackupError extends Error {
  code: 'notBackup' | 'tooNew'
  constructor(code: 'notBackup' | 'tooNew') {
    super(code)
    this.code = code
  }
}

export function serializeBackup(data: AppData, now: number): string {
  const media = data.media.map((m) => ({ ...m, data: m.data && toBase64(m.data) }))
  return JSON.stringify({ format: 'memora-backup', version: BACKUP_VERSION, exportedAt: now, data: { ...data, media } })
}

const REQUIRED: Partial<Record<keyof AppData, string[]>> = {
  subjects: ['name'],
  decks: ['title'],
  cards: ['deckId', 'term', 'definition'],
  cardStates: ['deckId', 'status'],
  reviewLogs: ['cardId'],
  sessions: ['mode'],
  media: ['kind'],
}

export function parseBackup(text: string): Backup {
  let raw: Record<string, unknown> | null
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('notBackup')
  }
  if (isLegacyBackup(raw)) return { exportedAt: Date.parse(String(raw.exportedAt)) || 0, data: convertLegacy(raw) }
  if (raw?.format !== 'memora-backup' || typeof raw.data !== 'object' || raw.data === null) throw new BackupError('notBackup')
  if (Number(raw.version) > BACKUP_VERSION) throw new BackupError('tooNew')
  const src = raw.data as Record<string, unknown>
  const data = emptyData()
  for (const table of SYNC_TABLES) {
    const rows = src[table] ?? []
    const fields = REQUIRED[table] ?? []
    const valid =
      Array.isArray(rows) &&
      rows.every((r) => r && typeof r.id === 'string' && typeof r.updatedAt === 'number' && fields.every((f) => typeof r[f] === 'string'))
    if (!valid) throw new BackupError('notBackup')
    ;(data as unknown as Record<string, unknown[]>)[table] = rows
  }
  try {
    data.media = data.media.map((m) => ({ ...m, data: m.data && fromBase64(m.data as unknown as string) }))
  } catch {
    throw new BackupError('notBackup')
  }
  return { exportedAt: Number(raw.exportedAt) || 0, data }
}
