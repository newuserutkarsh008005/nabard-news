import React from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Activity, BookOpenText, ChevronDown, FileText, Gauge, Landmark, Layers3, LogOut, Settings2, ShieldCheck, WalletCards } from 'lucide-react'
import { formatDate } from '../lib/format.js'
import { useSession } from '../store/session.js'
import { Button } from './ui.jsx'
import { api } from '../lib/api.js'

const navigation = [
  { label: 'Read', items: [
    { to: '/', label: 'Daily brief', icon: Gauge },
    { to: '/articles', label: 'Newsroom', icon: BookOpenText },
    { to: '/developments', label: 'Developments', icon: Layers3 },
    { to: '/regulations', label: 'Regulatory watch', icon: Landmark }
  ] },
  { label: 'Research', items: [
    { to: '/facts', label: 'Fact desk', icon: ShieldCheck },
    { to: '/reports', label: 'Briefings', icon: FileText }
  ] },
  { label: 'Workspace', items: [
    { to: '/sources', label: 'Sources', icon: WalletCards },
    { to: '/jobs', label: 'Job activity', icon: Activity }
  ] }
]

export function AppShell() {
  const clear = useSession(state => state.clear)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const signOut = () => { clear(); queryClient.clear(); navigate('/access', { replace: true }) }
  return <div className="app-shell">
    <aside className="sidebar">
      <NavLink className="brand" to="/" aria-label="Ledgerline overview"><span className="brand-symbol"><span /><span /><span /></span><span className="brand-word">ledgerline<span>INTELLIGENCE</span></span></NavLink>
      <div className="workspace-switcher"><div className="workspace-avatar">BF</div><div><strong>BFSI Research</strong><span>Private workspace</span></div><ChevronDown size={16} aria-hidden="true" /></div>
      <nav className="side-nav" aria-label="Main navigation">{navigation.map(group => <div className="nav-group" key={group.label}><p className="nav-label">{group.label}</p>{group.items.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} aria-label={label} title={label} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={17} strokeWidth={1.8} /><span>{label}</span></NavLink>)}</div>)}</nav>
      <div className="sidebar-bottom"><div className="sidebar-privacy"><ShieldCheck size={17} /><div><strong>Private by design</strong><span>Session access is active</span></div><i className="privacy-pulse" /></div><NavLink className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} to="/settings" aria-label="Preferences" title="Preferences"><Settings2 size={17} /><span>Preferences</span></NavLink><button className="nav-link logout-link" aria-label="Lock workspace" title="Lock workspace" onClick={signOut}><LogOut size={17} /><span>Lock workspace</span></button></div>
      <div className="sidebar-footer"><span>LEDGERLINE · INDIA</span></div>
    </aside>
    <div className="main-frame"><header className="topbar"><div className="crumb"><span>Intelligence workspace</span><span className="crumb-slash">/</span><span className="crumb-current">India BFSI</span></div><div className="topbar-right"><span className="top-date">{formatDate(new Date(), { weekday: 'short', day: 'numeric', month: 'short' })} <i>IST</i></span><div className="profile-chip"><div className="profile-avatar">U</div><span>Owner</span></div></div></header><main className="main-content"><Outlet /></main></div>
  </div>
}

export function AccessPage() {
  const setToken = useSession(state => state.setToken)
  const navigate = useNavigate()
  const [token, setValue] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  async function enter(event) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await api('/sources?limit=1', { token })
      setToken(token); navigate('/', { replace: true })
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  return <div className="access-screen"><main className="access-main"><div className="access-form-wrap">
    <NavLink className="brand access-brand" to="/access"><span className="brand-symbol"><span /><span /><span /></span><span className="brand-word">ledgerline<span>INTELLIGENCE</span></span></NavLink>
    <div className="access-form-heading"><h1>Open your workspace</h1><p>News and research for India’s financial sector.</p></div>
    <form onSubmit={enter} className="access-form"><label htmlFor="access-token">Access key</label><input id="access-token" type="password" autoComplete="current-password" value={token} onChange={event => setValue(event.target.value)} placeholder="Enter your access key" required minLength={32} /><span className="field-hint">Your key is kept only for this session.</span>{error && <p className="form-error" role="alert">{error}</p>}<Button type="submit" className="access-submit" disabled={busy || token.length < 32}>{busy ? 'Checking access…' : 'Continue'}</Button></form>
    </div></main></div>
}
