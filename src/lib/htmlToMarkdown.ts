const BLOCK = 'p,div,section,article,h1,h2,h3,h4,h5,h6,ul,ol,li,pre,table,blockquote,hr'
const SKIP = new Set(['STYLE', 'SCRIPT', 'TITLE', 'META', 'LINK', 'HEAD', 'BUTTON', 'SVG'])

function wrap(text: string, mark: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!
  return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : text
}

function weight(el: HTMLElement): boolean {
  const w = el.style?.fontWeight
  return w === 'bold' || Number(w) >= 600
}

function inline(node: Node, plain = false): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ').replace(/[*`]/g, '\\$&')
  if (!(node instanceof Element) || SKIP.has(node.tagName.toUpperCase())) return ''
  if (node.tagName === 'BR') return '\n'
  if (node.tagName === 'CODE') {
    const code = (node.textContent ?? '').replace(/\s+/g, ' ')
    return code.includes('`') ? `\`\` ${code} \`\`` : code && `\`${code}\``
  }
  const isBold = !plain && (/^(?:STRONG|B)$/.test(node.tagName) ? (node as HTMLElement).style.fontWeight !== 'normal' : node.tagName === 'SPAN' && weight(node as HTMLElement))
  const inner = [...node.childNodes].map((n) => inline(n, plain || isBold)).join('')
  if (isBold) return wrap(inner, '**')
  return !plain && /^(?:EM|I)$/.test(node.tagName) ? wrap(inner, '*') : inner
}

const indent = (s: string, by: string) => s.replace(/\n(?=.)/g, `\n${by}`)

function list(el: Element): string {
  let n = Number(el.getAttribute('start') ?? 1)
  return [...el.children]
    .filter((li) => li.tagName === 'LI')
    .map((li) => {
      const mark = el.tagName === 'OL' ? `${n++}. ` : '- '
      return mark + indent(blocks(li).join('\n'), ' '.repeat(mark.length))
    })
    .join('\n')
}

function table(el: Element): string {
  const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => inline(c, true).trim().replace(/\|/g, '\\|').replace(/\n/g, '<br>')))
  if (!rows[0]) return ''
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`
  return [line(rows[0]), line(rows[0].map(() => '---')), ...rows.slice(1).map(line)].join('\n')
}

function blocks(parent: Node): string[] {
  const out: string[] = []
  let run = ''
  const flush = () => {
    if (run.trim()) out.push(run.trim())
    run = ''
  }
  for (const node of parent.childNodes) {
    const el = node instanceof Element ? node : null
    if (!el || !(el.matches(BLOCK) || el.querySelector(BLOCK))) {
      run += inline(node)
      continue
    }
    flush()
    const level = /^H([1-6])$/.exec(el.tagName)?.[1]
    if (SKIP.has(el.tagName.toUpperCase())) continue
    if (level) out.push(`${'#'.repeat(Number(level))} ${inline(el, true).trim()}`)
    else if (el.tagName === 'UL' || el.tagName === 'OL') out.push(list(el))
    else if (el.tagName === 'PRE') out.push(`\`\`\`\n${(el.textContent ?? '').replace(/\n$/, '')}\n\`\`\``)
    else if (el.tagName === 'TABLE') out.push(table(el))
    else if (el.tagName === 'HR') out.push('---')
    else out.push(...blocks(el))
  }
  flush()
  return out.filter(Boolean)
}

/** Zamienia sformatowany tekst ze schowka na Markdown, żeby nie zgubić nagłówków, list i kodu. */
export function htmlToMarkdown(html: string): string {
  // DOMParser nie uruchamia skryptów ani nie wczytuje obrazków.
  return blocks(new DOMParser().parseFromString(html, 'text/html').body).join('\n\n')
}
