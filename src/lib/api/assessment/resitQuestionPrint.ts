import { apiPostWithMessage, apiGet, apiGetBlob, apiDeleteWithMessage } from '@/lib/api/client'

// DELETE /theory and /practical are confirm-before-delete: without
// confirm=true they answer { data: false, message: "You are about to
// delete … Do you want to continue?" } and delete nothing; with it,
// { data: true, message: "Deleted successfully......!" }. The page needs
// both fields, so these use apiDeleteWithMessage (plain apiDelete returns
// only the bare boolean).
export interface ResitDeleteResponse {
  data: boolean
  message: string | null
}

function mockDelete(confirm?: boolean): Promise<ResitDeleteResponse> {
  return Promise.resolve(confirm
    ? { data: true, message: 'Deleted successfully......!' }
    : { data: false, message: 'You are about to delete the resit QP set of this unit. Do you want to continue?' })
}

export interface ResitParams {
  programGuid: string
  semesterGuid: string
  courseUnitGuid: string
  academicIntakeGuid: string
  questionBankIntakeGuid?: string // Mostly for theory
  ueType?: number // Booklet calls: 0 Theory, 1 Practical — print and every download must match
  confirm?: boolean
}

export interface ResitOutcomeResponse {
  // Known values: 'Printed' | 'Reprinted' | 'ScheduleNotSet' |
  // 'QuestionsNotAvailable' | 'ConfirmationRequired'. Typed loosely because
  // the backend can send other validation outcomes (or a numeric enum); the
  // page falls back to `message` for anything it doesn't recognise.
  outcome: string | number | null
  message?: string | null
}

export interface ResitBookletResponse {
  wasReprint?: boolean
  confirmationRequired: boolean
  message?: string
  totalStudentCount?: number
  addedStudentCount?: number
}

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// -- Dropdowns --
export interface ResitScheduledCourseUnitOption {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  programGuid: string
  programName: string
  semesterGuid: string
  semesterName: string
  theoryScheduled: boolean
  practicalScheduled: boolean
}

const MOCK_RESIT_SCHEDULED_UNITS: ResitScheduledCourseUnitOption[] = [
  {
    courseUnitGuid: 'cu-1',
    unitCode: 'CS101',
    unitName: 'Introduction to CS',
    programGuid: 'program-1',
    programName: 'Bachelor of Computer Science',
    semesterGuid: 'semester-1',
    semesterName: 'Year One - Semester One',
    theoryScheduled: true,
    practicalScheduled: false,
  },
  {
    courseUnitGuid: 'cu-2',
    unitCode: 'CS102',
    unitName: 'Practical CS',
    programGuid: 'program-1',
    programName: 'Bachelor of Computer Science',
    semesterGuid: 'semester-1',
    semesterName: 'Year One - Semester One',
    theoryScheduled: false,
    practicalScheduled: true,
  },
]

export function getResitScheduledUnits(): Promise<ResitScheduledCourseUnitOption[]> {
  if (MOCK_AUTH) return Promise.resolve(MOCK_RESIT_SCHEDULED_UNITS)
  return apiGet<ResitScheduledCourseUnitOption[] | null>(
    '/api/v1/assessment/resit-question-print/scheduled-units',
  ).then(data => {
    if (!Array.isArray(data)) {
      throw new Error('The scheduled course units response was invalid.')
    }
    return data
  })
}

