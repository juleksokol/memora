import { fold } from './answer'
import { htmlToMarkdown } from './htmlToMarkdown'
import { parseLenient } from './lenientJson'
import { parseQa } from './qaParser'

export type FieldSep = 'auto' | 'tab' | '|' | ';' | ',' | '-' | ':'
export type CardSep = 'auto' | 'newline' | 'blank' | 'semicolon'
export type RowError = 'noSeparator' | 'emptyTerm' | 'emptyDefinition'
export type DuplicateStrategy = 'skip' | 'replace' | 'add'

export interface MediaPayload {
  mime?: string
  data?: string
  url?: string
}

export interface CardFields {
  term: string
  definition: string
  example: string
  note: string
}

export interface ParsedRow extends CardFields {
  image?: MediaPayload
  audio?: MediaPayload
  error?: RowError
}

export interface ImportMeta {
  title?: string
  description?: string
  termLang?: string
  defLang?: string
  termVoice?: string
  defVoice?: string
  subject?: { name: string; color: string }
}

export interface ParseOptions {
  fieldSep?: FieldSep
  cardSep?: CardSep
  fileType?: 'txt' | 'csv' | 'json'
}

export interface ParseResult {
  kind: 'json' | 'csv' | 'table' | 'list' | 'qa' | 'txt' | 'empty'
  rows: ParsedRow[]
  meta: ImportMeta
  skipped: string[]
  truncated: boolean
}

/** Pierwsza linia pliku .txt z eksportu Memory; dalej pola rozdzielone tabulatorem z \n, \t i \\. */
export const TXT_HEADER = '#memora-txt 1'

type Field = keyof CardFields
const ALIASES: Record<Field, string[]> = {
  term: ['term', 'termin', 'front', 'pojecie', 'word', 'slowo', 'haslo', 'question', 'pytanie', 'przod'],
  definition: ['definition', 'definicja', 'back', 'meaning', 'znaczenie', 'translation', 'tlumaczenie', 'answer', 'odpowiedz', 'tyl'],
  example: ['example', 'przyklad', 'examples', 'przyklady'],
  note: ['note', 'notatka', 'notes', 'notatki', 'uwagi'],
}
const CONTAINERS = ['cards', 'fiszki', 'flashcards', 'karty', 'items']
const FIELDS = Object.keys(ALIASES) as Field[]

