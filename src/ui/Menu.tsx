import { MoreVertical, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { t } from '../strings'
import { cx, IconButton } from './base'

export interface MenuItem {
  label: string
  icon: LucideIcon
  onSelect: () => unknown
  danger?: boolean
}

export function Menu({ label = t.common.more, items }: { label?: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const close = () => {
    setOpen(false)
    root.current?.querySelector<HTMLElement>('button')?.focus()
  }
  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (!open) return
        if (e.key === 'Escape') close()
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        const all = [...root.current!.querySelectorAll<HTMLElement>('[role=menuitem]')]
        const i = all.indexOf(document.activeElement as HTMLElement)
        all.at((i + (e.key === 'ArrowDown' ? 1 : -1)) % all.length)?.focus()
      }}
    >
      <IconButton icon={MoreVertical} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div role="menu" aria-label={label} className="absolute right-0 z-20 mt-1 w-56 rounded-lg bg-surface p-1 shadow-[0_0_0_1px_var(--line),0_10px_30px_rgb(20_12_26/0.25)]">
          {items.map(({ label, icon: Icon, onSelect, danger }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              className={cx('btn btn-quiet w-full justify-start font-normal', danger && 'text-again')}
              onClick={() => {
                close()
                void onSelect()
              }}
            >
              <Icon size={18} aria-hidden />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
