import { useState } from 'react'
import { useLocation } from 'react-router'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { t } from '../strings'

const CHECK_EVERY = 60 * 60 * 1000

/** Nowa wersja czeka na zgodę; podczas nauki pasek się nie pokazuje. */
export function UpdateBar() {
  const { pathname } = useLocation()
  const [later, setLater] = useState(false)
  const {
    needRefresh: [ready],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update().catch(() => {}), CHECK_EVERY)
    },
  })
  if (!ready || later || pathname.startsWith('/ucz')) return null
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-4 bg-accent px-4 py-1 text-on-accent">
      <span className="font-semibold">{t.update.ready}</span>
      <span>
        <button type="button" className="btn underline underline-offset-4" onClick={() => updateServiceWorker(true)}>
          {t.update.refresh}
        </button>
        <button type="button" className="btn" onClick={() => setLater(true)}>
          {t.update.later}
        </button>
      </span>
    </div>
  )
}
