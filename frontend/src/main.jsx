import React, { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AccessPage, AppShell } from './components/shell.jsx'
import Overview from './pages/Overview.jsx'
import { ArticlesPage, DevelopmentsPage, FactsPage, RegulationsPage } from './pages/Research.jsx'
import { JobsPage, ReportsPage, SettingsPage, SourcesPage } from './pages/Operations.jsx'
import { useSession } from './store/session.js'
import { ReaderApp } from './reader/ReaderApp.jsx'
import './styles.css'

const client = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, gcTime: 5 * 60_000 } } })

function PrivateRoute({ children }) {
  const token = useSession(state => state.token)
  if (!token) return <Navigate to="/access" replace />
  return children
}

function RouteAnnouncer() {
  useEffect(() => {
    const onKey = event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        document.querySelector('.search-field input')?.focus()
      }
      if (event.key === 'Escape') document.activeElement?.blur?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return null
}

function NotFound() {
  return <div className="not-found"><span>404</span><h1>Page not found</h1><p>The page may have moved or the link may be incomplete.</p><a className="button button-primary" href="/">Return to overview</a></div>
}

function App() {
  return <QueryClientProvider client={client}><BrowserRouter><RouteAnnouncer /><Routes><Route path="/access" element={<AccessPage />} /><Route path="/reader/*" element={<ReaderApp />} /><Route path="/" element={<PrivateRoute><AppShell /></PrivateRoute>}><Route index element={<Overview />} /><Route path="articles" element={<ArticlesPage />} /><Route path="developments" element={<DevelopmentsPage />} /><Route path="developments/:id" element={<DevelopmentsPage />} /><Route path="regulations" element={<RegulationsPage />} /><Route path="facts" element={<FactsPage />} /><Route path="reports" element={<ReportsPage />} /><Route path="sources" element={<SourcesPage />} /><Route path="jobs" element={<JobsPage />} /><Route path="settings" element={<SettingsPage />} /></Route><Route path="*" element={<NotFound />} /></Routes></BrowserRouter></QueryClientProvider>
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>)
