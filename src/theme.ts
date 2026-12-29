import { useEffect } from 'react'
import { updateSettings } from './db/settings'
import type { ThemePref } from './db/types'

const KEY = 'memora.theme'
const systemDark = () => matchMedia('(prefers-color-scheme: dark)')

function apply(theme: ThemePref) {
  const dark = theme === 'dark' || (theme === 'system' && systemDark().matches)
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#17131d' : '#f3f2f6')
}

export function setTheme(theme: ThemePref) {
  // Kopia w localStorage pozwala ustawić motyw przed wczytaniem bazy (index.html).
  localStorage.setItem(KEY, theme)
  apply(theme)
  void updateSettings({ theme })
}

export const isDark = () => document.documentElement.classList.contains('dark')

export function useTheme(theme: ThemePref | undefined) {
  useEffect(() => {
    if (!theme) return
    localStorage.setItem(KEY, theme)
    apply(theme)
    const media = systemDark()
    const onChange = () => apply(theme)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [theme])
}

/** Motyw wybrany w poprzedniej wersji aplikacji; baza ustawień jeszcze go nie zna. */
export async function adoptStoredTheme(stored: ThemePref) {
  const old = localStorage.getItem(KEY)
  if (stored === 'system' && (old === 'light' || old === 'dark')) await updateSettings({ theme: old })
}
