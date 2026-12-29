import { describe, expect, it } from 'vitest'
import { parseImport, planImport, validateRow } from '../../src/lib/importParser'

const pairs = (text: string, o = {}) => parseImport(text, o).rows.filter((r) => !r.error).map((r) => [r.term, r.definition])

describe('JSON', () => {
  it('blok ``` z JSON-em i zdaniem wstępu', () => {
    const r = parseImport('Oto Twoje fiszki:\n\n```json\n{"title":"Zwierzęta","termLang":"en-US","defLang":"pl-PL","cards":[{"term":"cat","definition":"kot","example":"A cat.","note":"n"}]}\n```\nMiłej nauki!')
    expect(r.rows).toMatchObject([{ term: 'cat', definition: 'kot', example: 'A cat.', note: 'n' }])
    expect(r.meta).toMatchObject({ title: 'Zwierzęta', termLang: 'en-US', defLang: 'pl-PL' })
    expect(r.skipped).toEqual(['Oto Twoje fiszki:', 'Miłej nauki!'])
    expect(r.truncated).toBe(false)
  })
  it('tablica obiektów z polskimi polami i front/back', () => {
    expect(pairs('[{"termin":"a","definicja":"b"},{"Front":"c","Back":"d"}]')).toEqual([['a', 'b'], ['c', 'd']])
  })
  it('tablica par i mapa', () => {
    expect(pairs('[["a","b"],["c","d"]]')).toEqual([['a', 'b'], ['c', 'd']])
    expect(pairs('{"kot":"cat","pies":"dog"}')).toEqual([['kot', 'cat'], ['pies', 'dog']])
  })
  it('ucięta odpowiedź: odzyskuje kompletne obiekty', () => {
    const r = parseImport('```json\n{"title":"T","cards":[{"term":"a","definition":"b"},{"term":"c","definition":"nieko')
    expect(r.rows).toHaveLength(1)
    expect(r.truncated).toBe(true)
    expect(r.meta.title).toBe('T')
  })
  it('przecinki na końcu, surowe nowe linie i LaTeX bez escapowania', () => {
    expect(pairs('{"cards":[{"term":"ułamek","definition":"$\\frac{a}{b} \\times 2$",},{"term":"x","definition":"l1\nl2"},]}')).toEqual([
      ['ułamek', '$\\frac{a}{b} \\times 2$'],
      ['x', 'l1\nl2'],
    ])
  })
  it('nie psuje poprawnego \\n i ``` wewnątrz tekstu', () => {
    expect(pairs('[{"term":"a","definition":"x\\nnowa"},{"term":"b","definition":"```js\\nlet a\\n```"}]')).toEqual([['a', 'x\nnowa'], ['b', '```js\nlet a\n```']])
  })
  it('łączy kilka bloków JSON', () => {
    expect(pairs('Część 1\n[{"term":"a","definition":"b"}]\nCzęść 2\n[{"term":"c","definition":"d"}]')).toHaveLength(2)
  })
  it('zgłasza puste pola', () => {
    expect(parseImport('[{"term":"","definition":"b"},{"term":"a"}]').rows.map((r) => r.error)).toEqual(['emptyTerm', 'emptyDefinition'])
  })
})

