import { apiGet, apiPostWithMessage } from '../client'
import { REPORT_STATUS, mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Dropout Report (RPT-076) — erp-docs/pages/students/dropout-report-page.md.
//   GET  /api/v1/students/reports/dropout/preview  (student.dropoutreport.get)
//   POST /api/v1/students/reports/dropout/export   (student.dropoutreport.export)

// Every filter is optional: none at all lists every active dropout student.
// Saved on Process and reused for every later page and the export.
export interface DropoutReportFilters {
  intakeGuid?: string
  campusGuid?: string
  programGuid?: string
  batchGuid?: string
}

export const DROPOUT_REPORT_PAGE_SIZE = 25

export interface DropoutReportRow {
  studentGuid: string
  studentRegNo: string | null
  studentName: string | null
  programmeGroupCode: string | null
  programCode: string | null
  programName: string | null
  semesterName: string | null
  batchCode: string | null
  academicIntakeName: string | null
  email: string | null
  phone: string | null
}

// data.items is the paged list (note the double "items").
export interface DropoutReportPreview {
  items: { items: DropoutReportRow[]; totalCount: number; pageNumber: number; pageSize: number }
}

const MOCK_NAMES = ['PETER WAISWA', 'SARAH NALULE', 'JOHN OKELLO', 'AMINA NAKATO', 'BRIAN KAMYA']
const MOCK_ROWS: DropoutReportRow[] = Array.from({ length: 48 }, (_, i) => {
  const hec = i % 3 === 0
  return {
    studentGuid: `mock-do-${i}`,
    studentRegNo: i % 13 === 12 ? null : `2022/${hec ? 'HEC' : 'BSAIT'}/${String(i + 1).padStart(4, '0')}`,
    studentName: MOCK_NAMES[i % MOCK_NAMES.length],
    programmeGroupCode: hec ? 'HEC' : 'BSAIT',
    programCode: hec ? 'HEC-S22' : 'BSAIT-S22',
    programName: hec ? 'Higher Education Certificate' : 'Bachelor of Science in Artificial Intelligence and Technology',
    semesterName: `Semester ${(i % 4) + 1}`,
    batchCode: hec ? 'HEC-S22-B' : 'BSAIT-S22-A',
    academicIntakeName: 'Spring 2022',
    email: i % 5 === 4 ? null : `student${i + 1}@example.com`,
    phone: i % 7 === 6 ? null : `+2567012345${String(i).padStart(2, '0')}`,
  }
})

export function getDropoutReportPreview(filters: DropoutReportFilters, pageNumber: number, pageSize = DROPOUT_REPORT_PAGE_SIZE): Promise<DropoutReportPreview> {
  if (MOCK_AUTH) {
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({
      items: { items: MOCK_ROWS.slice(start, start + pageSize), totalCount: MOCK_ROWS.length, pageNumber, pageSize },
    }), 500))
  }
  const params = new URLSearchParams({ pageNumber: String(pageNumber), pageSize: String(pageSize) })
  if (filters.intakeGuid) params.set('intakeGuid', filters.intakeGuid)
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)
  if (filters.programGuid) params.set('programGuid', filters.programGuid)
  if (filters.batchGuid) params.set('batchGuid', filters.batchGuid)
  return apiGet<DropoutReportPreview | null>(`/api/v1/students/reports/dropout/preview?${params.toString()}`)
    .then(data => data ?? { items: { items: [], totalCount: 0, pageNumber, pageSize } })
}

// 202 with only reportJobGuid and status as a string ("Pending"), so the job
// is added as Queued under this report's name; reportStatus events and
// GET /notifications/reports fill in the rest.
type ExportAccepted = { reportJobGuid: string; status?: number | string | { value: number; name: string }; statusName?: string; reportType?: string; reportName?: string }
export function exportDropoutReport(filters: DropoutReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('DROPOUT_REPORT', 'Dropout Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  return apiPostWithMessage<ExportAccepted>('/api/v1/students/reports/dropout/export', {
    intakeGuid: filters.intakeGuid ?? null,
    campusGuid: filters.campusGuid ?? null,
    programGuid: filters.programGuid ?? null,
    batchGuid: filters.batchGuid ?? null,
  }).then(({ data, message }) => ({
    job: normalizeReportJob({
      ...data,
      status: typeof data.status === 'number' || typeof data.status === 'object' ? data.status : REPORT_STATUS.Queued,
      statusName: typeof data.status === 'number' ? data.statusName : 'Queued',
      reportType: data.reportType ?? 'DROPOUT_REPORT',
      reportName: data.reportName ?? 'Dropout Report',
    }),
    message,
  }))
}
