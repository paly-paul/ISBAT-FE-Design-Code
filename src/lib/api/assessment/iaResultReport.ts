import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// RPT-026 IA Result Report (legacy frmRptIAResult.aspx)
//   Spec: erp-docs/pages/assessment/ia-result-report-page.md
//   GET  /api/v1/assessment/reports/ia-result/preview  (assessment.iaresultreport.get)
//   POST /api/v1/assessment/reports/ia-result/export   (assessment.iaresultreport.export)

export const IA_RESULT_PAGE_SIZE = 15
export const IA_RESULT_MAX_CAMPUSES = 50

export const IA_RESULT_CATEGORIES = [
  { value: 1, label: 'Class Test' },
  { value: 2, label: 'Course Work' },
  { value: 3, label: 'Class Activity' },
] as const

export interface IaResultFilters {
  intakeGuid: string
  category: number
  campusGuids?: string[]
}

export interface IaResultRow {
  studentNumber: string | null
  studentName: string | null
  programCode: string | null
  semesterCode: number | null
  unitCode: string | null
  unitName: string | null
  markScored: number | null
  maxMark: number | null
}

export interface IaResultPreviewResponse {
  items: IaResultRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_ROWS: IaResultRow[] = [
  {
    studentNumber: '012250001',
    studentName: 'SAMPLE STUDENT',
    programCode: 'BBAIBS22',
    semesterCode: 2,
    unitCode: 'BBA1210',
    unitName: 'Business Statistics',
    markScored: 42,
    maxMark: 50,
  },
  {
    studentNumber: '012250002',
    studentName: 'ANOTHER STUDENT',
    programCode: 'BSCAIT',
    semesterCode: 1,
    unitCode: 'CSC1102',
    unitName: 'Computer Fundamentals',
    markScored: 18.5,
    maxMark: 20,
  },
]

export async function getIaResultPreview(
  filters: IaResultFilters,
  pageNumber = 1,
  pageSize = IA_RESULT_PAGE_SIZE,
): Promise<IaResultPreviewResponse> {
  if (MOCK_AUTH) {
    const start = (pageNumber - 1) * pageSize
    return {
      items: MOCK_ROWS.slice(start, start + pageSize),
      totalCount: MOCK_ROWS.length,
      pageNumber,
      pageSize,
    }
  }

  const params = new URLSearchParams({
    intakeGuid: filters.intakeGuid,
    category: String(filters.category),
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  for (const guid of filters.campusGuids ?? []) {
    if (guid) params.append('campusGuids', guid)
  }

  const res = await apiGet<IaResultPreviewResponse | null>(
    `/api/v1/assessment/reports/ia-result/preview?${params.toString()}`,
  )
  return {
    items: res?.items ?? [],
    totalCount: res?.totalCount ?? 0,
    pageNumber: res?.pageNumber ?? pageNumber,
    pageSize: res?.pageSize ?? pageSize,
  }
}

export async function exportIaResultReport(
  filters: IaResultFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return {
      job: mockQueueReportJob('assessment.ia-result', 'IA Result Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    }
  }

  const body: { intakeGuid: string; category: number; campusGuids?: string[] } = {
    intakeGuid: filters.intakeGuid,
    category: filters.category,
  }
  if (filters.campusGuids?.length) {
    body.campusGuids = filters.campusGuids
  }

  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/ia-result/export',
    body,
  )

  return {
    job: normalizeReportJob({
      reportType: 'assessment.ia-result',
      reportName: 'IA Result Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
