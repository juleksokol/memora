import { useLiveQuery } from 'dexie-react-hooks'
import { Zap } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { backupNow, backupReminderDue, snoozeBackup } from '../db/backupFile'
import { db } from '../db/db'
import { percent, sumMastery, useIntroducedToday, useOverview, useSettings, type Overview } from '../db/hooks'
import { addSampleDeck } from '../db/sample'
import { accuracy, activity, streak, withoutUndone } from '../lib/stats'
import { clock } from '../lib/time'
import { t } from '../strings'
import { syncState } from '../sync/manager'
import { Button, Loading, PageHeader, Panel } from '../ui/base'
import { DividerTab, MasteryBar } from '../ui/bits'

function Welcome() {
  const navigate = useNavigate()
  return (
    <Panel className="p-6 sm:p-8">
      <h2 className="text-2xl">{t.dashboard.emptyTitle}</h2>
      <p className="mt-2 max-w-prose text-lg">{t.dashboard.emptyBody}</p>
      <ol className="mt-5 space-y-2">
        {t.dashboard.emptySteps.map((s, i) => (
          <li key={s} className="flex gap-3">
            <span className="font-bold text-accent">{i + 1}.</span>
            {s}
          </li>
        ))}
      </ol>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link to="/import" className="btn btn-primary max-sm:w-full">
          <Zap size={18} aria-hidden />
          {t.nav.import}
        </Link>
        <Button onClick={async () => navigate(`/zestawy/${(await addSampleDeck()).id}`)}>{t.dashboard.sample}</Button>
        <Link to="/zestawy" className="btn btn-plain">
          {t.dashboard.manual}
        </Link>
      </div>
    </Panel>
  )
}

function BackupReminder() {
  const { user } = syncState.use()
  const due = useLiveQuery(backupReminderDue)
  if (!due || user) return null
  return (
    <Panel className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2>{t.dashboard.backupTitle}</h2>
        <p className="text-muted">{t.dashboard.backupBody}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={backupNow}>
          {t.dashboard.backupNow}
        </Button>
        <Button variant="quiet" onClick={snoozeBackup}>
          {t.dashboard.backupLater}
        </Button>
      </div>
    </Panel>
  )
}

