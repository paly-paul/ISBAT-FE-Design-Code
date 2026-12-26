import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Course Unit Outline report (erp-docs/pages/academic/course-unit-outline-page.md).
// Docs: academic-service/academic/reports/
//   get-course-unit-outline-report-course-units.md
//   get-course-unit-outline-report-preview.md
//   post-course-unit-outline-report-export.md

const BASE = '/api/v1/academic/reports/course-unit-outline'

export interface OutlineCourseUnit {
  courseUnitGuid: string
  unitCode: string | null
  unitName: string | null
}

export interface CourseUnitOutlineRow {
  serialNumber: number
  chapter: number | null
  chapterName: string | null
  code: string | null
  description: string | null
  studySequence: number | null
  numberOfClasses: number | null
}

export interface CourseUnitOutlinePreview {
  intakeName: string | null
  courseUnitGuid: string
  unitCode: string | null
  unitName: string | null
  chapterCount: number
  approvalStatus: string | null
  // "Term 1", "Term 2", "Both", or null when planning records none.
  term: string | null
  facultyText: string | null
  // false: the unit has no topics. rows is [] and message holds the text to show.
  hasOutline: boolean
  message: string | null
  rows: CourseUnitOutlineRow[]
}

const MOCK_UNITS: OutlineCourseUnit[] = [
  { courseUnitGuid: 'mock-cuo-1', unitCode: 'BMI1104', unitName: 'Basic Computer Applications' },
  { courseUnitGuid: 'mock-cuo-2', unitCode: 'BMI1101', unitName: 'Human Anatomy & Physiology' },
]
const MOCK_ROWS: CourseUnitOutlineRow[] = [
  { serialNumber: 1, chapter: 1, chapterName: 'Introduction to Computers', code: 'BMI1104_1', description: 'Hardware, software and how they work together', studySequence: 1, numberOfClasses: 3 },
  { serialNumber: 2, chapter: 2, chapterName: 'Word Processing', code: 'BMI1104_2', description: 'Creating, formatting and printing documents', studySequence: 2, numberOfClasses: 2 },
]

// The units this user may pick; the server decides which.
export function getOutlineCourseUnits(): Promise<OutlineCourseUnit[]> {
  if (MOCK_AUTH) return Promise.resolve(MOCK_UNITS)
  return apiGet<OutlineCourseUnit[] | null>(`${BASE}/course-units`).then(data => data ?? [])
}

// The whole outline in one call. Never call it without a unit: a blank
// courseUnitGuid returns a 500.
export function getCourseUnitOutlinePreview(courseUnitGuid: string): Promise<CourseUnitOutlinePreview> {
  if (MOCK_AUTH) {
    const unit = MOCK_UNITS.find(u => u.courseUnitGuid === courseUnitGuid) ?? MOCK_UNITS[0]
    const hasOutline = unit === MOCK_UNITS[0]
    return Promise.resolve({
      ...unit,
      intakeName: 'Fall 2026',
      chapterCount: hasOutline ? MOCK_ROWS.length : 0,
      approvalStatus: 'Not Approved',
      term: hasOutline ? 'Term 1' : null,
      facultyText: hasOutline ? 'WINTERS MUTTAMBA (Term 1)' : '',
      hasOutline,
      message: hasOutline ? null : 'No outline has been added for this course unit.',
      rows: hasOutline ? MOCK_ROWS : [],
    })
  }
  return apiGet<CourseUnitOutlinePreview>(`${BASE}/preview?${new URLSearchParams({ courseUnitGuid }).toString()}`)
}

// 202 with a job; the file arrives through the Downloads list. Excel only.
export function exportCourseUnitOutlineReport(courseUnitGuid: string): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('COURSE_UNIT_OUTLINE', 'Course Unit Outline'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>(`${BASE}/export`, { courseUnitGuid })
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
