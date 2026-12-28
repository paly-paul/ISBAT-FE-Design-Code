import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi, shownIn } from '../helpers/ui'

const state = vi.hoisted(() => ({
  intakes: [
    { intakeGuid: 'int-cur', intakeCode: 20262, description: 'Fall 2026', currentIntake: true },
    { intakeGuid: 'int-prev', intakeCode: 20261, description: 'Spring 2026', currentIntake: false },
  ],
  campuses: Array.from({ length: 52 }, (_, i) => ({
    campusGuid: `camp-${i + 1}`,
    campusName: `Campus ${i + 1}`,
  })),
  getPreview: vi.fn(),
  exportReport: vi.fn(),
  permissions: { get: true, export: true },
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: state.intakes,
    isLoading: false,
    isError: false,
  }),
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
      <button type="button" onClick={() => void startExport()}>
        Export to Excel
      </button>
    )
  },
}))

vi.mock('@/lib/api/assessment/iaResultReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/iaResultReport')>()
  return {
    ...actual,
    getIaResultPreview: (...args: unknown[]) => state.getPreview(...args),
    exportIaResultReport: (...args: unknown[]) => state.exportReport(...args),
  }
})

import IaResultReportPage from '@/app/assessment/reports/ia-result/page'
import * as apiClient from '@/lib/api/client'
import { AuthError } from '@/lib/api/client'

