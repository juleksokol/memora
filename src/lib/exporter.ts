import type { Card, Deck, Media } from '../db/types'
import { TXT_HEADER } from './importParser'
import { toPayload } from './mediaPayload'

const FIELDS = ['term', 'definition', 'example', 'note'] as const

export function deckToJson(deck: Deck, subject: { name: string; color: string } | null, cards: readonly Card[], media: ReadonlyMap<string, Media>): string {
  const opt = (k: string, v: unknown) => (v ? { [k]: v } : {})
  return JSON.stringify(
    {
      format: 'memora-deck',
      version: 1,
      title: deck.title,
      ...opt('description', deck.description),
      ...opt('subject', subject && { name: subject.name, color: subject.color }),
      ...opt('termLang', deck.termLang),
      ...opt('defLang', deck.defLang),
      ...opt('termVoice', deck.termVoice),
      ...opt('defVoice', deck.defVoice),
      cards: cards.map((c) => ({
        term: c.term,
        definition: c.definition,
        example: c.example,
        note: c.note,
        ...opt('image', c.imageId && toPayload(media.get(c.imageId))),
        ...opt('audio', c.audioId && toPayload(media.get(c.audioId))),
      })),
    },
    null,
    2,
  )
}

export function deckToCsv(cards: readonly Card[]): string {
  const cell = (s: string) => `"${s.replace(/"/g, '""')}"`
  return [FIELDS.join(','), ...cards.map((c) => FIELDS.map((f) => cell(c[f])).join(','))].join('\r\n')
}

export function deckToTxt(cards: readonly Card[]): string {
  const cell = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\t/g, '\\t')
  return [TXT_HEADER, FIELDS.join('\t'), ...cards.map((c) => FIELDS.map((f) => cell(c[f])).join('\t'))].join('\n')
}
