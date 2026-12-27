import { LoaderCircle, Search, X } from 'lucide-react'

export function Button({ children, variant = 'primary', size = 'md', className = '', ...props }) {
  return <button className={`button button-${variant} button-${size} ${className}`} {...props}>{children}</button>
}

export function Card({ children, className = '' }) {
  return <section className={`card ${className}`}>{children}</section>
}

export function Badge({ children, tone = 'neutral', className = '' }) {
  return <span className={`badge badge-${tone} ${className}`}>{children}</span>
}

const toneByStatus = status => {
  const value = String(status || '').toUpperCase()
  if (['VERIFIED', 'COMPLETED', 'PUBLISHED', 'ACTIVE', 'EFFECTIVE', 'IMPLEMENTED', 'SENT'].includes(value)) return 'green'
  if (['CONFLICTING', 'CONFLICTED', 'FAILED', 'REJECTED', 'WITHDRAWN'].includes(value)) return 'red'
  if (['SUPPORTED', 'APPROVED', 'NOTIFIED', 'RUNNING', 'PROCESSING', 'SENDING'].includes(value)) return 'blue'
  if (['DRAFT', 'PROPOSED', 'PENDING', 'UNVERIFIED', 'UNKNOWN', 'PARTIAL'].includes(value)) return 'amber'
  return 'neutral'
}

export function StatusBadge({ status }) {
  return <Badge tone={toneByStatus(status)}>{String(status || 'Unknown').replaceAll('_', ' ')}</Badge>
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className = '' }) {
  return <label className={`search-field ${className}`}><Search size={16} aria-hidden="true" /><input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} /><kbd>⌘ K</kbd></label>
}

export function Loading({ label = 'Loading intelligence' }) {
  return <div className="loading-state"><LoaderCircle size={21} className="spin" /><span>{label}</span></div>
}

export function Empty({ title = 'Nothing here yet', body = 'New intelligence will appear here as it is collected.' }) {
  return <div className="empty-state"><span className="empty-mark">—</span><strong>{title}</strong><p>{body}</p></div>
}

export function ErrorNotice({ error, onRetry }) {
  return <div className="error-notice"><div><strong>{error?.message || 'Something went wrong'}</strong>{error?.requestId && <small>Request ID: {error.requestId}</small>}</div>{onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}</div>
}

export function Modal({ open, title, onClose, children, width = 'md' }) {
  if (!open) return null
  return <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><section className={`modal modal-${width}`} role="dialog" aria-modal="true" aria-label={title}><header className="modal-header"><div><p className="eyebrow">INTELLIGENCE RECORD</p><h2>{title}</h2></div><button aria-label="Close dialog" className="icon-button" onClick={onClose}><X size={18} /></button></header>{children}</section></div>
}

export function PageTitle({ eyebrow, title, description, action }) {
  return <div className="page-title"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="page-description">{description}</p>}</div>{action && <div className="page-action">{action}</div>}</div>
}

export function TableShell({ headers, children, empty }) {
  return <div className="table-scroll"><table><thead><tr>{headers.map(header => <th key={header}>{header}</th>)}</tr></thead><tbody>{children}</tbody></table>{empty}</div>
}
