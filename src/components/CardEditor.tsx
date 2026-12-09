import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Bold, ChevronDown, ChevronUp, GripVertical, Image as ImageIcon, Italic, List, Music, Sigma, Trash2 } from 'lucide-react'
import type { Card } from '../lib/types'
import { updateCard } from '../lib/db'
import { fileToDataUrl, fileToImageDataUrl } from '../lib/media'
import { btnIcon, field } from './ui'

type F = Pick<Card, 'term' | 'definition' | 'example' | 'note' | 'image' | 'audio'>
type TextKey = 'term' | 'definition' | 'example' | 'note'

function applyFormat(el: HTMLTextAreaElement, kind: 'b' | 'i' | 'ul' | 'math'): string {
  const { selectionStart: s, selectionEnd: e, value: v } = el
  const sel = v.slice(s, e)
  let ins: string
  if (kind === 'ul') ins = (sel || 'element').split('\n').map((l) => `- ${l}`).join('\n')
  else {
    const m = kind === 'b' ? '**' : kind === 'i' ? '*' : '$'
    ins = `${m}${sel || 'tekst'}${m}`
  }
  return v.slice(0, s) + ins + v.slice(e)
}

interface Props {
  card: Card
  index: number
  total: number
  autoFocus?: boolean
  onMove: (dir: -1 | 1) => void
  onDelete: () => void
  onDragStart: () => void
  onDropOn: () => void
}

