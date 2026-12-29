import { RefreshCw } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { getMeta } from '../db/repo'
import { t } from '../strings'
import { cloudConfigured } from '../sync/config'
import { errorText, resolveConflict, signOut, syncNow, syncState } from '../sync/manager'
import { Button, cx, Field, Loading } from './base'

export const formatDate = (at: number) => new Date(at).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })

function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [creating, setCreating] = useState(false)
  const [message, setMessage] = useState<{ text: string; ok?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (action: (fb: typeof import('../sync/firebase')) => Promise<unknown>, done?: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await action(await import('../sync/firebase'))
      if (done) setMessage({ text: done, ok: true })
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') setMessage({ text: errorText(e) })
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run((fb) => (creating ? fb.signUpEmail : fb.signInEmail)(email.trim(), password))
  }
  return (
    <>
      <p className="mb-4">{t.account.intro}</p>
      <Button disabled={busy} onClick={() => run((fb) => fb.signInGoogle())} className="mb-4 w-full sm:w-auto">
        {t.account.google}
      </Button>
      <form onSubmit={submit} className="max-w-sm space-y-3">
        <Field label={t.account.email}>
          <input type="email" autoComplete="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label={t.account.password}>
          <input type="password" autoComplete={creating ? 'new-password' : 'current-password'} minLength={6} required className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            {creating ? t.account.signUp : t.account.signIn}
          </Button>
          <Button variant="quiet" onClick={() => setCreating(!creating)}>
            {creating ? t.account.toSignIn : t.account.toSignUp}
          </Button>
        </div>
        {!creating && (
          <button
            type="button"
            className="link min-h-11"
            disabled={busy}
            onClick={() => (email.trim() ? run((fb) => fb.resetPassword(email.trim()), t.account.resetSent) : setMessage({ text: t.account.resetNeedsEmail }))}
          >
            {t.account.reset}
          </button>
        )}
        {message && (
          <p role="alert" className={cx('font-semibold', message.ok ? 'text-good' : 'text-again')}>
            {message.text}
          </p>
        )}
      </form>
    </>
  )
}

function Conflict() {
  const [busy, setBusy] = useState(false)
  const pick = (choice: 'replace' | 'merge') => {
    setBusy(true)
    void resolveConflict(choice).finally(() => setBusy(false))
  }
  return (
    <div role="alert" className="mt-4 space-y-3 rounded-lg border-2 border-hard p-4">
      <h3>{t.account.otherTitle}</h3>
      <p>{t.account.otherBody}</p>
      <div>
        <Button disabled={busy} onClick={() => pick('replace')}>
          {t.account.otherReplace}
        </Button>
        <p className="mt-1 text-sm text-muted">{t.account.otherReplaceHint}</p>
      </div>
      <div>
        <Button disabled={busy} onClick={() => pick('merge')}>
          {t.account.otherMerge}
        </Button>
        <p className="mt-1 text-sm text-muted">{t.account.otherMergeHint}</p>
      </div>
      <Button variant="primary" disabled={busy} onClick={signOut}>
        {t.account.otherCancel}
      </Button>
    </div>
  )
}

export function Account() {
  const { user, status, error } = syncState.use()
  const last = useLiveQuery(() => getMeta<number>('lastSyncAt'))
  if (!cloudConfigured) return <p>{t.account.notConfigured}</p>
  if (user === undefined) return <Loading />
  if (!user) return <SignIn />
  return (
    <>
      <p>{t.account.signedIn(user.email ?? user.uid)}</p>
      <p role="status" className={cx('mt-1', status === 'error' ? 'font-semibold text-again' : 'text-muted')}>
        {t.account.states[status]}
        {error && `: ${error}`}
        {status !== 'syncing' && status !== 'conflict' && <span className="block">{last ? t.account.last(formatDate(last)) : t.account.never}</span>}
      </p>
      {status === 'conflict' ? (
        <Conflict />
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" icon={RefreshCw} disabled={status === 'syncing'} onClick={syncNow}>
            {t.account.sync}
          </Button>
          <Button onClick={signOut}>{t.account.signOut}</Button>
        </div>
      )}
    </>
  )
}
