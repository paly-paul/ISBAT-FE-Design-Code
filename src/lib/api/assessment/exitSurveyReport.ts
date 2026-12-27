import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Exit Survey Student List — erp-docs/pages/assessment/exit-survey-student-list-page.md.
// Years:   GET  /api/v1/assessment/reports/exit-survey/years
// Preview: GET  /api/v1/assessment/reports/exit-survey/preview
// Export:  POST /api/v1/assessment/reports/exit-survey/export

export const EXIT_SURVEY_PAGE_SIZE = 15

export interface ExitSurveyYearsResponse {
  years: number[]
  currentYear: number | null
}

export interface ExitSurveyReportRow {
  studentNumber: string
  studentName: string
  exitSurvey: string
  collectionDate: string | null
  collectedBy: string | null
  phone: string | null
}

export interface ExitSurveyReportPreview {
  items: ExitSurveyReportRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const MOCK_ROWS: ExitSurveyReportRow[] = [
  {
    studentNumber: '012220000',
    studentName: 'STUDENT ONE',
    exitSurvey: 'Completed',
    collectionDate: '2025-01-15T17:17:12.867',
    collectedBy: 'COLLECTOR NAME',
    phone: '0700000000',
  },
  {
    studentNumber: '012220001',
    studentName: 'STUDENT TWO',
    exitSurvey: 'Not Completed',
    collectionDate: null,
    collectedBy: null,
    phone: null,
  },
]

export function getExitSurveyReportYears(): Promise<ExitSurveyYearsResponse> {
  if (MOCK_AUTH) {
    return Promise.resolve({ years: [2023, 2024, 2025, 2026], currentYear: 2026 })
  }
  return apiGet<ExitSurveyYearsResponse>('/api/v1/assessment/reports/exit-survey/years')
}

export function getExitSurveyReportPreview(
  year: number,
  search?: string,
  pageNumber = 1,
  pageSize = EXIT_SURVEY_PAGE_SIZE,
): Promise<ExitSurveyReportPreview> {
  if (MOCK_AUTH) {
    const q = (search ?? '').trim().toLowerCase()
    const filtered = q
      ? MOCK_ROWS.filter(r =>
          r.studentNumber.toLowerCase().includes(q) ||
          r.studentName.toLowerCase().includes(q) ||
          r.exitSurvey.toLowerCase().includes(q) ||
          (r.collectedBy ?? '').toLowerCase().includes(q) ||
          (r.phone ?? '').toLowerCase().includes(q),
        )
      : MOCK_ROWS
    return Promise.resolve({
      items: filtered,
      totalCount: filtered.length,
      pageNumber,
      pageSize,
    })
  }

  const params = new URLSearchParams({
    year: String(year),
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (search?.trim()) params.set('search', search.trim())

  return apiGet<ExitSurveyReportPreview | null>(`/api/v1/assessment/reports/exit-survey/preview?${params.toString()}`)
    .then(data => ({
      items: data?.items ?? [],
      totalCount: data?.totalCount ?? 0,
      pageNumber: data?.pageNumber ?? pageNumber,
      pageSize: data?.pageSize ?? pageSize,
    }))
}

export function exportExitSurveyReport(year: number): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('assessment.exit-survey', 'Exit Survey Student List'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0] | null>(
    '/api/v1/assessment/reports/exit-survey/export',
    { year },
  ).then(({ data, message }) => ({
    job: normalizeReportJob({
      reportType: 'assessment.exit-survey',
      reportName: 'Exit Survey Student List',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }))
}
