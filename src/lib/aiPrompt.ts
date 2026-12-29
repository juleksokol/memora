import { langName } from './langs'

export interface PromptOptions {
  topic: string
  count: number
  level: string
  termLang: string
  defLang: string
  extras: boolean
  format: 'json' | 'lines'
}

export function buildAiPrompt(o: PromptOptions): string {
  const topic = o.topic.trim() || '[wpisz temat]'
  const intro = [
    `Przygotuj fiszki do nauki. Temat: ${topic}. Liczba fiszek: ${o.count}.`,
    o.level.trim() && `Poziom: ${o.level.trim()}.`,
    `Język terminów: ${langName(o.termLang)}. Język definicji: ${langName(o.defLang)}.`,
  ]
  const rules = ['Zasady:', '- jedno pojęcie na kartę,', '- definicje krótkie i jednoznaczne,', '- żadnych duplikatów,']
  if (o.format === 'lines') {
    return [
      ...intro,
      ...rules,
      '- każda fiszka w osobnej linii, w układzie: termin | definicja',
      '- nie używaj znaku | wewnątrz terminu ani definicji,',
      '- bez numeracji, wstępu, nagłówków i komentarzy.',
      'Zwróć tylko te linie.',
    ].filter(Boolean).join('\n')
  }
  const card = o.extras
    ? '{"term":"...","definition":"...","example":"...","note":"..."}'
    : '{"term":"...","definition":"..."}'
  return [
    ...intro,
    ...rules,
    o.extras && '- "example" to krótkie zdanie z użyciem terminu, "note" to wskazówka ułatwiająca zapamiętanie (może być pusta),',
    '- wzory matematyczne zapisuj jako $...$ w LaTeX,',
    '- poprawnie escapuj znaki w JSON: cudzysłów jako \\", ukośnik jako \\\\, nową linię jako \\n.',
    'Odpowiedz samym JSON-em, bez wstępu, komentarzy i podsumowania, dokładnie w tym układzie:',
    `{"title":"...","termLang":"${o.termLang}","defLang":"${o.defLang}","cards":[${card}]}`,
  ].filter(Boolean).join('\n')
}
