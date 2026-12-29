import { describe, expect, it } from 'vitest'
import type { Card, CardState, Deck, Media, ReviewLog } from '../../src/db/types'
import { fromBase64, toBase64 } from '../../src/lib/bytes'
import { parseBackup, serializeBackup } from '../../src/lib/backup'
import { deckToCsv, deckToJson, deckToTxt } from '../../src/lib/exporter'
import { parseImport } from '../../src/lib/importParser'
import { convertLegacy } from '../../src/lib/legacy'
import { mergeRecord } from '../../src/lib/merge'

const base = { createdAt: 1, updatedAt: 1, deletedAt: null, dirty: 0 as const }
const deck = { ...base, id: 'd', title: 'Zestaw "A"', description: 'opis', subjectId: 's', termLang: 'en-US', defLang: 'pl-PL', termVoice: 'v', defVoice: '', matchRecords: {} } as Deck
const nasty = 'linia 1\nlinia 2\tz "cudzysłowem", przecinkiem; | i \\n ukośnikiem'
const mk = (id: string, p: Partial<Card>) => ({ ...base, id, deckId: 'd', term: id, definition: 'x', example: '', note: '', position: 0, imageId: null, audioId: null, ...p }) as Card
const cards = [mk('a', { definition: nasty, example: 'ex', note: nasty, imageId: 'm1', audioId: 'm2' }), mk('=b', { definition: '$x^2$' })]
const media = new Map<string, Media>([
  ['m1', { ...base, id: 'm1', kind: 'image', mime: 'image/webp', data: new Uint8Array([0, 1, 254, 255]), url: null }],
  ['m2', { ...base, id: 'm2', kind: 'audio', mime: '', data: null, url: 'https://x.pl/a.mp3' }],
])
const fields = (c: { term: string; definition: string; example: string; note: string }) => [c.term, c.definition, c.example, c.note]

describe('eksport i ponowny import', () => {
  it('JSON zachowuje pola i media', () => {
    const r = parseImport(deckToJson(deck, { name: 'Ang', color: '#fff' }, cards, media))
    expect(r.rows.map(fields)).toEqual(cards.map(fields))
    expect(r.meta).toEqual({ title: deck.title, description: 'opis', termLang: 'en-US', defLang: 'pl-PL', termVoice: 'v', subject: { name: 'Ang', color: '#fff' } })
    expect(fromBase64(r.rows[0]!.image!.data!)).toEqual(media.get('m1')!.data)
    expect(r.rows[0]!.audio!.url).toBe('https://x.pl/a.mp3')
  })
  it('CSV zachowuje pola', () => expect(parseImport(deckToCsv(cards), { fileType: 'csv' }).rows.map(fields)).toEqual(cards.map(fields)))
  it('CSV wklejony ze schowka też', () => expect(parseImport(deckToCsv(cards)).rows.map(fields)).toEqual(cards.map(fields)))
  it('TXT zachowuje pola', () => expect(parseImport(deckToTxt(cards)).rows.map(fields)).toEqual(cards.map(fields)))
})

it('base64 dla dużych plików', () => {
  const b = new Uint8Array(300_000).map((_, i) => i % 256)
  expect(fromBase64(toBase64(b))).toEqual(b)
})

