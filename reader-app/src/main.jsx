import React, { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ReaderApp } from './reader/ReaderApp.jsx'
import './base.css'

const client = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, gcTime: 5 * 60_000 } } })

function App() {
  useEffect(() => {
    const loader = document.getElementById('first-cup-boot-loader')
    if (!loader) return undefined
    let removeTimer
    const readyTimer = window.setTimeout(() => {
      loader.classList.add('is-ready')
      removeTimer = window.setTimeout(() => loader.remove(), 360)
    }, 420)
    return () => {
      window.clearTimeout(readyTimer)
      window.clearTimeout(removeTimer)
    }
  }, [])

  return <QueryClientProvider client={client}><BrowserRouter><Routes><Route path="/reader/*" element={<ReaderApp />} /><Route path="*" element={<Navigate to="/reader" replace />} /></Routes></BrowserRouter></QueryClientProvider>
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>)
