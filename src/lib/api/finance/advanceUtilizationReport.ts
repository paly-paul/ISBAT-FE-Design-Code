import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from './discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Advance Utilization Report (RPT-042) — erp-docs/pages/finance/
// advance-utilization-report-page.md. Docs: finance-service/reports/
// get-advance-utilization-report-preview.md, get-advance-utilization-statement.md,
// post-advance-utilization-report-export.md (ADVANCE_UTILIZATION) and
// post-advance-utilization-statement-export.md (ADVANCE_STATEMENT).

// All optional. Lists are repeated query keys / JSON arrays.
export interface AdvanceUtilizationFilters {
  fromDate?: string
  toDate?: string
  search?: string
  currencyGuids: string[]
  payTypes: number[]
  receiptBookGuids: string[]
  intakeGuids: string[]
  usageStatuses: number[]
  campusGuids: string[]
  programGuids: string[]
  semesterGuids: string[]
  batchGuids: string[]
  sponsorCategoryGuids: string[]
  showCancelled: boolean
}

export const ADVANCE_UTILIZATION_PAGE_SIZE = 15
export const ADVANCE_UTILIZATION_MAX_SEARCH = 100
export const ADVANCE_UTILIZATION_MAX_SEMESTERS = 20
export const ADVANCE_UTILIZATION_MAX_LIST = 50

export const USAGE_STATUS_OPTIONS = [
  { value: 1, label: 'Unused' },
  { value: 2, label: 'Partly used' },
  { value: 3, label: 'Fully used' },
] as const

interface PageOf<T> { items: T[]; totalCount: number; pageNumber: number; pageSize: number }

export interface AdvanceDepositRow {
  paymentAdvanceGuid: string
  depositCode: string
  studentNumber: string | null
  studentName: string | null
  amount: number
  currencyCode: string
  receiptBook: string | null
  receipt: string | null
  payDate: string
  payMode: { value: number; name: string } | null
  balance: number
  balanceCurrencyCode: string
  isCancelled: boolean
  cancelReason: string | null
  cancelledByName: string | null
  cancelledDate: string | null
}

export interface AdvanceUtilizationPreview {
  rows: PageOf<AdvanceDepositRow>
  cancelledRows: PageOf<AdvanceDepositRow> | null   // null when showCancelled=false; all at once
}

export interface AdvanceStatementRow {
  rowType: { value: number; name: string }
  date: string
  reference: string | null
  semesterName: string | null
  ledgerName: string | null
  amount: number | null
  discount: number | null
  net: number | null
  balance: number | null        // null on cancelled rows
  currencyCode: string
  cancelReason: string | null
  cancelledByName: string | null
  cancelledDate: string | null
}

export interface AdvanceStatement {
  paymentAdvanceGuid: string
  depositCode: string
  receipt: string | null
  payDate: string
  studentNumber: string | null
  studentName: string | null
  programCode: string | null
  programName: string | null
  semesterName: string | null
  currencyCode: string
  openingAmount: number
  closingBalance: number
  savedBalance: number
  isCancelled: boolean
  cancelReason: string | null
  cancelledByName: string | null
  cancelledDate: string | null
  rows: AdvanceStatementRow[]
  cancelledRows: AdvanceStatementRow[] | null   // null when showCancelled=false
}

// ── Mocks ──────────────────────────────────────────────────────────────────

const MOCK_NAMES = ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA', 'GRACE NAMPIJJA', 'PETER SSEMWOGERERE']
const MOCK_DEPOSITS: AdvanceDepositRow[] = Array.from({ length: 36 }, (_, i) => {
  const cancelled = i % 12 === 5
  const day = new Date(Date.UTC(2026, 11, 20 - i)).toISOString().slice(0, 10)
  return {
    paymentAdvanceGuid: `mock-adv-${i}`,
    depositCode: `PAD2026${String(1001 + i)}`,
    studentNumber: `0122608${String(i).padStart(2, '0')}`,
    studentName: MOCK_NAMES[i % MOCK_NAMES.length],
    amount: 2000000,
    currencyCode: 'UGX',
    receiptBook: 'A12',
    receipt: String(84976 + i),
    payDate: `${day}T00:00:00`,
    payMode: { value: 1, name: 'Cash' },
    balance: [2000000, 500000, 0][i % 3],
    balanceCurrencyCode: 'UGX',
    isCancelled: cancelled,
    cancelReason: cancelled ? 'Wrong student' : null,
    cancelledByName: cancelled ? 'A JOAN' : null,
    cancelledDate: cancelled ? `${day}T10:15:00` : null,
  }
})

// ── Endpoints ──────────────────────────────────────────────────────────────

function appendAll(params: URLSearchParams, key: string, values: (string | number)[]) {
  values.forEach(v => params.append(key, String(v)))
}

