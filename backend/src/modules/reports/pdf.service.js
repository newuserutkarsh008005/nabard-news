import PDFDocument from 'pdfkit'
import { createHash } from 'node:crypto'

const PAGE = { width: 595.28, height: 841.89, margin: 48, bottom: 50 }
const C = {
  ink: '#142B45', navy: '#163B5C', teal: '#167C80', gold: '#9B742E',
  body: '#31465A', muted: '#687B8C', faint: '#E1E8ED', paper: '#FFFFFF',
  wash: '#F3F7F8', paleTeal: '#EAF4F2', paleGold: '#F7F3E9'
}
const clean = value => String(value ?? '').replace(/₹\s*/gu, 'INR ').replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim()
const sectionLabels = {
  regulatory: 'Regulatory updates', banking: 'Banking', markets: 'Markets',
  insuranceFintech: 'Insurance and fintech', economy: 'Economy'
}

function safeLink(value) {
  try {
    const url = new URL(String(value))
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null
  } catch { return null }
}

function displayDate(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(date)
}

// Older published snapshots stored these placeholders as analysis.
function hasReportAnalysis(analysis) {
  return analysis && !analysis.limitations?.some(note =>
    /^(Deterministic fallback used|AI report analysis was not configured|No per-story AI analysis|No additional assessment is available for this source|Assessment is limited to the source material captured for this period)/u.test(note))
}

