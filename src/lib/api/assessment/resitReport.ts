import { apiGet, apiPostWithMessage } from '../client'
import { normalizeReportJob, type ReportJob } from '../finance/discountReport'

// Resit Application Report (erp-docs/pages/assessment/resit/resit-report-page.md)
// APIs:
//   GET  /api/v1/assessment/reports/resit-application/preview
//   POST /api/v1/assessment/reports/resit-application/export

export const RESIT_REPORT_PAGE_SIZE = 15

export interface ResitReportFilters {
  intakeGuid?: string
  programGuid?: string
  campusGuid?: string
  courseUnitGuid?: string
  ueType?: number
  cw?: boolean
  ue?: boolean
  feePaid?: boolean
  examScheduled?: boolean
  search?: string
}

export interface ResitReportSummary {
  total: number
  feePaid: number
  feeUnpaid: number
  examScheduled: number
  examNotScheduled: number
}

export interface ResitReportRow {
  resitApplicationGuid: string
  studentGuid: string
  studentRegNo: string | null
  studentNum: string | null
  studentName: string | null
  programName: string | null
  programCode?: string | null
  campusName: string | null
  semesterName: string | null
  semesterCode: number | null
  courseUnitGuid: string
  unitCode: string | null
  unitName: string | null
  unitTypeName: string | null
  ueType: number
  cw: boolean
  ue: boolean
  feeStatus: number
  email: string | null
  phone: string | null
  examScheduled: boolean
}

export interface ResitReportPreview {
  summary: ResitReportSummary
  items: {
    items: ResitReportRow[]
    totalCount: number
    pageNumber: number
    pageSize: number
  }
  courseUnitCode: string | null
  courseUnitName: string | null
}

function buildPreviewQuery(
  filters: ResitReportFilters,
  pageNumber: number,
  pageSize: number,
): string {
  const params = new URLSearchParams()
  params.set('pageNumber', String(pageNumber))
  params.set('pageSize', String(pageSize))

  if (filters.intakeGuid) params.set('intakeGuid', filters.intakeGuid)
  if (filters.programGuid) params.set('programGuid', filters.programGuid)
  if (filters.campusGuid) params.set('campusGuid', filters.campusGuid)
  if (filters.courseUnitGuid) params.set('courseUnitGuid', filters.courseUnitGuid)
  if (filters.ueType === 0 || filters.ueType === 1) params.set('ueType', String(filters.ueType))
  if (typeof filters.cw === 'boolean') params.set('cw', String(filters.cw))
  if (typeof filters.ue === 'boolean') params.set('ue', String(filters.ue))
  if (typeof filters.feePaid === 'boolean') params.set('feePaid', String(filters.feePaid))
  if (typeof filters.examScheduled === 'boolean') params.set('examScheduled', String(filters.examScheduled))
  if (filters.search?.trim()) params.set('search', filters.search.trim())

  return params.toString()
}

export function getResitReportPreview(
  filters: ResitReportFilters,
  pageNumber = 1,
  pageSize = RESIT_REPORT_PAGE_SIZE,
): Promise<ResitReportPreview> {
  const qs = buildPreviewQuery(filters, pageNumber, pageSize)
  return apiGet<ResitReportPreview>(`/api/v1/assessment/reports/resit-application/preview?${qs}`)
}

export function exportResitReport(
  filters: ResitReportFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  const body = {
    intakeGuid: filters.intakeGuid || null,
    programGuid: filters.programGuid || null,
    campusGuid: filters.campusGuid || null,
    courseUnitGuid: filters.courseUnitGuid || null,
    ueType: filters.ueType === 0 || filters.ueType === 1 ? filters.ueType : null,
    cw: typeof filters.cw === 'boolean' ? filters.cw : null,
    ue: typeof filters.ue === 'boolean' ? filters.ue : null,
    feePaid: typeof filters.feePaid === 'boolean' ? filters.feePaid : null,
    examScheduled: typeof filters.examScheduled === 'boolean' ? filters.examScheduled : null,
    search: filters.search?.trim() || null,
  }

  return apiPostWithMessage<any>('/api/v1/assessment/reports/resit-application/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
