import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Pending Follow Up Report, RPT-008
// (erp-docs/pages/admission/pending-follow-up-report-page.md).
// Docs: academic-service/admission/reports/get-pending-follow-up-report-preview.md
// and post-pending-follow-up-report-export.md. Which enquiries count as
// pending is decided by the API; the page only sends filters.

export const PENDING_FOLLOW_UP_PAGE_SIZE = 15

// All optional: '' = not set.
export interface PendingFollowUpFilters {
  advisorGuid: string
  fromDate: string   // yyyy-mm-dd, next follow-up date from
  toDate: string     // yyyy-mm-dd, next follow-up date to
}

export interface PendingFollowUpRow {
  enquiryGuid: string
  enquiryCode: string
  studentName: string
  programGuid: string | null
  programCode: string | null
  programName: string | null
  intakeGuid: string | null
  intakeCode: number | null
  intakeName: string | null
  mobileCountryCode: string | null
  mobile: string | null
  email: string | null
  advisorGuid: string | null
  advisorName: string | null
  followUpStatusName: string | null
  nextFollowDate: string
  enquiryRemarks: string | null
  lastFollowUpRemarks: string | null
}

export interface PendingFollowUpPage {
  items: PendingFollowUpRow[]
  totalCount: number   // all matching enquiries, on every page
}

// ── Mocks (prototype mode only) ─────────────────────────────────────────────

const MOCK_ROWS: PendingFollowUpRow[] = Array.from({ length: 24 }, (_, i) => {
  const due = new Date(Date.UTC(2026, 11, 28 - Math.floor(i / 2))).toISOString().slice(0, 10)
  const bare = i % 5 === 4   // an older enquiry with the optional fields missing
  return {
    enquiryGuid: `mock-enq-${i}`,
    enquiryCode: `EQ20252/${11113 - i}`,
    studentName: ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA'][i % 4],
    programGuid: bare ? null : 'mock-prog-1',
    programCode: bare ? null : 'BMIT-F22',
    programName: bare ? null : 'Bachelor of Medical Imaging Technology - F22',
    intakeGuid: 'mock-intake-1',
    intakeCode: 20252,
    intakeName: 'Aug 2025',
    mobileCountryCode: bare ? null : '256',
    mobile: `7000000${String(i).padStart(2, '0')}`,
    email: `student${i}@example.com`,
    advisorGuid: bare ? null : 'mock-emp-1',
    advisorName: bare ? null : 'A JOAN',
    followUpStatusName: bare ? null : 'Call Back',
    nextFollowDate: `${due}T00:00:00`,
    enquiryRemarks: bare ? null : 'Interested in evening classes',
    lastFollowUpRemarks: bare ? null : 'Call after exam results',
  }
})

// ── Endpoints ───────────────────────────────────────────────────────────────

// One page, most recently due first.
export function getPendingFollowUpPreview(
  filters: PendingFollowUpFilters,
  pageNumber: number,
  pageSize = PENDING_FOLLOW_UP_PAGE_SIZE,
): Promise<PendingFollowUpPage> {
  if (MOCK_AUTH) {
    const matching = MOCK_ROWS.filter(r => {
      const due = r.nextFollowDate.slice(0, 10)
      return (!filters.fromDate || due >= filters.fromDate) && (!filters.toDate || due <= filters.toDate)
    })
    const start = (pageNumber - 1) * pageSize
    return Promise.resolve({ items: matching.slice(start, start + pageSize), totalCount: matching.length })
  }
  const params = new URLSearchParams()
  if (filters.advisorGuid) params.set('advisorGuid', filters.advisorGuid)
  if (filters.fromDate) params.set('fromDate', filters.fromDate)
  if (filters.toDate) params.set('toDate', filters.toDate)
  params.set('pageNumber', String(pageNumber))
  params.set('pageSize', String(pageSize))
  return apiGet<{ records: PendingFollowUpPage }>(`/api/v1/admissions/reports/pending-follow-up/preview?${params.toString()}`)
    .then(data => data.records)
}

export function exportPendingFollowUpReport(
  filters: PendingFollowUpFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('PENDING_FOLLOW_UP', 'Pending Follow Up Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  const body = {
    advisorGuid: filters.advisorGuid || null,
    fromDate: filters.fromDate || null,
    toDate: filters.toDate || null,
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/admissions/reports/pending-follow-up/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
