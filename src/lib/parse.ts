export interface ParsedRow {
  line: number
  raw: string
  term: string
  definition: string
  example: string
  note: string
  image?: string
  audio?: string
  error?: string
}

export const FIELD_SEPS = [
  { id: 'auto', label: 'Wykryj automatycznie', value: '' },
  { id: 'dash', label: 'Myślnik " - "', value: ' - ' },
  { id: 'colon', label: 'Dwukropek " : "', value: ' : ' },
  { id: 'tab', label: 'Tabulator', value: '\t' },
  { id: 'semi', label: 'Średnik ;', value: ';' },
  { id: 'comma', label: 'Przecinek ,', value: ',' },
  { id: 'pipe', label: 'Pionowa kreska |', value: '|' },
]

export const CARD_SEPS = [
  { id: 'nl', label: 'Nowa linia' },
  { id: 'blank', label: 'Pusta linia' },
  { id: 'semi', label: 'Średnik ;' },
]

const AUTO_ORDER = ['\t', '|', ';', ' - ', ' : ', ',']
const HEADER_WORDS = new Set(['term', 'termin', 'pojęcie', 'pojecie', 'słowo', 'slowo', 'word', 'front', 'question', 'pytanie', 'przód'])

export const sepLabel = (v: string) => FIELD_SEPS.find((s) => s.value === v)?.label ?? v

function detectSep(src: string): string {
  const lines = src.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 50)
  let best = ' - '
  let bestCount = 0
  for (const cand of AUTO_ORDER) {
    const n = lines.filter((l) => l.includes(cand)).length
    if (n > bestCount) {
      best = cand
      bestCount = n
    }
  }
  return best
}

function splitFields(line: string, sep: string): string[] {
  if (sep.length !== 1) return line.split(sep)
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"'
          i++
        } else quoted = false
      } else cur += ch
    } else if (ch === '"' && cur === '') quoted = true
    else if (ch === sep) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

export function parseText(text: string, fieldSepId: string, cardSepId: string): { rows: ParsedRow[]; sep: string } {
  const src = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '')
  const chosen = FIELD_SEPS.find((s) => s.id === fieldSepId)
  const sep = !chosen || chosen.id === 'auto' ? detectSep(src) : chosen.value
  const blocks = cardSepId === 'blank' ? src.split(/\n\s*\n/) : cardSepId === 'semi' ? src.split(';') : src.split('\n')

  const rows: ParsedRow[] = []
  blocks.forEach((raw, i) => {
    const block = raw.trim()
    if (!block) return
    let parts: string[]
    if (block.includes(sep)) parts = splitFields(block, sep).map((p) => p.trim())
    else if (cardSepId === 'blank' && block.includes('\n')) {
      const [first, ...rest] = block.split('\n')
      parts = [first.trim(), rest.join('\n').trim()]
    } else parts = [block]

    const row: ParsedRow = {
      line: i + 1,
      raw: block,
      term: parts[0] ?? '',
      definition: parts[1] ?? '',
      example: parts[2] ?? '',
      note: parts.slice(3).join(sep.trim() || ' ').trim(),
    }
    if (parts.length < 2) row.error = 'Brak separatora między terminem a definicją'
    else if (!row.term) row.error = 'Pusty termin'
    else if (!row.definition) row.error = 'Pusta definicja'
    rows.push(row)
  })

  if (rows.length && HEADER_WORDS.has(rows[0].term.toLowerCase())) rows.shift()
  return { rows, sep }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const pick = (o: Record<string, unknown>, keys: string[]): string => {
  for (const k of keys) if (o[k] != null) return str(o[k])
  return ''
}

export function parseJson(text: string): ParsedRow[] | null {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  let items: unknown[]
  if (Array.isArray(data)) items = data
  else if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>
    if (Array.isArray(o.cards)) items = o.cards
    else if (Array.isArray(o.items)) items = o.items
    else items = Object.entries(o).map(([k, v]) => [k, v])
  } else return null

  return items.map((item, i) => {
    let row: ParsedRow
    if (Array.isArray(item)) {
      row = { line: i + 1, raw: '', term: str(item[0]), definition: str(item[1]), example: str(item[2]), note: str(item[3]) }
    } else if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>
      row = {
        line: i + 1,
        raw: '',
        term: pick(o, ['term', 'front', 'question', 'word', 'termin', 'pojęcie']),
        definition: pick(o, ['definition', 'back', 'answer', 'definicja', 'meaning', 'odpowiedź']),
        example: pick(o, ['example', 'przykład', 'przyklad']),
        note: pick(o, ['note', 'notatka', 'comment']),
        image: pick(o, ['image']),
        audio: pick(o, ['audio']),
      }
    } else row = { line: i + 1, raw: '', term: '', definition: '', example: '', note: '' }
    row.raw = JSON.stringify(item).slice(0, 120)
    if (!row.term.trim()) row.error = 'Pusty termin'
    else if (!row.definition.trim()) row.error = 'Pusta definicja'
    return row
  })
}

export function parseInput(text: string, fieldSepId: string, cardSepId: string): { rows: ParsedRow[]; sep: string } {
  const t = text.trim()
  if (t.startsWith('[') || t.startsWith('{')) {
    const rows = parseJson(t)
    if (rows) return { rows, sep: 'JSON' }
  }
  return parseText(text, fieldSepId, cardSepId)
}

export function buildAiPrompt(topic: string, count: number, sep: string): string {
  const s = sep === '\t' ? '\t' : sep
  const name = sep === '\t' ? 'znak tabulacji' : `"${sep}"`
  return `Wygeneruj listę ${count} fiszek do nauki na temat: ${topic.trim() || '[WPISZ TEMAT]'}.

Wymagania formatu (bardzo ważne):
- Zwróć WYŁĄCZNIE czysty tekst: bez wstępu, numeracji, nagłówków, markdownu i komentarzy.
- Każda fiszka w osobnej linii.
- Format linii: termin${s}definicja${s}przykład użycia (opcjonalnie)${s}notatka (opcjonalnie)
- Jako separatora pól użyj dokładnie: ${name}. Nie używaj go wewnątrz treści.
- Definicje mają być krótkie i jednoznaczne (1–2 zdania).
- Terminy nie mogą się powtarzać.

Przykład:
serendipity${s}szczęśliwy przypadek${s}It was pure serendipity that we met.
ubiquitous${s}wszechobecny${s}Smartphones are ubiquitous.`
}
