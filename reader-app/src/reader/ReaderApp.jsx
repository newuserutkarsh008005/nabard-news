import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, BarChart3, Bookmark, ChevronLeft, ChevronRight, CircleAlert, Download, FileText, MessageSquareText, Newspaper, ShieldCheck, Sparkles, Star, Home, CloudSun, Droplets, Menu, Moon, Sun } from 'lucide-react'
import { api } from '../lib/api.js'
import './reader.css'

function readerId() {
  const key = 'ledgerline-reader-id'
  let value = localStorage.getItem(key)
  if (!value) { value = crypto.randomUUID(); localStorage.setItem(key, value) }
  return value
}
const dayLabel = value => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
const shortDate = value => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : 'Date unavailable'
const score = value => `${Math.round(Number(value || 0))}%`
const scoreBand = value => Number(value) >= 60 ? 'high' : Number(value) >= 40 ? 'medium' : 'low'

function FirstCupMark({ className = 'reader-mark' }) {
  return <svg className={className} viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="1" y="1" width="46" height="46" rx="14" fill="currentColor" /><path d="M16 10c0-3 3-3 3-6M24 10c0-3 3-3 3-6M32 10c0-3 3-3 3-6" fill="none" stroke="#d3dfb0" strokeLinecap="round" strokeWidth="2.2" /><path d="M12 19h22v12a8 8 0 0 1-8 8h-6a8 8 0 0 1-8-8V19Z" fill="none" stroke="#f7f5e9" strokeLinejoin="round" strokeWidth="2.5" /><path d="M34 22h2a5 5 0 0 1 0 10h-2M10 42h29" fill="none" stroke="#f7f5e9" strokeLinecap="round" strokeWidth="2.5" /><path d="M15 25h16" stroke="#d3dfb0" strokeLinecap="round" strokeWidth="2" /></svg>
}

function Shell({ children }) {
  const [darkTheme, setDarkTheme] = useState(() => {
    const saved = localStorage.getItem('first-cup-theme')
    return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  const [installPrompt, setInstallPrompt] = useState(null)
  useEffect(() => {
    const onInstallAvailable = event => { event.preventDefault(); setInstallPrompt(event) }
    const onInstalled = () => setInstallPrompt(null)
    window.addEventListener('beforeinstallprompt', onInstallAvailable)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onInstallAvailable)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])
  const installApp = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    setInstallPrompt(null)
  }
  const toggleTheme = () => {
    const next = !darkTheme
    setDarkTheme(next)
    localStorage.setItem('first-cup-theme', next ? 'dark' : 'light')
  }
  return <div className={`reader-shell${darkTheme ? ' theme-dark' : ''}`}><header className="reader-header"><Link to="/reader" className="reader-brand"><FirstCupMark /><span>First Cup<small>NEWS INTELLIGENCE</small></span></Link><nav className="reader-nav"><NavLink end to="/reader">Today</NavLink><NavLink to="/reader/news">News archive</NavLink><NavLink to="/reader/reports">Reports</NavLink><NavLink to="/reader/feedback">Suggest a story</NavLink></nav>{installPrompt && <button type="button" className="reader-install-button" onClick={installApp} aria-label="Install First Cup"><Download size={15} /><span>Install app</span></button>}<button type="button" className="reader-theme-toggle" onClick={toggleTheme} aria-label={`Switch to ${darkTheme ? 'light' : 'dark'} theme`} aria-pressed={darkTheme}>{darkTheme ? <Sun size={15} /> : <Moon size={15} />}<span>{darkTheme ? 'Light' : 'Dark'}</span></button><span className="reader-private"><ShieldCheck size={15} /> Private reader</span></header><main className="reader-main">{children}</main><nav className="reader-mobile-nav" aria-label="Reader navigation"><NavLink end to="/reader"><Home size={19}/><span>Home</span></NavLink><NavLink to="/reader/news"><Newspaper size={19}/><span>News</span></NavLink><NavLink to="/reader/reports"><FileText size={19}/><span>Reports</span></NavLink><NavLink to="/reader/feedback"><MessageSquareText size={19}/><span>Suggest</span></NavLink></nav><footer className="reader-footer"><span>Source backed intelligence for India’s financial sector.</span><span>Independent analysis · Original sources linked</span></footer></div>
}