describe('kopia zapasowa', () => {
  it('odtwarza wszystko', () => {
    const data = { subjects: [], decks: [deck], cards, cardStates: [], reviewLogs: [], sessions: [], media: [...media.values()], settings: [] }
    const b = parseBackup(serializeBackup(data, 5))
    expect(b.data).toEqual(data)
    expect(b.exportedAt).toBe(5)
  })
  it('odrzuca obcy plik i nowszą wersję', () => {
    expect(() => parseBackup('{"a":1}')).toThrow('notBackup')
    expect(() => parseBackup('xx')).toThrow('notBackup')
    expect(() => parseBackup('{"format":"memora-backup","version":99,"data":{}}')).toThrow('tooNew')
  })
  it('odrzuca uszkodzone rekordy', () => {
    expect(() => parseBackup('{"format":"memora-backup","version":2,"data":{"cards":[{"x":1}]}}')).toThrow('notBackup')
  })
  it('czyta kopię z poprzedniej wersji Memory', () => {
    const old = {
      app: 'memora', version: 1, exportedAt: '2026-01-01T00:00:00Z',
      subjects: [{ id: 's', name: 'Ang', color: '#123456', createdAt: 1, updatedAt: 2 }],
      decks: [{ id: 'd', subjectId: 's', title: 'T', description: '', termLang: '', defLang: 'pl-PL', termVoice: '', defVoice: '', bestMatchMs: 5, createdAt: 1, updatedAt: 2 }],
      cards: [
        { id: 'c', deckId: 'd', order: 3, term: 'a', definition: 'b', example: '', note: '', image: 'data:image/png;base64,AAE=', audio: 'https://a.b/c.mp3', status: 'learning', ease: 2.3, interval: 6, reps: 2, lapses: 1, due: 99, lastReviewed: 50, correct: 2, wrong: 1, totalTimeMs: 10, history: [{ t: 50, g: 0, ms: 7 }], createdAt: 1, updatedAt: 60 },
        { id: 'n', deckId: 'd', order: 4, term: 'x', definition: 'y', status: 'new', history: [], createdAt: 1, updatedAt: 1 },
      ],
      sessions: [{ id: 'z', deckId: 'd', mode: 'flashcards', ts: 9, total: 3, correct: 2, durationMs: 4 }],
    }
    const { data } = parseBackup(JSON.stringify(old))
    expect(data.cards.map((c) => c.position)).toEqual([3, 4])
    expect(data.cardStates).toMatchObject([{ id: 'c', deckId: 'd', ease: 2.3, interval: 6, due: 99, recent: [{ grade: 1, ms: 7, at: 50 }] }])
    expect(data.media).toHaveLength(2)
    expect(data.media[0]).toMatchObject({ kind: 'image', mime: 'image/png', data: new Uint8Array([0, 1]) })
    expect(data.sessions[0]).toMatchObject({ mode: 'cards', createdAt: 9 })
    expect(data.reviewLogs).toHaveLength(1)
    expect(convertLegacy(old)).toEqual(convertLegacy(old))
    expect(convertLegacy({ ...old, tombstones: [{ id: 'c', table: 'cards', ts: 60 }, { id: 'n', table: 'cards', ts: 0 }] }).cards.map((c) => c.id)).toEqual(['n'])
  })
})

describe('scalanie przy synchronizacji', () => {
  const local = { ...mk('a', {}), updatedAt: 10, dirty: 1 as const }
  it('nowszy updatedAt wygrywa', () => {
    expect(mergeRecord('cards', local, { ...local, updatedAt: 11, term: 'zdalna' })).toMatchObject({ term: 'zdalna', dirty: 0 })
    expect(mergeRecord('cards', { ...local, dirty: 0 }, { ...local, updatedAt: 9 })).toMatchObject({ updatedAt: 10, dirty: 1 })
  })
  it('echo własnego zapisu niczego nie zmienia', () => expect(mergeRecord('cards', local, { ...local })).toBeNull())
  it('nowy rekord jest dodawany', () => expect(mergeRecord('cards', undefined, local)).toMatchObject({ dirty: 0 }))
  it('usunięcie wygrywa, gdy jest nowsze', () => expect(mergeRecord('cards', local, { ...local, updatedAt: 12, deletedAt: 12 })!.deletedAt).toBe(12))
  it('stan karty też według updatedAt', () => {
    const s = { ...base, id: 'a', interval: 3 } as CardState
    expect(mergeRecord('cardStates', s, { ...s, interval: 6, updatedAt: 2 })).toMatchObject({ interval: 6 })
  })
  it('wpisy historii nie są nadpisywane', () => {
    const l = { ...base, id: 'l', grade: 3 } as ReviewLog
    expect(mergeRecord('reviewLogs', l, { ...l, grade: 1, updatedAt: 99 })).toBeNull()
    expect(mergeRecord('reviewLogs', l, { ...l, deletedAt: 5 })).toMatchObject({ deletedAt: 5 })
  })
})
