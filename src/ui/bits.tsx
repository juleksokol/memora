import { useMemo } from 'react'
import { renderRich } from '../lib/markdown'
import type { Mastery } from '../db/hooks'
import type { Subject } from '../db/types'
import { t } from '../strings'
import { cx } from './base'

export function Rich({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => renderRich(text), [text])
  // Wynik renderRich jest po sanityzacji (patrz lib/markdown.ts).
  return <div className={cx('rich', className)} dangerouslySetInnerHTML={{ __html: html }} />
}

/** Czarny albo biały tekst, zależnie od jasności koloru przedmiotu. */
function textOn(color: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)
  if (!m) return '#fff'
  const [r, g, b] = m.slice(1).map((h) => {
    const v = parseInt(h, 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff'
}

export function DividerTab({ subject, children }: { subject: Pick<Subject, 'name' | 'color'> | undefined; children?: React.ReactNode }) {
  const color = subject?.color
  return (
    <span className="divider-tab" style={color ? { background: color, color: textOn(color) } : { background: 'var(--sunken)', color: 'var(--muted)' }}>
      {children ?? subject?.name ?? t.common.noSubject}
    </span>
  )
}

export function MasteryBar({ m, className }: { m: Mastery; className?: string }) {
  const label = t.common.masteryLabel(m.mastered, m.learning, m.total - m.mastered - m.learning)
  const width = (n: number) => ({ width: m.total ? `${(n / m.total) * 100}%` : 0 })
  return (
    <div role="img" aria-label={label} title={label} className={cx('flex h-2 overflow-hidden rounded-full bg-sunken', className)}>
      <div className="bg-good" style={width(m.mastered)} />
      <div className="bg-good/40" style={width(m.learning)} />
    </div>
  )
}
