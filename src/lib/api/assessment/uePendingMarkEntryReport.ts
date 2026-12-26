import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_MODE = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface UePendingMarkEntryFilters {
  campusGuid?: string | null
  term: number
}

export interface UePendingMarkEntryRow {
  programmeCode: string | null
  semesterCode: number | null
  courseUnit: string | null
  type: string | null
  lecturer: string | null
  pendingCount: number
}

export interface UePendingMarkEntryPreviewResponse {
  items: UePendingMarkEntryRow[]
  totalCount: number
  pageNumber?: number
  pageSize?: number
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_ROWS: UePendingMarkEntryRow[] = [
  {
    programmeCode: 'BBA',
    semesterCode: 3,
    courseUnit: 'DATA STRUCTURES - CS301',
    type: '',
    lecturer: 'DR. JOHN DOE',
    pendingCount: 28,
  },
  {
    programmeCode: 'BCS',
    semesterCode: 2,
    courseUnit: 'DATABASE SYSTEMS - IT204',
    type: 'Theory',
    lecturer: 'MS. JANE SMITH',
    pendingCount: 14,
  },
]

export async function getUePendingMarkEntryPreview(
  filters: UePendingMarkEntryFilters,
  pageNumber = 1,
  pageSize = 15,
): Promise<UePendingMarkEntryPreviewResponse> {
  if (MOCK_MODE) {
    return { items: MOCK_ROWS, totalCount: MOCK_ROWS.length, pageNumber: 1, pageSize }
  }
  const params = new URLSearchParams({
    term: String(filters.term),
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)

  const res = await apiGet<UePendingMarkEntryPreviewResponse>(
    `/api/v1/assessment/reports/ue-pending-mark-entry/preview?${params.toString()}`,
  )
  return {
    items: res?.items ?? [],
    totalCount: res?.totalCount ?? 0,
    pageNumber: res?.pageNumber ?? pageNumber,
    pageSize: res?.pageSize ?? pageSize,
  }
}

export async function exportUePendingMarkEntryReport(
  filters: UePendingMarkEntryFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_MODE) {
    return {
      job: mockQueueReportJob('assessment.ue-pending-mark-entry', 'UE Mark Entry Pending List'),
      message: null,
    }
  }

  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/ue-pending-mark-entry/export',
    {
      campusGuid: filters.campusGuid || null,
      term: filters.term,
    },
  )

  return {
    job: normalizeReportJob({
      reportType: 'assessment.ue-pending-mark-entry',
      reportName: 'UE Mark Entry Pending List',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
