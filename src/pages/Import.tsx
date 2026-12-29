import { ClipboardPaste, Copy, FileUp, X, Zap } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useDeckCards, useDecks, useSubjects } from '../db/hooks'
import { createDeck, createSubject, importCards } from '../db/repo'
import type { Subject } from '../db/types'
import { buildAiPrompt, type PromptOptions } from '../lib/aiPrompt'
import { parseImport, pickPasted, planImport, validateRow, type CardFields, type CardSep, type DuplicateStrategy, type FieldSep, type ParsedRow, type ParseOptions } from '../lib/importParser'
import { requestPersistence } from '../lib/persist'
import { t } from '../strings'
import { Button, Check, cx, Field, IconButton, Loading, PageHeader, Panel, Segmented } from '../ui/base'
import { copyText } from '../ui/feedback'
import { LangSelect, SUBJECT_COLORS } from '../ui/forms'

const MAX_FILE = 40 * 1024 * 1024
/** Dłuższych plików nie wkładamy do pola tekstowego, bo spowalniają stronę. */
const MAX_SHOWN = 200_000
const isBackup = (text: string) => /^\s*\{\s*"(?:format"\s*:\s*"memora-backup|app"\s*:\s*"memora)"/.test(text)

async function readClipboard(): Promise<string> {
  try {
    const items = await navigator.clipboard.read()
    const read = async (type: string) => {
      const item = items.find((i) => i.types.includes(type))
      return item ? (await item.getType(type)).text() : ''
    }
    return pickPasted(await read('text/plain'), await read('text/html'))
  } catch {
    return navigator.clipboard.readText()
  }
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Panel aria-labelledby={`krok-${n}`} className="min-w-0">
      <h2 id={`krok-${n}`} className="mb-3">
        {n}. {title}
      </h2>
      {children}
    </Panel>
  )
}

function PromptBuilder({ o, set }: { o: PromptOptions; set: (p: Partial<PromptOptions>) => void }) {
  const prompt = buildAiPrompt(o)
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.import.topic} className="sm:col-span-2">
          <input className="field" value={o.topic} placeholder={t.import.topicPlaceholder} onChange={(e) => set({ topic: e.target.value })} />
        </Field>
        <Field label={t.import.count}>
          <input type="number" className="field" min={1} max={300} value={o.count || ''} onChange={(e) => set({ count: Math.min(300, Math.max(0, Math.round(Number(e.target.value)))) })} />
        </Field>
        <Field label={t.import.level}>
          <input className="field" value={o.level} placeholder={t.import.levelPlaceholder} onChange={(e) => set({ level: e.target.value })} />
        </Field>
        <Field label={t.decks.termLang}>
          <LangSelect value={o.termLang} onChange={(termLang) => set({ termLang })} />
        </Field>
        <Field label={t.decks.defLang}>
          <LangSelect value={o.defLang} onChange={(defLang) => set({ defLang })} />
        </Field>
        <Segmented
          label={t.import.format}
          value={o.format}
          onChange={(format) => set({ format })}
          options={[
            { value: 'json', label: t.import.formatJson },
            { value: 'lines', label: t.import.formatLines },
          ]}
        />
        <div className="self-end">
          <Check label={t.import.extras} checked={o.extras && o.format === 'json'} disabled={o.format !== 'json'} onChange={(extras) => set({ extras })} />
        </div>
      </div>
      <Button variant="primary" icon={Copy} className="mt-3 max-sm:w-full" onClick={() => copyText(prompt)}>
        {t.import.copyPrompt}
      </Button>
      <details className="mt-2">
        <summary className="flex min-h-11 items-center text-sm font-semibold text-muted">{t.import.showPrompt}</summary>
        <pre className="rounded-lg bg-sunken p-3 text-sm whitespace-pre-wrap">{prompt}</pre>
      </details>
    </>
  )
}

const ROW = 84
const VIEW = 440

