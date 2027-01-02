// Announcements, Events, Bulk Email, Feedback Master, Exit Survey Master,
// Reports (Batch Lifecycle & Students in Programme), and Hall Ticket Search APIs.
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
import { createAnnouncement, deleteAnnouncement, getAnnouncementById, getAnnouncements, getStudentAnnouncements, markAnnouncementRead, updateAnnouncement } from '@/lib/api/student/announcementManagement'
import { getBatchLifecyclePreview, exportBatchLifecycleReport } from '@/lib/api/student/batchLifecycleReport'
import { getBulkEmail, getBulkEmailRecipients, getBulkEmails, searchBulkEmailStudents, sendBulkEmail } from '@/lib/api/student/bulkEmail'
import { createEvent, deleteEvent, getEventById, getEvents, updateEvent } from '@/lib/api/student/eventManagement'
import { addExitSurveyQuestion, copyPreviousExitSurvey, deleteExitSurveyQuestion, getCurrentExitSurvey, saveExitSurvey, updateExitSurveyQuestion } from '@/lib/api/student/exitSurveyMaster'
import { addFeedbackQuestion, createFeedback, deleteFeedback, deleteFeedbackQuestion, getFeedback, getFeedbackQuestions, getFeedbacksByIntake, getFeedbackTypes, updateFeedback, updateFeedbackQuestion } from '@/lib/api/student/feedbackMaster'
import { getHallTicketSearch } from '@/lib/api/student/hallTicketSearch'
import { exportLearningModeReport } from '@/lib/api/student/learningMode'
import { exportStudentsInProgrammeReport, getStudentsInProgrammePreview } from '@/lib/api/student/studentsInProgrammeReport'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)
const postMsg = vi.mocked(apiPostWithMessage)
const postForm = vi.mocked(apiPostForm)
const put = vi.mocked(apiPut)
const putForm = vi.mocked(apiPutForm)
const del = vi.mocked(apiDelete)

beforeEach(() => {
  for (const m of [get, post, postMsg, postForm, put, putForm, del]) m.mockReset()
})

describe('announcementManagement.ts', () => {
  it('pages client-side when totalCount is omitted, sets isGlobal/programGuid properly on multipart POST/PUT, and handles portal read markers', async () => {
    get.mockResolvedValueOnce({
      announcements: [
        { announcementGuid: 'a1' },
        { announcementGuid: 'a2' },
        { announcementGuid: 'a3' },
      ],
    })
    const sliced = await getAnnouncements(2, 2, '  welcome ')
    expect(get).toHaveBeenCalledWith('/api/v1/students/announcements?page=2&pageSize=2&search=welcome')
    expect(sliced).toEqual({ announcements: [{ announcementGuid: 'a3' }], totalCount: 3, totalPages: 2 })

    get.mockResolvedValueOnce({ announcementGuid: 'a1' })
    await getAnnouncementById('a1')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/announcements/a1')

    const file = new File(['hello'], 'notice.pdf', { type: 'application/pdf' })
    postForm.mockResolvedValueOnce({ announcementGuid: 'a4' })
    await createAnnouncement({ subject: 'Exam Dates', body: '<p>Updated</p>', announceDate: '2026-12-30', programGuid: null, attachment: file })
    const postFd = Object.fromEntries((postForm.mock.calls[0][1] as FormData).entries())
    expect(postForm).toHaveBeenCalledWith('/api/v1/students/announcements', expect.any(FormData))
    expect(postFd).toMatchObject({ subject: 'Exam Dates', body: '<p>Updated</p>', announceDate: '2026-12-30', isGlobal: 'true' })
    expect(postFd).not.toHaveProperty('programGuid')
    expect(postFd.attachment).toBe(file)

    putForm.mockResolvedValueOnce({ announcementGuid: 'a4' })
    await updateAnnouncement('a4', { body: '<p>Edited</p>', announceDate: '2026-12-31', programGuid: 'prog-1', attachment: null })
    const putFd = Object.fromEntries((putForm.mock.calls[0][1] as FormData).entries())
    expect(putForm).toHaveBeenCalledWith('/api/v1/students/announcements/a4', expect.any(FormData))
    expect(putFd).toEqual({ body: '<p>Edited</p>', announceDate: '2026-12-31', isGlobal: 'false', programGuid: 'prog-1' })

    del.mockResolvedValueOnce(null)
    await deleteAnnouncement('a4')
    expect(del).toHaveBeenCalledWith('/api/v1/students/announcements/a4')

    get.mockResolvedValueOnce(null)
    await expect(getStudentAnnouncements('stu-1')).resolves.toEqual([])
    post.mockResolvedValueOnce({})
    await markAnnouncementRead('stu-1', 'a1')
    expect(post).toHaveBeenCalledWith('/api/v1/portal/students/stu-1/announcements/a1/mark-read', {})
  })
})

