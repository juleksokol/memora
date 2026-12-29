import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react'

/** Skróty klawiszowe; nie działają podczas pisania ani przy otwartym oknie. Handler zwraca true, gdy obsłużył klawisz. */
export function useKeys(handler: (key: string) => boolean) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
    const el = e.target instanceof Element ? e.target : null
    if (el?.closest('input, textarea, select, [contenteditable=true]') || document.querySelector('dialog[open]')) return
    const activates = e.key === ' ' || e.key === 'Enter'
    if (activates && el?.closest('button, a, summary')) return
    if (e.repeat) {
      if (activates || e.key.startsWith('Arrow')) e.preventDefault()
      return
    }
    if (handler(e.key)) e.preventDefault()
  })
  // Przed pierwszym malowaniem, żeby klawisz wciśnięty tuż po pokazaniu karty nie przepadł.
  useLayoutEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
}

/** Ekran nie gaśnie podczas nauki, jeśli przeglądarka to potrafi. */
export function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let active = true
    const request = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (active) lock = l
          else void l.release()
        },
        () => {},
      )
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [])
}

/** Czas od `since`, odświeżany co `every` ms. */
export function useElapsed(since: number, every = 1000): number {
  const [now, setNow] = useState(since)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(id)
  }, [every])
  return Math.max(0, now - since)
}

export function useFullscreen() {
  const [on, setOn] = useState(() => document.fullscreenElement !== null)
  useEffect(() => {
    const update = () => setOn(document.fullscreenElement !== null)
    document.addEventListener('fullscreenchange', update)
    return () => {
      document.removeEventListener('fullscreenchange', update)
      if (document.fullscreenElement) void document.exitFullscreen()
    }
  }, [])
  return {
    supported: document.fullscreenEnabled === true,
    on,
    toggle: () => void (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}),
  }
}
