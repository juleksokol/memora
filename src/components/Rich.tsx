import katex from 'katex'
import 'katex/dist/katex.min.css'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Mini-markdown: **pogrubienie**, *kursywa*, `kod`, listy, $LaTeX$ i $$LaTeX$$. */
export function renderRich(src: string): string {
  const maths: string[] = []
  let s = src.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (_m, block: string | undefined, inline: string | undefined) => {
    const tex = (block ?? inline ?? '').trim()
    let html: string
    try {
      html = katex.renderToString(tex, { displayMode: block !== undefined, throwOnError: false })
    } catch {
      html = esc(tex)
    }
    maths.push(html)
    return `\u0000${maths.length - 1}\u0000`
  })

  s = esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')

  const out: string[] = []
  let list: 'ul' | 'ol' | null = null
  for (const line of s.split('\n')) {
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line)
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    const kind = ul ? 'ul' : ol ? 'ol' : null
    if (kind !== list) {
      if (list) out.push(`</${list}>`)
      if (kind) out.push(`<${kind}>`)
      list = kind
    }
    const m = ul ?? ol
    out.push(m ? `<li>${m[1]}</li>` : `${line}<br/>`)
  }
  if (list) out.push(`</${list}>`)

  return out
    .join('')
    .replace(/(<br\/>)+$/, '')
    .replace(/\u0000(\d+)\u0000/g, (_m, i: string) => maths[Number(i)])
}

export default function Rich({ text, className = '' }: { text: string; className?: string }) {
  return <div className={`rich ${className}`} dangerouslySetInnerHTML={{ __html: renderRich(text) }} />
}
