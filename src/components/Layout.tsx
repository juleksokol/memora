import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Folder, Home, Layers, Monitor, Moon, Settings, Sun, Upload } from 'lucide-react'
import { setThemePref, useThemePref } from '../lib/theme'

const NAV = [
  { to: '/', label: 'Pulpit', icon: Home, end: true },
  { to: '/subjects', label: 'Przedmioty', icon: Folder, end: false },
  { to: '/decks', label: 'Zestawy', icon: Layers, end: false },
  { to: '/import', label: 'Import', icon: Upload, end: false },
  { to: '/settings', label: 'Ustawienia', icon: Settings, end: false },
]

function Wordmark() {
  return (
    <span className="relative inline-block text-xl font-semibold">
      <span className="absolute inset-x-[-5px] bottom-0.5 h-2.5 -skew-x-6 bg-mark" aria-hidden />
      <span className="relative">Memora</span>
    </span>
  )
}

export default function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const pref = useThemePref()
  const focus = pathname.startsWith('/study') || pathname.startsWith('/review')
  const next = pref === 'system' ? 'light' : pref === 'light' ? 'dark' : 'system'
  const ThemeIcon = pref === 'system' ? Monitor : pref === 'light' ? Sun : Moon

  if (focus) return <main className="mx-auto max-w-3xl px-4 py-5">{children}</main>

  return (
    <div className="md:flex">
      <aside className="hidden h-screen w-56 shrink-0 flex-col border-r border-line px-4 py-6 md:sticky md:top-0 md:flex">
        <div className="mb-8 px-2">
          <Wordmark />
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive ? 'bg-ink/10 text-ink' : 'text-muted hover:bg-ink/5 hover:text-ink'
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>
        <button
          onClick={() => setThemePref(next)}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-ink/5 hover:text-ink"
          title="Zmień motyw"
        >
          <ThemeIcon size={18} />
          Motyw: {pref === 'system' ? 'systemowy' : pref === 'light' ? 'jasny' : 'ciemny'}
        </button>
      </aside>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-28 md:px-8 md:pb-10">{children}</main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface/95 backdrop-blur md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${isActive ? 'text-primary' : 'text-muted'}`
            }
          >
            <Icon size={20} />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
