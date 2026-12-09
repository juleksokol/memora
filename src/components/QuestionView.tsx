import type { Answer, Question } from '../lib/questions'
import Rich from './Rich'
import { field } from './ui'

interface Props {
  q: Question
  value: Answer | undefined
  onChange: (v: Answer) => void
  /** w trybie Nauka: kliknięcie odpowiedzi od razu ją zatwierdza */
  onCommit?: (v?: Answer) => void
  reveal?: boolean
}

const optBase = 'w-full rounded-lg border px-4 py-3 text-left text-sm transition-colors'

export default function QuestionView({ q, value, onChange, onCommit, reveal }: Props) {
  const choose = (v: string) => {
    if (reveal) return
    onChange(v)
    onCommit?.(v)
  }

  const optClass = (v: string, correct: boolean) => {
    if (reveal) {
      if (correct) return 'border-good bg-good/10'
      if (value === v) return 'border-bad bg-bad/10'
      return 'border-line opacity-60'
    }
    return value === v ? 'border-primary bg-primary/10' : 'border-line hover:bg-ink/5'
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line bg-surface p-5">
        {q.type === 'tf' && <p className="mb-2 text-xs text-muted">Czy ta odpowiedź pasuje do pytania?</p>}
        {q.type === 'match' && <p className="mb-2 text-xs text-muted">Dopasuj odpowiedzi</p>}
        {q.image && <img src={q.image} alt="" className="mb-3 max-h-36 rounded-lg object-contain" />}
        {q.type !== 'match' && <Rich text={q.prompt} className="font-serif text-xl leading-snug" />}
        {q.type === 'tf' && <Rich text={q.shown ?? ''} className="mt-3 border-l-2 border-mark pl-3 text-sm" />}
      </div>

      {q.type === 'mc' && (
        <div className="grid gap-2">
          {q.options?.map((o) => (
            <button key={o} type="button" className={`${optBase} ${optClass(o, o === q.answer)}`} onClick={() => choose(o)}>
              <Rich text={o} />
            </button>
          ))}
        </div>
      )}

      {q.type === 'tf' && (
        <div className="grid grid-cols-2 gap-2">
          {(['true', 'false'] as const).map((v) => (
            <button
              key={v}
              type="button"
              className={`${optBase} text-center ${optClass(v, (v === 'true') === q.isTrue)}`}
              onClick={() => choose(v)}
            >
              {v === 'true' ? 'Prawda' : 'Fałsz'}
            </button>
          ))}
        </div>
      )}

      {q.type === 'type' && (
        <input
          className={field}
          autoFocus
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Wpisz odpowiedź"
          disabled={reveal}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onCommit && !reveal) onCommit()
          }}
        />
      )}

      {q.type === 'match' && (
        <div className="space-y-2">
          {q.pairs?.map((p) => {
            const cur = typeof value === 'object' ? value[p.cardId] ?? '' : ''
            const ok = reveal && cur === p.right
            return (
              <div key={p.cardId} className={`rounded-lg border p-3 ${reveal ? (ok ? 'border-good' : 'border-bad') : 'border-line'}`}>
                <Rich text={p.left} className="mb-2 text-sm font-medium" />
                <select
                  className={field}
                  disabled={reveal}
                  value={cur}
                  onChange={(e) => onChange({ ...(typeof value === 'object' ? value : {}), [p.cardId]: e.target.value })}
                >
                  <option value="">Wybierz…</option>
                  {q.choices?.map((c) => (
                    <option key={c} value={c}>
                      {c.length > 80 ? c.slice(0, 80) + '…' : c}
                    </option>
                  ))}
                </select>
                {reveal && !ok && <p className="mt-1 text-xs text-good">Poprawnie: {p.right}</p>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
