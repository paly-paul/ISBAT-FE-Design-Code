import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_MODE = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface UeQpPreviewRow {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  faculty: string | null
  submitted: boolean
  verified: boolean
  printed: boolean
}

export interface UeQpPreviewResponse {
  items: UeQpPreviewRow[]
  totalCount: number
  pageNumber?: number
  pageSize?: number
}

export interface UeQpSummary {
  unitCount: number
  submitted: number
  verified: number
  printed: number
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_ROWS: UeQpPreviewRow[] = [
  {
    courseUnitGuid: 'mock-cu-1',
    unitCode: 'BAI1212-1',
    unitName: 'Portfolio Development using Python(BAI1212-1)',
    faculty: 'DR. JOHN DOE',
    submitted: true,
    verified: false,
    printed: true,
  },
]

const MOCK_SUMMARY: UeQpSummary = {
  unitCount: 283,
  submitted: 279,
  verified: 201,
  printed: 269,
}

export async function getUeQpPreview(
  campusGuid: string,
  term: number,
  pageNumber = 1,
  pageSize = 15,
): Promise<UeQpPreviewResponse> {
  if (MOCK_MODE) {
    return { items: MOCK_ROWS, totalCount: MOCK_ROWS.length, pageNumber: 1, pageSize }
  }
  const params = new URLSearchParams({
    campusGuid,
    term: String(term),
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  const res = await apiGet<UeQpPreviewResponse>(`/api/v1/assessment/reports/ue-qp/preview?${params.toString()}`)
  return {
    items: res?.items ?? [],
    totalCount: res?.totalCount ?? 0,
    pageNumber: res?.pageNumber ?? pageNumber,
    pageSize: res?.pageSize ?? pageSize,
  }
}

export async function getUeQpSummary(campusGuid: string, term: number): Promise<UeQpSummary> {
  if (MOCK_MODE) return MOCK_SUMMARY
  const params = new URLSearchParams({ campusGuid, term: String(term) })
  return apiGet<UeQpSummary>(`/api/v1/assessment/reports/ue-qp/summary?${params.toString()}`)
}

export async function exportUeQpReport(params: {
  campusGuid: string
  term: number
  reportType: 0 | 1
}): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_MODE) {
    return {
      job: mockQueueReportJob('assessment.ue-qp', 'UE QP Report'),
      message: null,
    }
  }
  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/ue-qp/export',
    params,
  )
  return {
    job: normalizeReportJob({
      reportType: 'assessment.ue-qp',
      reportName: 'UE QP Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
