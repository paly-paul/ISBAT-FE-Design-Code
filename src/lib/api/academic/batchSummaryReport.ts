import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Batch Summary report (erp-docs/pages/academic/batch-summary-page.md).
// Docs: academic-service/academic/reports/
//   get-batch-summary-report-preview.md
//   post-batch-summary-report-export.md

const BASE = '/api/v1/academic/reports/batch-summary'

export const BATCH_SUMMARY_PAGE_SIZE = 25
export const BATCH_SUMMARY_SEARCH_MAX = 100

// Empty campusGuid = all campuses.
export interface BatchSummaryFilters {
  campusGuid: string
  search: string
}

export interface BatchSummaryRow {
  serialNumber: number   // runs across pages
  batchGuid: string
  batchCode: string | null
  programCode: string | null
  programName: string | null
  semesterCode: number | null
  semesterName: string | null
  facultyName: string | null   // the batch in-charge
  headCount: number
}

// totalCount and totalHeadCount cover the whole filtered list, not the page.
export interface BatchSummaryPreview {
  intakeCode: number | null
  intakeName: string | null
  items: BatchSummaryRow[]
  totalCount: number
  totalHeadCount: number
}

const MOCK_ROWS: BatchSummaryRow[] = [
  { serialNumber: 1, batchGuid: 'mock-bs-1', batchCode: 'BBAIBF24DA', programCode: 'BBAIBS22', programName: 'Bachelor of Business Administration in International Business', semesterCode: 5, semesterName: 'Year Three - Semester One', facultyName: 'Jane Doe', headCount: 33 },
  { serialNumber: 2, batchGuid: 'mock-bs-2', batchCode: 'BSCCSS25DA', programCode: 'BSCCSS22', programName: 'BSc Computer Science', semesterCode: 2, semesterName: 'Year One - Semester Two', facultyName: null, headCount: 57 },
  { serialNumber: 3, batchGuid: 'mock-bs-3', batchCode: 'MPHF26WE', programCode: 'MPHS22', programName: 'Master of Public Health', semesterCode: null, semesterName: null, facultyName: 'John Doe', headCount: 0 },
]

export function getBatchSummaryPreview({ campusGuid, search }: BatchSummaryFilters, pageNumber: number, pageSize: number): Promise<BatchSummaryPreview> {
  if (MOCK_AUTH) {
    const q = search.toLowerCase()
    const rows = MOCK_ROWS.filter(r => `${r.batchCode} ${r.programCode}`.toLowerCase().includes(q))
    return Promise.resolve({
      intakeCode: 20262, intakeName: 'Fall 2026',
      items: rows.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map((r, i) => ({ ...r, serialNumber: (pageNumber - 1) * pageSize + i + 1 })),
      totalCount: rows.length, totalHeadCount: rows.reduce((n, r) => n + r.headCount, 0),
    })
  }
  const params = new URLSearchParams({ pageNumber: String(pageNumber), pageSize: String(pageSize) })
  if (campusGuid) params.set('campusGuid', campusGuid)
  if (search) params.set('search', search)
  return apiGet<BatchSummaryPreview>(`${BASE}/preview?${params.toString()}`)
}

// 202 with a job; the file holds every page and arrives through Downloads.
export function exportBatchSummaryReport({ campusGuid, search }: BatchSummaryFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('BATCH_SUMMARY', 'Batch Summary'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>(`${BASE}/export`, { campusGuid: campusGuid || null, search: search || null })
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