describe('eventManagement.ts', () => {
  it('flattens grouped date arrays when querying events and supports full CRUD', async () => {
    get.mockResolvedValueOnce({
      groups: [
        { eventDate: '2026-06-04T00:00:00Z', events: [{ eventGuid: 'e1', subject: 'Exams', eventBody: 'Start' }] },
        { eventDate: '2026-06-02T00:00:00Z', events: [{ eventGuid: 'e2', subject: 'Term End', eventBody: 'End' }] },
      ],
    })
    const page = await getEvents(1, 1)
    expect(get).toHaveBeenCalledWith('/api/v1/students/events?page=1&pageSize=1')
    expect(page).toEqual({
      events: [{ eventGuid: 'e1', subject: 'Exams', eventBody: 'Start', eventDate: '2026-06-04T00:00:00Z' }],
      totalCount: 2,
      totalPages: 2,
    })

    get.mockResolvedValueOnce([])
    await getEvents(2, 10, ' R&D ')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/events?page=2&pageSize=10&search=R%26D')

    get.mockResolvedValueOnce({ eventGuid: 'e1' })
    await getEventById('e1')
    post.mockResolvedValueOnce({ eventGuid: 'e3' })
    await createEvent({ subject: 'Convocation', eventBody: 'Main hall', eventDate: '2026-11-01T00:00:00Z' })
    put.mockResolvedValueOnce({ eventGuid: 'e3' })
    await updateEvent('e3', { subject: 'Convocation 2', eventBody: 'Updated', eventDate: '2026-11-02T00:00:00Z' })
    del.mockResolvedValueOnce({})
    await deleteEvent('e3')
    expect(del).toHaveBeenCalledWith('/api/v1/students/events/e3')
  })
})

describe('bulkEmail.ts', () => {
  it('normalizes numeric enums and sends multipart JSON selections payload on sendBulkEmail', async () => {
    get.mockResolvedValueOnce({
      items: [{ jobGuid: 'j1', subject: 'Fee', status: 2, totalRecipients: 10, sentCount: 4, failedCount: 1, suppressedCount: 0, hasAttachment: false, createdDate: '2026-10-01T00:00:00Z' }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 20,
    })
    const list = await getBulkEmails({ page: 1, size: 20, status: 'Processing', search: ' Fee ', from: '2026-10-01T00:00:00Z', to: '2026-10-02T23:59:59Z' })
    expect(list.items[0].status).toBe('Processing')
    expect(get.mock.calls[0][0]).toContain('/api/v1/notifications/bulk-email?page=1&size=20&status=Processing&search=Fee')

    get.mockResolvedValueOnce({
      jobGuid: 'j1', subject: 'Fee', status: 3, totalRecipients: 10, sentCount: 8, failedCount: 1, suppressedCount: 1,
      hasAttachment: false, attachmentFileName: 'fee.pdf', bodyHtml: '<p>Hi</p>', createdDate: '2026-10-01T00:00:00Z',
    })
    const detail = await getBulkEmail('j1')
    expect(detail).toMatchObject({ status: 'Completed', pendingCount: 0, hasAttachment: true, attachmentFileName: 'fee.pdf' })

    get.mockResolvedValueOnce({
      items: [{ recipientGuid: 's1', toEmail: 'a@x.com', status: 2, attempts: 1 }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 50,
    })
    const rec = await getBulkEmailRecipients('j1', { page: 1, size: 50, status: 'Sent', search: 'a@x' })
    expect(rec.items[0].status).toBe('Sent')

    postForm.mockResolvedValueOnce({ jobGuid: 'j2', selectedRecipients: 2 })
    const att = new File(['p'], 'doc.pdf', { type: 'application/pdf' })
    await sendBulkEmail({ subject: '  Reminder ', body: '<p>Pay</p>', studentGuids: ['s1', 's2'], file: att })
    const fd = Object.fromEntries((postForm.mock.calls[0][1] as FormData).entries())
    expect(fd).toEqual({
      subject: 'Reminder',
      body: '<p>Pay</p>',
      selections: JSON.stringify([{ type: 'Student', guids: ['s1', 's2'] }]),
      file: att,
    })

    post.mockResolvedValueOnce({
      items: [{ studentGuid: 's1', studentRegNo: '011', studentNum: 'N1', studentName: 'Aisha', programCode: 'BIT22', programName: 'BIT', semesterName: 'Sem 1', batchCode: 'B1', emailId: '' }],
      totalCount: 1, pageNumber: 1, pageSize: 25,
    })
    const searched = await searchBulkEmailStudents({ campusGuid: 'c1' })
    expect(searched.items[0]).toMatchObject({ programCode: 'BIT22', programName: 'BIT', semName: 'Sem 1', emailId: null })
  })
})

describe('bulkEmail.ts: gaps in the answer', () => {
  it('sends only the filters set, and reads an empty answer as an empty list', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await expect(getBulkEmails({ page: 2, size: 20, status: null, search: ' ', from: null, to: null })).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 20 })
    expect(get).toHaveBeenLastCalledWith('/api/v1/notifications/bulk-email?page=2&size=20')
    await expect(getBulkEmailRecipients('j1', { page: 1, size: 50 })).resolves.toMatchObject({ items: [], totalCount: 0 })
    expect(get).toHaveBeenLastCalledWith('/api/v1/notifications/bulk-email/j1/recipients?page=1&size=50')
  })

  it('reads missing counts as 0 and works out how many are waiting', async () => {
    get.mockResolvedValueOnce({ jobGuid: 'j1', status: 'Draft' }).mockResolvedValueOnce({ jobGuid: 'j1', status: 'Processing', totalRecipients: 10, sentCount: 4 })
    await expect(getBulkEmail('j1')).resolves.toMatchObject({ subject: '', totalRecipients: 0, sentCount: 0, failedCount: 0, suppressedCount: 0, pendingCount: 0 })
    await expect(getBulkEmail('j1')).resolves.toMatchObject({ pendingCount: 6 })
  })

  it('leaves the file out when there is none', async () => {
    postForm.mockResolvedValueOnce({ jobGuid: 'j2', selectedRecipients: 1 })
    await sendBulkEmail({ subject: 'Hi', body: '<p>x</p>', studentGuids: ['s1'], file: null })
    expect((postForm.mock.lastCall![1] as FormData).has('file')).toBe(false)
  })
})

