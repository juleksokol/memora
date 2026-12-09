import { useMemo, useState, type ChangeEvent, type ReactNode } from 'react'
import { ClipboardCopy, FileUp } from 'lucide-react'
import { CARD_SEPS, FIELD_SEPS, buildAiPrompt, parseInput, sepLabel, type ParsedRow } from '../lib/parse'
import { norm } from '../lib/questions'
import { btnGhost, btnPrimary, field, Label } from './ui'

interface Props {
  existingTerms?: Set<string>
  submitLabel: string
  onImport: (rows: ParsedRow[]) => Promise<void> | void
  disabled?: boolean
  children?: ReactNode
}

export default function ImportPanel({ existingTerms, submitLabel, onImport, disabled, children }: Props) {
  const [text, setText] = useState('')
  const [fieldSep, setFieldSep] = useState('auto')
  const [cardSep, setCardSep] = useState('nl')
  const [skipDup, setSkipDup] = useState(true)
  const [topic, setTopic] = useState('')
  const [count, setCount] = useState(30)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  const { rows, sep } = useMemo(() => parseInput(text, fieldSep, cardSep), [text, fieldSep, cardSep])
  const valid = rows.filter((r) => !r.error)
  const invalid = rows.length - valid.length
  const toImport = skipDup && existingTerms ? valid.filter((r) => !existingTerms.has(norm(r.term))) : valid
  const skipped = valid.length - toImport.length

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setText(await f.text())
    if (/\.(csv|json)$/i.test(f.name)) setFieldSep('auto')
  }

  async function copyPrompt() {
    const promptSep = sep === 'JSON' || !sep ? '|' : sep
    await navigator.clipboard.writeText(buildAiPrompt(topic, count, promptSep))
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  async function submit() {
    setBusy(true)
    try {
      await onImport(toImport)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-line bg-surface p-4">
        <h3 className="mb-1 text-sm">1. Poproś AI o listę</h3>
        <p className="mb-3 text-xs text-muted">
          Skopiuj gotowy prompt, wklej go do dowolnego AI, a odpowiedź wklej poniżej. Prompt używa aktualnie wybranego separatora pól.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <Label text="Temat / dziedzina" className="min-w-[12rem] flex-1">
            <input className={field} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="np. czasowniki frazowe, układ krążenia" />
          </Label>
          <Label text="Liczba fiszek" className="w-28">
            <input className={field} type="number" min={5} max={200} value={count} onChange={(e) => setCount(Number(e.target.value) || 30)} />
          </Label>
          <button className={btnGhost} onClick={copyPrompt}>
            <ClipboardCopy size={16} />
            {copied ? 'Skopiowano' : 'Kopiuj prompt dla AI'}
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
        <h3 className="text-sm">2. Wklej tekst albo wgraj plik</h3>
        <textarea
          className={`${field} min-h-[10rem] font-mono`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'serendipity | szczęśliwy przypadek | It was pure serendipity.\nubiquitous | wszechobecny'}
          spellCheck={false}
        />
        <div className="flex flex-wrap items-end gap-3">
          <label className={`${btnGhost} cursor-pointer`}>
            <FileUp size={16} />
            Wgraj .txt / .csv / .json
            <input type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json" className="hidden" onChange={onFile} />
          </label>
          <Label text="Separator pól" className="w-52">
            <select className={field} value={fieldSep} onChange={(e) => setFieldSep(e.target.value)}>
              {FIELD_SEPS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Label>
          <Label text="Separator kart" className="w-40">
            <select className={field} value={cardSep} onChange={(e) => setCardSep(e.target.value)}>
              {CARD_SEPS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Label>
        </div>
        {fieldSep === 'auto' && rows.length > 0 && (
          <p className="text-xs text-muted">Wykryty separator: {sep === 'JSON' ? 'JSON' : sepLabel(sep)}</p>
        )}
        {cardSep === 'semi' && (fieldSep === 'semi' || sep === ';') && (
          <p className="text-xs text-bad">Separator kart i pól to ten sam znak (;) – wybierz inny.</p>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
        <h3 className="text-sm">3. Podgląd</h3>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">Tu pojawi się podgląd sparsowanych kart.</p>
        ) : (
          <>
            <p className="text-sm">
              <span className="font-medium text-good">{valid.length} poprawnych</span>
              {invalid > 0 && <span className="font-medium text-bad"> · {invalid} do poprawy</span>}
              {skipped > 0 && <span className="text-muted"> · {skipped} duplikatów pominiętych</span>}
            </p>
            <div className="max-h-80 overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-paper text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2">Wiersz</th>
                    <th className="px-3 py-2">Termin</th>
                    <th className="px-3 py-2">Definicja</th>
                    <th className="px-3 py-2">Przykład / notatka</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 200).map((r, i) => (
                    <tr key={i} className={`border-t border-line align-top ${r.error ? 'bg-bad/10' : ''}`}>
                      <td className="px-3 py-2 tabular-nums text-muted">{r.line}</td>
                      {r.error ? (
                        <td colSpan={3} className="px-3 py-2 text-bad">
                          {r.error}: <span className="font-mono text-xs">{r.raw.slice(0, 100)}</span>
                        </td>
                      ) : (
                        <>
                          <td className="px-3 py-2 font-medium">{r.term}</td>
                          <td className="px-3 py-2">{r.definition}</td>
                          <td className="px-3 py-2 text-muted">{[r.example, r.note].filter(Boolean).join(' · ')}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 200 && <p className="text-xs text-muted">Pokazano 200 z {rows.length} wierszy.</p>}
          </>
        )}
      </section>

      {children}

      <div className="flex flex-wrap items-center gap-4">
        <button className={btnPrimary} disabled={busy || disabled || toImport.length === 0} onClick={submit}>
          {submitLabel} ({toImport.length})
        </button>
        {existingTerms && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} />
            Pomiń terminy, które już są w zestawie
          </label>
        )}
        {invalid > 0 && <span className="text-xs text-muted">Wiersze z błędami zostaną pominięte.</span>}
      </div>
    </div>
  )
}
