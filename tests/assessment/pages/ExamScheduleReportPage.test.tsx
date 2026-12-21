import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { fieldOf, pickOptionFor, renderUi } from '../../helpers/ui'

const examState = vi.hoisted(() => ({
  getPreview: vi.fn(),
  programCourseUnits: [
    { courseUnitGuid: 'cu-shared', courseUnitCode: 'GS101', courseUnitName: 'Communication Skills', semesterGuid: 'sem-1' },
    { courseUnitGuid: 'cu-shared', courseUnitCode: 'GS101', courseUnitName: 'Communication Skills', semesterGuid: 'sem-2' },
    { courseUnitGuid: 'cu-sem1', courseUnitCode: 'CS101', courseUnitName: 'Programming', semesterGuid: 'sem-1' },
  ],
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [{ intakeGuid: 'in1', intakeCode: '20262', description: 'Fall 2026' }], isLoading: false }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [{ programGuid: 'p1', programCode: 'BSCS', programName: 'Computer Science' }], isLoading: false }),
}))
vi.mock('@/hooks/academic/useCourseUnits', () => ({
  useCourseUnitDropdown: () => ({ data: [], isLoading: false }),
}))
vi.mock('@/lib/api/academic/semester', () => ({
  getSemestersForProgram: vi.fn(async () => [
    { semesterGuid: 'sem-1', semName: 'Semester 1' },
    { semesterGuid: 'sem-2', semName: 'Semester 2' },
  ]),
}))
vi.mock('@/lib/api/academic/programCourseUnits', () => ({
  getProgramCourseUnitsDropdown: vi.fn(async () => examState.programCourseUnits),
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: () => <button type="button">Export to Excel</button>,
}))
vi.mock('@/lib/api/assessment/examScheduleReport', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/assessment/examScheduleReport')>('@/lib/api/assessment/examScheduleReport')
  return {
    ...actual,
    getExamScheduleReportPreview: (...args: unknown[]) => examState.getPreview(...args),
    exportExamScheduleReport: vi.fn(),
  }
})

import ExamScheduleReportPage from '@/app/assessment/reports/exam-schedule/page'

describe('ExamScheduleReportPage Phase 2 Fixes (ANL-018, ANL-020)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    if (!Element.prototype.scrollTo) Element.prototype.scrollTo = vi.fn()
  })

  it('keeps course units shared across multiple semesters selectable when filtering by later semester (ANL-018)', async () => {
    const { user } = renderUi(<ExamScheduleReportPage />)

    await user.click(screen.getByRole('button', { name: 'All programmes' }))
    await user.click(screen.getByText('Computer Science (BSCS)'))

    await waitFor(() => expect(within(fieldOf('Semester')).getAllByRole('button')[0]).toBeEnabled())
    await user.click(within(fieldOf('Semester')).getAllByRole('button')[0])
    await user.click(screen.getByText('Semester 2'))

    await user.click(within(fieldOf('Course unit')).getAllByRole('button')[0])
    expect(screen.getByText('GS101 — Communication Skills')).toBeInTheDocument()
    expect(screen.queryByText('CS101 — Programming')).not.toBeInTheDocument()
  })

  it('shows friendly permission message instead of raw "forbidden" when AuthError code is forbidden (ANL-020)', async () => {
    examState.getPreview.mockRejectedValueOnce(new AuthError('forbidden', 'forbidden', undefined, 403))

    const { user } = renderUi(<ExamScheduleReportPage />)
    await user.click(screen.getByRole('button', { name: /Process/ }))

    expect(await screen.findByText(/You do not have permission to view the Exam Schedule Report/i)).toBeInTheDocument()
  })
})
