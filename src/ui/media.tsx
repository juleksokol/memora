import { Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db } from '../db/db'
import type { Card, Deck, Side } from '../db/types'
import { speak, ttsSupported, useVoices, voicesFor } from '../lib/tts'
import { langName } from '../lib/langs'
import { t } from '../strings'
import { IconButton, cx } from './base'
import { toast } from './feedback'

const CACHE_LIMIT = 80
const urls = new Map<string, string>()

/** Adres obrazka lub nagrania; trzymany w pamięci, żeby kolejne karty pokazywały się od razu. */
async function loadMedia(id: string): Promise<string | undefined> {
  const known = urls.get(id)
  if (known) return known
  const m = await db.media.get(id)
  if (!m || m.deletedAt !== null) return undefined
  const url = m.data ? URL.createObjectURL(new Blob([m.data], { type: m.mime })) : (m.url ?? undefined)
  if (!url) return undefined
  urls.set(id, url)
  if (urls.size > CACHE_LIMIT) {
    const [oldest, old] = urls.entries().next().value!
    urls.delete(oldest)
    if (old.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(old), 60_000)
  }
  return url
}

/** Wczytuje i dekoduje obrazki następnych kart. */
export async function preload(cards: readonly (Card | undefined)[]) {
  for (const c of cards) {
    if (c?.audioId) await loadMedia(c.audioId)
    const url = c?.imageId && (await loadMedia(c.imageId))
    if (!url) continue
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {})
  }
}

export function useMediaUrl(id: string | null): string | undefined {
  const [loaded, setLoaded] = useState<{ id: string; url: string | undefined }>()
  useEffect(() => {
    if (!id || urls.has(id)) return
    let active = true
    void loadMedia(id).then((url) => active && setLoaded({ id, url }))
    return () => {
      active = false
    }
  }, [id])
  if (!id) return undefined
  return urls.get(id) ?? (loaded?.id === id ? loaded.url : undefined)
}

export function CardImage({ id, className }: { id: string | null; className?: string }) {
  const url = useMediaUrl(id)
  return url ? <img src={url} alt={t.editor.imageAlt} className={cx('mx-auto object-contain', className)} /> : null
}

export function AudioButton({ id }: { id: string | null }) {
  const url = useMediaUrl(id)
  if (!url) return null
  return (
    <IconButton
      icon={Volume2}
      label={t.editor.play}
      onClick={(e) => {
        e.stopPropagation()
        e.currentTarget.blur()
        void new Audio(url).play().catch(() => toast(t.common.failed))
      }}
    />
  )
}

export const sideVoice = (deck: Deck | undefined, side: Side): [lang: string, voice: string] =>
  side === 'term' ? [deck?.termLang ?? '', deck?.termVoice ?? ''] : [deck?.defLang ?? '', deck?.defVoice ?? '']

export const speakSide = (card: Card, deck: Deck | undefined, side: Side) => speak(card[side], ...sideVoice(deck, side))

export function useMissingVoice(lang: string): string | null {
  const voices = useVoices()
  if (!ttsSupported) return t.decks.noTts
  return lang && voicesFor(voices, lang).length === 0 ? t.decks.noVoice(langName(lang)) : null
}

export function SpeakButton({ card, deck, side, className }: { card: Card; deck: Deck | undefined; side: Side; className?: string }) {
  const problem = useMissingVoice(sideVoice(deck, side)[0])
  return (
    <IconButton
      icon={Volume2}
      label={t.study.speak}
      className={className}
      onClick={(e) => {
        e.stopPropagation()
        e.currentTarget.blur()
        if (problem) toast(problem)
        else void speakSide(card, deck, side)
      }}
    />
  )
}
