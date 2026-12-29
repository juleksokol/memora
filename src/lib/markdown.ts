import DOMPurify from 'dompurify'
import katex from 'katex'
import { Marked, type Tokens } from 'marked'

/*
 * Surowy HTML jest wypisywany jako tekst, a wynik i tak przechodzi przez DOMPurify.
 * Wzory wstawiamy dopiero po sanityzacji, w miejsce pustych znaczników data-m.
 */

// Otwierający $ bez spacji po nim, zamykający bez spacji przed nim i bez cyfry po nim.
const INLINE_MATH = /^\$(?![\s$])((?:\\[\s\S]|[^\\$\n])*?[^\s\\$]|(?:\\[\s\S]|[^\\$\n])*?\\[^\s])\$(?!\d)/
const BLOCK_MATH = /^\$\$([\s\S]+?)\$\$/

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

let formulas: { tex: string; display: boolean }[] = []

const placeholder = (tex: string, display: boolean) => `<span data-m="${formulas.push({ tex, display }) - 1}"></span>`

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html: ({ text }: Tokens.HTML | Tokens.Tag) => escapeHtml(text),
    image: ({ text }) => escapeHtml(text),
  },
  extensions: [
    {
      name: 'math',
      level: 'inline',
      start: (src) => {
        const i = src.indexOf('$')
        return i < 0 ? undefined : i
      },
      tokenizer(src) {
        const block = BLOCK_MATH.exec(src)
        const m = block ?? INLINE_MATH.exec(src)
        return m ? { type: 'math', raw: m[0], tex: m[1]!.trim(), display: block !== null } : undefined
      },
      renderer: (t) => placeholder(String(t.tex), Boolean(t.display)),
    },
  ],
})

const cache = new Map<string, string>()

export function renderRich(source: string): string {
  const hit = cache.get(source)
  if (hit !== undefined) return hit
  formulas = []
  const html = DOMPurify.sanitize(marked.parse(source, { async: false }), {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'ul', 'ol', 'li', 'blockquote', 'a', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    ALLOWED_ATTR: ['href', 'start', 'data-m'],
  })
    .replace(/<a href=/g, '<a target="_blank" rel="noopener noreferrer" href=')
    .replace(/<span data-m="(\d+)"><\/span>/g, (_, i: string) => {
      const f = formulas[Number(i)]
      return f ? katex.renderToString(f.tex, { displayMode: f.display, throwOnError: false, trust: false }) : ''
    })
  if (cache.size > 3000) cache.clear()
  cache.set(source, html)
  return html
}

/** Tekst bez znaczników: do czytania na głos, porównań i wyszukiwania. */
export function plainText(source: string): string {
  return source
    .replace(/```[\w-]*\n?/g, '')
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\$\$([\s\S]+?)\$\$/g, '$1')
    .replace(/\$(?![\s$])([^$\n]*?[^\s$])\$(?!\d)/g, '$1')
    .replace(/\\([\\$*_`])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}
