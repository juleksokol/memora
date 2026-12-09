export type CardStatus = 'new' | 'learning' | 'mastered'
/** 0 = Nie umiem, 1 = Trudne, 2 = Umiem, 3 = Łatwe */
export type Grade = 0 | 1 | 2 | 3

export interface Subject {
  id: string
  name: string
  color: string
  createdAt: number
  updatedAt: number
}

export interface Deck {
  id: string
  subjectId: string | null
  title: string
  description: string
  termLang: string
  defLang: string
  termVoice: string
  defVoice: string
  bestMatchMs: number | null
  createdAt: number
  updatedAt: number
}

export interface HistoryEntry {
  t: number
  g: Grade
  ms: number
}

export interface Card {
  id: string
  deckId: string
  order: number
  term: string
  definition: string
  example: string
  note: string
  image: string
  audio: string
  status: CardStatus
  ease: number
  interval: number
  reps: number
  lapses: number
  due: number
  lastReviewed: number | null
  correct: number
  wrong: number
  totalTimeMs: number
  history: HistoryEntry[]
  createdAt: number
  updatedAt: number
}

export interface StudySession {
  id: string
  deckId: string | null
  mode: string
  ts: number
  total: number
  correct: number
  durationMs: number
}

export interface Tombstone {
  id: string
  table: 'subjects' | 'decks' | 'cards'
  ts: number
}

export const LANGS: { code: string; label: string }[] = [
  { code: '', label: 'Domyślny' },
  { code: 'pl-PL', label: 'Polski' },
  { code: 'en-US', label: 'Angielski (US)' },
  { code: 'en-GB', label: 'Angielski (UK)' },
  { code: 'de-DE', label: 'Niemiecki' },
  { code: 'es-ES', label: 'Hiszpański' },
  { code: 'fr-FR', label: 'Francuski' },
  { code: 'it-IT', label: 'Włoski' },
  { code: 'pt-PT', label: 'Portugalski' },
  { code: 'ru-RU', label: 'Rosyjski' },
  { code: 'uk-UA', label: 'Ukraiński' },
  { code: 'cs-CZ', label: 'Czeski' },
  { code: 'ja-JP', label: 'Japoński' },
  { code: 'zh-CN', label: 'Chiński' },
]

export const SUBJECT_COLORS = ['#3B5BDB', '#1F9D6B', '#D9485F', '#E8A317', '#7048E8', '#0CA8C2']
