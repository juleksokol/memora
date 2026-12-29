import { useSyncExternalStore } from 'react'

/** Najprostszy globalny stan: wartość i lista słuchaczy. */
export function createStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  const subscribe = (fn: () => void) => {
    listeners.add(fn)
    return () => void listeners.delete(fn)
  }
  return {
    get: () => value,
    set(next: T) {
      value = next
      listeners.forEach((fn) => fn())
    },
    use: () => useSyncExternalStore(subscribe, () => value),
  }
}