function Busy({ label = 'Loading today’s intelligence' }) { return <section className="reader-loading" role="status" aria-live="polite" aria-label={label}><div className="reader-loading-stage"><div className="reader-cup-orbit"><span /><span /><span /><FirstCupMark className="reader-loading-brandmark" /></div><p className="reader-loading-eyebrow">FIRST CUP <i /> INDIA BFSI</p><h2>{label}</h2><p className="reader-loading-copy">Gathering the latest signals and preparing a clear, source backed view.</p><div className="reader-loading-progress"><i /></div><span className="reader-loading-caption">A fresh read is on its way</span></div><div className="reader-skeleton-story"><div className="reader-skeleton-row"><i className="reader-skeleton-pill" /><i className="reader-skeleton-score" /></div><i className="reader-skeleton-title" /><i className="reader-skeleton-title short" /><i className="reader-skeleton-meta" /><div className="reader-skeleton-panel"><i /><i /><i /></div><div className="reader-skeleton-grid"><i /><i /></div></div><div className="reader-skeleton-list"><i /><i /><i /></div></section> }
function Failure({ error }) { return <div className="reader-state reader-failure"><CircleAlert size={22} /><p>News is temporarily unavailable.</p><small>{error?.message || 'Please refresh in a moment.'}</small></div> }

function UtilityRating({ story }) {
  const [saved, setSaved] = useState(false)
  const queryClient = useQueryClient()
  const mutation = useMutation({ mutationFn: rating => api('/public/reader/ratings', { method: 'POST', body: { readerId: readerId(), developmentId: story.id, rating } }), onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2200); void queryClient.invalidateQueries({ queryKey: ['reader-feed-today'] }); void queryClient.invalidateQueries({ queryKey: ['reader-archive'] }) } })
  return <div className="reader-rating" aria-label="Rate this story’s usefulness"><span>{saved ? 'Thanks, noted' : 'Useful to you?'}</span><div>{[1, 2, 3, 4, 5].map(value => <button type="button" key={value} title={`${value} out of 5`} aria-label={`Rate ${value} out of 5`} disabled={mutation.isPending} onClick={() => mutation.mutate(value)} className={mutation.isPending ? 'pending' : ''}><Star size={17} fill="currentColor" /><small>{value}</small></button>)}</div>{mutation.isError && <small className="reader-inline-error">Could not save rating. Try again.</small>}</div>
}

function StoryAnalysis({ story, compact = false }) {
  const analysis = story.analysis || story.analystAnalysis
  if (!analysis) return <div className="reader-analysis"><span>Analyst view</span><p>{story.description || 'The captured source does not include enough detail for further analysis.'}</p></div>
  return <div className={`reader-analysis${compact ? ' compact' : ''}`}><span>Analyst view</span><div className="reader-analysis-grid"><section><h4>Sector analysis</h4><p>{analysis.technicalAnalysis || 'Insufficient source detail for a supported sector assessment.'}</p></section><section><h4>Financial analysis</h4><p>{analysis.financialAnalysis || 'The source does not quantify a financial impact.'}</p></section></div></div>
}

const storyReviewQuery = storyId => ({
  queryKey: ['reader-story-review-v3', storyId],
  queryFn: () => api(`/public/reader/stories/${encodeURIComponent(storyId)}/review`),
  staleTime: 6 * 60 * 60_000,
  gcTime: 24 * 60 * 60_000
})

