import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, Play } from 'lucide-react'
import { useMemo, useState, type ComponentType } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { db } from '../db/db'
import { useIntroducedToday, useOverview, type Overview } from '../db/hooks'
import { clearResume } from '../db/repo'
import { readSettings, updateSettings } from '../db/settings'
import type { Card, ModeOptions, ResumeEntry, Scope, Settings, StudyMode } from '../db/types'
import { distinctPairs, hasBothTexts } from '../lib/questions'
import { buildQueue } from '../lib/queue'
import { seconds } from '../lib/time'
import { t } from '../strings'
import { Button, Check, Field, Loading, NumberField, Panel, Segmented } from '../ui/base'
import { DividerTab } from '../ui/bits'
import { useMissingVoice } from '../ui/media'
import { Cards } from './Cards'
import type { RunnerProps, RunStart, StudyContext } from './context'
import { Learn } from './Learn'
import { Match, MAX_PAIRS, MIN_PAIRS } from './Match'
import { Test } from './Test'
import { Turbo } from './Turbo'

const RUNNERS: Record<StudyMode, ComponentType<RunnerProps>> = { cards: Cards, turbo: Turbo, learn: Learn, test: Test, match: Match }
const SCOPES: Scope[] = ['due', 'hard', 'all']
/** Te tryby porównują teksty, więc karta musi mieć obie strony zapisane słowami. */
const TEXT_MODES: StudyMode[] = ['learn', 'test', 'match']

export function StudyPage() {
  const { mode = '' } = useParams()
  const [params] = useSearchParams()
  const deckId = params.get('zestaw')
  const key = `${mode}:${deckId ?? 'all'}`
  const data = useOverview()
  const settings = useLiveQuery(readSettings)
  const introduced = useIntroducedToday()
  const resume = useLiveQuery(async () => (await db.resume.get(key)) ?? null, [key])
  if (!(mode in RUNNERS)) return <Problem text={t.study.invalidMode} />
  if (!data || !settings || introduced === undefined || resume === undefined) return <Loading />
  if (deckId && !data.decks.some((d) => d.id === deckId)) return <Problem text={t.decks.notFound} />
  if (mode === 'match' && !deckId) return <Problem text={t.match.onlyDeck} />
  return <Study key={key} mode={mode as StudyMode} deckId={deckId} data={data} settings={settings} introduced={introduced} resume={resume} />
}

function Problem({ text }: { text: string }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <p className="mb-4">{text}</p>
      <Link to="/zestawy" className="btn btn-primary">
        {t.decks.toList}
      </Link>
    </main>
  )
}

interface StudyProps {
  mode: StudyMode
  deckId: string | null
  data: Overview
  settings: Settings
  introduced: number
  resume: ResumeEntry | null
}

/** Ile kart zostało w przerwanej sesji; 0, gdy nie ma czego wznawiać. */
function remaining(resume: ResumeEntry | null, cards: ReadonlyMap<string, Card>): number {
  if (!resume) return 0
  const d = resume.data as Partial<{
    state: { session: { queue: string[] } }
    ids: string[]
    index: number
    questions: ({ cardId: string } | { cardIds: string[] })[]
    answers: object
    tiles: { id: string }[]
    matched: string[]
  }>
  const exists = (ids: string[]) => ids.filter((id) => cards.has(id)).length
  if (d.state) return exists(d.state.session.queue)
  if (d.ids) return exists(d.ids.slice(d.index))
  if (d.questions) {
    const intact = d.questions.every((q) => ('cardId' in q ? cards.has(q.cardId) : q.cardIds.every((id) => cards.has(id))))
    return intact ? Math.max(1, d.questions.length - Object.keys(d.answers ?? {}).length) : 0
  }
  if (d.tiles) return d.tiles.every((x) => cards.has(x.id)) ? d.tiles.length / 2 - d.matched!.length : 0
  return 0
}