function makeLayout(document) {
  const width = PAGE.width - PAGE.margin * 2
  const bodyBottom = PAGE.height - PAGE.bottom

  const drawRunningHeader = () => {
    document.save()
    document.font('Helvetica-Bold').fontSize(8).fillColor(C.navy).text('FIRST CUP  /  NEWS INTELLIGENCE', PAGE.margin, 28, { characterSpacing: 0.8, lineBreak: false })
    document.font('Helvetica').fontSize(8).fillColor(C.muted).text('INDIA BFSI', PAGE.width - PAGE.margin - 70, 28, { width: 70, align: 'right', lineBreak: false })
    document.moveTo(PAGE.margin, 44).lineTo(PAGE.width - PAGE.margin, 44).lineWidth(0.6).strokeColor(C.faint).stroke()
    document.restore()
    document.y = 58
  }

  const ensure = height => {
    if (document.y + height > bodyBottom) document.addPage()
  }

  const text = (value, options = {}) => {
    const valueText = clean(value)
    if (!valueText) return 0
    const { font = 'Helvetica', fontSize = 9.5, color = C.body, lineGap = 2, width: textWidth = width, x = PAGE.margin, gap = 0, ...rest } = options
    document.font(font).fontSize(fontSize)
    const height = document.heightOfString(valueText, { width: textWidth, lineGap, ...rest })
    ensure(height + gap)
    const y = document.y + gap
    document.fillColor(color).text(valueText, x, y, { width: textWidth, lineGap, ...rest })
    document.y = y + height
    return height
  }

  const label = (value, options = {}) => text(String(value).toUpperCase(), {
    font: 'Helvetica-Bold', fontSize: 7.2, color: options.color ?? C.teal,
    characterSpacing: 1.15, lineGap: 0, gap: options.gap ?? 0, width: options.width ?? width,
    x: options.x ?? PAGE.margin, lineBreak: false
  })

  const heading = (value, options = {}) => {
    ensure(48)
    const y = document.y + (options.gap ?? 14)
    document.y = y
    document.font('Helvetica-Bold').fontSize(options.fontSize ?? 13).fillColor(C.navy).text(clean(value), PAGE.margin, y, { width })
    document.y += 5
    document.moveTo(PAGE.margin, document.y).lineTo(PAGE.width - PAGE.margin, document.y).lineWidth(0.7).strokeColor(C.faint).stroke()
    document.y += 9
  }

  const paragraph = (value, options = {}) => text(value, { font: options.font ?? 'Helvetica', fontSize: options.fontSize ?? 9.3, color: options.color ?? C.body, lineGap: options.lineGap ?? 3, gap: options.gap ?? 4, width: options.width ?? width, x: options.x ?? PAGE.margin })

  const bullet = (value, options = {}) => {
    const x = options.x ?? PAGE.margin + 10
    const bulletWidth = width - (x - PAGE.margin)
    document.font('Helvetica').fontSize(options.fontSize ?? 9)
    ensure(document.heightOfString(clean(value), { width: bulletWidth - 11, lineGap: 2.5 }) + 1)
    document.save().fillColor(options.dotColor ?? C.teal).circle(x + 2, document.y + 8, 2).fill().restore()
    return text(value, { font: 'Helvetica', fontSize: options.fontSize ?? 9, color: options.color ?? C.body, lineGap: 2.5, gap: 1, x: x + 11, width: bulletWidth - 11 })
  }

  const drawPageOneHeader = revision => {
    const top = 43
    document.save()
    document.roundedRect(PAGE.margin, top, 34, 34, 8).fill(C.navy)
    document.font('Helvetica-Bold').fontSize(17).fillColor('#FFFFFF').text('F', PAGE.margin, top + 7, { width: 34, align: 'center', lineBreak: false })
    document.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text('FIRST CUP', PAGE.margin + 46, top + 2, { characterSpacing: 1.1, lineBreak: false })
    document.font('Helvetica').fontSize(7).fillColor(C.muted).text('NEWS INTELLIGENCE  ·  INDIA BFSI', PAGE.margin + 46, top + 17, { characterSpacing: 0.65, lineBreak: false })
    document.font('Helvetica-Bold').fontSize(7.5).fillColor(C.teal).text(`${revision.report?.type === 'WEEKLY' ? 'WEEKLY' : 'DAILY'} BRIEF`, PAGE.width - PAGE.margin - 150, top + 2, { width: 150, align: 'right', characterSpacing: 0.8, lineBreak: false })
    document.font('Helvetica').fontSize(8).fillColor(C.muted).text(`EDITION ${revision.revisionNumber ?? '—'}`, PAGE.width - PAGE.margin - 150, top + 18, { width: 150, align: 'right', lineBreak: false })
    document.moveTo(PAGE.margin, 91).lineTo(PAGE.width - PAGE.margin, 91).lineWidth(2).strokeColor(C.teal).stroke()
    document.restore()
    document.y = 111
  }

  const stat = (x, y, cardWidth, title, value, accent) => {
    document.save()
    document.roundedRect(x, y, cardWidth, 57, 6).fill(C.wash)
    document.rect(x, y, 3, 57).fill(accent)
    document.font('Helvetica-Bold').fontSize(17).fillColor(C.ink).text(String(value), x + 12, y + 8, { lineBreak: false })
    document.font('Helvetica').fontSize(7).fillColor(C.muted).text(title.toUpperCase(), x + 12, y + 34, { width: cardWidth - 20, characterSpacing: 0.65, lineBreak: false })
    document.restore()
  }

  const explanationFlow = (reported, supported) => {
    if (!clean(reported) || !clean(supported)) return
    const cardWidth = (width - 18) / 2
    const items = [['SOURCE REPORT', reported], ['SUPPORTED DETAIL', supported]]
    document.font('Helvetica').fontSize(8)
    const cardHeight = Math.max(57, ...items.map(([, detail]) =>
      document.heightOfString(clean(detail), { width: cardWidth - 22, lineGap: 2 }) + 30))
    ensure(cardHeight + 16)
    const top = document.y + 7
    for (const [index, [title, detail]] of items.entries()) {
      const x = PAGE.margin + index * (cardWidth + 18)
      document.save().roundedRect(x, top, cardWidth, cardHeight, 4).fill(C.wash).restore()
      document.font('Helvetica-Bold').fontSize(7).fillColor(C.teal).text(title, x + 11, top + 9, { width: cardWidth - 22, lineBreak: false })
      document.font('Helvetica').fontSize(8).fillColor(C.body).text(clean(detail), x + 11, top + 24, { width: cardWidth - 22, lineGap: 2 })
    }
    document.y = top + cardHeight + 9
  }

  const analystPanel = (analysis, title = 'Report overview') => {
    if (!hasReportAnalysis(analysis)) return
    const inset = 14
    const innerWidth = width - inset * 2
    label(title, { gap: 2 })
    for (const [name, value] of [['Sector context', analysis.technicalAnalysis], ['Financial context', analysis.financialAnalysis]]) {
      if (!clean(value)) continue
      text(name, { font: 'Helvetica-Bold', fontSize: 8, color: C.navy, gap: 8, lineGap: 0 })
      paragraph(value, { fontSize: 9, gap: 3, width: width })
    }
    if (analysis.keySignals?.length) {
      text('Key signals', { font: 'Helvetica-Bold', fontSize: 8, color: C.navy, gap: 8, lineGap: 0 })
      for (const signal of analysis.keySignals) bullet(signal, { fontSize: 8.6 })
    }
    if (analysis.limitations?.length) {
      paragraph(`Coverage limits  ·  ${analysis.limitations.map(clean).join(' ')}`, { fontSize: 7.5, color: C.muted, gap: 7, width: innerWidth, x: PAGE.margin + inset })
    }
    document.y += 8
  }

  const story = entry => {
    const analysis = entry.analystAnalysis
    const storyTexts = [entry.title, entry.summary, ...(analysis?.explanationPoints ?? []),
      ...(hasReportAnalysis(analysis) ? [analysis.technicalAnalysis, analysis.financialAnalysis, ...(analysis.keySignals ?? []), ...(analysis.limitations ?? [])] : []),
      ...(analysis?.reportedResults ?? []), ...(analysis?.potentialImplications ?? []),
      ...(entry.facts ?? []).map(fact => fact.statement)]
    document.font('Helvetica').fontSize(8.5)
    const storyHeight = 145 + storyTexts.reduce((total, value) => total +
      (clean(value) ? document.heightOfString(clean(value), { width: width - 36, lineGap: 2 }) + 5 : 0), 0)
    ensure(Math.min(storyHeight, bodyBottom - 58))
    const startY = document.y
    const scoreValue = entry.score === null || entry.score === undefined || entry.score === '' ? NaN : Number(entry.score)
    const score = Number.isFinite(scoreValue) ? `${Math.round(scoreValue)} / 100` : null
    label([entry.publisher, displayDate(entry.publishedAt)].filter(Boolean).join('  ·  '), { color: C.muted, gap: 1, width: width - 120 })
    if (score) {
      const nextY = document.y
      document.font('Helvetica-Bold').fontSize(7).fillColor(C.gold).text(`RELEVANCE  ${score}`, PAGE.width - PAGE.margin - 100, startY, { width: 100, align: 'right', characterSpacing: 0.4, lineBreak: false })
      document.y = nextY
    }
    text(entry.title, { font: 'Helvetica-Bold', fontSize: 12, color: C.ink, gap: 7, lineGap: 2, width })
    const explanationPoints = entry.analystAnalysis?.explanationPoints?.length
      ? entry.analystAnalysis.explanationPoints : entry.summary ? [entry.summary] : entry.analystAnalysis?.keySignals ?? []
    if (explanationPoints.length) {
      text('In brief', { font: 'Helvetica-Bold', fontSize: 8, color: C.navy, gap: 7 })
      for (const point of explanationPoints) bullet(point, { fontSize: 8.6 })
    }
    const url = safeLink(entry.url ?? entry.article?.url)
    if (url) {
      const sourceLabel = clean(entry.publisher ?? entry.article?.publisher) || 'Source document'
      text(`${sourceLabel}   ·   View source`, { font: 'Helvetica-Bold', fontSize: 7.5, color: C.teal, gap: 5, lineBreak: false, link: url, underline: false })
    }
    const analyst = entry.analystAnalysis
    explanationFlow(entry.summary || entry.title, entry.facts?.[0]?.statement || analyst?.keySignals?.[0])
    if (hasReportAnalysis(analyst)) {
      const boxWidth = width - 12
      label('Analysis', { color: C.teal, gap: 6, x: PAGE.margin + 18, width: boxWidth - 28 })
      for (const [name, value] of [['Sector context', analyst.technicalAnalysis], ['Financial context', analyst.financialAnalysis]]) {
        if (!clean(value)) continue
        text(name, { font: 'Helvetica-Bold', fontSize: 7.2, color: C.navy, gap: 5, lineGap: 0, x: PAGE.margin + 18, width: boxWidth - 28 })
        text(value, { font: 'Helvetica', fontSize: 8.2, color: C.body, lineGap: 2.5, gap: 2, x: PAGE.margin + 18, width: boxWidth - 28 })
      }
      if (analyst.keySignals?.length) {
        text('Key signals', { font: 'Helvetica-Bold', fontSize: 7.2, color: C.navy, gap: 5, x: PAGE.margin + 18, width: boxWidth - 28 })
        for (const signal of analyst.keySignals) bullet(signal, { fontSize: 8, x: PAGE.margin + 18 })
      }
      if (analyst.limitations?.length) text(`Coverage limits  ·  ${analyst.limitations.map(clean).join(' ')}`, { font: 'Helvetica', fontSize: 7.2, color: C.muted, lineGap: 2, gap: 5, x: PAGE.margin + 18, width: boxWidth - 28 })

    }
    if (analyst?.reportedResults?.length) {
      text('Reported results', { font: 'Helvetica-Bold', fontSize: 8, color: C.navy, gap: 8 })
      for (const result of analyst.reportedResults) bullet(result, { fontSize: 8.3 })
    }
    if (analyst?.potentialImplications?.length) {
      text('What it could mean', { font: 'Helvetica-Bold', fontSize: 8, color: C.navy, gap: 8 })
      for (const implication of analyst.potentialImplications) bullet(implication, { fontSize: 8.3, dotColor: C.gold })
    }
    if (entry.facts?.length) {
      text('Verified facts', { font: 'Helvetica-Bold', fontSize: 7.2, color: C.navy, gap: 8, lineGap: 0 })
      for (const fact of entry.facts) {
        const amount = fact.numericValue === null || fact.numericValue === undefined ? '' : ` (${clean(fact.numericValue)}${fact.unit ? ` ${clean(fact.unit)}` : ''})`
        bullet(`${fact.statement}${amount}`, { fontSize: 8.1, dotColor: C.gold })
        const evidenceUrl = safeLink(fact.citations?.[0])
        if (evidenceUrl) text('View evidence', { font: 'Helvetica-Bold', fontSize: 7, color: C.teal, gap: 1, x: PAGE.margin + 21, width: width - 30, lineBreak: false, link: evidenceUrl, underline: false })
      }
    }
    if (entry.regulatory?.length) {
      for (const item of entry.regulatory) {
        const effectiveDate = displayDate(item.effectiveDate)
        const line = [item.authority, item.status, effectiveDate ? `Effective ${effectiveDate}` : null].filter(Boolean).join('  ·  ')
        if (line) text(line, { font: 'Helvetica', fontSize: 7.5, color: C.muted, gap: 5 })
      }
    }
    ensure(22)
    document.y += 11
    document.moveTo(PAGE.margin, document.y).lineTo(PAGE.width - PAGE.margin, document.y).lineWidth(0.55).strokeColor(C.faint).stroke()
    document.y += 10
  }

  return { width, bodyBottom, ensure, text, label, heading, paragraph, bullet, drawRunningHeader, drawPageOneHeader, stat, analystPanel, story }
}

