import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// RPT-027 Course Work Evaluation Pending List
//   Spec: erp-docs/pages/assessment/cw-evaluation-pending-list-page.md
//   GET  /api/v1/assessment/reports/cw-evaluation-pending/preview  (assessment.cwevaluationpendingreport.get)
//   POST /api/v1/assessment/reports/cw-evaluation-pending/export   (assessment.cwevaluationpendingreport.export)

export const CW_EVALUATION_PENDING_PAGE_SIZE = 15
export const CW_EVALUATION_PENDING_MAX_CAMPUSES = 50

export const CW_EVALUATION_PENDING_TERMS = [
  { value: 1, label: 'Term 1' },
  { value: 2, label: 'Term 2' },
] as const

export interface CwEvaluationPendingFilters {
  campusGuids?: string[]
  term?: number
}

export interface CwEvaluationPendingRow {
  unitCode: string
  unitName: string
  lecturerName: string | null
  pendingCount: number
}

export interface CwEvaluationPendingPreviewResponse {
  items: CwEvaluationPendingRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_ROWS: CwEvaluationPendingRow[] = [
  { unitCode: 'UNIT101', unitName: 'Computer Organization', lecturerName: 'DR. ALICE NAMUKASA', pendingCount: 68 },
  { unitCode: 'UNIT204', unitName: 'Web Technology', lecturerName: 'MR. JOHN OKELLO', pendingCount: 39 },
  { unitCode: 'UNIT305', unitName: 'Database Systems', lecturerName: null, pendingCount: 14 },
]

export async function getCwEvaluationPendingPreview(
  filters: CwEvaluationPendingFilters,
  pageNumber = 1,
  pageSize = CW_EVALUATION_PENDING_PAGE_SIZE,
): Promise<CwEvaluationPendingPreviewResponse> {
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
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  for (const guid of filters.campusGuids ?? []) {
    if (guid) params.append('campusGuids', guid)
  }
  if (filters.term === 1 || filters.term === 2) {
    params.set('term', String(filters.term))
  }

  const res = await apiGet<CwEvaluationPendingPreviewResponse | null>(
    `/api/v1/assessment/reports/cw-evaluation-pending/preview?${params.toString()}`,
  )
  return {
    items: res?.items ?? [],
    totalCount: res?.totalCount ?? 0,
    pageNumber: res?.pageNumber ?? pageNumber,
    pageSize: res?.pageSize ?? pageSize,
  }
}

export async function exportCwEvaluationPendingReport(
  filters: CwEvaluationPendingFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return {
      job: mockQueueReportJob('assessment.cw-evaluation-pending', 'Course Work Evaluation Pending List'),
      message: 'Export started. You will be notified when it is ready to download.',
    }
  }

  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/cw-evaluation-pending/export',
    {
      campusGuids: filters.campusGuids?.length ? filters.campusGuids : null,
      term: filters.term === 1 || filters.term === 2 ? filters.term : null,
    },
  )

  return {
    job: normalizeReportJob({
      reportType: 'assessment.cw-evaluation-pending',
      reportName: 'Course Work Evaluation Pending List',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
