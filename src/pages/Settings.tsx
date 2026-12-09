import { useState, type ChangeEvent } from 'react'
import { Cloud, Download, LogOut, Upload } from 'lucide-react'
import { exportAll, importAll, wipeAll } from '../lib/db'
import { download } from '../lib/exportImport'
import { firebaseEnabled } from '../lib/firebase'
import { registerEmail, signInEmail, signInGoogle, signOutUser, useAuthUser } from '../lib/auth'
import { syncNow, useSyncStatus } from '../lib/sync'
import { setThemePref, useThemePref, type ThemePref } from '../lib/theme'
import { Label, PageTitle, btnDanger, btnGhost, btnPrimary, field } from '../components/ui'

const THEMES: { id: ThemePref; label: string }[] = [
  { id: 'system', label: 'Systemowy' },
  { id: 'light', label: 'Jasny' },
  { id: 'dark', label: 'Ciemny' },
]

function SyncSection() {
  const user = useAuthUser()
  const sync = useSyncStatus()
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')

  const run = async (fn: () => Promise<unknown>) => {
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  if (!firebaseEnabled)
    return (
      <p className="text-sm text-muted">
        Firebase nie jest skonfigurowany, więc dane są zapisywane tylko na tym urządzeniu (IndexedDB, działa offline). Uzupełnij zmienne
        VITE_FIREBASE_* (patrz .env.example), aby włączyć logowanie i synchronizację.
      </p>
    )
  if (user === undefined) return <p className="text-sm text-muted">Sprawdzam logowanie…</p>

  if (user)
    return (
      <div className="space-y-3">
        <p className="text-sm">
          Zalogowano jako <span className="font-medium">{user.email ?? user.displayName ?? user.uid}</span>
        </p>
        <p className="text-xs text-muted">
          {sync.status === 'syncing'
            ? 'Synchronizuję…'
            : sync.last
              ? `Ostatnia synchronizacja: ${new Date(sync.last).toLocaleString('pl-PL')}`
              : 'Jeszcze nie synchronizowano.'}
        </p>
        {sync.status === 'error' && <p className="text-sm text-bad">Błąd synchronizacji: {sync.error}</p>}
        <div className="flex gap-2">
          <button className={btnPrimary} disabled={sync.status === 'syncing'} onClick={() => void syncNow(user.uid)}>
            <Cloud size={16} />
            Synchronizuj teraz
          </button>
          <button className={btnGhost} onClick={() => void signOutUser()}>
            <LogOut size={16} />
            Wyloguj
          </button>
        </div>
      </div>
    )

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Logowanie jest opcjonalne – służy tylko do synchronizacji między urządzeniami.</p>
      <button className={btnPrimary} onClick={() => void run(signInGoogle)}>
        Zaloguj przez Google
      </button>
      <div className="grid max-w-md gap-2 sm:grid-cols-2">
        <Label text="E-mail">
          <input className={field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Label>
        <Label text="Hasło">
          <input className={field} type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />
        </Label>
      </div>
      <div className="flex gap-2">
        <button className={btnGhost} onClick={() => void run(() => signInEmail(email, pass))}>
          Zaloguj
        </button>
        <button className={btnGhost} onClick={() => void run(() => registerEmail(email, pass))}>
          Utwórz konto
        </button>
      </div>
      {err && <p className="text-sm text-bad">{err}</p>}
    </div>
  )
}

export default function SettingsPage() {
  const theme = useThemePref()
  const [msg, setMsg] = useState('')

  async function onBackup(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      await importAll(JSON.parse(await f.text()))
      setMsg('Kopia zapasowa została wczytana.')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Nie udało się wczytać pliku.')
    }
  }

  return (
    <div className="max-w-2xl space-y-8">
      <PageTitle>Ustawienia</PageTitle>

      <section className="space-y-3">
        <h2 className="text-lg">Motyw</h2>
        <div className="flex gap-2">
          {THEMES.map((t) => (
            <button key={t.id} className={theme === t.id ? btnPrimary : btnGhost} onClick={() => setThemePref(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg">Synchronizacja (Firebase)</h2>
        <SyncSection />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg">Kopia zapasowa</h2>
        <div className="flex flex-wrap gap-2">
          <button
            className={btnGhost}
            onClick={async () => download(`memora-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportAll()), 'application/json')}
          >
            <Download size={16} />
            Pobierz kopię (.json)
          </button>
          <label className={`${btnGhost} cursor-pointer`}>
            <Upload size={16} />
            Wczytaj kopię
            <input type="file" accept=".json,application/json" className="hidden" onChange={onBackup} />
          </label>
        </div>
        {msg && <p className="text-sm text-muted">{msg}</p>}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg">Strefa ryzyka</h2>
        <button
          className={btnDanger}
          onClick={async () => {
            if (confirm('Usunąć WSZYSTKIE przedmioty, zestawy, karty i historię z tego urządzenia? (po zalogowaniu usunięcie zsynchronizuje się też z chmurą)')) {
              await wipeAll()
              setMsg('Dane zostały usunięte.')
            }
          }}
        >
          Usuń wszystkie dane
        </button>
      </section>
    </div>
  )
}
