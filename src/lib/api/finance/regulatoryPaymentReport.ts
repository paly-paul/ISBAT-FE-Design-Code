import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from './discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Guild Payment Report (RPT-049) and NCHE Payment Report (RPT-050) — the same
// report over two fees. erp-docs/pages/finance/guild-payment-report-page.md
// and nche-payment-report-page.md; finance-service/reports/
// get-{guild,nche}-payment-report-preview.md and post-…-export.md
// (reportType GUILD_PAYMENT / NCHE_PAYMENT).

export type RegulatoryReportKind = 'guild' | 'nche'

const PATH: Record<RegulatoryReportKind, string> = {
  guild: '/api/v1/finance/reports/guild-payments',
  nche: '/api/v1/finance/reports/nche-payments',
}
const REPORT_TYPE: Record<RegulatoryReportKind, [string, string]> = {
  guild: ['GUILD_PAYMENT', 'Guild Payment Report'],
  nche: ['NCHE_PAYMENT', 'NCHE Payment Report'],
}

export interface RegulatoryReportFilters {
  fromDate: string
  toDate: string
  campusGuid?: string        // omitted = all campuses
  showCancelled: boolean
}

export const REGULATORY_REPORT_PAGE_SIZE = 15

// One row of either report. Guild carries paymentGuildGuid +
// bankDepositSlipNumber; NCHE carries paymentNcheGuid + prnNumber.
export interface RegulatoryPaymentRow {
  serialNumber: number
  paymentGuildGuid?: string
  paymentNcheGuid?: string
  paymentDate: string
  studentNumber: string | null       // application number when not yet a student
  studentName: string | null
  programmeName: string | null       // empty when not yet a student
  bankDepositSlipNumber?: string | null
  prnNumber?: string | null
  amount: number
  isCancelled?: boolean
  cancelReason: string | null
  cancelledByName: string | null
  cancelledDate: string | null       // UTC
}

interface PageOf<T> { items: T[]; totalCount: number; pageNumber: number; pageSize: number }

export interface RegulatoryReportPreview {
  rows: PageOf<RegulatoryPaymentRow>
  cancelledRows: PageOf<RegulatoryPaymentRow> | null   // null unless showCancelled=true; whole list
}

// ── Mocks ──────────────────────────────────────────────────────────────────

const MOCK_NAMES = ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA', 'GRACE NAMPIJJA', 'PETER SSEMWOGERERE']
function mockRows(kind: RegulatoryReportKind, cancelled: boolean, count: number): RegulatoryPaymentRow[] {
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(Date.UTC(2026, 11, 20 - i)).toISOString().slice(0, 10)
    const id = `mock-${kind}-${cancelled ? 'c' : 'p'}-${i}`
    return {
      serialNumber: i + 1,
      ...(kind === 'guild' ? { paymentGuildGuid: id, bankDepositSlipNumber: String(112113286443 + i) } : { paymentNcheGuid: id, prnNumber: String(2260000000001 + i) }),
      paymentDate: `${day}T00:00:00`,
      studentNumber: `0112400${String(i).padStart(2, '0')}`,
      studentName: MOCK_NAMES[i % MOCK_NAMES.length],
      programmeName: i % 6 === 5 ? null : 'Bachelor of Science in Computer Science - S22',
      amount: 20000,
      isCancelled: cancelled,
      cancelReason: cancelled ? 'Entered under the wrong student' : null,
      cancelledByName: cancelled ? 'STAFF NAME' : null,
      cancelledDate: cancelled ? `${day}T11:20:00` : null,
    }
  })
}

// ── Endpoints ──────────────────────────────────────────────────────────────

// GET …/preview. `sendShowCancelled`: Guild sends showCancelled only on the
// first call (not on the infinite-scroll calls); NCHE sends it every time.
export function getRegulatoryReportPreview(kind: RegulatoryReportKind, filters: RegulatoryReportFilters, pageNumber: number, sendShowCancelled: boolean, pageSize = REGULATORY_REPORT_PAGE_SIZE): Promise<RegulatoryReportPreview> {
  if (MOCK_AUTH) {
    const rows = mockRows(kind, false, 33).filter(r => r.paymentDate.slice(0, 10) >= filters.fromDate && r.paymentDate.slice(0, 10) <= filters.toDate)
    const cancelled = mockRows(kind, true, 3)
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({
      rows: { items: rows.slice(start, start + pageSize), totalCount: rows.length, pageNumber, pageSize },
      cancelledRows: sendShowCancelled && filters.showCancelled ? { items: cancelled, totalCount: cancelled.length, pageNumber: 1, pageSize: 5000 } : null,
    }), 500))
  }
  const params = new URLSearchParams()
  if (filters.fromDate) params.set('fromDate', filters.fromDate)
  if (filters.toDate) params.set('toDate', filters.toDate)
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)
  if (sendShowCancelled) params.set('showCancelled', String(filters.showCancelled))
  params.set('pageNumber', String(pageNumber))
  params.set('pageSize', String(pageSize))
  return apiGet<RegulatoryReportPreview>(`${PATH[kind]}/preview?${params.toString()}`)
}

// POST …/export (202) with the processed filters.
export function exportRegulatoryReport(kind: RegulatoryReportKind, filters: RegulatoryReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    const [type, title] = REPORT_TYPE[kind]
    return Promise.resolve({ job: mockQueueReportJob(type, title), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const body = {
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    campusGuid: filters.campusGuid ?? null,
    showCancelled: filters.showCancelled,
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>(`${PATH[kind]}/export`, body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
