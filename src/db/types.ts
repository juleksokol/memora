export type CardStatus = 'new' | 'learning' | 'mastered'
/** 1 = Nie umiem, 2 = Trudne, 3 = Umiem, 4 = Łatwe */
export type Grade = 1 | 2 | 3 | 4
export type Side = 'term' | 'definition'
export type StudyMode = 'cards' | 'turbo' | 'learn' | 'test' | 'match'
export type SessionMode = StudyMode | 'autopilot'
export type Scope = 'due' | 'hard' | 'all'
export type ThemePref = 'light' | 'dark' | 'system'

export interface Base {
  id: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  /** 1 = rekord czeka na wysłanie do chmury. Pole tylko lokalne. */
  dirty: 0 | 1
}

export interface Subject extends Base {
  name: string
  color: string
}

export interface Deck extends Base {
  title: string
  description: string
  subjectId: string | null
  termLang: string
  defLang: string
  termVoice: string
  defVoice: string
  /** Rekord gry w Dopasowanie w ms, osobno dla liczby par. */
  matchRecords: Record<string, number>
}

export interface Card extends Base {
  deckId: string
  term: string
  definition: string
  example: string
  note: string
  position: number
  imageId: string | null
  audioId: string | null
}

export interface AnswerEntry {
  grade: Grade
  ms: number
  at: number
}

export interface Schedule {
  status: CardStatus
  interval: number
  ease: number
  reps: number
  lapses: number
  correct: number
  wrong: number
  totalMs: number
  recent: AnswerEntry[]
  /** Początek dnia nauki (4:00), od którego karta jest do powtórki. */
  due: number
  lastReviewedAt: number | null
  introducedAt: number | null
}

/** `id` jest równe id karty, więc dwa urządzenia nie utworzą dwóch stanów. Brak rekordu = nowa karta. */
export interface CardState extends Base, Schedule {
  deckId: string
}

export interface ReviewLog extends Base {
  cardId: string
  deckId: string
  grade: Grade
  ms: number
  mode: StudyMode
  /** Wpis wycofujący: wskazuje ocenę cofniętą klawiszem Z. */
  undoOf?: string
}

export interface Session extends Base {
  mode: SessionMode
  deckId: string | null
  total: number
  correct: number
  durationMs: number
}

export interface Media extends Base {
  kind: 'image' | 'audio'
  mime: string
  data: Uint8Array<ArrayBuffer> | null
  url: string | null
}

export interface ModeOptions {
  scope: Scope
  shuffle: boolean
  direction: Side
  tts: boolean
}

export interface TurboOptions {
  showTerm: boolean
  autopilot: boolean
  termSeconds: number
  defSeconds: number
}

export interface TestOptions {
  count: number
  open: boolean
  choice: boolean
  boolean: boolean
  matching: boolean
}

export interface Settings extends Base {
  theme: ThemePref
  newPerDay: number
  modes: Record<StudyMode, ModeOptions>
  turbo: TurboOptions
  test: TestOptions
  matchPairs: number
}

export interface MetaEntry {
  key: string
  value: unknown
}

export interface ResumeEntry {
  key: string
  mode: StudyMode
  deckId: string | null
  updatedAt: number
  options: ModeOptions
  data: unknown
}

export const SYNC_TABLES = [
  'subjects',
  'decks',
  'cards',
  'cardStates',
  'reviewLogs',
  'sessions',
  'media',
  'settings',
] as const
export type SyncTable = (typeof SYNC_TABLES)[number]
