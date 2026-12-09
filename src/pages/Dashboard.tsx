import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Flame, Upload } from 'lucide-react'
import { db } from '../lib/db'
import { useLibrary } from '../lib/hooks'
import { isHard, isOverdue } from '../lib/srs'
import { accuracy, deckMastery, lastDays, streak } from '../lib/stats'
import { fmtDate, fmtDuration } from '../lib/util'
import { EmptyState, Mastery, btnGhost, btnPrimary } from '../components/ui'

const MODE_LABEL: Record<string, string> = { flashcards: 'Fiszki', learn: 'Nauka', test: 'Test', match: 'Dopasowanie' }

export default function Dashboard() {
  const { subjects, decks, cards, byDeck, ready } = useLibrary()
  const sessions = useLiveQuery(() => db.sessions.orderBy('ts').reverse().limit(500).toArray(), []) ?? []

  if (!ready) return null

  const overdue = cards.filter((c) => isOverdue(c)).length
  const hard = cards.filter(isHard).length
  const fresh = cards.filter((c) => c.status === 'new').length
  const st = streak(sessions)
  const days = lastDays(sessions, 14)
  const maxAnswers = Math.max(1, ...days.map((d) => d.answers))
  const acc = accuracy(sessions)
  const totalAnswers = sessions.reduce((n, s) => n + s.total, 0)
  const lastDeckId = sessions.find((s) => s.deckId && decks.some((d) => d.id === s.deckId))?.deckId ?? decks[0]?.id

  if (decks.length === 0)
    return (
      <div className="mx-auto max-w-xl pt-10">
        <h1 className="mb-2 text-3xl">Zacznij od pierwszej listy</h1>
        <p className="mb-6 text-muted">Poproś dowolne AI o listę pojęć, wklej ją tutaj, a Memora zrobi z niej zestaw fiszek.</p>
        <Link to="/import" className={btnPrimary}>
          <Upload size={16} />
          Szybki import listy z AI
        </Link>
      </div>
    )

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl leading-tight">
            {overdue > 0 ? (
              <>
                {overdue} {overdue === 1 ? 'karta czeka' : 'kart czeka'} na powtórkę
              </>
            ) : fresh > 0 ? (
              <>Dziś możesz zacząć {fresh} nowych kart</>
            ) : (
              <>Wszystko powtórzone</>
            )}
          </h1>
          <p className="mt-1 text-muted">
            {fresh} nowych · {hard} trudnych · {cards.length} kart łącznie
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3" title="Dni nauki z rzędu">
          <Flame className={st > 0 ? 'text-mark' : 'text-muted'} size={22} />
          <span className="text-2xl font-semibold tabular-nums">{st}</span>
          <span className="text-sm text-muted">{st === 1 ? 'dzień z rzędu' : 'dni z rzędu'}</span>
        </div>
      </section>

      <section className="flex flex-wrap gap-2">
        {lastDeckId && (
          <Link to={`/study/${lastDeckId}/flashcards`} className={btnPrimary}>
            Kontynuuj naukę
          </Link>
        )}
        <Link to="/review?scope=due" className={btnGhost}>
          Powtórz zaległe ({overdue})
        </Link>
        <Link to="/review?scope=hard" className={btnGhost}>
          Powtórz trudne ({hard})
        </Link>
        <Link to="/import" className={btnGhost}>
          <Upload size={16} />
          Szybki import listy z AI
        </Link>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Opanowanie wszystkich kart</p>
          <Mastery value={deckMastery(cards)} className="mt-2" />
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Skuteczność (30 dni)</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{acc === null ? '—' : `${Math.round(acc * 100)}%`}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Wszystkie powtórki</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{totalAnswers}</p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg">Ostatnie 14 dni</h2>
        <div className="flex h-32 items-end gap-1.5 rounded-xl border border-line bg-surface p-4" role="img" aria-label="Liczba odpowiedzi dziennie">
          {days.map((d) => (
            <div key={d.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.answers} odpowiedzi`}>
              <div
                className="w-full rounded-sm bg-mark"
                style={{ height: `${Math.max(d.answers ? 6 : 2, (d.answers / maxAnswers) * 100)}%`, opacity: d.answers ? 1 : 0.3 }}
              />
              <span className="text-[10px] text-muted">{d.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg">Przedmioty</h2>
          <Link to="/subjects" className="text-sm text-primary hover:underline">
            Zarządzaj
          </Link>
        </div>
        {subjects.length === 0 && decks.length > 0 ? (
          <EmptyState title="Nie masz jeszcze przedmiotów">
            <Link to="/subjects" className={btnGhost}>
              Dodaj przedmiot
            </Link>
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {subjects.map((s) => {
              const sd = decks.filter((d) => d.subjectId === s.id)
              const sc = sd.flatMap((d) => byDeck.get(d.id) ?? [])
              return (
                <Link key={s.id} to={`/decks?subject=${s.id}`} className="rounded-xl border border-line bg-surface p-4 hover:bg-ink/5">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />
                    <span className="font-medium">{s.name}</span>
                    <span className="ml-auto text-xs text-muted">
                      {sd.length} zest. · {sc.length} kart
                    </span>
                  </div>
                  <Mastery value={deckMastery(sc)} className="mt-3" />
                </Link>
              )
            })}
          </div>
        )}
      </section>

      {sessions.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg">Historia sesji</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface text-sm">
            {sessions.slice(0, 8).map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-14 text-muted">{fmtDate(s.ts)}</span>
                <span className="flex-1 truncate">
                  {MODE_LABEL[s.mode] ?? s.mode} · {decks.find((d) => d.id === s.deckId)?.title ?? 'Powtórka mieszana'}
                </span>
                <span className="tabular-nums text-muted">
                  {s.correct}/{s.total} · {fmtDuration(s.durationMs)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
