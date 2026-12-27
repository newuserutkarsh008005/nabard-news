import { useQueries } from '@tanstack/react-query'
import { ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, CircleAlert, Clock3, FileText, Landmark, Newspaper, ShieldCheck, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, unwrapList } from '../lib/api.js'
import { formatDate, formatRelative, score, titleCase } from '../lib/format.js'
import { useSession } from '../store/session.js'
import { Badge, Card, Empty, ErrorNotice, Loading, PageTitle, StatusBadge } from '../components/ui.jsx'

function MetricCard({ label, value, detail, icon: Icon, color, change }) {
  return <Card className="metric-card"><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-detail">{change && <span className="metric-change"><ArrowUpRight size={13} />{change}</span>}{detail}</div></Card>
}

function PipelineCard({ articles, developments, reports }) {
  const stages = [
    { label: 'Collected', count: articles.length, color: 'var(--teal)' },
    { label: 'Processed', count: articles.filter(row => ['PROCESSED', 'REJECTED'].includes(row.status)).length, color: 'var(--teal)' },
    { label: 'Developments', count: developments.length, color: 'var(--teal)' },
    { label: 'Published reports', count: reports.length, color: 'var(--teal)' }
  ]
  return <Card className="pipeline-card"><div className="card-heading"><div><p className="eyebrow">INTELLIGENCE PIPELINE</p><h2>Processing summary</h2></div><span className="pipeline-live"><i /> CURRENT SNAPSHOT</span></div><div className="pipeline-steps">{stages.map((stage, index) => <div className="pipeline-step" key={stage.label}><div className="pipeline-step-top"><span className="step-number">0{index + 1}</span><span className="step-count">{stage.count}</span></div><div className="pipeline-line"><span style={{ width: `${stage.count ? 100 : 0}%`, background: stage.color }} /></div><div className="pipeline-step-label">{stage.label}</div></div>)}</div><p className="pipeline-footnote"><CircleAlert size={14} /> Counts reflect the latest records returned by each backend endpoint.</p></Card>
}

function Highlight({ item }) {
  return <Link className="highlight-row" to={`/developments/${item.id}`}><span className="highlight-number">{String(item.index).padStart(2, '0')}</span><div className="highlight-copy"><div className="highlight-title-line"><strong>{item.title}</strong>{item.isRegulatory && <Badge tone="blue">Regulatory</Badge>}</div><span>{item.summary || 'No summary is available for this development yet.'}</span><div className="highlight-meta"><span>{item.primaryCategory ? titleCase(item.primaryCategory) : 'BFSI'}</span><i />{formatRelative(item.lastUpdatedAt || item.firstReportedAt)}<i />Priority score {score(item.relevanceScore)}</div></div><ArrowRight className="highlight-arrow" size={17} /></Link>
}

