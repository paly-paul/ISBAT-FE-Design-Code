// Student Communications, Announcements, Events, Feedback & Exit Survey Hooks:
// useBulkEmail, useAnnouncementManagement, useEventManagement,
// useFeedbackMaster, useExitSurveyMaster.
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/student/bulkEmail', async o => ({
  ...(await o<typeof import('@/lib/api/student/bulkEmail')>()),
  getBulkEmails: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 20 })),
  getBulkEmail: vi.fn(async () => ({ jobGuid: 'j1', status: 'Completed' })),
  getBulkEmailRecipients: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 50 })),
  sendBulkEmail: vi.fn(async () => ({ jobGuid: 'j2', selectedRecipients: 3 })),
  searchBulkEmailStudents: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 25 })),
}))
vi.mock('@/lib/api/student/announcementManagement', async o => ({
  ...(await o<typeof import('@/lib/api/student/announcementManagement')>()),
  getAnnouncements: vi.fn(async () => ({ announcements: [], totalCount: 0, totalPages: 0 })),
  getAnnouncementById: vi.fn(async () => ({ announcementGuid: 'a1' })),
  createAnnouncement: vi.fn(async () => ({ announcementGuid: 'a2' })),
  updateAnnouncement: vi.fn(async () => ({ announcementGuid: 'a1' })),
  deleteAnnouncement: vi.fn(async () => undefined),
  getStudentAnnouncements: vi.fn(async () => []),
  markAnnouncementRead: vi.fn(async () => undefined),
}))
vi.mock('@/lib/api/student/eventManagement', async o => ({
  ...(await o<typeof import('@/lib/api/student/eventManagement')>()),
  getEvents: vi.fn(async () => ({ events: [], totalCount: 0, totalPages: 0 })),
  getEventById: vi.fn(async () => ({ eventGuid: 'e1' })),
  createEvent: vi.fn(async () => ({ eventGuid: 'e2' })),
  updateEvent: vi.fn(async () => ({ eventGuid: 'e1' })),
  deleteEvent: vi.fn(async () => undefined),
}))
vi.mock('@/lib/api/student/feedbackMaster', async o => ({
  ...(await o<typeof import('@/lib/api/student/feedbackMaster')>()),
  getFeedbackTypes: vi.fn(async () => []),
  getFeedbacksByIntake: vi.fn(async () => []),
  getFeedback: vi.fn(async () => ({ feedbackGuid: 'f1' })),
  getFeedbackQuestions: vi.fn(async () => []),
  createFeedback: vi.fn(async () => ({ feedbackGuid: 'f2' })),
  updateFeedback: vi.fn(async () => ({ feedbackGuid: 'f1', description: 'Updated' })),
  deleteFeedback: vi.fn(async () => undefined),
  addFeedbackQuestion: vi.fn(async () => ({ questionGuid: 'q1' })),
  updateFeedbackQuestion: vi.fn(async () => ({ questionGuid: 'q1' })),
  deleteFeedbackQuestion: vi.fn(async () => undefined),
}))
vi.mock('@/lib/api/student/exitSurveyMaster', async o => ({
  ...(await o<typeof import('@/lib/api/student/exitSurveyMaster')>()),
  getCurrentExitSurvey: vi.fn(async () => null),
  saveExitSurvey: vi.fn(async () => ({ exitSurveyGuid: 'es1', description: 'EXIT SURVEY', intakeGuid: 'in1', hasQuestions: false, questions: [] })),
  copyPreviousExitSurvey: vi.fn(async () => ({ message: 'Copied.' })),
  addExitSurveyQuestion: vi.fn(async () => ({ questionGuid: 'esq2', questionText: 'Q2', questionType: 1.5, sectionNumber: 1, hasStudentAnswers: false })),
  updateExitSurveyQuestion: vi.fn(async () => ({ questionGuid: 'esq1', questionText: 'Q1 updated', questionType: 2.0, sectionNumber: 2, hasStudentAnswers: false })),
  deleteExitSurveyQuestion: vi.fn(async () => undefined),
}))

