import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Follow Up Report (erp-docs/pages/admission/follow-up-report-page.md).
// Docs: academic-service/admission/reports/get-follow-up-report-preview.md
// and post-follow-up-report-export.md.

export type FollowUpReportType = 'Detailed' | 'Summary'

export const FOLLOW_UP_MAX_CAMPUSES = 50
export const FOLLOW_UP_MAX_ADVISORS = 200
export const FOLLOW_UP_MAX_INTAKES = 50
export const FOLLOW_UP_MAX_PROGRAMMES = 200
export const FOLLOW_UP_MAX_LIST_FILTER = 50
export const FOLLOW_UP_PAGE_SIZE = 15

export interface FollowUpReportFilters {
  fromDate: string               // yyyy-mm-dd, required
  toDate: string                 // yyyy-mm-dd, required
  type: FollowUpReportType       // Detailed | Summary, required
  campusGuids?: string[]         // max 50
  advisorGuids?: string[]        // max 200
  intakeGuids?: string[]         // max 50
  programGuids?: string[]        // max 200
  followUpStatusGuids?: string[] // max 50
  followUpModeGuids?: string[]   // max 50
  interestLevelGuids?: string[]  // max 50
  enquiryStatusGuids?: string[]  // max 50
}

export interface FollowUpReportTotals {
  followUps: number
  students: number
}

export interface FollowUpDetailedRow {
  followUpGuid: string
  followUpDate: string
  advisorGuid: string
  advisorName: string
  enquiryGuid: string
  enquiryCode: string
  studentName: string
  campusGuid: string | null
  campusName: string | null
  programGuid: string | null
  programCode?: string | null
  programName: string | null
  mobileCountryCode: string | null
  mobile: string | null
  email: string | null
  followUpModeName: string | null
  followUpStatusName: string | null
  interestLevelName: string | null
  nextFollowDate: string | null
  remarks: string | null
  enquiryStatusName: string | null
}

export interface FollowUpSummaryRow {
  advisorGuid: string
  advisorName: string
  campusGuid: string | null
  campusName: string | null
  followUps: number
  students: number
}

export interface FollowUpReportPreview {
  totals: FollowUpReportTotals | null // null when includeTotals=false
  detailed: {
    items: FollowUpDetailedRow[]
    totalCount: number
    pageNumber: number
    pageSize: number
  } | null
  summary: {
    items: FollowUpSummaryRow[]
    totalCount: number
    pageNumber: number
    pageSize: number
  } | null
  nextCursor: string | null
}

// ── Mocks (prototype mode only) ─────────────────────────────────────────────

const MOCK_DETAILED_ROWS: FollowUpDetailedRow[] = Array.from({ length: 24 }, (_, i) => {
  const day = new Date(Date.UTC(2026, 11, 20 - Math.floor(i / 2)))
  return {
    followUpGuid: `mock-fu-${i}`,
    followUpDate: `${day.toISOString().slice(0, 10)}T00:00:00`,
    advisorGuid: i % 2 === 0 ? 'mock-emp-1' : 'mock-emp-2',
    advisorName: i % 2 === 0 ? 'A JOAN' : 'B ROBERT',
    enquiryGuid: `mock-enq-${i % 12}`,
    enquiryCode: `EQ20262/${11120 - i}`,
    studentName: ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA'][i % 4],
    campusGuid: i % 2 === 0 ? 'mock-camp-1' : 'mock-camp-2',
    campusName: i % 2 === 0 ? 'ISBAT University - Main Campus' : 'ISBAT University - City Campus',
    programGuid: 'mock-prog-1',
    programCode: 'BMIT-F22',
    programName: 'Bachelor of Medical Imaging Technology - F22',
    mobileCountryCode: i % 5 === 0 ? null : '256',
    mobile: `7000000${String(i).padStart(2, '0')}`,
    email: `student${i}@example.com`,
    followUpModeName: i % 2 === 0 ? 'Phone' : 'WhatsApp',
    followUpStatusName: ['Call Back', 'Enrolled', 'Not Answering'][i % 3],
    interestLevelName: i % 4 === 0 ? null : 'Prospective',
    nextFollowDate: i % 3 === 0 ? null : '2026-12-28T00:00:00',
    remarks: i % 3 === 0 ? null : 'Will visit next week',
    enquiryStatusName: i % 2 === 0 ? 'Required Next Follow Up (RNF)' : 'Registered',
  }
})

