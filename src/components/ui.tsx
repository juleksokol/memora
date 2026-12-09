import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

const base =
  'inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50'
export const btnPrimary = `${base} bg-primary text-onprimary hover:bg-primary/90`
export const btnGhost = `${base} border border-line bg-surface text-ink hover:bg-ink/5`
export const btnDanger = `${base} border border-bad/40 bg-surface text-bad hover:bg-bad/10`
export const btnIcon =
  'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-ink/10 hover:text-ink disabled:opacity-30'
export const field =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40'

export function Label({ text, children, className = '' }: { text: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-muted">{text}</span>
      {children}
    </label>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg">{title}</h2>
          <button className={btnIcon} onClick={onClose} aria-label="Zamknij">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Pasek opanowania w stylu zakreślacza. */
export function Mastery({ value, className = '' }: { value: number; className?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100)
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className="h-2.5 flex-1 overflow-hidden rounded-sm bg-ink/10"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full bg-mark transition-[width] duration-500"
          style={{ width: `${pct}%`, clipPath: 'polygon(0 0, 100% 0, calc(100% - 4px) 100%, 0 100%)' }}
        />
      </div>
      <span className="w-9 text-right text-xs tabular-nums text-muted">{pct}%</span>
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-3 flex flex-wrap justify-center gap-2 text-sm text-muted">{children}</div>}
    </div>
  )
}

export function PageTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl">{children}</h1>
      {right && <div className="flex flex-wrap gap-2">{right}</div>}
    </div>
  )
}
