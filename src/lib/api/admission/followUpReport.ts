import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Follow Up Report (erp-docs/pages/admission/follow-up-report-page.md). Docs:
// academic-service/admission/reports/get-follow-up-report-preview.md and
// post-follow-up-report-export.md. Report jobs / Downloads are shared with the
// other report pages (reportType FOLLOW_UP).

export type FollowUpReportType = 'Detailed' | 'Summary'

// From/To and Type are required; every multi-select is optional (empty = all).
// Saved on Process and reused for every later page and the export.
export interface FollowUpReportFilters {
  fromDate: string                 // yyyy-mm-dd, follow-up date
  toDate: string                   // yyyy-mm-dd, whole day included
  type: FollowUpReportType
  campusGuids: string[]            // max 50
  advisorGuids: string[]           // employeeGuid, max 200
  intakeGuids: string[]            // max 50
  programGuids: string[]           // max 200
  followUpStatusGuids: string[]    // max 50
  followUpModeGuids: string[]      // max 50
  interestLevelGuids: string[]     // max 50
  enquiryStatusGuids: string[]     // the enquiry's status now, max 50
}

export const FOLLOW_UP_REPORT_PAGE_SIZE = 15
export const FOLLOW_UP_REPORT_MAX: Record<'campusGuids' | 'advisorGuids' | 'intakeGuids' | 'programGuids' | 'followUpStatusGuids' | 'followUpModeGuids' | 'interestLevelGuids' | 'enquiryStatusGuids', number> = {
  campusGuids: 50,
  advisorGuids: 200,
  intakeGuids: 50,
  programGuids: 200,
  followUpStatusGuids: 50,
  followUpModeGuids: 50,
  interestLevelGuids: 50,
  enquiryStatusGuids: 50,
}

// ── Preview ────────────────────────────────────────────────────────────────

export interface FollowUpDetailedRow {
  followUpGuid: string
  followUpDate: string
  advisorGuid: string
  advisorName: string              // "Unknown employee" when not found
  enquiryGuid: string
  enquiryCode: string
  studentName: string
  campusGuid: string | null
  campusName: string | null
  programGuid: string | null
  programCode: string | null
  programName: string | null
  mobileCountryCode: string | null // null for older migrated enquiries
  mobile: string | null
  email: string | null
  followUpModeName: string | null
  followUpStatusName: string | null
  interestLevelName: string | null
  nextFollowDate: string | null
  remarks: string | null
  enquiryStatusName: string | null // status now, not on the follow-up day
}

export interface FollowUpSummaryRow {
  advisorGuid: string
  advisorName: string
  campusGuid: string | null
  campusName: string | null
  followUps: number
  students: number
}

interface PageOf<T> { items: T[]; totalCount: number; pageNumber: number; pageSize: number }

export interface FollowUpReportPreview {
  totals: { followUps: number; students: number } | null   // null when includeTotals=false
  detailed: PageOf<FollowUpDetailedRow> | null
  summary: PageOf<FollowUpSummaryRow> | null
}

// ── Mocks ──────────────────────────────────────────────────────────────────

const MOCK_ADVISORS = [['mock-emp-1', 'A JOAN'], ['mock-emp-2', 'B MUKASA']] as const
const MOCK_CAMPUSES = [['mock-campus-1', 'ISBAT University - Main Campus'], ['mock-campus-2', 'ISBAT University - City Campus']] as const
const MOCK_NAMES = ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA', 'GRACE NAMPIJJA', 'PETER SSEMWOGERERE']
const MOCK_DETAILED: FollowUpDetailedRow[] = Array.from({ length: 40 }, (_, i) => {
  const day = new Date(Date.UTC(2026, 11, 20 - Math.floor(i / 3))).toISOString().slice(0, 10)
  const [advisorGuid, advisorName] = MOCK_ADVISORS[i % 2]
  const [campusGuid, campusName] = MOCK_CAMPUSES[Math.floor(i / 2) % 2]
  return {
    followUpGuid: `mock-fu-${i}`,
    followUpDate: `${day}T00:00:00`,
    advisorGuid, advisorName,
    enquiryGuid: `mock-enq-${i % 25}`,
    enquiryCode: `EQ20252/${11113 - (i % 25)}`,
    studentName: MOCK_NAMES[i % MOCK_NAMES.length],
    campusGuid, campusName,
    programGuid: 'mock-prog-1', programCode: 'BMIT-F22', programName: 'Bachelor of Medical Imaging Technology - F22',
    mobileCountryCode: i % 5 ? '256' : null,
    mobile: `7000000${String(i).padStart(2, '0')}`,
    email: `student${i}@example.com`,
    followUpModeName: i % 2 ? 'Phone' : 'WhatsApp',
    followUpStatusName: i % 3 ? 'Call Back' : 'Not Answering',
    interestLevelName: i % 4 ? 'Prospective' : null,
    nextFollowDate: i % 3 ? `${day}T00:00:00` : null,
    remarks: i % 2 ? 'Will visit next week' : null,
    enquiryStatusName: 'Required Next Follow Up (RNF)',
  }
})

