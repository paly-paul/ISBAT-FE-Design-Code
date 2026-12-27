import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Assessment Absentee Report (erp-docs/pages/assessment/assessment-absentee-report-page.md).
// Docs: assessment-attendance-service/assessment/assessment-absentee-report/
//   get-assessment-absentee-report-preview.md
//   post-assessment-absentee-report-export.md

export const ASSESSMENT_ABSENTEE_CATEGORIES = [
  { value: 1, label: 'Class Test' },
  { value: 2, label: 'Course Work 1' },
] as const

export const ASSESSMENT_ABSENTEE_TERMS = [
  { value: 0, label: 'All terms' },
  { value: 1, label: 'Term 1' },
  { value: 2, label: 'Term 2' },
] as const

export const ASSESSMENT_ABSENTEE_PAGE_SIZE = 15

export interface AssessmentAbsenteeFilters {
  category: number        // 1 = Class Test, 2 = Course Work 1
  campusGuid?: string     // omit for all campuses
  term?: number           // 0 = all terms, 1 = Term 1, 2 = Term 2
}

export interface AssessmentAbsenteeRow {
  studentGuid: string
  studentNumber: string
  studentName: string
  programmeCode: string
  semesterCode: number
  courseUnitGuid: string
  unitCode: string
  unitName: string
  phone: string | null
  email: string | null
}

export interface AssessmentAbsenteePreview {
  items: AssessmentAbsenteeRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const MOCK_ROWS: AssessmentAbsenteeRow[] = Array.from({ length: 18 }, (_, i) => ({
  studentGuid: `mock-stu-${i}`,
  studentNumber: `0122506${String(10 + i).padStart(2, '0')}`,
  studentName: ['JOHN OKELLO', 'SARAH NALULE', 'AMINA NAKATO', 'BRIAN KAMYA'][i % 4],
  programmeCode: i % 2 === 0 ? 'BBAIBS22' : 'BSAIT22',
  semesterCode: (i % 4) + 1,
  courseUnitGuid: `mock-cu-${i % 3}`,
  unitCode: ['BBA2111', 'CS101', 'NET204'][i % 3],
  unitName: ['Global Business Environment', 'Introduction to Computing', 'Computer Networks'][i % 3],
  phone: i % 5 === 0 ? null : `07000000${String(i).padStart(2, '0')}`,
  email: i % 6 === 0 ? null : `student${i}@example.com`,
}))

/**
 * Fetches paginated Assessment Absentee Report preview rows for the current intake.
 */
export function getAssessmentAbsenteePreview(
  filters: AssessmentAbsenteeFilters,
  pageNumber = 1,
  pageSize = ASSESSMENT_ABSENTEE_PAGE_SIZE,
): Promise<AssessmentAbsenteePreview> {
  const term = filters.term ?? 0
  if (MOCK_AUTH) {
    const start = (pageNumber - 1) * pageSize
    return Promise.resolve({
      items: MOCK_ROWS.slice(start, start + pageSize),
      totalCount: MOCK_ROWS.length,
      pageNumber,
      pageSize,
    })
  }

  const params = new URLSearchParams({
    category: String(filters.category),
    term: String(term),
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)

  return apiGet<AssessmentAbsenteePreview | null>(`/api/v1/assessment/reports/assessment-absentee/preview?${params.toString()}`)
    .then(data => ({
      items: data?.items ?? [],
      totalCount: data?.totalCount ?? 0,
      pageNumber: data?.pageNumber ?? pageNumber,
      pageSize: data?.pageSize ?? pageSize,
    }))
}

/**
 * Starts background Excel export for the Assessment Absentee Report (HTTP 202).
 */
export function exportAssessmentAbsenteeReport(
  filters: AssessmentAbsenteeFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('assessment.assessment-absentee', 'Assessment Absentee Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }

  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0] | null>('/api/v1/assessment/reports/assessment-absentee/export', {
    category: filters.category,
    term: filters.term ?? 0,
    campusGuid: filters.campusGuid || null,
  }).then(({ data, message }) => ({
    job: normalizeReportJob({
      reportType: 'assessment.assessment-absentee',
      reportName: 'Assessment Absentee Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }))
}
