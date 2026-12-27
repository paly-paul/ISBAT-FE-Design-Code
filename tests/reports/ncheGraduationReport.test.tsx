import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getNcheGraduationPreview: vi.fn(),
  exportNcheGraduationReport: vi.fn(),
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
  ReportExportControls: ({ hideWithoutPermission }: { hideWithoutPermission?: boolean }) => {
    if (hideWithoutPermission && !state.permissions.export) return null
    return <button type="button">Export to Excel</button>
  },
}))

vi.mock('@/lib/api/assessment/ncheGraduationReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/ncheGraduationReport')>()
  return {
    ...actual,
    getNcheGraduationPreview: (...args: unknown[]) => state.getNcheGraduationPreview(...args),
    exportNcheGraduationReport: (...args: unknown[]) => state.exportNcheGraduationReport(...args),
  }
})

import NcheGraduationReportPage from '@/app/assessment/reports/nche-graduation/page'
import { AuthError } from '@/lib/api/client'

describe('RPT-063 NCHE Graduation Report', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, export: true }
  })

  it('preselects currentIntake, renders two-row grouped headers + totals, handles empty & reset', async () => {
    state.getNcheGraduationPreview.mockResolvedValueOnce({
      columns: [
        { levelName: 'Bachelors', gender: 'M' },
        { levelName: 'Bachelors', gender: 'F' },
        { levelName: 'Diploma', gender: 'M' },
      ],
      rows: [
        { clusterName: 'Business, Administration, Management', counts: [11, 8, 0] },
        { clusterName: 'Information and Communication Technologies', counts: [55, 11, 11] },
      ],
      totals: [66, 19, 11],
    })

    const { user } = renderUi(<NcheGraduationReportPage />)
    expect(screen.getByText('Fall 2026 (20262)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('Business, Administration, Management')).toBeInTheDocument())
    expect(state.getNcheGraduationPreview).toHaveBeenCalledTimes(1)
    expect(state.getNcheGraduationPreview).toHaveBeenCalledWith(['int-1'])

    const bachelorsHeader = screen.getByRole('columnheader', { name: 'Bachelors' })
    expect(bachelorsHeader).toHaveAttribute('colspan', '2')
    expect(screen.getByRole('columnheader', { name: 'Diploma' })).toHaveAttribute('colspan', '1')
    expect(screen.getByRole('cell', { name: 'Total' })).toBeInTheDocument()
    expect(screen.getByText('66')).toBeInTheDocument()
    expect(screen.getByText('19')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    state.getNcheGraduationPreview.mockResolvedValueOnce({ columns: [], rows: [], totals: [] })
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('No records found.')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    state.permissions = { get: true, export: false }
    state.getNcheGraduationPreview.mockRejectedValueOnce(new AuthError('not_found', 'unknown', undefined, 404))
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() =>
      expect(screen.getByText('NCHE Graduation Report endpoint is not yet available on the backend server (404).')).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByRole('button', { name: /Process/ })).toBeDisabled()
    expect(screen.getByText('Select Academic Session(s), then Process')).toBeInTheDocument()
  })
})
