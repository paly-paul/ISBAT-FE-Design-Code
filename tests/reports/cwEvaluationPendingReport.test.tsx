import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../helpers/ui'

const state = vi.hoisted(() => ({
  campuses: Array.from({ length: 52 }, (_, i) => ({
    campusGuid: `camp-${i + 1}`,
    campusName: `Campus ${i + 1}`,
  })),
  getPreview: vi.fn(),
  exportReport: vi.fn(),
  permissions: { get: true, export: true },
  lastExportError: null as string | null,
}))

vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({
    data: state.campuses,
    isLoading: false,
    isError: false,
  }),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => state.permissions,
  useRawPagePermissions: () => state.permissions,
}))

vi.mock('@/hooks/users/useActionGuard', () => ({
  useActionGuard: () => (action: string, fn: () => void) => {
    if ((state.permissions as Record<string, boolean>)[action]) fn()
  },
}))

vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: ({
    hideWithoutPermission,
    startExport,
  }: {
    hideWithoutPermission?: boolean
    startExport: () => Promise<unknown>
  }) => {
    if (hideWithoutPermission && !state.permissions.export) return null
    return (
      <button
        type="button"
        onClick={() => {
          state.lastExportError = null
          void startExport().catch((err: unknown) => {
            state.lastExportError = err instanceof Error ? err.message : String(err)
          })
        }}
      >
        Export to Excel
      </button>
    )
  },
}))

vi.mock('@/lib/api/assessment/cwEvaluationPendingReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/cwEvaluationPendingReport')>()
  return {
    ...actual,
    getCwEvaluationPendingPreview: (...args: unknown[]) => state.getPreview(...args),
    exportCwEvaluationPendingReport: (...args: unknown[]) => state.exportReport(...args),
  }
})

import CwEvaluationPendingReportPage from '@/app/assessment/reports/cw-evaluation-pending/page'
import * as apiClient from '@/lib/api/client'
import { AuthError } from '@/lib/api/client'

