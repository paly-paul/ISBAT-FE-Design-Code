import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/lib/api/client'
import { isHtmlEmpty, sanitizeRichContent, stripHtmlTags } from '@/components/RichTextEditor'
import { getSectionFilterOpts, questionSectionLabel } from '@/app/assessment/cw-qbank/ExistingQuestionsTable'
import { deleteQuestionBank, getQuestionBankCategories, postQuestionBankPreview } from '@/lib/api/assessment/questionBank'
import {
  getQuestions,
  getSingleQuestionCategories,
  getSingleQuestionCourseUnits,
} from '@/lib/api/assessment/questions'
import { getBulkCwSchedulePreview, getBulkMockSchedulePreview } from '@/lib/api/assessment/iaBulkSchedule'
import {
  finalizeStudent,
  getStudentsForEvaluation,
  normalizePendingUnit,
  normalizeQuestion,
  normalizeStudent,
  saveQuestionMark,
} from '@/lib/api/assessment/iaEvaluation'
import {
  deleteCwSubmission,
  getCwCourseUnits,
  getCwSubmissionSummary,
  reevaluateCwSubmission,
  reopenCwSubmission,
} from '@/lib/api/assessment/cwRectification'
import { cancelAttempt, grantExtraTime, searchExamCancelStudents } from '@/lib/api/assessment/examCancel'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiPost: vi.fn(),
    apiPostWithMessage: vi.fn(),
    apiPostForm: vi.fn(),
    apiPut: vi.fn(),
    apiDelete: vi.fn(),
    apiDeleteWithMessage: vi.fn(),
  }
})

describe('Group 2 — Assessment Structure (Utilities & APIs)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('cleans, checks emptiness, and strips rich HTML content cleanly', () => {
    expect(isHtmlEmpty('<p>&nbsp;   </p>')).toBe(true)
    expect(isHtmlEmpty('<p>Question 1</p>')).toBe(false)
    expect(sanitizeRichContent('<p>Hello</p><p><br></p>')).toBe('<p>Hello</p>')
    expect(stripHtmlTags('<p>Fee <b>due</b> &amp; payable</p>')).toBe('Fee due & payable')
  })

  it('maps question section labels and filters present sections', () => {
    expect(questionSectionLabel(1)).toBe('Sec A')
    expect(questionSectionLabel(2)).toBe('Sec B')
    expect(questionSectionLabel(3)).toBe('Sec C')
    expect(questionSectionLabel(9)).toBeNull()
    expect(getSectionFilterOpts([{ level: 3 }, { level: 1 }, { level: null }])).toEqual(['Sec A', 'Sec C'])
  })

  it('handles Question Bank categories, UE preview FormData, and delete params', async () => {
    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect(await getQuestionBankCategories()).toEqual([])

    vi.mocked(client.apiGet).mockResolvedValueOnce([
      { value: 1, name: 'CBT' },
      { value: 2, name: 'Course Work' },
      { value: 5, name: 'University Exam' },
    ])
    expect(await getQuestionBankCategories()).toEqual([
      { value: 1, name: 'Class Test' },
      { value: 2, name: 'Course Work' },
      { value: 5, name: 'University Exam' },
    ])

    vi.mocked(client.apiGet).mockResolvedValueOnce([
      { value: 1, name: 'Class Test' },
      { value: 2, name: 'Course Work' },
      { value: 3, name: 'Class Activity' },
      { value: 5, name: 'University Exam' },
    ])
    expect(await getSingleQuestionCategories()).toEqual([
      { value: 1, name: 'Class Test' },
      { value: 2, name: 'Course Work' },
      { value: 5, name: 'University Exam' },
    ])

    vi.mocked(client.apiPostForm).mockResolvedValueOnce([])
    const file = new File(['dummy'], 'qb.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    await postQuestionBankPreview({
      file,
      sheetName: 'Sheet1',
      courseUnitGuid: 'cu-1',
      category: 5,
      intakeGuid: 'in-1',
      universityExamType: 1,
    })
    const formArg = vi.mocked(client.apiPostForm).mock.calls[0][1] as FormData
    expect(formArg.get('UniversityExamType')).toBe('1')
    expect(formArg.get('Category')).toBe('5')

    vi.mocked(client.apiDeleteWithMessage).mockResolvedValueOnce({ data: true, message: 'Cleared!' })
    const delRes = await deleteQuestionBank('cu-1', 5, 'in-1', 0)
    expect(vi.mocked(client.apiDeleteWithMessage)).toHaveBeenCalledWith(
      '/api/v1/assessment/question-bank?courseUnitGuid=cu-1&category=5&intakeGuid=in-1&universityExamType=0',
    )
    expect(delRes).toEqual({ success: true, message: 'Cleared!' })
  })

  it('guards empty intake/unit on single questions APIs', async () => {
    expect(await getSingleQuestionCourseUnits('')).toEqual([])
    expect(await getQuestions('', 2, 'in-1')).toEqual([])
    expect(client.apiGet).not.toHaveBeenCalled()
  })

  it('sends term only for CW1 (not CW2/CA) and omits campusGuid when programme+semester set', async () => {
    vi.mocked(client.apiGet).mockResolvedValue({ scheduledCount: 0 })

    await getBulkCwSchedulePreview({
      academicIntakeGuid: 'in-1',
      programGuid: 'p-1',
      semesterGuid: 's-1',
      campusGuid: 'c-should-omit',
      cwNo: 1,
      term: 1,
    })
    expect(vi.mocked(client.apiGet).mock.calls[0][0]).toBe(
      '/api/v1/assessment/ia-bulk-cw-schedule/preview?academicIntakeGuid=in-1&cwNo=1&term=1&programGuid=p-1&semesterGuid=s-1',
    )

    await getBulkCwSchedulePreview({
      academicIntakeGuid: 'in-1',
      campusGuid: 'c-1',
      cwNo: 2,
      term: 2,
    })
    expect(vi.mocked(client.apiGet).mock.calls[1][0]).toBe(
      '/api/v1/assessment/ia-bulk-cw-schedule/preview?academicIntakeGuid=in-1&cwNo=2&campusGuid=c-1',
    )

    await getBulkMockSchedulePreview({ academicIntakeGuid: 'in-1', campusGuid: 'c-1' })
    expect(vi.mocked(client.apiGet).mock.calls[2][0]).toBe(
      '/api/v1/assessment/ia-bulk-mock-schedule/preview?academicIntakeGuid=in-1&campusGuid=c-1',
    )
  })
})

