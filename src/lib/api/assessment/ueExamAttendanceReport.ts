import { AuthError, apiGet, apiGetBlob, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'
import { saveBlob } from '@/lib/xlsx'

const MOCK_MODE = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface UeExamAttendanceFilters {
  dateFrom: string
  dateTo: string
  intakeGuid?: string | null
  programGuid?: string | null
  courseUnitGuid?: string | null
  isPresent?: boolean | null
}

export interface UeExamAttendanceRow {
  universityExamGuid: string
  examDate: string | null
  intakeGuid: string | null
  programGuid: string | null
  courseUnitGuid: string | null
  semesterGuid: string | null
  examType: number | null
  startTime: string | null
  endTime: string | null
  totalEnrolled: number
  presentCount: number
  absentCount: number
}

export interface UeExamAttendancePreviewResponse {
  items: UeExamAttendanceRow[]
  totalCount: number
  pageNumber?: number
  pageSize?: number
}

type RawExportResp = {
  jobId?: string
  reportJobGuid?: string
  reportType?: string
  reportName?: string
  status?: number | string | { value: number; name: string } | null
  statusName?: string
  requestedAt?: string
} | null

const MOCK_ROWS: UeExamAttendanceRow[] = [
  {
    universityExamGuid: 'mock-ue-1',
    examDate: '2026-10-29',
    intakeGuid: null,
    programGuid: null,
    courseUnitGuid: null,
    semesterGuid: null,
    examType: 0,
    startTime: '08:00:00',
    endTime: '10:00:00',
    totalEnrolled: 50,
    presentCount: 45,
    absentCount: 5,
  },
]

function buildQuery(filters: UeExamAttendanceFilters, extra?: Record<string, string>): string {
  const params = new URLSearchParams({
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    ...extra,
  })
  if (filters.intakeGuid) params.set('intakeGuid', filters.intakeGuid)
  if (filters.programGuid) params.set('programGuid', filters.programGuid)
  if (filters.courseUnitGuid) params.set('courseUnitGuid', filters.courseUnitGuid)
  if (filters.isPresent !== undefined && filters.isPresent !== null) params.set('isPresent', String(filters.isPresent))
  return params.toString()
}

export async function getUeExamAttendancePreview(
  filters: UeExamAttendanceFilters,
  pageNumber = 1,
  pageSize = 50,
): Promise<UeExamAttendancePreviewResponse> {
  if (MOCK_MODE) {
    return { items: MOCK_ROWS, totalCount: MOCK_ROWS.length, pageNumber: 1, pageSize }
  }
  const qs = buildQuery(filters, { pageNumber: String(pageNumber), pageSize: String(pageSize) })
  try {
    const res = await apiGet<UeExamAttendancePreviewResponse>(
      `/api/v1/assessment/ue-attendance/report/preview?${qs}`,
    )
    return {
      items: res?.items ?? [],
      totalCount: res?.totalCount ?? 0,
      pageNumber: res?.pageNumber ?? pageNumber,
      pageSize: res?.pageSize ?? pageSize,
    }
  } catch (err) {
    if (err instanceof AuthError && err.code === 'not_found') {
      return { items: [], totalCount: 0, pageNumber, pageSize }
    }
    throw err
  }
}

export async function downloadUeExamAttendanceExcel(
  filters: UeExamAttendanceFilters,
): Promise<{ mock: boolean }> {
  if (MOCK_MODE) return { mock: true }
  const qs = buildQuery(filters)
  const { blob, filename } = await apiGetBlob(`/api/v1/assessment/ue-attendance/report/excel?${qs}`)
  saveBlob(blob, filename ?? 'ue-exam-attendance.xlsx')
  return { mock: false }
}

export async function exportUeExamAttendanceReport(
  filters: UeExamAttendanceFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_MODE) {
    return {
      job: mockQueueReportJob('assessment.ue-exam-attendance-report', 'UE Exam Attendance Report'),
      message: null,
    }
  }

  const { data, message } = await apiPostWithMessage<RawExportResp>(
    '/api/v1/assessment/ue-attendance/report/export',
    {
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      intakeGuid: filters.intakeGuid || null,
      programGuid: filters.programGuid || null,
      courseUnitGuid: filters.courseUnitGuid || null,
      isPresent: filters.isPresent ?? null,
    },
  )

  const d = data ?? {}
  return {
    job: normalizeReportJob({
      reportJobGuid: d.reportJobGuid ?? d.jobId ?? '',
      reportType: d.reportType ?? 'assessment.ue-exam-attendance-report',
      reportName: d.reportName ?? 'UE Exam Attendance Report',
      status: d.status ?? 'queued',
      statusName: d.statusName,
      requestedAt: d.requestedAt,
    }),
    message,
  }
}
