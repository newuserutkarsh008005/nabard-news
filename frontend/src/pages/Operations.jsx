import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, ArrowRight, Check, Clock3, Download, ExternalLink, Eye, FileText, Landmark, Mail, RefreshCw, ShieldCheck, Settings2, Workflow } from 'lucide-react'
import { api, unwrapList } from '../lib/api.js'
import { formatDate, formatRelative, titleCase } from '../lib/format.js'
import { useSession } from '../store/session.js'
import { Badge, Button, Card, Empty, ErrorNotice, Loading, Modal, PageTitle, StatusBadge, TableShell } from '../components/ui.jsx'

function usePrivateQuery(key, path, preferredKey) {
  const token = useSession(state => state.token)
  return useQuery({ queryKey: [key], queryFn: () => api(path, { token }).then(data => preferredKey ? unwrapList(data, preferredKey) : data), staleTime: 30_000 })
}

function downloadPdf(base64, filename) {
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = filename; anchor.click()
  URL.revokeObjectURL(url)
}

function ReportPreview({ id, onClose }) {
  const token = useSession(state => state.token)
  const query = useQuery({ queryKey: ['report-detail', id], queryFn: () => api(`/reports/${id}`, { token }).then(data => data.report), enabled: Boolean(id) })
  const sections = query.data?.content?.sections || {}
  const analysis = query.data?.content?.analysis
  return <Modal open={Boolean(id)} onClose={onClose} title={query.data?.title || 'Published intelligence report'} width="lg">{query.isPending ? <Loading /> : query.isError ? <ErrorNotice error={query.error} onRetry={() => query.refetch()} /> : <div className="report-preview">
    <div className="report-preview-meta"><Badge tone="blue">{titleCase(query.data.report?.type)}</Badge><span>{formatDate(query.data.report?.periodStart)} — {formatDate(query.data.report?.periodEnd)}</span><span>Revision {query.data.revisionNumber}</span></div>
    <p className="report-preview-summary">{query.data.executiveSummary || 'No executive summary was included in this revision.'}</p>
    {analysis && <section className="report-analysis"><h3>Analyst brief</h3><h4>Technical and sector analysis</h4><p>{analysis.technicalAnalysis}</p><h4>Financial analysis</h4><p>{analysis.financialAnalysis}</p>{analysis.keySignals?.length > 0 && <><h4>Key signals</h4><ul>{analysis.keySignals.map((signal, index) => <li key={index}>{signal}</li>)}</ul></>}{analysis.limitations?.length > 0 && <p className="report-analysis-limits">Coverage limits: {analysis.limitations.join(' ')}</p>}</section>}
    {Object.entries(sections).map(([name, items]) => Array.isArray(items) && items.length ? <section className="report-preview-section" key={name}><h3>{titleCase(name)} <span>{items.length}</span></h3>{items.map((item, index) => <article className="report-preview-item" key={`${item.articleVersionId || item.articleId || item.title}-${index}`}><strong>{item.title || 'Development update'}</strong>{item.summary && <p>{item.summary}</p>}{item.publisher && <span className="report-preview-source">{item.publisher} · {formatDate(item.publishedAt)}</span>}{item.url && <a href={item.url} target="_blank" rel="noreferrer">Open source <ExternalLink size={12} /></a>}{item.analystAnalysis && <div className="report-analysis report-story-analysis"><h3>Story analyst view</h3><h4>Technical and sector analysis</h4><p>{item.analystAnalysis.technicalAnalysis}</p><h4>Financial analysis</h4><p>{item.analystAnalysis.financialAnalysis}</p>{item.analystAnalysis.keySignals?.length > 0 && <><h4>Key signals</h4><ul>{item.analystAnalysis.keySignals.map((signal, signalIndex) => <li key={signalIndex}>{signal}</li>)}</ul></>}{item.analystAnalysis.limitations?.length > 0 && <p className="report-analysis-limits">Coverage limits: {item.analystAnalysis.limitations.join(' ')}</p>}</div>}{item.facts?.map(fact => <div className="report-preview-fact" key={fact.id}><StatusBadge status={fact.status} /><span>{fact.statement}</span>{fact.citations?.map((url, citationIndex) => <a key={`${fact.id}-${citationIndex}`} href={url} target="_blank" rel="noreferrer" aria-label="Open fact evidence">Evidence <ExternalLink size={11} /></a>)}</div>)}</article>)}</section> : null)}
    <div className="report-preview-hash"><span>Snapshot digest</span><code>{query.data.contentHash}</code></div>
  </div>}</Modal>
}

