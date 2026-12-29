import { plainText } from './markdown'

const SPECIAL: Record<string, string> = { ł: 'l', đ: 'd', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe' }

/** Małe litery, bez znaków diakrytycznych, pojedyncze spacje. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/[łđøßæœ]/g, (c) => SPECIAL[c]!)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalize(s: string): string {
  const folded = fold(s)
  // Bez liter interpunkcja ma znaczenie („-5”, „3.14”), więc jej nie usuwamy.
  if (!/\p{L}/u.test(folded)) return folded.replace(/\s/g, '')
  return folded.replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim()
}

/** Czy odpowiedź zgadza się z całością albo z jednym z wariantów rozdzielonych `/`, `;`, `|`. */
export function isCorrect(answer: string, expected: string): boolean {
  const given = normalize(plainText(answer))
  if (given === '') return false
  const whole = plainText(expected)
  return [whole, ...whole.split(/[/;|]/)].some((v) => normalize(v) === given)
}