import * as annApi from '@/lib/api/student/announcementManagement'
import * as bulkApi from '@/lib/api/student/bulkEmail'
import * as eventApi from '@/lib/api/student/eventManagement'
import * as exitApi from '@/lib/api/student/exitSurveyMaster'
import * as fbApi from '@/lib/api/student/feedbackMaster'
import { useAnnouncement, useAnnouncements, useCreateAnnouncement, useDeleteAnnouncement, useMarkAnnouncementRead, useStudentAnnouncements, useUpdateAnnouncement } from '@/hooks/student/useAnnouncementManagement'
import { BULK_EMAIL_POLL_MS, useBulkEmail, useBulkEmailRecipients, useBulkEmails, useBulkEmailStudentSearch, useRefreshBulkEmailRecipients, useSendBulkEmail } from '@/hooks/student/useBulkEmail'
import { useCreateEvent, useDeleteEvent, useEvent, useEvents, useUpdateEvent } from '@/hooks/student/useEventManagement'
import { EXIT_SURVEY_KEY, useAddExitSurveyQuestion, useCopyPreviousExitSurvey, useCurrentExitSurvey, useDeleteExitSurveyQuestion, useSaveExitSurvey, useUpdateExitSurveyQuestion } from '@/hooks/student/useExitSurveyMaster'
import { useAddFeedbackQuestion, useCreateFeedback, useDeleteFeedback, useDeleteFeedbackQuestion, useFeedback, useFeedbackQuestions, useFeedbacks, useFeedbackTypes, useUpdateFeedback, useUpdateFeedbackQuestion } from '@/hooks/student/useFeedbackMaster'

let client: ReturnType<typeof makeQueryClient>
let invalidated: unknown[][]
let removed: unknown[][]

beforeEach(() => {
  vi.clearAllMocks()
  client = makeQueryClient()
  invalidated = []
  removed = []
  vi.spyOn(client, 'invalidateQueries').mockImplementation(async (f?: { queryKey?: readonly unknown[] }) => {
    invalidated.push([...(f?.queryKey ?? [])])
  })
  // Records the call and still removes: otherwise a removed entry only goes
  // when the cache's own clean-up timer happens to run first.
  const realRemove = client.removeQueries.bind(client)
  vi.spyOn(client, 'removeQueries').mockImplementation(f => {
    removed.push([...(f?.queryKey ?? [])])
    realRemove(f)
  })
})

afterEach(() => {
  vi.useRealTimers()
})

const wrapper = () => withQueryClient(client)
const hook = <T,>(fn: () => T) => renderHook(fn, { wrapper: wrapper() })
const settle = () => act(() => new Promise(r => setTimeout(r, 0)))

describe('useBulkEmail.ts', () => {
  it('polls active jobs every 5s and stops polling when the query enters an error state', async () => {
    vi.useFakeTimers()
    vi.mocked(bulkApi.getBulkEmails)
      .mockResolvedValueOnce({ items: [{ jobGuid: 'j1', status: 'Processing' }] as never, totalCount: 1, pageNumber: 1, pageSize: 20 })
      .mockRejectedValueOnce(new Error('403'))

    hook(() => useBulkEmails({ page: 1, size: 20 }))
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(bulkApi.getBulkEmails).toHaveBeenCalledTimes(1)

    await act(async () => { await vi.advanceTimersByTimeAsync(BULK_EMAIL_POLL_MS + 50) })
    expect(bulkApi.getBulkEmails).toHaveBeenCalledTimes(2)

    await act(async () => { await vi.advanceTimersByTimeAsync(BULK_EMAIL_POLL_MS * 2) })
    expect(bulkApi.getBulkEmails).toHaveBeenCalledTimes(2)
  })

  it('guards detail/recipient queries and supports send invalidation & recipient refresh helper', async () => {
    hook(() => useBulkEmail(null))
    hook(() => useBulkEmailRecipients(null, { page: 1, size: 50 }, false))
    hook(() => useBulkEmailStudentSearch({}, false))
    await settle()
    expect(bulkApi.getBulkEmail).not.toHaveBeenCalled()
    expect(bulkApi.getBulkEmailRecipients).not.toHaveBeenCalled()
    expect(bulkApi.searchBulkEmailStudents).not.toHaveBeenCalled()

    const send = hook(() => useSendBulkEmail())
    await act(async () => { await send.result.current.mutateAsync({ subject: 'Hi', body: '<p>Test</p>', studentGuids: ['s1'] }) })
    expect(invalidated).toContainEqual(['bulk-email', 'list'])

    const refresh = hook(() => useRefreshBulkEmailRecipients())
    refresh.result.current('job-9')
    expect(invalidated).toContainEqual(['bulk-email', 'recipients', 'job-9'])
  })
})