function StoryCard({ story, featured = false }) {
  const queryClient = useQueryClient()
  const hoverTimer = useRef(null)
  const prefetchReview = () => { void queryClient.prefetchQuery(storyReviewQuery(story.id)) }
  const schedulePrefetch = () => { window.clearTimeout(hoverTimer.current); hoverTimer.current = window.setTimeout(prefetchReview, 350) }
  const cancelPrefetch = () => window.clearTimeout(hoverTimer.current)
  useEffect(() => cancelPrefetch, [])
  return <article className={`reader-story${featured ? ' reader-story-featured' : ''}`}>
    <div className="reader-story-top"><span className="reader-category">{story.categoryLabel || story.category || 'BFSI'}</span><span className={`reader-score score-${scoreBand(story.personalRelevanceScore ?? story.relevanceScore)}`}><Sparkles size={14} /> {score(story.personalRelevanceScore ?? story.relevanceScore)} relevant</span></div>
    <Link to={`/reader/news/${encodeURIComponent(story.id)}`} className="reader-story-title" onMouseEnter={schedulePrefetch} onMouseLeave={cancelPrefetch} onFocus={prefetchReview} onTouchStart={prefetchReview}>{story.title}<ArrowRight size={18} /></Link>
    <div className="reader-story-meta">{story.source || story.publisher || 'Source'} <i /> {shortDate(story.publishedAt)}</div>
    {story.description && <p className="reader-story-description">{story.description}</p>}
    <StoryAnalysis story={story} compact={!featured} />
    <div className="reader-story-actions"><a href={story.sourceUrl} target="_blank" rel="noreferrer" className="reader-source-link">Read original source <ArrowUpRight size={15} /></a><UtilityRating story={story} /></div>
  </article>
}

function Dashboard() {
  const query = useQuery({ queryKey: ['reader-feed-today'], queryFn: () => api(`/public/reader/feed?todayOnly=true&readerId=${encodeURIComponent(readerId())}`), staleTime: 3 * 60_000, gcTime: 30 * 60_000 })
  const stories = query.data?.stories || []
  const [index, setIndex] = useState(0)
  const [carouselPaused, setCarouselPaused] = useState(false)
  const [slideDirection, setSlideDirection] = useState(1)
  const touchStartX = useRef(null)
  const featured = stories[index]
  const next = () => { setSlideDirection(1); setIndex(value => stories.length ? (value + 1) % stories.length : 0) }
  const previous = () => { setSlideDirection(-1); setIndex(value => stories.length ? (value - 1 + stories.length) % stories.length : 0) }
  useEffect(() => {
    if (stories.length < 2 || carouselPaused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => {
      setSlideDirection(1)
      setIndex(value => (value + 1) % stories.length)
    }, 7000)
    return () => window.clearInterval(timer)
  }, [stories.length, carouselPaused])
  const fresh = useMemo(() => [...stories].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, 4), [stories])
  if (query.isLoading) return <Busy />
  if (query.isError) return <Failure error={query.error} />
  return <div className="reader-page reader-home"><div className="reader-greeting"><div><p className="reader-kicker">{dayLabel(new Date())} <i /> INDIA BFSI</p><h1>What matters<br /><em>in finance today.</em></h1><p className="reader-lede">A clear read on the policy, markets and institutions shaping financial services.</p></div><div className="reader-greeting-note"><Sparkles size={18} /><span>Stories are ranked by sector relevance.<br />Your ratings tune what you see next.</span></div></div>
    {featured ? <section className="reader-feature" aria-label="Today’s news carousel" onMouseEnter={() => setCarouselPaused(true)} onMouseLeave={() => setCarouselPaused(false)} onFocus={() => setCarouselPaused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setCarouselPaused(false) }} onTouchStart={event => { touchStartX.current = event.touches[0]?.clientX ?? null }} onTouchEnd={event => { if (touchStartX.current === null) return; const distance = event.changedTouches[0].clientX - touchStartX.current; if (Math.abs(distance) > 48) distance < 0 ? next() : previous(); touchStartX.current = null }}><div className="reader-feature-head"><div><span className="reader-kicker">TODAY’S DAILY SIGNAL</span><span className="reader-index">{String(index + 1).padStart(2, '0')} / {String(stories.length).padStart(2, '0')}</span></div><div className="reader-carousel-controls"><button type="button" onClick={previous} aria-label="Previous story"><ChevronLeft size={19} /></button><button type="button" onClick={next} aria-label="Next story"><ChevronRight size={19} /></button></div></div><div className={`reader-feature-slide ${slideDirection < 0 ? 'from-previous' : 'from-next'}`} key={featured.id}><StoryCard story={featured} featured /></div><div className="reader-carousel-progress" aria-hidden="true"><i key={index} className={carouselPaused ? 'paused' : ''} /></div><div className="reader-dots">{stories.slice(0, 12).map((story, i) => <button type="button" key={story.id} aria-label={`Show story ${i + 1}`} className={i === index ? 'active' : ''} onClick={() => { setSlideDirection(i >= index ? 1 : -1); setIndex(i) }} />)}</div></section> : <div className="reader-empty"><Newspaper /><h2>No stories published today yet</h2><p>The dashboard will show today’s news after it is collected and processed. Older stories remain in the news archive.</p><Link className="reader-source-link" to="/reader/news">Browse previous days <ArrowRight size={15} /></Link></div>}
    <section className="reader-section"><div className="reader-section-head"><div><p className="reader-kicker">LATEST UPDATES · TODAY</p><h2>Fresh from the sector</h2></div><Link to="/reader/news">Browse the archive <ArrowRight size={16} /></Link></div><div className="reader-quick-grid">{fresh.map(item => <Link className="reader-quick" key={item.id} to="/reader/news"><span>{item.categoryLabel || 'BFSI'} <b className={`score-${scoreBand(item.personalRelevanceScore ?? item.relevanceScore)}`}>{score(item.personalRelevanceScore ?? item.relevanceScore)}</b></span><strong>{item.title}</strong><small>{item.source} · {shortDate(item.publishedAt)}</small></Link>)}</div></section>
    <ReportsTeaser />
  </div>
}