describe('RPT-027 Course Work Evaluation Pending List', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.getPreview.mockReset()
    state.exportReport.mockReset()
    state.lastExportError = null
    state.permissions = { get: true, export: true }
  })

  it('serializes query params (omitting term when All) and export payload cleanly', async () => {
    const getSpy = vi.spyOn(apiClient, 'apiGet').mockResolvedValueOnce({
      items: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 15,
    })
    const postSpy = vi.spyOn(apiClient, 'apiPostWithMessage').mockResolvedValueOnce({
      data: null,
      message: 'Export started.',
    })

    const actual = await vi.importActual<typeof import('@/lib/api/assessment/cwEvaluationPendingReport')>(
      '@/lib/api/assessment/cwEvaluationPendingReport',
    )

    await actual.getCwEvaluationPendingPreview({ campusGuids: ['c-1', 'c-2'] }, 1, 15)
    expect(getSpy).toHaveBeenCalledWith(
      '/api/v1/assessment/reports/cw-evaluation-pending/preview?pageNumber=1&pageSize=15&campusGuids=c-1&campusGuids=c-2',
    )

    getSpy.mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 2, pageSize: 15 })
    await actual.getCwEvaluationPendingPreview({ term: 2 }, 2, 15)
    expect(getSpy).toHaveBeenLastCalledWith(
      '/api/v1/assessment/reports/cw-evaluation-pending/preview?pageNumber=2&pageSize=15&term=2',
    )

    const exp = await actual.exportCwEvaluationPendingReport({})
    expect(postSpy).toHaveBeenCalledWith('/api/v1/assessment/reports/cw-evaluation-pending/export', {
      campusGuids: null,
      term: null,
    })
    expect(exp.job.reportType).toBe('assessment.cw-evaluation-pending')

    getSpy.mockRestore()
    postSpy.mockRestore()
  })

  it('validates max 50 campuses, appends infinite-scroll pages, reuses saved filters for Export, and resets cleanly', async () => {
    const page1Items = Array.from({ length: 15 }, (_, i) => ({
      unitCode: `UNIT${String(101 + i)}`,
      unitName: `Course ${i + 1}`,
      lecturerName: i === 0 ? null : `Lecturer ${i + 1}`,
      pendingCount: 20 + i,
    }))
    const page2Items = [
      {
        unitCode: 'UNIT201',
        unitName: 'Course 16',
        lecturerName: 'Lecturer 16',
        pendingCount: 5,
      },
    ]

    state.getPreview
      .mockResolvedValueOnce({
        items: page1Items,
        totalCount: 16,
        pageNumber: 1,
        pageSize: 15,
      })
      .mockResolvedValueOnce({
        items: page2Items,
        totalCount: 16,
        pageNumber: 2,
        pageSize: 15,
      })
    state.exportReport.mockResolvedValueOnce({
      job: {
        reportJobGuid: 'job-27',
        reportType: 'assessment.cw-evaluation-pending',
        reportName: 'Course Work Evaluation Pending List',
        status: { value: 1, name: 'Queued' },
        isExpired: false,
      },
      message: 'Export started.',
    })

    const { user } = renderUi(<CwEvaluationPendingReportPage />)

    // Fixed Assessment Type text and Term radio defaulting to All
    expect(screen.getByText('Course Work')).toBeInTheDocument()
    const termGroup = screen.getByRole('radiogroup', { name: 'Term' })
    expect(within(termGroup).getByRole('radio', { name: 'All' })).toBeChecked()

    // Selecting all 52 campuses (> 50) shows validation and blocks API call
    await user.click(screen.getByRole('button', { name: 'All campuses' }))
    const drop = document.querySelector('.ss-drop') as HTMLElement
    await user.click(within(drop).getByText('Select All'))
    expect(screen.getByText('Select at most 50 campuses.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Process/ })).toBeDisabled()

    // Clear campuses back to All and select Term 1
    await user.click(within(drop).getByText('Select All'))
    expect(screen.queryByText('Select at most 50 campuses.')).not.toBeInTheDocument()
    await user.click(within(termGroup).getByRole('radio', { name: 'Term 1' }))

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('UNIT101')).toBeInTheDocument())
    expect(state.getPreview).toHaveBeenCalledWith({ campusGuids: undefined, term: 1 }, 1, 15)
    expect(document.querySelector('.rpt-count')).toHaveTextContent('16 rows')

    // Lecturer null renders as em-dash
    const firstRow = screen.getByText('UNIT101').closest('tr') as HTMLElement
    expect(within(firstRow).getByText('—')).toBeInTheDocument()
    expect(within(firstRow).getByText('20')).toBeInTheDocument()

    // Scroll near bottom appends page 2 cleanly with running Sl No 16
    const tblWrap = document.querySelector('.tbl-wrap') as HTMLElement
    Object.defineProperty(tblWrap, 'scrollHeight', { value: 1000, configurable: true })
    Object.defineProperty(tblWrap, 'clientHeight', { value: 400, configurable: true })
    Object.defineProperty(tblWrap, 'scrollTop', { value: 550, configurable: true })
    fireEvent.scroll(tblWrap)

    await waitFor(() => expect(screen.getByText('UNIT201')).toBeInTheDocument())
    expect(state.getPreview).toHaveBeenCalledWith({ campusGuids: undefined, term: 1 }, 2, 15)
    const row16 = screen.getByText('UNIT201').closest('tr') as HTMLElement
    expect(within(row16).getByText('16')).toBeInTheDocument()

    // Change live Term filter to Term 2 without pressing Process -> Export still sends saved Term 1
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(within(screen.getByRole('radiogroup', { name: 'Term' })).getByRole('radio', { name: 'Term 2' }))
    await user.click(screen.getByRole('button', { name: 'Export to Excel' }))
    expect(state.exportReport).toHaveBeenCalledWith({ campusGuids: undefined, term: 1 })

    // Reset clears Term back to All and clears results
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(within(screen.getByRole('radiogroup', { name: 'Term' })).getByRole('radio', { name: 'All' })).toBeChecked()
    expect(screen.queryByText('UNIT101')).not.toBeInTheDocument()
  })

  it('handles empty state, error + Retry recovery, and hides Export without permission', async () => {
    state.getPreview
      .mockRejectedValueOnce(new AuthError('unknown', 'unknown', undefined, 500))
      .mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 1, pageSize: 15 })

    const { user } = renderUi(<CwEvaluationPendingReportPage />)
    await user.click(screen.getByRole('button', { name: /Process/ }))

    await waitFor(() => expect(screen.getByText('Could not load Course Work Evaluation Pending List. Please try again.')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    // Clicking Retry recovers and renders empty state with hidden Export
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    await waitFor(() => expect(screen.getByText('No course work is pending evaluation')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    // Permissions gate hides Export even when rows exist
    state.permissions = { get: true, export: false }
    state.getPreview.mockResolvedValueOnce({
      items: [{ unitCode: 'CS101', unitName: 'Intro', lecturerName: 'Dr. Ada', pendingCount: 3 }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('CS101')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
  })
})
