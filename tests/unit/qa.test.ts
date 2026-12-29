import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/lib/htmlToMarkdown'
import { parseImport, pickPasted } from '../../src/lib/importParser'
import { chooseForm } from '../../src/lib/learn'
import { buildTest, isLong } from '../../src/lib/questions'
import type { Card } from '../../src/db/types'

const DOC = `# Ogród: pytania i odpowiedzi

12 maj 2026 · @Ktoś

5 pytań z odpowiedziami. Znak † oznacza odpowiedź spoza podręcznika.

## Dział 1: Narzędzia

**1. What is a spade? What is it for?**

A tool for digging. Use \`spade --deep\` in clay (\`spade\` alone is fine in sand).

**2. Interpret this label: \`-rw 2 oak\`**

- \`-\`: a plain tree
- \`2\`: number of trunks

**3. Which tool is used for:**

- cutting grass: \`mower a b\`
- moving soil: \`barrow\`

## Dział 2: Rośliny

**1. How to plant a tree** †

Dig a hole first.

Then do this:

1. put the tree in
2. add water

**2. Describe the client-tree model. How does it work?**

\`\`\`
# not a heading
**1. not a question?**
\`\`\`
`

const terms = (text: string) => parseImport(text).rows.map((r) => r.term)

describe('pytania i odpowiedzi', () => {
  const r = parseImport(DOC)
  it('każde pytanie to jedna karta, numeracja może zaczynać się od nowa', () => {
    expect(r.kind).toBe('qa')
    expect(r.rows.map((x) => x.term)).toEqual([
      'What is a spade? What is it for?',
      'Interpret this label: `-rw 2 oak`',
      'Which tool is used for:',
      'How to plant a tree',
      'Describe the client-tree model. How does it work?',
    ])
    expect(r.rows.every((x) => !x.error)).toBe(true)
  })
  it('odpowiedź zachowuje akapity, listy i kod', () => {
    expect(r.rows[1]!.definition).toBe('- `-`: a plain tree\n- `2`: number of trunks')
    expect(r.rows[3]!.definition).toBe('Dig a hole first.\n\nThen do this:\n\n1. put the tree in\n2. add water')
    expect(r.rows[4]!.definition).toContain('**1. not a question?**')
  })
  it('tytuł, języki, dział i objaśnienie znacznika', () => {
    expect(r.meta).toEqual({ title: 'Ogród: pytania i odpowiedzi', termLang: 'en-US', defLang: 'en-US' })
    expect(r.rows[0]!.note).toBe('Dział 1: Narzędzia')
    expect(r.rows[3]!.note).toBe('Dział 2: Rośliny\n\nZnak † oznacza odpowiedź spoza podręcznika.')
    expect(r.skipped).toHaveLength(2)
  })
  it('zwykły tekst bez formatowania', () => {
    const plain = parseImport(`Ogród

Dział 1: Narzędzia

1. What is a spade?

A tool for digging.

2. How to clean it:

Do these steps:
1. rinse
2. dry

3. Where to keep it?

In a shed.

Dział 2: Rośliny

1. How to plant a tree †

Dig a hole.

2. What is moss?

A plant.`)
    expect(plain.rows.map((x) => x.term)).toEqual(['What is a spade?', 'How to clean it:', 'Where to keep it?', 'How to plant a tree', 'What is moss?'])
    expect(plain.rows[1]!.definition).toBe('Do these steps:\n1. rinse\n2. dry')
    expect(plain.rows[2]!.definition).toBe('In a shed.')
    expect(plain.rows[3]!.note).toBe('Dział 2: Rośliny\n\n†')
  })
  it('dział bez pustych linii wokół', () => {
    const r = parseImport('Dział 1\n1. Co to?\nMech\n2. Gdzie?\nW lesie\nDział 2\n1. Kiedy?\nLatem')
    expect(r.rows.map((x) => [x.definition, x.note])).toEqual([['Mech', 'Dział 1'], ['W lesie', 'Dział 1'], ['Latem', 'Dział 2']])
  })
  it('inne układy: etykiety, nagłówki, pytania bez numerów', () => {
    const want = ['Co to jest mech?', 'Gdzie rośnie?']
    expect(terms('Pytanie 1: Co to jest mech?\nOdpowiedź: roślina\n\nPytanie 2: Gdzie rośnie?\nOdpowiedź: w lesie')).toEqual(want)
    expect(terms('**Q:** Co to jest mech?\n**A:** roślina\n\n**Q:** Gdzie rośnie?\n**A:** w lesie')).toEqual(want)
    expect(parseImport('**Q:** Co to jest mech?\n**A:** roślina').rows[0]!.definition).toBe('roślina')
    expect(terms('### 1. Co to jest mech?\nRoślina.\n\n### 2. Gdzie rośnie?\nW lesie.')).toEqual(want)
    expect(terms('Co to jest mech?\nRoślina.\n\nGdzie rośnie?\nW lesie.')).toEqual(want)
    expect(parseImport('**Co to jest mech?** Roślina.\n**Gdzie rośnie?** W lesie.').rows.map((x) => x.definition)).toEqual(['Roślina.', 'W lesie.'])
  })
  it('nie przejmuje zwykłych list i tabel', () => {
    expect(parseImport('1. e-mail - poczta elektroniczna\n2. dom - house').kind).toBe('list')
    expect(parseImport('**Zwierzęta**\n- cat - kot\n- dog - pies\n\n**Jedzenie**\n- milk - mleko\n- egg - jajko').kind).toBe('list')
    expect(parseImport('**Lista 1**\n\n| termin | definicja |\n|---|---|\n| cat | kot |\n\n**Lista 2**\n\n| termin | definicja |\n|---|---|\n| dog | pies |').kind).toBe('table')
    expect(parseImport('1. cat - kot\n   Mówi miau.\n2. dog - pies\n   Mówi hau.').kind).toBe('list')
  })
  it('ręczny separator wyłącza rozpoznawanie pytań', () => expect(parseImport(DOC, { fieldSep: ':' }).kind).toBe('list'))
})

