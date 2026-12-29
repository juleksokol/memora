import type { MediaContent } from '../db/repo'

const MAX_SIDE = 640
const TARGET_BYTES = 400_000
export const MAX_AUDIO_BYTES = 400 * 1024

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

/** Zmniejsza obrazek do 640 px i zapisuje jako WebP (Safari bez kodera WebP dostaje JPEG). */
export async function imageFromFile(file: Blob): Promise<MediaContent> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const w = img.naturalWidth || MAX_SIDE
    const h = img.naturalHeight || MAX_SIDE
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    let blob: Blob | null = null
    for (const q of [0.82, 0.6, 0.4]) {
      blob = await toBlob(canvas, 'image/webp', q)
      if (blob?.type !== 'image/webp') {
        ctx.globalCompositeOperation = 'destination-over'
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        blob = await toBlob(canvas, 'image/jpeg', q)
      }
      if (blob && blob.size <= TARGET_BYTES) break
    }
    if (!blob) throw new Error('image')
    return { kind: 'image', mime: blob.type, data: new Uint8Array(await blob.arrayBuffer()), url: null }
  } finally {
    URL.revokeObjectURL(url)
  }
}
