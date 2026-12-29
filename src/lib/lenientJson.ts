/**
 * Pobłażliwy parser JSON dla odpowiedzi AI: przecinki na końcu, surowe nowe linie w tekstach,
 * LaTeX bez podwójnych ukośników i odpowiedzi ucięte w połowie.
 */
export interface LenientResult {
  value: unknown
  end: number
  complete: boolean
}

const WS = /\s/
// Komendy LaTeX zaczynające się od liter, które w JSON oznaczają \n, \r i \t.
const LATEX = /^(?:neq?|nu|nabla|not(?:in)?|neg|ngeq|nleq|nmid|rho|rightarrow|right|rangle|rceil|rfloor|rm|text\w*|times|theta|tan|tau|to|top|tilde|tfrac|triangle\w*|therefore)(?![a-zA-Z])/
const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\', '/': '/' }

class Unparsable extends Error {}

export function parseLenient(src: string, start: number): LenientResult | null {
  let i = start
  const incomplete = Symbol('incomplete')

  const skip = () => {
    while (i < src.length && WS.test(src[i]!)) i++
  }

  function string(): string | typeof incomplete {
    i++
    const parts: string[] = []
    let from = i
    let dollars = 0
    for (; i < src.length; i++) {
      const c = src[i]!
      if (c === '"') {
        parts.push(src.slice(from, i++))
        return parts.join('')
      }
      if (c === '$') dollars++
      if (c !== '\\') continue
      parts.push(src.slice(from, i))
      const n = src[i + 1]
      if (n === undefined) return incomplete
      const hex = n === 'u' ? /^[0-9a-fA-F]{4}/.exec(src.slice(i + 2, i + 6)) : null
      if (hex) {
        parts.push(String.fromCharCode(parseInt(hex[0], 16)))
        i += 5
      } else if ('nrt'.includes(n) && dollars % 2 === 1 && LATEX.test(src.slice(i + 1, i + 24))) {
        parts.push('\\', n)
        i += 1
      } else {
        parts.push(ESCAPES[n] ?? '\\' + n)
        i += 1
      }
      from = i + 1
    }
    return incomplete
  }

  function value(): { v: unknown; complete: boolean } {
    skip()
    const c = src[i]
    if (c === undefined) return { v: incomplete, complete: false }
    if (c === '"') {
      const s = string()
      return { v: s, complete: s !== incomplete }
    }
    if (c === '[') {
      i++
      const out: unknown[] = []
      for (;;) {
        skip()
        if (src[i] === ',') {
          i++
          continue
        }
        if (src[i] === ']') {
          i++
          return { v: out, complete: true }
        }
        if (i >= src.length) return { v: out, complete: false }
        const item = value()
        if (!item.complete) return { v: out, complete: false }
        out.push(item.v)
      }
    }
    if (c === '{') {
      i++
      const out: Record<string, unknown> = Object.create(null)
      for (;;) {
        skip()
        if (src[i] === ',') {
          i++
          continue
        }
        if (src[i] === '}') {
          i++
          return { v: out, complete: true }
        }
        if (i >= src.length) return { v: out, complete: false }
        if (src[i] !== '"') throw new Unparsable()
        const key = string()
        skip()
        if (key === incomplete || i >= src.length) return { v: out, complete: false }
        if (src[i] !== ':') throw new Unparsable()
        i++
        const item = value()
        if (item.complete || (typeof item.v === 'object' && item.v !== null)) out[key as string] = item.v
        if (!item.complete) return { v: out, complete: false }
      }
    }
    const word = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(src.slice(i, i + 40))
    if (!word) {
      if (src.length - i < 6 && /^[a-z-]*$/.test(src.slice(i))) return { v: incomplete, complete: false }
      throw new Unparsable()
    }
    i += word[0].length
    return { v: JSON.parse(word[0].replace(/^(-?)0+(?=\d)/, '$1')), complete: true }
  }

  try {
    const r = value()
    return { value: r.v, end: i, complete: r.complete }
  } catch (e) {
    if (e instanceof Unparsable) return null
    throw e
  }
}
