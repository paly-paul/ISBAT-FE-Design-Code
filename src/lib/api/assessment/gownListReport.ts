import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Gown Collected Report (erp-docs/pages/assessment/gown-collected-report-page.md)
// Docs: assessment-attendance-service/assessment/gown-list-report/
//   get-gown-list-report-preview.md
//   post-gown-list-report-export.md

export const GOWN_LIST_PAGE_SIZE = 15

// Both endpoints only accept intakes with a code above this.
export const GOWN_LIST_MIN_INTAKE_CODE = 20221

export interface GownListRow {
  studentNumber: string | null
  studentName: string | null
  // null when the student has no programme or batch
  programCode: string | null
  programName: string | null
  batchCode: string | null
}

export interface GownListPreview {
  items: GownListRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const MOCK_ROWS: GownListRow[] = Array.from({ length: 18 }, (_, i) => ({
  studentNumber: `0122200${String(10 + i).padStart(2, '0')}`,
  studentName: `${['AISHA NAKAMYA', 'BRIAN KAMYA', 'JOHN OKELLO', 'SARAH NALULE'][Math.floor(i / 5)]} ${i + 1}`,
  programCode: i === 7 ? null : i % 2 === 0 ? 'BBA' : 'BSCIT',
  programName: i === 7 ? null : i % 2 === 0 ? 'Bachelor of Business Administration' : 'BSc. Information Technology',
  batchCode: i === 7 ? null : i % 2 === 0 ? 'BBAF22DA' : 'BSCITF22DA',
}))

export function getGownListPreview(
  intakeGuid: string,
  search = '',
  pageNumber = 1,
  pageSize = GOWN_LIST_PAGE_SIZE,
): Promise<GownListPreview> {
  if (MOCK_AUTH) {
    const q = search.toLowerCase()
    const rows = MOCK_ROWS.filter(r =>
      [r.studentNumber, r.studentName, r.programCode, r.programName, r.batchCode].some(v => (v ?? '').toLowerCase().includes(q)))
    const start = (pageNumber - 1) * pageSize
    return Promise.resolve({ items: rows.slice(start, start + pageSize), totalCount: rows.length, pageNumber, pageSize })
  }

  const trimmedSearch = search.trim()
  const params = new URLSearchParams({ intakeGuid, pageNumber: String(pageNumber), pageSize: String(pageSize) })
  if (trimmedSearch) params.set('search', trimmedSearch)
  return apiGet<GownListPreview | null>(`/api/v1/assessment/reports/gown-list/preview?${params.toString()}`)
    .then(data => ({
      items: data?.items ?? [],
      totalCount: data?.totalCount ?? 0,
      pageNumber: data?.pageNumber ?? pageNumber,
      pageSize: data?.pageSize ?? pageSize,
    }))
}

// Starts the background Excel export (202). The file holds every row of the
// intake — the on-screen search is not part of the request.
export function exportGownListReport(intakeGuid: string): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('assessment.gown-list', 'Gown List'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0] | null>('/api/v1/assessment/reports/gown-list/export', { intakeGuid })
    .then(({ data, message }) => ({
      job: normalizeReportJob({
        reportType: 'assessment.gown-list',
        reportName: 'Gown List',
        ...(data ?? {}),
        reportJobGuid: data?.reportJobGuid ?? '',
      }),
      message,
    }))
}
