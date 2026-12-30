import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Course Unit Inventory Report (erp-docs/pages/academic/course-unit-inventory-report-page.md).
// Docs: academic-service/academic/reports/get-course-unit-inventory-report-preview.md
// and post-course-unit-inventory-report-export.md. Preview is paged (15 rows per
// page, infinite scroll); Term selection loads filterOptions; Export builds Excel.

export const COURSE_UNIT_INVENTORY_PAGE_SIZE = 15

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

export interface CourseUnitInventoryProgramOption {
  programGuid: string
  programCode: string
  programName: string
}

export interface CourseUnitInventorySemesterOption {
  semesterGuid: string
  semesterName: string
  semCode: number
  programGuid: string
  programCode: string
}

export interface CourseUnitInventoryFilterOptions {
  programs: CourseUnitInventoryProgramOption[]
  semesters: CourseUnitInventorySemesterOption[]
  lecturers: CourseUnitInventoryLecturer[]
}

export interface CourseUnitInventoryFilters {
  term: number
  programGuids?: string[]
  semesterGuids?: string[]
  lecturerGuids?: string[]
}

export interface CourseUnitInventoryPreview {
  term: number
  intakeGuid: string
  intakeCode: number
  intakeName: string
  rows: {
    items: CourseUnitInventoryRow[]
    totalCount: number
    pageNumber: number
    pageSize: number
  }
  filterOptions?: CourseUnitInventoryFilterOptions | null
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

// Narrowed as the API does: semesters by programme, lecturers by programme and semester.
function buildMockFilterOptions(rows: CourseUnitInventoryRow[], filters: CourseUnitInventoryFilters): CourseUnitInventoryFilterOptions {
  const progs = new Map<string, CourseUnitInventoryProgramOption>()
  const sems = new Map<string, CourseUnitInventorySemesterOption>()
  const lecs = new Map<string, CourseUnitInventoryLecturer>()
  for (const r of rows) {
    if (!progs.has(r.programGuid)) progs.set(r.programGuid, { programGuid: r.programGuid, programCode: r.programCode, programName: r.programName })
    if (filters.programGuids?.length && !filters.programGuids.includes(r.programGuid)) continue
    if (!sems.has(r.semesterGuid)) sems.set(r.semesterGuid, { semesterGuid: r.semesterGuid, semesterName: r.semesterName, semCode: r.semCode, programGuid: r.programGuid, programCode: r.programCode })
    if (filters.semesterGuids?.length && !filters.semesterGuids.includes(r.semesterGuid)) continue
    for (const l of r.lecturers) {
      if (!lecs.has(l.employeeGuid)) lecs.set(l.employeeGuid, l)
    }
  }
  return {
    programs: [...progs.values()],
    semesters: [...sems.values()].sort((a, b) => a.programCode.localeCompare(b.programCode) || a.semCode - b.semCode),
    lecturers: [...lecs.values()],
  }
}

type RawPreviewPayload = Omit<CourseUnitInventoryPreview, 'rows'> & {
  rows?: CourseUnitInventoryPreview['rows'] | CourseUnitInventoryRow[] | null
}

// GET /academic/reports/course-unit-inventory/preview?term=1&programGuids=...&pageNumber=1&pageSize=15
export function getCourseUnitInventoryPreview(
  filters: CourseUnitInventoryFilters,
  pageNumber = 1,
  pageSize = COURSE_UNIT_INVENTORY_PAGE_SIZE,
): Promise<CourseUnitInventoryPreview> {
  if (MOCK_AUTH) {
    const base = filters.term === 1 ? MOCK_ROWS : MOCK_ROWS.slice(1, 3)
    const filtered = base.filter(r =>
      (!filters.programGuids?.length || filters.programGuids.includes(r.programGuid)) &&
      (!filters.semesterGuids?.length || filters.semesterGuids.includes(r.semesterGuid)) &&
      (!filters.lecturerGuids?.length || r.lecturers.some(l => filters.lecturerGuids!.includes(l.employeeGuid))),
    )
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({
      term: filters.term, intakeGuid: 'mock-intake', intakeCode: 20262, intakeName: 'Fall 2026',
      rows: {
        items: filtered.slice(start, start + pageSize),
        totalCount: filtered.length,
        pageNumber,
        pageSize,
      },
      filterOptions: buildMockFilterOptions(base, filters),
    }), 500))
  }

  const params = new URLSearchParams({
    term: String(filters.term),
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  filters.programGuids?.forEach(g => params.append('programGuids', g))
  filters.semesterGuids?.forEach(g => params.append('semesterGuids', g))
  filters.lecturerGuids?.forEach(g => params.append('lecturerGuids', g))

  return apiGet<RawPreviewPayload>(`/api/v1/academic/reports/course-unit-inventory/preview?${params.toString()}`)
    .then(data => {
      const rawRows = data?.rows
      const paged = Array.isArray(rawRows)
        ? { items: rawRows, totalCount: rawRows.length, pageNumber, pageSize }
        : {
            items: rawRows?.items ?? [],
            totalCount: rawRows?.totalCount ?? 0,
            pageNumber: rawRows?.pageNumber ?? pageNumber,
            pageSize: rawRows?.pageSize ?? pageSize,
          }
      return {
        term: data?.term ?? filters.term,
        intakeGuid: data?.intakeGuid ?? '',
        intakeCode: data?.intakeCode ?? 0,
        intakeName: data?.intakeName ?? '',
        rows: paged,
        filterOptions: data?.filterOptions ?? null,
      }
    })
}

// POST /academic/reports/course-unit-inventory/export (202) with the term
// and optional filters saved on Process.
export function exportCourseUnitInventoryReport(filters: CourseUnitInventoryFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('COURSE_UNIT_INVENTORY', 'Course Unit Inventory Report'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  const body = {
    term: filters.term,
    programGuids: filters.programGuids?.length ? filters.programGuids : null,
    semesterGuids: filters.semesterGuids?.length ? filters.semesterGuids : null,
    lecturerGuids: filters.lecturerGuids?.length ? filters.lecturerGuids : null,
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0] | null>('/api/v1/academic/reports/course-unit-inventory/export', body)
    .then(({ data, message }) => ({
      job: normalizeReportJob({
        reportType: 'COURSE_UNIT_INVENTORY',
        reportName: 'Course Unit Inventory Report',
        ...(data ?? {}),
        reportJobGuid: data?.reportJobGuid ?? '',
      }),
      message,
    }))
}