describe('RPT-026 IA Result Report', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.getPreview.mockReset()
    state.exportReport.mockReset()
    state.permissions = { get: true, export: true }
  })

  it('serializes query params (omitting campusGuids when empty) and export payload cleanly', async () => {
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

    const actual = await vi.importActual<typeof import('@/lib/api/assessment/iaResultReport')>(
      '@/lib/api/assessment/iaResultReport',
    )

    await actual.getIaResultPreview({ intakeGuid: 'int-1', category: 1 }, 1, 15)
    expect(getSpy).toHaveBeenCalledWith(
      '/api/v1/assessment/reports/ia-result/preview?intakeGuid=int-1&category=1&pageNumber=1&pageSize=15',
    )

    getSpy.mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 2, pageSize: 15 })
    await actual.getIaResultPreview({ intakeGuid: 'int-1', category: 2, campusGuids: ['c-1', 'c-2'] }, 2, 15)
    expect(getSpy).toHaveBeenLastCalledWith(
      '/api/v1/assessment/reports/ia-result/preview?intakeGuid=int-1&category=2&pageNumber=2&pageSize=15&campusGuids=c-1&campusGuids=c-2',
    )

    const exp = await actual.exportIaResultReport({ intakeGuid: 'int-1', category: 3 })
    expect(postSpy).toHaveBeenCalledWith('/api/v1/assessment/reports/ia-result/export', {
      intakeGuid: 'int-1',
      category: 3,
    })
    expect(exp.job.reportType).toBe('assessment.ia-result')

    postSpy.mockResolvedValueOnce({ data: null, message: 'Export started.' })
    await actual.exportIaResultReport({ intakeGuid: 'int-1', category: 1, campusGuids: ['c-1'] })
    expect(postSpy).toHaveBeenLastCalledWith('/api/v1/assessment/reports/ia-result/export', {
      intakeGuid: 'int-1',
      category: 1,
      campusGuids: ['c-1'],
    })

    getSpy.mockRestore()
    postSpy.mockRestore()
  })

  it('preselects current intake, validates max 50 campuses, appends infinite-scroll pages, uses saved filters on Export, and resets cleanly', async () => {
    const page1Items = Array.from({ length: 15 }, (_, i) => ({
      studentNumber: i === 0 ? null : `01225${String(1000 + i)}`,
      studentName: i === 0 ? null : `Student ${i + 1}`,
      programCode: 'BBAIBS22',
      semesterCode: 2,
      unitCode: 'BBA1210',
      unitName: 'Business Statistics',
      markScored: i === 0 ? 18.5 : 40,
      maxMark: 50,
    }))
    const page2Items = [
      {
        studentNumber: '012259999',
        studentName: 'Page Two Student',
        programCode: 'BSCAIT',
        semesterCode: 1,
        unitCode: 'CSC1101',
        unitName: 'Programming',
        markScored: 27,
        maxMark: 30,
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
        reportJobGuid: 'job-26',
        reportType: 'assessment.ia-result',
        reportName: 'IA Result Report',
        status: { value: 1, name: 'Queued' },
        isExpired: false,
      },
      message: 'Export started.',
    })

    const { user } = renderUi(<IaResultReportPage />)

    // Current intake preselected and Assessment Type defaulted to Class Test
    expect(shownIn('Academic Session')).toBe('Fall 2026 (20262)')
    const typeGroup = screen.getByRole('radiogroup', { name: 'Assessment Type' })
    expect(within(typeGroup).getByRole('radio', { name: 'Class Test' })).toBeChecked()

    // Selecting all 52 campuses (> 50) shows validation error and disables Process
    await user.click(screen.getByRole('button', { name: 'All campuses' }))
    const drop = document.querySelector('.ss-drop') as HTMLElement
    await user.click(within(drop).getByText('Select All'))
    expect(screen.getByText('Select at most 50 campuses.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Process/ })).toBeDisabled()

    // Clear campuses back to All and choose Course Work (2)
    await user.click(within(drop).getByText('Select All'))
    expect(screen.queryByText('Select at most 50 campuses.')).not.toBeInTheDocument()
    await user.click(within(typeGroup).getByRole('radio', { name: 'Course Work' }))

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('Student 2')).toBeInTheDocument())
    expect(state.getPreview).toHaveBeenCalledTimes(1)
    expect(state.getPreview).toHaveBeenCalledWith(
      { intakeGuid: 'int-cur', category: 2, campusGuids: undefined },
      1,
      15,
    )
    expect(document.querySelector('.rpt-count')).toHaveTextContent('16 rows')

    // Null studentNumber & studentName render as em-dash and decimal mark stays unrounded
    const firstRow = document.querySelectorAll('tbody tr')[0] as HTMLElement
    expect(within(firstRow).getAllByText('—')).toHaveLength(2)
    expect(within(firstRow).getByText('18.5')).toBeInTheDocument()

    // Scroll near bottom appends page 2 cleanly with running # 16 (and only hits preview once for page 2)
    const tblWrap = document.querySelector('.tbl-wrap') as HTMLElement
    Object.defineProperty(tblWrap, 'scrollHeight', { value: 1000, configurable: true })
    Object.defineProperty(tblWrap, 'clientHeight', { value: 400, configurable: true })
    Object.defineProperty(tblWrap, 'scrollTop', { value: 550, configurable: true })
    fireEvent.scroll(tblWrap)
    fireEvent.scroll(tblWrap)

    await waitFor(() => expect(screen.getByText('Page Two Student')).toBeInTheDocument())
    expect(state.getPreview).toHaveBeenCalledTimes(2)
    expect(state.getPreview).toHaveBeenLastCalledWith(
      { intakeGuid: 'int-cur', category: 2, campusGuids: undefined },
      2,
      15,
    )
    const row16 = screen.getByText('Page Two Student').closest('tr') as HTMLElement
    expect(within(row16).getByText('16')).toBeInTheDocument()

    // Change live filters without pressing Process -> Export still sends saved filters
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await pickOptionFor(user, 'Academic Session', 'Spring 2026 (20261)')
    await user.click(within(screen.getByRole('radiogroup', { name: 'Assessment Type' })).getByRole('radio', { name: 'Class Activity' }))
    await user.click(screen.getByRole('button', { name: 'Export to Excel' }))
    expect(state.exportReport).toHaveBeenCalledWith({
      intakeGuid: 'int-cur',
      category: 2,
      campusGuids: undefined,
    })

    // Reset sets session back to current intake, type back to Class Test, and clears results
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(shownIn('Academic Session')).toBe('Fall 2026 (20262)')
    expect(within(screen.getByRole('radiogroup', { name: 'Assessment Type' })).getByRole('radio', { name: 'Class Test' })).toBeChecked()
    expect(screen.queryByText('Page Two Student')).not.toBeInTheDocument()
  })

  it('handles empty state, error + Retry recovery, and hides Export without permission', async () => {
    state.getPreview
      .mockRejectedValueOnce(new AuthError('unknown', 'unknown', undefined, 500))
      .mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 1, pageSize: 15 })

    const { user } = renderUi(<IaResultReportPage />)
    await user.click(screen.getByRole('button', { name: /Process/ }))

    await waitFor(() =>
      expect(screen.getByText('Could not load IA Result Report. Please try again.')).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Retry/ }))
    await waitFor(() => expect(screen.getByText('No IA marks match these filters')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    // Permission gate hides Export even when rows are present
    state.permissions = { get: true, export: false }
    state.getPreview.mockResolvedValueOnce({
      items: [
        {
          studentNumber: '012250001',
          studentName: 'SAMPLE STUDENT',
          programCode: 'BBAIBS22',
          semesterCode: 2,
          unitCode: 'BBA1210',
          unitName: 'Business Statistics',
          markScored: 42,
          maxMark: 50,
        },
      ],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('SAMPLE STUDENT')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
  })
})
