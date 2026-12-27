import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getListPreview: vi.fn(),
  getAgePreview: vi.fn(),
  getHecPreview: vi.fn(),
  getIntlPreview: vi.fn(),
  exportReports: vi.fn(),
  lastExportError: null as string | null,
  permissions: { get: true, export: true },
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'int-1', intakeCode: 20262, description: 'Fall 2026', currentIntake: true },
      { intakeGuid: 'int-2', intakeCode: 20261, description: 'Spring 2026', currentIntake: false },
    ],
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

vi.mock('@/lib/api/academic/ncheStudentReports', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/academic/ncheStudentReports')>()
  return {
    ...actual,
    getNcheStudentsListPreview: (...args: unknown[]) => state.getListPreview(...args),
    getNcheStudentsAgePreview: (...args: unknown[]) => state.getAgePreview(...args),
    getNcheStudentsHecPreview: (...args: unknown[]) => state.getHecPreview(...args),
    getNcheStudentsInternationalPreview: (...args: unknown[]) => state.getIntlPreview(...args),
    exportNcheStudentReports: (...args: unknown[]) => state.exportReports(...args),
  }
})

import NcheStudentReportsPage from '@/app/academic/reports/nche-students/page'
import * as ncheApi from '@/lib/api/academic/ncheStudentReports'
import * as apiClient from '@/lib/api/client'
import { AuthError } from '@/lib/api/client'