function fieldOf(name: string): Field | undefined {
  const n = fold(name.replace(/[*_`"]/g, ''))
  return FIELDS.find((f) => ALIASES[f].includes(n))
}

export function validateRow(row: CardFields & { image?: MediaPayload; audio?: MediaPayload }): ParsedRow {
  const { term, definition } = row
  const error: RowError | undefined =
    term.trim() === '' ? 'emptyTerm' : definition.trim() === '' && !row.image ? 'emptyDefinition' : undefined
  const clean: ParsedRow = { ...row }
  delete clean.error
  return error ? { ...clean, error } : clean
}

const makeRow = (f: Partial<CardFields>): ParsedRow =>
  validateRow({
    term: (f.term ?? '').trim(),
    definition: (f.definition ?? '').trim(),
    example: (f.example ?? '').trim(),
    note: (f.note ?? '').trim(),
  })

const isFence = (l: string) => /^\s*(?:```|~~~)[\w-]*\s*$/.test(l)

function prose(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !isFence(l) && l !== '```')
}

/* ---------- JSON ---------- */

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

function toText(v: unknown): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return v.map(toText).filter(Boolean).join('; ')
  return ''
}

function mediaOf(v: unknown): MediaPayload | undefined {
  if (!isObj(v)) return undefined
  const s = (x: unknown) => (typeof x === 'string' ? x : undefined)
  const m = { mime: s(v.mime), data: s(v.data), url: s(v.url) }
  return m.data || m.url ? m : undefined
}

function objectToRow(o: Obj): ParsedRow | null {
  const fields: Partial<CardFields> = {}
  let known = false
  for (const [k, v] of Object.entries(o)) {
    const f = fieldOf(k)
    if (f && fields[f] === undefined) {
      fields[f] = toText(v)
      if (f === 'term' || f === 'definition') known = true
    }
  }
  if (!known) return null
  const image = mediaOf(o.image)
  const audio = mediaOf(o.audio)
  return validateRow({ ...makeRow(fields), ...(image && { image }), ...(audio && { audio }) })
}

function jsonRows(v: unknown, meta: ImportMeta): ParsedRow[] {
  if (Array.isArray(v)) {
    return v.flatMap((item): ParsedRow[] => {
      if (Array.isArray(item)) {
        const [term, definition, example, note] = item.map(toText)
        return item.length >= 2 ? [makeRow({ term, definition, example, note })] : []
      }
      if (!isObj(item)) return []
      const row = objectToRow(item)
      return row ? [row] : jsonRows(item, meta)
    })
  }
  if (!isObj(v)) return []
  const container = Object.keys(v).find((k) => CONTAINERS.includes(fold(k)) && typeof v[k] === 'object')
  if (container) {
    for (const k of ['title', 'description', 'termLang', 'defLang', 'termVoice', 'defVoice'] as const) {
      if (typeof v[k] === 'string' && v[k] !== '') meta[k] ??= v[k]
    }
    if (isObj(v.subject) && typeof v.subject.name === 'string') {
      meta.subject = { name: v.subject.name, color: toText(v.subject.color) }
    }
    return jsonRows(v[container], meta)
  }
  const keys = Object.keys(v).map(fieldOf)
  if (keys.includes('term') && keys.includes('definition')) return [objectToRow(v)!]
  return Object.entries(v).flatMap(([term, def]) => {
    if (isObj(def)) {
      const row = objectToRow({ term, ...def })
      return row ? [row] : []
    }
    return def === null ? [] : [makeRow({ term, definition: toText(def) })]
  })
}

function parseJson(text: string): ParseResult | null {
  const rows: ParsedRow[] = []
  const meta: ImportMeta = {}
  const skipped: string[] = []
  let truncated = false
  let from = 0
  const candidate = /\{\s*["}]|\[\s*[[{"]/g
  for (let m = candidate.exec(text); m; m = candidate.exec(text)) {
    const lineStart = text.lastIndexOf('\n', m.index - 1) + 1
    const parsed = parseLenient(text, m.index)
    if (!parsed) continue
    // Fragment JSON w środku zwykłej listy to treść karty, a nie dane do importu.
    const atLineStart = text.slice(lineStart, m.index).trim() === ''
    if (!atLineStart && parsed.end - m.index < text.length / 2) continue
    const found = jsonRows(parsed.value, meta)
    if (found.length === 0 && !(parsed.complete === false && m.index < text.length / 2)) continue
    rows.push(...found)
    truncated ||= !parsed.complete
    skipped.push(...prose(text.slice(from, m.index)))
    from = parsed.end
    candidate.lastIndex = parsed.end
  }
  if (rows.length === 0 && !truncated) return null
  skipped.push(...prose(text.slice(from)))
  return { kind: 'json', rows, meta, skipped, truncated }
}

/* ---------- CSV ---------- */

function readCsv(text: string, delimiter: string): string[][] {
  const out: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let started = false
  const endCell = () => {
    row.push(cell)
    cell = ''
    started = false
  }
  const endRow = () => {
    endCell()
    if (row.some((c) => c.trim() !== '')) out.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (c === '"' && !started) {
      quoted = true
      started = true
      cell = ''
    } else if (c === delimiter) endCell()
    else if (c === '\n') endRow()
    else {
      cell += c
      if (c.trim() !== '') started = true
    }
  }
  if (cell !== '' || row.length) endRow()
  return out
}

const SEP_CHAR: Partial<Record<FieldSep, string>> = { tab: '\t', '|': '|', ';': ';', ',': ',' }

function csvDelimiter(text: string, chosen: FieldSep): string {
  const manual = SEP_CHAR[chosen]
  if (manual) return manual
  const unquoted = text.replace(/"(?:[^"]|"")*"/g, '').split('\n', 20).join('\n')
  const count = (d: string) => unquoted.split(d).length
  return [',', ';', '\t', '|'].reduce((best, d) => (count(d) > count(best) ? d : best))
}

function columnRows(table: string[][], decode: (s: string) => string = (s) => s): ParsedRow[] {
  const [head, ...body] = table
  if (!head) return []
  const named = head.map(fieldOf)
  const hasHeader = named.includes('term') && named.includes('definition')
  const columns: (Field | undefined)[] = hasHeader ? named : FIELDS
  return (hasHeader ? body : table).map((cells) => {
    const f: Partial<CardFields> = {}
    columns.forEach((name, i) => {
      if (name) f[name] = decode(cells[i] ?? '')
    })
    const row = makeRow(f)
    return cells.length < 2 ? { ...row, error: 'noSeparator' as const } : row
  })
}

function looksLikeCsv(text: string): boolean {
  const first = text.trimStart().split('\n', 1)[0]!
  if (/^"(?:[^"]|"")*"\s*[,;\t|]/.test(text.trimStart())) return true
  return [',', ';', '\t'].some((d) => {
    const names = first.split(d).map(fieldOf)
    return names.includes('term') && names.includes('definition')
  })
}