export function pdfService() {
  return {
    render(revision) {
      if (!revision || revision.status !== 'READY' && revision.status !== 'PUBLISHED') throw new TypeError('Only a ready report revision can be rendered')
      const chunks = []
      const document = new PDFDocument({
        autoFirstPage: true, bufferPages: true, margin: PAGE.margin, size: 'A4',
        info: { Title: clean(revision.title), Subject: 'First Cup India BFSI News Brief', Author: 'First Cup News Intelligence', Creator: 'First Cup News Intelligence' }
      })
      document.on('data', chunk => chunks.push(chunk))
      const content = revision.content && typeof revision.content === 'object' ? revision.content : {}
      const layout = makeLayout(document)
      document.on('pageAdded', () => layout.drawRunningHeader())

      return new Promise((resolve, reject) => {
        document.on('error', reject)
        document.on('end', () => {
          const buffer = Buffer.concat(chunks)
          const period = content.period
          const edition = [period?.type, period?.periodStart, period?.periodEnd !== period?.periodStart && period?.periodEnd]
            .filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9-]/g, '')
          const filename = `first-cup-${edition || 'report'}-rev-${revision.revisionNumber}.pdf`
          resolve({ buffer, filename, contentType: 'application/pdf', sha256: createHash('sha256').update(buffer).digest('hex') })
        })

        layout.drawPageOneHeader(revision)
        const title = revision.report?.type === 'WEEKLY' ? 'Weekly BFSI Intelligence'
          : revision.report?.type === 'DAILY' ? 'Daily BFSI Intelligence' : clean(revision.title)
        document.font('Helvetica-Bold').fontSize(23).fillColor(C.ink).text(title, PAGE.margin, document.y, { width: layout.width, lineGap: 2 })
        document.moveDown(0.25)
        const startDate = displayDate(content.period?.periodStart)
        const endDate = displayDate(content.period?.periodEnd)
        const reportingWindow = startDate && endDate && startDate !== endDate ? `${startDate} – ${endDate}` : startDate || endDate
        layout.label(`${revision.report?.type ?? 'BFSI'} BRIEF${reportingWindow ? `  ·  ${reportingWindow}` : ''}`, { color: C.gold, gap: 5 })

        const sections = content.sections && typeof content.sections === 'object' ? content.sections : {}
        const entries = Object.values(sections).flatMap(value => Array.isArray(value) ? value : [])
        const verifiedCount = entries.reduce((sum, entry) => sum + (Array.isArray(entry.facts) ? entry.facts.length : 0), 0)
        const gap = 8
        const cardWidth = (layout.width - gap * 3) / 4
        layout.ensure(82)
        const actualStatsY = document.y + 13
        layout.stat(PAGE.margin, actualStatsY, cardWidth, 'Developments', content.developmentCount ?? entries.length, C.teal)
        layout.stat(PAGE.margin + cardWidth + gap, actualStatsY, cardWidth, 'Source articles', content.articleCount ?? entries.length, C.navy)
        layout.stat(PAGE.margin + (cardWidth + gap) * 2, actualStatsY, cardWidth, 'Verified facts', verifiedCount, C.gold)
        layout.stat(PAGE.margin + (cardWidth + gap) * 3, actualStatsY, cardWidth, 'Regulatory', (sections.regulatory ?? []).length, '#6B6291')
        document.y = actualStatsY + 70

        const executiveSummary = clean(revision.executiveSummary)
        if (executiveSummary) {
          layout.label('Executive summary', { color: C.gold, gap: 7 })
          layout.paragraph(executiveSummary, { fontSize: 10, color: C.ink, gap: 2, lineGap: 3.5 })
          document.save().moveTo(PAGE.margin, document.y + 5).lineTo(PAGE.width - PAGE.margin, document.y + 5).lineWidth(0.8).strokeColor('#E8DFC8').stroke().restore()
          document.y += 10
        }

        layout.analystPanel(content.analysis)

        const order = Object.keys(sectionLabels)
        for (const sectionKey of order) {
          const sectionEntries = sections[sectionKey]
          if (!Array.isArray(sectionEntries) || !sectionEntries.length) continue
          layout.heading(sectionLabels[sectionKey], { gap: 16, fontSize: 13 })
          for (const entry of sectionEntries) layout.story(entry)
        }

        if (!entries.length) {
          layout.heading('No qualifying developments', { gap: 18 })
          layout.paragraph('No developments met the report selection criteria for this coverage window.', { fontSize: 10 })
        }

        const range = document.bufferedPageRange()
        for (let page = range.start; page < range.start + range.count; page++) {
          document.switchToPage(page)
          const pageNo = page - range.start + 1
          document.save()
          const bottom = document.page.margins.bottom
          document.page.margins.bottom = 0
          document.moveTo(PAGE.margin, PAGE.height - 36).lineTo(PAGE.width - PAGE.margin, PAGE.height - 36).lineWidth(0.6).strokeColor(C.faint).stroke()
          document.font('Helvetica').fontSize(7).fillColor(C.muted).text('Prepared from the sources listed in this brief', PAGE.margin, PAGE.height - 27, { lineBreak: false })
          document.font('Helvetica-Bold').fontSize(7).fillColor(C.navy).text(`FIRST CUP  ·  ${pageNo} / ${range.count}`, PAGE.width - PAGE.margin - 150, PAGE.height - 27, { width: 150, align: 'right', characterSpacing: 0.35, lineBreak: false })
          document.page.margins.bottom = bottom
          document.restore()
        }
        document.end()
      })
    }
  }
}