describe('Group 3 — IA Internal Assessment (Normalizers & APIs)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('normalizes IA Evaluation questions, students, and pending units', () => {
    const q = normalizeQuestion({ courseworkQuestionGuid: 'q-1', awardedMark: 7.5, fileUrl: 'https://s3/a.pdf' })
    expect(q.questionGuid).toBe('q-1')
    expect(q.mark).toBe(7.5)
    expect(q.maxMark).toBe(10)
    expect(q.answerFileName).toBe('Attached Submission')

    const s1 = normalizeStudent({ studentGuid: 'st-1', isEvaluated: true, mark: 12 })
    expect(s1.evaluationStatus).toBe('Evaluated')
    const s2 = normalizeStudent({ studentGuid: 'st-2', mark: null })
    expect(s2.evaluationStatus).toBe('Pending')

    const u = normalizePendingUnit({ courseworkOrTestGuid: 'cw-1', category: 3 })
    expect(u.categoryLabel).toBe('Course Work2')
  })

  it('guards missing IDs on IA evaluation calls and trims finalize comments', async () => {
    const emptyRoster = await getStudentsForEvaluation(2, '')
    expect(emptyRoster.students).toEqual([])

    await expect(saveQuestionMark(2, 'cw-1', 'st-1', 'undefined', 5)).rejects.toThrow(
      /Question ID is missing or invalid/i,
    )

    vi.mocked(client.apiPost).mockResolvedValueOnce({ totalMark: 14, totalMaxMark: 15 })
    await finalizeStudent(2, 'cw-1', 'st-1', '   ')
    expect(vi.mocked(client.apiPost)).toHaveBeenCalledWith(
      '/api/v1/assessment/internal-assessment-evaluations/2/cw-1/students/st-1/finalize',
      { comment: null },
    )
  })

  it('handles CW Rectification guards, null filtering, and status actions', async () => {
    expect(await getCwCourseUnits('')).toEqual([])
    expect(await getCwSubmissionSummary('', 'st-1')).toBeNull()

    vi.mocked(client.apiGet).mockResolvedValueOnce([
      { courseUnitGuid: 'u-1', courseUnitName: 'Networks', courseUnitCode: 'BIT101' },
      { courseUnitGuid: 'u-2', courseUnitName: 'null', courseUnitCode: 'BAD' },
    ])
    const units = await getCwCourseUnits('in-1')
    expect(units).toHaveLength(1)
    expect(units[0].courseUnitGuid).toBe('u-1')

    vi.mocked(client.apiDeleteWithMessage).mockResolvedValueOnce({ data: true, message: 'Deleted' })
    expect(await deleteCwSubmission('cw-1', 'st-1')).toEqual({ success: true, message: 'Deleted' })

    vi.mocked(client.apiPostWithMessage).mockResolvedValueOnce({ data: true, message: 'Reopened' })
    expect(await reopenCwSubmission('cw-1', 'st-1')).toEqual({ success: true, message: 'Reopened' })

    vi.mocked(client.apiPostWithMessage).mockResolvedValueOnce({ data: true, message: 'Cleared' })
    expect(await reevaluateCwSubmission('cw-1', 'st-1')).toEqual({ success: true, message: 'Cleared' })
  })

  it('handles Exam Cancel search fallback, attempt deletion, and extra time grant', async () => {
    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect(await searchExamCancelStudents('john')).toEqual([])

    vi.mocked(client.apiDeleteWithMessage).mockResolvedValueOnce({ data: true, message: 'Cancelled' })
    expect(await cancelAttempt('st-1', 'cu-1', 1)).toEqual({ deleted: true, message: 'Cancelled' })

    vi.mocked(client.apiPost).mockResolvedValueOnce({ balanceTimeSeconds: 900 })
    const res = await grantExtraTime('st-1', 'cu-1', 15)
    expect(res.balanceTimeSeconds).toBe(900)
  })
})