export default function CardRow({ card, index, total, autoFocus, onMove, onDelete, onDragStart, onDropOn }: Props) {
  const [f, setF] = useState<F>({
    term: card.term,
    definition: card.definition,
    example: card.example,
    note: card.note,
    image: card.image,
    audio: card.audio,
  })
  const [open, setOpen] = useState(Boolean(card.example || card.note || card.image || card.audio))
  const [canDrag, setCanDrag] = useState(false)
  const [over, setOver] = useState(false)
  const refs = useRef<Partial<Record<TextKey, HTMLTextAreaElement | null>>>({})
  const last = useRef<TextKey>('definition')

  const save = (patch: Partial<F>) => {
    setF((p) => ({ ...p, ...patch }))
    void updateCard(card.id, patch)
  }
  const commit = (k: TextKey) => () => {
    if (f[k] !== card[k]) void updateCard(card.id, { [k]: f[k] } as Partial<Card>)
  }
  const bind = (k: TextKey) => ({
    value: f[k],
    ref: (el: HTMLTextAreaElement | null) => {
      refs.current[k] = el
    },
    onFocus: () => {
      last.current = k
    },
    onChange: (e: ChangeEvent<HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value })),
    onBlur: commit(k),
  })

  const format = (kind: 'b' | 'i' | 'ul' | 'math') => {
    const el = refs.current[last.current]
    if (el) save({ [last.current]: applyFormat(el, kind) } as Partial<F>)
  }

  async function onImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      save({ image: await fileToImageDataUrl(file) })
    } catch (err) {
      alert((err as Error).message)
    }
  }
  async function onAudio(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      save({ audio: await fileToDataUrl(file, 400_000) })
    } catch (err) {
      alert((err as Error).message)
    }
  }

  const dragOver = (e: DragEvent) => {
    e.preventDefault()
    setOver(true)
  }

  return (
    <div
      draggable={canDrag}
      onDragStart={onDragStart}
      onDragOver={dragOver}
      onDragLeave={() => setOver(false)}
      onDrop={() => {
        setOver(false)
        onDropOn()
      }}
      onDragEnd={() => setCanDrag(false)}
      className={`rounded-xl border bg-surface p-3 ${over ? 'border-primary' : 'border-line'}`}
    >
      <div className="flex gap-2">
        <div className="flex flex-col items-center gap-0.5 pt-1">
          <span
            className="cursor-grab touch-none text-muted"
            onMouseDown={() => setCanDrag(true)}
            onMouseUp={() => setCanDrag(false)}
            aria-hidden
            title="Przeciągnij, aby zmienić kolejność"
          >
            <GripVertical size={16} />
          </span>
          <span className="text-[11px] tabular-nums text-muted">{index + 1}</span>
        </div>

        <div className="grid flex-1 gap-2 sm:grid-cols-2">
          <textarea className={field} rows={2} placeholder="Termin" autoFocus={autoFocus} {...bind('term')} />
          <textarea className={field} rows={2} placeholder="Definicja" {...bind('definition')} />
        </div>

        <div className="flex flex-col">
          <button className={btnIcon} disabled={index === 0} onClick={() => onMove(-1)} aria-label="Przesuń w górę">
            <ChevronUp size={16} />
          </button>
          <button className={btnIcon} disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Przesuń w dół">
            <ChevronDown size={16} />
          </button>
          <button className={`${btnIcon} hover:text-bad`} onClick={onDelete} aria-label="Usuń kartę">
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className="mt-2 pl-7">
        <button className="text-xs font-medium text-primary hover:underline" onClick={() => setOpen(!open)}>
          {open ? 'Ukryj dodatki' : 'Przykład, notatka, obrazek, audio, formatowanie'}
        </button>

        {open && (
          <div className="mt-2 space-y-2">
            <div className="flex flex-wrap gap-1">
              <button className={btnIcon} onClick={() => format('b')} aria-label="Pogrubienie" title="Pogrubienie">
                <Bold size={15} />
              </button>
              <button className={btnIcon} onClick={() => format('i')} aria-label="Kursywa" title="Kursywa">
                <Italic size={15} />
              </button>
              <button className={btnIcon} onClick={() => format('ul')} aria-label="Lista" title="Lista">
                <List size={15} />
              </button>
              <button className={btnIcon} onClick={() => format('math')} aria-label="Wzór LaTeX" title="Wzór LaTeX: $x^2$">
                <Sigma size={15} />
              </button>
              <span className="self-center text-xs text-muted">Formatowanie działa w ostatnio klikniętym polu.</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <textarea className={field} rows={2} placeholder="Przykład użycia" {...bind('example')} />
              <textarea className={field} rows={2} placeholder="Notatka / komentarz" {...bind('note')} />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="flex gap-2">
                  <input
                    className={field}
                    placeholder="URL obrazka"
                    value={f.image.startsWith('data:') ? '(wgrany plik)' : f.image}
                    readOnly={f.image.startsWith('data:')}
                    onChange={(e) => setF((p) => ({ ...p, image: e.target.value }))}
                    onBlur={() => f.image !== card.image && save({ image: f.image })}
                  />
                  <label className={`${btnIcon} cursor-pointer border border-line`} title="Wgraj obrazek">
                    <ImageIcon size={16} />
                    <input type="file" accept="image/*" className="hidden" onChange={onImage} />
                  </label>
                </div>
                {f.image && (
                  <div className="flex items-center gap-2">
                    <img src={f.image} alt="" className="h-12 rounded object-cover" />
                    <button className="text-xs text-bad hover:underline" onClick={() => save({ image: '' })}>
                      Usuń obrazek
                    </button>
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <div className="flex gap-2">
                  <input
                    className={field}
                    placeholder="URL nagrania audio"
                    value={f.audio.startsWith('data:') ? '(wgrany plik)' : f.audio}
                    readOnly={f.audio.startsWith('data:')}
                    onChange={(e) => setF((p) => ({ ...p, audio: e.target.value }))}
                    onBlur={() => f.audio !== card.audio && save({ audio: f.audio })}
                  />
                  <label className={`${btnIcon} cursor-pointer border border-line`} title="Wgraj audio (max 400 KB)">
                    <Music size={16} />
                    <input type="file" accept="audio/*" className="hidden" onChange={onAudio} />
                  </label>
                </div>
                {f.audio && (
                  <div className="flex items-center gap-2">
                    <audio src={f.audio} controls className="h-8 max-w-full" />
                    <button className="text-xs text-bad hover:underline" onClick={() => save({ audio: '' })}>
                      Usuń
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
