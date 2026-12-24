import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from './discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Student Payment Percentage (RPT-055) — erp-docs/pages/finance/
// payment-percentage-report-page.md. Docs: finance-service/reports/
// get-payment-percentage-report-preview.md and
// post-payment-percentage-report-export.md (reportType PAYMENT_PERCENTAGE).

// Every filter is optional; omitted = all (intake: the current academic intake).
export interface PaymentPercentageFilters {
  intakeGuid?: string
  campusGuid?: string
  programGuid?: string
  batchGuid?: string
  notClearedPercent?: number   // 50 | 75 | 80 | 100
  regStatus?: number           // 1–5
}

export const PAYMENT_PERCENTAGE_PAGE_SIZE = 15

export const NOT_CLEARED_OPTIONS = [50, 75, 80, 100] as const

export const PAYMENT_PERCENTAGE_STATUS_OPTIONS = [
  { value: 1, label: 'Registered' },
  { value: 2, label: 'Yet to Register' },
  { value: 3, label: 'Dropout' },
  { value: 4, label: 'Yet to Clear' },
  { value: 5, label: 'Passout' },
] as const

export interface PaymentPercentageRow {
  studentGuid: string
  studentNumber: string
  studentName: string
  batchGuid: string | null
  batchCode: string | null
  semesterGuid: string | null
  semesterName: string | null
  semCode: number | null
  programGuid: string | null
  programCode: string | null
  programName: string | null
  campusGuid: string | null
  campusName: string | null
  email: string | null
  phone: string | null
  sponsorCategory: string | null
  regStatus: number
  regStatusName: string | null
  // From the backend; can be above 100, null when there's no current fee.
  clearedPercent: number | null
}

export interface PaymentPercentagePreview {
  intake: { intakeGuid: string; intakeCode: number; description: string } | null
  rows: { items: PaymentPercentageRow[]; totalCount: number; pageNumber: number; pageSize: number }
}

// ── Mocks ──────────────────────────────────────────────────────────────────

const MOCK_NAMES = ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA', 'GRACE NAMPIJJA', 'PETER SSEMWOGERERE']
const MOCK_ROWS: PaymentPercentageRow[] = Array.from({ length: 42 }, (_, i) => {
  const reg = (i % 5) + 1
  return {
    studentGuid: `mock-ppr-${i}`,
    studentNumber: `0122608${String(i).padStart(2, '0')}`,
    studentName: MOCK_NAMES[i % MOCK_NAMES.length],
    batchGuid: 'mock-batch-1', batchCode: 'BSCVFXF26DA',
    semesterGuid: 'mock-sem-1', semesterName: 'Year One - Semester One', semCode: 1,
    programGuid: 'mock-prog-1', programCode: 'BSc.AVEF25', programName: 'Bachelor of Science in Animation and Visual Effects - F25',
    campusGuid: 'mock-campus-1', campusName: 'Main Campus',
    email: i % 4 ? `student${i}@example.com` : null,
    phone: i % 3 ? `07000000${String(i).padStart(2, '0')}` : null,
    sponsorCategory: 'SELF',
    regStatus: reg,
    regStatusName: PAYMENT_PERCENTAGE_STATUS_OPTIONS[reg - 1].label,
    clearedPercent: i % 9 === 0 ? null : (i * 7) % 115,
  }
})

// ── Endpoints ──────────────────────────────────────────────────────────────

// GET /finance/reports/payment-percentage/preview. Recalculates the whole list
// on every call, so each page takes a few seconds.
export function getPaymentPercentagePreview(filters: PaymentPercentageFilters, pageNumber: number, pageSize = PAYMENT_PERCENTAGE_PAGE_SIZE): Promise<PaymentPercentagePreview> {
  if (MOCK_AUTH) {
    const rows = MOCK_ROWS.filter(r =>
      (filters.notClearedPercent == null || (r.clearedPercent != null && r.clearedPercent < filters.notClearedPercent))
      && (filters.regStatus == null || r.regStatus === filters.regStatus))
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({
      intake: { intakeGuid: 'mock-intake', intakeCode: 20262, description: 'Aug 2026' },
      rows: { items: rows.slice(start, start + pageSize), totalCount: rows.length, pageNumber, pageSize },
    }), 900))
  }
  const params = new URLSearchParams({ pageNumber: String(pageNumber), pageSize: String(pageSize) })
  if (filters.intakeGuid) params.set('intakeGuid', filters.intakeGuid)
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)
  if (filters.programGuid) params.set('programGuid', filters.programGuid)
  if (filters.batchGuid) params.set('batchGuid', filters.batchGuid)
  if (filters.notClearedPercent != null) params.set('notClearedPercent', String(filters.notClearedPercent))
  if (filters.regStatus != null) params.set('regStatus', String(filters.regStatus))
  return apiGet<PaymentPercentagePreview>(`/api/v1/finance/reports/payment-percentage/preview?${params.toString()}`)
}

// POST /finance/reports/payment-percentage/export (202). The saved filters as
// JSON, null for any not chosen.
export function exportPaymentPercentageReport(filters: PaymentPercentageFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('PAYMENT_PERCENTAGE', 'Student Payment Percentage'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const body = {
    intakeGuid: filters.intakeGuid ?? null,
    campusGuid: filters.campusGuid ?? null,
    programGuid: filters.programGuid ?? null,
    batchGuid: filters.batchGuid ?? null,
    notClearedPercent: filters.notClearedPercent ?? null,
    regStatus: filters.regStatus ?? null,
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/finance/reports/payment-percentage/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
