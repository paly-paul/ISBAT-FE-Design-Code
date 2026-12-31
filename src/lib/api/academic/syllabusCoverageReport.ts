import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Syllabus Coverage (erp-docs/pages/academic/syllabus-coverage-page.md).
// Docs: academic-service/academic/reports/get-syllabus-coverage-report-lecturers.md,
// get-syllabus-coverage-report-preview.md and post-syllabus-coverage-report-export.md.

export const SYLLABUS_COVERAGE_PAGE_SIZE = 10

// Fixed list, no lookup API. Required, no default. 3 = both terms.
export const SYLLABUS_TERMS = [
  { value: 1, label: 'Term 1' },
  { value: 2, label: 'Term 2' },
  { value: 3, label: 'Both' },
] as const

// Saved on Process; the export reuses it. intakeGuid is left out for the
// current intake.
export interface SyllabusCoverageFilters {
  term: number
  lecturerGuid: string
  intakeGuid?: string
}

export interface SyllabusCoverageLecturer { employeeGuid: string; empName: string | null }

export interface SyllabusCoverageRow {
  term: number
  unitGuid: string
  unitCode: string
  unitName: string
  totalTopics: number
  completedTopics: number
  completedPercentage: number | null   // null when totalTopics is 0
}

export interface SyllabusCoveragePreview {
  term: number
  intakeGuid: string
  intakeCode: number
  intakeName: string
  lecturerGuid: string
  lecturerName: string | null
  rows: SyllabusCoverageRow[]   // one page
  totalCount: number            // rows in the whole report
  pageNumber: number
  pageSize: number
}

const MOCK_LECTURERS: SyllabusCoverageLecturer[] = [
  { employeeGuid: 'mock-lec-1', empName: 'ABASI SSERWADA' },
  { employeeGuid: 'mock-lec-2', empName: 'FAISAL MUTUNZI' },
]
const MOCK_ROWS: SyllabusCoverageRow[] = [
  { term: 1, unitGuid: 'mock-u1', unitCode: 'MPH1101', unitName: 'Foundations of Public Health', totalTopics: 18, completedTopics: 2, completedPercentage: 11.1 },
  { term: 1, unitGuid: 'mock-u2', unitCode: 'MPH2101', unitName: 'Communicable and Non-Communicable Diseases', totalTopics: 17, completedTopics: 14, completedPercentage: 82.4 },
  { term: 2, unitGuid: 'mock-u3', unitCode: 'MPH1104', unitName: 'Ethics and Integrity in Health care Professionals', totalTopics: 12, completedTopics: 0, completedPercentage: 0 },
  { term: 2, unitGuid: 'mock-u4', unitCode: 'HU101', unitName: 'Ethics', totalTopics: 0, completedTopics: 0, completedPercentage: null },
]

// GET /academic/reports/syllabus-coverage/lecturers?term&intakeGuid&search
export function getSyllabusCoverageLecturers(term: number, intakeGuid?: string, search?: string): Promise<SyllabusCoverageLecturer[]> {
  if (MOCK_AUTH) {
    const q = (search ?? '').toLowerCase()
    return new Promise(resolve => setTimeout(() => resolve(MOCK_LECTURERS.filter(l => (l.empName ?? '').toLowerCase().includes(q))), 300))
  }
  const params = new URLSearchParams({ term: String(term) })
  if (intakeGuid) params.set('intakeGuid', intakeGuid)
  if (search) params.set('search', search)
  return apiGet<SyllabusCoverageLecturer[]>(`/api/v1/academic/reports/syllabus-coverage/lecturers?${params.toString()}`)
}

// GET /academic/reports/syllabus-coverage/preview?term&lecturerGuid&intakeGuid&pageNumber&pageSize
export function getSyllabusCoveragePreview(filters: SyllabusCoverageFilters, pageNumber: number): Promise<SyllabusCoveragePreview> {
  const pageSize = SYLLABUS_COVERAGE_PAGE_SIZE
  if (MOCK_AUTH) {
    const lecturer = MOCK_LECTURERS.find(l => l.employeeGuid === filters.lecturerGuid)
    const rows = lecturer?.employeeGuid === 'mock-lec-1' ? [] : MOCK_ROWS.filter(r => filters.term === 3 || r.term === filters.term)
    return new Promise(resolve => setTimeout(() => resolve({
      term: filters.term, intakeGuid: filters.intakeGuid ?? 'mock-intake', intakeCode: 20262, intakeName: 'Fall 2026',
      lecturerGuid: filters.lecturerGuid, lecturerName: lecturer?.empName ?? null,
      rows: rows.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
      totalCount: rows.length, pageNumber, pageSize,
    }), 500))
  }
  const params = new URLSearchParams({
    term: String(filters.term), lecturerGuid: filters.lecturerGuid,
    pageNumber: String(pageNumber), pageSize: String(pageSize),
  })
  if (filters.intakeGuid) params.set('intakeGuid', filters.intakeGuid)
  return apiGet<SyllabusCoveragePreview>(`/api/v1/academic/reports/syllabus-coverage/preview?${params.toString()}`)
}

// POST /academic/reports/syllabus-coverage/export (202) with the filters
// saved on Process. intakeGuid null = current intake.
export function exportSyllabusCoverageReport(filters: SyllabusCoverageFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('SYLLABUS_COVERAGE', 'Syllabus Coverage'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const body = { term: filters.term, lecturerGuid: filters.lecturerGuid, intakeGuid: filters.intakeGuid ?? null }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/academic/reports/syllabus-coverage/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
