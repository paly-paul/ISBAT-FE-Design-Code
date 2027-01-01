import { apiPostWithMessage, apiGet, apiGetBlob, apiDeleteWithMessage } from '@/lib/api/client'

export interface UePrintParams {
  programGuid: string
  semesterGuid: string
  courseUnitGuid: string
  intakeGuid: string
  streamGuid?: string | null
  confirm?: boolean
}

export interface UeOutcomeResponse {
  outcome: 'Printed' | 'Reprinted' | 'ExamRuleNotSet' | 'QuestionsNotAvailable' | 'ConfirmationRequired'
  message?: string
}

export interface UeBookletResponse {
  confirmationRequired: boolean
  message?: string
  wasReprint?: boolean
  totalStudentCount?: number
  addedStudentCount?: number
}

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// UE paper types a unit can be printed as: 0 = Theory, 1 = Practical.
export const UE_TYPE = { Theory: 0, Practical: 1 } as const

export interface UeQuestionPrintCourseUnit {
  courseUnitGuid: string
  courseUnitCode: string
  courseUnitName: string
  unitTypeName?: string
  semesterGuid?: string | null
  streamGuid?: string | null
  // [0] Theory, [1] Practical, [0, 1] Combined, null for Project / no type
  // (get-course-units.md, 2026-11-17). Only a unit with both offers the
  // Theory/Practical choice.
  allowedUeTypes?: number[] | null
}

// -- Dropdowns --
export function fetchUeCourseUnits(
  endpoint: string,
  programGuid: string,
  semesterGuid: string,
  intakeGuid?: string,
  unitTypes?: string[],
  mockUnits: UeQuestionPrintCourseUnit[] = [
    { courseUnitGuid: 'cu-1', courseUnitCode: 'CS101', courseUnitName: 'Introduction to CS', unitTypeName: 'Theory', allowedUeTypes: [0] },
    { courseUnitGuid: 'cu-2', courseUnitCode: 'CS103', courseUnitName: 'Advanced CS', unitTypeName: 'Combined', allowedUeTypes: [0, 1] }
  ]
): Promise<UeQuestionPrintCourseUnit[]> {
  if (MOCK_AUTH) return Promise.resolve(mockUnits)
  const params = new URLSearchParams({
    programGuid: programGuid?.toUpperCase() || '',
    semesterGuid: semesterGuid?.toUpperCase() || ''
  })
  if (intakeGuid) {
    params.append('intakeGuid', intakeGuid.toUpperCase())
  }
  if (unitTypes && unitTypes.length > 0) {
    unitTypes.forEach(ut => params.append('unitTypes', ut))
  }
  return apiGet<UeQuestionPrintCourseUnit[]>(`${endpoint}?${params.toString()}`)
    .then(data => data ?? [])
}

export function getUeQuestionPrintCourseUnits(
  programGuid: string,
  semesterGuid: string,
  intakeGuid?: string,
  unitTypes?: string[]
): Promise<UeQuestionPrintCourseUnit[]> {
  return fetchUeCourseUnits(
    '/api/v1/assessment/ue-question-print/course-units',
    programGuid,
    semesterGuid,
    intakeGuid,
    unitTypes
  )
}

export function getUeBookletCourseUnits(
  programGuid: string,
  semesterGuid: string,
  intakeGuid?: string,
  unitTypes?: string[]
): Promise<UeQuestionPrintCourseUnit[]> {
  return fetchUeCourseUnits(
    '/api/v1/assessment/ue-booklet/course-units',
    programGuid,
    semesterGuid,
    intakeGuid,
    unitTypes,
    [{ courseUnitGuid: 'cu-proj-1', courseUnitCode: 'PRJ401', courseUnitName: 'Final Year Project', unitTypeName: 'Project', allowedUeTypes: null }]
  )
}

// -- Scheduled units (University Exam Material Print page) --
// One scheduled part (theory or practical) of a unit's exam. Date and times
// are East Africa Time and can each be null.
export interface UeScheduledPart {
  universityExamGuid: string
  examDate: string | null
  startTime: string | null
  endTime: string | null
}

// One course unit under one programme and semester; a Combined unit is one row.
export interface UeMaterialScheduledUnit {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  programGuid: string
  programName: string
  semesterGuid: string
  semesterName: string
  theory: UeScheduledPart | null
  practical: UeScheduledPart | null
}

