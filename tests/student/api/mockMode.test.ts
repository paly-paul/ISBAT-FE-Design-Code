// Mock mode tests for Student module APIs (`NEXT_PUBLIC_AUTH_MOCK = 'true'`).
// Sets the env flag before module imports execute via vi.hoisted and asserts
// zero network calls pass through client.ts while offline validation/state works.
import { afterAll, describe, expect, it, vi } from 'vitest'

const savedMockEnv = vi.hoisted(() => {
  const was = process.env.NEXT_PUBLIC_AUTH_MOCK
  process.env.NEXT_PUBLIC_AUTH_MOCK = 'true'
  return was
})
afterAll(() => {
  process.env.NEXT_PUBLIC_AUTH_MOCK = savedMockEnv
})

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPostWithMessage: vi.fn(),
  apiPostForm: vi.fn(),
  apiPut: vi.fn(),
  apiPutForm: vi.fn(),
  apiDelete: vi.fn(),
}))

import { apiDelete, apiGet, apiPost, apiPostForm, apiPostWithMessage, apiPut, apiPutForm } from '@/lib/api/client'
import { sendBulkEmail } from '@/lib/api/student/bulkEmail'
import { updateExamGrievanceStatus } from '@/lib/api/student/examGrievances'
import { addExitSurveyQuestion, copyPreviousExitSurvey, getCurrentExitSurvey, updateExitSurveyQuestion } from '@/lib/api/student/exitSurveyMaster'
import { createFeedback, deleteFeedback, updateFeedbackQuestion } from '@/lib/api/student/feedbackMaster'
import { applyLearningModeChange, approveLearningModeChange } from '@/lib/api/student/learningMode'
import { approveRefugeeStatus, assignRefugeeStatus } from '@/lib/api/student/refugee'
import { getStudents } from '@/lib/api/student/student'

function assertNoNetworkCalls() {
  for (const fn of [apiGet, apiPost, apiPostWithMessage, apiPostForm, apiPut, apiPutForm, apiDelete]) {
    expect(fn).not.toHaveBeenCalled()
  }
}

describe('student module NEXT_PUBLIC_AUTH_MOCK mode', () => {
  it('filters mock students and creates bulk email jobs without calling client.ts', async () => {
    const page = await getStudents(1, 10, { searchTerm: 'Aisha' })
    expect(page.items.length).toBeGreaterThan(0)
    expect(page.items.every(s => s.studentName.toLowerCase().includes('aisha'))).toBe(true)

    const queued = await sendBulkEmail({ subject: 'Notice', body: '<p>Hello</p>', studentGuids: ['s1', 's1', 's2'] })
    expect(queued.jobGuid).toMatch(/^mock-bulk-/)
    expect(queued.selectedRecipients).toBe(2)
    assertNoNetworkCalls()
  })

  it('enforces apply -> pending block -> approve state machines in mock mode for Learning Mode and Refugee', async () => {
    const doc = new File(['x'], 'doc.pdf', { type: 'application/pdf' })
    const lm = await applyLearningModeChange('stu-lm-mock', { requestedLearningMode: 2, remarks: 'Work', document: doc })
    expect(lm.learningModeChangeStatus).toBe(1)
    await expect(applyLearningModeChange('stu-lm-mock', { requestedLearningMode: 3, document: doc })).rejects.toThrow(/pending approval/i)
    const lmApproved = await approveLearningModeChange('stu-lm-mock')
    expect(lmApproved.learningModeChangeStatus).toBe(2)

    const rf = await assignRefugeeStatus({ studentGuid: 'stu-mock-1', countryGuid: 'ug', refugeeId: 'REF-1', remarks: 'Valid', document: doc })
    expect(rf.refugeeAssignmentStatus).toBe(1)
    const rfApproved = await approveRefugeeStatus('stu-mock-1')
    expect(rfApproved.refugeeAssignmentStatus).toBe(2)
    assertNoNetworkCalls()
  })

  it('enforces Feedback Master & Exit Survey Master answer locks, uniqueness, and copy guards offline', async () => {
    await expect(createFeedback({ code: 'CW2024', description: 'Dup', assessmentTypeGuid: 'at-mock-ia', intakeGuid: 'a1b2c3d4-0000-4000-8000-000000000001' })).rejects.toThrow(/already exists/i)
    await expect(deleteFeedback('fb-mock-1')).rejects.toThrow(/responses|questions/i)
    await expect(updateFeedbackQuestion('fq-mock-2', { questionText: 'Changed text', questionType: 3, sortOrder: 20 })).rejects.toThrow(/cannot be changed/i)
    const sorted = await updateFeedbackQuestion('fq-mock-2', { questionText: null, questionType: null, sortOrder: 30 })
    expect(sorted.sortOrder).toBe(30)

    const survey = await getCurrentExitSurvey()
    expect(survey).not.toBeNull()
    await expect(copyPreviousExitSurvey(survey!.exitSurveyGuid)).rejects.toThrow(/already has questions/i)
    await expect(updateExitSurveyQuestion('esq-mock-2', { questionText: 'Changed', questionType: 1.1 })).rejects.toThrow(/locked/i)
    await expect(addExitSurveyQuestion(survey!.exitSurveyGuid, { questionText: '  ', questionType: 1.0 })).rejects.toThrow(/required/i)
    assertNoNetworkCalls()
  })

  it('validates exam grievance response offline without touching network', async () => {
    await expect(updateExamGrievanceStatus('grv-mock-494', { status: 2, response: '   ' })).rejects.toThrow(/Enter a response/i)
    assertNoNetworkCalls()
  })
})
