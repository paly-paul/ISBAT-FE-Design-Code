import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from './discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Outstanding Fee Summary (RPT-053) — erp-docs/pages/finance/
// outstanding-summary-report-page.md. Docs: finance-service/reports/
// get-outstanding-summary-report-preview.md and
// post-outstanding-summary-report-export.md (reportType OUTSTANDING_SUMMARY).

export interface OutstandingSummaryFilters {
  clearedPercent: number      // required: 50 | 75 | 80 | 100
  intakeGuid?: string         // omitted = current academic intake
  campusGuid?: string         // omitted = all campuses combined
  regStatuses: number[]       // 1–5; empty = Registered only (server default)
}

// Counts and percentages come from the backend; nothing is calculated here.
export interface OutstandingSummaryRow {
  programGroupName: string | null
  semCode: number | null
  totalStudents: number
  clearedStudents: number
  clearedPercent: number
}

export interface OutstandingSummaryPreview {
  intake: { intakeGuid: string; intakeCode: number; description: string } | null
  rows: OutstandingSummaryRow[]   // all rows, not paged
}

const MOCK_GROUPS = ['Bachelor of Business Administration in International Business', 'Bachelor of Science in Computer Science', 'Diploma in Information Technology']

// GET /finance/reports/outstanding-summary/preview. One response, no paging;
// takes a few seconds on a whole intake.
export function getOutstandingSummaryPreview(filters: OutstandingSummaryFilters): Promise<OutstandingSummaryPreview> {
  if (MOCK_AUTH) {
    const rows: OutstandingSummaryRow[] = MOCK_GROUPS.flatMap((g, gi) => [1, 2, 3].map(sem => {
      const total = 20 + gi * 7 + sem * 3
      const cleared = Math.floor(total * (100 - filters.clearedPercent / 2) / 100)
      return { programGroupName: g, semCode: sem, totalStudents: total, clearedStudents: cleared, clearedPercent: Math.floor(cleared * 100 / total) }
    }))
    return new Promise(resolve => setTimeout(() => resolve({ intake: { intakeGuid: 'mock-intake', intakeCode: 20262, description: 'Fall 2026' }, rows }), 1200))
  }
  const params = new URLSearchParams({ clearedPercent: String(filters.clearedPercent) })
  if (filters.intakeGuid) params.set('intakeGuid', filters.intakeGuid)
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)
  filters.regStatuses.forEach(s => params.append('regStatuses', String(s)))
  return apiGet<OutstandingSummaryPreview>(`/api/v1/finance/reports/outstanding-summary/preview?${params.toString()}`)
}

// POST /finance/reports/outstanding-summary/export (202) with the saved filters.
export function exportOutstandingSummary(filters: OutstandingSummaryFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('OUTSTANDING_SUMMARY', 'Outstanding Fee Summary'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const body = {
    intakeGuid: filters.intakeGuid ?? null,
    campusGuid: filters.campusGuid ?? null,
    regStatuses: filters.regStatuses,
    clearedPercent: filters.clearedPercent,
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/finance/reports/outstanding-summary/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
