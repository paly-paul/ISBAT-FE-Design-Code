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
import { getStudents, getStudentsFilter } from '@/lib/api/student/student'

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

    const filtered = await getStudentsFilter(1, 10, { searchTerm: 'Aisha' })
    expect(filtered.students.items).toEqual(page.items)

    const queued = await sendBulkEmail({ subject: 'Notice', body: '<p>Hello</p>', studentGuids: ['s1', 's1', 's2'] })
    expect(queued.jobGuid).toMatch(/^mock-bulk-/)
    expect(queued.selectedRecipients).toBe(2)
    assertNoNetworkCalls()
  })

  it('Service Tickets reads, filters and saves offline', async () => {
    const t = await import('@/lib/api/student/serviceTickets')
    const statuses = await t.getTicketStatuses()
    expect(statuses.map(s => s.name)).toEqual(['Open', 'InProgress', 'Closed', 'Pending'])
    const open = await t.getServiceTicketQueue({ status: 1, page: 1, pageSize: 10 })
    expect(open.items.length).toBeGreaterThan(0)
    expect(open.items.every(i => i.statusName === 'Open')).toBe(true)
    const [first] = open.items
    await t.updateServiceTicket(first.ticketGuid, { serviceCategoryGuid: first.serviceCategoryGuid, status: 'Closed', responseText: 'Done' })
    const saved = await t.getServiceTicket(first.ticketGuid)
    expect(saved).toMatchObject({ statusName: 'Closed', responseText: 'Done' })
    expect(saved.closedDate).toBeTruthy()
    await expect(t.getServiceTicket('nope')).rejects.toMatchObject({ code: 'not_found' })
    assertNoNetworkCalls()
  })

  it('a sent email moves from Queued to finished offline', async () => {
    const b = await import('@/lib/api/student/bulkEmail')
    const start = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
    const { jobGuid } = await b.sendBulkEmail({ subject: 'Offline', body: '<p>x</p>', studentGuids: ['s1', 's2', 's3'] })
    const seen: string[] = []
    for (const seconds of [0, 3, 10, 30]) {
      clock.mockReturnValue(start + seconds * 1000)
      seen.push((await b.getBulkEmail(jobGuid)).status)
    }
    expect(seen).toEqual(['Draft', 'Resolving', 'Processing', 'Completed'])
    expect((await b.getBulkEmails({ page: 1, size: 20, search: 'offline' })).items[0].jobGuid).toBe(jobGuid)
    expect((await b.getBulkEmailRecipients(jobGuid, { page: 1, size: 50 })).totalCount).toBe(3)
    clock.mockRestore()
    assertNoNetworkCalls()
  })

  it('Student Profile reads and saves offline: details, timeline, photo, academic record and ID card', async () => {
    const student = await import('@/lib/api/student/student')
    const cards = await import('@/lib/api/student/idCards')
    const record = await import('@/lib/api/student/academicRecord')
    const { items } = await student.getStudents(1, 10)
    const guid = items[0].studentGuid
    await expect(student.getStudentByGuid(guid)).resolves.toMatchObject({ studentGuid: guid })
    expect((await student.getStudentTimeline(guid)).events.length).toBeGreaterThan(0)
    await student.updateStudentPhoto(guid, new File(['x'], 'a.png'))
    expect((await record.getProgramUnits(guid, 'profile')).semesters.length).toBeGreaterThan(0)
    expect((await record.getCreditAccumulation(guid, 'profile')).totalCredit).toBeGreaterThan(0)
    await expect(cards.getIdCardDetails(guid)).resolves.toBeNull()
    await cards.issueOrRenewIdCard({ studentGuid: guid, joiningDate: '2026-01-01' })
    const card = cards.currentCardIssue(await cards.getIdCardDetails(guid))
    await cards.updateIdCardDates(card!.cardIssueId, { joiningDate: '2026-01-01', expiryDate: '2029-01-01' })
    expect(cards.currentCardIssue(await cards.getIdCardDetails(guid))).toMatchObject({ expiryDate: '2029-01-01' })
    assertNoNetworkCalls()
  })

  it('the four transfer pages read and save offline', async () => {
    const batch = await import('@/lib/api/student/batchTransfer')
    const prog = await import('@/lib/api/student/programTransfer')
    const fee = await import('@/lib/api/student/feeTransfer')
    const rejoin = await import('@/lib/api/student/dropoutRejoin')
    await expect(batch.getBatchTransferDetail('s1', { studentRegNo: '1', studentName: 'A' })).resolves.toMatchObject({ studentName: 'A' })
    const [target] = await batch.getEligibleBatches('s1')
    await expect(batch.postBatchTransfer('s1', { newBatchGuid: target.batchGuid, remarks: 'x' })).resolves.toMatchObject({ newBatchCode: target.batchCode })
    await expect(batch.getBatchTransferHistory('s1')).resolves.toEqual([])
    await expect(prog.getProgramTransferDetail('s1')).resolves.toMatchObject({ studentGuid: 's1' })
    expect((await prog.getProgramTransferBatches('p', 's')).length).toBeGreaterThan(0)
    expect((await prog.getProgramTransferFeeStructures('p')).length).toBeGreaterThan(0)
    await expect(prog.getProgramTransferHistory('s1')).resolves.toEqual([])
    await expect(prog.postProgramTransfer('s1', { newProgramGuid: 'p', newBatchGuid: 'b', newSemesterGuid: 's', newFeeGuid: 'f' })).resolves.toMatchObject({ regNoRegenerated: false })
    await fee.getFeeTransferContext('s9')
    await fee.executeFeeTransfer('s9', { newFeeGuid: 'f', changeAllSemesters: false, remarks: 'x' })
    await expect(fee.getFeeTransferHistory('s9')).resolves.toHaveLength(1)
    const { items } = await rejoin.getDropoutStudents({ page: 1, pageSize: 10 })
    await expect(rejoin.getRejoinCandidate(items[0].studentGuid)).resolves.toMatchObject({ studentName: items[0].studentName })
    expect((await rejoin.getRejoinBatches(items[0].studentGuid, 's', 't')).length).toBeGreaterThan(0)
    await rejoin.rejoinStudent(items[0].studentGuid, { newSemesterGuid: 's', newBatchGuid: 'b', newFeeGuid: 'f' })
    assertNoNetworkCalls()
  })

  it('the three approval pages read and save offline', async () => {
    const lm = await import('@/lib/api/student/learningMode')
    const rf = await import('@/lib/api/student/refugee')
    const po = await import('@/lib/api/student/passoutConfirmation')
    URL.createObjectURL ??= () => 'blob:doc'
    const document = new File(['x'], 'd.pdf')
    await lm.applyLearningModeChange('ap-1', { requestedLearningMode: 3, document })
    expect((await lm.getPendingLearningModeApprovals('')).items.map(r => r.studentGuid)).toContain('ap-1')
    await lm.approveLearningModeChange('ap-1')
    expect((await lm.getPendingLearningModeApprovals('')).items.map(r => r.studentGuid)).not.toContain('ap-1')
    await expect(lm.getStudentLearningModeDetail('ap-1', true)).resolves.toMatchObject({ learningModeChangeStatus: 2 })
    await expect(lm.approveLearningModeChange('ap-1')).rejects.toThrow(/No pending/)

    await rf.assignRefugeeStatus({ studentGuid: 'stu-mock-2', countryGuid: 'ug', refugeeId: 'REF-9', remarks: 'x', document })
    expect((await rf.getPendingRefugeeApprovals('ref-9')).items).toHaveLength(1)
    await rf.approveRefugeeStatus('stu-mock-2')
    expect((await rf.getPendingRefugeeApprovals('ref-9')).items).toHaveLength(0)
    await expect(rf.getStudentRefugeeDetails('stu-mock-2', true)).resolves.toMatchObject({ refugeeAssignmentStatus: 2 })

    const { items } = await po.getPassoutCandidates(1, 10, { programGroup: 'PCIM' })
    expect(items.map(c => c.programGroup)).toEqual(['PCIM'])
    await expect(po.getPassoutCandidateDetail(items[0].studentGuid)).resolves.toMatchObject({ studentName: items[0].studentName })
    await expect(po.confirmPassout(items[0].studentGuid, {})).resolves.toMatchObject({ studentRegNo: items[0].studentRegNo })
    assertNoNetworkCalls()
  })

  it('Learning Mode and Terminate Student read and save offline', async () => {
    const lm = await import('@/lib/api/student/learningMode')
    const { getTerminationReasonsDropdown } = await import('@/lib/api/student/terminationReason')
    const { terminateStudent } = await import('@/lib/api/student/studentTermination')
    expect((await lm.getLearningModeOptions()).map(o => o.value)).toEqual([1, 2, 3])
    await expect(lm.getStudentLearningModeDetail('nobody')).resolves.toMatchObject({ learningMode: null })
    const [reason] = await getTerminationReasonsDropdown()
    await expect(terminateStudent('s1', { terminationReasonGuid: reason.terminationReasonGuid, remarks: null })).resolves.toBe(true)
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
