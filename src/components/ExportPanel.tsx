import { useState } from 'react'
import { ClipboardCopy, Download } from 'lucide-react'
import type { Card, Deck } from '../lib/types'
import { MIME, download, safeName, serialize, type ExportFormat } from '../lib/exportImport'
import { btnGhost, btnPrimary, field } from './ui'

export default function ExportPanel({ deck, cards }: { deck: Deck; cards: Card[] }) {
  const [format, setFormat] = useState<ExportFormat>('txt')
  const [copied, setCopied] = useState(false)
  const content = serialize(format, deck, cards)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(['txt', 'csv', 'json'] as const).map((f) => (
          <button key={f} className={format === f ? btnPrimary : btnGhost} onClick={() => setFormat(f)}>
            .{f}
          </button>
        ))}
      </div>
      <textarea className={`${field} min-h-[14rem] font-mono`} readOnly value={content.length > 20000 ? content.slice(0, 20000) + '\n…' : content} />
      <div className="flex flex-wrap gap-2">
        <button className={btnPrimary} onClick={() => download(`${safeName(deck.title)}.${format}`, content, MIME[format])}>
          <Download size={16} />
          Pobierz plik
        </button>
        <button
          className={btnGhost}
          onClick={async () => {
            await navigator.clipboard.writeText(content)
            setCopied(true)
            setTimeout(() => setCopied(false), 1800)
          }}
        >
          <ClipboardCopy size={16} />
          {copied ? 'Skopiowano' : 'Kopiuj do schowka'}
        </button>
      </div>
    </div>
  )
}
