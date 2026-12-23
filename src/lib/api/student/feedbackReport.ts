import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Admin Feedback Report (erp-docs/pages/students/feedback-report-page.md).
// Docs: academic-service/students/reports/
//   get-feedback-report-lecturers.md
//   get-feedback-report-units.md
//   get-feedback-report-preview.md
//   get-feedback-report-comments.md
//   post-feedback-report-export.md
//   post-feedback-report-comments-export.md

export interface FeedbackLecturerOption {
  lecturerGuid: string
  lecturerName: string | null
}

export interface FeedbackUnitOption {
  courseUnitGuid: string
  unitCode: string | null
  unitName: string | null
}

export interface FeedbackReportFilters {
  intakeGuid: string
  lecturerGuid: string
  unitGuid?: string
}

export interface FeedbackRatingRow {
  slNo: number
  question: string
  rating: string
}

export interface FeedbackRatingsPreview {
  heading: string
  lecturerName: string | null
  unitName: string | null
  rows: FeedbackRatingRow[]
  overallAverage: string | null
}

export interface FeedbackCommentRow {
  slNo: number
  question: string
  answer: string
  studentNumber: string | null
  studentName: string | null
  courseUnitCode: string | null
  courseUnitName: string | null
  programmeCode: string | null
  programmeName: string | null
}

export interface FeedbackCommentsPreview {
  heading: string
  lecturerName: string | null
  unitName: string | null
  rows: FeedbackCommentRow[]
}

const MOCK_LECTURERS: FeedbackLecturerOption[] = [
  { lecturerGuid: 'mock-lec-1', lecturerName: 'DR. JOHN MUKASA' },
  { lecturerGuid: 'mock-lec-2', lecturerName: 'MS. SARAH NANTUME' },
]

const MOCK_UNITS: FeedbackUnitOption[] = [
  { courseUnitGuid: 'mock-unit-1', unitCode: 'CSC3101', unitName: 'Database Systems' },
  { courseUnitGuid: 'mock-unit-2', unitCode: 'CSC4201', unitName: 'Software Engineering' },
]

const MOCK_RATING_ROWS: FeedbackRatingRow[] = [
  { slNo: 1, question: 'The lecturer was punctual', rating: '4.2' },
  { slNo: 2, question: 'The lecturer was well prepared', rating: '3.8' },
  { slNo: 3, question: 'The lecturer communicated clearly', rating: '4.0' },
  { slNo: 4, question: 'The lecturer was approachable', rating: '4.5' },
  { slNo: 5, question: 'The course material was relevant', rating: '3.9' },
  { slNo: 6, question: 'The assessments were fair', rating: '4.1' },
  { slNo: 7, question: 'Overall I am satisfied', rating: '4.3' },
]

const MOCK_COMMENT_ROWS: FeedbackCommentRow[] = [
  {
    slNo: 1,
    question: 'What did you find most valuable about this course?',
    answer: 'The practical labs were very helpful.',
    studentNumber: '2024/BSE/001',
    studentName: 'JANE NAMUTEBI',
    courseUnitCode: 'CSC3101',
    courseUnitName: 'Database Systems',
    programmeCode: 'BSE',
    programmeName: 'Bachelor of Software Engineering',
  },
]

/**
 * Fetches lecturers who have timetable entries in the selected intake.
 */
export function getFeedbackLecturers(intakeGuid: string, search?: string): Promise<FeedbackLecturerOption[]> {
  if (MOCK_AUTH) return Promise.resolve(MOCK_LECTURERS)
  const params = new URLSearchParams({ intakeGuid })
  if (search?.trim()) params.set('search', search.trim())
  return apiGet<FeedbackLecturerOption[] | null>(`/api/v1/students/reports/feedback/lecturers?${params.toString()}`)
    .then(data => data ?? [])
}

/**
 * Fetches course units taught by the selected lecturer in the selected intake.
 */
export function getFeedbackUnits(intakeGuid: string, lecturerGuid: string): Promise<FeedbackUnitOption[]> {
  if (MOCK_AUTH) return Promise.resolve(MOCK_UNITS)
  const params = new URLSearchParams({ intakeGuid, lecturerGuid })
  return apiGet<FeedbackUnitOption[] | null>(`/api/v1/students/reports/feedback/units?${params.toString()}`)
    .then(data => data ?? [])
}

/**
 * Fetches per-question average feedback ratings (up to 7 questions + overallAverage).
 */
export function getFeedbackRatingsPreview(filters: FeedbackReportFilters): Promise<FeedbackRatingsPreview> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      heading: 'FeedBack Report _ DR. JOHN MUKASA _ Database Systems',
      lecturerName: 'DR. JOHN MUKASA',
      unitName: filters.unitGuid ? 'Database Systems' : null,
      rows: MOCK_RATING_ROWS,
      overallAverage: '4.1',
    })
  }
  const params = new URLSearchParams({
    intakeGuid: filters.intakeGuid,
    lecturerGuid: filters.lecturerGuid,
  })
  if (filters.unitGuid) params.set('unitGuid', filters.unitGuid)

  return apiGet<FeedbackRatingsPreview | null>(`/api/v1/students/reports/feedback/preview?${params.toString()}`)
    .then(data => ({
      heading: data?.heading ?? 'FeedBack Report',
      lecturerName: data?.lecturerName ?? null,
      unitName: data?.unitName ?? null,
      rows: data?.rows ?? [],
      overallAverage: data?.overallAverage ?? null,
    }))
}

/**
 * Fetches open-ended descriptive comments for the same report scope.
 */
export function getFeedbackComments(filters: FeedbackReportFilters): Promise<FeedbackCommentsPreview> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      heading: 'FeedBack Report _ DR. JOHN MUKASA _ Database Systems',
      lecturerName: 'DR. JOHN MUKASA',
      unitName: filters.unitGuid ? 'Database Systems' : null,
      rows: MOCK_COMMENT_ROWS,
    })
  }
  const params = new URLSearchParams({
    intakeGuid: filters.intakeGuid,
    lecturerGuid: filters.lecturerGuid,
  })
  if (filters.unitGuid) params.set('unitGuid', filters.unitGuid)

  return apiGet<FeedbackCommentsPreview | null>(`/api/v1/students/reports/feedback/comments?${params.toString()}`)
    .then(data => ({
      heading: data?.heading ?? 'FeedBack Report',
      lecturerName: data?.lecturerName ?? null,
      unitName: data?.unitName ?? null,
      rows: data?.rows ?? [],
    }))
}

/**
 * Starts background Excel export for Ratings (FEEDBACK_REPORT).
 */
export function exportFeedbackRatings(filters: FeedbackReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('FEEDBACK_REPORT', 'Admin Feedback Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/students/reports/feedback/export', {
    intakeGuid: filters.intakeGuid,
    lecturerGuid: filters.lecturerGuid,
    unitGuid: filters.unitGuid || null,
  }).then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}

/**
 * Starts background Excel export for Comments (FEEDBACK_COMMENTS_REPORT).
 */
export function exportFeedbackComments(filters: FeedbackReportFilters): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('FEEDBACK_COMMENTS_REPORT', 'Admin Feedback Comments Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/students/reports/feedback/export/comments', {
    intakeGuid: filters.intakeGuid,
    lecturerGuid: filters.lecturerGuid,
    unitGuid: filters.unitGuid || null,
  }).then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
