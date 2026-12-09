import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Subjects from './pages/Subjects'
import Decks from './pages/Decks'
import DeckDetail from './pages/DeckDetail'
import ImportPage from './pages/ImportPage'
import Study from './pages/Study'
import Review from './pages/Review'
import SettingsPage from './pages/Settings'
import { useAutoSync } from './lib/sync'

export default function App() {
  useAutoSync()
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/subjects" element={<Subjects />} />
        <Route path="/decks" element={<Decks />} />
        <Route path="/decks/:id" element={<DeckDetail />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/study/:id/:mode" element={<Study />} />
        <Route path="/review" element={<Review />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}