export function ReportsPage() {
  const token = useSession(state => state.token)
  const client = useQueryClient()
  const query = usePrivateQuery('reports', '/reports?limit=100', 'reports')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState(null)
  const prepare = useMutation({ mutationFn: type => api(`/reports/prepare/${type}`, { token, method: 'POST', body: {} }), onSuccess: result => { setNotice(`${result.type || 'Report'} draft ${result.revisionNumber ? `revision ${result.revisionNumber}` : ''} is ready. Publish it when you have reviewed the snapshot.`); client.invalidateQueries({ queryKey: ['reports'] }); client.invalidateQueries({ queryKey: ['jobs'] }) } })
  const publish = useMutation({ mutationFn: id => api(`/reports/publish/${id}`, { token, method: 'POST', body: {} }), onSuccess: () => { setNotice('Report published as an immutable revision.'); client.invalidateQueries({ queryKey: ['reports'] }) } })
  const pdf = useMutation({ mutationFn: id => api(`/reports/${id}/pdf`, { token }), onSuccess: data => downloadPdf(data.base64, data.filename) })
  const email = useMutation({ mutationFn: id => api(`/reports/${id}/email`, { token, method: 'POST', body: {} }), onSuccess: result => { setNotice(result.delivery?.delivered ? 'Report sent to the configured recipient.' : result.delivery?.reason === 'UNKNOWN' ? 'Delivery outcome is uncertain. Check Brevo before trying again.' : result.email?.reason === 'DELIVERY_DISABLED' ? 'Enable delivery for this report type in Preferences first.' : result.delivery?.reason || result.email?.reason || 'Report was not sent.'); client.invalidateQueries({ queryKey: ['reports'] }); client.invalidateQueries({ queryKey: ['jobs'] }) } })
  const reports = query.data || []
  return <div className="page-stack"><PageTitle eyebrow="REPORT LIBRARY" title="Reports" description="Published daily and weekly snapshots, preserved with their original evidence." action={<div className="report-prepare-actions"><Button variant="outline" onClick={() => prepare.mutate('DAILY')} disabled={prepare.isPending}><RefreshCw size={14} /> Prepare daily</Button><Button onClick={() => prepare.mutate('WEEKLY')} disabled={prepare.isPending}><FileText size={14} /> Prepare weekly</Button></div>} />
    <Card className="report-policy-banner"><div className="report-policy-icon"><ShieldCheck size={18} /></div><div><strong>Published reports are immutable.</strong><span>Review a draft before publication. Corrections are published as a new revision so the prior record stays intact.</span></div><Badge tone="blue">Frozen snapshots</Badge></Card>
    {(notice || prepare.isError || publish.isError || pdf.isError || email.isError) && <div className="notice-stack">{notice && <div className="success-banner"><Check size={16} />{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}{prepare.isError && <ErrorNotice error={prepare.error} />}{publish.isError && <ErrorNotice error={publish.error} />}{pdf.isError && <ErrorNotice error={pdf.error} />}{email.isError && <ErrorNotice error={email.error} />}</div>}
    <Card className="table-card">{query.isPending ? <Loading /> : query.isError ? <ErrorNotice error={query.error} onRetry={() => query.refetch()} /> : reports.length === 0 ? <Empty title="Your report library is ready" body="Prepare a daily or weekly report after the intelligence pipeline has collected and ranked its first developments." /> : <TableShell headers={['Report', 'Coverage window', 'Revision', 'Published', 'Delivery', 'Actions']}>
      {reports.map(item => { const revision = item.reportRevision_report?.[0] || item.reportRevision_report || item.revision || item; const id = revision.id; return <tr key={item.id}><td><div className="report-title-cell"><div className={`report-type-icon ${item.type === 'WEEKLY' ? 'weekly-icon' : ''}`}><FileText size={16} /></div><div><strong>{revision.title || `${titleCase(item.type)} BFSI Intelligence`}</strong><span>{titleCase(item.type)} report</span></div></div></td><td>{formatDate(item.periodStart)} — {formatDate(item.periodEnd)}</td><td><Badge tone="neutral">v{revision.revisionNumber || 1}</Badge></td><td>{revision.publishedAt ? <span className="published-date"><span />{formatDate(revision.publishedAt)}</span> : <span className="muted">Not published</span>}</td><td><span className="muted">Managed by delivery settings</span></td><td><div className="row-actions">{id && revision.publishedAt ? <><Button size="sm" variant="outline" onClick={() => setSelected(id)}><Eye size={13} /> Read</Button><Button size="sm" variant="outline" onClick={() => pdf.mutate(id)} disabled={pdf.isPending}><Download size={13} /> PDF</Button><Button size="sm" variant="outline" onClick={() => email.mutate(id)} disabled={email.isPending}><Mail size={13} /> {email.isPending ? 'Sending…' : 'Email'}</Button></> : <span className="muted">No published file</span>}</div></td></tr> })}
    </TableShell>}</Card>
    <div className="report-steps"><div><span>01</span><strong>Prepare</strong><p>Compile the previous IST reporting window.</p></div><div><span>02</span><strong>Review</strong><p>Inspect the draft and its frozen source snapshots.</p></div><div><span>03</span><strong>Publish</strong><p>Publication is permanent; corrections create a revision.</p></div></div>
    {prepare.isSuccess && !publish.isSuccess && <div className="prepare-ready"><div className="prepare-ready-icon"><Check size={18} /></div><div><strong>Revision {prepare.data.revisionNumber} is ready to publish</strong><span>{prepare.data.developmentCount} developments · {prepare.data.articleCount} source articles · digest {prepare.data.contentHash?.slice(0, 12)}…</span></div><Button onClick={() => publish.mutate(prepare.data.revisionId)} disabled={publish.isPending}>{publish.isPending ? 'Publishing…' : 'Publish revision'} <ArrowRight size={14} /></Button></div>}
    <ReportPreview id={selected} onClose={() => setSelected(null)} />
  </div>
}

export function SourcesPage() {
  const token = useSession(state => state.token)
  const client = useQueryClient()
  const query = usePrivateQuery('sources', '/sources?limit=100', 'items')
  const update = useMutation({ mutationFn: ({ id, patch }) => api(`/sources/${id}`, { token, method: 'PATCH', body: patch }), onSuccess: () => { client.invalidateQueries({ queryKey: ['sources'] }); client.invalidateQueries({ queryKey: ['overview-articles'] }) } })
  const permissionUpdate = useMutation({ mutationFn: ({ id, permission }) => api(`/sources/${id}/permission`, { token, method: 'PUT', body: { permission } }), onSuccess: () => client.invalidateQueries({ queryKey: ['sources'] }) })
  const sources = query.data || []
  const enabled = sources.filter(source => source.status === 'ACTIVE' && source.pollingEnabled).length
  return <div className="page-stack"><PageTitle eyebrow="SOURCE REGISTRY" title="Sources" description="Review publisher permissions, polling status and recent collection health." action={<Badge tone={enabled ? 'green' : 'amber'}>{enabled} active feeds</Badge>} />
    <Card className="source-warning"><div className="source-warning-icon"><ShieldCheck size={17} /></div><p>Publisher access and retention rules come first. New feeds are kept paused until their access and content permissions have been reviewed.</p><Badge tone="amber">Respect publisher terms</Badge></Card>
    <Card className="table-card">{query.isPending ? <Loading /> : query.isError ? <ErrorNotice error={query.error} onRetry={() => query.refetch()} /> : sources.length === 0 ? <Empty title="No sources are registered" body="Register reviewed source feeds through the private source management API." /> : <TableShell headers={['Publisher', 'Type', 'Content permission', 'Polling', 'Last successful run', 'Control']}>
      {sources.map(source => <tr key={source.id}><td><div className="source-name-cell"><div className={`source-monogram ${source.type === 'OFFICIAL' ? 'official' : ''}`}>{String(source.name || 'S').split(' ').map(word => word[0]).join('').slice(0, 2)}</div><div><strong>{source.name}</strong><span>{source.slug || source.baseUrl}</span></div></div></td><td><Badge tone={source.type === 'OFFICIAL' ? 'blue' : 'neutral'}>{source.type === 'OFFICIAL' ? 'Official' : 'Publisher'}</Badge></td><td><select className="permission-select" aria-label={`Content permission for ${source.name}`} value={source.contentPermission} disabled={permissionUpdate.isPending} onChange={event => permissionUpdate.mutate({ id: source.id, permission: event.target.value })}>{['UNKNOWN','METADATA_ONLY','EXCERPTS_ONLY','FULL_CONTENT_ALLOWED'].map(value => <option key={value} value={value}>{titleCase(value)}</option>)}</select></td><td><div className="polling-cell"><StatusBadge status={source.status} /><span>{source.pollingEnabled ? 'Polling enabled' : 'Polling paused'}</span></div></td><td><strong className="source-last-run">{source.lastSuccessfulAt ? formatRelative(source.lastSuccessfulAt) : 'No successful run'}</strong><small>{source.lastSuccessfulAt ? formatDate(source.lastSuccessfulAt, { hour: 'numeric', minute: '2-digit' }) : 'Awaiting first collection'}</small></td><td><Button size="sm" variant={source.status === 'ACTIVE' ? 'outline' : 'primary'} disabled={update.isPending} onClick={() => update.mutate({ id: source.id, patch: source.status === 'ACTIVE' ? (source.pollingEnabled ? { status: 'PAUSED' } : { pollingEnabled: true }) : { status: 'ACTIVE', pollingEnabled: true } })}>{source.status === 'ACTIVE' ? (source.pollingEnabled ? 'Pause feed' : 'Enable polling') : 'Activate'}</Button></td></tr>)}
    </TableShell>}{update.isError && <ErrorNotice error={update.error} />}{permissionUpdate.isError && <ErrorNotice error={permissionUpdate.error} />}</Card>
    <div className="source-summary-grid"><Card className="source-summary"><div className="source-summary-symbol"><Landmark size={16} /></div><strong>{sources.filter(item => item.type === 'OFFICIAL').length}</strong><span>Official institutions</span></Card><Card className="source-summary"><div className="source-summary-symbol teal"><Activity size={16} /></div><strong>{sources.filter(item => item.status === 'ACTIVE').length}</strong><span>Active source records</span></Card><Card className="source-summary"><div className="source-summary-symbol amber"><Clock3 size={16} /></div><strong>{sources.filter(item => !item.lastSuccessfulAt).length}</strong><span>Awaiting first run</span></Card></div>
    <div className="screen-footnote">Feed endpoints and adapter configuration remain server-side. This screen does not expose source secrets or raw adapter settings.</div>
  </div>
}

export function JobsPage() {
  const query = usePrivateQuery('jobs', '/jobs?limit=100', 'jobs')
  const jobs = query.data || []
  const failed = jobs.filter(job => job.status === 'FAILED').length
  const running = jobs.filter(job => job.status === 'RUNNING').length
  const completed = jobs.filter(job => job.status === 'COMPLETED').length
  return <div className="page-stack"><PageTitle eyebrow="SYSTEM ACTIVITY" title="Job activity" description="A clear record of collection, processing, reporting and recovery work." action={<Badge tone={running ? 'blue' : 'green'}>{running ? `${running} running` : 'No active jobs'}</Badge>} /><div className="job-metric-grid"><Card><span>Completed</span><strong>{completed}</strong><small>Successful job runs</small></Card><Card><span>Failed</span><strong className={failed ? 'text-red' : ''}>{failed}</strong><small>Review the latest attempt history</small></Card><Card><span>Running</span><strong>{running}</strong><small>Currently in progress</small></Card></div><Card className="table-card">{query.isPending ? <Loading /> : query.isError ? <ErrorNotice error={query.error} onRetry={() => query.refetch()} /> : jobs.length === 0 ? <Empty title="No job runs recorded" body="Scheduled and recovery jobs will appear here after the runner connects to the database." /> : <TableShell headers={['Job', 'Trigger', 'Created', 'Started', 'Attempts', 'Status']}>
    {jobs.map(job => <tr key={job.id}><td><div className="job-type"><span className="job-type-icon"><Workflow size={15} /></span><div><strong>{titleCase(job.jobType)}</strong><span className="job-id">{job.id}</span></div></div></td><td><Badge tone={job.trigger === 'SCHEDULED' ? 'neutral' : 'blue'}>{titleCase(job.trigger)}</Badge></td><td>{formatDate(job.createdAt, { hour: 'numeric', minute: '2-digit' })}</td><td>{job.startedAt ? formatRelative(job.startedAt) : 'Not started'}</td><td>{job.attemptCount || 0}<span className="muted"> / {job.maxAttempts || 3}</span></td><td><StatusBadge status={job.status} /></td></tr>)}
  </TableShell>}</Card><div className="screen-footnote"><Clock3 size={14} /> Scheduled execution is best-effort. Manual job enqueue is not available through the current REST API.</div></div>
}

export function SettingsPage() {
  const token = useSession(state => state.token)
  const client = useQueryClient()
  const deliveryQuery = usePrivateQuery('settings-delivery', '/settings/delivery')
  const rankingQuery = usePrivateQuery('settings-ranking', '/settings/ranking')
  const [weights, setWeights] = useState(null)
  const [threshold, setThreshold] = useState(null)
  const [notice, setNotice] = useState('')
  const delivery = deliveryQuery.data || { dailyDeliveryEnabled: false, weeklyDeliveryEnabled: false }
  const ranking = rankingQuery.data || { relevanceWeights: { bfsirelevance: 30, policyImportance: 25, financialImpact: 20, nationalImportance: 15, recency: 10 }, relevanceThreshold: 60 }
  const currentWeights = weights || ranking.relevanceWeights
  const currentThreshold = threshold ?? ranking.relevanceThreshold
  const deliveryMutation = useMutation({ mutationFn: patch => api('/settings/delivery', { token, method: 'PUT', body: patch }), onSuccess: () => { client.invalidateQueries({ queryKey: ['settings-delivery'] }); setNotice('Delivery preferences saved.') } })
  const rankingMutation = useMutation({ mutationFn: body => api('/settings/ranking', { token, method: 'PUT', body }), onSuccess: () => { client.invalidateQueries({ queryKey: ['settings-ranking'] }); client.invalidateQueries({ queryKey: ['developments'] }); setWeights(null); setThreshold(null); setNotice('Ranking preferences saved.') } })
  if (deliveryQuery.isPending || rankingQuery.isPending) return <Loading label="Loading workspace preferences" />
  if (deliveryQuery.isError || rankingQuery.isError) return <ErrorNotice error={deliveryQuery.error || rankingQuery.error} onRetry={() => { deliveryQuery.refetch(); rankingQuery.refetch() }} />
  const weightItems = [
    ['bfsirelevance', 'BFSI relevance', 'How directly the event affects financial services'],
    ['policyImportance', 'Policy importance', 'Regulatory and government significance'],
    ['financialImpact', 'Financial impact', 'Potential balance-sheet or market effect'],
    ['nationalImportance', 'National importance', 'Reach across institutions and citizens'],
    ['recency', 'Recency', 'How recent and time-sensitive the event is']
  ]
  const total = Object.values(currentWeights).reduce((sum, value) => sum + Number(value || 0), 0)
  function changeWeight(key, value) { setWeights(previous => ({ ...ranking.relevanceWeights, ...previous, [key]: Number(value) })) }
  function saveRanking() { rankingMutation.mutate({ relevanceWeights: currentWeights, relevanceThreshold: Number(currentThreshold) }) }
  return <div className="page-stack"><PageTitle eyebrow="WORKSPACE PREFERENCES" title="Preferences" description="Choose when reports are delivered and how developments are ranked." action={<Badge tone="neutral">Saved to private settings</Badge>} />{notice && <div className="success-banner"><Check size={15} />{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
    <Card className="settings-panel"><div className="settings-panel-head"><div className="settings-icon delivery"><Mail size={18} /></div><div><p className="eyebrow">REPORT DELIVERY</p><h2>Independent schedules</h2><p>Daily and weekly delivery can be enabled separately.</p></div></div><div className="setting-row"><div><strong>Daily intelligence</strong><span>Previous IST calendar day · scheduled for the morning</span></div><button className={`toggle-switch ${delivery.dailyDeliveryEnabled ? 'on' : ''}`} aria-label="Toggle daily report email" onClick={() => deliveryMutation.mutate({ dailyDeliveryEnabled: !delivery.dailyDeliveryEnabled })}><span /></button></div><div className="setting-row"><div><strong>Weekly intelligence</strong><span>Previous Monday–Sunday · separate from Monday’s daily report</span></div><button className={`toggle-switch ${delivery.weeklyDeliveryEnabled ? 'on' : ''}`} aria-label="Toggle weekly report email" onClick={() => deliveryMutation.mutate({ weeklyDeliveryEnabled: !delivery.weeklyDeliveryEnabled })}><span /></button></div>{deliveryMutation.isError && <ErrorNotice error={deliveryMutation.error} />}</Card>
    <Card className="settings-panel ranking-panel"><div className="settings-panel-head"><div className="settings-icon ranking"><Settings2 size={18} /></div><div><p className="eyebrow">RELEVANCE MODEL</p><h2>Explainable ranking</h2><p>Adjust each contribution. Weights must total 100.</p></div><Badge tone={Math.abs(total - 100) < 0.001 ? 'green' : 'amber'}>{total} / 100 pts</Badge></div><div className="weight-list">{weightItems.map(([key, label, description]) => <label className="weight-row" key={key}><div><strong>{label}</strong><span>{description}</span></div><input type="number" min="0" max="100" value={currentWeights[key] ?? 0} onChange={event => changeWeight(key, event.target.value)} /><span className="weight-unit">pts</span></label>)}</div><div className="threshold-row"><div><strong>Relevant threshold</strong><span>Developments below this score stay outside the main report.</span></div><label><input type="number" min="0" max="100" value={currentThreshold} onChange={event => setThreshold(Number(event.target.value))} /><span>/ 100</span></label></div><div className="settings-footer"><p><ShieldCheck size={14} /> Deterministic official-action inclusion rules still take precedence.</p><Button onClick={saveRanking} disabled={rankingMutation.isPending || Math.abs(total - 100) > 0.001}>{rankingMutation.isPending ? 'Saving…' : 'Save ranking settings'} <ArrowRight size={14} /></Button></div>{rankingMutation.isError && <ErrorNotice error={rankingMutation.error} />}</Card>
    <Card className="settings-security"><div><div className="settings-icon security"><ShieldCheck size={17} /></div><div><strong>Private access stays in this session</strong><span>Your bearer key is held in memory and cleared when you lock the workspace or close the tab.</span></div></div><Badge tone="green">Session only</Badge></Card><div className="screen-footnote">Email delivery requires the backend owner to configure Gmail SMTP credentials and a report recipient. Enabling delivery here does not expose those credentials.</div>
  </div>
}
