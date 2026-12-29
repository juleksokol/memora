import type { Card, CardState, Deck, ModeOptions, Settings, StudyMode } from '../db/types'

export interface StudyContext {
  mode: StudyMode
  /** null = karty ze wszystkich zestawów. */
  deckId: string | null
  decks: ReadonlyMap<string, Deck>
  cards: ReadonlyMap<string, Card>
  /** Stany kart; zmieniają się na żywo razem z bazą. */
  states: ReadonlyMap<string, CardState>
  settings: Settings
  options: ModeOptions
  resumeKey: string
  exitTo: string
}

export interface RunStart {
  ids: string[]
  /** Zapis przerwanej sesji w formacie danego trybu. */
  saved?: unknown
}

export interface RunnerProps {
  ctx: StudyContext
  start: RunStart
  /** Nowa sesja: z podanymi kartami albo z nową kolejką. */
  restart: (ids?: string[]) => void
}
