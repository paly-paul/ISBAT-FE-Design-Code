import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi, shownIn } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getExamResultPreview: vi.fn(),
  exportExamResultReport: vi.fn(),
  getSemestersForProgram: vi.fn(),
  getProgramCourseUnitsDropdown: vi.fn(),
  permissions: { get: true, export: true },
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'int-old', intakeCode: 20221, description: 'Spring 2022', currentIntake: false },
      { intakeGuid: 'int-cur', intakeCode: 20262, description: 'Fall 2026', currentIntake: true },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({
    data: [{ programGuid: 'prog-1', programCode: 'BBA', programName: 'Business Admin' }],
    isLoading: false,
  }),
}))

vi.mock('@/lib/api/academic/semester', () => ({
  getSemestersForProgram: (...args: unknown[]) => state.getSemestersForProgram(...args),
}))

vi.mock('@/lib/api/academic/programCourseUnits', () => ({
  getProgramCourseUnitsDropdown: (...args: unknown[]) => state.getProgramCourseUnitsDropdown(...args),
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

vi.mock('@/lib/api/assessment/examResultReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/examResultReport')>()
  return {
    ...actual,
    getExamResultPreview: (...args: unknown[]) => state.getExamResultPreview(...args),
    exportExamResultReport: (...args: unknown[]) => state.exportExamResultReport(...args),
  }
})

import ExamResultReportPage from '@/app/assessment/reports/exam-result/page'

describe('RPT-029 Exam Result Report', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, export: true }
    state.getSemestersForProgram.mockResolvedValue([
      { semesterGuid: 'sem-1', semName: 'Semester 1' },
      { semesterGuid: 'sem-2', semName: 'Semester 2' },
    ])
    state.getProgramCourseUnitsDropdown.mockResolvedValue([
      { courseUnitGuid: 'cu-1', courseUnitCode: 'BBA1101', courseUnitName: 'Management', semesterGuid: 'sem-1' },
      { courseUnitGuid: 'cu-1', courseUnitCode: 'BBA1101', courseUnitName: 'Management', semesterGuid: 'sem-1' },
      { courseUnitGuid: 'cu-2', courseUnitCode: 'BBA1201', courseUnitName: 'Accounting', semesterGuid: 'sem-2' },
    ])
  })

  it('filters intakes > 20221, cascades Programme -> Semester -> Course Unit, renders rows, and handles empty state', async () => {
    state.getExamResultPreview.mockResolvedValueOnce({
      items: [{
        studentGuid: 's-1',
        studentNumber: '010000001',
        studentName: 'EXAMPLE STUDENT',
        programGroupCode: 'BBAIM',
        semesterCode: 1,
        unitCode: 'BBA1101',
        unitName: 'Principles of Management',
        studentCategory: 'SELF',
        iaTotal: 26,
        iaMax: 30,
        ue: 'ABS',
        ueMax: 70,
        total: 26,
        result: 'Fail',
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })

    const { user } = renderUi(<ExamResultReportPage />)
    expect(shownIn('Intake')).toBe('Fall 2026 (20262)')

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('EXAMPLE STUDENT')).toBeInTheDocument())
    expect(screen.getByText('ABS')).toBeInTheDocument()
    expect(screen.getByText('Fail', { selector: 'span.badge' })).toHaveClass('badge', 'badge-red')
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await pickOptionFor(user, 'Programme', 'BBA — Business Admin')
    await waitFor(() => expect(state.getSemestersForProgram).toHaveBeenCalledWith('prog-1'))
    await pickOptionFor(user, 'Semester', 'Semester 1')
    await pickOptionFor(user, 'Course Unit', 'BBA1101 — Management')

    state.getExamResultPreview.mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 1, pageSize: 15 })
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('No results found')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    // Failed re-Process clears prior Run rows and hides Export instead of keeping stale data
    state.getExamResultPreview.mockResolvedValueOnce({
      items: [{
        studentGuid: 's-2', studentNumber: '010000002', studentName: 'PRIOR RUN STUDENT',
        programGroupCode: 'BBA', semesterCode: 1, unitCode: 'BBA1101', unitName: 'Management',
        studentCategory: 'SELF', iaTotal: 25, iaMax: 30, ue: '60', ueMax: 70, total: 85, result: 'Pass',
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('PRIOR RUN STUDENT')).toBeInTheDocument())

    state.getExamResultPreview.mockRejectedValueOnce(new Error('Invalid filter combination.'))
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('Invalid filter combination.')).toBeInTheDocument())
    expect(screen.queryByText('PRIOR RUN STUDENT')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
  })
})
