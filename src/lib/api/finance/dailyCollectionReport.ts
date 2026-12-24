import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_MODE = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface DailyCollectionFilters {
  fromDate: string
  toDate: string
  campusGuid?: string | null
  reportType: 1 | 2
  payType: 0 | 1 | 2 | 3
  bookCategory?: 0 | 1 | 2
}

export interface DailyCollectionTotal {
  currencyCode: string
  amount: number
  discount: number
  net: number
}

export interface DailyCollectionRow {
  date: string | null
  receipt: string | null
  studentNumber: string | null
  studentName: string | null
  programCode: string | null
  programName: string | null
  semesterName: string | null
  semCode: number | null
  ledgerName: string | null
  payMode: { value: number; name: string } | null
  currencyCode: string | null
  amount: number | null
  discount: number | null
  net: number | null
}

export interface DailyCollectionPreviewResponse {
  totals: DailyCollectionTotal[]
  items: DailyCollectionRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

type RawPreviewResp = {
  totals?: DailyCollectionTotal[]
  rows?: {
    items?: DailyCollectionRow[]
    totalCount?: number
    pageNumber?: number
    pageSize?: number
  }
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_TOTALS: DailyCollectionTotal[] = [
  { currencyCode: 'UGX', amount: 1550000, discount: 450000, net: 1100000 },
]

const MOCK_ROWS: DailyCollectionRow[] = [
  {
    date: '2026-12-23T00:00:00',
    receipt: '121133',
    studentNumber: '012260001',
    studentName: 'JOHN DOE',
    programCode: 'BSc.CS',
    programName: 'BSc Computer Science',
    semesterName: 'Year One - Semester One',
    semCode: 1,
    ledgerName: 'Tuition Fee',
    payMode: { value: 1, name: 'Cash' },
    currencyCode: 'UGX',
    amount: 1000000,
    discount: 450000,
    net: 550000,
  },
]

export async function getDailyCollectionPreview(
  filters: DailyCollectionFilters,
  pageNumber = 1,
  pageSize = 15,
): Promise<DailyCollectionPreviewResponse> {
  if (MOCK_MODE) {
    return {
      totals: MOCK_TOTALS,
      items: MOCK_ROWS,
      totalCount: MOCK_ROWS.length,
      pageNumber: 1,
      pageSize,
    }
  }
  const params = new URLSearchParams({
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    reportType: String(filters.reportType),
    payType: String(filters.payType),
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)
  if (filters.bookCategory !== undefined) params.set('bookCategory', String(filters.bookCategory))

  const res = await apiGet<RawPreviewResp>(
    `/api/v1/finance/reports/daily-collection/preview?${params.toString()}`,
  )
  const rows = res?.rows
  return {
    totals: res?.totals ?? [],
    items: rows?.items ?? [],
    totalCount: rows?.totalCount ?? 0,
    pageNumber: rows?.pageNumber ?? pageNumber,
    pageSize: rows?.pageSize ?? pageSize,
  }
}

export async function exportDailyCollectionReport(
  filters: DailyCollectionFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_MODE) {
    return {
      job: mockQueueReportJob('DAILY_COLLECTION', 'Daily Collection Report - Ledgerwise'),
      message: null,
    }
  }
  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/finance/reports/daily-collection/export',
    {
      fromDate: filters.fromDate,
      toDate: filters.toDate,
      campusGuid: filters.campusGuid || null,
      reportType: filters.reportType,
      payType: filters.payType,
      bookCategory: filters.bookCategory ?? 1,
    },
  )
  return {
    job: normalizeReportJob({
      reportType: 'DAILY_COLLECTION',
      reportName: 'Daily Collection Report - Ledgerwise',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
