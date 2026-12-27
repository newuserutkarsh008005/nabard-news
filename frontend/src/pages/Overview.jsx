import { useEffect, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, BookOpenText, FileText, Landmark, ShieldCheck, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, unwrapList } from '../lib/api.js'
import { formatDate, formatRelative, score, titleCase } from '../lib/format.js'
import { useSession } from '../store/session.js'
import { Badge, Empty, ErrorNotice, Loading, PageTitle } from '../components/ui.jsx'

function reportRevision(report) {
  return report?.reportRevision_report?.[0] || report?.revision || report
}

function reportTile(report, type) {
  const revision = reportRevision(report)
  return <article className="reader-edition" key={type}>
    <div className={`reader-edition-icon ${type === 'WEEKLY' ? 'weekly' : ''}`}><FileText size={17} /></div>
    <div className="reader-edition-copy"><span>{type === 'DAILY' ? 'Daily briefing' : 'Weekly review'}</span><strong>{revision?.title || `${titleCase(type)} edition`}</strong><small>{revision?.publishedAt ? `Published ${formatRelative(revision.publishedAt)}` : 'No edition published yet'}</small></div>
    {revision?.id ? <Link to="/reports" className="reader-edition-link" aria-label={`Open ${type.toLowerCase()} report`}><ArrowRight size={17} /></Link> : <span className="reader-edition-pending">Soon</span>}
  </article>
}

function DevelopmentCarousel({ items }) {
  const slides = [...items, ...items]
  return <div className="reader-carousel" data-slider="{'arrows': false, 'pager': false, 'swipe': true, 'loop': true, 'pauseOnHover': true, 'interval': 3500, 'speed': 700}" aria-label="Developments carousel">
    <div className="reader-carousel-track">{slides.map((item, index) => <div className="reader-carousel-slide" key={`${item.id}-${index}`}><DevelopmentCard item={item} index={index % items.length} /></div>)}</div>
  </div>
}

function DevelopmentCard({ item, index }) {
  const category = item.isRegulatory ? 'Regulatory' : item.primaryCategory ? titleCase(item.primaryCategory) : 'BFSI'
  return <Link className="reader-development" to={`/developments/${item.id}`}>
    <div className="reader-development-meta"><span>{category}</span><span>{formatRelative(item.lastUpdatedAt || item.firstReportedAt)}</span></div>
    <div className="reader-development-title"><span>{String(index + 1).padStart(2, '0')}</span><h3>{item.title}</h3></div>
    <p className="reader-development-summary">{item.summary || 'The source material is available with the development record.'}</p>
    {item.analystAnalysis?.financialAnalysis && <div className="reader-financial-lens"><span><Sparkles size={12} /> FINANCIAL LENS</span><p>{item.analystAnalysis.financialAnalysis}</p></div>}
    <div className="reader-development-foot"><span>Relevance {score(item.relevanceScore)}</span><span>Read analysis <ArrowRight size={14} /></span></div>
  </Link>
}

