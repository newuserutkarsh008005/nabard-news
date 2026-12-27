import { expect, it } from 'vitest'
import { pdfService } from '../../src/modules/reports/pdf.service.js'

it('renders an immutable report snapshot to a valid PDF buffer and digest', async () => {
  const result = await pdfService().render({
    status: 'READY', title: 'Daily BFSI Report', executiveSummary: 'One development.',
    content: { analysis: { technicalAnalysis: 'Operating and sector detail is limited.', financialAnalysis: 'No quantified impact was supplied.', keySignals: ['Capital adequacy is the reported focus.'], limitations: ['One article met the daily threshold.'] }, sections: { banking: [{ title: 'RBI policy update', summary: 'An update.', publisher: 'RBI', url: 'https://rbi.org.in/a', facts: [{ statement: 'Rate changed', numericValue: '25', unit: 'bps', evidence: [{ publisher: 'RBI', url: 'https://rbi.org.in/a' }] }] }] } }
  })
  expect(result.contentType).toBe('application/pdf')
  expect(result.buffer.subarray(0, 5).toString()).toBe('%PDF-')
  expect(result.sha256).toHaveLength(64)
  expect((result.buffer.toString('latin1').match(/\/Type \/Page\b/gu) ?? []).length).toBe(1)
})

it('refuses to render an incomplete report', async () => {
  expect(() => pdfService().render({ status: 'DRAFT', title: 'Draft' })).toThrow('Only a ready report revision can be rendered')
})
