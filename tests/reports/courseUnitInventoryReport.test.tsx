import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOption, renderUi } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getCourseUnitInventoryPreview: vi.fn(),
  exportCourseUnitInventoryReport: vi.fn(),
  permissions: { get: true, export: true },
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

vi.mock('@/lib/api/academic/courseUnitInventoryReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/academic/courseUnitInventoryReport')>()
  return {
    ...actual,
    getCourseUnitInventoryPreview: (...args: unknown[]) => state.getCourseUnitInventoryPreview(...args),
    exportCourseUnitInventoryReport: (...args: unknown[]) => state.exportCourseUnitInventoryReport(...args),
  }
})

import CourseUnitInventoryReportPage from '@/app/academic/reports/course-unit-inventory/page'

describe('Course Unit Inventory Report (Paged + Term Option Loading)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, export: true }
  })

  it('loads filterOptions immediately on Term select, supports Previous/Next pagination, and shows empty state', async () => {
    state.getCourseUnitInventoryPreview.mockResolvedValue({
      term: 1,
      intakeGuid: 'int-1',
      intakeCode: 20262,
      intakeName: 'Fall 2026',
      rows: {
        items: [{
          unitGuid: 'u-1',
          unitCode: 'BAE1102',
          unitName: 'Introduction to Microeconomics',
          programGuid: 'p-1',
          programCode: 'BSc.AEF24',
          programName: 'Bachelor of Science in Applied Economics - F24',
          semesterGuid: 's-1',
          semesterName: 'Year One - Semester One',
          semCode: 1,
          unitCategoryGuid: 'c-1',
          unitCategoryName: 'Core',
          unitTypeGuid: 't-1',
          unitTypeName: 'Theory',
          lecturers: [{ employeeGuid: 'e-1', name: 'MBABAZIZE MBABAZI' }],
          eligibleStudents: 15,
        }],
        totalCount: 20,
        pageNumber: 1,
        pageSize: 15,
      },
      filterOptions: {
        programs: [{ programGuid: 'p-1', programCode: 'BSc.AEF24', programName: 'Applied Economics' }],
        semesters: [{ semesterGuid: 's-1', semesterName: 'Year One - Semester One', semCode: 1, programGuid: 'p-1', programCode: 'BSc.AEF24' }],
        lecturers: [{ employeeGuid: 'e-1', name: 'MBABAZIZE MBABAZI' }],
      },
    })

    const { user } = renderUi(<CourseUnitInventoryReportPage />)
    expect(screen.getAllByRole('button', { name: 'Select a term first' })[0]).toBeDisabled()

    await pickOption(user, 'Select term', 'Term 1')
    await waitFor(() => expect(state.getCourseUnitInventoryPreview).toHaveBeenCalledWith({ term: 1 }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'All programmes' })).toBeEnabled())
    // Selecting Term alone does not render the results table yet.
    expect(screen.getByText('Choose a term, then Process')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('BAE1102')).toBeInTheDocument())
    expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Next/ }))
    await waitFor(() =>
      expect(state.getCourseUnitInventoryPreview).toHaveBeenCalledWith({ term: 1 }, 2, 15),
    )
    expect(screen.getByText(/Page 2 of 2/)).toBeInTheDocument()

    state.getCourseUnitInventoryPreview.mockResolvedValueOnce({
      term: 1,
      intakeGuid: 'int-1',
      intakeCode: 20262,
      intakeName: 'Fall 2026',
      rows: { items: [], totalCount: 0, pageNumber: 1, pageSize: 15 },
      filterOptions: { programs: [], semesters: [], lecturers: [] },
    })
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('No course units are running in this term')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    state.getCourseUnitInventoryPreview.mockRejectedValueOnce(new Error('unknown'))
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('Something went wrong. Please try again.')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
  })
})
