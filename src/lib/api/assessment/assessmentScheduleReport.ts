import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Assessment Schedule Report (RPT-088) — erp-docs/pages/assessment/assessment-schedule-report-page.md.
// Not the Exam Schedule Report (examScheduleReport.ts), which has its own page.
//   GET  /api/v1/assessment/reports/assessment-schedule/preview  (assessment.assessmentschedulereport.get)
//   POST /api/v1/assessment/reports/assessment-schedule/export   (assessment.assessmentschedulereport.export)

// Fixed lists, no API. Sent as the number.
export const ASSESSMENT_SCHEDULE_UNIT_TYPES = [
  { value: 1, label: 'Theory' },
  { value: 2, label: 'Practical' },
  { value: 3, label: 'Combined' },
  { value: 4, label: 'Project' },
] as const
export const ASSESSMENT_SCHEDULE_MODES = [
  { value: 0, label: 'Online' },
  { value: 1, label: 'Offline' },
] as const

export const ASSESSMENT_SCHEDULE_PAGE_SIZE = 15
export const ASSESSMENT_SCHEDULE_MAX_VALUES = 50   // per GUID list

// Saved on Process and reused for every later page and the export.
export interface AssessmentScheduleFilters {
  intakeGuids: string[]
  programGuids: string[]
  semesterGuids: string[]
  courseUnitGuids: string[]
  unitTypes: number[]
  modes: number[]
}

export interface AssessmentScheduleRow {
  programCode: string | null
  programName: string | null
  semesterName: string | null
  unitCode: string | null
  unitName: string | null
  theoryPractical: string | null
  mode: string | null
  // Ready-to-show text ("Not Scheduled", "Not Applicable" or the dates):
  // display as received, never parsed.
  ueExam: string | null
  cbtDate: string | null
  cwDate: string | null
  cbtAttendanceCount: number
  cwAttendanceCount: number
  ueAttendanceCount: number
  internalAssessmentGuid: string | null
  universityExamGuid: string | null
  testGuid: string | null
  courseworkGuids: string[] | null
}

export interface AssessmentSchedulePreview {
  items: AssessmentScheduleRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const MOCK_ROWS: AssessmentScheduleRow[] = Array.from({ length: 38 }, (_, i) => {
  const scheduled = i % 4 !== 3
  const project = i % 9 === 8
  return {
    programCode: 'BSc.VFXF25',
    programName: 'Bachelor of Science in Animation and Visual Effects - F25',
    semesterName: 'Year One - Semester One',
    unitCode: `BFX11${String(Math.floor(i / 2) + 1).padStart(2, '0')}-1`,
    unitName: 'BASICS OF COMPUTER AND OFFICE APPLICATION - THEORY & PRACTICAL',
    theoryPractical: project ? 'Project' : i % 2 ? 'Combined - Practical' : 'Combined - Theory',
    mode: scheduled ? (i % 5 === 0 ? 'Online' : 'Offline') : null,
    ueExam: scheduled ? '29/09/2026 10:00 - 13:00' : 'Not Scheduled',
    cbtDate: project ? 'Not Applicable' : scheduled ? '14/09/2026 10:00 - 21/09/2026 23:00' : 'Not Scheduled',
    cwDate: scheduled ? '14/09/2026 09:00 - 21/09/2026 23:00' : 'Not Scheduled',
    cbtAttendanceCount: scheduled && !project ? 39 : 0,
    cwAttendanceCount: scheduled ? 39 : 0,
    ueAttendanceCount: scheduled ? 34 : 0,
    internalAssessmentGuid: `mock-ia-${Math.floor(i / 2)}`,
    universityExamGuid: scheduled ? `mock-ue-${i}` : null,
    testGuid: null,
    courseworkGuids: [],
  }
})

export function getAssessmentSchedulePreview(filters: AssessmentScheduleFilters, pageNumber: number, pageSize = ASSESSMENT_SCHEDULE_PAGE_SIZE): Promise<AssessmentSchedulePreview> {
  if (MOCK_AUTH) {
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({
      items: MOCK_ROWS.slice(start, start + pageSize), totalCount: MOCK_ROWS.length, pageNumber, pageSize,
    }), 500))
  }
  const params = new URLSearchParams({ pageNumber: String(pageNumber), pageSize: String(pageSize) })
  for (const [key, values] of Object.entries(filters)) {
    for (const v of values) params.append(key, String(v))   // repeated keys
  }
  return apiGet<AssessmentSchedulePreview | null>(`/api/v1/assessment/reports/assessment-schedule/preview?${params.toString()}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber, pageSize })
}

export function exportAssessmentScheduleReport(filters: AssessmentScheduleFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('assessment.assessment-schedule', 'Assessment Schedule Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  const body = Object.fromEntries(Object.entries(filters).map(([key, values]) => [key, values.length ? values : null]))
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/assessment/reports/assessment-schedule/export', body)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