const mockScheduledPart: UeScheduledPart = { universityExamGuid: 'ue-1', examDate: null, startTime: null, endTime: null }
const mockScheduledUnits: UeMaterialScheduledUnit[] = [
  { courseUnitGuid: 'cu-1', unitCode: 'CS101', unitName: 'Introduction to CS', programGuid: 'prog-1', programName: 'BSc Computer Science', semesterGuid: 'sem-1', semesterName: 'Year One - Semester One', theory: mockScheduledPart, practical: null },
  { courseUnitGuid: 'cu-2', unitCode: 'CS103', unitName: 'Advanced CS', programGuid: 'prog-1', programName: 'BSc Computer Science', semesterGuid: 'sem-2', semesterName: 'Year One - Semester Two', theory: mockScheduledPart, practical: { ...mockScheduledPart, universityExamGuid: 'ue-2' } },
]

// GET /assessment/ue-material-print/scheduled-units (get-scheduled-units.md):
// fills the Programme, Semester and Course Unit dropdowns from one list.
export function getUeMaterialPrintScheduledUnits(intakeGuid: string): Promise<UeMaterialScheduledUnit[]> {
  if (!intakeGuid) return Promise.resolve([])
  if (MOCK_AUTH) return Promise.resolve(mockScheduledUnits)
  const params = new URLSearchParams({ intakeGuid })
  return apiGet<UeMaterialScheduledUnit[] | null>(`/api/v1/assessment/ue-material-print/scheduled-units?${params.toString()}`)
    .then(data => data ?? [])
}

// GET /assessment/ue-question-print/scheduled-units (get-scheduled-units.md):
// the same list and row shape for the University Exam Question Print page.
export function getUeQuestionPrintScheduledUnits(intakeGuid: string): Promise<UeMaterialScheduledUnit[]> {
  if (MOCK_AUTH) return Promise.resolve(mockScheduledUnits)
  const params = new URLSearchParams({ intakeGuid })
  return apiGet<UeMaterialScheduledUnit[] | null>(`/api/v1/assessment/ue-question-print/scheduled-units?${params.toString()}`)
    .then(data => data ?? [])
}

// One Project unit under one programme and semester, with its exam.
export type UeProjectScheduledUnit = Omit<UeMaterialScheduledUnit, 'theory' | 'practical'> & UeScheduledPart

// GET /assessment/ue-project-booklet/scheduled-units (get-scheduled-units.md):
// the same single list for the University Exam Project Booklet Print page.
export function getUeProjectScheduledUnits(intakeGuid: string): Promise<UeProjectScheduledUnit[]> {
  if (MOCK_AUTH) {
    return Promise.resolve([
      { courseUnitGuid: 'cu-proj-1', unitCode: 'PRJ401', unitName: 'Final Year Project', programGuid: 'prog-1', programName: 'BSc Computer Science', semesterGuid: 'sem-1', semesterName: 'Year Three - Semester Two', ...mockScheduledPart },
    ])
  }
  const params = new URLSearchParams({ intakeGuid })
  return apiGet<UeProjectScheduledUnit[] | null>(`/api/v1/assessment/ue-project-booklet/scheduled-units?${params.toString()}`)
    .then(data => data ?? [])
}

// A moment on the exam date, as East Africa Time wherever the browser is.
function examMoment(part: UeScheduledPart, time: string): number {
  return Date.parse(`${part.examDate!.slice(0, 10)}T${time.slice(0, 8)}+03:00`)
}

// No date: never started. No start time: midnight.
export function hasUeExamStarted(part: UeScheduledPart, now: number): boolean {
  return !!part.examDate && now >= examMoment(part, part.startTime ?? '00:00:00')
}

// No date: never ended. No end time: the end of that day.
export function hasUeExamEnded(part: UeScheduledPart, now: number): boolean {
  return !!part.examDate && now > examMoment(part, part.endTime ?? '23:59:59')
}

// -- Theory Actions --
export async function printUeQuestionTheory(data: UePrintParams): Promise<UeOutcomeResponse> {
  if (MOCK_AUTH) return { outcome: 'Printed' as const, message: '' }
  const { data: resData, message: envMessage } = await apiPostWithMessage<any>('/api/v1/assessment/ue-question-print/theory', {
    programGuid: data.programGuid,
    semesterGuid: data.semesterGuid,
    courseUnitGuid: data.courseUnitGuid,
    intakeGuid: data.intakeGuid,
    confirm: Boolean(data.confirm),
  })
  if (resData && typeof resData === 'object') {
    return {
      ...resData,
      outcome: resData.outcome ?? resData.Outcome,
      message: resData.message || envMessage || '',
    }
  }
  return {
    outcome: resData,
    message: envMessage || '',
  }
}

