import { BookOpen, FolderOpen, Home, Moon, Search, Settings, Sun, Zap, type LucideIcon } from 'lucide-react'
import { Link, NavLink, Outlet } from 'react-router'
import { useSettings } from '../db/hooks'
import { t } from '../strings'
import { isDark, setTheme } from '../theme'
import { cx, IconButton } from './base'

const items: { to: string; label: string; short?: string; icon: LucideIcon; phone: boolean }[] = [
  { to: '/', label: t.nav.home, icon: Home, phone: true },
  { to: '/zestawy', label: t.nav.decks, icon: BookOpen, phone: true },
  { to: '/import', label: t.nav.import, short: t.nav.importShort, icon: Zap, phone: true },
  { to: '/przedmioty', label: t.nav.subjects, icon: FolderOpen, phone: true },
  { to: '/szukaj', label: t.nav.search, icon: Search, phone: false },
  { to: '/ustawienia', label: t.nav.settings, icon: Settings, phone: true },
]

function Logo() {
  return (
    <Link to="/" className="flex min-h-11 items-center gap-2 text-lg font-bold">
      <img src="/favicon.svg" alt="" width={28} height={28} />
      {t.app}
    </Link>
  )
}

function ThemeToggle() {
  // Czytanie ustawień odświeża ikonę po zmianie motywu.
  useSettings()
  const dark = isDark()
  return <IconButton icon={dark ? Sun : Moon} label={dark ? t.theme.toLight : t.theme.toDark} onClick={() => setTheme(dark ? 'light' : 'dark')} />
}

export function Layout() {
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[15rem_1fr]">
      <a href="#main" className="btn btn-primary sr-only z-50 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        {t.nav.skip}
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line p-4 md:flex">
        <Logo />
        <nav aria-label={t.nav.main} className="mt-6 flex flex-1 flex-col gap-1">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => cx('flex min-h-11 items-center gap-3 rounded-lg px-3 font-semibold', isActive ? 'bg-surface text-accent' : 'text-muted hover:bg-sunken')}
            >
              <Icon size={20} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex">
          <ThemeToggle />
        </div>
      </aside>

      <header className="flex items-center justify-between px-4 pt-2 md:hidden">
        <Logo />
        <div className="flex">
          <Link to="/szukaj" aria-label={t.nav.search} title={t.nav.search} className="btn btn-quiet btn-icon">
            <Search size={20} aria-hidden />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main id="main" tabIndex={-1} className="min-w-0 px-4 pt-4 pb-28 outline-none md:px-8 md:py-8">
        <div className="max-w-4xl">
          <Outlet />
        </div>
      </main>

      <nav aria-label={t.nav.main} className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {items.filter((i) => i.phone).map(({ to, label, short, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) => cx('flex min-h-15 min-w-0 flex-col items-center justify-center gap-1 text-[0.6875rem] font-semibold', isActive ? 'text-accent' : 'text-muted')}
          >
            <Icon size={22} aria-hidden />
            {short ?? label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