describe('useAnnouncementManagement.ts & useEventManagement.ts', () => {
  it('invalidates announcements and optimistically marks portal announcement read via setQueryData', async () => {
    hook(() => useAnnouncement('a1', false))
    hook(() => useStudentAnnouncements(null))
    await settle()
    expect(annApi.getAnnouncementById).not.toHaveBeenCalled()
    expect(annApi.getStudentAnnouncements).not.toHaveBeenCalled()

    hook(() => useAnnouncements(1, 10, 'exam'))
    hook(() => useAnnouncement('a1', true))
    await waitFor(() => expect(annApi.getAnnouncementById).toHaveBeenCalledWith('a1'))

    vi.mocked(annApi.getStudentAnnouncements).mockResolvedValueOnce([
      { announcementGuid: 'a1', subject: 'S1', announceDate: '2026-12-01', announcementBody: '<p>x</p>', isRead: false },
    ])
    const portalList = hook(() => useStudentAnnouncements('stu-1'))
    await waitFor(() => expect(portalList.result.current.data?.[0]?.isRead).toBe(false))

    const mark = hook(() => useMarkAnnouncementRead('stu-1'))
    await act(async () => { await mark.result.current.mutateAsync('a1') })
    await waitFor(() => expect(portalList.result.current.data?.[0].isRead).toBe(true))

    const createAnn = hook(() => useCreateAnnouncement())
    const updAnn = hook(() => useUpdateAnnouncement())
    const delAnn = hook(() => useDeleteAnnouncement())
    await act(async () => {
      await createAnn.result.current.mutateAsync({ subject: 'S', body: '<p>b</p>', announceDate: '2026-12-10', programGuid: null, attachment: null })
      await updAnn.result.current.mutateAsync({ guid: 'a1', input: { body: '<p>b</p>', announceDate: '2026-12-10', programGuid: null, attachment: null } })
      await delAnn.result.current.mutateAsync('a1')
    })
    expect(invalidated.filter(k => JSON.stringify(k) === JSON.stringify(['student-announcements']))).toHaveLength(3)
  })

  it('guards event detail and invalidates events list and detail on updates', async () => {
    hook(() => useEvent(null, true))
    await settle()
    expect(eventApi.getEventById).not.toHaveBeenCalled()

    hook(() => useEvents(1, 20))
    hook(() => useEvent('e1', true))
    await waitFor(() => expect(eventApi.getEventById).toHaveBeenCalledWith('e1'))

    const createEv = hook(() => useCreateEvent())
    const updEv = hook(() => useUpdateEvent())
    const delEv = hook(() => useDeleteEvent())
    await act(async () => {
      await createEv.result.current.mutateAsync({ subject: 'S', eventBody: 'B', eventDate: '2026-06-01T00:00:00Z' })
      await updEv.result.current.mutateAsync({ guid: 'e1', input: { subject: 'S2', eventBody: 'B2', eventDate: '2026-06-02T00:00:00Z' } })
      await delEv.result.current.mutateAsync('e1')
    })
    expect(invalidated).toEqual(expect.arrayContaining([['student-events'], ['student-events', 'e1']]))
  })
})

