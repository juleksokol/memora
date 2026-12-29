import Dexie, { type EntityTable } from 'dexie'
import type { Card, CardState, Deck, Media, MetaEntry, ResumeEntry, ReviewLog, Session, Settings, Subject } from './types'

/**
 * Zmiana schematu: dodaj kolejne `this.version(n).stores(...).upgrade(...)`, nie zmieniaj istniejących.
 * Baza ma inną nazwę niż w pierwszej wersji Memory („memora”), którą przenosi `migrateLegacy.ts`.
 */
class MemoraDb extends Dexie {
  subjects!: EntityTable<Subject, 'id'>
  decks!: EntityTable<Deck, 'id'>
  cards!: EntityTable<Card, 'id'>
  cardStates!: EntityTable<CardState, 'id'>
  reviewLogs!: EntityTable<ReviewLog, 'id'>
  sessions!: EntityTable<Session, 'id'>
  media!: EntityTable<Media, 'id'>
  settings!: EntityTable<Settings, 'id'>
  /** Dane tylko tego urządzenia: kursor synchronizacji, data kopii itp. */
  meta!: EntityTable<MetaEntry, 'key'>
  /** Przerwane sesje do wznowienia, tylko na tym urządzeniu. */
  resume!: EntityTable<ResumeEntry, 'key'>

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