// GET /finance/reports/advance-utilization/preview.
export function getAdvanceUtilizationPreview(filters: AdvanceUtilizationFilters, pageNumber: number, pageSize = ADVANCE_UTILIZATION_PAGE_SIZE): Promise<AdvanceUtilizationPreview> {
  if (MOCK_AUTH) {
    const q = filters.search?.toLowerCase() ?? ''
    const match = (r: AdvanceDepositRow) =>
      (!filters.fromDate || r.payDate.slice(0, 10) >= filters.fromDate)
      && (!filters.toDate || r.payDate.slice(0, 10) <= filters.toDate)
      && (!q || `${r.depositCode} ${r.receipt} ${r.studentName} ${r.studentNumber}`.toLowerCase().includes(q))
    const active = MOCK_DEPOSITS.filter(r => !r.isCancelled && match(r))
    const cancelled = MOCK_DEPOSITS.filter(r => r.isCancelled && match(r))
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({
      rows: { items: active.slice(start, start + pageSize), totalCount: active.length, pageNumber, pageSize },
      cancelledRows: filters.showCancelled ? { items: cancelled, totalCount: cancelled.length, pageNumber: 1, pageSize: 5000 } : null,
    }), 600))
  }
  const params = new URLSearchParams({ pageNumber: String(pageNumber), pageSize: String(pageSize) })
  if (filters.fromDate) params.set('fromDate', filters.fromDate)
  if (filters.toDate) params.set('toDate', filters.toDate)
  if (filters.search) params.set('search', filters.search)
  appendAll(params, 'currencyGuids', filters.currencyGuids)
  appendAll(params, 'payTypes', filters.payTypes)
  appendAll(params, 'receiptBookGuids', filters.receiptBookGuids)
  appendAll(params, 'intakeGuids', filters.intakeGuids)
  appendAll(params, 'usageStatuses', filters.usageStatuses)
  appendAll(params, 'campusGuids', filters.campusGuids)
  appendAll(params, 'programGuids', filters.programGuids)
  appendAll(params, 'semesterGuids', filters.semesterGuids)
  appendAll(params, 'batchGuids', filters.batchGuids)
  appendAll(params, 'sponsorCategoryGuids', filters.sponsorCategoryGuids)
  params.set('showCancelled', String(filters.showCancelled))
  return apiGet<AdvanceUtilizationPreview>(`/api/v1/finance/reports/advance-utilization/preview?${params.toString()}`)
}

// POST /finance/reports/advance-utilization/export (202): the processed
// filters as JSON, without paging.
export function exportAdvanceUtilizationReport(filters: AdvanceUtilizationFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('ADVANCE_UTILIZATION', 'Advance Utilization Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const body = {
    fromDate: filters.fromDate ?? null,
    toDate: filters.toDate ?? null,
    search: filters.search ?? null,
    currencyGuids: filters.currencyGuids,
    payTypes: filters.payTypes,
    receiptBookGuids: filters.receiptBookGuids,
    intakeGuids: filters.intakeGuids,
    usageStatuses: filters.usageStatuses,
    campusGuids: filters.campusGuids,
    programGuids: filters.programGuids,
    semesterGuids: filters.semesterGuids,
    batchGuids: filters.batchGuids,
    sponsorCategoryGuids: filters.sponsorCategoryGuids,
    showCancelled: filters.showCancelled,
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/finance/reports/advance-utilization/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}

// GET /finance/reports/advance-utilization/{paymentAdvanceGuid}/statement.
export function getAdvanceStatement(paymentAdvanceGuid: string, showCancelled: boolean): Promise<AdvanceStatement> {
  if (MOCK_AUTH) {
    const d = MOCK_DEPOSITS.find(r => r.paymentAdvanceGuid === paymentAdvanceGuid) ?? MOCK_DEPOSITS[0]
    const date = d.payDate
    return new Promise(resolve => setTimeout(() => resolve({
      paymentAdvanceGuid: d.paymentAdvanceGuid, depositCode: d.depositCode, receipt: d.receipt, payDate: d.payDate,
      studentNumber: d.studentNumber, studentName: d.studentName,
      programCode: 'BSc.AVEF25', programName: 'Bachelor of Science in Animation and Visual Effects - F25',
      semesterName: 'Year One - Semester One', currencyCode: d.currencyCode,
      openingAmount: d.amount, closingBalance: 500000, savedBalance: 500000,
      isCancelled: d.isCancelled, cancelReason: d.cancelReason, cancelledByName: d.cancelledByName, cancelledDate: d.cancelledDate,
      rows: [
        { rowType: { value: 1, name: 'Opening' }, date, reference: d.depositCode, semesterName: null, ledgerName: 'Advance Amount', amount: 2000000, discount: null, net: null, balance: 2000000, currencyCode: 'UGX', cancelReason: null, cancelledByName: null, cancelledDate: null },
        { rowType: { value: 2, name: 'FeeAdjustment' }, date, reference: 'ADJ20261015', semesterName: 'Year One - Semester One', ledgerName: 'Tuition Fee', amount: 1600000, discount: 100000, net: 1500000, balance: 500000, currencyCode: 'UGX', cancelReason: null, cancelledByName: null, cancelledDate: null },
      ],
      cancelledRows: showCancelled
        ? [{ rowType: { value: 2, name: 'FeeAdjustment' }, date, reference: 'ADJ20261009', semesterName: 'Year One - Semester One', ledgerName: 'Functional Fee', amount: 200000, discount: null, net: 200000, balance: null, currencyCode: 'UGX', cancelReason: 'Posted twice', cancelledByName: 'A JOAN', cancelledDate: date }]
        : null,
    }), 500))
  }
  const params = new URLSearchParams({ showCancelled: String(showCancelled) })
  return apiGet<AdvanceStatement>(`/api/v1/finance/reports/advance-utilization/${encodeURIComponent(paymentAdvanceGuid)}/statement?${params.toString()}`)
}

// POST /finance/reports/advance-utilization/{paymentAdvanceGuid}/export (202).
export function exportAdvanceStatement(paymentAdvanceGuid: string, showCancelled: boolean): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('ADVANCE_STATEMENT', 'Advance Statement'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const params = new URLSearchParams({ showCancelled: String(showCancelled) })
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>(`/api/v1/finance/reports/advance-utilization/${encodeURIComponent(paymentAdvanceGuid)}/export?${params.toString()}`, undefined)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
