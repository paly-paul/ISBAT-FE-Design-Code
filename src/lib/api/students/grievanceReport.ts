import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface PagedReport<T> {
  items: T[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

// Grievance Report — erp-docs/pages/students/grievance-report-page.md.
// Preview: GET /api/v1/students/reports/grievances/preview
// Export:  POST /api/v1/students/reports/grievances/export

export const GRIEVANCE_STATUS_OPTIONS = [
  { value: '1', label: 'Open' },
  { value: '2', label: 'Closed' },
  { value: '3', label: 'In Progress' },
  { value: '4', label: 'Pending' },
] as const

export interface GrievanceReportFilters {
  academicIntakeGuid?: string
  grievanceStatus?: number
}

export interface GrievanceReportRow {
  studentRegNo: string
  studentName: string
  programme: string
  batch: string
  courseUnit: string
  status: string
  receipt: string
  matchingCode: string | null
}

export interface GrievanceReportPreview {
  items: PagedReport<GrievanceReportRow>
}

export const GRIEVANCE_REPORT_PAGE_SIZE = 15

export function getGrievanceReportPreview(
  filters: GrievanceReportFilters,
  pageNumber = 1,
  pageSize = GRIEVANCE_REPORT_PAGE_SIZE,
): Promise<GrievanceReportPreview> {
  if (MOCK_AUTH) {
    const all: GrievanceReportRow[] = [
      {
        studentRegNo: '2026/BSAIT/0112',
        studentName: 'JOHN OKELLO',
        programme: 'BSAIT-S22 - Bachelor of Science in Applied Information Technology S22',
        batch: 'BAIT-S22-A',
        courseUnit: 'CSC3101 - Database Systems',
        status: 'Open',
        receipt: '1045023',
        matchingCode: '520241001',
      },
      {
        studentRegNo: '2026/HEC/0047',
        studentName: 'SARAH NALULE',
        programme: 'HEC-F24 - Higher Education Certificate F24',
        batch: 'HEC-F24-B',
        courseUnit: 'ENG1201 - Communication Skills',
        status: 'Closed',
        receipt: 'Not Paid',
        matchingCode: null,
      },
    ]
    const filtered = filters.grievanceStatus
      ? all.filter(r => {
          const match = GRIEVANCE_STATUS_OPTIONS.find(o => Number(o.value) === filters.grievanceStatus)
          return match ? r.status === match.label : true
        })
      : all
    return Promise.resolve({
      items: {
        items: filtered,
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
  if (filters.academicIntakeGuid) params.set('academicIntakeGuid', filters.academicIntakeGuid)
  if (filters.grievanceStatus != null) params.set('grievanceStatus', String(filters.grievanceStatus))

  return apiGet<GrievanceReportPreview>(`/api/v1/students/reports/grievances/preview?${params.toString()}`)
}

export function exportGrievanceReport(
  filters: GrievanceReportFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('GRIEVANCE_REPORT', 'Grievance Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/students/reports/grievances/export', {
    academicIntakeGuid: filters.academicIntakeGuid ?? null,
    grievanceStatus: filters.grievanceStatus ?? null,
  }).then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
