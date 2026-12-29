import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { applyDrafts } from './db/drafts'
import { migrateLegacyDb } from './db/migrateLegacy'
import { getMeta, purgeDeleted, setMeta } from './db/repo'
import { readSettings, watchSettings } from './db/settings'
import './index.css'
import { startSync } from './sync/manager'
import { adoptStoredTheme } from './theme'

/** Porządki przed pierwszym ekranem. Żaden błąd nie może zablokować startu aplikacji. */
async function prepare() {
  await migrateLegacyDb()
  await applyDrafts()
  await adoptStoredTheme((await readSettings()).theme)
  await purgeDeleted()
  if ((await getMeta('firstUseAt')) === undefined) await setMeta('firstUseAt', Date.now())
}

void prepare()
  .catch((e: unknown) => console.error(e))
  .then(() => {
    watchSettings()
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
    startSync()
  })
