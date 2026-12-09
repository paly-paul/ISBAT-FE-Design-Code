import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import * as dashboardApi from '@/lib/api/assessment/dashboard'
import {
  useAssessmentLecturers,
  useAssessmentOverview,
  useLecturerDashboard,
  useLecturerPendingQuestions,
  usePendingLecturers,
  useResitDashboard,
} from '@/hooks/assessment/useAssessmentDashboard'

vi.mock('@/lib/api/assessment/dashboard', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/assessment/dashboard')>(
    '@/lib/api/assessment/dashboard',
  )
  return {
    ...actual,
    getAssessmentOverview: vi.fn(),
    getAssessmentLecturers: vi.fn(),
    getLecturerPendingQuestions: vi.fn(),
    getPendingLecturers: vi.fn(),
    getResitDashboard: vi.fn(),
    getLecturerDashboard: vi.fn(),
  }
})

function createWrapper() {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retryDelay: 0 },
    },
  })
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  }
}

describe('useAssessmentDashboard custom hooks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not call API when enabled is false', () => {
    renderHook(() => useAssessmentOverview({ enabled: false }), { wrapper: createWrapper() })
    renderHook(() => useLecturerDashboard({ enabled: false }), { wrapper: createWrapper() })
    expect(dashboardApi.getAssessmentOverview).not.toHaveBeenCalled()
    expect(dashboardApi.getLecturerDashboard).not.toHaveBeenCalled()
  })

  it('keeps useLecturerPendingQuestions disabled until lecturerGuid is non-empty', () => {
    renderHook(() => useLecturerPendingQuestions({ lecturerGuid: '   ' }), { wrapper: createWrapper() })
    expect(dashboardApi.getLecturerPendingQuestions).not.toHaveBeenCalled()
  })

  it('does not retry 404 errors on lecturer dropdown query', async () => {
    vi.mocked(dashboardApi.getAssessmentLecturers).mockRejectedValue(
      new AuthError('unknown', undefined, undefined, 404),
    )

    const { result } = renderHook(() => useAssessmentLecturers(), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(dashboardApi.getAssessmentLecturers).toHaveBeenCalledTimes(1)
  })

  it('does not retry 400 No active window on resit query', async () => {
    vi.mocked(dashboardApi.getResitDashboard).mockRejectedValue(
      new AuthError('bad_request', 'No active window', ['No active window'], 400),
    )

    const { result } = renderHook(() => useResitDashboard(1, 10), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(dashboardApi.getResitDashboard).toHaveBeenCalledTimes(1)
  })

  it('respects enabled flag and does not retry 403 on usePendingLecturers', async () => {
    renderHook(() => usePendingLecturers({ page: 1, pageSize: 10 }, { enabled: false }), {
      wrapper: createWrapper(),
    })
    expect(dashboardApi.getPendingLecturers).not.toHaveBeenCalled()

    vi.mocked(dashboardApi.getPendingLecturers).mockRejectedValue(
      new AuthError('forbidden', 'Forbidden', undefined, 403),
    )

    const { result } = renderHook(() => usePendingLecturers({ page: 1, pageSize: 10 }), {
      wrapper: createWrapper(),
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(dashboardApi.getPendingLecturers).toHaveBeenCalledTimes(1)
  })
})