export default function Overview() {
  const token = useSession(state => state.token)
  const queries = useQueries({ queries: [
    { queryKey: ['overview-articles'], queryFn: () => api('/articles?limit=100', { token }).then(data => unwrapList(data, 'items')), staleTime: 45_000 },
    { queryKey: ['overview-developments'], queryFn: () => api('/developments?limit=100', { token }).then(data => unwrapList(data, 'developments')), staleTime: 45_000 },
    { queryKey: ['overview-facts'], queryFn: () => api('/facts?limit=100', { token }).then(data => unwrapList(data, 'facts')), staleTime: 45_000 },
    { queryKey: ['overview-jobs'], queryFn: () => api('/jobs?limit=100', { token }).then(data => unwrapList(data, 'jobs')), staleTime: 45_000 },
    { queryKey: ['overview-reports'], queryFn: () => api('/reports?limit=30', { token }).then(data => unwrapList(data, 'reports')), staleTime: 60_000 },
    { queryKey: ['overview-regulations'], queryFn: () => api('/regulations?limit=100', { token }).then(data => unwrapList(data, 'regulations')), staleTime: 45_000 }
  ] })
  const loading = queries.some(query => query.isPending)
  const failures = queries.filter(query => query.isError)
  const [articles = [], developments = [], facts = [], jobs = [], reports = [], regulations = []] = queries.map(query => query.data || [])
  if (loading) return <Loading label="Gathering your intelligence overview" />
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const todayArticles = articles.filter(item => item.discoveredAt && new Date(item.discoveredAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === today).length
  const verified = facts.filter(item => item.status === 'VERIFIED').length
  const openConflicts = facts.filter(item => ['CONFLICTING', 'CONFLICTED'].includes(item.status)).length
  const highPriority = developments.filter(item => Number(item.relevanceScore) >= 80)
  const featured = (highPriority.length ? highPriority : developments).slice(0, 5).map((item, index) => ({ ...item, index: index + 1 }))
  const recent = [...articles].sort((a, b) => new Date(b.discoveredAt || 0) - new Date(a.discoveredAt || 0)).slice(0, 5)
  const latestDaily = reports.find(report => report.type === 'DAILY')
  const latestWeekly = reports.find(report => report.type === 'WEEKLY')
  return <div className="page-stack">
    <PageTitle eyebrow={`${formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · INDIA`} title="Good morning, Owner." description="Here’s the financial landscape taking shape across India today." action={<Link className="button button-outline" to="/reports"><FileText size={15} /> View reports</Link>} />
    {failures.length > 0 && <div className="stacked-errors">{failures.map((query, index) => <ErrorNotice key={index} error={query.error} onRetry={() => query.refetch()} />)}</div>}
    
    {featured.length > 0 && <section className="lead-stories" aria-label="Leading developments">{featured.slice(0, 3).map((item, index) => <Link to={`/developments/${item.id}`} className={`lead-story lead-story-${index}`} key={item.id}><div className="story-cover-meta"><span>{item.isRegulatory ? 'Policy' : item.primaryCategory ? titleCase(item.primaryCategory) : 'Finance'}</span><span>{formatRelative(item.lastUpdatedAt || item.firstReportedAt)}</span></div><span className="lead-number" aria-hidden="true">0{index + 1}</span><h2>{item.title}</h2>{item.summary && <p>{item.summary}</p>}<span className="story-cover-link">Read development <ArrowRight size={20} /></span></Link>)}</section>}
    <div className="metric-grid"><MetricCard label="News collected today" value={todayArticles} detail="Across your monitored sources" icon={Newspaper} color="teal" change={todayArticles ? 'Fresh' : null} /><MetricCard label="Active developments" value={developments.filter(item => item.status === 'ACTIVE').length} detail="Ranked by sector relevance" icon={Sparkles} color="blue" change={highPriority.length ? `${highPriority.length} high priority` : null} /><MetricCard label="Verified facts" value={verified} detail={openConflicts ? `${openConflicts} need conflict review` : 'Evidence-linked and reviewed'} icon={BadgeCheck} color="gold" change={verified ? 'Evidence backed' : null} /><MetricCard label="Regulatory updates" value={regulations.length} detail="Official lifecycle records" icon={Landmark} color="purple" /></div>
    <div className="overview-grid"><div className="overview-main"><PipelineCard articles={articles} developments={developments} reports={reports} /><Card className="highlights-card"><div className="card-heading"><div><p className="eyebrow">THE SIGNAL</p><h2>Recent developments</h2></div><Link className="text-link" to="/developments">All developments <ArrowRight size={14} /></Link></div>{featured.length ? <div className="highlight-list">{featured.map(item => <Highlight key={item.id} item={item} />)}</div> : <Empty title="No developments yet" body="Once sources are configured and processing runs, the most relevant developments will appear here." />}</Card><Card className="activity-card"><div className="card-heading"><div><p className="eyebrow">LATEST COVERAGE</p><h2>Latest articles</h2></div><Link className="text-link" to="/articles">Open newsroom <ArrowRight size={14} /></Link></div>{recent.length ? <div className="activity-list">{recent.map(article => <a className="activity-row" key={article.id} href={article.canonicalUrl} target="_blank" rel="noreferrer"><div className="activity-source-mark">{String(article.title || 'N').charAt(0)}</div><div className="activity-copy"><strong>{article.title}</strong><span>{article.source?.name || 'Publisher'} · {formatRelative(article.publishedAt || article.discoveredAt)}</span></div><ArrowRight size={14} /></a>)}</div> : <Empty title="No articles collected yet" />}</Card></div><aside className="overview-rail"><Card className="brief-card"><p className="brief-date">{formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</p><h2>Latest reports</h2><p className="brief-copy">Daily and weekly research reports.</p><div className="brief-rule" /><div className="brief-report-row"><div><span>Latest daily</span><strong>{latestDaily?.reportRevision_report?.[0]?.title || latestDaily?.title || 'Not published yet'}</strong><small>{latestDaily ? `Published ${formatRelative(latestDaily.reportRevision_report?.[0]?.publishedAt || latestDaily.publishedAt)}` : 'Your report will appear here'}</small></div><div className="brief-report-icon"><FileText size={17} /></div></div><Link className="button button-light brief-button" to="/reports">View reports <ArrowRight size={15} /></Link><div className="brief-foot">WEEKLY REVIEW <strong>{latestWeekly ? formatDate(latestWeekly.periodEnd) : 'AWAITING FIRST ISSUE'}</strong></div></Card><Card className="priority-card"><div className="card-heading"><div><p className="eyebrow">ATTENTION REQUIRED</p><h2>Review queue</h2></div><span className="queue-count">{openConflicts}</span></div><div className="queue-item"><div className="queue-symbol"><ShieldCheck size={16} /></div><div><strong>Conflicting evidence</strong><span>{openConflicts ? `${openConflicts} fact${openConflicts === 1 ? '' : 's'} need your review` : 'No unresolved conflicts'}</span></div><ArrowDownRight size={15} /></div><div className="queue-item"><div className="queue-symbol queue-symbol-amber"><Clock3 size={16} /></div><div><strong>Failed processing</strong><span>{jobs.filter(job => job.status === 'FAILED').length ? `${jobs.filter(job => job.status === 'FAILED').length} recent jobs failed` : 'No recent failures'}</span></div><ArrowDownRight size={15} /></div><Link className="queue-link" to="/facts">Open fact desk <ArrowRight size={14} /></Link></Card><Card className="coverage-card"><div className="coverage-top"><div><p className="eyebrow">SOURCE COVERAGE</p><h2>Source coverage</h2></div><div className="coverage-icon"><Landmark size={18} /></div></div><div className="coverage-stat"><strong>{articles.length}</strong><span>articles indexed</span></div><div className="coverage-track"><span style={{ width: `${Math.min(100, Math.max(3, articles.length / Math.max(1, articles.length + 8) * 100))}%` }} /></div><div className="coverage-footer"><span>Connected source registry</span><Link to="/sources">Manage <ArrowRight size={12} /></Link></div></Card></aside></div>
  </div>
}
