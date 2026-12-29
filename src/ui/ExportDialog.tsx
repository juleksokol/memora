import { Copy, Download } from 'lucide-react'
import { useState } from 'react'
import { deckMedia } from '../db/repo'
import type { Card, Deck, Subject } from '../db/types'
import { deckToCsv, deckToJson, deckToTxt } from '../lib/exporter'
import { t } from '../strings'
import { Button, Modal } from './base'
import { copyText, downloadText } from './feedback'

const MIME = { json: 'application/json', csv: 'text/csv', txt: 'text/plain' }
type Format = keyof typeof MIME

const fileName = (title: string) => title.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'zestaw'

export function ExportDialog({ deck, subject, cards, onClose }: { deck: Deck; subject: Subject | undefined; cards: Card[]; onClose: () => void }) {
  const [format, setFormat] = useState<Format>('json')
  const build = async () =>
    format === 'json' ? deckToJson(deck, subject ?? null, cards, await deckMedia(cards)) : format === 'csv' ? deckToCsv(cards) : deckToTxt(cards)
  return (
    <Modal title={t.export.title} onClose={onClose}>
      <fieldset className="mb-5">
        <legend className="sr-only">{t.import.format}</legend>
        {(Object.keys(MIME) as Format[]).map((f) => (
          <label key={f} className="flex min-h-11 items-center gap-3">
            <input type="radio" name="format" className="size-5 accent-accent" checked={format === f} onChange={() => setFormat(f)} />
            {t.export[f]}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <Button icon={Copy} onClick={async () => copyText(await build())}>
          {t.export.copy}
        </Button>
        <Button variant="primary" icon={Download} onClick={async () => downloadText(`${fileName(deck.title)}.${format}`, await build(), MIME[format])}>
          {t.export.download}
        </Button>
      </div>
    </Modal>
  )
}
