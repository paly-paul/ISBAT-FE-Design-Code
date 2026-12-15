import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LecturerDashboardPage from '@/app/assessment/lecturer-dashboard/page'
import * as dashboardHooks from '@/hooks/assessment/useAssessmentDashboard'
import * as permHooks from '@/hooks/users/usePagePermissions'

const pushMock = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [{ intakeGuid: 'intake-1', description: 'Spring 2027', intakeCode: 20271, currentIntake: true }],
  }),
}))

vi.mock('@/hooks/users/useMenu', () => ({
  useMenu: () => ({ isLoading: false }),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  useRawPagePermissions: vi.fn(),
  useStrictMenuPermission: vi.fn(),
  useHasAnyMenuPermission: vi.fn(),
}))

vi.mock('@/hooks/assessment/useAssessmentDashboard', () => ({
  useLecturerDashboard: vi.fn(),
}))

function queryResult<T>(overrides: Partial<{
  data: T | undefined
  isLoading: boolean
  isFetching: boolean
  isError: boolean
  error: unknown
}> = {}) {
  return {
    data: undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  } as never
}

function renderPage() {
  const qc = new QueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <LecturerDashboardPage />
    </QueryClientProvider>,
  )
}

describe('LecturerDashboardPage (/assessment/lecturer-dashboard)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(permHooks.useRawPagePermissions).mockReturnValue({ get: true })
    vi.mocked(permHooks.useStrictMenuPermission).mockReturnValue(true)
    vi.mocked(permHooks.useHasAnyMenuPermission).mockReturnValue(true)
    vi.mocked(dashboardHooks.useLecturerDashboard).mockReturnValue(
      queryResult({
        data: {
          academicIntakeGuid: 'intake-1',
          cwSubmissionPendingCount: 236,
          classTestSubmissionPendingCount: 0,
          cwEvaluationPendingCount: 53,
          ueQpAwaitingVettingCount: 5,
          schedules: [
            {
              scheduleType: 1,
              scheduleGuid: 's-1',
              number: 1,
              courseUnitGuid: 'u-1',
              courseUnitCode: 'BIT103',
              courseUnitName: 'Security',
              startDateTime: '2026-10-27T10:00:00',
              endDateTime: '2026-10-27T11:00:00',
              maxMark: 20,
              publishStatus: 1,
            },
          ],
          classTestQuestionsPending: [
            {
              courseUnitGuid: 'u-1',
              courseUnitCode: 'BIT103',
              courseUnitName: 'Security',
              uploadedCount: 30,
              requiredCount: 60,
            },
          ],
          courseworkQuestionsPending: [],
          universityExamQuestionsPending: [
            {
              courseUnitGuid: 'u-2',
              courseUnitCode: 'BIT101',
              courseUnitName: 'Networks',
              part: 0,
              levels: [{ level: 1, uploadedCount: 4, requiredCount: 10 }],
            },
            {
              courseUnitGuid: 'u-3',
              courseUnitCode: 'BIT105',
              courseUnitName: 'Networking Lab',
              part: 1,
              levels: [{ level: 1, uploadedCount: 0, requiredCount: 2 }],
            },
          ],
        },
      }),
    )
  })

  it('shows Access Restricted when user lacks assessment.lecturerdashboard.get', () => {
    vi.mocked(permHooks.useRawPagePermissions).mockReturnValue({})
    renderPage()
    expect(screen.getByText('Access Restricted')).toBeInTheDocument()
  })

  it('shows all 4 overview cards and keeps Card 4 non-clickable', () => {
    renderPage()
    expect(screen.getByText('Lecturer Dashboard')).toBeInTheDocument()
    expect(screen.getByText('236')).toBeInTheDocument()
    expect(screen.getByText('53')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.getByText('Upcoming schedules')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Clear filters/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Refresh/i })).not.toBeInTheDocument()
    expect(screen.queryByText('Spring 2027')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /My papers awaiting vetting/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Coursework evaluation pending'))
    expect(pushMock).toHaveBeenCalledWith('/assessment/ia-evaluation')

    fireEvent.click(screen.getByRole('button', { name: /Schedule Report/i }))
    expect(pushMock).toHaveBeenCalledWith('/assessment/reports/exam-schedule')
  })

  it('navigates on permitted evaluation & theory rows but keeps Practical UE row unlinked', () => {
    renderPage()

    fireEvent.click(screen.getByText('Coursework evaluation'))
    expect(pushMock).toHaveBeenCalledWith('/assessment/ia-evaluation')

    fireEvent.click(screen.getByText('Class test questions'))
    expect(pushMock).toHaveBeenCalledWith('/assessment/cw-qbank?intake=intake-1&category=1&courseUnit=u-1')

    pushMock.mockClear()
    fireEvent.click(screen.getByText('University exam (Practical)'))
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('renders Retry alerts for null question arrays and never shows caught-up message', () => {
    vi.mocked(dashboardHooks.useLecturerDashboard).mockReturnValue(
      queryResult({
        data: {
          academicIntakeGuid: 'intake-1',
          cwSubmissionPendingCount: 0,
          classTestSubmissionPendingCount: 0,
          cwEvaluationPendingCount: 0,
          ueQpAwaitingVettingCount: 0,
          schedules: [],
          classTestQuestionsPending: null,
          courseworkQuestionsPending: [],
          universityExamQuestionsPending: [],
        },
      }),
    )

    renderPage()
    expect(screen.getByText('Could not check class test questions.')).toBeInTheDocument()
    expect(
      screen.queryByText('You are all caught up. Nothing needs your action right now.'),
    ).not.toBeInTheDocument()
  })

  it('displays Nothing to show for this intake when all counts are 0 and lists are []', () => {
    vi.mocked(dashboardHooks.useLecturerDashboard).mockReturnValue(
      queryResult({
        data: {
          academicIntakeGuid: 'intake-1',
          cwSubmissionPendingCount: 0,
          classTestSubmissionPendingCount: 0,
          cwEvaluationPendingCount: 0,
          ueQpAwaitingVettingCount: 0,
          schedules: [],
          classTestQuestionsPending: [],
          courseworkQuestionsPending: [],
          universityExamQuestionsPending: [],
        },
      }),
    )

    renderPage()
    expect(screen.getByText('Nothing to show for this intake.')).toBeInTheDocument()
  })

  it('shows loading state on overview stat cards during initial load and refresh', () => {
    vi.mocked(dashboardHooks.useLecturerDashboard).mockReturnValue(
      queryResult({ isLoading: true, isFetching: true, data: undefined }),
    )

    renderPage()
    expect(screen.getByText('My Course Units')).toBeInTheDocument()
    expect(screen.getAllByText('...')).toHaveLength(4)
  })

  it('caps dashboard schedules preview at 10 rows and redirects on Schedule Report click', () => {
    const twelveSchedules = Array.from({ length: 12 }, (_, idx) => ({
      scheduleType: 1,
      scheduleGuid: `s-${idx + 1}`,
      number: idx + 1,
      courseUnitGuid: `u-${idx + 1}`,
      courseUnitCode: `BIT${101 + idx}`,
      courseUnitName: `Unit ${idx + 1}`,
      startDateTime: '2026-10-27T10:00:00',
      endDateTime: '2026-10-27T11:00:00',
      maxMark: 20,
      publishStatus: 1,
    }))

    vi.mocked(dashboardHooks.useLecturerDashboard).mockReturnValue(
      queryResult({
        data: {
          academicIntakeGuid: 'intake-1',
          cwSubmissionPendingCount: 0,
          classTestSubmissionPendingCount: 0,
          cwEvaluationPendingCount: 0,
          ueQpAwaitingVettingCount: 0,
          schedules: twelveSchedules,
          classTestQuestionsPending: [],
          courseworkQuestionsPending: [],
          universityExamQuestionsPending: [],
        },
      }),
    )

    renderPage()
    expect(screen.getByText('Showing 10 of 12 upcoming schedules')).toBeInTheDocument()
    expect(screen.getByText('BIT110')).toBeInTheDocument()
    expect(screen.queryByText('BIT111')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /View all schedules/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Schedule Report/i }))
    expect(pushMock).toHaveBeenCalledWith('/assessment/reports/exam-schedule')
  })
})
