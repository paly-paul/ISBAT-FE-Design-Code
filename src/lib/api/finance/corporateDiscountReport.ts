import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_MODE = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface CorporateDiscountRow {
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  semesterGuid: string | null
  semesterName: string | null
  semCode: number | null
  programGuid: string | null
  programCode: string | null
  programName: string | null
  discountGuid: string | null
  discountName: string | null
  type: { value: number; name: string } | null
  value: number | null
  status: { value: number; name: string } | null
  cooperateGuid: string | null
  cooperateName: string | null
}

export interface CorporateDiscountPreviewResponse {
  items: CorporateDiscountRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

type RawPreviewResp = {
  rows?: {
    items?: CorporateDiscountRow[]
    totalCount?: number
    pageNumber?: number
    pageSize?: number
  }
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_ROWS: CorporateDiscountRow[] = [
  {
    studentGuid: 'mock-stu-1',
    studentNumber: '011240001',
    studentName: 'JOHN DOE',
    semesterGuid: null,
    semesterName: 'Year One - Semester One',
    semCode: 1,
    programGuid: null,
    programCode: 'BSc.CS',
    programName: 'BSc Computer Science',
    discountGuid: null,
    discountName: 'Staff 20%',
    type: { value: 2, name: 'Percentage' },
    value: 20,
    status: { value: 1, name: 'Active' },
    cooperateGuid: null,
    cooperateName: 'ABC Ltd',
  },
]

export async function getCorporateDiscountPreview(
  cooperateGuid: string | null,
  pageNumber = 1,
  pageSize = 15,
): Promise<CorporateDiscountPreviewResponse> {
  if (MOCK_MODE) {
    return { items: MOCK_ROWS, totalCount: MOCK_ROWS.length, pageNumber: 1, pageSize }
  }
  const params = new URLSearchParams({
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (cooperateGuid) params.set('cooperateGuid', cooperateGuid)

  const res = await apiGet<RawPreviewResp>(
    `/api/v1/finance/reports/corporate-discount/preview?${params.toString()}`,
  )
  const rows = res?.rows
  return {
    items: rows?.items ?? [],
    totalCount: rows?.totalCount ?? 0,
    pageNumber: rows?.pageNumber ?? pageNumber,
    pageSize: rows?.pageSize ?? pageSize,
  }
}

export async function exportCorporateDiscountReport(
  cooperateGuid: string | null,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_MODE) {
    return {
      job: mockQueueReportJob('CORPORATE_DISCOUNT', 'Corporate Discount Report'),
      message: null,
    }
  }
  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/finance/reports/corporate-discount/export',
    cooperateGuid ? { cooperateGuid } : {},
  )
  return {
    job: normalizeReportJob({
      reportType: 'CORPORATE_DISCOUNT',
      reportName: 'Corporate Discount Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