function Archive() {
  const query = useQuery({ queryKey: ['reader-archive'], queryFn: () => api('/public/reader/archive'), staleTime: 15 * 60_000, gcTime: 6 * 60 * 60_000 })
  const [selectedDate, setSelectedDate] = useState('')
  if (query.isLoading) return <Busy />
  if (query.isError) return <Failure error={query.error} />
  const days = query.data?.days || []
  const activeIndex = Math.max(0, days.findIndex(day => day.date === selectedDate))
  const activeDay = days.find(day => day.date === selectedDate) || days[0]
  const selectDay = day => setSelectedDate(day.date)
  return <div className="reader-page"><PageHeading kicker="THE ARCHIVE" title="News, day by day." description="Choose a date to review that day’s developments, analyst context and original sources." />{days.length ? <div className="reader-date-view"><div className="reader-date-picker"><button type="button" aria-label="Previous available date" disabled={activeIndex >= days.length - 1} onClick={() => selectDay(days[activeIndex + 1])}><ChevronLeft size={19} /></button><label><span>SELECT A DAY</span><select aria-label="Select archive date" value={activeDay.date} onChange={event => setSelectedDate(event.target.value)}>{days.map(day => <option key={day.date} value={day.date}>{day.date === 'Undated' ? day.date : dayLabel(`${day.date}T12:00:00`)}</option>)}</select></label><button type="button" aria-label="Next available date" disabled={activeIndex <= 0} onClick={() => selectDay(days[activeIndex - 1])}><ChevronRight size={19} /></button></div><div className="reader-date-summary"><strong>{activeDay.date === 'Undated' ? activeDay.date : dayLabel(`${activeDay.date}T12:00:00`)}</strong><span>{activeDay.stories.length} {activeDay.stories.length === 1 ? 'story' : 'stories'}</span></div><div className="reader-story-list">{activeDay.stories.map(story => <StoryCard story={story} key={story.id} />)}</div></div> : <div className="reader-empty"><Newspaper /><h2>Nothing in the archive yet</h2><p>Once fresh developments are collected, they’ll be organised here by day.</p></div>}</div>
}

function PageHeading({ kicker, title, description }) { return <div className="reader-page-heading"><p className="reader-kicker">{kicker}</p><h1>{title}</h1><p>{description}</p></div> }