describe('feedbackMaster.ts & exitSurveyMaster.ts', () => {
  it('hits Feedback Master endpoints with encoded intakeGuid', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({ feedbackGuid: 'f1' }).mockResolvedValueOnce(null)
    await expect(getFeedbackTypes()).resolves.toEqual([])
    await expect(getFeedbacksByIntake('in 1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/feedback-master?intakeGuid=in%201')
    await getFeedback('f1')
    await expect(getFeedbackQuestions('f1')).resolves.toEqual([])

    post.mockResolvedValueOnce({ feedbackGuid: 'f1' }).mockResolvedValueOnce({ questionGuid: 'q1' })
    await createFeedback({ code: 'CW1', description: 'Desc', assessmentTypeGuid: 'at1', intakeGuid: 'in1' })
    await addFeedbackQuestion('f1', { questionText: 'Q1', questionType: 1, sortOrder: 10 })

    put.mockResolvedValueOnce({ feedbackGuid: 'f1' }).mockResolvedValueOnce({ questionGuid: 'q1' })
    await updateFeedback('f1', { description: 'Desc 2', assessmentTypeGuid: 'at1' })
    await updateFeedbackQuestion('q1', { questionText: 'Q1 edited', questionType: 1, sortOrder: 20 })

    del.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined)
    await deleteFeedbackQuestion('q1')
    await deleteFeedback('f1')
    expect(del).toHaveBeenNthCalledWith(1, '/api/v1/students/feedback-master/questions/q1')
    expect(del).toHaveBeenNthCalledWith(2, '/api/v1/students/feedback-master/f1')
  })

  it('hits Exit Survey Master header, copy-previous message wrapper, and encoded question routes', async () => {
    get.mockResolvedValueOnce(null)
    await expect(getCurrentExitSurvey()).resolves.toBeNull()

    put.mockResolvedValueOnce({ exitSurveyGuid: 'es/1', description: 'SURVEY' })
    await saveExitSurvey({ description: 'SURVEY' })

    postMsg.mockResolvedValueOnce({ data: null, message: 'Copied 12 questions.' })
    await expect(copyPreviousExitSurvey('es/1')).resolves.toEqual({ message: 'Copied 12 questions.' })
    expect(postMsg).toHaveBeenCalledWith('/api/v1/students/exit-survey-master/es%2F1/copy-previous', {})

    post.mockResolvedValueOnce({ questionGuid: 'q/1' })
    await addExitSurveyQuestion('es/1', { questionText: 'Rate teaching', questionType: 3.0 })
    expect(post).toHaveBeenCalledWith('/api/v1/students/exit-survey-master/es%2F1/questions', { questionText: 'Rate teaching', questionType: 3.0 })

    put.mockResolvedValueOnce({ questionGuid: 'q/1' })
    await updateExitSurveyQuestion('q/1', { questionText: 'Edited', questionType: 3.0 })
    expect(put).toHaveBeenLastCalledWith('/api/v1/students/exit-survey-master/questions/q%2F1', { questionText: 'Edited', questionType: 3.0 })

    del.mockResolvedValueOnce(undefined)
    await deleteExitSurveyQuestion('q/1')
    expect(del).toHaveBeenCalledWith('/api/v1/students/exit-survey-master/questions/q%2F1')
  })
})

