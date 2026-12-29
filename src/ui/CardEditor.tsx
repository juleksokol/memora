import { Bold, Code, Image as ImageIcon, Italic, List, Music, Sigma, Trash2, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { clearDraft, saveDraft } from '../db/drafts'
import { setCardMedia, updateCard, type MediaContent } from '../db/repo'
import type { Card } from '../db/types'
import { imageFromFile, MAX_AUDIO_BYTES } from '../lib/imageFile'
import type { CardFields } from '../lib/importParser'
import { isWebUrl } from '../lib/mediaPayload'
import { t } from '../strings'
import { Button, cx } from './base'
import { Rich } from './bits'
import { AudioButton, CardImage } from './media'

type Field = keyof CardFields
const FIELDS: Field[] = ['term', 'definition', 'example', 'note']

/** Autozapis: po opuszczeniu pola i po sekundzie bez pisania. */
function useAutosave(card: Card) {
  const [edits, setEdits] = useState<Partial<CardFields>>({})
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const pending = useRef<Partial<CardFields> | null>(null)
  const timer = useRef(0)
  const id = card.id

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const change = pending.current
    if (!change) return
    pending.current = null
    try {
      await updateCard(id, change)
      if (!pending.current) {
        clearDraft(id)
        setStatus('saved')
      }
    } catch {
      pending.current = { ...change, ...(pending.current as Partial<CardFields> | null) }
      setStatus('failed')
    }
  }, [id])

  useEffect(() => {
    const onHide = () => void flush()
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      void flush()
    }
  }, [flush])

  // Po zapisie wartości wracają do bazy jako jedynego źródła, żeby było widać zmiany z synchronizacji.
  const settled = FIELDS.every((f) => edits[f] === undefined || edits[f] === card[f])
  if (status === 'saved' && settled && Object.keys(edits).length > 0) setEdits({})

  const change = (field: Field, value: string) => {
    const next = { ...edits, [field]: value }
    setEdits(next)
    setStatus('saving')
    pending.current = { ...pending.current, [field]: value }
    saveDraft(id, { term: card.term, definition: card.definition, example: card.example, note: card.note, ...next })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), 1000)
  }
  return { value: (f: Field) => edits[f] ?? card[f], change, flush, status }
}

const FORMATS: { icon: LucideIcon; label: string; before: string; after: string; line?: boolean }[] = [
  { icon: Bold, label: t.editor.bold, before: '**', after: '**' },
  { icon: Italic, label: t.editor.italic, before: '*', after: '*' },
  { icon: List, label: t.editor.list, before: '- ', after: '', line: true },
  { icon: Code, label: t.editor.code, before: '`', after: '`' },
  { icon: Sigma, label: t.editor.math, before: '$', after: '$' },
]

