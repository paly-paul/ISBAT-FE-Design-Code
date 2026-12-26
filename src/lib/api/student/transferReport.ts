import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Transfer Report (erp-docs/pages/students/transfer-report-page.md).
// Preview: GET  /api/v1/students/reports/transfers
// Export:  POST /api/v1/students/reports/transfers/export

export const TRANSFER_REPORT_PAGE_SIZE = 15

export const TRANSFER_TYPES = [
  { value: 1, label: 'Fee', exportName: 'Fee' as const },
  { value: 2, label: 'Batch', exportName: 'Batch' as const },
  { value: 3, label: 'Programme', exportName: 'Programme' as const },
] as const

export interface TransferReportFilters {
  fromDate?: string
  toDate?: string
  campusGuid?: string
  transferType?: number // 1 = Fee, 2 = Batch, 3 = Programme
}

export interface TransferReportRow {
  transferGuid: string
  transferCode: string
  transferType: number
  transferName: string
  studentNumber: string
  studentName: string
  transferDate: string
  oldProgramme: string | null
  newProgramme: string | null
  oldBatch: string | null
  newBatch: string | null
  oldFee: string | null
  newFee: string | null
  oldSemester: string | null
  newSemester: string | null
}

export interface TransferReportPreview {
  rows: {
    items: TransferReportRow[]
    totalCount: number
    pageNumber: number
    pageSize: number
  }
}

const MOCK_ROWS: TransferReportRow[] = [
  {
    transferGuid: 'mock-tr-1',
    transferCode: 'FT/2024/18',
    transferType: 1,
    transferName: 'Fee Transfer',
    studentNumber: '2024/BSAIT/0048',
    studentName: 'JOHN OKELLO',
    transferDate: '2026-10-05',
    oldProgramme: 'Bachelor of Science in Applied IT (BSAIT-S22)',
    newProgramme: 'Bachelor of Science in Applied IT (BSAIT-S22)',
    oldBatch: 'BAIT-S22-A',
    newBatch: 'BAIT-S22-A',
    oldFee: 'Standard Tuition 2024 (FEE-STD-24)',
    newFee: 'Standard Tuition 2026 (FEE-STD-26)',
    oldSemester: 'Semester 1',
    newSemester: 'Semester 1',
  },
  {
    transferGuid: 'mock-tr-2',
    transferCode: 'BT/2024/07',
    transferType: 2,
    transferName: 'Batch Transfer',
    studentNumber: '2025/HEC/0011',
    studentName: 'SARAH NALULE',
    transferDate: '2026-09-20',
    oldProgramme: 'Higher Education Certificate (HEC-F24)',
    newProgramme: 'Higher Education Certificate (HEC-F24)',
    oldBatch: 'HEC-F24-A',
    newBatch: 'HEC-F24-B',
    oldFee: 'Certificate Fee 2025 (FEE-CERT-25)',
    newFee: 'Certificate Fee 2025 (FEE-CERT-25)',
    oldSemester: 'Semester 1',
    newSemester: 'Semester 1',
  },
  {
    transferGuid: 'mock-tr-3',
    transferCode: 'PT/2024/42',
    transferType: 3,
    transferName: 'Programme Transfer',
    studentNumber: '2024/BSAIT/0048',
    studentName: 'JOHN OKELLO',
    transferDate: '2026-09-15',
    oldProgramme: 'Bachelor of Science in Applied IT (BSAIT-S22)',
    newProgramme: 'Bachelor of Science in Computer Science (BSCS-S22)',
    oldBatch: 'BAIT-S22-A',
    newBatch: 'BSCS-S22-B',
    oldFee: 'Standard Tuition 2024 (FEE-STD-24)',
    newFee: 'Standard Tuition 2026 (FEE-STD-26)',
    oldSemester: 'Semester 1',
    newSemester: 'Semester 1',
  },
]

/**
 * Fetches paginated student transfers across Fee, Batch, and Programme transfer types.
 */
export function getTransferReport(
  filters: TransferReportFilters,
  pageNumber = 1,
  pageSize = TRANSFER_REPORT_PAGE_SIZE,
): Promise<TransferReportPreview> {
  if (MOCK_AUTH) {
    const filtered = MOCK_ROWS.filter(r =>
      (!filters.transferType || r.transferType === filters.transferType)
      && (!filters.fromDate || r.transferDate >= filters.fromDate)
      && (!filters.toDate || r.transferDate <= filters.toDate),
    )
    const start = (pageNumber - 1) * pageSize
    return Promise.resolve({
      rows: {
        items: filtered.slice(start, start + pageSize),
        totalCount: filtered.length,
        pageNumber,
        pageSize,
      },
    })
  }

  const params = new URLSearchParams({
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (filters.fromDate) params.set('fromDate', filters.fromDate)
  if (filters.toDate) params.set('toDate', filters.toDate)
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)
  if (filters.transferType) params.set('transferType', String(filters.transferType))

  return apiGet<TransferReportPreview | null>(`/api/v1/students/reports/transfers?${params.toString()}`)
    .then(data => ({
      rows: data?.rows ?? { items: [], totalCount: 0, pageNumber, pageSize },
    }))
}

/**
 * Starts background Excel export for the Transfer Report (maps numeric transferType to string).
 */
export function exportTransferReport(
  filters: TransferReportFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('TRANSFER_REPORT', 'Transfer Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }

  const exportType = TRANSFER_TYPES.find(t => t.value === filters.transferType)?.exportName ?? null

  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0] | null>('/api/v1/students/reports/transfers/export', {
    fromDate: filters.fromDate || null,
    toDate: filters.toDate || null,
    campusGuid: filters.campusGuid || null,
    transferType: exportType,
  }).then(({ data, message }) => ({
    job: normalizeReportJob({
      reportType: 'student.transfer-report',
      reportName: 'Transfer Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }))
}
