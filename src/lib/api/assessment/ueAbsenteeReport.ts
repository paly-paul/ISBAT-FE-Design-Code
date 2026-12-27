import { AuthError, apiGet, post } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_MODE = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface UeAbsenteeFilters {
  dateFrom: string
  dateTo: string
  intakeGuid?: string | null
  programGuid?: string | null
  courseUnitGuid?: string | null
  ueType?: number | null
}

export interface UeAbsenteeRow {
  studentNumber: string | null
  studentName: string | null
  phone: string | null
  email: string | null
  examDate: string | null
  intakeName: string | null
  programName: string | null
  unitCode: string | null
  unitName: string | null
  examType: number | null
}

export interface UeAbsenteePreviewResponse {
  items: UeAbsenteeRow[]
  totalCount: number
}

type RawExportPayload = {
  jobId?: string
  reportJobGuid?: string
  reportType?: string
  reportName?: string
  status?: number | string | { value: number; name: string } | null
  statusName?: string
  requestedAt?: string
}

type RawExportEnvelope = RawExportPayload & {
  success?: boolean
  data?: RawExportPayload | null
  message?: string | null
  code?: string | null
  errors?: string[] | null
}

const MOCK_ROWS: UeAbsenteeRow[] = [
  {
    studentNumber: '012240336',
    studentName: 'AMIE S LAMIN',
    phone: '+256700000001',
    email: 'amie.lamin@example.com',
    examDate: '2026-10-29',
    intakeName: 'Fall 2026 (20262)',
    programName: 'BSc Computer Science',
    unitCode: 'CS301',
    unitName: 'Data Structures',
    examType: 0,
  },
  {
    studentNumber: '012240412',
    studentName: 'JOHN KATO',
    phone: '+256700000002',
    email: null,
    examDate: '2026-10-30',
    intakeName: 'Fall 2026 (20262)',
    programName: 'BSc Information Technology',
    unitCode: 'IT204',
    unitName: 'Database Systems',
    examType: 1,
  },
]

export async function getUeAbsenteePreview(
  filters: UeAbsenteeFilters,
  pageNumber = 1,
  pageSize = 50,
): Promise<UeAbsenteePreviewResponse> {
  if (MOCK_MODE) {
    return { items: MOCK_ROWS, totalCount: MOCK_ROWS.length }
  }
  const params = new URLSearchParams({
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    pageNumber: String(pageNumber),
    pageSize: String(pageSize),
  })
  if (filters.intakeGuid) params.set('intakeGuid', filters.intakeGuid)
  if (filters.programGuid) params.set('programGuid', filters.programGuid)
  if (filters.courseUnitGuid) params.set('courseUnitGuid', filters.courseUnitGuid)
  if (filters.ueType !== undefined && filters.ueType !== null) params.set('ueType', String(filters.ueType))

  try {
    const res = await apiGet<UeAbsenteePreviewResponse>(
      `/api/v1/assessment/ue-attendance/report/absentees/preview?${params.toString()}`,
    )
    return {
      items: res?.items ?? [],
      totalCount: res?.totalCount ?? 0,
    }
  } catch (err) {
    if (err instanceof AuthError && err.code === 'not_found') {
      return { items: [], totalCount: 0 }
    }
    throw err
  }
}

export async function exportUeAbsenteeReport(
  filters: UeAbsenteeFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_MODE) return { job: mockQueueReportJob('assessment.ue-absentee-report', 'UE Absentee Report'), message: null }

  const raw = await post<RawExportEnvelope | null>(
    '/api/v1/assessment/ue-attendance/report/absentees/export',
    {
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      intakeGuid: filters.intakeGuid || null,
      programGuid: filters.programGuid || null,
      courseUnitGuid: filters.courseUnitGuid || null,
      ueType: filters.ueType ?? null,
    },
  )

  if (raw && raw.success === false) {
    throw new AuthError(raw.code ?? 'unknown', raw.errors?.[0] ?? raw.message ?? 'unknown')
  }

  // Handle both standard { success: true, data } envelopes and unwrapped { jobId, reportType, status } 202 JSON.
  const d: RawExportPayload = (raw && 'data' in raw && raw.data !== undefined ? raw.data : raw) ?? {}
  return {
    job: normalizeReportJob({
      reportJobGuid: d.reportJobGuid ?? d.jobId ?? '',
      reportType: d.reportType ?? 'assessment.ue-absentee-report',
      reportName: d.reportName ?? 'UE Absentee Report',
      status: d.status ?? 'queued',
      statusName: d.statusName,
      requestedAt: d.requestedAt,
    }),
    message: raw?.message ?? null,
  }
}