const MOCK_SUMMARY_ROWS: FollowUpSummaryRow[] = [
  {
    advisorGuid: 'mock-emp-1',
    advisorName: 'A JOAN',
    campusGuid: 'mock-camp-1',
    campusName: 'ISBAT University - Main Campus',
    followUps: 12,
    students: 9,
  },
  {
    advisorGuid: 'mock-emp-2',
    advisorName: 'B ROBERT',
    campusGuid: 'mock-camp-2',
    campusName: 'ISBAT University - City Campus',
    followUps: 12,
    students: 8,
  },
]

// ── Endpoints ───────────────────────────────────────────────────────────────

/**
 * Fetches one page of the Follow Up Report preview.
 * Page 1 requests totals; pages 2+ pass includeTotals=false (page-1 totalCount
 * and totals must be preserved by the caller).
 */
export function getFollowUpReportPreview(
  filters: FollowUpReportFilters,
  pageNumber: number,
  pageSize = FOLLOW_UP_PAGE_SIZE,
): Promise<FollowUpReportPreview> {
  const includeTotals = pageNumber === 1

  if (MOCK_AUTH) {
    if (filters.type === 'Summary') {
      const start = (pageNumber - 1) * pageSize
      return Promise.resolve({
        totals: includeTotals ? { followUps: 24, students: 12 } : null,
        detailed: null,
        summary: {
          items: MOCK_SUMMARY_ROWS.slice(start, start + pageSize),
          totalCount: MOCK_SUMMARY_ROWS.length,
          pageNumber,
          pageSize,
        },
        nextCursor: null,
      })
    }
    const matching = MOCK_DETAILED_ROWS.filter(r =>
      r.followUpDate.slice(0, 10) >= filters.fromDate && r.followUpDate.slice(0, 10) <= filters.toDate)
    const start = (pageNumber - 1) * pageSize
    return Promise.resolve({
      totals: includeTotals ? { followUps: matching.length, students: Math.min(matching.length, 12) } : null,
      detailed: {
        items: matching.slice(start, start + pageSize),
        totalCount: includeTotals ? matching.length : 0,
        pageNumber,
        pageSize,
      },
      summary: null,
      nextCursor: null,
    })
  }

  const params = new URLSearchParams({
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    type: filters.type,
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (!includeTotals) params.set('includeTotals', 'false')

  filters.campusGuids?.forEach(g => params.append('campusGuids', g))
  filters.advisorGuids?.forEach(g => params.append('advisorGuids', g))
  filters.intakeGuids?.forEach(g => params.append('intakeGuids', g))
  filters.programGuids?.forEach(g => params.append('programGuids', g))
  filters.followUpStatusGuids?.forEach(g => params.append('followUpStatusGuids', g))
  filters.followUpModeGuids?.forEach(g => params.append('followUpModeGuids', g))
  filters.interestLevelGuids?.forEach(g => params.append('interestLevelGuids', g))
  filters.enquiryStatusGuids?.forEach(g => params.append('enquiryStatusGuids', g))

  return apiGet<FollowUpReportPreview>(`/api/v1/admissions/reports/follow-up/preview?${params.toString()}`)
}

/**
 * Starts background Excel export for the Follow Up Report using the saved Process filters.
 */
export function exportFollowUpReport(
  filters: FollowUpReportFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('FOLLOW_UP', 'Follow Up Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }

  const body = {
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    campusGuids: filters.campusGuids?.length ? filters.campusGuids : null,
    advisorGuids: filters.advisorGuids?.length ? filters.advisorGuids : null,
    intakeGuids: filters.intakeGuids?.length ? filters.intakeGuids : null,
    programGuids: filters.programGuids?.length ? filters.programGuids : null,
    followUpStatusGuids: filters.followUpStatusGuids?.length ? filters.followUpStatusGuids : null,
    followUpModeGuids: filters.followUpModeGuids?.length ? filters.followUpModeGuids : null,
    interestLevelGuids: filters.interestLevelGuids?.length ? filters.interestLevelGuids : null,
    enquiryStatusGuids: filters.enquiryStatusGuids?.length ? filters.enquiryStatusGuids : null,
    type: filters.type,
  }

  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/admissions/reports/follow-up/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