function Study({ mode, deckId, data, settings, introduced, resume }: StudyProps) {
  const [params] = useSearchParams()
  const cards = useMemo(() => new Map(data.cards.filter((c) => !deckId || c.deckId === deckId).map((c) => [c.id, c])), [data.cards, deckId])
  const decks = useMemo(() => new Map(data.decks.map((d) => [d.id, d])), [data.decks])
  const wanted = params.get('zakres') as Scope | null
  const [scope, setScope] = useState<Scope | null>(wanted && SCOPES.includes(wanted) ? wanted : null)
  const options: ModeOptions = { ...settings.modes[mode], ...(scope && { scope }) }

  const queueFor = (o: ModeOptions) => {
    const list = [...cards.values()]
      .filter((c) => decks.has(c.deckId) && (!TEXT_MODES.includes(mode) || hasBothTexts(c)))
      .sort((a, b) => a.deckId.localeCompare(b.deckId) || a.position - b.position || a.createdAt - b.createdAt)
    return buildQueue(list, data.states, { now: Date.now(), scope: o.scope, newLimit: settings.newPerDay - introduced, shuffle: o.shuffle })
  }
  const left = remaining(resume, cards)

  const [run, setRun] = useState<{ n: number; start: RunStart; options: ModeOptions } | null>(() => {
    if (params.has('wznow') && resume && left > 0) return { n: 0, start: { ids: [], saved: resume.data }, options: resume.options }
    if (!params.has('start')) return null
    const ids = queueFor(options)
    return ids.length ? { n: 0, start: { ids }, options } : null
  })
  const begin = (start: RunStart) => setRun({ n: 0, start, options: start.saved && resume ? resume.options : options })

  const ctx: StudyContext = {
    mode,
    deckId,
    decks,
    cards,
    states: data.states,
    settings,
    options: run?.options ?? options,
    resumeKey: `${mode}:${deckId ?? 'all'}`,
    exitTo: deckId ? `/zestawy/${deckId}` : '/',
  }
  if (run) {
    const Runner = RUNNERS[mode]
    return (
      <Runner
        key={run.n}
        ctx={ctx}
        start={run.start}
        restart={(ids) => {
          const next = ids ?? queueFor(run.options)
          if (next.length) setRun({ ...run, n: run.n + 1, start: { ids: next } })
          else setRun(null)
        }}
      />
    )
  }
  return <Setup ctx={ctx} count={(s) => queueFor({ ...options, scope: s }).length} ids={() => queueFor(options)} left={left} onScope={setScope} onBegin={begin} saved={resume?.data} />
}

interface SetupProps {
  ctx: StudyContext
  count: (s: Scope) => number
  ids: () => string[]
  left: number
  saved: unknown
  onScope: (s: Scope) => void
  onBegin: (s: RunStart) => void
}

