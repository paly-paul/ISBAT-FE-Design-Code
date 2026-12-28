import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Resit IA Result Report — erp-docs/pages/assessment/resit/resit-ia-result-report-page.md.
// Not the Resit IA Result list (resitIaResults.ts), which has its own page and API.
//   GET  /api/v1/assessment/reports/resit-ia-result/course-units  (assessment.resitiaresultreport.get)
//   GET  /api/v1/assessment/reports/resit-ia-result/preview       (assessment.resitiaresultreport.get)
//   POST /api/v1/assessment/reports/resit-ia-result/export        (assessment.resitiaresultreport.export)

// Fixed list, no API. Sent as the number. There is no resit for Class Activity.
export type ResitIaReportCategory = 1 | 2
export const RESIT_IA_REPORT_CATEGORIES: { value: ResitIaReportCategory; label: string }[] = [
  { value: 1, label: 'Class Test' },
  { value: 2, label: 'Course Work' },
]

export const RESIT_IA_REPORT_PAGE_SIZE = 15
export const RESIT_IA_REPORT_MAX_VALUES = 50   // per GUID list
export const RESIT_IA_REPORT_MAX_SEARCH = 100

export interface ResitIaReportUnitScope {
  intakeGuid: string
  category: ResitIaReportCategory
  resitConfigGuid?: string   // omitted for every resit of the session
}

// Saved on Process (and on search) and reused for every later page and the export.
export interface ResitIaReportFilters extends ResitIaReportUnitScope {
  campusGuids: string[]
  programGuids: string[]
  courseUnitGuids: string[]
  search?: string
}

export interface ResitIaReportUnit {
  courseUnitGuid: string
  unitCode: string | null
  unitName: string | null
}

export interface ResitIaReportRow {
  studentNumber: string | null
  studentName: string | null
  programCode: string | null
  unitCode: string | null
  unitName: string | null
  markScored: number | null
  maxMark: number | null
}

export interface ResitIaReportPreview {
  items: ResitIaReportRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const MOCK_UNITS: ResitIaReportUnit[] = [
  { courseUnitGuid: 'mock-unit-1', unitCode: 'BNCS3104', unitName: 'Intellectual Property Rights' },
  { courseUnitGuid: 'mock-unit-2', unitCode: 'BBA1210', unitName: 'Business Statistics' },
]
const MOCK_NAMES = ['BAGUMA STEPHEN', 'SARAH NALULE', 'JOHN OKELLO', 'AMINA NAKATO']
const MOCK_ROWS: ResitIaReportRow[] = Array.from({ length: 34 }, (_, i) => {
  const unit = MOCK_UNITS[i % 2]
  const missing = i % 11 === 10
  return {
    studentNumber: missing ? null : `0112401${String(i + 10)}`,
    studentName: missing ? null : MOCK_NAMES[i % MOCK_NAMES.length],
    programCode: missing ? null : i % 2 ? 'BBAIBS22' : 'BSc.NCSF22',
    unitCode: unit.unitCode,
    unitName: unit.unitName,
    markScored: 10 + (i % 14) + (i % 3 === 0 ? 0.5 : 0),
    maxMark: 25,
  }
})

// Only units with at least one submitted resit mark for the scope.
export function getResitIaReportCourseUnits(scope: ResitIaReportUnitScope): Promise<ResitIaReportUnit[]> {
  if (MOCK_AUTH) return Promise.resolve(MOCK_UNITS)
  const params = new URLSearchParams({ intakeGuid: scope.intakeGuid, category: String(scope.category) })
  if (scope.resitConfigGuid) params.set('resitConfigGuid', scope.resitConfigGuid)
  return apiGet<ResitIaReportUnit[] | null>(`/api/v1/assessment/reports/resit-ia-result/course-units?${params.toString()}`)
    .then(data => data ?? [])
}

export function getResitIaReportPreview(filters: ResitIaReportFilters, pageNumber: number, pageSize = RESIT_IA_REPORT_PAGE_SIZE): Promise<ResitIaReportPreview> {
  if (MOCK_AUTH) {
    const term = filters.search?.toLowerCase()
    const units = new Set(MOCK_UNITS.filter(u => filters.courseUnitGuids.includes(u.courseUnitGuid)).map(u => u.unitCode))
    const rows = MOCK_ROWS
      .filter(r => !units.size || units.has(r.unitCode))
      .filter(r => !term || [r.studentNumber, r.studentName, r.programCode, r.unitCode, r.unitName].some(v => v?.toLowerCase().includes(term)))
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({
      items: rows.slice(start, start + pageSize), totalCount: rows.length, pageNumber, pageSize,
    }), 400))
  }
  const params = new URLSearchParams({ intakeGuid: filters.intakeGuid, category: String(filters.category) })
  if (filters.resitConfigGuid) params.set('resitConfigGuid', filters.resitConfigGuid)
  filters.campusGuids.forEach(g => params.append('campusGuids', g))
  filters.programGuids.forEach(g => params.append('programGuids', g))
  filters.courseUnitGuids.forEach(g => params.append('courseUnitGuids', g))
  if (filters.search) params.set('search', filters.search)
  params.set('pageNumber', String(pageNumber))
  params.set('pageSize', String(pageSize))
  return apiGet<ResitIaReportPreview | null>(`/api/v1/assessment/reports/resit-ia-result/preview?${params.toString()}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber, pageSize })
}

export function exportResitIaReport(filters: ResitIaReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('assessment.resit-ia-result', 'Resit IA Result Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  const list = (values: string[]) => (values.length ? values : null)
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/assessment/reports/resit-ia-result/export', {
    intakeGuid: filters.intakeGuid,
    category: filters.category,
    resitConfigGuid: filters.resitConfigGuid ?? null,
    campusGuids: list(filters.campusGuids),
    programGuids: list(filters.programGuids),
    courseUnitGuids: list(filters.courseUnitGuids),
    search: filters.search ?? null,
  }).then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
