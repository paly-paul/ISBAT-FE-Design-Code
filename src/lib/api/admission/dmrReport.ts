import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// DMR Report, RPT-007 (erp-docs/pages/admission/dmr-report-page.md).
// Docs: academic-service/admission/reports/get-dmr-report-preview.md
// and post-dmr-report-export.md.

export interface DmrReportFilters {
  fromDate: string        // yyyy-mm-dd, required
  toDate: string          // yyyy-mm-dd, required
  campusGuids: string[]   // empty = all campuses
}

// One day. Every count, `total` included, comes from the API.
export interface DmrReportRow {
  date: string
  facebook: number
  twitter: number
  instagram: number
  whatsApp: number
  frontDesk: number
  telecaller: number
  website: number
  direct: number
  odel: number
  otherSources: number
  total: number
  followUps: number
  registrations: number
}

// ── Mocks (prototype mode only) ─────────────────────────────────────────────

const MOCK_ROWS: DmrReportRow[] = [
  { date: '2026-12-21T00:00:00', facebook: 5, twitter: 0, instagram: 1, whatsApp: 3, frontDesk: 4, telecaller: 0, website: 2, direct: 6, odel: 2, otherSources: 1, total: 24, followUps: 20, registrations: 1 },
  { date: '2026-12-22T00:00:00', facebook: 3, twitter: 1, instagram: 2, whatsApp: 4, frontDesk: 5, telecaller: 1, website: 0, direct: 2, odel: 0, otherSources: 0, total: 18, followUps: 14, registrations: 3 },
  { date: '2026-12-24T00:00:00', facebook: 0, twitter: 0, instagram: 0, whatsApp: 0, frontDesk: 0, telecaller: 0, website: 0, direct: 0, odel: 0, otherSources: 0, total: 0, followUps: 6, registrations: 0 },
]

// ── Endpoints ───────────────────────────────────────────────────────────────

// Only days with activity, oldest first. All rows come back at once.
export function getDmrReportPreview(filters: DmrReportFilters): Promise<DmrReportRow[]> {
  if (MOCK_AUTH) {
    return Promise.resolve(MOCK_ROWS.filter(r => r.date.slice(0, 10) >= filters.fromDate && r.date.slice(0, 10) <= filters.toDate))
  }
  const params = new URLSearchParams({ fromDate: filters.fromDate, toDate: filters.toDate })
  filters.campusGuids.forEach(g => params.append('campusGuids', g))
  return apiGet<{ rows: DmrReportRow[] }>(`/api/v1/admissions/reports/dmr/preview?${params.toString()}`)
    .then(data => data.rows)
}

export function exportDmrReport(filters: DmrReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('DMR', 'DMR Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  const body = {
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    campusGuids: filters.campusGuids.length ? filters.campusGuids : null,
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/admissions/reports/dmr/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
