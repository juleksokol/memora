import Dexie, { type Table } from 'dexie'
import type { Card, CardState, Deck, Media, MetaEntry, ResumeEntry, ReviewLog, Session, Settings, Subject } from './types'

/**
 * Zmiana schematu: dodaj kolejne `this.version(n).stores(...).upgrade(...)`, nie zmieniaj istniejących.
 * Baza ma inną nazwę niż w pierwszej wersji Memory („memora”), którą przenosi `migrateLegacy.ts`.
 */
class MemoraDb extends Dexie {
  subjects!: Table<Subject, string>
  decks!: Table<Deck, string>
  cards!: Table<Card, string>
  cardStates!: Table<CardState, string>
  reviewLogs!: Table<ReviewLog, string>
  sessions!: Table<Session, string>
  media!: Table<Media, string>
  settings!: Table<Settings, string>
  /** Dane tylko tego urządzenia: kursor synchronizacji, data kopii itp. */
  meta!: Table<MetaEntry, string>
  /** Przerwane sesje do wznowienia, tylko na tym urządzeniu. */
  resume!: Table<ResumeEntry, string>

  constructor() {
    super('memora-app')
    this.version(1).stores({
      subjects: 'id, dirty',
      decks: 'id, subjectId, dirty',
      cards: 'id, deckId, dirty',
      cardStates: 'id, deckId, introducedAt, dirty',
      reviewLogs: 'id, createdAt, dirty',
      sessions: 'id, createdAt, dirty',
      media: 'id, dirty',
      settings: 'id, dirty',
      meta: 'key',
      resume: 'key, updatedAt',
    })
  }
}

export const db = new MemoraDb()
