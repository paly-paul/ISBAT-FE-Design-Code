import { apiGet, apiPostWithMessage } from '../client'
import { REPORT_STATUS, mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Student List Report (erp-docs/pages/students/student-list-report-page.md).
// Docs: academic-service/students/reports/get-student-list-report-preview.md
// and post-student-list-report-export.md. Works like the Students in
// Programme Report: Process → 15 rows → infinite scroll → Export to Excel.

// Fixed list, no API. Sent as the number.
export const STUDENT_LIST_REG_STATUSES = [
  { value: 1, label: 'Registered' },
  { value: 2, label: 'Yet to Register' },
  { value: 3, label: 'Drop Out' },
  { value: 4, label: 'Yet to Clear' },
  { value: 5, label: 'Passout' },
] as const

// Fixed list, no API (added 2026-12-22). Sent as the number.
export const STUDENT_LIST_LEARNING_MODES = [
  { value: 1, label: 'Campus Mode' },
  { value: 2, label: 'Blended Mode' },
  { value: 3, label: 'Online Mode' },
] as const

// Every filter is optional: none at all lists every student. Saved on Process
// and reused for every later page and the export.
export interface StudentListFilters {
  programGuid?: string
  semesterGuid?: string
  batchGuid?: string
  intakeGuid?: string
  joinedIntakeGuid?: string
  academicIntake?: number
  regStatus?: number
  campusGuid?: string
  learningMode?: number
  searchTerm?: string
}

export const STUDENT_LIST_PAGE_SIZE = 15

export interface StudentListRow {
  studentGuid: string
  studentRegNo: string | null
  studentName: string | null
  programCode: string | null
  programName: string | null
  semesterName: string | null
  batchCode: string | null
  academicIntake: number | null
  regStatusName: string | null
  nationality: string | null
  joinedIntakeName: string | null
  // Added 2026-12-22.
  campusGuid?: string | null
  campusName?: string | null
  learningMode?: number | null
  learningModeLabel?: string | null
}

// data.items is the paged list (note the double "items").
export interface StudentListPreview {
  items: { items: StudentListRow[]; totalCount: number; pageNumber: number; pageSize: number }
}

const MOCK_NAMES = ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA', 'GRACE NAMPIJJA', 'PETER SSEMWOGERERE']
const MOCK_ROWS: (StudentListRow & { regStatus: number })[] = Array.from({ length: 47 }, (_, i) => {
  const regStatus = [1, 1, 1, 2, 1, 3, 1, 4, 1, 5][i % 10]
  const mode = i % 9 === 8 ? null : (i % 3) + 1
  const hec = i % 3 === 0
  return {
    studentGuid: `mock-sl-${i}`,
    studentRegNo: i % 13 === 12 ? null : `${hec ? 2024 : 2026}/${hec ? 'HEC' : 'BSAIT'}/${String(i + 1).padStart(4, '0')}`,
    studentName: MOCK_NAMES[i % MOCK_NAMES.length],
    programCode: hec ? 'HEC-F24' : 'BSAIT-S22',
    programName: hec ? 'Higher Education Certificate - F24' : 'Bachelor of Science in Applied Information Technology - S22',
    semesterName: `Semester ${(i % 6) + 1}`,
    batchCode: hec ? 'HEC-F24-B' : 'BAIT-S22-A',
    academicIntake: hec ? 20241 : 20262,
    regStatus,
    regStatusName: STUDENT_LIST_REG_STATUSES[regStatus - 1].label,
    nationality: i % 7 === 0 ? 'Kenyan' : 'Ugandan',
    joinedIntakeName: hec ? 'Spring 2024' : 'Fall 2026',
    campusGuid: i % 9 === 8 ? null : `mock-campus-${i % 2}`,
    campusName: i % 9 === 8 ? null : i % 2 ? 'City Campus' : 'Main Campus',
    learningMode: mode,
    learningModeLabel: mode ? STUDENT_LIST_LEARNING_MODES[mode - 1].label : null,
  }
})

function filterBody(filters: StudentListFilters) {
  return {
    programGuid: filters.programGuid ?? null,
    semesterGuid: filters.semesterGuid ?? null,
    batchGuid: filters.batchGuid ?? null,
    intakeGuid: filters.intakeGuid ?? null,
    joinedIntakeGuid: filters.joinedIntakeGuid ?? null,
    academicIntake: filters.academicIntake ?? null,
    semCode: null,
    regStatus: filters.regStatus ?? null,
    searchTerm: filters.searchTerm ?? null,
    campusGuid: filters.campusGuid ?? null,
    learningMode: filters.learningMode ?? null,
  }
}

// GET /students/reports/student-list/preview — only the filters that are set.
export function getStudentListPreview(filters: StudentListFilters, pageNumber: number, pageSize = STUDENT_LIST_PAGE_SIZE): Promise<StudentListPreview> {
  if (MOCK_AUTH) {
    const term = filters.searchTerm?.toLowerCase()
    const rows = MOCK_ROWS
      .filter(r => !filters.regStatus || r.regStatus === filters.regStatus)
      .filter(r => !filters.academicIntake || r.academicIntake === filters.academicIntake)
      .filter(r => !filters.campusGuid || r.campusGuid === filters.campusGuid)
      .filter(r => !filters.learningMode || r.learningMode === filters.learningMode)
      .filter(r => !term || (r.studentName ?? '').toLowerCase().includes(term) || (r.studentRegNo ?? '').toLowerCase().includes(term))
      .map(({ regStatus: _rs, ...row }) => row)
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({
      items: { items: rows.slice(start, start + pageSize), totalCount: rows.length, pageNumber, pageSize },
    }), 500))
  }
  const params = new URLSearchParams({ pageNumber: String(pageNumber), pageSize: String(pageSize) })
  for (const [k, v] of Object.entries(filterBody(filters))) {
    if (v !== null && v !== '') params.set(k, String(v))
  }
  return apiGet<StudentListPreview | null>(`/api/v1/students/reports/student-list/preview?${params.toString()}`)
    .then(data => data ?? { items: { items: [], totalCount: 0, pageNumber, pageSize } })
}

// POST /students/reports/student-list/export (202) with the saved filters as
// JSON. The 202 sends only reportJobGuid and status as a string ("Pending"),
// so the job is added as Queued under this report's name; reportStatus events
// and GET /notifications/reports fill in the rest. The same export twice
// returns the running job.
type ExportAccepted = { reportJobGuid: string; status?: number | string | { value: number; name: string }; statusName?: string; reportType?: string; reportName?: string }
export function exportStudentListReport(filters: StudentListFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('student.student-list', 'Student List Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  return apiPostWithMessage<ExportAccepted>('/api/v1/students/reports/student-list/export', filterBody(filters))
    .then(({ data, message }) => ({
      job: normalizeReportJob({
        ...data,
        status: typeof data.status === 'number' || typeof data.status === 'object' ? data.status : REPORT_STATUS.Queued,
        statusName: typeof data.status === 'number' ? data.statusName : 'Queued',
        reportType: data.reportType ?? 'student.student-list',
        reportName: data.reportName ?? 'Student List Report',
      }),
      message,
    }))
}