describe('listy', () => {
  it('„1. e-mail - poczta elektroniczna” daje termin „e-mail”', () => {
    expect(pairs('1. e-mail - poczta elektroniczna')).toEqual([['e-mail', 'poczta elektroniczna']])
  })
  it('samo „e-mail” nie jest rozcinane', () => {
    expect(parseImport('kot - cat\ne-mail').rows[1]).toMatchObject({ error: 'noSeparator', term: 'e-mail' })
  })
  it('termin | definicja, dzielone na pierwszym wystąpieniu', () => {
    expect(pairs('a | b | c\nd | e')).toEqual([['a', 'b | c'], ['d', 'e']])
  })
  it('punktory, pogrubienia i dwukropki', () => {
    expect(pairs('- **kot**: a cat\n* **pies:** a dog\n• mysz: a mouse')).toEqual([['kot', 'a cat'], ['pies', 'a dog'], ['mysz', 'a mouse']])
  })
  it('pomija wstęp i zakończenie, pokazuje je', () => {
    const r = parseImport('Jasne! Oto lista - gotowa do nauki:\n\nkot - cat\npies - dog\n\nPowodzenia w nauce!')
    expect(r.rows.map((x) => x.term)).toEqual(['kot', 'pies'])
    expect(r.skipped).toEqual(['Jasne! Oto lista - gotowa do nauki:', 'Powodzenia w nauce!'])
  })
  it('ogrodzenie z listą', () => {
    expect(pairs('Proszę:\n```\nkot | cat\n```\nKoniec | pa')).toEqual([['kot', 'cat']])
  })
  it('data z kropką nie traci cyfr, gdy lista nie jest numerowana', () => {
    expect(pairs('1. wojna - 1914\nII wojna - 1939\nPotop - 1655')[0]).toEqual(['1. wojna', '1914'])
  })
  it('tabulator, średnik i przecinek', () => {
    expect(pairs('a\tb, c\nd\te')).toEqual([['a', 'b, c'], ['d', 'e']])
    expect(pairs('a;b\nc;d')).toEqual([['a', 'b'], ['c', 'd']])
    expect(pairs('kot, cat\npies, dog')).toEqual([['kot', 'cat'], ['pies', 'dog']])
  })
  it('ręczny separator i separatory kart', () => {
    expect(pairs('a: b - c', { fieldSep: '-' })).toEqual([['a: b', 'c']])
    expect(pairs('a - b; c - d', { cardSep: 'semicolon', fieldSep: '-' })).toEqual([['a', 'b'], ['c', 'd']])
    expect(pairs('kot - cat\ndrugi wiersz\n\npies - dog', { cardSep: 'blank' })).toEqual([['kot', 'cat\ndrugi wiersz'], ['pies', 'dog']])
    expect(pairs('kot\na cat\n\npies\na dog')).toEqual([['kot', 'a cat'], ['pies', 'a dog']])
  })
  it('puste strony mają powód błędu', () => {
    expect(parseImport('a | b\n | c\nd |').rows.map((r) => r.error)).toEqual([undefined, 'emptyTerm', 'emptyDefinition'])
  })
})

describe('tabele i CSV', () => {
  it('tabela Markdown z nagłówkiem i numerem', () => {
    const r = parseImport('Tabela:\n\n| Nr | Termin | Definicja | Przykład |\n|---|:---|---|---|\n| 1 | a \\| b | c | d |\n| 2 | e | f<br>g | |\n\nTyle.')
    expect(r.rows).toMatchObject([{ term: 'a | b', definition: 'c', example: 'd' }, { term: 'e', definition: 'f\ng', example: '' }])
    expect(r.skipped).toEqual(['Tabela:', 'Tyle.'])
  })
  it('tabela bez rozpoznanych nagłówków', () => {
    expect(pairs('| English | Polski |\n|--|--|\n| cat | kot |')).toEqual([['cat', 'kot']])
  })
  it('CSV z cudzysłowami, wieloma liniami i nagłówkiem', () => {
    const r = parseImport('term,definition,example\n"a, b","linia 1\nlinia ""2""",x\nc,d,', { fileType: 'csv' })
    expect(r.rows).toMatchObject([{ term: 'a, b', definition: 'linia 1\nlinia "2"', example: 'x' }, { term: 'c', definition: 'd' }])
  })
  it('wklejony CSV rozpoznany po cudzysłowach i średnikach', () => {
    expect(pairs('"a";"b;c"\n"d";"e"')).toEqual([['a', 'b;c'], ['d', 'e']])
  })
})

it('2000 kart parsuje się szybko', () => {
  const json = JSON.stringify({ cards: Array.from({ length: 2000 }, (_, i) => ({ term: `t${i}`, definition: 'd '.repeat(40) })) })
  const t = performance.now()
  expect(parseImport(json).rows).toHaveLength(2000)
  expect(performance.now() - t).toBeLessThan(1000)
})

describe('duplikaty', () => {
  const row = (term: string, definition: string) => validateRow({ term, definition, example: '', note: '' })
  const existing = [{ id: '1', term: 'Kot  domowy' }]
  const rows = [row('kot domowy', 'x'), row('pies', '1'), row(' PIES ', '2'), row('', 'z')]
  it('pomija', () => {
    const p = planImport(existing, rows, 'skip')
    expect(p.add.map((r) => r.definition)).toEqual(['1'])
    expect(p).toMatchObject({ update: [], valid: 3, invalid: 1, duplicates: 2 })
  })
  it('zastępuje', () => {
    const p = planImport(existing, rows, 'replace')
    expect(p.update).toMatchObject([{ id: '1', row: { definition: 'x' } }])
    expect(p.add.map((r) => r.definition)).toEqual(['2'])
  })
  it('dodaje', () => expect(planImport(existing, rows, 'add').add).toHaveLength(3))
})
