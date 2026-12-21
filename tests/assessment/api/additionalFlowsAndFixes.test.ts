import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/lib/api/client'
import {
  getTranscriptPrintBulkPdf,
  getTranscriptPrintEligibility,
  getTranscriptPrintPdf,
} from '@/lib/api/assessment/transcriptPrint'
import {
  updateBulkCwSchedule,
  updateBulkMockSchedule,
  updateBulkTestSchedule,
  updateBulkUeSchedule,
} from '@/lib/api/assessment/iaBulkSchedule'
import { exportResitReport, getResitReportPreview } from '@/lib/api/assessment/resitReport'
import { getAssessmentTypes } from '@/lib/api/assessment/assessmentType'
import { getExamRules } from '@/lib/api/assessment/examRule'
import { getQuestionFaqs } from '@/lib/api/assessment/questionFaq'
import { getProjectProposals } from '@/lib/api/assessment/projectProposals'
import { getProjectReviews } from '@/lib/api/assessment/projectReviews'
import { saveUeAttendance } from '@/lib/api/assessment/ueAttendance'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiGetBlob: vi.fn(),
    apiPost: vi.fn(),
    apiPostWithMessage: vi.fn(),
    apiPutWithMessage: vi.fn(),
  }
})

describe('Assessment Additional Flows & Contract Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('transcriptPrint sends intakeGuid, programGuid, and semesterGuid on eligibility, single PDF, and bulk PDF', async () => {
    const apiGet = vi.mocked(client.apiGet).mockResolvedValueOnce([])
    const apiGetBlob = vi
      .mocked(client.apiGetBlob)
      .mockResolvedValue({ blob: new Blob(['pdf']), filename: 't.pdf' })

    await getTranscriptPrintEligibility('in-1', 'p-1', 'sem-1')
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/transcript-print/eligibility?intakeGuid=in-1&programGuid=p-1&semesterGuid=sem-1',
    )

    await getTranscriptPrintPdf('stu-1', 'in-1', 'p-1', 'sem-1')
    expect(apiGetBlob).toHaveBeenNthCalledWith(
      1,
      '/api/v1/assessment/transcript-print/stu-1/pdf?intakeGuid=in-1&programGuid=p-1&semesterGuid=sem-1',
    )

    await getTranscriptPrintBulkPdf('in-1', 'p-1', 'sem-1')
    expect(apiGetBlob).toHaveBeenNthCalledWith(
      2,
      '/api/v1/assessment/transcript-print/bulk/pdf?intakeGuid=in-1&programGuid=p-1&semesterGuid=sem-1',
    )
  })

  it('iaBulkSchedule uses apiPutWithMessage so count and backend message are preserved', async () => {
    const apiPutWithMessage = vi.mocked(client.apiPutWithMessage).mockResolvedValue({
      data: 12,
      message: '12 record(s) updated.',
    })

    const cwRes = await updateBulkCwSchedule(
      { academicIntakeGuid: 'in-1', cwNo: 1, term: 1, campusGuid: 'c-1' },
      {
        scheduledStartDateTime: '2026-06-01T09:00:00Z',
        scheduledEndDateTime: '2026-06-01T12:00:00Z',
        maxMark: 15,
        courseworkType: 0,
        publishStatus: 0,
        examRuleGuid: 'r-1',
      },
    )
    expect(cwRes).toEqual({ data: 12, message: '12 record(s) updated.' })
    expect(apiPutWithMessage.mock.calls[0][0]).toContain('/api/v1/assessment/ia-bulk-cw-schedule?')
    expect(apiPutWithMessage.mock.calls[0][0]).toContain('cwNo=1')

    await updateBulkTestSchedule(
      { academicIntakeGuid: 'in-1', term: 2, programGuid: 'p-1', semesterGuid: 's-1' },
      {
        scheduledStartDateTime: '2026-06-02T09:00:00Z',
        scheduledEndDateTime: '2026-06-02T10:30:00Z',
        durationMinutes: 90,
        maxMark: 15,
        testType: 0,
        publishStatus: 1,
        examRuleGuid: 'r-1',
      },
    )
    expect(apiPutWithMessage.mock.calls[1][0]).toContain('/api/v1/assessment/ia-bulk-test-schedule?')

    await updateBulkUeSchedule(
      { academicIntakeGuid: 'in-1', term: 1 },
      {
        examDate: '2026-07-01',
        startTime: '09:00:00',
        endTime: '12:00:00',
        maxMark: 70,
        examType: 1,
        publishStatus: 0,
        examRuleGuid: 'r-1',
      },
    )
    expect(apiPutWithMessage.mock.calls[2][0]).toContain('/api/v1/assessment/ia-bulk-ue-schedule?')

    await updateBulkMockSchedule(
      { academicIntakeGuid: 'in-1' },
      {
        scheduledStartDateTime: '2026-05-15T09:00:00Z',
        scheduledEndDateTime: '2026-05-15T10:30:00Z',
        durationMinutes: 90,
        examRuleGuid: 'r-1',
      },
    )
    expect(apiPutWithMessage.mock.calls[3][0]).toContain('/api/v1/assessment/ia-bulk-mock-schedule?')
  })

  it('resitReport serializes boolean/enum filters and omits unset params', async () => {
    const apiGet = vi.mocked(client.apiGet).mockResolvedValueOnce({
      summary: { total: 1, feePaid: 1, feeUnpaid: 0, examScheduled: 1, examNotScheduled: 0 },
      items: { items: [], totalCount: 0, pageNumber: 1, pageSize: 15 },
      courseUnitCode: null,
      courseUnitName: null,
    })
    const apiPostWithMessage = vi.mocked(client.apiPostWithMessage).mockResolvedValueOnce({
      data: { id: 'job-1', status: 'Pending' },
      message: 'Queued',
    })

    await getResitReportPreview(
      { intakeGuid: 'in-1', campusGuid: 'c-1', ueType: 0, cw: true, feePaid: false, search: 'alice' },
      2,
      15,
    )
    const url = apiGet.mock.calls[0][0]
    expect(url).toContain('/api/v1/assessment/reports/resit-application/preview?')
    expect(url).toContain('pageNumber=2')
    expect(url).toContain('ueType=0')
    expect(url).toContain('cw=true')
    expect(url).toContain('feePaid=false')
    expect(url).not.toContain('examScheduled=')

    const exported = await exportResitReport({ campusGuid: 'c-1' })
    expect(apiPostWithMessage).toHaveBeenCalled()
    expect(exported.message).toBe('Queued')
  })

  it('configuration APIs, project APIs, and saveUeAttendance call documented endpoints', async () => {
    const apiGet = vi.mocked(client.apiGet).mockResolvedValue(null)
    const apiPost = vi.mocked(client.apiPost).mockResolvedValueOnce({ savedCount: 3 })

    await expect(getAssessmentTypes(1, 10, 'CW')).resolves.toEqual({
      items: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 10,
    })
    await expect(getExamRules(2, 10, 'MCQ')).resolves.toEqual({
      items: [],
      totalCount: 0,
      pageNumber: 2,
      pageSize: 10,
    })
    await expect(getQuestionFaqs(1, 10, 'defer')).resolves.toEqual({
      items: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 10,
    })

    await getProjectProposals()
    expect(apiGet).toHaveBeenCalledWith('/api/v1/assessment/project-proposals')

    await getProjectReviews('prop-1', { page: 2, pageSize: 10, search: 'chapter' })
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/assessment/project-reviews/proposals/prop-1/reviews?page=2&pageSize=10&search=chapter',
    )

    const saved = await saveUeAttendance({
      programGuid: 'p-1',
      semesterGuid: 's-1',
      unitGuid: 'u-1',
      intakeGuid: 'in-1',
      ueType: 0,
      students: [
        { studentGuid: 'st-1', isPresent: true },
        { studentGuid: 'st-2', isPresent: false },
      ],
    })
    expect(apiPost).toHaveBeenCalledWith('/api/v1/assessment/ue-attendance', expect.objectContaining({ term: 1 }))
    expect(saved.savedCount).toBe(3)
  })
})
