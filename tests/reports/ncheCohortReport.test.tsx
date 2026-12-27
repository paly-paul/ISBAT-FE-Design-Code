import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getNcheCohortPreview: vi.fn(),
  exportNcheCohortReport: vi.fn(),
  permissions: { get: true, export: true },
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'int-1', intakeCode: 20252, description: 'Fall 2025', currentIntake: true },
      { intakeGuid: 'int-2', intakeCode: 20251, description: 'Spring 2025', currentIntake: false },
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

vi.mock('@/lib/api/assessment/ncheCohortReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/ncheCohortReport')>()
  return {
    ...actual,
    getNcheCohortPreview: (...args: unknown[]) => state.getNcheCohortPreview(...args),
    exportNcheCohortReport: (...args: unknown[]) => state.exportNcheCohortReport(...args),
  }
})

import NcheCohortReportPage from '@/app/assessment/reports/nche-cohort/page'
import { AuthError } from '@/lib/api/client'

describe('RPT-062 NCHE Cohort Report', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, export: true }
  })

  it('preselects currentIntake, renders 5 columns & 3 rows with 0s, handles 404/retry, gates export, and resets', async () => {
    state.getNcheCohortPreview.mockResolvedValueOnce({
      rows: [
        { title: 'Enrolment in 20212', threeYearMale: 0, threeYearFemale: 0, fourYearMale: 0, fourYearFemale: 0 },
        { title: 'Enrolment in 20222', threeYearMale: 0, threeYearFemale: 0, fourYearMale: 0, fourYearFemale: 0 },
        { title: 'Completed on time - 20252', threeYearMale: 163, threeYearFemale: 76, fourYearMale: 31, fourYearFemale: 14 },
      ],
    })

    const { user } = renderUi(<NcheCohortReportPage />)
    expect(screen.getByText('Fall 2025 (20252)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('Completed on time - 20252')).toBeInTheDocument())
    expect(state.getNcheCohortPreview).toHaveBeenCalledTimes(1)
    expect(state.getNcheCohortPreview).toHaveBeenCalledWith(['int-1'])

    expect(screen.getByRole('columnheader', { name: 'Description' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: '3-Year Course - Male' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: '3-Year Course - Female' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: '4-Year Course - Male' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: '4-Year Course - Female' })).toBeInTheDocument()
    expect(screen.getByText('163')).toBeInTheDocument()
    expect(screen.getAllByText('0').length).toBe(8)
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    state.permissions = { get: true, export: false }
    state.getNcheCohortPreview.mockRejectedValueOnce(new AuthError('not_found', 'unknown', undefined, 404))
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() =>
      expect(screen.getByText('NCHE Cohort Report endpoint is not yet available on the backend server (404).')).toBeInTheDocument(),
    )
    expect(state.getNcheCohortPreview).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByRole('button', { name: /Process/ })).toBeDisabled()
    expect(screen.getByText('Select Academic Session(s), then Process')).toBeInTheDocument()
  })
})