function Setup({ ctx, count, ids, left, saved, onScope, onBegin }: SetupProps) {
  const { mode, settings, options } = ctx
  const deck = ctx.deckId ? ctx.decks.get(ctx.deckId) : undefined
  const setMode = (p: Partial<ModeOptions>) => updateSettings({ modes: { ...settings.modes, [mode]: { ...settings.modes[mode], ...p } } })
  const n = count(options.scope)
  const { turbo, test } = settings
  const missingTerm = useMissingVoice(deck?.termLang ?? '')
  const missingDef = useMissingVoice(deck?.defLang ?? '')
  const pairs = mode === 'match' ? distinctPairs(ids().map((id) => ctx.cards.get(id)!), MAX_PAIRS).length : 0
  const noKind = mode === 'test' && !test.open && !test.choice && !test.boolean && !test.matching
  const blocked = n === 0 || noKind || (mode === 'match' && pairs < MIN_PAIRS)
  const pairCount = Math.min(settings.matchPairs, Math.max(MIN_PAIRS, pairs))
  const best = deck?.matchRecords[pairCount]
  return (
    <main className="mx-auto max-w-xl px-4 py-4">
      <Link to={ctx.exitTo} className="btn btn-quiet -ml-4 mb-2">
        <ArrowLeft size={18} aria-hidden />
        {ctx.deckId ? t.study.toDeck : t.study.toHome}
      </Link>
      <DividerTab subject={undefined}>{deck?.title ?? t.study.allDecks}</DividerTab>
      <Panel className="space-y-4 rounded-tl-none">
        <div>
          <h1>{t.modes[mode]}</h1>
          <p className="text-muted">{t.modeHints[mode]}</p>
        </div>
        {left > 0 && (
          <Button variant="primary" className="w-full" icon={Play} onClick={() => onBegin({ ids: [], saved })}>
            {t.study.resume(left)}
          </Button>
        )}
        <Segmented
          label={t.study.scope}
          value={options.scope}
          onChange={(scope) => {
            onScope(scope)
            void setMode({ scope })
          }}
          options={SCOPES.map((value) => ({ value, label: `${t.scopes[value]} (${count(value)})` }))}
        />
        {options.scope === 'due' && <p className="text-sm text-muted">{t.study.limitHint(settings.newPerDay)}</p>}
        {mode !== 'match' && (
          <Segmented label={t.study.direction} value={options.direction} onChange={(direction) => setMode({ direction })} options={(['term', 'definition'] as const).map((value) => ({ value, label: t.study.directions[value] }))} />
        )}
        <div>
          <Check label={t.study.shuffle} checked={options.shuffle} onChange={(shuffle) => setMode({ shuffle })} />
          <Check label={t.study.tts} checked={options.tts} onChange={(tts) => setMode({ tts })} hint={options.tts ? (missingTerm ?? missingDef ?? undefined) : undefined} />
          {mode === 'turbo' && (
            <>
              <Check label={t.turbo.showTerm} checked={turbo.showTerm} onChange={(showTerm) => updateSettings({ turbo: { ...turbo, showTerm } })} />
              <Check label={t.turbo.autopilot} hint={t.turbo.autopilotHint} checked={turbo.autopilot} onChange={(autopilot) => updateSettings({ turbo: { ...turbo, autopilot } })} />
              {turbo.autopilot && (
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <NumberField label={t.turbo.termSeconds} min={1} max={15} value={turbo.termSeconds} onChange={(termSeconds) => updateSettings({ turbo: { ...turbo, termSeconds } })} />
                  <NumberField label={t.turbo.defSeconds} min={1} max={15} value={turbo.defSeconds} onChange={(defSeconds) => updateSettings({ turbo: { ...turbo, defSeconds } })} />
                </div>
              )}
            </>
          )}
        </div>
        {mode === 'test' && (
          <>
            <NumberField label={t.test.count} min={1} max={200} value={test.count} onChange={(c) => updateSettings({ test: { ...test, count: c } })} />
            <fieldset>
              <legend className="text-sm font-semibold">{t.test.kinds}</legend>
              <div className="grid sm:grid-cols-2">
                {(['open', 'choice', 'boolean', 'matching'] as const).map((k) => (
                  <Check key={k} label={t.test[k]} checked={test[k]} onChange={(v) => updateSettings({ test: { ...test, [k]: v } })} />
                ))}
              </div>
              {noKind && <p className="font-semibold text-again">{t.test.needKind}</p>}
            </fieldset>
          </>
        )}
        {mode === 'match' && pairs >= MIN_PAIRS && (
          <Field label={t.match.pairs} hint={best !== undefined ? t.match.best(seconds(best)) : t.match.noBest}>
            <select className="field" value={pairCount} onChange={(e) => updateSettings({ matchPairs: Number(e.target.value) })}>
              {Array.from({ length: pairs - MIN_PAIRS + 1 }, (_, i) => (
                <option key={i} value={i + MIN_PAIRS}>
                  {i + MIN_PAIRS}
                </option>
              ))}
            </select>
          </Field>
        )}
        {n === 0 ? <p role="status">{t.study.nothing[options.scope]}</p> : mode === 'match' && pairs < MIN_PAIRS && <p role="status">{t.match.tooFew}</p>}
        <Button
          variant={left > 0 ? 'plain' : 'primary'}
          className="w-full"
          disabled={blocked}
          onClick={() => {
            void clearResume(ctx.resumeKey)
            onBegin({ ids: ids() })
          }}
        >
          {left > 0 ? t.study.restart : mode === 'match' || mode === 'test' ? t.study.start : t.study.startCount(n)}
        </Button>
      </Panel>
    </main>
  )
}
