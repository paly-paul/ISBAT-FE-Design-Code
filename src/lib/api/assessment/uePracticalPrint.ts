import { apiGet, apiPostWithMessage, apiGetBlob, apiDeleteWithMessage } from '@/lib/api/client'
import { UeScheduledPart } from '@/lib/api/assessment/ueMaterialPrint'

export interface UePracticalPrintParams {
  programGuid: string
  semesterGuid: string
  courseUnitGuid: string
  intakeGuid: string
  streamGuid?: string | null
  confirm?: boolean
}

// The outcome enum may arrive by name or by number (0 Printed, 1 Reprinted,
// 2 ExamRuleNotSet, 3 QuestionsNotAvailable, 4 ConfirmationRequired) — the
// page handles both.
export interface UePracticalOutcomeResponse {
  outcome: 'Printed' | 'Reprinted' | 'ExamRuleNotSet' | 'QuestionsNotAvailable' | 'ConfirmationRequired' | 0 | 1 | 2 | 3 | 4
  message?: string
}

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// One course unit under one programme and semester, with its practical exam.
export interface UePracticalScheduledUnit extends UeScheduledPart {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  programGuid: string
  programName: string
  semesterGuid: string
  semesterName: string
}

const mockScheduledUnits: UePracticalScheduledUnit[] = [
  { courseUnitGuid: 'cu-prac-1', unitCode: 'CS102', unitName: 'Computer Lab I', programGuid: 'prog-1', programName: 'BSc Computer Science', semesterGuid: 'sem-1', semesterName: 'Year One - Semester One', universityExamGuid: 'ue-1', examDate: null, startTime: null, endTime: null },
]

// GET /assessment/ue-practical-qp-print/scheduled-units (get-scheduled-units.md):
// Practical units, and Combined units whose practical exam is scheduled. Fills
// the Programme, Semester and Course Unit dropdowns from one list.
export function getUePracticalScheduledUnits(intakeGuid: string): Promise<UePracticalScheduledUnit[]> {
  if (MOCK_AUTH) return Promise.resolve(mockScheduledUnits)
  const params = new URLSearchParams({ intakeGuid })
  return apiGet<UePracticalScheduledUnit[] | null>(`/api/v1/assessment/ue-practical-qp-print/scheduled-units?${params.toString()}`)
    .then(data => data ?? [])
}

export async function printUeQuestionPractical(data: UePracticalPrintParams): Promise<UePracticalOutcomeResponse> {
  if (MOCK_AUTH) return { outcome: 'Printed' as const, message: '' }
  const { data: resData, message: envMessage } = await apiPostWithMessage<any>('/api/v1/assessment/ue-question-print/practical', {
    programGuid: data.programGuid,
    semesterGuid: data.semesterGuid,
    courseUnitGuid: data.courseUnitGuid,
    intakeGuid: data.intakeGuid,
    ...(data.streamGuid ? { streamGuid: data.streamGuid } : {}),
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

export function downloadUeQuestionPracticalPdf(paramsObj: UePracticalPrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock pdf content'], { type: 'application/pdf' }), filename: 'mock-practical.pdf' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid || '',
    semesterGuid: paramsObj.semesterGuid || '',
    courseUnitGuid: paramsObj.courseUnitGuid || '',
    intakeGuid: paramsObj.intakeGuid || ''
  })
  if (paramsObj.streamGuid) params.append('streamGuid', paramsObj.streamGuid)
  return apiGetBlob(`/api/v1/assessment/ue-question-print/practical/pdf?${params.toString()}`)
}

export function downloadUeQuestionPracticalWord(paramsObj: UePracticalPrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ blob: new Blob(['mock word content'], { type: 'application/msword' }), filename: 'mock-practical.doc' })
  const params = new URLSearchParams({
    programGuid: paramsObj.programGuid || '',
    semesterGuid: paramsObj.semesterGuid || '',
    courseUnitGuid: paramsObj.courseUnitGuid || '',
    intakeGuid: paramsObj.intakeGuid || ''
  })
  if (paramsObj.streamGuid) params.append('streamGuid', paramsObj.streamGuid)
  return apiGetBlob(`/api/v1/assessment/ue-question-print/practical/word?${params.toString()}`)
}

export function deleteUeQuestionPractical(data: UePracticalPrintParams) {
  if (MOCK_AUTH) return Promise.resolve({ data: true, message: 'Deleted successfully' })
  const params = new URLSearchParams({
    programGuid: data.programGuid || '',
    semesterGuid: data.semesterGuid || '',
    courseUnitGuid: data.courseUnitGuid || '',
    intakeGuid: data.intakeGuid || ''
  })
  if (data.streamGuid) params.append('streamGuid', data.streamGuid)
  if (data.confirm !== undefined) params.append('confirm', String(data.confirm))
  // The confirm step answers `data: false` + a "You are about to delete…"
  // message (delete-practical.md) — plain apiDelete drops the message and
  // returns the bare boolean, so callers need both.
  return apiDeleteWithMessage<boolean>(`/api/v1/assessment/ue-question-print/practical?${params.toString()}`)
}
