import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Course Unit Inventory Report (erp-docs/pages/academic/course-unit-inventory-report-page.md).
// Docs: academic-service/academic/reports/get-course-unit-inventory-report-preview.md
// and post-course-unit-inventory-report-export.md. The whole report comes back
// in one call: no paging, no summary. Always the current academic intake.

// Fixed list, no lookup API. Required, no default.
export const INVENTORY_TERMS = [
  { value: 1, label: 'Term 1' },
  { value: 2, label: 'Term 2' },
] as const

export interface CourseUnitInventoryLecturer { employeeGuid: string; name: string | null }

export interface CourseUnitInventoryRow {
  unitGuid: string
  unitCode: string
  unitName: string
  programGuid: string
  programCode: string
  programName: string
  semesterGuid: string
  semesterName: string
  semCode: number
  unitCategoryGuid: string
  unitCategoryName: string
  unitTypeGuid: string
  unitTypeName: string
  lecturers: CourseUnitInventoryLecturer[]
  eligibleStudents: number
}

export interface CourseUnitInventoryPreview {
  term: number
  intakeGuid: string
  intakeCode: number
  intakeName: string
  rows: CourseUnitInventoryRow[]
}

const MOCK_ROWS: CourseUnitInventoryRow[] = [
  ['BAE1102', 'Introduction to Microeconomics', 'BSc.AEF24', 'Bachelor of Science in Applied Economics - F24', 'Year One - Semester One', 1, 'Core', 'Theory', ['MBABAZIZE MBABAZI'], 15],
  ['BIB1210', 'International Business Environment', 'BBAIBS26', 'Bachelor of Business Administration in International Business - S26', 'Year One - Semester Two', 2, 'Core', 'Theory', ['LATIM LATIM', 'NICHOLAS SSEBIYONGA'], 42],
  ['BIT2223', 'Mobile Application Development', 'BSc.IT24', 'Bachelor of Science in Information Technology - F24', 'Year Two - Semester One', 3, 'Elective', 'Combined', [null], 31],
  ['HEC12103', 'Communication Skills', 'HECF24', 'Higher Education Certificate - F24', 'Year One - Semester Two', 2, 'Specialization', 'Theory', ['FAISAL MUTUNZI'], 9],
].map(([unitCode, unitName, programCode, programName, semesterName, semCode, cat, type, lecturers, eligible], i) => ({
  unitGuid: `mock-unit-${i}`, unitCode: unitCode as string, unitName: unitName as string,
  programGuid: `mock-prog-${i}`, programCode: programCode as string, programName: programName as string,
  semesterGuid: `mock-sem-${i}`, semesterName: semesterName as string, semCode: semCode as number,
  unitCategoryGuid: `mock-cat-${i}`, unitCategoryName: cat as string,
  unitTypeGuid: `mock-type-${i}`, unitTypeName: type as string,
  lecturers: (lecturers as (string | null)[]).map((name, j) => ({ employeeGuid: `mock-emp-${i}-${j}`, name })),
  eligibleStudents: eligible as number,
}))

// GET /academic/reports/course-unit-inventory/preview?term=1
export function getCourseUnitInventoryPreview(term: number): Promise<CourseUnitInventoryPreview> {
  if (MOCK_AUTH) {
    return new Promise(resolve => setTimeout(() => resolve({
      term, intakeGuid: 'mock-intake', intakeCode: 20262, intakeName: 'Fall 2026',
      rows: term === 1 ? MOCK_ROWS : MOCK_ROWS.slice(1, 3),
    }), 500))
  }
  return apiGet<CourseUnitInventoryPreview>(`/api/v1/academic/reports/course-unit-inventory/preview?term=${term}`)
}

// POST /academic/reports/course-unit-inventory/export (202) with the term
// saved on Process.
export function exportCourseUnitInventoryReport(term: number): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('COURSE_UNIT_INVENTORY', 'Course Unit Inventory Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/academic/reports/course-unit-inventory/export', { term })
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