export default function Overview() {
  const token = useSession(state => state.token)
  const queries = useQueries({ queries: [
    { queryKey: ['overview-developments'], queryFn: () => api('/developments?limit=100', { token }).then(data => unwrapList(data, 'developments')), staleTime: 45_000 },
    { queryKey: ['overview-reports'], queryFn: () => api('/reports?limit=30', { token }).then(data => unwrapList(data, 'reports')), staleTime: 60_000 }
  ] })
  const loading = queries.some(query => query.isPending)
  const failures = queries.filter(query => query.isError)
  const [developments = [], reports = []] = queries.map(query => query.data || [])
  if (loading) return <Loading label="Preparing your daily brief" />

  const active = developments.filter(item => item.status === 'ACTIVE')
  const ranked = [...active].sort((a, b) => Number(b.relevanceScore || 0) - Number(a.relevanceScore || 0))
  const [slide, setSlide] = useState(0)
  const [carouselPaused, setCarouselPaused] = useState(false)
  useEffect(() => { setSlide(0) }, [ranked.length])
  useEffect(() => { if (ranked.length < 2 || carouselPaused) return; const timer = window.setInterval(() => setSlide(value => (value + 1) % ranked.length), 6000); return () => window.clearInterval(timer) }, [ranked.length, carouselPaused])
  const lead = ranked.length ? ranked[slide % ranked.length] : null
  const more = ranked.length > 1 ? Array.from({ length: Math.min(4, ranked.length - 1) }, (_, index) => ranked[(slide + index + 1) % ranked.length]) : []
  const latestDaily = reports.find(report => report.type === 'DAILY')
  const latestWeekly = reports.find(report => report.type === 'WEEKLY')
  const today = formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return <div className="page-stack reader-home">
    <PageTitle eyebrow={`INDIA BFSI  ·  ${today}`} title="Your daily brief" description="The developments, policy signals and financial implications worth your attention." action={<Link className="button button-outline" to="/reports"><BookOpenText size={15} /> Browse briefings</Link>} />
    {failures.length > 0 && <div className="stacked-errors">{failures.map((query, index) => <ErrorNotice key={index} error={query.error} onRetry={() => query.refetch()} />)}</div>}

    {lead ? <section className="reader-lead" aria-label="Featured development" onMouseEnter={() => setCarouselPaused(true)} onMouseLeave={() => setCarouselPaused(false)}>
      <div className="reader-lead-copy">
        <div className="reader-lead-kicker"><span className="reader-live-dot" /> TODAY’S LEAD <span className="reader-lead-divider">/</span> {lead.isRegulatory ? 'POLICY & REGULATION' : titleCase(lead.primaryCategory || 'BFSI')}</div>
        <h2>{lead.title}</h2>
        <p className="reader-lead-summary">{lead.summary || 'Read the source-backed development and its analyst view.'}</p>
        <div className="reader-lead-actions"><Link className="button button-primary" to={`/developments/${lead.id}`}>Read the analysis <ArrowRight size={15} /></Link><span>Relevance score {score(lead.relevanceScore)}</span><div className="reader-carousel-controls"><button type="button" aria-label="Previous development" onClick={() => setSlide(value => (value - 1 + ranked.length) % ranked.length)}><ArrowLeft size={16} /></button><span>{String(slide + 1).padStart(2, '0')} / {String(ranked.length).padStart(2, '0')}</span><button type="button" aria-label="Next development" onClick={() => setSlide(value => (value + 1) % ranked.length)}><ArrowRight size={16} /></button></div></div>
      </div>
      <aside className="reader-lead-insight">
        <div className="reader-insight-heading"><span><Sparkles size={15} /> THE ANALYST VIEW</span><span className="reader-insight-mark">L.</span></div>
        <p>{lead.analystAnalysis?.financialAnalysis || lead.summary || 'The analyst view will appear as soon as source material is available.'}</p>
        <div className="reader-insight-rule" />
        <span className="reader-insight-note">Evidence-linked · No unsupported figures</span>
      </aside>
    </section> : <div className="reader-empty"><Empty title="Your briefing is being prepared" body="Relevant developments will appear here as trusted sources are collected and processed." /></div>}

    <div className="reader-context-row">
      <div className="reader-context-intro"><span>IN THIS BRIEF</span><strong>{ranked.length} relevant developments</strong><small>Across India’s financial services landscape</small></div>
      <div className="reader-context-stat"><Landmark size={17} /><div><strong>{ranked.filter(item => item.isRegulatory).length}</strong><span>Policy and regulatory</span></div></div>
      <div className="reader-context-stat"><Sparkles size={17} /><div><strong>{ranked.filter(item => Number(item.relevanceScore) >= 70).length}</strong><span>High-impact signals</span></div></div>
      <Link to="/developments" className="reader-context-link">Explore all developments <ArrowRight size={15} /></Link>
    </div>

    <section className="reader-section">
      <div className="reader-section-heading"><div><span>WHAT MATTERS</span><h2>Developments to know</h2><p>Ranked by relevance to banking, finance, supervision and insurance.</p></div><Link to="/developments">See all <ArrowRight size={15} /></Link></div>
      {more.length ? <DevelopmentCarousel items={more} /> : !lead && null}
    </section>

    <section className="reader-bottom-grid">
      <div className="reader-editions-panel"><div className="reader-section-heading"><div><span>KEEP READING</span><h2>Your briefings</h2></div><Link to="/reports">Report library <ArrowRight size={15} /></Link></div><div className="reader-editions">{reportTile(latestDaily, 'DAILY')}{reportTile(latestWeekly, 'WEEKLY')}</div></div>
      <aside className="reader-principle"><div className="reader-principle-icon"><ShieldCheck size={18} /></div><span>HOW TO READ THIS</span><h3>Signal first. Evidence always.</h3><p>Each development links to its publisher. Analyst notes separate reported facts from financial implications and call out what the source does not establish.</p><Link to="/facts">Explore the evidence desk <ArrowRight size={14} /></Link></aside>
    </section>
  </div>
}
