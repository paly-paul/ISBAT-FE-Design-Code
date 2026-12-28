import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// RPT-071 PH IA Marks Report (legacy frmRptPHIAMarks.aspx)
//   Spec: erp-docs/pages/assessment/ph-ia-marks-report-page.md
//   GET  /api/v1/assessment/reports/ph-ia-marks/programs      (assessment.phiamarksreport.get)
//   GET  /api/v1/assessment/reports/ph-ia-marks/course-units  (assessment.phiamarksreport.get)
//   GET  /api/v1/assessment/reports/ph-ia-marks/preview       (assessment.phiamarksreport.get)
//   POST /api/v1/assessment/reports/ph-ia-marks/export        (assessment.phiamarksreport.export)

export const PH_IA_MARKS_CATEGORIES = [
  { value: 1, label: 'Class Test' },
  { value: 2, label: 'Coursework' },
] as const

export interface PhIaMarksProgramPair {
  programGuid: string
  programCode: string
  programName: string
  semesterGuid: string
  semesterCode: number
  semesterName: string
}

export interface PhIaMarksProgramsResponse {
  intakeGuid: string
  items: PhIaMarksProgramPair[]
}

export interface PhIaMarksCourseUnit {
  courseUnitGuid: string
  unitCode: string
  unitName: string
}

export interface PhIaMarksFilters {
  programGuid: string
  semesterGuid: string
  courseUnitGuid: string
  category: number
}

export interface PhIaMarksRow {
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  mark: number | null
  maxMark: number | null
}

export interface PhIaMarksPreviewResponse {
  items: PhIaMarksRow[]
  totalCount: number
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_PROGRAMS: PhIaMarksProgramsResponse = {
  intakeGuid: '9e792ce3-9c8a-43cb-9678-b22ac7ccb4de',
  items: [
    {
      programGuid: '0fe40453-d90a-435d-9677-d49c9f27a1f5',
      programCode: 'HECF24',
      programName: 'Higher Education Certificate - F24',
      semesterGuid: '6ca6f4c8-1e68-478e-b6a1-25a9a1894009',
      semesterCode: 2,
      semesterName: 'Year One - Semester Two',
    },
  ],
}

const MOCK_UNITS: PhIaMarksCourseUnit[] = [
  {
    courseUnitGuid: '0932cbad-473a-4e52-829c-459d86943824',
    unitCode: 'HEC1208',
    unitName: 'Foundational Statistics',
  },
]

const MOCK_ROWS: PhIaMarksRow[] = [
  {
    studentGuid: '4fe7d2b3-676f-4461-9cbc-f0bfa8e12069',
    studentNumber: '011000001',
    studentName: 'STUDENT NAME',
    mark: 19,
    maxMark: 25,
  },
  {
    studentGuid: '7ab1d2b3-676f-4461-9cbc-f0bfa8e12070',
    studentNumber: '011000002',
    studentName: 'SECOND STUDENT',
    mark: 17.5,
    maxMark: 25,
  },
]

export async function getPhIaMarksPrograms(): Promise<PhIaMarksProgramsResponse> {
  if (MOCK_AUTH) return MOCK_PROGRAMS

  const res = await apiGet<PhIaMarksProgramsResponse | null>(
    '/api/v1/assessment/reports/ph-ia-marks/programs',
  )
  return {
    intakeGuid: res?.intakeGuid ?? '',
    items: res?.items ?? [],
  }
}

export async function getPhIaMarksCourseUnits(
  programGuid: string,
  semesterGuid: string,
): Promise<PhIaMarksCourseUnit[]> {
  if (MOCK_AUTH) return MOCK_UNITS

  const params = new URLSearchParams({
    programGuid,
    semesterGuid,
  })
  const res = await apiGet<PhIaMarksCourseUnit[] | null>(
    `/api/v1/assessment/reports/ph-ia-marks/course-units?${params.toString()}`,
  )
  return res ?? []
}

export async function getPhIaMarksPreview(
  filters: PhIaMarksFilters,
): Promise<PhIaMarksPreviewResponse> {
  if (MOCK_AUTH) {
    return {
      items: MOCK_ROWS,
      totalCount: MOCK_ROWS.length,
    }
  }

  const params = new URLSearchParams({
    programGuid: filters.programGuid,
    semesterGuid: filters.semesterGuid,
    courseUnitGuid: filters.courseUnitGuid,
    category: String(filters.category),
  })
  const res = await apiGet<PhIaMarksPreviewResponse | null>(
    `/api/v1/assessment/reports/ph-ia-marks/preview?${params.toString()}`,
  )
  return {
    items: res?.items ?? [],
    totalCount: res?.totalCount ?? 0,
  }
}

export async function exportPhIaMarksReport(
  filters: PhIaMarksFilters,
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return {
      job: mockQueueReportJob('assessment.ph-ia-marks', 'PH IA Marks Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    }
  }

  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/ph-ia-marks/export',
    {
      programGuid: filters.programGuid,
      semesterGuid: filters.semesterGuid,
      courseUnitGuid: filters.courseUnitGuid,
      category: filters.category,
    },
  )

  return {
    job: normalizeReportJob({
      reportType: 'assessment.ph-ia-marks',
      reportName: 'PH IA Marks Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
