import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AssessmentDashboardPage from '@/app/assessment/dashboard/page'
import { AuthError } from '@/lib/api/client'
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
  useAssessmentOverview: vi.fn(),
  useHallTicketDashboard: vi.fn(),
  useResitDashboard: vi.fn(),
  usePendingLecturers: vi.fn(),
  useDashboardFaculties: vi.fn(),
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
      <AssessmentDashboardPage />
    </QueryClientProvider>,
  )
}

describe('AssessmentDashboardPage (/assessment/dashboard)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(permHooks.useRawPagePermissions).mockReturnValue({
      get: true,
      overviewall: true,
      hallticket: true,
      resit: true,
    })
    vi.mocked(permHooks.useStrictMenuPermission).mockReturnValue(true)
    vi.mocked(permHooks.useHasAnyMenuPermission).mockReturnValue(true)
    vi.mocked(dashboardHooks.useAssessmentOverview).mockReturnValue(
      queryResult({
        data: {
          academicIntakeGuid: 'intake-1',
          isUniversityWide: true,
          facultyGuids: [],
          cwSubmissionPendingCount: 6534,
          classTestSubmissionPendingCount: 87,
          cwEvaluationPendingCount: 2181,
          ueQpAwaitingVettingCount: 62,
        },
      }),
    )
    vi.mocked(dashboardHooks.useHallTicketDashboard).mockReturnValue(
      queryResult({
        data: {
          academicIntakeGuid: 'intake-1',
          registeredStudentCount: 2410,
          terms: [
            { term: 1, issuedCount: 1420, pendingCount: 990, requiredFeePercent: 50 },
            { term: 2, issuedCount: 310, pendingCount: 2100, requiredFeePercent: 100 },
          ],
        },
      }),
    )
    vi.mocked(dashboardHooks.useResitDashboard).mockReturnValue(
      queryResult({
        data: {
          academicIntakeGuid: 'intake-1',
          resitConfigGuid: 'rc-1',
          refCode: 'Resit SPRING 2026',
          applicationOpenDate: '2026-01-06T00:00:00',
          applicationCloseDate: '2026-03-13T00:00:00',
          registeredStudentCount: 541,
          registeredCourseUnitCount: 474,
          feeClearedStudentCount: 334,
          feeClearedCourseUnitCount: 373,
          scheduledExams: { items: [], totalCount: 0, pageNumber: 1, pageSize: 10 },
        },
      }),
    )
    vi.mocked(dashboardHooks.usePendingLecturers).mockReturnValue(
      queryResult({
        data: {
          lecturers: { items: [], totalCount: 0, pageNumber: 1, pageSize: 10 },
          pendingUnitCount: 0,
        },
      }),
    )
    vi.mocked(dashboardHooks.useDashboardFaculties).mockReturnValue(queryResult({ data: [] }))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows empty state when user only holds assessment.dashboard.get', () => {
    vi.mocked(permHooks.useRawPagePermissions).mockReturnValue({ get: true })
    renderPage()
    expect(screen.getByText('No dashboard sections available')).toBeInTheDocument()
  })

  it('renders University totals, Hall Tickets, and active Resit 2x2 summary for Admin/Registrar', () => {
    renderPage()
    expect(screen.getByText('Assessment Dashboard')).toBeInTheDocument()
    expect(screen.getByText('University totals')).toBeInTheDocument()
    expect(screen.getByText('6,534')).toBeInTheDocument()
    expect(screen.getByText('2,410')).toBeInTheDocument()
    expect(screen.getByText('Required fee: 50%')).toBeInTheDocument()
    expect(screen.getByText('Resit SPRING 2026')).toBeInTheDocument()
    expect(screen.getByText('541')).toBeInTheDocument()
    expect(screen.getByText('373')).toBeInTheDocument()
    expect(screen.getByText('Lecturer pending question uploads')).toBeInTheDocument()
    expect(screen.getByText('Resit schedules')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Clear filters/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Refresh/i })).not.toBeInTheDocument()
    expect(screen.queryByText('Spring 2027')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()

    // Section action buttons & KPI cards redirect to their own pages
    fireEvent.click(screen.getByRole('button', { name: /Resit Scheduling/i }))
    expect(pushMock).toHaveBeenCalledWith('/assessment/resit-scheduling')

    fireEvent.click(screen.getByRole('button', { name: /Applications/i }))
    expect(pushMock).toHaveBeenCalledWith('/assessment/resit-applications')

    fireEvent.click(screen.getByText('Coursework evaluation pending'))
    expect(pushMock).toHaveBeenCalledWith('/assessment/ia-evaluation')
  })

  it('hides Lecturer pending work section for Dean and resolves faculty heading', () => {
    vi.mocked(permHooks.useRawPagePermissions).mockReturnValue({ get: true, overviewfaculty: true })
    vi.mocked(dashboardHooks.useAssessmentOverview).mockReturnValue(
      queryResult({
        data: {
          academicIntakeGuid: 'intake-1',
          isUniversityWide: false,
          facultyGuids: ['fac-1'],
          cwSubmissionPendingCount: 0,
          classTestSubmissionPendingCount: 0,
          cwEvaluationPendingCount: 0,
          ueQpAwaitingVettingCount: 0,
        },
      }),
    )
    vi.mocked(dashboardHooks.useDashboardFaculties).mockReturnValue(
      queryResult({ data: [{ facultyGuid: 'fac-1', facultyName: 'Faculty of ICT' }] }),
    )

    renderPage()
    expect(screen.getByText('Faculty of ICT')).toBeInTheDocument()
    expect(screen.queryByText('Lecturer pending work')).not.toBeInTheDocument()
  })

  it('shows No active window cleanly when resit returns 400 No active window', () => {
    vi.mocked(dashboardHooks.useResitDashboard).mockReturnValue(
      queryResult({
        isError: true,
        error: new AuthError('bad_request', 'No active window', ['No active window'], 400),
      }),
    )

    renderPage()
    expect(screen.getByText('No active window')).toBeInTheDocument()
    expect(screen.getByText('There is no active resit window in this intake.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Resit Master/i }))
    expect(pushMock).toHaveBeenCalledWith('/assessment/resit-configs')
  })

  it('renders Pending actions rows directly on the page and navigates on click', () => {
    renderPage()

    const term1Row = screen.getByText('Term 1 hall tickets not issued')
    const vettingRow = screen.getByText('University exam papers waiting for vetting')
    expect(term1Row).toBeInTheDocument()
    expect(vettingRow).toBeInTheDocument()

    fireEvent.click(term1Row)
    expect(pushMock).toHaveBeenCalledWith('/assessment/hall-ticket?term=1&status=not-issued')

    fireEvent.click(vettingRow)
    expect(pushMock).toHaveBeenCalledWith('/assessment/qp-vetting?tab=vetting')
  })

  it('displays page-level banner when no current academic intake is set', () => {
    vi.mocked(dashboardHooks.useAssessmentOverview).mockReturnValue(
      queryResult({
        isError: true,
        error: new AuthError('bad_request', 'No current academic intake is set.', ['No current academic intake is set.'], 400),
      }),
    )

    renderPage()
    expect(screen.getByText('No current academic intake is set.')).toBeInTheDocument()
  })

  it('expands pending lecturers, debounces search 300ms, filters by type pill, and paginates', () => {
    vi.useFakeTimers()
    vi.mocked(dashboardHooks.usePendingLecturers).mockReturnValue(
      queryResult({
        data: {
          lecturers: {
            items: [
              {
                lecturerGuid: 'lec-1',
                lecturerName: 'HERBERT BULEGA',
                units: [
                  {
                    courseUnitGuid: 'u1',
                    courseUnitCode: 'DMA2221',
                    courseUnitName: 'Lighting and Rendering',
                    classTest: null,
                    coursework: null,
                    universityExam: [
                      {
                        part: 0,
                        levels: [{ level: 1, uploadedCount: 0, requiredCount: 10 }],
                      },
                    ],
                  },
                ],
              },
            ],
            totalCount: 25,
            pageNumber: 1,
            pageSize: 10,
          },
          pendingUnitCount: 36,
        },
      }),
    )

    renderPage()
    expect(screen.getByText('25 lecturers')).toBeInTheDocument()

    // Expand lecturer bar
    fireEvent.click(screen.getByRole('button', { name: /HERBERT BULEGA/i }))
    expect(screen.getByText('DMA2221')).toBeInTheDocument()
    expect(screen.getByText('Section A 0/10')).toBeInTheDocument()

    // Filter pill resets page=1 & sets type=1
    fireEvent.click(screen.getByRole('button', { name: 'Class test' }))
    expect(dashboardHooks.usePendingLecturers).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 10, search: undefined, type: 1 },
      { enabled: true },
    )

    // Search input debounces 300ms
    fireEvent.change(screen.getByLabelText('Search lecturer or course unit'), { target: { value: 'herbert' } })
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(dashboardHooks.usePendingLecturers).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 10, search: 'herbert', type: 1 },
      { enabled: true },
    )

    // Paginate to page 2
    fireEvent.click(screen.getByRole('button', { name: /Next/i }))
    expect(dashboardHooks.usePendingLecturers).toHaveBeenLastCalledWith(
      { page: 2, pageSize: 10, search: 'herbert', type: 1 },
      { enabled: true },
    )
  })

  it('hides Lecturer pending work card completely when pending-lecturers returns HTTP 403', () => {
    vi.mocked(dashboardHooks.usePendingLecturers).mockReturnValue(
      queryResult({
        isError: true,
        error: new AuthError('forbidden', 'Forbidden', undefined, 403),
      }),
    )

    renderPage()
    expect(screen.queryByText('Lecturer pending work')).not.toBeInTheDocument()
  })
})
