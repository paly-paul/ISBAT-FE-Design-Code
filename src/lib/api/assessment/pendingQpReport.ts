import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Pending QP Upload Report — erp-docs/pages/assessment/pending-qp-report-page.md.
// Preview: GET /api/v1/assessment/reports/pending-qp/preview
// Export:  POST /api/v1/assessment/reports/pending-qp/export

export const PENDING_QP_CATEGORIES = [
  { value: 1, label: 'Question Bank' },
  { value: 2, label: 'Coursework' },
  { value: 3, label: 'Class Activity' },
  { value: 5, label: 'University Exam' },
] as const

export const PENDING_QP_TERMS = [
  { value: 0, label: 'All terms' },
  ...Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: `Term ${i + 1}` })),
]

export const PENDING_QP_PAGE_SIZE = 15

export interface PendingQpReportFilters {
  category: number
  campusGuid?: string
  term: number
}

export interface PendingQpReportRow {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  lecturer: string
}

export interface PendingQpReportPreview {
  items: PendingQpReportRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export function getPendingQpReportPreview(
  filters: PendingQpReportFilters,
  pageNumber = 1,
  pageSize = PENDING_QP_PAGE_SIZE,
): Promise<PendingQpReportPreview> {
  if (MOCK_AUTH) {
    const sample: PendingQpReportRow[] = [
      {
        courseUnitGuid: 'a2e387f4-d59c-47ac-b128-5810cd047510',
        unitCode: 'BAI1212-1',
        unitName: 'Portfolio Development using Python(BAI1212-1)',
        lecturer: 'LECTURER NAME',
      },
    ]
    return Promise.resolve({
      items: sample,
      totalCount: sample.length,
      pageNumber,
      pageSize,
    })
  }

  const params = new URLSearchParams({
    category: String(filters.category),
    term: String(filters.term),
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)

  return apiGet<PendingQpReportPreview>(`/api/v1/assessment/reports/pending-qp/preview?${params.toString()}`)
}

export function exportPendingQpReport(
  filters: PendingQpReportFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('assessment.pending-qp', 'Pending QP Upload Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/assessment/reports/pending-qp/export', {
    category: filters.category,
    term: filters.term,
    campusGuid: filters.campusGuid ?? null,
  }).then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
