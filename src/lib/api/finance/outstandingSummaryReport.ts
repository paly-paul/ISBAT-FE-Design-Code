import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from './discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Outstanding Fee Summary (RPT-053) — erp-docs/pages/finance/
// outstanding-summary-report-page.md. Docs: finance-service/reports/
// get-outstanding-summary-report-preview.md and
// post-outstanding-summary-report-export.md (reportType OUTSTANDING_SUMMARY).

export interface OutstandingSummaryFilters {
  clearedPercent?: number     // 50 | 75 | 80 | 100; omitted = all four levels
  intakeGuid?: string         // omitted = current academic intake
  campusGuid?: string         // omitted = all campuses combined
  regStatuses: number[]       // 1–5; empty = Registered only (server default)
}

export interface OutstandingSummaryLevel {
  level: number   // 50 | 75 | 80 | 100
  clearedStudents: number
  clearedPercent: number
}

// Counts and percentages come from the backend; nothing is calculated here.
// With a clearedPercent, clearedLevels is null. Without one, clearedStudents
// and clearedPercent are null and clearedLevels holds the four levels.
export interface OutstandingSummaryTotals {
  totalStudents: number
  clearedStudents: number | null
  clearedPercent: number | null
  clearedLevels: OutstandingSummaryLevel[] | null
}

export interface OutstandingSummaryRow extends OutstandingSummaryTotals {
  programGroupName: string | null
  semCode: number | null
}

export interface OutstandingSummaryPreview {
  intake: { intakeGuid: string; intakeCode: number; description: string } | null
  totals?: OutstandingSummaryTotals | null   // the whole report; not sent by older backends
  rows: OutstandingSummaryRow[]   // all rows, not paged
}

const MOCK_GROUPS = ['Bachelor of Business Administration in International Business', 'Bachelor of Science in Computer Science', 'Diploma in Information Technology']

// GET /finance/reports/outstanding-summary/preview. One response, no paging;
// takes a few seconds on a whole intake.
export function getOutstandingSummaryPreview(filters: OutstandingSummaryFilters): Promise<OutstandingSummaryPreview> {
  if (MOCK_AUTH) {
    const figures = (total: number): OutstandingSummaryTotals => {
      const at = (level: number) => {
        const cleared = Math.floor(total * (100 - level / 2) / 100)
        return { clearedStudents: cleared, clearedPercent: Math.floor(cleared * 100 / total) }
      }
      return filters.clearedPercent != null
        ? { totalStudents: total, ...at(filters.clearedPercent), clearedLevels: null }
        : { totalStudents: total, clearedStudents: null, clearedPercent: null, clearedLevels: [50, 75, 80, 100].map(level => ({ level, ...at(level) })) }
    }
    const rows: OutstandingSummaryRow[] = MOCK_GROUPS.flatMap((g, gi) => [1, 2, 3].map(sem => (
      { programGroupName: g, semCode: sem, ...figures(20 + gi * 7 + sem * 3) }
    )))
    const totals = figures(rows.reduce((sum, r) => sum + r.totalStudents, 0))
    return new Promise(resolve => setTimeout(() => resolve({ intake: { intakeGuid: 'mock-intake', intakeCode: 20262, description: 'Fall 2026' }, totals, rows }), 1200))
  }
  const params = new URLSearchParams()
  if (filters.clearedPercent != null) params.set('clearedPercent', String(filters.clearedPercent))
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
    ...(filters.clearedPercent != null ? { clearedPercent: filters.clearedPercent } : {}),
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/finance/reports/outstanding-summary/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
