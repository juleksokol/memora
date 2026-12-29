import { Component, lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Link, Outlet, Route, Routes } from 'react-router'
import { settingsStore } from './db/settings'
import { Dashboard } from './pages/Dashboard'
import { DeckPage } from './pages/DeckPage'
import { Decks } from './pages/Decks'
import { Import } from './pages/Import'
import { Search } from './pages/Search'
import { Settings } from './pages/Settings'
import { Subjects } from './pages/Subjects'
import { t } from './strings'
import { useTheme } from './theme'
import { Loading } from './ui/base'
import { ConfirmHost, ToastHost } from './ui/hosts'
import { Layout } from './ui/Layout'
import { UpdateBar } from './ui/UpdateBar'

const StudyPage = lazy(() => import('./study/StudyPage').then((m) => ({ default: m.StudyPage })))

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="mx-auto max-w-lg px-4 py-16">
        <h1>{t.error.title}</h1>
        <p className="my-4">{t.error.body}</p>
        <button type="button" className="btn btn-primary" onClick={() => location.reload()}>
          {t.error.refresh}
        </button>
      </main>
    )
  }
}

function Root() {
  useTheme(settingsStore.use()?.theme)
  return (
    <>
      <UpdateBar />
      <ErrorBoundary>
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
      <ToastHost />
      <ConfirmHost />
    </>
  )
}

function NotFound() {
  return (
    <>
      <h1 className="mb-4">{t.error.notFound}</h1>
      <Link to="/" className="btn btn-primary">
        {t.error.home}
      </Link>
    </>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Root />}>
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="zestawy" element={<Decks />} />
            <Route path="zestawy/:id" element={<DeckPage />} />
            <Route path="przedmioty" element={<Subjects />} />
            <Route path="import" element={<Import />} />
            <Route path="szukaj" element={<Search />} />
            <Route path="ustawienia" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="ucz/:mode" element={<StudyPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
