import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Exam Result Report (erp-docs/pages/assessment/exam-result-report-page.md)
//   GET  /api/v1/assessment/reports/exam-result/preview  (assessment.examresultreport.get)
//   POST /api/v1/assessment/reports/exam-result/export   (assessment.examresultreport.export)

export const EXAM_RESULT_PAGE_SIZE = 15

export interface ExamResultFilters {
  intakeGuid: string
  programGuid?: string
  semesterGuid?: string
  courseUnitGuid?: string
}

export interface ExamResultRow {
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  programGroupCode: string | null
  semesterCode: number | null
  unitCode: string | null
  unitName: string | null
  studentCategory: string | null
  iaTotal: number | null
  iaMax: number | null
  ue: string | null
  ueMax: number | null
  total: number | null
  result: string | null
}

export interface ExamResultPreviewResponse {
  items: ExamResultRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_ROWS: ExamResultRow[] = [
  {
    studentGuid: '11111111-2222-3333-4444-555555555555',
    studentNumber: '010000001',
    studentName: 'EXAMPLE STUDENT',
    programGroupCode: 'BBAIM',
    semesterCode: 1,
    unitCode: 'BBA1101',
    unitName: 'Principles of Management',
    studentCategory: 'SELF',
    iaTotal: 26,
    iaMax: 30,
    ue: '59',
    ueMax: 70,
    total: 85,
    result: 'Pass',
  },
]

export async function getExamResultPreview(
  filters: ExamResultFilters,
  pageNumber = 1,
  pageSize = EXAM_RESULT_PAGE_SIZE,
): Promise<ExamResultPreviewResponse> {
  if (MOCK_AUTH) {
    return {
      items: MOCK_ROWS,
      totalCount: MOCK_ROWS.length,
      pageNumber,
      pageSize,
    }
  }

  const params = new URLSearchParams({
    intakeGuid: filters.intakeGuid,
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (filters.programGuid) params.set('programGuid', filters.programGuid)
  if (filters.semesterGuid) params.set('semesterGuid', filters.semesterGuid)
  if (filters.courseUnitGuid) params.set('courseUnitGuid', filters.courseUnitGuid)

  const res = await apiGet<ExamResultPreviewResponse | null>(
    `/api/v1/assessment/reports/exam-result/preview?${params.toString()}`,
  )
  return {
    items: res?.items ?? [],
    totalCount: res?.totalCount ?? 0,
    pageNumber: res?.pageNumber ?? pageNumber,
    pageSize: res?.pageSize ?? pageSize,
  }
}

export async function exportExamResultReport(
  filters: ExamResultFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return {
      job: mockQueueReportJob('assessment.exam-result', 'Exam Result Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    }
  }

  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/exam-result/export',
    {
      intakeGuid: filters.intakeGuid,
      programGuid: filters.programGuid || null,
      semesterGuid: filters.semesterGuid || null,
      courseUnitGuid: filters.courseUnitGuid || null,
    },
  )

  return {
    job: normalizeReportJob({
      reportType: 'assessment.exam-result',
      reportName: 'Exam Result Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