function ReportsTeaser() {
  const query = useQuery({ queryKey: ['reader-reports-teaser'], queryFn: () => api('/public/reader/reports?limit=1'), staleTime: 10 * 60_000, gcTime: 6 * 60 * 60_000 })
  const report = query.data?.reports?.[0]?.reportRevision_report?.[0]
  if (!report) return null
  return <Link to="/reader/reports" className="reader-report-teaser"><span className="reader-report-icon"><FileText size={19} /></span><div><span className="reader-kicker">LATEST INTELLIGENCE REPORT</span><strong>{report.title}</strong><small>{report.executiveSummary || 'Read the full sector briefing and story analysis.'}</small></div><ArrowRight size={19} /></Link>
}

function wrapDiagramText(value, max = 25) {
  const words = String(value || '').split(/\s+/u)
  const lines = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (next.length > max && line) { lines.push(line); line = word }
    else line = next
  }
  if (line) lines.push(line)
  return lines.slice(0, 3)
}

function StoryIllustration({ illustration }) {
  const stages = illustration?.stages || []
  const width = 232
  const gap = 20
  const height = 178
  const illustrationWidth = Math.max(1, stages.length) * (width + gap) - gap + 40
  return <figure className="reader-illustration" style={{ '--illustration-width': `${illustrationWidth}px` }}><figcaption>{illustration?.caption || 'Conceptual illustration based on the captured report.'}</figcaption><svg viewBox={`0 0 ${illustrationWidth} ${height}`} role="img" aria-label={`Illustration: ${stages.map(stage => stage.label).join(', ')}`}>
    <defs><marker id="reader-flow-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#75947a" /></marker></defs>
    {stages.map((stage, index) => {
      const x = 12 + index * (width + gap)
      const labelLines = wrapDiagramText(stage.label, 25)
      const detailLines = wrapDiagramText(stage.detail, 29)
      return <g key={`${stage.label}-${index}`}><rect x={x} y="22" width={width} height="132" rx="9" fill={index === 0 ? '#e9f1e8' : '#f8f8f3'} stroke="#d8e3d6" /><circle cx={x + 22} cy="48" r="12" fill="#326147" /><text x={x + 22} y="52" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">{index + 1}</text>
        {labelLines.map((line, lineIndex) => <text key={`label-${lineIndex}`} x={x + 42} y={47 + lineIndex * 14} fontSize="12" fontWeight="700" fill="#315340">{line}</text>)}
        {detailLines.map((line, lineIndex) => <text key={`detail-${lineIndex}`} x={x + 16} y={94 + lineIndex * 15} fontSize="11" fill="#65776a">{line}</text>)}
        {index < stages.length - 1 && <path d={`M${x + width + 4} 88 L${x + width + gap - 4} 88`} stroke="#75947a" strokeWidth="2" markerEnd="url(#reader-flow-arrow)" />}</g>
    })}
  </svg><ol className="reader-illustration-mobile" aria-label="Illustration steps">{stages.map((stage, index) => <li key={`${stage.label}-mobile-${index}`}><span>{index + 1}</span><div><strong>{stage.label}</strong><p>{stage.detail}</p></div></li>)}</ol></figure>
}