const dayName = (at: number, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleDateString('pl-PL', options)

function Activity({ data }: { data: { day: number; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count))
  return (
    <ul className="grid h-44 grid-cols-14 items-end gap-1 sm:gap-2">
      {data.map(({ day, count }, i) => {
        const label = t.dashboard.activityDay(dayName(day, { weekday: 'long', day: 'numeric', month: 'long' }), count)
        return (
          <li key={day} title={label} className="flex h-full min-w-0 flex-col items-center justify-end text-xs text-muted">
            <span className="sr-only">{label}</span>
            <span aria-hidden className="tabular-nums">
              {count > 0 && count}
            </span>
            <span aria-hidden className={i === data.length - 1 ? 'w-full rounded-t bg-accent' : 'w-full rounded-t bg-accent/50'} style={{ height: count ? `${Math.max(3, (count / max) * 72)}%` : 2 }} />
            <span aria-hidden className="mt-1">
              {dayName(day, { day: 'numeric' })}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  )
}

function Overall({ data }: { data: Overview }) {
  const settings = useSettings()
  const introduced = useIntroducedToday() ?? 0
  const resume = useLiveQuery(() => db.resume.orderBy('updatedAt').last())
  const logs = useLiveQuery(async () => (await db.reviewLogs.toArray()).filter((l) => l.deletedAt === null))
  const sessions = useLiveQuery(async () => (await db.sessions.orderBy('createdAt').reverse().filter((s) => s.deletedAt === null).limit(5).toArray()))
  const stats = useMemo(() => {
    if (!logs) return null
    const real = withoutUndone(logs)
    return { total: real.length, streak: streak(real.map((l) => l.createdAt), data.now), accuracy: accuracy(real, data.now), activity: activity(real, data.now) }
  }, [logs, data.now])

  const deckOf = new Map(data.decks.map((d) => [d.id, d]))
  const sum = sumMastery(data.byDeck.values())
  const fresh = Math.min(sum.total - sum.learning - sum.mastered, Math.max(0, settings.newPerDay - introduced))
  const waiting = sum.due + fresh > 0
  const lastMode = resume && (resume.deckId === null || deckOf.has(resume.deckId)) ? resume : undefined
  const resumeLink = lastMode && `/ucz/${lastMode.mode}?${lastMode.deckId ? `zestaw=${lastMode.deckId}&` : ''}wznow=1`
  const deckTitle = (id: string | null) => (id ? (deckOf.get(id)?.title ?? '') : t.dashboard.mixed)
  return (
    <>
      <p className="mb-5 max-w-2xl font-card text-2xl leading-snug text-balance">{t.dashboard.summary(sum.due, fresh, sum.hard)}</p>
      <div className="mb-6 flex flex-wrap gap-2">
        {resumeLink ? (
          <Link to={resumeLink} className="btn btn-primary max-sm:w-full" title={t.dashboard.continueHint(t.modes[lastMode.mode], deckTitle(lastMode.deckId))}>
            {t.dashboard.continue}
          </Link>
        ) : (
          waiting && (
            <Link to="/ucz/cards?zakres=due&start=1" className="btn btn-primary max-sm:w-full">
              {t.dashboard.continue}
            </Link>
          )
        )}
        {sum.due > 0 && (
          <>
            <Link to="/ucz/cards?zakres=due&start=1" className="btn btn-plain">
              {t.dashboard.dueCards}
            </Link>
            <Link to="/ucz/turbo?zakres=due&start=1" className="btn btn-plain">
              {t.dashboard.dueTurbo}
            </Link>
          </>
        )}
        {sum.hard > 0 && (
          <Link to="/ucz/cards?zakres=hard&start=1" className="btn btn-plain">
            {t.dashboard.hard}
          </Link>
        )}
        <Link to="/import" className="btn btn-plain">
          <Zap size={18} aria-hidden />
          {t.nav.import}
        </Link>
      </div>
      <Panel>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label={t.dashboard.streak} value={String(stats?.streak ?? 0)} />
          <Stat label={t.dashboard.mastery} value={`${percent(sum)}%`} />
          <Stat label={t.dashboard.accuracy} value={stats?.accuracy == null ? t.dashboard.noData : `${stats.accuracy}%`} />
          <Stat label={t.dashboard.reviews} value={(stats?.total ?? 0).toLocaleString('pl-PL')} />
        </dl>
        <MasteryBar m={sum} className="mt-4" />
      </Panel>
      <Panel className="mt-4">
        <h2 className="mb-3">{t.dashboard.activity}</h2>
        {stats && <Activity data={stats.activity} />}
      </Panel>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {data.subjects.length > 0 && (
          <Panel className="min-w-0">
            <h2 className="mb-3">{t.dashboard.subjects}</h2>
            <ul className="space-y-4">
              {data.subjects.map((s) => {
                const m = sumMastery(data.decks.filter((d) => d.subjectId === s.id).map((d) => data.byDeck.get(d.id)))
                return (
                  <li key={s.id}>
                    <Link to={`/zestawy?przedmiot=${s.id}`} className="block">
                      <span className="flex items-end justify-between gap-2">
                        <DividerTab subject={s} />
                        <span className="flex-none text-sm text-muted">{t.common.mastered(percent(m))}</span>
                      </span>
                      <MasteryBar m={m} className="rounded-tl-none" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          </Panel>
        )}
        <Panel className="min-w-0">
          <h2 className="mb-2">{t.dashboard.sessions}</h2>
          {sessions?.length === 0 && <p className="text-muted">{t.dashboard.noSessions}</p>}
          <ul className="divide-y divide-line">
            {sessions?.map((s) => (
              <li key={s.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0 truncate">
                  <strong>{t.modes[s.mode]}</strong> {deckTitle(s.deckId)}
                </span>
                <span className="flex-none text-sm text-muted tabular-nums">
                  {s.mode !== 'autopilot' && s.total > 0 && `${Math.round((s.correct / s.total) * 100)}%, `}
                  {clock(s.durationMs)}, {dayName(s.createdAt, { day: 'numeric', month: 'short' })}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  )
}

export function Dashboard() {
  const data = useOverview()
  if (!data) return <Loading />
  return (
    <>
      <PageHeader title={t.dashboard.title} />
      <BackupReminder />
      {data.decks.length === 0 ? <Welcome /> : <Overall data={data} />}
    </>
  )
}
