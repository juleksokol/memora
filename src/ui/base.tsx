import { X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react'
import { t } from '../strings'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type Variant = 'primary' | 'plain' | 'quiet' | 'danger'

export function Button({ variant = 'plain', icon: Icon, className, children, ...p }: ComponentProps<'button'> & { variant?: Variant; icon?: LucideIcon }) {
  return (
    <button type="button" className={cx('btn', `btn-${variant}`, className)} {...p}>
      {Icon && <Icon size={18} aria-hidden />}
      {children}
    </button>
  )
}

export function IconButton({ icon: Icon, label, className, ...p }: Omit<ComponentProps<'button'>, 'children'> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('btn btn-quiet btn-icon', className)} {...p}>
      <Icon size={20} aria-hidden />
    </button>
  )
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        // Zdarzenie „cancel” z pola wyboru pliku też tu dociera.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className={cx('m-auto w-[calc(100%-1.5rem)] rounded-xl bg-surface text-ink', wide ? 'max-w-2xl' : 'max-w-lg')}
    >
      <div className="p-4 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id={id} className="min-w-0 pt-2">
            {title}
          </h2>
          <IconButton icon={X} label={t.common.close} onClick={onClose} className="-mr-2" />
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">{label}</span>
        {children}
      </label>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  )
}

export function Check({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cx('flex min-h-11 items-start gap-3 py-2.5', disabled && 'opacity-50')}>
      <input type="checkbox" className="mt-0.5 size-5 flex-none accent-accent" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  )
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-1 rounded-lg bg-sunken p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              'flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-md px-3 text-center text-[0.9375rem] font-semibold has-focus-visible:outline-3 has-focus-visible:outline-accent',
              o.value === value ? 'bg-surface text-ink shadow-[inset_0_0_0_1px_var(--edge)]' : 'text-muted',
            )}
          >
            <input type="radio" name={name} className="sr-only" checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function NumberField({ label, hint, value, min, max, onChange }: { label: string; hint?: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="number"
        inputMode="numeric"
        className="field max-w-32"
        min={min}
        max={max}
        key={value}
        defaultValue={value}
        onBlur={(e) => {
          const n = Math.round(Number(e.target.value))
          const next = e.target.value === '' || !Number.isFinite(n) ? value : Math.min(max, Math.max(min, n))
          e.target.value = String(next)
          if (next !== value) onChange(next)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
    </Field>
  )
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title}, ${t.app}`
  }, [title])
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="min-w-0">{title}</h1>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  )
}

export const Panel = ({ className, ...p }: ComponentProps<'section'>) => <section className={cx('rounded-xl bg-surface p-4 sm:p-5', className)} {...p} />

export const Loading = () => <p className="py-10 text-center text-muted">{t.common.loading}</p>
