import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Application Payment Report (erp-docs/pages/admission/application-payment-report-page.md).
// Docs: academic-service/admission/reports/get-application-payment-report-preview.md
// and post-application-payment-report-export.md.

// Saved on Process; later pages and the export reuse it.
export interface ApplicationPaymentFilters {
  fromDate: string      // yyyy-MM-dd, inclusive
  toDate: string        // yyyy-MM-dd, inclusive
  campusGuids?: string[] // empty / omitted = all campuses
}

export const APP_PAYMENT_PAGE_SIZE = 15

export interface ApplicationPaymentRow {
  paymentGuid: string
  paymentDate: string
  referenceNumber: string
  studentName: string
  programGuid: string | null
  programName: string | null
  campusGuid: string | null
  campusName: string | null
  email: string | null
  receiptNo: number | null       // null when no receipt was issued
  amount: number                 // 0 for an exempted application
  currencyGuid: string | null
  currencyCode: string | null    // null for an exempted application
  exemptionTypeGuid: string | null
  exemptionTypeName: string | null
}

export interface ApplicationPaymentCurrencyTotal {
  currencyGuid: string
  currencyCode: string
  paymentCount: number
  totalAmount: number
}

export interface ApplicationPaymentSummary {
  totalRecords: number
  exemptedCount: number
  currencyTotals: ApplicationPaymentCurrencyTotal[]
}

export interface ApplicationPaymentPreview {
  summary: ApplicationPaymentSummary | null   // null when includeSummary=false
  rows: { items: ApplicationPaymentRow[]; totalCount: number; pageNumber: number; pageSize: number }
}

const MOCK_NAMES = ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA', 'GRACE NAMPIJJA', 'PETER SSEMWOGERERE']
const MOCK_ROWS: ApplicationPaymentRow[] = Array.from({ length: 34 }, (_, i) => {
  const day = new Date(Date.UTC(2026, 10, 30 - Math.floor(i / 2)))
  const exempted = i % 6 === 5
  const usd = !exempted && i % 4 === 3
  return {
    paymentGuid: `mock-pay-${i}`,
    paymentDate: `${day.toISOString().slice(0, 10)}T00:00:00`,
    referenceNumber: `APP20271/${26 + i}`,
    studentName: MOCK_NAMES[i % MOCK_NAMES.length],
    programGuid: `mock-prog-${i % 2}`,
    programName: i % 2 ? 'Bachelor of Science in Applied Information Technology - S22' : 'Higher Education Certificate - F24',
    campusGuid: `mock-campus-${i % 2}`,
    campusName: i % 2 ? 'ISBAT University - City Campus' : 'ISBAT University - Main Campus',
    email: `applicant${i}@example.com`,
    receiptNo: exempted || i % 9 === 4 ? null : 120386 + i,
    amount: exempted ? 0 : usd ? 20 : 50000,
    currencyGuid: exempted ? null : usd ? 'mock-usd' : 'mock-ugx',
    currencyCode: exempted ? null : usd ? 'USD' : 'UGX',
    exemptionTypeGuid: exempted ? 'mock-ex' : null,
    exemptionTypeName: exempted ? 'Staff Dependant' : null,
  }
})

// GET /admissions/reports/application-payment/preview. Page 1 with the
// summary; every later page passes includeSummary=false.
export function getApplicationPaymentPreview(filters: ApplicationPaymentFilters, pageNumber: number, pageSize = APP_PAYMENT_PAGE_SIZE): Promise<ApplicationPaymentPreview> {
  const includeSummary = pageNumber === 1
  if (MOCK_AUTH) {
    const rows = MOCK_ROWS.filter(r => r.paymentDate.slice(0, 10) >= filters.fromDate && r.paymentDate.slice(0, 10) <= filters.toDate
      && (!filters.campusGuids?.length || (r.campusGuid != null && filters.campusGuids.includes(r.campusGuid))))
    const start = (pageNumber - 1) * pageSize
    const paid = rows.filter(r => r.currencyCode)
    const codes = [...new Set(paid.map(r => r.currencyCode as string))].sort()
    return new Promise(resolve => setTimeout(() => resolve({
      summary: includeSummary ? {
        totalRecords: rows.length,
        exemptedCount: rows.filter(r => r.exemptionTypeName).length,
        currencyTotals: codes.map(code => {
          const of = paid.filter(r => r.currencyCode === code)
          return { currencyGuid: of[0].currencyGuid as string, currencyCode: code, paymentCount: of.length, totalAmount: of.reduce((s, r) => s + r.amount, 0) }
        }),
      } : null,
      rows: { items: rows.slice(start, start + pageSize), totalCount: rows.length, pageNumber, pageSize },
    }), 500))
  }
  const params = new URLSearchParams({ fromDate: filters.fromDate, toDate: filters.toDate, pageNumber: String(pageNumber), pageSize: String(pageSize) })
  filters.campusGuids?.forEach(g => params.append('campusGuids', g))
  if (!includeSummary) params.set('includeSummary', 'false')
  return apiGet<ApplicationPaymentPreview>(`/api/v1/admissions/reports/application-payment/preview?${params.toString()}`)
}

// POST /admissions/reports/application-payment/export (202) with the saved
// filters.
export function exportApplicationPaymentReport(filters: ApplicationPaymentFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('APPLICATION_PAYMENT', 'Application Payment Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const body = { fromDate: filters.fromDate, toDate: filters.toDate, campusGuids: filters.campusGuids?.length ? filters.campusGuids : null }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/admissions/reports/application-payment/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