describe('useFeedbackMaster.ts & useExitSurveyMaster.ts', () => {
  it('handles feedback master queries, update cache seeding, delete removal, and question invalidations', async () => {
    hook(() => useFeedbackTypes())
    hook(() => useFeedbacks(null))
    hook(() => useFeedback(null))
    hook(() => useFeedbackQuestions(null))
    await settle()
    expect(fbApi.getFeedbacksByIntake).not.toHaveBeenCalled()
    expect(fbApi.getFeedback).not.toHaveBeenCalled()
    expect(fbApi.getFeedbackQuestions).not.toHaveBeenCalled()

    const c = hook(() => useCreateFeedback())
    const u = hook(() => useUpdateFeedback())
    const d = hook(() => useDeleteFeedback())
    const aq = hook(() => useAddFeedbackQuestion())
    const uq = hook(() => useUpdateFeedbackQuestion())
    const dq = hook(() => useDeleteFeedbackQuestion())

    await act(async () => {
      await c.result.current.mutateAsync({ code: 'CW', description: 'D', assessmentTypeGuid: 'at1', intakeGuid: 'in1' })
      await u.result.current.mutateAsync({ feedbackGuid: 'f1', input: { description: 'Updated', assessmentTypeGuid: 'at1' } })
      await d.result.current.mutateAsync('f1')
      await aq.result.current.mutateAsync({ feedbackGuid: 'f1', input: { questionText: 'Q', questionType: 1, sortOrder: 10 } })
      await uq.result.current.mutateAsync({ feedbackGuid: 'f1', questionGuid: 'q1', input: { questionText: null, questionType: null, sortOrder: 20 } })
      await dq.result.current.mutateAsync({ feedbackGuid: 'f1', questionGuid: 'q1' })
    })

    expect(client.getQueryData(['feedback-master', 'detail', 'f1'])).toBeUndefined()
    expect(removed).toContainEqual(['feedback-master', 'detail', 'f1'])
    expect(invalidated.filter(k => JSON.stringify(k) === JSON.stringify(['feedback-master', 'list']))).toHaveLength(3)
    expect(invalidated.filter(k => JSON.stringify(k) === JSON.stringify(['feedback-master', 'questions', 'f1']))).toHaveLength(3)
  })

  it('preserves cached exit survey questions when save omits them, and sorts/updates questions in cache', async () => {
    const q1 = { questionGuid: 'esq1', questionText: 'Q1', questionType: 3.0, sectionNumber: 3, hasStudentAnswers: false }
    vi.mocked(exitApi.getCurrentExitSurvey).mockResolvedValueOnce({
      exitSurveyGuid: 'es1',
      description: 'OLD',
      intakeGuid: 'in1',
      hasQuestions: true,
      questions: [q1],
    })
    const current = hook(() => useCurrentExitSurvey())
    await waitFor(() => expect(current.result.current.data?.description).toBe('OLD'))

    const save = hook(() => useSaveExitSurvey())
    await act(async () => { await save.result.current.mutateAsync({ description: 'EXIT SURVEY' }) })
    await waitFor(() => expect(current.result.current.data?.description).toBe('EXIT SURVEY'))
    expect(current.result.current.data?.questions).toEqual([q1])
    expect(current.result.current.data?.hasQuestions).toBe(true)

    const addQ = hook(() => useAddExitSurveyQuestion())
    await act(async () => { await addQ.result.current.mutateAsync({ exitSurveyGuid: 'es1', input: { questionText: 'Q2', questionType: 1.5 } }) })
    await waitFor(() => expect(current.result.current.data?.questions.map(q => q.questionGuid)).toEqual(['esq2', 'esq1']))

    const updQ = hook(() => useUpdateExitSurveyQuestion())
    await act(async () => { await updQ.result.current.mutateAsync({ questionGuid: 'esq1', input: { questionText: 'Q1 updated', questionType: 2.0 } }) })
    await waitFor(() => expect(current.result.current.data?.questions.find(q => q.questionGuid === 'esq1')?.questionText).toBe('Q1 updated'))

    const delQ = hook(() => useDeleteExitSurveyQuestion())
    await act(async () => { await delQ.result.current.mutateAsync('esq1') })
    await act(async () => { await delQ.result.current.mutateAsync('esq2') })
    await waitFor(() => expect(current.result.current.data?.hasQuestions).toBe(false))

    const copy = hook(() => useCopyPreviousExitSurvey())
    await act(async () => { await copy.result.current.mutateAsync('es1') })
    expect(invalidated).toContainEqual([...EXIT_SURVEY_KEY])
  })
})