describe('wklejanie sformatowanego tekstu', () => {
  const html = `<meta charset="utf-8"><b style="font-weight:normal"><h1>Ogród</h1><h2>Dział <strong>1</strong></h2><p><strong>1. What is <code>a|b</code>?</strong></p>
<p>A <em>tool</em>.<br>Heavy</p><ul><li><p><code>-l</code>: long</p></li><li>short<ul><li>deep</li></ul></li></ul><p><span style="font-weight:700">2. Why?</span></p><pre>x
 y</pre></b><script>alert(1)</script>`
  it('zachowuje nagłówki, listy i kod', () => {
    const r = parseImport(htmlToMarkdown(html))
    expect(r.rows.map((x) => x.term)).toEqual(['What is `a|b`?', 'Why?'])
    expect(r.rows[0]!.definition).toBe('A *tool*.\nHeavy\n\n- `-l`: long\n- short\n  - deep')
    expect(r.rows[1]!.definition).toBe('```\nx\n y\n```')
    expect(r.rows[0]!.note).toBe('Dział 1')
  })
  it('w pozostałych przypadkach zostawia zwykły tekst', () => {
    expect(pickPasted('cat - kot', '<p>cat - kot</p>')).toBe('cat - kot')
    expect(pickPasted('x', '')).toBe('x')
    expect(pickPasted('1. What is a|b?', html)).toContain('`a|b`')
  })
})

describe('długie odpowiedzi', () => {
  const long = 'To jest bardzo długa odpowiedź, której nikt nie przepisze słowo w słowo.'
  it('Nauka nie każe ich wpisywać', () => {
    expect(isLong(long)).toBe(true)
    expect(isLong('- a\n- b')).toBe(true)
    expect(isLong('**kot** domowy')).toBe(false)
    expect(chooseForm('mastered', 2, 9, true)).toBe('choice')
    expect(chooseForm('new', 0, 9, true)).toBe('boolean')
    expect(chooseForm('new', 0, 2, true)).toBe('open')
  })
  it('Test zamienia je na inny wybrany typ', () => {
    const cards = Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, term: `t${i}`, definition: `${long} ${i}`, deckId: 'd' }) as Card)
    const kinds = (choice: boolean) => new Set(buildTest(cards, cards, { count: 6, open: true, choice, boolean: false, matching: false }, 'term', () => 0.5).map((q) => q.kind))
    expect([...kinds(true)]).toEqual(['choice'])
    expect([...kinds(false)]).toEqual(['open'])
  })
})