describe('learningMode.ts: report export', () => {
  it('sends the report filters, and queues the job when the 202 sends its status as text', async () => {
    postMsg.mockResolvedValueOnce({ data: { reportJobGuid: 'rj9', status: 'Pending' }, message: 'Export started.' })
    const res = await exportLearningModeReport({ campusGuid: null, learningMode: 3, learningModeChangeStatus: 1, search: ' Kato ' })
    expect(postMsg).toHaveBeenCalledWith('/api/v1/students/learning-mode/report/export', {
      campusGuid: null, learningMode: 3, intakeGuid: null, learningModeChangeStatus: 1, search: 'Kato',
    })
    expect(res.job).toMatchObject({ reportJobGuid: 'rj9', status: { value: 1, name: 'Queued' }, reportName: 'Learning Mode Report' })
    expect(res.message).toBe('Export started.')
  })
})

describe('batchLifecycleReport.ts, studentsInProgrammeReport.ts & hallTicketSearch.ts', () => {
  it('omits includeSummary=false on page 1, sends it on page 2, sends repeated keys, and normalizes export ReportJob', async () => {
    get.mockResolvedValue({ summary: null, rows: { items: [], totalCount: 0, pageNumber: 1, pageSize: 15 } })
    await getBatchLifecyclePreview({ intakeGuids: ['in1', 'in2'], campusGuid: 'c1' }, 1)
    expect(get.mock.calls[0][0]).toBe('/api/v1/admissions/reports/batch-lifecycle/preview?pageNumber=1&pageSize=15&intakeGuids=in1&intakeGuids=in2&campusGuid=c1')

    await getBatchLifecyclePreview({ intakeGuids: ['in1'] }, 2)
    expect(get.mock.calls[1][0]).toBe('/api/v1/admissions/reports/batch-lifecycle/preview?pageNumber=2&pageSize=15&includeSummary=false&intakeGuids=in1')

    postMsg.mockResolvedValueOnce({ data: { reportJobGuid: 'rj1', status: 1, statusName: 'Queued' }, message: 'Queued' })
    const blExport = await exportBatchLifecycleReport({ intakeGuids: ['in1'] })
    expect(postMsg).toHaveBeenCalledWith('/api/v1/admissions/reports/batch-lifecycle/export', {
      intakeGuids: ['in1'], campusGuid: null, programGuid: null, semesterGuid: null, batchGuid: null,
    })
    expect(blExport.job.status).toEqual({ value: 1, name: 'Queued' })
    expect(blExport.message).toBe('Queued')

    await getStudentsInProgrammePreview({ programGuid: 'p1', semesterGuids: ['s1'], intakeGuids: ['in1'], statuses: [1, 3] }, 1)
    expect(get.mock.calls[2][0]).toBe('/api/v1/admissions/reports/students-in-programme/preview?programGuid=p1&pageNumber=1&pageSize=15&includeSummary=false&semesterGuids=s1&intakeGuids=in1&statuses=1&statuses=3')

    postMsg.mockResolvedValueOnce({ data: { reportJobGuid: 'rj2', status: 2, statusName: 'Processing' }, message: 'Started' })
    await exportStudentsInProgrammeReport({ programGuid: 'p1', semesterGuids: [] })
    expect(postMsg).toHaveBeenLastCalledWith('/api/v1/admissions/reports/students-in-programme/export', {
      programGuid: 'p1', semesterGuids: null, intakeGuids: null, statuses: null,
    })

    get.mockResolvedValueOnce([])
    await getHallTicketSearch('Aisha', 'in1')
    expect(get.mock.calls[3][0]).toBe('/api/v1/students/hall-ticket-search?searchTerm=Aisha&academicIntakeGuid=in1&intakeGuid=in1')
  })
})
