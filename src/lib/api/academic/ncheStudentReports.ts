import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// NCHE Student Reports (erp-docs/pages/academic/nche-student-reports-page.md)
//   GET  /api/v1/academic/reports/nche-students/list          (academic.nchestudentreport.get)
//   GET  /api/v1/academic/reports/nche-students/age           (academic.nchestudentreport.get)
//   GET  /api/v1/academic/reports/nche-students/hec           (academic.nchestudentreport.get)
//   GET  /api/v1/academic/reports/nche-students/international (academic.nchestudentreport.get)
//   POST /api/v1/academic/reports/nche-students/export        (academic.nchestudentreport.export)

export type NcheStudentReportTab = 'list' | 'age' | 'hec' | 'international'

export type NcheStudentReportExportType = 'List' | 'Age' | 'Hec' | 'International'

export const ALL_NCHE_STUDENT_EXPORT_REPORTS: NcheStudentReportExportType[] = [
  'List',
  'Age',
  'Hec',
  'International',
]

export interface NcheStudentListRow {
  slNo: number
  studentNumber: string
  studentName: string
  programme: string | null
  level: string | null
  cluster: string | null
  academicSession: number | string | null
  gender: string
  dob: string | null
  country: string | null
}

export interface NcheStudentListPreviewResponse {
  rows: NcheStudentListRow[]
}

export interface NcheStudentAgeColumn {
  year: number
  gender: string
}

export interface NcheStudentAgeRow {
  ageGroup: string
  counts: number[]
  total: number
}

export interface NcheStudentAgePreviewResponse {
  columns: NcheStudentAgeColumn[]
  rows: NcheStudentAgeRow[]
}

export interface NcheStudentHecColumn {
  nationality: string
  gender: string
}

export interface NcheStudentHecRow {
  categoryName: string
  counts: number[]
}

export interface NcheStudentHecPreviewResponse {
  columns: NcheStudentHecColumn[]
  rows: NcheStudentHecRow[]
}

export interface NcheStudentInternationalColumn {
  levelName: string
  gender: string
}

export interface NcheStudentInternationalRow {
  countryName: string
  counts: number[]
}

export interface NcheStudentInternationalPreviewResponse {
  columns: NcheStudentInternationalColumn[]
  rows: NcheStudentInternationalRow[]
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_LIST_PREVIEW: NcheStudentListPreviewResponse = {
  rows: [
    {
      slNo: 1,
      studentNumber: 'ISB001',
      studentName: 'Sample Student',
      programme: 'BBA',
      level: 'Bachelors',
      cluster: 'Business, Administration, Management',
      academicSession: 20261,
      gender: 'Female',
      dob: '2003-05-04T00:00:00',
      country: 'Kenya',
    },
  ],
}

const MOCK_AGE_PREVIEW: NcheStudentAgePreviewResponse = {
  columns: [
    { year: 1, gender: 'M' },
    { year: 1, gender: 'F' },
    { year: 2, gender: 'F' },
  ],
  rows: [
    { ageGroup: '18 or less', counts: [1, 0, 0], total: 1 },
    { ageGroup: '20', counts: [1, 1, 0], total: 2 },
    { ageGroup: '35-39', counts: [0, 0, 1], total: 1 },
    { ageGroup: 'Total', counts: [2, 1, 1], total: 4 },
  ],
}

const MOCK_HEC_PREVIEW: NcheStudentHecPreviewResponse = {
  columns: [
    { nationality: 'Ugandans', gender: 'M' },
    { nationality: 'Ugandans', gender: 'F' },
    { nationality: 'Non-Ugandans', gender: 'M' },
  ],
  rows: [
    { categoryName: 'HEC - Business', counts: [12, 8, 1] },
    { categoryName: 'HEC - Health Science', counts: [4, 7, 0] },
  ],
}

const MOCK_INTERNATIONAL_PREVIEW: NcheStudentInternationalPreviewResponse = {
  columns: [
    { levelName: 'Bachelors', gender: 'M' },
    { levelName: 'Bachelors', gender: 'F' },
    { levelName: 'Diploma', gender: 'F' },
  ],
  rows: [
    { countryName: 'Kenya', counts: [12, 8, 0] },
  ],
}

function buildIntakeQuery(intakeGuids: string[]): string {
  const params = new URLSearchParams()
  for (const guid of intakeGuids) {
    if (guid) params.append('intakeGuids', guid)
  }
  return params.toString()
}

async function fetchNchePreview<T>(endpoint: string, intakeGuids: string[], mockData: T): Promise<T | null> {
  if (MOCK_AUTH) {
    return mockData
  }
  return apiGet<T | null>(`/api/v1/academic/reports/nche-students/${endpoint}?${buildIntakeQuery(intakeGuids)}`)
}

export async function getNcheStudentsListPreview(
  intakeGuids: string[],
): Promise<NcheStudentListPreviewResponse> {
  const res = await fetchNchePreview('list', intakeGuids, MOCK_LIST_PREVIEW)
  return {
    rows: res?.rows ?? [],
  }
}

export async function getNcheStudentsAgePreview(
  intakeGuids: string[],
): Promise<NcheStudentAgePreviewResponse> {
  const res = await fetchNchePreview('age', intakeGuids, MOCK_AGE_PREVIEW)
  return {
    columns: res?.columns ?? [],
    rows: res?.rows ?? [],
  }
}

export async function getNcheStudentsHecPreview(
  intakeGuids: string[],
): Promise<NcheStudentHecPreviewResponse> {
  const res = await fetchNchePreview('hec', intakeGuids, MOCK_HEC_PREVIEW)
  return {
    columns: res?.columns ?? [],
    rows: res?.rows ?? [],
  }
}

export async function getNcheStudentsInternationalPreview(
  intakeGuids: string[],
): Promise<NcheStudentInternationalPreviewResponse> {
  const res = await fetchNchePreview('international', intakeGuids, MOCK_INTERNATIONAL_PREVIEW)
  return {
    columns: res?.columns ?? [],
    rows: res?.rows ?? [],
  }
}

export async function exportNcheStudentReports(
  intakeGuids: string[],
  reports: NcheStudentReportExportType[],
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return {
      job: mockQueueReportJob('NCHE_STUDENT_REPORTS', 'NCHE Student Reports'),
      message: 'Export started. You will be notified when it is ready to download.',
    }
  }

  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/academic/reports/nche-students/export',
    { intakeGuids, reports },
  )

  return {
    job: normalizeReportJob({
      reportType: 'NCHE_STUDENT_REPORTS',
      reportName: 'NCHE Student Reports',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
