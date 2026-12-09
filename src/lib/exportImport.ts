import type { Card, Deck } from './types'

export type ExportFormat = 'txt' | 'csv' | 'json'

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim()

function trimTail(fields: string[]): string[] {
  const f = fields.slice()
  while (f.length > 2 && !f[f.length - 1]) f.pop()
  return f
}

export function toTxt(cards: Card[]): string {
  return cards.map((c) => trimTail([c.term, c.definition, c.example, c.note].map(oneLine)).join(' | ')).join('\n')
}

const q = (s: string) => (/[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

export function toCsv(cards: Card[]): string {
  const head = 'term,definition,example,note'
  return [head, ...cards.map((c) => [c.term, c.definition, c.example, c.note].map(q).join(','))].join('\n')
}

export function toJson(deck: Deck, cards: Card[]): string {
  return JSON.stringify(
    {
      title: deck.title,
      description: deck.description,
      termLang: deck.termLang,
      defLang: deck.defLang,
      cards: cards.map((c) => ({
        term: c.term,
        definition: c.definition,
        example: c.example,
        note: c.note,
        ...(c.image ? { image: c.image } : {}),
        ...(c.audio ? { audio: c.audio } : {}),
      })),
    },
    null,
    2,
  )
}

export function serialize(format: ExportFormat, deck: Deck, cards: Card[]): string {
  return format === 'txt' ? toTxt(cards) : format === 'csv' ? toCsv(cards) : toJson(deck, cards)
}

export const MIME: Record<ExportFormat, string> = {
  txt: 'text/plain;charset=utf-8',
  csv: 'text/csv;charset=utf-8',
  json: 'application/json;charset=utf-8',
}

export function download(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const safeName = (s: string) => s.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60) || 'zestaw'
