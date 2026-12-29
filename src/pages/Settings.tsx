import { useLiveQuery } from 'dexie-react-hooks'
import { Download, Trash2, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { backupNow } from '../db/backupFile'
import { useSettings } from '../db/hooks'
import { getMeta, restore } from '../db/repo'
import { updateSettings } from '../db/settings'
import { BackupError, parseBackup, type AppData, type Backup } from '../lib/backup'
import { isPersistent, requestPersistence } from '../lib/persist'
import { t } from '../strings'
import { syncNow, syncState, wipeEverything } from '../sync/manager'
import { setTheme } from '../theme'
import { Account, formatDate } from '../ui/Account'
import { Button, Check, Field, Modal, NumberField, PageHeader, Panel, Segmented } from '../ui/base'
import { choose, toast } from '../ui/feedback'

function RestoreDialog({ backup, onClose }: { backup: Backup; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const run = async (how: 'merge' | 'replace') => {
    if (how === 'replace' && !(await choose({ title: t.settings.replaceConfirm, options: [{ label: t.settings.replace, value: 'yes', danger: true }] }))) return
    setBusy(true)
    try {
      await restore(backup.data, how)
      toast(t.settings.restored)
      void syncNow()
      onClose()
    } catch {
      toast(t.common.failed)
      setBusy(false)
    }
  }
  return (
    <Modal title={t.settings.restoreTitle} onClose={onClose}>
      <p>{t.settings.restoreFrom(backup.exportedAt ? formatDate(backup.exportedAt) : '?')}</p>
      <ul className="my-3">
        {(Object.keys(t.settings.contents) as (keyof typeof t.settings.contents)[]).map((k) => (
          <li key={k} className="flex justify-between border-b border-line py-1.5">
            {t.settings.contents[k]} <span className="tabular-nums">{backup.data[k as keyof AppData].length}</span>
          </li>
        ))}
      </ul>
      <Button variant="primary" className="w-full" disabled={busy} onClick={() => run('merge')}>
        {t.settings.merge}
      </Button>
      <p className="mt-1 mb-4 text-sm text-muted">{t.settings.mergeHint}</p>
      <Button className="w-full" disabled={busy} onClick={() => run('replace')}>
        {t.settings.replace}
      </Button>
      <p className="mt-1 text-sm text-muted">{t.settings.replaceHint}</p>
    </Modal>
  )
}

function WipeDialog({ onClose }: { onClose: () => void }) {
  const { user } = syncState.use()
  const [word, setWord] = useState('')
  const [cloud, setCloud] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <Modal title={t.settings.wipeTitle} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          try {
            await wipeEverything(cloud)
            toast(t.settings.wiped)
            onClose()
          } catch {
            toast(t.common.failed)
            setBusy(false)
          }
        }}
      >
        <p>{t.settings.wipeBody}</p>
        {user && (
          <>
            <Check label={t.settings.wipeCloud} hint={t.settings.wipeCloudHint} checked={cloud} onChange={setCloud} />
            <p className="text-sm text-muted">{t.settings.wipeSignOut}</p>
          </>
        )}
        <Field label={t.settings.wipeType(t.settings.wipeWord)}>
          <input className="field" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoFocus />
        </Field>
        <Button type="submit" variant="danger" className="w-full" disabled={busy || word.trim().toLocaleUpperCase('pl') !== t.settings.wipeWord}>
          {t.settings.wipe}
        </Button>
      </form>
    </Modal>
  )
}

export function Settings() {
  const settings = useSettings()
  const lastBackup = useLiveQuery(() => getMeta<number>('lastBackupAt'))
  const [persistent, setPersistent] = useState<boolean>()
  const [backup, setBackup] = useState<Backup | null>(null)
  const [error, setError] = useState('')
  const [wiping, setWiping] = useState(false)
  useEffect(() => void isPersistent().then(setPersistent), [])

  const read = async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      setBackup(parseBackup(await file.text()))
    } catch (e) {
      setError(t.settings[e instanceof BackupError ? e.code : 'notBackup'])
    }
  }
  return (
    <>
      <PageHeader title={t.settings.title} />
      <div className="space-y-4">
        <Panel>
          <h2 className="mb-3">{t.settings.look}</h2>
          <Segmented label={t.theme.label} value={settings.theme} onChange={setTheme} options={(['light', 'dark', 'system'] as const).map((value) => ({ value, label: t.theme[value] }))} />
        </Panel>
        <Panel>
          <h2 className="mb-3">{t.settings.learning}</h2>
          <NumberField label={t.settings.newPerDay} hint={t.settings.newPerDayHint} min={0} max={999} value={settings.newPerDay} onChange={(newPerDay) => updateSettings({ newPerDay })} />
        </Panel>
        <Panel>
          <h2 className="mb-3">{t.account.title}</h2>
          <Account />
        </Panel>
        <Panel>
          <h2 className="mb-3">{t.settings.data}</h2>
          <p>{t.settings.backupHint}</p>
          <p className="text-sm text-muted">{lastBackup ? t.settings.lastBackup(formatDate(lastBackup)) : t.settings.neverBackup}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" icon={Download} onClick={backupNow}>
              {t.settings.backup}
            </Button>
            <label className="btn btn-plain cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-accent">
              <Upload size={18} aria-hidden />
              {t.settings.restore}
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => {
                  void read(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="mt-3 font-semibold text-again">
              {error}
            </p>
          )}
          <h3 className="mt-6">{t.settings.storage}</h3>
          <p>{persistent ? t.settings.storageOn : t.settings.storageOff}</p>
          {persistent === false && (
            <Button className="mt-2" onClick={async () => setPersistent(await requestPersistence())}>
              {t.settings.storageAsk}
            </Button>
          )}
          <div className="mt-6 border-t border-line pt-4">
            <Button icon={Trash2} className="text-again" onClick={() => setWiping(true)}>
              {t.settings.wipe}
            </Button>
          </div>
        </Panel>
      </div>
      {backup && <RestoreDialog backup={backup} onClose={() => setBackup(null)} />}
      {wiping && <WipeDialog onClose={() => setWiping(false)} />}
    </>
  )
}