// -- Theory Actions --
export async function postResitTheory(data: ResitParams): Promise<ResitOutcomeResponse> {
  if (MOCK_AUTH) return { outcome: 'Printed' as const, message: '' }
  const { data: resData, message: envMessage } = await apiPostWithMessage<any>('/api/v1/assessment/resit-question-print/theory', {
    programGuid: data.programGuid,
    semesterGuid: data.semesterGuid,
    courseUnitGuid: data.courseUnitGuid,
    academicIntakeGuid: data.academicIntakeGuid,
    questionBankIntakeGuid: data.questionBankIntakeGuid || data.academicIntakeGuid,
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
export function getResitTheoryPdf(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock pdf content'], { type: 'application/pdf' }), filename: 'mock-theory.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/resit-question-print/theory/pdf?${params.toString()}`)
}
export function getResitTheoryWord(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock word content'], { type: 'application/msword' }), filename: 'mock-theory.doc' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/resit-question-print/theory/word?${params.toString()}`)
}
export function deleteResitTheory(data: ResitParams): Promise<ResitDeleteResponse> {
  if (MOCK_AUTH) return mockDelete(data.confirm)
  const params = new URLSearchParams({
    programGuid: data.programGuid?.toUpperCase() || '',
    semesterGuid: data.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: data.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: data.academicIntakeGuid?.toUpperCase() || ''
  })
  if (data.confirm !== undefined) params.append('confirm', String(data.confirm))
  return apiDeleteWithMessage<boolean>(`/api/v1/assessment/resit-question-print/theory?${params.toString()}`)
}
export function getResitTheoryAnswerKey(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock answer key'], { type: 'application/pdf' }), filename: 'answer-key.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/resit-question-print/theory/answer-key?${params.toString()}`)
}

// One PDF per unit listing every distinct practical question printed for at
// least one student, with its answer (resit-question-print/
// get-practical-answer-key.md). Same four query params as the other
// downloads. 404 until the practical paper has been printed.
export function getResitPracticalAnswerKey(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock practical answer key'], { type: 'application/pdf' }), filename: 'ResitPracticalAnswerKey.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/resit-question-print/practical/answer-key?${params.toString()}`)
}

// -- Practical Actions --
export async function postResitPractical(data: ResitParams): Promise<ResitOutcomeResponse> {
  if (MOCK_AUTH) return { outcome: 'Printed' as const, message: '' }
  const { data: resData, message: envMessage } = await apiPostWithMessage<any>('/api/v1/assessment/resit-question-print/practical', {
    programGuid: data.programGuid,
    semesterGuid: data.semesterGuid,
    courseUnitGuid: data.courseUnitGuid,
    academicIntakeGuid: data.academicIntakeGuid,
    questionBankIntakeGuid: data.questionBankIntakeGuid || data.academicIntakeGuid,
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
export function getResitPracticalPdf(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock pdf content'], { type: 'application/pdf' }), filename: 'mock-practical.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/resit-question-print/practical/pdf?${params.toString()}`)
}
export function getResitPracticalWord(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock word content'], { type: 'application/msword' }), filename: 'mock-practical.doc' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  return apiGetBlob(`/api/v1/assessment/resit-question-print/practical/word?${params.toString()}`)
}
export function deleteResitPractical(data: ResitParams): Promise<ResitDeleteResponse> {
  if (MOCK_AUTH) return mockDelete(data.confirm)
  const params = new URLSearchParams({
    programGuid: data.programGuid?.toUpperCase() || '',
    semesterGuid: data.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: data.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: data.academicIntakeGuid?.toUpperCase() || ''
  })
  if (data.confirm !== undefined) params.append('confirm', String(data.confirm))
  return apiDeleteWithMessage<boolean>(`/api/v1/assessment/resit-question-print/practical?${params.toString()}`)
}

// -- Booklet Actions --
export async function postResitBooklet(data: ResitParams): Promise<ResitBookletResponse> {
  if (MOCK_AUTH) return { wasReprint: false, confirmationRequired: false, message: '', totalStudentCount: 10, addedStudentCount: 10 }
  const { data: resData, message: envMessage } = await apiPostWithMessage<ResitBookletResponse>('/api/v1/assessment/resit-booklet', {
    programGuid: data.programGuid,
    semesterGuid: data.semesterGuid,
    courseUnitGuid: data.courseUnitGuid,
    academicIntakeGuid: data.academicIntakeGuid,
    ueType: data.ueType ?? 0,
    confirm: Boolean(data.confirm),
  })
  return {
    ...resData,
    message: resData?.message || envMessage || '',
  }
}
export function getResitBookletPdf(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock booklet content'], { type: 'application/pdf' }), filename: 'mock-booklet.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  if (paramsObj.ueType !== undefined) params.append('ueType', String(paramsObj.ueType))
  return apiGetBlob(`/api/v1/assessment/resit-booklet/pdf?${params.toString()}`)
}
export function getResitBookletAttendancePdf(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock attendance'], { type: 'application/pdf' }), filename: 'attendance.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  if (paramsObj.ueType !== undefined) params.append('ueType', String(paramsObj.ueType))
  return apiGetBlob(`/api/v1/assessment/resit-booklet/attendance/pdf?${params.toString()}`)
}
export function getResitBookletCoverPdf(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock cover letter'], { type: 'application/pdf' }), filename: 'cover-letter.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  if (paramsObj.ueType !== undefined) params.append('ueType', String(paramsObj.ueType))
  return apiGetBlob(`/api/v1/assessment/resit-booklet/cover/pdf?${params.toString()}`)
}
export function getResitBookletConsolidatedPdf(paramsObj: ResitParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock mark sheet'], { type: 'application/pdf' }), filename: 'mark-sheet.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid?.toUpperCase() || '',
    semesterGuid: paramsObj.semesterGuid?.toUpperCase() || '',
    courseUnitGuid: paramsObj.courseUnitGuid?.toUpperCase() || '',
    academicIntakeGuid: paramsObj.academicIntakeGuid?.toUpperCase() || ''
  })
  if (paramsObj.ueType !== undefined) params.append('ueType', String(paramsObj.ueType))
  return apiGetBlob(`/api/v1/assessment/resit-booklet/consolidated/pdf?${params.toString()}`)
}
