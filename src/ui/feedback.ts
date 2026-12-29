import { t } from '../strings'
import { createStore } from './store'

export interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => unknown }
}

export const toasts = createStore<Toast | null>(null)
let timer = 0
let nextId = 1

export function closeToast() {
  clearTimeout(timer)
  toasts.set(null)
}

export function toast(text: string, action?: Toast['action']) {
  clearTimeout(timer)
  toasts.set({ id: nextId++, text, ...(action && { action }) })
  timer = window.setTimeout(closeToast, action ? 8000 : 3500)
}

export const toastUndo = (text: string, undo: () => Promise<unknown>) => toast(text, { label: t.common.undo, run: undo })

export interface ConfirmRequest {
  title: string
  body?: string
  /** Przyciski w kolejności od zalecanego; „Anuluj” dochodzi sam. */
  options: { label: string; value: string; danger?: boolean }[]
  resolve: (value: string | null) => void
}

export const confirmRequest = createStore<ConfirmRequest | null>(null)

export const choose = (r: Omit<ConfirmRequest, 'resolve'>) =>
  new Promise<string | null>((resolve) => confirmRequest.set({ ...r, resolve }))

export const confirmDelete = async (title: string, body: string, label = t.common.delete) =>
  (await choose({ title, body, options: [{ label, value: 'yes', danger: true }] })) === 'yes'

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(t.common.copied)
    return true
  } catch {
    toast(t.common.copyFailed)
    return false
  }
}

export function downloadText(name: string, text: string, mime: string) {
  // BOM, żeby arkusze kalkulacyjne poprawnie odczytały polskie znaki w CSV.
  const url = URL.createObjectURL(new Blob([mime === 'text/csv' ? '\uFEFF' : '', text], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
