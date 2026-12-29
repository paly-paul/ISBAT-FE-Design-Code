import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Batchwise Intake History Report (erp-docs/pages/students/batchwise-intake-history-report-page.md).
// Docs: academic-service/admission/reports/
//   get-batchwise-intake-history-report-preview.md
//   post-batchwise-intake-history-report-export.md

const BASE = '/api/v1/admissions/reports/batchwise-intake-history'

// One batch in one semester. The counts don't add up to a total: transfer,
// lateral entry and credit exemption students are also in activeStudents or passedOut.
export interface BatchwiseIntakeHistoryRow {
  batchGuid: string
  batchCode: string | null
  activeStudents: number
  passedOut: number
  yetToRegister: number
  dropOut: number
  programmeTransfer: number
  dropOutRejoin: number
  resumedStudents: number
  lateralEntry: number
  creditExemption: number
  semesterGuid: string | null
  semesterCode: number | null
  semesterName: string | null
  academicSessionGuid: string | null
  academicSessionCode: number | null
  academicSessionName: string | null
}

export interface BatchwiseIntakeHistoryPreview {
  intakeGuid: string
  intakeCode: number | null
  intakeName: string | null
  rows: BatchwiseIntakeHistoryRow[]
}

const MOCK_SESSIONS = [
  { code: 20241, name: 'Spring 2024' }, { code: 20242, name: 'Fall 2024' }, { code: 20251, name: 'Spring 2025' },
]
const MOCK_ROWS: BatchwiseIntakeHistoryRow[] = ['BBAS24DA', 'BSCCSS24DA', 'BSCITS24EA'].flatMap((batchCode, b) =>
  MOCK_SESSIONS.map((s, i) => ({
    batchGuid: `mock-bih-${b}`,
    batchCode,
    activeStudents: 38 - b * 6 - i * 2,
    passedOut: i * 4,
    yetToRegister: i,
    dropOut: i === 0 ? 0 : i + b,
    programmeTransfer: b === 1 && i === 1 ? 1 : 0,
    dropOutRejoin: i === 2 ? 1 : 0,
    resumedStudents: i === 2 ? b : 0,
    lateralEntry: i === 0 ? b : 0,
    creditExemption: i === 0 ? 3 : 0,
    semesterGuid: `mock-sem-${i + 1}`,
    semesterCode: i + 1,
    semesterName: `Semester ${i + 1}`,
    academicSessionGuid: `mock-ses-${i}`,
    academicSessionCode: s.code,
    academicSessionName: s.name,
  })))

// Every row in one call, already sorted by batch then semester; no paging.
export function getBatchwiseIntakeHistoryPreview(intakeGuid: string): Promise<BatchwiseIntakeHistoryPreview> {
  if (MOCK_AUTH) return Promise.resolve({ intakeGuid, intakeCode: 20241, intakeName: 'Spring 2024', rows: MOCK_ROWS })
  return apiGet<BatchwiseIntakeHistoryPreview | null>(`${BASE}/preview?${new URLSearchParams({ intakeGuid }).toString()}`)
    .then(data => ({
      intakeGuid: data?.intakeGuid ?? intakeGuid,
      intakeCode: data?.intakeCode ?? null,
      intakeName: data?.intakeName ?? null,
      rows: data?.rows ?? [],
    }))
}

// 202. The same intake again while a job is waiting or running returns that job.
export function exportBatchwiseIntakeHistoryReport(intakeGuid: string): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('BATCHWISE_INTAKE_HISTORY', 'Batchwise Intake History Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0] | null>(`${BASE}/export`, { intakeGuid })
    .then(({ data, message }) => ({
      job: normalizeReportJob({
        reportType: 'BATCHWISE_INTAKE_HISTORY',
        reportName: 'Batchwise Intake History Report',
        ...(data ?? {}),
        reportJobGuid: data?.reportJobGuid ?? '',
      }),
      message,
    }))
}
