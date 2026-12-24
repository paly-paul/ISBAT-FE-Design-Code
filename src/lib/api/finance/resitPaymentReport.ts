import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from './discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Resit Payment Report (RPT-054) — erp-docs/pages/finance/
// resit-payment-report-page.md. Docs: finance-service/reports/
// get-resit-payment-resits.md, get-resit-payment-students.md,
// get-resit-payment-report-preview.md, post-resit-payment-report-export.md
// (reportType RESIT_PAYMENT).

const BASE = '/api/v1/finance/reports/resit-payment'

export interface ResitOption {
  resitGuid: string
  refCode: string
  intakeGuid: string | null
  intakeCode: number | null
  intakeDescription: string | null
}

export interface ResitStudentOption {
  studentGuid: string
  studentRegNo: string | null
  studentNum: string | null
  studentName: string
}

export interface ResitPaymentUnit {
  unitCode: string | null
  unitName: string | null
  ueType: { value: number; name: string } | null
  cw: boolean
  ue: boolean
  isFeePaid: boolean
  receipt: string | null       // can be the text "Not recorded"
  payDate: string | null
}

export interface ResitPaymentPreview {
  resitGuid: string
  refCode: string
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  programGuid: string | null
  programName: string | null
  semesterGuid: string | null
  semesterName: string | null
  units: ResitPaymentUnit[]
  payments: { receipt: string | null; payDate: string | null; amount: number; currencyCode: string }[]
  totals: { currencyCode: string; amount: number }[]   // one line per currency
}

// GET …/resits — the Resit dropdown.
export function getResitPaymentResits(): Promise<ResitOption[]> {
  if (MOCK_AUTH) {
    return Promise.resolve([
      { resitGuid: 'mock-resit-1', refCode: 'Resit Fall 2026', intakeGuid: 'mock-intake', intakeCode: 20262, intakeDescription: 'Fall 2026' },
      { resitGuid: 'mock-resit-2', refCode: 'Resit Spring 2026', intakeGuid: 'mock-intake-2', intakeCode: 20261, intakeDescription: 'Spring 2026' },
    ])
  }
  return apiGet<ResitOption[] | null>(`${BASE}/resits`).then(d => d ?? [])
}

// GET …/resits/{resitGuid}/students — the Student dropdown.
export function getResitPaymentStudents(resitGuid: string): Promise<ResitStudentOption[]> {
  if (MOCK_AUTH) {
    return Promise.resolve(Array.from({ length: 30 }, (_, i) => ({
      studentGuid: `mock-rs-${i}`,
      studentRegNo: i % 5 ? `0122600${String(i).padStart(2, '0')}` : null,
      studentNum: `260${String(i).padStart(2, '0')}`,
      studentName: ['JANE DOE', 'JOHN OKELLO', 'SARAH NALULE'][i % 3],
    })))
  }
  return apiGet<ResitStudentOption[] | null>(`${BASE}/resits/${encodeURIComponent(resitGuid)}/students`).then(d => d ?? [])
}

// GET …/preview?resitGuid=&studentGuid=.
export function getResitPaymentPreview(resitGuid: string, studentGuid: string): Promise<ResitPaymentPreview> {
  if (MOCK_AUTH) {
    return new Promise(resolve => setTimeout(() => resolve({
      resitGuid, refCode: 'Resit Fall 2026', studentGuid,
      studentNumber: '012260001', studentName: 'JANE DOE',
      programGuid: 'mock-prog', programName: 'Bachelor of Science in Computing',
      semesterGuid: 'mock-sem', semesterName: 'Year Two - Semester One',
      units: [
        { unitCode: 'BIT1101', unitName: 'Computer Fundamentals', ueType: { value: 0, name: 'Theory' }, cw: false, ue: true, isFeePaid: true, receipt: '143187', payDate: '2026-09-09T00:00:00' },
        { unitCode: 'BIT1102', unitName: 'Programming in C', ueType: { value: 0, name: 'Theory' }, cw: true, ue: true, isFeePaid: true, receipt: 'Not recorded', payDate: null },
        { unitCode: null, unitName: null, ueType: { value: 0, name: 'Theory' }, cw: false, ue: true, isFeePaid: false, receipt: null, payDate: null },
      ],
      payments: [{ receipt: '143187', payDate: '2026-09-09T00:00:00', amount: 50000, currencyCode: 'UGX' }],
      totals: [{ currencyCode: 'UGX', amount: 50000 }],
    }), 500))
  }
  const params = new URLSearchParams({ resitGuid, studentGuid })
  return apiGet<ResitPaymentPreview>(`${BASE}/preview?${params.toString()}`)
}

// POST …/export (202) with the same resit and student.
export function exportResitPaymentReport(resitGuid: string, studentGuid: string): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('RESIT_PAYMENT', 'Resit Payment Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>(`${BASE}/export`, { resitGuid, studentGuid })
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
