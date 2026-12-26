import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_MODE = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface FinalistRow {
  studentNumber: string | null
  studentName: string | null
  email: string | null
  mobile: string | null
  programme: string | null
  semester: number | null
  batch: string | null
  category: string | null
  registrationType: string | null
  campus: string | null
  userName: string | null
  totalUnits: number
  passedUnits: number
  resitCount: number
  resitUnits: string | null
}

export interface FinalistPreviewResponse {
  items: FinalistRow[]
  totalCount: number
  pageNumber?: number
  pageSize?: number
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_ROWS: FinalistRow[] = [
  {
    studentNumber: '011240000',
    studentName: 'AMIE S LAMIN',
    email: 'amie.lamin@example.com',
    mobile: '0700000000',
    programme: 'BSCAF',
    semester: 6,
    batch: 'BSCAF24',
    category: 'SELF',
    registrationType: 'Regular Student',
    campus: 'Main Campus',
    userName: 'amie.lamin',
    totalUnits: 29,
    passedUnits: 20,
    resitCount: 9,
    resitUnits: 'BAF3121,BAF3122',
  },
]

export async function getFinalistPreview(
  intakeGuid: string,
  search = '',
  pageNumber = 1,
  pageSize = 15,
): Promise<FinalistPreviewResponse> {
  if (MOCK_MODE) {
    const q = search.trim().toLowerCase()
    const filtered = q
      ? MOCK_ROWS.filter(r =>
          [r.studentNumber, r.studentName, r.email, r.mobile, r.programme, r.batch, r.userName, r.resitUnits]
            .filter(Boolean)
            .some(v => String(v).toLowerCase().includes(q)),
        )
      : MOCK_ROWS
    return { items: filtered, totalCount: filtered.length, pageNumber: 1, pageSize }
  }
  const params = new URLSearchParams({
    intakeGuid,
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (search.trim()) params.set('search', search.trim())

  const res = await apiGet<FinalistPreviewResponse>(
    `/api/v1/assessment/reports/finalist/preview?${params.toString()}`,
  )
  return {
    items: res?.items ?? [],
    totalCount: res?.totalCount ?? 0,
    pageNumber: res?.pageNumber ?? pageNumber,
    pageSize: res?.pageSize ?? pageSize,
  }
}

export async function exportFinalistReport(
  intakeGuid: string,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_MODE) {
    return {
      job: mockQueueReportJob('assessment.finalist', 'Finalist Report'),
      message: null,
    }
  }
  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/finalist/export',
    { intakeGuid },
  )
  return {
    job: normalizeReportJob({
      reportType: 'assessment.finalist',
      reportName: 'Finalist Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
