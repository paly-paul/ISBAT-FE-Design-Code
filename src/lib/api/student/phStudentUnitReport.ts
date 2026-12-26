import { apiGet, apiPostWithMessage } from '../client'
import { REPORT_STATUS, mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// PH Student Unit Report (erp-docs/pages/students/ph-student-unit-report-page.md).
// Docs: academic-service/students/reports/get-ph-student-unit-course-units.md,
// get-ph-student-unit-students.md and post-ph-student-unit-export.md.
// phGuid is the signed-in Programme Head's employeeGuid, never a user choice.

const BASE = '/api/v1/students/reports/ph-student-unit'

export const PH_STUDENT_UNIT_PAGE_SIZE = 25

export interface PhCourseUnit {
  courseUnitGuid: string
  courseUnitCode: string | null
  displayName: string | null   // "{name} ({code})"
}

export interface PhStudentUnitRow {
  studentGuid: string
  studentNum: string | null
  studentName: string | null
  regStatus: string | null
  phone: string | null
  email: string | null
  learningMode: string | null
}

export interface PhStudentUnitPage {
  items: PhStudentUnitRow[]
  totalCount: number
  page: number
  pageSize: number
}

const MOCK_UNITS: PhCourseUnit[] = [
  { courseUnitGuid: 'mock-cu-1', courseUnitCode: 'BAI2220', displayName: 'Introduction to IoT (BAI2220)' },
  { courseUnitGuid: 'mock-cu-2', courseUnitCode: 'BAI3310', displayName: 'Network Security (BAI3310)' },
]

const MOCK_ROWS: PhStudentUnitRow[] = Array.from({ length: 42 }, (_, i) => ({
  studentGuid: `mock-ph-stu-${i}`,
  studentNum: `0122407${String(10 + i)}`,
  studentName: `${['AARYAN SHARMA', 'BRENDA NAKATO', 'CHARLES OKELLO'][Math.floor(i / 14)]} ${i + 1}`,
  regStatus: ['Registered', 'Registered', 'Yet to Register', 'DropOut'][i % 4],
  phone: i % 5 === 1 ? null : `07721234${String(10 + i)}`,
  email: `student${i + 1}@example.com`,
  learningMode: i % 9 === 8 ? null : ['Campus Mode', 'Blended Mode', 'Online Mode'][i % 3],
}))

// [] when the Programme Head has no batches in the current intake.
export function getPhCourseUnits(phGuid: string): Promise<PhCourseUnit[]> {
  if (MOCK_AUTH) return Promise.resolve(MOCK_UNITS)
  return apiGet<PhCourseUnit[] | null>(`${BASE}/course-units?${new URLSearchParams({ phGuid }).toString()}`)
    .then(data => data ?? [])
}

export function getPhStudentUnitStudents(
  phGuid: string, courseUnitGuid: string, page = 1, pageSize = PH_STUDENT_UNIT_PAGE_SIZE,
): Promise<PhStudentUnitPage> {
  if (MOCK_AUTH) {
    const start = (page - 1) * pageSize
    return Promise.resolve({ items: MOCK_ROWS.slice(start, start + pageSize), totalCount: MOCK_ROWS.length, page, pageSize })
  }
  const params = new URLSearchParams({ phGuid, courseUnitGuid, page: String(page), pageSize: String(pageSize) })
  return apiGet<PhStudentUnitPage | null>(`${BASE}/students?${params.toString()}`)
    .then(data => ({
      items: data?.items ?? [],
      totalCount: data?.totalCount ?? 0,
      page: data?.page ?? page,
      pageSize: data?.pageSize ?? pageSize,
    }))
}

// 202 with only reportJobGuid, so the job is added as Queued under this
// report's name; reportStatus events and the Downloads list fill in the rest.
export function exportPhStudentUnitReport(phGuid: string, courseUnitGuid: string): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('student.ph-student-unit', 'PH Student Unit Report'), message: null })
  }
  return apiPostWithMessage<{ reportJobGuid: string }>(`${BASE}/export`, { phGuid, courseUnitGuid })
    .then(({ data, message }) => ({
      job: normalizeReportJob({
        status: REPORT_STATUS.Queued,
        statusName: 'Queued',
        reportType: 'student.ph-student-unit',
        reportName: 'PH Student Unit Report',
        ...data,
      }),
      message,
    }))
}
