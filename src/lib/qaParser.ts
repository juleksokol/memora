import type { FieldSep } from './importParser'

export interface QaCard {
  term: string
  definition: string
  note: string
}

export interface QaResult {
  cards: QaCard[]
  title?: string
  termLang?: string
  defLang?: string
  skipped: string[]
}

interface Line {
  text: string
  /** Linia wewnątrz bloku kodu nigdy nie jest pytaniem ani nagłówkiem. */
  code: boolean
}

interface Head {
  number: number | null
  question: string
  /** Tekst w tej samej linii po pytaniu. */
  rest: string
}

type Finder = (line: string) => Head | null

const NUMBER = /^\(?(\d{1,4})[.)]\s+/
const QUESTION_LABEL = /^(?:q|p|question|pytanie)\s*(\d{1,4})?\s*[.:)]\s*/i
const ANSWER_LABEL = /^(\*\*|__)?(?:a|o|answer|ans|odp|odpowied[zź])\s*\d{0,4}\s*(?:[.:)]\s*\1|\1\s*[.:)])\s*/i
/** Znacznik po pytaniu, np. „†” albo „(*)”, objaśniony gdzieś we wstępie. */
const MARK = /^\(?([†‡§*]{1,3})\)?$/
const HEADING = /^#{1,6}\s+/
const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/
const LIST_ITEM = /^(?:[-*+•–—·▪◦‣●○]|\d{1,4}[.)])\s/
const asks = (s: string) => /\?["”’)*_†‡§\s]*$/.test(s)

function numbered(s: string): [number | null, string] {
  const m = NUMBER.exec(s)
  return m ? [Number(m[1]), s.slice(m[0].length)] : [null, s]
}

const strip = (s: string) => {
  const whole = /^(\*\*|__)((?:(?!\1).)+)\1$/.exec(s.trim())
  return (whole ? whole[2]! : s).trim()
}

const labelled: Finder = (line) => {
  const bare = line.replace(/^(\*\*|__)([^*_]+?)\1/, '$2').replace(/^(?:\*\*|__)/, '')
  const m = QUESTION_LABEL.exec(bare)
  if (!m) return null
  const question = bare.slice(m[0].length).replace(/(?:\*\*|__)$/, '').trim()
  return question ? { number: m[1] ? Number(m[1]) : null, question, rest: '' } : null
}

const bold: Finder = (line) => {
  const [outer, body] = numbered(line.replace(/^[-*+•]\s+/, ''))
  const m = /^(\*\*|__)(.+?)\1(?!\*)\s*(.*)$/.exec(body)
  if (!m) return null
  const [inner, question] = numbered(m[2]!.trim())
  const rest = m[3]!
  if (rest && !MARK.test(rest) && !asks(question)) return null
  return { number: outer ?? inner, question: question.trim(), rest }
}

const heading: Finder = (line) => {
  if (!HEADING.test(line)) return null
  const [number, question] = numbered(strip(line.replace(HEADING, '')))
  return number !== null || asks(question) ? { number, question: strip(question), rest: '' } : null
}

const plainNumber: Finder = (line) => {
  const [number, question] = numbered(line)
  return number === null ? null : { number, question: strip(question), rest: '' }
}

const plainQuestion: Finder = (line) => (asks(line) && !LIST_ITEM.test(line) ? { number: null, question: strip(line), rest: '' } : null)

/** Krótka linia bez kropki na końcu, np. „Lab 2: Pliki”. */
const looksLikeTitle = (s: string) => s.length <= 100 && !LIST_ITEM.test(s) && !/[.!?;,:]$/.test(s)

function readLines(text: string): Line[] {
  let open = false
  return text.split('\n').map((raw) => {
    const fence = /^\s*(?:```|~~~)/.test(raw)
    const code = fence || open
    if (fence) open = !open
    return { text: raw.trimEnd(), code }
  })
}

/** Numery linii z pytaniami. Lista numerowana w odpowiedzi nie zaczyna nowych kart. */
function findHeads(lines: Line[], find: Finder): Map<number, Head> {
  const found = new Map<number, Head>()
  const candidates = lines.flatMap((l, i) => {
    // Wcięcie oznacza ciąg dalszy odpowiedzi.
    const head = l.code || /^(?: {2,}|\t)/.test(l.text) ? null : find(l.text)
    return head ? [{ i, head }] : []
  })
  const withNumber = candidates.filter((c) => c.head.number !== null)
  if (withNumber.length < 2 || withNumber.length < candidates.length / 2) {
    for (const c of candidates) found.set(c.i, c.head)
    return found
  }
  const before = (i: number) => {
    while (--i >= 0) if (lines[i]!.text.trim() !== '') return lines[i]!
    return null
  }
  let last = 0
  let nested = 0
  for (const { i, head } of withNumber) {
    const n = head.number!
    const previous = before(i)
    const newSection = n === 1 && (previous === null || (!previous.code && (HEADING.test(previous.text) || looksLikeTitle(previous.text))))
    const inside = nested > 0 && n === nested + 1
    if (asks(head.question) || found.size === 0 || newSection || (n === last + 1 && !inside)) {
      found.set(i, head)
      last = n
      nested = 0
    } else nested = n
  }
  return found
}

const LANG_WORDS: Record<string, RegExp> = {
  'pl-PL': /[ąćęłńśźż]|(?<!\p{L})(?:jest|nie|się|i|w|na|do|co|jak|czy|oraz|który|to)(?!\p{L})/giu,
  'en-US': /(?<!\p{L})(?:the|is|are|of|and|to|what|how|which|does|with|for|it|that)(?!\p{L})/giu,
}

function guessLang(texts: string[]): string | undefined {
  const text = texts.join('\n').slice(0, 20_000)
  const [first, second] = Object.entries(LANG_WORDS)
    .map(([lang, words]) => ({ lang, hits: text.match(words)?.length ?? 0 }))
    .sort((a, b) => b.hits - a.hits)
  return first!.hits >= 3 && first!.hits > second!.hits * 2 ? first!.lang : undefined
}

function build(lines: Line[], heads: Map<number, Head>): QaResult {
  const skipped: string[] = []
  const cards: (QaCard & { mark: string })[] = []
  let title: string | undefined
  let section = ''
  let body: string[] | null = null
  const close = () => {
    if (body) cards.at(-1)!.definition = body.join('\n').trim().replace(ANSWER_LABEL, '').trim()
    body = null
  }
  const nextIsHead = (i: number) => {
    while (++i < lines.length) if (lines[i]!.text.trim() !== '') return heads.has(i) && (heads.get(i)!.number ?? 1) === 1
    return false
  }
  const restarts = [...heads.values()].filter((h) => h.number === 1).length > 1

  lines.forEach(({ text, code }, i) => {
    const head = heads.get(i)
    if (head) {
      close()
      const glued = /\s([†‡§]{1,3})$/.exec(head.question)
      const mark = MARK.exec(head.rest)?.[1] ?? glued?.[1] ?? ''
      cards.push({ term: glued ? head.question.slice(0, glued.index) : head.question, definition: '', note: section, mark })
      body = head.rest && !MARK.test(head.rest) ? [head.rest] : []
      return
    }
    const t = text.trim()
    if (!code && RULE.test(t)) return
    if (!code && HEADING.test(t)) {
      close()
      const name = strip(t.replace(HEADING, ''))
      if (/^#\s/.test(t) && title === undefined && cards.length === 0) title = name
      else section = name
      return
    }
    // Zwykły tekst nie ma znaczników nagłówków; poznajemy je po numeracji, która zaraz zaczyna się od nowa.
    const answered = !body || body.some((l) => l.trim() !== '')
    if (!code && restarts && answered && t !== '' && looksLikeTitle(t) && nextIsHead(i)) {
      close()
      section = strip(t)
      return
    }
    if (body) body.push(text)
    else if (t !== '') skipped.push(t)
  })
  close()

  const intro = skipped.join(' ').split(/(?<=[.!?])\s+/)
  const explain = (mark: string) => (mark && (intro.find((s) => s.includes(mark)) ?? mark)) || ''
  const termLang = guessLang(cards.map((c) => c.term))
  const defLang = guessLang(cards.map((c) => c.definition))
  return {
    cards: cards.map(({ mark, ...c }) => ({ ...c, note: [c.note, explain(mark)].filter(Boolean).join('\n\n') })),
    ...(title && { title }),
    ...(termLang && { termLang }),
    ...(defLang && { defLang }),
    skipped,
  }
}

/** Zwykła lista „termin - definicja” z podtytułami też ma linie pod nagłówkami, ale to nie są odpowiedzi. */
function isRealQa(cards: QaCard[], detect: (lines: string[]) => Exclude<FieldSep, 'auto'> | null, splits: (line: string, sep: Exclude<FieldSep, 'auto'>) => boolean): boolean {
  const questions = cards.filter((c) => asks(c.term)).length
  if (cards.length < 2 && questions === 0) return false
  if (cards.filter((c) => c.definition !== '').length < cards.length * 0.6) return false
  if (questions >= cards.length / 2) return true
  const mostlySplit = (lines: string[]) => {
    const sep = lines.length ? detect(lines) : null
    return sep !== null && lines.filter((l) => splits(l, sep)).length >= lines.length / 2
  }
  const answers = cards.flatMap((c) => c.definition.split('\n')).map((l) => l.replace(/^\s*[-*+•]\s+/, '')).filter((l) => l.trim() !== '')
  if (answers.filter((l) => l.trimStart().startsWith('|')).length >= answers.length / 2) return false
  return !mostlySplit(cards.map((c) => c.term)) && !mostlySplit(answers)
}

/**
 * Pytania z odpowiedziami w kolejnych liniach: „**1. Pytanie?**” i pod spodem akapity, listy lub kod.
 * Zwraca null, gdy tekst nie ma takiego układu.
 */
export function parseQa(
  text: string,
  detect: (lines: string[]) => Exclude<FieldSep, 'auto'> | null,
  splits: (line: string, sep: Exclude<FieldSep, 'auto'>) => boolean,
): QaResult | null {
  const lines = readLines(text)
  for (const find of [labelled, bold, heading, plainNumber, plainQuestion]) {
    const heads = findHeads(lines, find)
    if (heads.size === 0) continue
    const result = build(lines, heads)
    if (isRealQa(result.cards, detect, splits)) return result
  }
  return null
}