describe('NCHE Student Reports (/academic/reports/nche-students & RPT-064)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.lastExportError = null
    state.permissions = { get: true, export: true }
  })

  it('serializes intakeGuids and reports payload cleanly on actual API client wrappers', async () => {
    const getSpy = vi.spyOn(apiClient, 'apiGet').mockResolvedValueOnce({ columns: [], rows: [] })
    const postSpy = vi.spyOn(apiClient, 'apiPostWithMessage').mockResolvedValueOnce({
      data: {
        reportJobGuid: 'job-1',
        reportType: 'NCHE_STUDENT_REPORTS',
        reportName: 'NCHE Student Reports',
        status: 1,
        statusName: 'Queued',
        requestedAt: '2026-12-27T08:00:00Z',
      },
      message: 'Export started. You will be notified when it is ready to download.',
    })

    // Exercise actual implementations directly using vi.importActual
    const actualMod = await vi.importActual<typeof import('@/lib/api/academic/ncheStudentReports')>(
      '@/lib/api/academic/ncheStudentReports',
    )
    await actualMod.getNcheStudentsInternationalPreview(['g-1', 'g-2'])
    expect(getSpy).toHaveBeenCalledWith(
      '/api/v1/academic/reports/nche-students/international?intakeGuids=g-1&intakeGuids=g-2',
    )

    const exported = await actualMod.exportNcheStudentReports(['g-1'], ['List', 'International'])
    expect(postSpy).toHaveBeenCalledWith('/api/v1/academic/reports/nche-students/export', {
      intakeGuids: ['g-1'],
      reports: ['List', 'International'],
    })
    expect(exported.job.reportJobGuid).toBe('job-1')

    getSpy.mockRestore()
    postSpy.mockRestore()
    expect(ncheApi.ALL_NCHE_STUDENT_EXPORT_REPORTS).toEqual(['List', 'Age', 'Hec', 'International'])
  })

  it('preselects currentIntake, lazy-loads only active tab without duplicate calls, paginates List, and renders two-row headers for International/Age/HEC', async () => {
    const listRows = Array.from({ length: 27 }, (_, idx) => ({
      slNo: idx + 1,
      studentNumber: `ISB${String(idx + 1).padStart(3, '0')}`,
      studentName: `Student ${idx + 1}`,
      programme: 'BBA',
      level: 'Bachelors',
      cluster: 'Business, Administration, Management',
      academicSession: 20262,
      gender: idx % 2 === 0 ? 'Female' : 'Male',
      dob: '2003-05-04T00:00:00',
      country: 'Kenya',
    }))

    state.getListPreview.mockResolvedValue({ rows: listRows })
    state.getIntlPreview.mockResolvedValue({
      columns: [
        { levelName: 'Bachelors', gender: 'M' },
        { levelName: 'Bachelors', gender: 'F' },
        { levelName: 'Diploma', gender: 'F' },
      ],
      rows: [{ countryName: 'Kenya', counts: [12, 8, 0] }],
    })
    state.getAgePreview.mockResolvedValue({
      columns: [
        { year: 1, gender: 'M' },
        { year: 1, gender: 'F' },
        { year: 2, gender: 'F' },
      ],
      rows: [
        { ageGroup: '18 or less', counts: [1, 0, 0], total: 1 },
        { ageGroup: '20', counts: [1, 1, 0], total: 2 },
        { ageGroup: 'Total', counts: [2, 1, 0], total: 3 },
      ],
    })
    state.getHecPreview.mockResolvedValue({
      columns: [
        { nationality: 'Ugandans', gender: 'M' },
        { nationality: 'Ugandans', gender: 'F' },
        { nationality: 'Non-Ugandans', gender: 'M' },
      ],
      rows: [{ categoryName: 'HEC - Business', counts: [12, 8, 1] }],
    })

    const { user } = renderUi(<NcheStudentReportsPage />)
    expect(screen.getByText('Fall 2026 (20262)')).toBeInTheDocument()

    // Process triggers ONLY the active tab ('list'), not Age / HEC / International
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('ISB001')).toBeInTheDocument())
    expect(state.getListPreview).toHaveBeenCalledTimes(1)
    expect(state.getListPreview).toHaveBeenCalledWith(['int-1'])
    expect(state.getAgePreview).not.toHaveBeenCalled()
    expect(state.getHecPreview).not.toHaveBeenCalled()
    expect(state.getIntlPreview).not.toHaveBeenCalled()

    // Client-side pagination on List (25 per page, 04/May/2003 date formatting)
    expect(screen.getAllByText('04/May/2003').length).toBeGreaterThan(0)
    expect(screen.getByText('Page 1 of 2 · 27 students')).toBeInTheDocument()
    expect(screen.queryByText('ISB026')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(screen.getByText('Page 2 of 2 · 27 students')).toBeInTheDocument()
    expect(screen.getByText('ISB026')).toBeInTheDocument()
    expect(state.getListPreview).toHaveBeenCalledTimes(1)

    // Switch to International Students tab (RPT-064)
    await user.click(screen.getByRole('tab', { name: /International Students/ }))
    await waitFor(() => expect(screen.getByText('Kenya')).toBeInTheDocument())
    expect(state.getIntlPreview).toHaveBeenCalledTimes(1)
    const intlTable = screen.getByRole('table')
    expect(within(intlTable).getByRole('columnheader', { name: 'Country' })).toBeInTheDocument()
    expect(within(intlTable).getByRole('columnheader', { name: 'Bachelors' })).toHaveAttribute('colspan', '2')
    expect(within(intlTable).getByRole('columnheader', { name: 'Diploma' })).toHaveAttribute('colspan', '1')
    const firstSubHeader = within(intlTable).getAllByRole('columnheader', { name: 'M' })[0]
    expect(firstSubHeader).toHaveStyle({ position: 'static' })
    expect(within(intlTable).getByText('12')).toBeInTheDocument()
    expect(within(intlTable).getByText('8')).toBeInTheDocument()
    expect(within(intlTable).getByText('0')).toBeInTheDocument()

    // Switch to Age tab and verify Total column & tfoot row
    await user.click(screen.getByRole('tab', { name: /^Age$/ }))
    await waitFor(() => expect(screen.getByText('18 or less')).toBeInTheDocument())
    expect(state.getAgePreview).toHaveBeenCalledTimes(1)
    const ageTable = screen.getByRole('table')
    expect(within(ageTable).getByRole('columnheader', { name: 'Age Group' })).toBeInTheDocument()
    expect(within(ageTable).getByRole('columnheader', { name: 'Year 1' })).toHaveAttribute('colspan', '2')
    expect(within(ageTable).getByRole('columnheader', { name: 'Total' })).toBeInTheDocument()
    const footer = ageTable.querySelector('tfoot')
    expect(footer).not.toBeNull()
    expect(within(footer!).getByText('Total')).toBeInTheDocument()
    expect(within(footer!).getByText('3')).toBeInTheDocument()

    // Switch to HEC Categories tab
    await user.click(screen.getByRole('tab', { name: /HEC Categories/ }))
    await waitFor(() => expect(screen.getByText('HEC - Business')).toBeInTheDocument())
    expect(state.getHecPreview).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('columnheader', { name: 'Ugandans' })).toHaveAttribute('colspan', '2')
    expect(screen.getByRole('columnheader', { name: 'Non-Ugandans' })).toHaveAttribute('colspan', '1')

    // Switching back to International Students within same runId does NOT trigger a duplicate fetch
    await user.click(screen.getByRole('tab', { name: /International Students/ }))
    await waitFor(() => expect(screen.getByText('Kenya')).toBeInTheDocument())
    expect(state.getIntlPreview).toHaveBeenCalledTimes(1)
  })

  it('validates export report checkboxes, handles empty/404+retry, gates export permission, and clears on Cancel', async () => {
    state.getIntlPreview.mockResolvedValueOnce({
      columns: [{ levelName: 'Bachelors', gender: 'M' }],
      rows: [],
    })
    state.exportReports.mockResolvedValueOnce({
      job: {
        reportJobGuid: 'job-2',
        reportType: 'NCHE_STUDENT_REPORTS',
        reportName: 'NCHE Student Reports',
        status: { value: 1, name: 'Queued' },
        isExpired: false,
      },
      message: 'Export started.',
    })

    const { user } = renderUi(<NcheStudentReportsPage />)
    await user.click(screen.getByRole('tab', { name: /International Students/ }))
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))

    // Empty rows even with non-empty columns shows "No records found."
    await waitFor(() => expect(screen.getByText('No records found.')).toBeInTheDocument())

    // Untick all 4 export checkboxes -> shows "Select at least one report." & blocks export call
    const group = screen.getByRole('group', { name: 'Reports to include in Excel export' })
    const checkboxes = within(group).getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(4)
    for (const cb of checkboxes) {
      expect(cb).toBeChecked()
      await user.click(cb)
    }
    expect(screen.getByText('Select at least one report.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Export to Excel' }))
    expect(state.exportReports).not.toHaveBeenCalled()

    // Re-tick International Students and List -> sends selected reports array
    await user.click(within(group).getByLabelText('List'))
    await user.click(within(group).getByLabelText('International Students'))
    await user.click(screen.getByRole('button', { name: 'Export to Excel' }))
    expect(state.exportReports).toHaveBeenCalledWith(['int-1'], ['List', 'International'])

    // Empty-body 400 ('unknown') translates into a clear message instead of leaking "unknown"
    state.exportReports.mockRejectedValueOnce(new AuthError('unknown', 'unknown', undefined, 400))
    await user.click(screen.getByRole('button', { name: 'Export to Excel' }))
    await waitFor(() =>
      expect(state.lastExportError).toBe(
        'Export request was rejected by the server. One or more selected reports may not be available on the backend yet.',
      ),
    )

    // Error 404 + Retry + permission hiding export controls
    state.permissions = { get: true, export: false }
    state.getIntlPreview.mockRejectedValueOnce(new AuthError('not_found', 'unknown', undefined, 404))
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() =>
      expect(screen.getByText('NCHE Student Reports endpoint is not yet available on the backend server (404).')).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Reports to include in Excel export' })).not.toBeInTheDocument()

    // Cancel clears selection & results and shows "Select at least one intake."
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: /Process/ })).toBeDisabled()
    expect(screen.getAllByText('Select at least one intake.').length).toBeGreaterThan(0)
    expect(screen.getByText('Select Intake(s), then Process')).toBeInTheDocument()
  })
})
