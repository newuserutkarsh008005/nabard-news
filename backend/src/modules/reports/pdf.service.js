import PDFDocument from 'pdfkit'
import { createHash } from 'node:crypto'

const PAGE = { width: 595.28, height: 841.89, margin: 48, bottom: 50 }
const C = {
  ink: '#142B45', navy: '#163B5C', teal: '#167C80', gold: '#B58A3A',
  body: '#31465A', muted: '#687B8C', faint: '#E1E8ED', paper: '#FFFFFF',
  wash: '#F3F7F8', paleTeal: '#EAF4F2', paleGold: '#F7F3E9'
}
const clean = value => String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim()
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

function makeLayout(document) {
  const width = PAGE.width - PAGE.margin * 2
  const bodyBottom = PAGE.height - PAGE.bottom

  const drawRunningHeader = () => {
    document.save()
    document.font('Helvetica-Bold').fontSize(8).fillColor(C.navy).text('LEDGERLINE  /  BFSI INTELLIGENCE', PAGE.margin, 28, { characterSpacing: 0.8, lineBreak: false })
    document.font('Helvetica').fontSize(8).fillColor(C.muted).text('INDIA', PAGE.width - PAGE.margin - 70, 28, { width: 70, align: 'right', lineBreak: false })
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
    document.y += gap
    document.fillColor(color).text(valueText, x, document.y, { width: textWidth, lineGap, ...rest })
    return height
  }

  const label = (value, options = {}) => text(String(value).toUpperCase(), {
    font: 'Helvetica-Bold', fontSize: 7.2, color: options.color ?? C.teal,
    characterSpacing: 1.15, lineGap: 0, gap: options.gap ?? 0, width: options.width ?? width,
    x: options.x ?? PAGE.margin, lineBreak: false
  })

  const heading = (value, options = {}) => {
    ensure(32)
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
    document.save().fillColor(options.dotColor ?? C.teal).circle(x + 2, document.y + 7, 2).fill().restore()
    return text(value, { font: 'Helvetica', fontSize: options.fontSize ?? 9, color: options.color ?? C.body, lineGap: 2.5, gap: 1, x: x + 11, width: bulletWidth - 11 })
  }

  const drawPageOneHeader = revision => {
    const top = 43
    document.save()
    document.roundedRect(PAGE.margin, top, 34, 34, 8).fill(C.navy)
    document.font('Helvetica-Bold').fontSize(17).fillColor('#FFFFFF').text('L', PAGE.margin, top + 7, { width: 34, align: 'center', lineBreak: false })
    document.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text('LEDGERLINE', PAGE.margin + 46, top + 2, { characterSpacing: 1.1, lineBreak: false })
    document.font('Helvetica').fontSize(7).fillColor(C.muted).text('INTELLIGENCE  ·  INDIA BFSI', PAGE.margin + 46, top + 17, { characterSpacing: 0.65, lineBreak: false })
    document.font('Helvetica-Bold').fontSize(7.5).fillColor(C.teal).text(`${revision.report?.type === 'WEEKLY' ? 'WEEKLY' : 'DAILY'} INTELLIGENCE`, PAGE.width - PAGE.margin - 150, top + 2, { width: 150, align: 'right', characterSpacing: 0.8, lineBreak: false })
    document.font('Helvetica').fontSize(8).fillColor(C.muted).text(`REVISION ${revision.revisionNumber ?? '—'}`, PAGE.width - PAGE.margin - 150, top + 18, { width: 150, align: 'right', lineBreak: false })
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

  const analystPanel = (analysis, title = 'Analyst brief') => {
    if (!analysis) return
    const startY = document.y + 4
    const inset = 14
    const innerWidth = width - inset * 2
    label(title, { gap: 2 })
    for (const [name, value] of [['Technical and sector analysis', analysis.technicalAnalysis], ['Financial analysis', analysis.financialAnalysis]]) {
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
    const panelHeight = Math.max(58, document.y - startY + 12)
    document.save()
    document.roundedRect(PAGE.margin, startY - 5, width, panelHeight, 7).fillAndStroke(C.wash, C.faint)
    document.rect(PAGE.margin, startY + 3, 3, Math.max(26, panelHeight - 16)).fill(C.teal)
    document.restore()
    // The panel background is painted after text so preserve the laid-out cursor.
    document.y += 4
  }

  const story = entry => {
    const startY = document.y
    const score = Number.isFinite(Number(entry.score)) ? `${Math.round(Number(entry.score))} / 100` : null
    label([entry.publisher, entry.publishedAt ? new Date(entry.publishedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : null].filter(Boolean).join('  ·  '), { color: C.muted, gap: 1 })
    if (score) document.font('Helvetica-Bold').fontSize(7).fillColor(C.gold).text(`RELEVANCE  ${score}`, PAGE.width - PAGE.margin - 100, startY, { width: 100, align: 'right', characterSpacing: 0.4, lineBreak: false })
    text(entry.title, { font: 'Helvetica-Bold', fontSize: 12, color: C.ink, gap: 7, lineGap: 2, width })
    if (entry.summary) paragraph(entry.summary, { fontSize: 9.1, color: C.body, gap: 4 })
    const url = safeLink(entry.url ?? entry.article?.url)
    if (url) {
      const sourceLabel = clean(entry.publisher ?? entry.article?.publisher) || 'Source document'
      text(`${sourceLabel}   ·   Open source ↗`, { font: 'Helvetica-Bold', fontSize: 7.5, color: C.teal, gap: 5, lineBreak: false, link: url, underline: false })
    }
    const analyst = entry.analystAnalysis
    if (analyst) {
      const boxTop = document.y + 8
      const pad = 10
      const boxWidth = width - 12
      label('Story analyst view', { color: C.teal, gap: 6, x: PAGE.margin + 18, width: boxWidth - 28 })
      for (const [name, value] of [['Technical and sector analysis', analyst.technicalAnalysis], ['Financial analysis', analyst.financialAnalysis]]) {
        if (!clean(value)) continue
        text(name, { font: 'Helvetica-Bold', fontSize: 7.2, color: C.navy, gap: 5, lineGap: 0, x: PAGE.margin + 18, width: boxWidth - 28 })
        text(value, { font: 'Helvetica', fontSize: 8.2, color: C.body, lineGap: 2.5, gap: 2, x: PAGE.margin + 18, width: boxWidth - 28 })
      }
      if (analyst.keySignals?.length) {
        text('Key signals', { font: 'Helvetica-Bold', fontSize: 7.2, color: C.navy, gap: 5, x: PAGE.margin + 18, width: boxWidth - 28 })
        for (const signal of analyst.keySignals) text(`•  ${signal}`, { font: 'Helvetica', fontSize: 8, color: C.body, lineGap: 2, gap: 1, x: PAGE.margin + 18, width: boxWidth - 28 })
      }
      if (analyst.limitations?.length) text(`Coverage limits  ·  ${analyst.limitations.map(clean).join(' ')}`, { font: 'Helvetica', fontSize: 7.2, color: C.muted, lineGap: 2, gap: 5, x: PAGE.margin + 18, width: boxWidth - 28 })
      const boxHeight = document.y - boxTop + pad
      document.save().roundedRect(PAGE.margin + 6, boxTop, boxWidth, boxHeight, 5).fillAndStroke(C.paleTeal, '#D6E8E5').restore()
      document.rect(PAGE.margin + 6, boxTop + 8, 2, Math.max(18, boxHeight - 16)).fill(C.teal)
    }
    if (entry.facts?.length) {
      text('Verified facts', { font: 'Helvetica-Bold', fontSize: 7.2, color: C.navy, gap: 8, lineGap: 0 })
      for (const fact of entry.facts) {
        const amount = fact.numericValue === null || fact.numericValue === undefined ? '' : ` (${clean(fact.numericValue)}${fact.unit ? ` ${clean(fact.unit)}` : ''})`
        bullet(`${fact.statement}${amount}`, { fontSize: 8.1, dotColor: C.gold })
      }
    }
    if (entry.regulatory?.length) {
      for (const item of entry.regulatory) {
        const line = [item.authority, item.status, item.effectiveDate ? `Effective ${new Date(item.effectiveDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}` : null].filter(Boolean).join('  ·  ')
        if (line) text(line, { font: 'Helvetica', fontSize: 7.5, color: C.muted, gap: 5 })
      }
    }
    const used = document.y - startY
    document.y += 11
    ensure(1)
    document.moveTo(PAGE.margin, document.y).lineTo(PAGE.width - PAGE.margin, document.y).lineWidth(0.55).strokeColor(C.faint).stroke()
    document.y += Math.min(12, Math.max(7, used * 0.035))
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
        info: { Title: clean(revision.title), Subject: 'BFSI Intelligence Report', Author: 'Ledgerline Intelligence', Creator: 'Ledgerline Intelligence' }
      })
      document.on('data', chunk => chunks.push(chunk))
      const content = revision.content && typeof revision.content === 'object' ? revision.content : {}
      const layout = makeLayout(document)
      let firstPage = true
      document.on('pageAdded', () => {
        if (firstPage) { firstPage = false; return }
        layout.drawRunningHeader()
      })

      return new Promise((resolve, reject) => {
        document.on('error', reject)
        document.on('end', () => {
          const buffer = Buffer.concat(chunks)
          resolve({ buffer, contentType: 'application/pdf', sha256: createHash('sha256').update(buffer).digest('hex') })
        })

        layout.drawPageOneHeader(revision)
        document.font('Helvetica-Bold').fontSize(23).fillColor(C.ink).text(clean(revision.title), PAGE.margin, document.y, { width: layout.width, lineGap: 2 })
        document.moveDown(0.45)
        layout.label(`${revision.report?.type ?? 'BFSI'} REPORT  ·  ${content.period?.periodStart ?? ''}${content.period?.periodEnd && content.period.periodEnd !== content.period.periodStart ? ` — ${content.period.periodEnd}` : ''}`, { color: C.gold, gap: 5 })

        const sections = content.sections && typeof content.sections === 'object' ? content.sections : {}
        const entries = Object.values(sections).flatMap(value => Array.isArray(value) ? value : [])
        const verifiedCount = entries.reduce((sum, entry) => sum + (Array.isArray(entry.facts) ? entry.facts.length : 0), 0)
        const statsY = document.y + 15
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
          const boxTop = document.y + 4
          layout.label('Executive summary', { gap: 7 })
          layout.paragraph(executiveSummary, { fontSize: 10, color: C.ink, gap: 2, lineGap: 3.5 })
          const boxHeight = document.y - boxTop + 12
          document.save().roundedRect(PAGE.margin, boxTop - 4, layout.width, boxHeight, 6).fillAndStroke(C.paleGold, '#E8DFC8').restore()
          document.rect(PAGE.margin, boxTop + 3, 3, Math.max(20, boxHeight - 14)).fill(C.gold)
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
          document.moveTo(PAGE.margin, PAGE.height - 36).lineTo(PAGE.width - PAGE.margin, PAGE.height - 36).lineWidth(0.6).strokeColor(C.faint).stroke()
          document.font('Helvetica').fontSize(7).fillColor(C.muted).text('Source-backed intelligence for better decisions', PAGE.margin, PAGE.height - 27, { lineBreak: false })
          document.font('Helvetica-Bold').fontSize(7).fillColor(C.navy).text(`CONFIDENTIAL  ·  ${pageNo} / ${range.count}`, PAGE.width - PAGE.margin - 150, PAGE.height - 27, { width: 150, align: 'right', characterSpacing: 0.35, lineBreak: false })
          document.restore()
        }
        document.end()
      })
    }
  }
}