/** Rysuje tylko widoczne wiersze, więc 2000 kart nie spowalnia strony. */
function PreviewTable({ rows, indexes, duplicates, onEdit }: { rows: ParsedRow[]; indexes: number[]; duplicates: Set<number>; onEdit: (i: number, f: Partial<CardFields>) => void }) {
  const [top, setTop] = useState(0)
  const extras = rows.some((r) => r.example || r.note)
  const columns: (keyof CardFields)[] = extras ? ['term', 'definition', 'example', 'note'] : ['term', 'definition']
  const first = Math.max(0, Math.floor(top / ROW) - 3)
  const visible = indexes.slice(first, first + Math.ceil(VIEW / ROW) + 6)
  const grid = { gridTemplateColumns: `repeat(${columns.length}, minmax(${extras ? '10rem' : '0'}, 1fr))` }
  return (
    <div role="table" aria-label={t.import.step3} aria-rowcount={indexes.length + 1} className="relative overflow-auto rounded-lg border border-line" style={{ maxHeight: VIEW }} onScroll={(e) => setTop(e.currentTarget.scrollTop)} tabIndex={0}>
      <div role="row" aria-rowindex={1} className="sticky top-0 z-10 grid min-w-fit gap-2 bg-sunken px-2 py-2 text-sm font-semibold" style={grid}>
        {columns.map((c) => (
          <span role="columnheader" key={c}>
            {t.editor[c]}
          </span>
        ))}
      </div>
      <div role="rowgroup" className="relative min-w-fit" style={{ height: indexes.length * ROW }}>
        {visible.map((i, n) => {
          const row = rows[i]!
          const state = row.error ? t.import.errors[row.error] : duplicates.has(i) ? t.import.duplicate : ''
          return (
            <div key={i} role="row" aria-rowindex={first + n + 2} className={cx('absolute inset-x-0 grid content-start gap-x-2 border-b border-line px-2 pt-2', row.error && 'bg-again/10')} style={{ ...grid, top: (first + n) * ROW, height: ROW }}>
              {columns.map((c) => (
                <span role="cell" key={c} className="min-w-0">
                  <textarea rows={1} aria-label={`${t.editor[c]}, ${i + 1}`} aria-invalid={Boolean(row.error)} className="field h-11 min-h-0 resize-none" value={row[c]} onChange={(e) => onEdit(i, { [c]: e.target.value })} />
                </span>
              ))}
              <span role="cell" className={cx('col-span-full truncate text-sm', row.error ? 'font-semibold text-again' : 'text-muted')}>
                {i + 1}. {state}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

interface Source {
  text: string
  file?: { name: string; type: ParseOptions['fileType'] }
}

function Count({ label, n, className }: { label: string; n: number; className?: string }) {
  return (
    <span className={cx('font-semibold', className)}>
      {label}: <span className="tabular-nums">{n}</span>
    </span>
  )
}

interface Done {
  deckId: string
  added: number
  updated: number
  mediaFailed: number
}

function Success({ done, onAgain }: { done: Done; onAgain: () => void }) {
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => link.current?.focus(), [])
  return (
    <Panel>
      <h2 role="status">{done.added + done.updated ? t.import.done(done.added, done.updated) : t.import.nothing}</h2>
      {done.mediaFailed > 0 && <p className="mt-2 text-again">{t.import.mediaFailed(done.mediaFailed)}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <Link ref={link} to={`/ucz/cards?zestaw=${done.deckId}&start=1`} className="btn btn-primary max-sm:w-full">
          <Zap size={18} aria-hidden />
          {t.import.learnNow}
        </Link>
        <Link to={`/zestawy/${done.deckId}`} className="btn btn-plain">
          {t.import.openDeck}
        </Link>
        <Button onClick={onAgain}>{t.import.again}</Button>
      </div>
    </Panel>
  )
}

export function Import() {
  const [round, setRound] = useState(0)
  const [done, setDone] = useState<Done | null>(null)
  return (
    <>
      <PageHeader title={t.import.title} />
      {done ? (
        <Success
          done={done}
          onAgain={() => {
            setDone(null)
            setRound(round + 1)
          }}
        />
      ) : (
        <ImportForm key={round} onDone={setDone} />
      )}
    </>
  )
}

function ImportForm({ onDone }: { onDone: (d: Done) => void }) {
  const [params] = useSearchParams()
  const subjects = useSubjects()
  const decks = useDecks()
  const [prompt, setPrompt] = useState<PromptOptions>({ topic: '', count: 20, level: '', termLang: 'en-US', defLang: 'pl-PL', extras: true, format: 'json' })
  const [source, setSource] = useState<Source>({ text: '' })
  const [problem, setProblem] = useState('')
  const [fieldSep, setFieldSep] = useState<FieldSep>('auto')
  const [cardSep, setCardSep] = useState<CardSep>('auto')
  const [edits, setEdits] = useState<{ base: ParsedRow[]; rows: ParsedRow[] } | null>(null)
  const [strategy, setStrategy] = useState<DuplicateStrategy>('skip')
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)

  const wantedDeck = params.get('zestaw') ?? ''
  const [target, setTarget] = useState<'new' | 'existing'>(wantedDeck ? 'existing' : 'new')
  const [deckId, setDeckId] = useState(wantedDeck)
  // undefined = użytkownik nic nie zmienił, więc obowiązuje to, co podało AI.
  const [form, setForm] = useState<{ title?: string; subject?: string; subjectName?: string; termLang?: string; defLang?: string }>({})
  const existing = useDeckCards(target === 'existing' ? deckId : '')

  const deferred = useDeferredValue(source)
  const parsed = useMemo(() => parseImport(deferred.text, { fieldSep, cardSep, fileType: deferred.file?.type }), [deferred, fieldSep, cardSep])
  const rows = edits?.base === parsed.rows ? edits.rows : parsed.rows
  const plan = useMemo(() => planImport(target === 'existing' ? (existing ?? []) : [], rows, strategy), [existing, rows, strategy, target])
  const shown = useMemo(() => rows.flatMap((r, i) => (!onlyErrors || r.error ? [i] : [])), [rows, onlyErrors])
  if (!subjects || !decks) return <Loading />

  const accept = (text: string, file?: Source['file']) => {
    if (isBackup(text)) return setProblem(t.import.isBackup)
    setProblem('')
    setSource({ text, ...(file && { file }) })
  }
  const onFile = async (file: File | undefined) => {
    if (!file) return
    const type = (/\.(txt|csv|json|md)$/i.exec(file.name)?.[1]?.toLowerCase().replace('md', 'txt')) as ParseOptions['fileType']
    if (!type || file.size > MAX_FILE) return setProblem(t.import.badFile)
    accept(await file.text(), { name: file.name, type })
  }
  const paste = async () => {
    try {
      accept(await readClipboard())
    } catch {
      setProblem(t.import.pasteFailed)
    }
  }
  /** Zwykłe wklejanie zostawiamy przeglądarce, chyba że formatowanie niesie układ pytań i odpowiedzi. */
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const plain = e.clipboardData.getData('text/plain')
    const text = pickPasted(plain, e.clipboardData.getData('text/html'))
    if (text === plain) return
    e.preventDefault()
    const { selectionStart, selectionEnd, value } = e.currentTarget
    accept(value.slice(0, selectionStart) + text + value.slice(selectionEnd), source.file)
  }
  const onEdit = (i: number, f: Partial<CardFields>) => setEdits({ base: parsed.rows, rows: rows.with(i, validateRow({ ...rows[i]!, ...f })) })

  const meta = parsed.meta
  const known = meta.subject && subjects.find((s) => s.name === meta.subject!.name)
  const values = {
    title: form.title ?? meta.title ?? '',
    subject: form.subject ?? known?.id ?? (meta.subject ? 'new' : ''),
    subjectName: form.subjectName ?? meta.subject?.name ?? '',
    termLang: form.termLang ?? meta.termLang ?? prompt.termLang,
    defLang: form.defLang ?? meta.defLang ?? prompt.defLang,
  }
  const targetReady = target === 'new' ? values.subject !== 'new' || values.subjectName.trim() !== '' : decks.some((d) => d.id === deckId)
  const ready = plan.valid > 0 && targetReady && !busy && source === deferred

  const submit = async () => {
    setBusy(true)
    try {
      let id = deckId
      if (target === 'new') {
        let subject: Subject | undefined
        if (values.subject === 'new') {
          const color = /^#[0-9a-f]{6}$/i.test(meta.subject?.color ?? '') ? meta.subject!.color : SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length]!
          subject = await createSubject(values.subjectName.trim(), color)
        }
        const deck = await createDeck({
          title: values.title.trim() || prompt.topic.trim() || t.import.defaultTitle,
          description: meta.description ?? '',
          subjectId: subject?.id ?? (values.subject || null),
          termLang: values.termLang,
          defLang: values.defLang,
          termVoice: meta.termVoice ?? '',
          defVoice: meta.defVoice ?? '',
        })
        id = deck.id
      }
      const result = await importCards(id, plan)
      void requestPersistence()
      onDone({ deckId: id, ...result })
    } catch {
      setProblem(t.common.failed)
      setBusy(false)
    }
  }

  const select = <T extends string>(label: string, value: T, onChange: (v: T) => void, options: Record<T, string>, hint?: string) => (
    <Field label={label} hint={hint}>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.keys(options) as T[]).map((k) => (
          <option key={k} value={k}>
            {options[k]}
          </option>
        ))}
      </select>
    </Field>
  )

  return (
    <div className="space-y-4">
      <Step n={1} title={t.import.step1}>
        <PromptBuilder o={prompt} set={(p) => setPrompt({ ...prompt, ...p })} />
      </Step>

      <Step n={2} title={t.import.step2}>
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            const file = e.dataTransfer.files[0]
            if (file) void onFile(file)
            else accept(e.dataTransfer.getData('text/plain'))
          }}
          className={cx('rounded-lg', dragging && 'outline-3 outline-accent outline-dashed')}
        >
          {source.file && (
            <p className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-sunken pl-3">
              <span className="min-w-0 truncate">{t.import.loadedFile(source.file.name)}</span>
              <IconButton icon={X} label={t.import.clear} onClick={() => accept('')} />
            </p>
          )}
          {source.text.length <= MAX_SHOWN && (
            <textarea className="field h-52 resize-y font-mono text-sm" aria-label={t.import.step2} placeholder={t.import.placeholder} spellCheck={false} value={source.text} onPaste={onPaste} onChange={(e) => accept(e.target.value, source.file)} />
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button icon={ClipboardPaste} onClick={paste}>
            {t.import.paste}
          </Button>
          <label className="btn btn-plain cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-accent">
            <FileUp size={18} aria-hidden />
            {t.import.file}
            <input
              type="file"
              accept=".txt,.md,.csv,.json"
              className="sr-only"
              onChange={(e) => {
                void onFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          {source.text && (
            <Button variant="quiet" onClick={() => accept('')}>
              {t.import.clear}
            </Button>
          )}
        </div>
        {problem && (
          <p role="alert" className="mt-3 font-semibold text-again">
            {problem}
          </p>
        )}
      </Step>

      <Step n={3} title={t.import.step3}>
        {parsed.kind === 'empty' ? (
          <p className="text-muted">{t.import.previewEmpty}</p>
        ) : (
          <div className="space-y-3">
            {parsed.kind === 'list' && (
              <div className="grid gap-3 sm:grid-cols-2">
                {select(t.import.fieldSep, fieldSep, setFieldSep, t.import.fieldSeps)}
                {select(t.import.cardSep, cardSep, setCardSep, t.import.cardSeps, fieldSep === ';' && cardSep === 'semicolon' ? t.import.semicolonTaken : undefined)}
              </div>
            )}
            {parsed.truncated && (
              <p role="alert" className="rounded-lg bg-hard/15 p-3 font-semibold">
                {t.import.truncated}
              </p>
            )}
            {rows.length === 0 ? (
              <p role="alert">{t.import.nothingFound}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1" role="status">
                  <Count label={t.import.valid} n={plan.valid} className="text-good" />
                  <Count label={t.import.invalid} n={plan.invalid} className={plan.invalid ? 'text-again' : 'text-muted'} />
                  <Count label={t.import.duplicates} n={plan.duplicates} className={plan.duplicates ? 'text-hard' : 'text-muted'} />
                </div>
                {(plan.invalid > 0 || onlyErrors) && <Check label={t.import.onlyErrors} checked={onlyErrors} onChange={setOnlyErrors} />}
                <PreviewTable rows={rows} indexes={shown} duplicates={plan.duplicateRows} onEdit={onEdit} />
                {plan.duplicates > 0 && (
                  <Segmented
                    label={t.import.onDuplicate}
                    value={strategy}
                    onChange={setStrategy}
                    options={(['skip', 'replace', 'add'] as const).map((value) => ({ value, label: t.import.duplicateChoices[value] }))}
                  />
                )}
              </>
            )}
            {parsed.skipped.length > 0 && (
              <details>
                <summary className="flex min-h-11 items-center text-sm font-semibold text-muted">{t.import.skipped(parsed.skipped.length)}</summary>
                <pre className="max-h-40 overflow-auto rounded-lg bg-sunken p-3 text-sm whitespace-pre-wrap">{parsed.skipped.join('\n')}</pre>
              </details>
            )}
          </div>
        )}
      </Step>

      <Step n={4} title={t.import.step4}>
        <div className="space-y-3">
          <Segmented
            label={t.import.target}
            value={target}
            onChange={setTarget}
            options={[
              { value: 'new', label: t.import.newDeck },
              { value: 'existing', label: t.import.existingDeck },
            ]}
          />
          {target === 'existing' ? (
            <Field label={t.import.pickDeck}>
              <select className="field" value={deckId} onChange={(e) => setDeckId(e.target.value)}>
                <option value="">{t.common.none}</option>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t.common.title}>
                <input className="field" value={values.title} placeholder={prompt.topic.trim() || t.import.defaultTitle} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </Field>
              <Field label={t.common.subject}>
                <select className="field" value={values.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                  <option value="">{t.common.noSubject}</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value="new">{t.import.newSubject}</option>
                </select>
              </Field>
              {values.subject === 'new' && (
                <Field label={t.import.newSubjectName} className="sm:col-span-2">
                  <input className="field" value={values.subjectName} onChange={(e) => setForm({ ...form, subjectName: e.target.value })} />
                </Field>
              )}
              <Field label={t.decks.termLang}>
                <LangSelect optional value={values.termLang} onChange={(termLang) => setForm({ ...form, termLang })} />
              </Field>
              <Field label={t.decks.defLang}>
                <LangSelect optional value={values.defLang} onChange={(defLang) => setForm({ ...form, defLang })} />
              </Field>
            </div>
          )}
          <Button variant="primary" className="w-full" disabled={!ready} onClick={submit}>
            {busy ? t.import.importing : plan.valid ? t.import.submitCount(plan.add.length + plan.update.length) : t.import.submit}
          </Button>
        </div>
      </Step>
    </div>
  )
}
