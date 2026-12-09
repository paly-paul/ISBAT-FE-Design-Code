import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import * as client from '@/lib/api/client'
import {
  getAssessmentLecturers,
  getAssessmentOverview,
  getHallTicketDashboard,
  getLecturerDashboard,
  getLecturerPendingQuestions,
  getPendingLecturers,
  getResitDashboard,
  isDashboardForbiddenError,
  isNoActiveResitWindowError,
  isNoCurrentIntakeError,
} from '@/lib/api/assessment/dashboard'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
  }
})

const mockedApiGet = vi.mocked(client.apiGet)

describe('Assessment & Lecturer Dashboard API layer', () => {
  beforeEach(() => {
    mockedApiGet.mockReset()
  })

  it('calls GET /api/v1/assessment/assessment-overview and /hall-ticket-dashboard with no params', async () => {
    mockedApiGet.mockResolvedValueOnce({ academicIntakeGuid: 'in-1', isUniversityWide: true })
    await getAssessmentOverview()
    expect(mockedApiGet).toHaveBeenCalledWith('/api/v1/assessment/assessment-overview')

    mockedApiGet.mockResolvedValueOnce({ academicIntakeGuid: 'in-1', registeredStudentCount: 26, terms: [] })
    await getHallTicketDashboard()
    expect(mockedApiGet).toHaveBeenCalledWith('/api/v1/assessment/hall-ticket-dashboard')
  })

  it('sends optional lecturer dropdown filters and falls back null response to []', async () => {
    mockedApiGet.mockResolvedValueOnce(null)
    const empty = await getAssessmentLecturers()
    expect(mockedApiGet).toHaveBeenCalledWith('/api/v1/assessment/assessment-overview/lecturers')
    expect(empty).toEqual([])

    mockedApiGet.mockResolvedValueOnce([{ lecturerGuid: 'l-1', lecturerName: 'JANE DOE' }])
    const rows = await getAssessmentLecturers({
      search: '  jane ',
      campusGuid: '11111111-1111-1111-1111-111111111111',
      facultyGuid: '',
      term: 1,
    })
    expect(mockedApiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/assessment-overview/lecturers?search=jane&campusGuid=11111111-1111-1111-1111-111111111111&term=1',
    )
    expect(rows).toHaveLength(1)
  })

  it('builds pending-questions query omitting empty optional filters', async () => {
    mockedApiGet.mockResolvedValueOnce({ lecturerGuid: 'l-1', lecturerName: null })
    await getLecturerPendingQuestions({
      lecturerGuid: '22222222-2222-2222-2222-222222222222',
      term: 2,
      type: 5,
      campusGuid: '',
    })
    expect(mockedApiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/assessment-overview/pending-questions?lecturerGuid=22222222-2222-2222-2222-222222222222&term=2&type=5',
    )
  })

  it('calls pending-lecturers with default pagination and clamped/trimmed filters', async () => {
    mockedApiGet.mockResolvedValueOnce({
      lecturers: { items: [], totalCount: 0, pageNumber: 1, pageSize: 10 },
      pendingUnitCount: 0,
    })
    await getPendingLecturers()
    expect(mockedApiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/assessment-overview/pending-lecturers?page=1&pageSize=10',
    )

    mockedApiGet.mockResolvedValueOnce({
      lecturers: { items: [], totalCount: 25, pageNumber: 1, pageSize: 100 },
      pendingUnitCount: 36,
    })
    await getPendingLecturers({
      page: 0,
      pageSize: 200,
      search: '  bulega ',
      type: 5,
      term: 1,
      campusGuid: '11111111-1111-1111-1111-111111111111',
      facultyGuid: '',
    })
    expect(mockedApiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/assessment-overview/pending-lecturers?page=1&pageSize=100&search=bulega&type=5&term=1&campusGuid=11111111-1111-1111-1111-111111111111',
    )
  })

  it('clamps resit page/pageSize and appends schedule filters cleanly', async () => {
    mockedApiGet.mockResolvedValueOnce({ refCode: 'R1' })
    await getResitDashboard(0, 500, {
      courseUnitGuid: '33333333-3333-3333-3333-333333333333',
      examType: 5,
      publishStatus: 0,
    })
    expect(mockedApiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/resit-dashboard?page=1&pageSize=100&courseUnitGuid=33333333-3333-3333-3333-333333333333&examType=5&publishStatus=0',
    )
  })

  it('calls lecturer-dashboard with or without schedule query filters', async () => {
    mockedApiGet.mockResolvedValueOnce({ schedules: [] })
    await getLecturerDashboard()
    expect(mockedApiGet).toHaveBeenCalledWith('/api/v1/assessment/lecturer-dashboard')

    mockedApiGet.mockResolvedValueOnce({ schedules: [] })
    await getLecturerDashboard({ examType: 1, publishStatus: 1 })
    expect(mockedApiGet).toHaveBeenCalledWith('/api/v1/assessment/lecturer-dashboard?examType=1&publishStatus=1')
  })

  it('classifies 403, missing intake, and no active resit window errors accurately', () => {
    expect(isDashboardForbiddenError(new AuthError('forbidden', 'Forbidden', undefined, 403))).toBe(true)
    expect(isDashboardForbiddenError(new AuthError('unknown', 'Not found', undefined, 404))).toBe(false)
    expect(isNoCurrentIntakeError(new AuthError('bad_request', 'No current academic intake is set.', undefined, 400))).toBe(true)
    expect(isNoActiveResitWindowError(new AuthError('bad_request', 'No active window', undefined, 400))).toBe(true)
  })
})