function ReviewSection({ title, items, emptyText, tone = '' }) {
  return <section className={`reader-review-section ${tone}`}><h2>{title}</h2>{items?.length ? <ul>{items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : <p className="reader-review-empty">{emptyText}</p>}</section>
}

function RelatedSourceDetails({ items }) {
  return <section className="reader-review-section reader-related-facts"><h2>Additional context</h2><p className="reader-related-caveat">Context is researched online and should be read alongside the original report. Open the cited sources to verify details.</p>{items?.length ? <ul>{items.map((item, index) => <li key={`${index}-${item.statement}`}><strong>{item.statement}</strong><blockquote>“{item.evidenceExcerpt}”</blockquote></li>)}</ul> : <p className="reader-review-empty">No extra supporting details were found in the available web research.</p>}</section>
}

function researchFailureMessage(code) {
  if (code === 'GROQ_NO_GROQ_SEARCH_CITATIONS') return 'Groq Browser Search did not return source links for this story. Retry, or check Groq API access and model permissions.'
  if (code?.startsWith('GROQ_') && /RESOURCE_EXHAUSTED|RATE_LIMIT|HTTP_429/iu.test(code)) return 'Groq Browser Search is over quota. Check usage and limits in the Groq Console.'
  if (code === 'GROQ_HTTP_400' || code === 'GROQ_HTTP_404') return 'Groq rejected the Browser Search request. Check the configured Groq model and API access.'
  if (code === 'GEMINI_RESOURCE_EXHAUSTED' || code === 'GEMINI_HTTP_429') return 'Gemini Search grounding is over quota or unavailable on this API project. Check its billing status and search quota in Google AI Studio.'
  if (code === 'GEMINI_PERMISSION_DENIED' || code === 'GEMINI_HTTP_403') return 'Gemini denied access to web search. Check the API project and Search grounding access.'
  if (code === 'GEMINI_NO_GROUNDED_SOURCES') return 'Gemini searched but did not return usable source citations for this story.'
  if (code === 'GEMINI_TIMEOUT') return 'The web search took too long. Retry to search again.'
  return 'Online research did not return cited sources. This explanation currently uses the captured story only.'
}

function StoryReview() {
  const { storyId } = useParams()
  const query = useQuery(storyReviewQuery(storyId))
  if (query.isLoading) return <Busy label="Preparing the story review" />
  if (query.isError) return <Failure error={query.error} />
  const { story, review } = query.data
  const explanationWords = (review.detailedBullets || []).join(' ').trim().split(/\s+/u).filter(Boolean).length
  return <div className="reader-page reader-review-page"><Link to="/reader/news" className="reader-back"><ArrowLeft size={16} /> Back to news by date</Link><div className="reader-review-heading"><div><p className="reader-kicker">NEWS REVIEW · {story.categoryLabel}</p><h1>{story.title}</h1><div className="reader-story-meta">{story.source} <i /> {shortDate(story.publishedAt)}</div></div><span className={`reader-score score-${scoreBand(story.relevanceScore)}`}><Sparkles size={14} /> {score(story.relevanceScore)} relevant</span></div>
    <section className="reader-plain-explanation"><span>{review.researchSources?.length ? 'PLAIN LANGUAGE · INDEPENDENT WEB RESEARCH' : 'PLAIN LANGUAGE · CAPTURED STORY ONLY'}</span><p>{review.plainExplanation}</p></section>
    <StoryIllustration illustration={review.illustration} />
    <section className="reader-detailed-explanation"><div><h2>Detailed explanation</h2><span>ABOUT {explanationWords} WORDS</span></div><ul>{review.detailedBullets.map((point, index) => <li key={`${index}-${point}`}><span>{String(index + 1).padStart(2, '0')}</span><p>{point}</p></li>)}</ul>{review.example && <aside className="reader-example"><span>ILLUSTRATIVE EXAMPLE · HYPOTHETICAL</span><p>{review.example}</p></aside>}</section>
    <div className="reader-review-columns"><ReviewSection title="Applications" items={review.applications} emptyText="No specific application was reported or supported by the sources reviewed." /><ReviewSection title="Reported results" items={review.reportedResults} emptyText="The sources reviewed did not confirm a completed result." /><ReviewSection title="What it could mean" items={review.potentialImplications} emptyText="No clear implication could be supported from the sources reviewed." tone="reader-review-implications" /><RelatedSourceDetails items={review.relatedFacts} /></div>
    <section className="reader-review-section reader-online-sources"><h2>Sources used for this explanation</h2>{review.researchSources?.length ? <ul>{review.researchSources.map((source, index) => <li key={`${index}-${source.url}`}><a href={source.url} target="_blank" rel="noreferrer">{source.title || source.url} <ArrowUpRight size={14} /></a></li>)}</ul> : <div><p className="reader-review-empty">{researchFailureMessage(review.researchFailureCode)}{review.researchFailureMessage ? ` Details: ${review.researchFailureMessage}` : ''}</p><button className="reader-button" onClick={() => query.refetch()} disabled={query.isFetching}>{query.isFetching ? 'Searching the web…' : 'Retry online research'}</button></div>}</section>
    <div className="reader-coverage-note"><span>RESEARCH COVERAGE & LIMITS</span><p>{review.coverageNote}</p></div>
    <div className="reader-review-footer"><a href={story.sourceUrl} target="_blank" rel="noreferrer" className="reader-button">Read original story <ArrowUpRight size={16} /></a><UtilityRating story={story} /></div>
  </div>
}

function Reports() {
  const query = useQuery({ queryKey: ['reader-reports-list'], queryFn: () => api('/public/reader/reports?limit=50'), staleTime: 10 * 60_000, gcTime: 6 * 60 * 60_000 })
  if (query.isLoading) return <Busy />
  if (query.isError) return <Failure error={query.error} />
  const reports = query.data?.reports || []
  return <div className="reader-page"><PageHeading kicker="THE BRIEFING ROOM" title="Reports with the full picture." description="Published daily and weekly intelligence snapshots, with their original evidence preserved." />{reports.length ? <div className="reader-report-grid">{reports.map(item => { const revision = item.reportRevision_report?.[0]; if (!revision) return null; return <Link to={`/reader/reports/${revision.id}`} className="reader-report-card" key={revision.id}><div className="reader-report-card-top"><FileText size={20} /><span>{item.type === 'WEEKLY' ? 'WEEKLY REVIEW' : 'DAILY BRIEF'}</span></div><h2>{revision.title}</h2><p>{revision.executiveSummary || 'A source backed review of recent BFSI developments and their financial implications.'}</p><div className="reader-report-card-foot"><span>{shortDate(revision.publishedAt)}</span><span>Read report <ArrowRight size={15} /></span></div></Link> })}</div> : <div className="reader-empty"><FileText /><h2>The first report is on its way</h2><p>Published briefings will appear here.</p></div>}</div>
}

function ReportDetail() {
  const { revisionId } = useParams()
  const query = useQuery({ queryKey: ['reader-report', revisionId], queryFn: () => api(`/public/reader/reports/${encodeURIComponent(revisionId)}`), staleTime: 24 * 60 * 60_000, gcTime: 7 * 24 * 60 * 60_000 })
  const [downloading, setDownloading] = useState(false)
  if (query.isLoading) return <Busy />
  if (query.isError) return <Failure error={query.error} />
  const report = query.data?.report
  const sections = report?.content?.sections || {}
  const entries = Object.entries(sections).flatMap(([section, items]) => (Array.isArray(items) ? items : []).map(item => ({ ...item, section })))
  const download = async () => { setDownloading(true); try { const data = await api(`/public/reader/reports/${encodeURIComponent(revisionId)}/pdf`); const binary = Uint8Array.from(atob(data.base64), char => char.charCodeAt(0)); const url = URL.createObjectURL(new Blob([binary], { type: data.contentType })); const link = document.createElement('a'); link.href = url; link.download = data.filename; link.click(); URL.revokeObjectURL(url) } finally { setDownloading(false) } }
  return <div className="reader-page reader-report-detail"><Link to="/reader/reports" className="reader-back"><ArrowLeft size={16} /> All reports</Link><div className="reader-report-detail-head"><div><p className="reader-kicker">PUBLISHED INTELLIGENCE · REVISION {report.revisionNumber}</p><h1>{report.title}</h1><p>{shortDate(report.report?.periodStart)} — {shortDate(report.report?.periodEnd)}</p></div><button className="reader-button" onClick={download} disabled={downloading}><ArrowDownToLine size={16} />{downloading ? 'Preparing PDF…' : 'Download PDF'}</button></div><div className="reader-report-summary"><span>EXECUTIVE SUMMARY</span><p>{report.executiveSummary}</p></div>{report.content?.analysis && <StoryAnalysis story={{ analystAnalysis: report.content.analysis }} featured />}{entries.map((entry, index) => <article className="reader-report-entry" key={`${entry.developmentId || entry.articleId}-${index}`}><div className="reader-report-entry-heading"><span>{String(entry.section).replace(/([A-Z])/g, ' $1').replaceAll('-', ' ')}</span><span>{score(entry.score)}</span></div><h2>{entry.title}</h2>{entry.summary && <p>{entry.summary}</p>}<StoryAnalysis story={{ analystAnalysis: entry.analystAnalysis, description: entry.summary }} /><a className="reader-source-link" href={entry.url} target="_blank" rel="noreferrer">{entry.publisher || 'Open source'} <ArrowUpRight size={15} /></a></article>)}</div>
}

function Feedback() {
  const [form, setForm] = useState({ title: '', url: '', content: '', whyItMatters: '' })
  const [sent, setSent] = useState(false)
  const queryClient = useQueryClient()
  const mutation = useMutation({ mutationFn: () => api('/public/reader/feedback', { method: 'POST', body: { ...form, readerId: readerId() } }), onSuccess: () => { setSent(true); setForm({ title: '', url: '', content: '', whyItMatters: '' }); void queryClient.invalidateQueries({ queryKey: ['reader-feed-today'] }); void queryClient.invalidateQueries({ queryKey: ['reader-archive'] }) } })
  const update = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }))
  return <div className="reader-page"><PageHeading kicker="YOUR SIGNAL MATTERS" title="What should we be watching?" description="Send a news item or tell us which development matters to your work. Your suggestions help shape future coverage." /><div className="reader-feedback-layout"><div className="reader-feedback-note"><MessageSquareText size={23} /><h2>Help sharpen the coverage.</h2><p>Paste a story, share a source link, and explain why it matters to you. We’ll use reader suggestions to guide future coverage and sector relevance.</p><div><Sparkles size={15} /> Your submission is reviewed as a coverage suggestion, not published automatically.</div></div><form className="reader-feedback-form" onSubmit={event => { event.preventDefault(); mutation.mutate() }}><label>Story headline<input name="title" value={form.title} onChange={update} minLength="3" maxLength="240" required placeholder="What happened?" /></label><label>Source link <span>optional</span><input type="url" name="url" value={form.url} onChange={update} placeholder="https://…" /></label><label>Paste the news or relevant excerpt<textarea name="content" value={form.content} onChange={update} minLength="20" maxLength="8000" required rows="7" placeholder="Paste the story or the specific part we should know about…" /></label><label>Why is this important to you?<textarea name="whyItMatters" value={form.whyItMatters} onChange={update} minLength="5" maxLength="2000" required rows="3" placeholder="For example: it could affect bank funding costs or insurance distribution." /></label>{sent && <div className="reader-success"><ShieldCheck size={17} /> Thank you. Your suggestion has been received.</div>}{mutation.isError && <div className="reader-inline-error">Could not send your suggestion. Please try again.</div>}<button className="reader-button reader-submit" disabled={mutation.isPending}>{mutation.isPending ? 'Sending…' : 'Send suggestion'} <ArrowRight size={16} /></button></form></div></div>
}

export function ReaderApp() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined
    let cancelled = false
    navigator.serviceWorker.register('/reader-sw.js', { scope: '/reader/' }).catch(error => {
      if (!cancelled) console.warn('First Cup app caching is unavailable:', error)
    })
    return () => { cancelled = true }
  }, [])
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
  useEffect(() => {
    const previousTitle = document.title
    const currentIcon = document.querySelector('link[rel="icon"]')
    const previousIcon = currentIcon?.getAttribute('href')
    const icon = currentIcon || document.createElement('link')
    document.title = 'First Cup · BFSI News'
    icon.rel = 'icon'
    icon.type = 'image/svg+xml'
    icon.href = '/first-cup-mark.svg'
    if (!currentIcon) document.head.append(icon)
    return () => {
      document.title = previousTitle
      if (previousIcon) icon.href = previousIcon
      else icon.remove()
    }
  }, [])
  return <Shell><Routes><Route index element={<Dashboard />} /><Route path="news" element={<Archive />} /><Route path="news/:storyId" element={<StoryReview />} /><Route path="reports" element={<Reports />} /><Route path="reports/:revisionId" element={<ReportDetail />} /><Route path="feedback" element={<Feedback />} /><Route path="*" element={<Dashboard />} /></Routes></Shell>
}