export function downloadUeQuestionTheoryPdf(paramsObj: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock pdf content'], { type: 'application/pdf' }), filename: 'mock-theory.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: paramsObj.intakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/ue-question-print/theory/pdf?${params.toString()}`)
}

export function downloadUeQuestionTheoryWord(paramsObj: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock word content'], { type: 'application/msword' }), filename: 'mock-theory.doc' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: paramsObj.intakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/ue-question-print/theory/word?${params.toString()}`)
}

export function deleteUeQuestionTheory(data: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ data: true, message: 'Deleted successfully' })
  const params = new URLSearchParams({
    programGuid: data.programGuid?.toUpperCase() || '',
    semesterGuid: data.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: data.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: data.intakeGuid?.toUpperCase() || ''
  })
  if (data.confirm !== undefined) params.append('confirm', String(data.confirm))
  // Callers need both `data` (false = confirm step) and the message.
  return apiDeleteWithMessage<boolean>(`/api/v1/assessment/ue-question-print/theory?${params.toString()}`)
}

export function downloadUeQuestionTheoryAnswerKey(paramsObj: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock answer key'], { type: 'application/pdf' }), filename: 'answer-key.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: paramsObj.intakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/ue-question-print/theory/answer-key?${params.toString()}`)
}

// One PDF per unit listing every distinct practical question printed for at
// least one student, with its answer (get-practical-answer-key.md). Covers
// Combined and Practical-only units. 404 until the practical paper has been
// printed: "Practical question paper has not been printed for this
// program/semester/unit."
export function downloadUePracticalAnswerKey(paramsObj: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock practical answer key'], { type: 'application/pdf' }), filename: 'PracticalAnswerKey.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: paramsObj.intakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/ue-question-print/practical/answer-key?${params.toString()}`)
}

// -- Booklet Actions --
export async function printUeBooklet(data: UePrintParams): Promise<UeBookletResponse> {
  if (MOCK_AUTH) return { confirmationRequired: false, message: '', wasReprint: false, totalStudentCount: 42, addedStudentCount: 0 }
  const { data: resData, message: envMessage } = await apiPostWithMessage<UeBookletResponse>('/api/v1/assessment/ue-booklet', {
    programGuid: data.programGuid,
    semesterGuid: data.semesterGuid,
    courseUnitGuid: data.courseUnitGuid,
    intakeGuid: data.intakeGuid,
    ...(data.streamGuid ? { streamGuid: data.streamGuid } : {}),
    confirm: Boolean(data.confirm),
  })
  return {
    ...resData,
    message: resData?.message || envMessage || '',
  }
}

export function downloadUeBookletPdf(paramsObj: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock pdf content'], { type: 'application/pdf' }), filename: 'mock-booklet.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: paramsObj.intakeGuid?.toUpperCase() || ''
  })
  if (paramsObj.streamGuid) params.append('streamGuid', paramsObj.streamGuid)
  return apiGetBlob(`/api/v1/assessment/ue-booklet/pdf?${params.toString()}`)
}

export function downloadUeBookletAttendance(paramsObj: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock attendance'], { type: 'application/pdf' }), filename: 'attendance.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: paramsObj.intakeGuid?.toUpperCase() || ''
  })
  if (paramsObj.streamGuid) params.append('streamGuid', paramsObj.streamGuid)
  return apiGetBlob(`/api/v1/assessment/ue-booklet/attendance/pdf?${params.toString()}`)
}

export function downloadUeBookletCover(paramsObj: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock cover'], { type: 'application/pdf' }), filename: 'cover.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: paramsObj.intakeGuid?.toUpperCase() || ''
  })
  if (paramsObj.streamGuid) params.append('streamGuid', paramsObj.streamGuid)
  return apiGetBlob(`/api/v1/assessment/ue-booklet/cover/pdf?${params.toString()}`)
}

// -- Mark Sheet --
export function downloadUeConsolidatedMarkSheet(paramsObj: UePrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock marksheet'], { type: 'application/pdf' }), filename: 'marksheet.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    intakeGuid: paramsObj.intakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/consolidated-mark-sheet/pdf?${params.toString()}`)
}