const hasMarkup = (s: string) => /[*_`$\\]|^\s*(?:[-+]|\d+\.)\s|\n/m.test(s)

function RichField({ label, value, onChange, onBlur, autoFocus, big }: { label: string; value: string; onChange: (v: string) => void; onBlur: () => void; autoFocus?: boolean; big?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const id = useId()
  const [active, setActive] = useState(false)
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])

  const format = (f: (typeof FORMATS)[number]) => {
    const el = ref.current!
    const { selectionStart: a, selectionEnd: b } = el
    const picked = value.slice(a, b)
    const body = f.line ? picked.split('\n').map((l) => f.before + l).join('\n') : f.before + picked + f.after
    const lead = f.line && a > 0 && value[a - 1] !== '\n' ? '\n' : ''
    onChange(value.slice(0, a) + lead + body + value.slice(b))
    requestAnimationFrame(() => {
      const from = a + lead.length + (f.line ? body.length : f.before.length)
      el.focus()
      el.setSelectionRange(from, f.line ? from : from + picked.length)
    })
  }
  return (
    <div
      className="min-w-0"
      onFocus={() => setActive(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return
        setActive(false)
        onBlur()
      }}
    >
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      <textarea ref={ref} id={id} rows={1} value={value} onChange={(e) => onChange(e.target.value)} className={cx('field field-sizing-content max-h-80 resize-none', big && 'font-card text-lg')} />
      {active && (
        <div className="mt-1 flex">
          {FORMATS.map((f) => (
            <button key={f.label} type="button" aria-label={f.label} title={f.label} className="btn btn-quiet btn-icon text-muted" onMouseDown={(e) => e.preventDefault()} onClick={() => format(f)}>
              <f.icon size={18} aria-hidden />
            </button>
          ))}
        </div>
      )}
      {hasMarkup(value) && (
        <div className="mt-1 rounded-lg bg-sunken px-3 py-2">
          <span className="sr-only">{t.editor.preview}: </span>
          <Rich text={value} className="font-card" />
        </div>
      )}
    </div>
  )
}

function MediaField({ card, kind }: { card: Card; kind: 'image' | 'audio' }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const id = kind === 'image' ? card.imageId : card.audioId
  const hintId = useId()

  const save = async (content: MediaContent) => {
    setError('')
    await setCardMedia(card.id, content)
  }
  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (kind === 'image') {
      await imageFromFile(file).then(save, () => setError(t.editor.badImage))
      return
    }
    if (!file.type.startsWith('audio/')) setError(t.editor.badAudio)
    else if (file.size > MAX_AUDIO_BYTES) setError(t.editor.audioTooBig)
    else await save({ kind, mime: file.type, data: new Uint8Array(await file.arrayBuffer()), url: null })
  }
  const onUrl = async () => {
    const value = url.trim()
    if (!isWebUrl(value)) return setError(t.editor.badUrl)
    await save({ kind, mime: '', data: null, url: value })
    setUrl('')
  }
  const Icon = kind === 'image' ? ImageIcon : Music
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-semibold">{t.editor[kind]}</legend>
      {id ? (
        <div className="flex items-center gap-2">
          {kind === 'image' ? <CardImage id={id} className="mx-0 max-h-24 rounded-lg" /> : <AudioButton id={id} />}
          <Button variant="quiet" icon={Trash2} onClick={() => setCardMedia(card.id, null, kind)}>
            {t.editor.removeMedia}
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="btn btn-plain w-full cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-accent">
            <Icon size={18} aria-hidden />
            {kind === 'image' ? t.editor.pickImage : t.editor.pickAudio}
            <input
              type="file"
              accept={`${kind}/*`}
              className="sr-only"
              onChange={(e) => {
                void onFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              className="field min-w-0"
              placeholder={t.editor.orUrl}
              aria-label={`${t.editor[kind]}: ${t.editor.orUrl}`}
              aria-describedby={hintId}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void onUrl()
              }}
            />
            <Button onClick={onUrl} disabled={!url.trim()}>
              {t.editor.useUrl}
            </Button>
          </div>
          <p id={hintId} className="text-sm text-muted">
            {t.editor.urlHint}
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm font-semibold text-again">
          {error}
        </p>
      )}
    </fieldset>
  )
}

/** Pola karty z autozapisem. Używane w zestawie i podczas nauki. */
export function CardEditor({ card, autoFocus }: { card: Card; autoFocus?: boolean }) {
  const { value, change, flush, status } = useAutosave(card)
  const field = (f: Field, props: { big?: boolean; autoFocus?: boolean } = {}) => (
    <RichField label={t.editor[f]} value={value(f)} onChange={(v) => change(f, v)} onBlur={flush} {...props} />
  )
  const filled = [card.example && t.editor.example, card.note && t.editor.note, card.imageId && t.editor.image, card.audioId && t.editor.audio].flatMap((x) => (x ? [x] : []))
  return (
    <div className="min-w-0 flex-1">
      <div className="grid gap-3 sm:grid-cols-2">
        {field('term', { big: true, autoFocus })}
        {field('definition', { big: true })}
      </div>
      <details className="mt-2">
        <summary className="flex min-h-11 items-center gap-2 text-sm font-semibold text-muted">{filled.length ? t.editor.extrasFilled(filled) : t.editor.extras}</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          {field('example')}
          {field('note')}
          <MediaField card={card} kind="image" />
          <MediaField card={card} kind="audio" />
        </div>
      </details>
      <p role="status" className={cx('h-5 text-right text-sm', status === 'failed' ? 'font-semibold text-again' : 'text-muted')}>
        {status === 'saving' ? t.editor.saving : status === 'saved' ? t.editor.saved : status === 'failed' ? t.editor.saveFailed : ''}
      </p>
    </div>
  )
}