/* ---------- Tabela Markdown ---------- */

const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/

function tableCells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  return inner.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n').trim())
}

function parseTables(lines: string[]): ParseResult | null {
  const rows: ParsedRow[] = []
  const used = new Set<number>()
  lines.forEach((line, rule) => {
    if (!TABLE_RULE.test(line) || rule === 0 || used.has(rule)) return
    const head = tableCells(lines[rule - 1]!)
    used.add(rule - 1).add(rule)
    const body: string[][] = []
    for (let i = rule + 1; i < lines.length && lines[i]!.includes('|'); i++) {
      used.add(i)
      body.push(tableCells(lines[i]!))
    }
    const named = head.map(fieldOf)
    if (named.includes('term') && named.includes('definition')) {
      rows.push(...columnRows([head, ...body]))
    } else {
      const offset = /^(#|nr\.?|lp\.?|no\.?|)$/i.test(head[0]!) ? 1 : 0
      rows.push(...columnRows(body.map((c) => c.slice(offset))))
    }
  })
  if (rows.length === 0) return null
  const rest = lines.filter((_, i) => !used.has(i)).join('\n')
  return { kind: 'table', rows, meta: {}, skipped: prose(rest), truncated: false }
}

/* ---------- Lista ---------- */

type ListSep = Exclude<FieldSep, 'auto'>

function findSep(line: string, sep: ListSep, auto: boolean): { at: number; len: number } | null {
  if (sep === '-') {
    const spaced = /\s[-–—]\s/.exec(line) ?? /^[-–—]\s|\s[-–—]$/.exec(line)
    if (spaced) return { at: spaced.index, len: spaced[0].length }
    if (auto) return null
  }
  if (sep === ':' && auto) {
    const m = /:(?=\s|$)/.exec(line)
    return m && { at: m.index, len: 1 }
  }
  const at = line.indexOf(sep === 'tab' ? '\t' : sep)
  return at < 0 ? null : { at, len: 1 }
}

function split(line: string, sep: ListSep, auto: boolean): [string, string] | null {
  const m = findSep(line, sep, auto)
  return m && [line.slice(0, m.at).trim(), line.slice(m.at + m.len).trim()]
}

const splitsWell = (line: string, sep: ListSep) => {
  const p = split(line, sep, true)
  return p !== null && p[0] !== '' && p[1] !== ''
}

function detectSep(lines: string[]): ListSep | null {
  const coverage = (s: ListSep) => lines.filter((l) => splitsWell(l, s)).length / lines.length
  for (const s of ['tab', '|'] as const) if (coverage(s) >= 0.5) return s
  // Wśród ;, - i : wygrywa ten, który pokrywa wyraźnie więcej linii, a przy remisie stoi wcześniej.
  const scored = ([';', '-', ':'] as const).map((s) => ({ s, c: coverage(s) }))
  const best = Math.max(...scored.map((x) => x.c))
  if (best >= 0.5 || (best > 0 && coverage(',') <= best)) {
    const close = scored.filter((x) => x.c >= best - 0.1)
    const firstCount = (s: ListSep) =>
      lines.filter((l) => {
        const mine = findSep(l, s, true)
        return mine && close.every((o) => o.s === s || (findSep(l, o.s, true)?.at ?? Infinity) > mine.at)
      }).length
    return close.reduce((a, b) => (firstCount(b.s) > firstCount(a.s) ? b : a)).s
  }
  for (const s of [',', '|', 'tab'] as const) if (coverage(s) > 0) return s
  return null
}

const NUMBERING = /^\s*\(?\d{1,4}[.)]\s+/
const BULLET = /^\s*[-*+•–—·▪◦‣●○]\s+/

function cleanMarkers(units: string[]): string[] {
  const numbered = units.filter((l) => NUMBERING.test(l)).length >= units.length / 2
  return units.map((raw) => {
    let l = raw.replace(BULLET, '')
    if (numbered) l = l.replace(NUMBERING, '')
    return l.replace(/^\s*(\*\*|__)(.+?)(:?)\1/, '$2$3')
  })
}

const isHeading = (l: string) => /^\s*#{1,6}\s/.test(l) || /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(l)

function parseList(lines: string[], o: ParseOptions): ParseResult {
  const skipped: string[] = []
  const content = lines.filter((l) => {
    if (!isHeading(l)) return true
    if (/#/.test(l)) skipped.push(l.trim())
    return false
  })
  const first = content.findIndex((l) => l.trim() !== '')
  if (first >= 0 && /:\s*$/.test(content[first]!) && !content[first]!.includes('|') && content.slice(first + 1).some((l) => l.trim())) {
    // „Oto lista:” na początku to wstęp, chyba że to ręcznie wybrany dwukropek.
    if (o.fieldSep !== ':') skipped.push(content.splice(first, 1)[0]!.trim())
  }

  const single = content.filter((l) => l.trim() !== '')
  const blocks = content.join('\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)
  const chosen = o.fieldSep && o.fieldSep !== 'auto' ? o.fieldSep : null
  const auto = chosen === null

  let cardSep = o.cardSep ?? 'auto'
  if (cardSep === 'semicolon' && chosen === ';') cardSep = 'newline'
  if (cardSep === 'auto') {
    const parts = single.length === 1 ? single[0]!.split(';').filter((p) => p.trim()) : []
    const inner = parts.length > 1 ? detectSep(cleanMarkers(parts)) : null
    if (chosen !== ';' && inner && inner !== ';' && parts.every((p) => splitsWell(p, inner))) cardSep = 'semicolon'
    else {
      const sep = chosen ?? detectSep(cleanMarkers(single))
      const hits = sep ? single.filter((l) => split(l, sep, auto)).length : 0
      const multi = blocks.filter((b) => b.includes('\n')).length
      cardSep = blocks.length > 1 && multi >= blocks.length / 2 && hits < single.length * 0.6 ? 'blank' : 'newline'
    }
  }
  let units = cardSep === 'blank' ? blocks : cardSep === 'semicolon' ? content.join('\n').split(';').filter((u) => u.trim()) : single
  units = cleanMarkers(units)

  // Dla „termin w pierwszej linii, definicja pod spodem” rozdziela koniec linii.
  const byLine = cardSep === 'blank' && auto && units.filter((u) => detectSep([u.split('\n')[0]!]) !== null).length < units.length / 2
  const sep = byLine ? null : (chosen ?? detectSep(units.map((u) => u.split('\n')[0]!)))

  const toRow = (unit: string): ParsedRow => {
    const nl = unit.indexOf('\n')
    const pair: [string, string] | null = sep ? split(unit, sep, auto) : byLine && nl > 0 ? [unit.slice(0, nl), unit.slice(nl + 1)] : null
    if (!pair) return { term: unit.trim(), definition: '', example: '', note: '', error: 'noSeparator' }
    return makeRow({ term: pair[0], definition: pair[1] })
  }
  const items = units.map((unit) => ({ unit, row: toRow(unit) }))
  const isProse = (x: (typeof items)[number] | undefined) => x?.row.error === 'noSeparator' && /[.!?:…]\s*$/.test(x.unit)
  while (isProse(items[0])) skipped.push(items.shift()!.unit.trim())
  const tail: string[] = []
  while (isProse(items.at(-1))) tail.unshift(items.pop()!.unit.trim())
  const head = items[0]?.row
  if (head && fieldOf(head.term) === 'term' && fieldOf(head.definition) === 'definition') items.shift()
  return { kind: 'list', rows: items.map((x) => x.row), meta: {}, skipped: [...skipped, ...tail], truncated: false }
}

/* ---------- Pytania i odpowiedzi ---------- */

function qaResult(text: string): ParseResult | null {
  const qa = parseQa(text, detectSep, splitsWell)
  if (!qa) return null
  const { title, termLang, defLang } = qa
  return {
    kind: 'qa',
    rows: qa.cards.map((c) => makeRow(c)),
    meta: { ...(title && { title }), ...(termLang && { termLang }), ...(defLang && { defLang }) },
    skipped: qa.skipped,
    truncated: false,
  }
}

/** Ze schowka bierze wersję sformatowaną tylko wtedy, gdy są w niej pytania z odpowiedziami. */
export function pickPasted(plain: string, html: string): string {
  if (html === '') return plain
  const markdown = htmlToMarkdown(html)
  return parseImport(markdown).kind === 'qa' && parseImport(plain).kind !== 'json' ? markdown : plain
}

/* ---------- Wejście ---------- */

const decodeTxt = (s: string) => s.replace(/\\([nt\\])/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : '\\'))

export function parseImport(input: string, o: ParseOptions = {}): ParseResult {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (text.trim() === '') return { kind: 'empty', rows: [], meta: {}, skipped: [], truncated: false }

  if (text.startsWith(TXT_HEADER)) {
    const table = text.split('\n').slice(1).filter((l) => l !== '').map((l) => l.split('\t'))
    return { kind: 'txt', rows: columnRows(table, decodeTxt), meta: {}, skipped: [], truncated: false }
  }
  if (o.fileType !== 'csv') {
    const json = parseJson(text)
    if (json) return json
  }

  const auto = !o.fieldSep || o.fieldSep === 'auto'
  const allAuto = auto && (!o.cardSep || o.cardSep === 'auto')
  if (o.fileType !== 'csv' && allAuto) {
    const qa = qaResult(text)
    if (qa) return qa
  }

  let body = text
  const skipped: string[] = []
  if (o.fileType !== 'csv') {
    const inside: string[] = []
    const outside: string[] = []
    let open = false
    for (const l of text.split('\n')) {
      if (isFence(l)) open = !open
      else (open ? inside : outside).push(l)
    }
    if (inside.some((l) => l.trim() !== '')) {
      body = inside.join('\n')
      skipped.push(...prose(outside.join('\n')))
      const qa = allAuto ? qaResult(body) : null
      if (qa) return { ...qa, skipped: [...skipped, ...qa.skipped] }
    } else body = outside.join('\n')
  }
  if (o.fileType === 'csv' || (looksLikeCsv(body) && (auto || SEP_CHAR[o.fieldSep!]))) {
    const rows = columnRows(readCsv(body, csvDelimiter(body, o.fieldSep ?? 'auto')))
    return { kind: 'csv', rows, meta: {}, skipped, truncated: false }
  }
  const lines = body.split('\n')
  const result = parseTables(lines) ?? parseList(lines, o)
  return { ...result, skipped: [...skipped, ...result.skipped] }
}

/* ---------- Duplikaty ---------- */

export const termKey = (term: string) => term.toLowerCase().replace(/\s+/g, ' ').trim()

export interface ImportPlan {
  add: ParsedRow[]
  update: { id: string; row: ParsedRow }[]
  valid: number
  invalid: number
  duplicates: number
  /** Numery wierszy, których termin już wystąpił. */
  duplicateRows: Set<number>
}

export function planImport(existing: readonly { id: string; term: string }[], rows: readonly ParsedRow[], strategy: DuplicateStrategy): ImportPlan {
  const known = new Map(existing.map((c) => [termKey(c.term), c.id]))
  const fresh = new Map<string, number>()
  const update = new Map<string, ParsedRow>()
  const add: ParsedRow[] = []
  let valid = 0
  const duplicateRows = new Set<number>()
  for (const [i, row] of rows.entries()) {
    if (row.error) continue
    valid++
    const key = termKey(row.term)
    const id = known.get(key)
    const at = fresh.get(key)
    if (id === undefined && at === undefined) {
      fresh.set(key, add.push(row) - 1)
      continue
    }
    duplicateRows.add(i)
    if (strategy === 'add') add.push(row)
    else if (strategy === 'replace') {
      if (id !== undefined) update.set(id, row)
      else add[at!] = row
    }
  }
  return { add, update: [...update].map(([id, row]) => ({ id, row })), valid, invalid: rows.length - valid, duplicates: duplicateRows.size, duplicateRows }
}