function mockPreview(filters: FollowUpReportFilters, pageNumber: number, pageSize: number, includeTotals: boolean): FollowUpReportPreview {
  const rows = MOCK_DETAILED.filter(r =>
    r.followUpDate.slice(0, 10) >= filters.fromDate && r.followUpDate.slice(0, 10) <= filters.toDate
    && (!filters.advisorGuids.length || filters.advisorGuids.includes(r.advisorGuid)))
  const totals = includeTotals ? { followUps: rows.length, students: new Set(rows.map(r => r.enquiryGuid)).size } : null
  const start = (pageNumber - 1) * pageSize
  if (filters.type === 'Detailed') {
    return { totals, summary: null, detailed: { items: rows.slice(start, start + pageSize), totalCount: includeTotals ? rows.length : 0, pageNumber, pageSize } }
  }
  const groups = new Map<string, FollowUpSummaryRow & { enquiries: Set<string> }>()
  for (const r of rows) {
    const key = `${r.advisorGuid}|${r.campusGuid}`
    const g = groups.get(key) ?? { advisorGuid: r.advisorGuid, advisorName: r.advisorName, campusGuid: r.campusGuid, campusName: r.campusName, followUps: 0, students: 0, enquiries: new Set<string>() }
    g.followUps += 1
    g.enquiries.add(r.enquiryGuid)
    g.students = g.enquiries.size
    groups.set(key, g)
  }
  const items = [...groups.values()]
    .map(({ enquiries: _e, ...g }) => g)
    .sort((a, b) => a.advisorName.localeCompare(b.advisorName) || (a.campusName ?? '').localeCompare(b.campusName ?? ''))
  return { totals, detailed: null, summary: { items: items.slice(start, start + pageSize), totalCount: items.length, pageNumber, pageSize } }
}

// ── Endpoints ──────────────────────────────────────────────────────────────

function appendAll(params: URLSearchParams, key: string, values: string[]) {
  values.forEach(v => params.append(key, v))
}

// GET /admissions/reports/follow-up/preview. Page 1 with the totals; every
// later page passes includeTotals=false. Arrays are repeated keys.
export function getFollowUpReportPreview(filters: FollowUpReportFilters, pageNumber: number, pageSize = FOLLOW_UP_REPORT_PAGE_SIZE): Promise<FollowUpReportPreview> {
  const includeTotals = pageNumber === 1
  if (MOCK_AUTH) {
    return new Promise(resolve => setTimeout(() => resolve(mockPreview(filters, pageNumber, pageSize, includeTotals)), 600))
  }
  const params = new URLSearchParams({
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    type: filters.type,
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (!includeTotals) params.set('includeTotals', 'false')
  appendAll(params, 'campusGuids', filters.campusGuids)
  appendAll(params, 'advisorGuids', filters.advisorGuids)
  appendAll(params, 'intakeGuids', filters.intakeGuids)
  appendAll(params, 'programGuids', filters.programGuids)
  appendAll(params, 'followUpStatusGuids', filters.followUpStatusGuids)
  appendAll(params, 'followUpModeGuids', filters.followUpModeGuids)
  appendAll(params, 'interestLevelGuids', filters.interestLevelGuids)
  appendAll(params, 'enquiryStatusGuids', filters.enquiryStatusGuids)
  return apiGet<FollowUpReportPreview>(`/api/v1/admissions/reports/follow-up/preview?${params.toString()}`)
}

// POST /admissions/reports/follow-up/export (202). Same filters as the
// preview, as JSON with each multi-select as an array (null when empty).
export function exportFollowUpReport(filters: FollowUpReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('FOLLOW_UP', 'Follow Up Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const arr = (v: string[]) => (v.length ? v : null)
  const body = {
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    campusGuids: arr(filters.campusGuids),
    advisorGuids: arr(filters.advisorGuids),
    intakeGuids: arr(filters.intakeGuids),
    programGuids: arr(filters.programGuids),
    followUpStatusGuids: arr(filters.followUpStatusGuids),
    followUpModeGuids: arr(filters.followUpModeGuids),
    interestLevelGuids: arr(filters.interestLevelGuids),
    enquiryStatusGuids: arr(filters.enquiryStatusGuids),
    type: filters.type,
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/admissions/reports/follow-up/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
