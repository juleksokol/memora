import type { Media } from '../db/types'
import { fromBase64, toBase64 } from './bytes'
import type { MediaPayload } from './importParser'

/** Bezpieczny zapas pod limitem 1 MiB na dokument Firestore. */
export const MAX_MEDIA_BYTES = 900_000

export const isWebUrl = (u: string) => /^https?:\/\/\S+$/i.test(u)

export function toPayload(m: Media | undefined): MediaPayload | undefined {
  if (!m) return undefined
  if (m.data) return { mime: m.mime, data: toBase64(m.data) }
  return m.url ? { url: m.url } : undefined
}

/** Zwraca null, gdy dane są uszkodzone, za duże albo innego typu niż zadeklarowany. */
export function fromPayload(kind: Media['kind'], p: MediaPayload): Pick<Media, 'kind' | 'mime' | 'data' | 'url'> | null {
  if (p.url) return isWebUrl(p.url) ? { kind, mime: '', data: null, url: p.url } : null
  if (!p.data || !p.mime?.startsWith(`${kind}/`)) return null
  try {
    const data = fromBase64(p.data)
    return data.length > 0 && data.length <= MAX_MEDIA_BYTES ? { kind, mime: p.mime, data, url: null } : null
  } catch {
    return null
  }
}
