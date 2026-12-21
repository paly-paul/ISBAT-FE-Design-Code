// Batch Lifecycle Report page (/student/reports/batch-lifecycle) integration tests.
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi } from '../../helpers/ui'

const getPreviewMock = vi.fn()
const exportMock = vi.fn()

const blMockState = vi.hoisted(() => ({
  intakes: [{ intakeGuid: 'in1', intakeCode: 20261, description: 'Spring 2026' }] as Array<{ intakeGuid: string; intakeCode?: number; description: string | null }>,
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: blMockState.intakes, isLoading: false }),
}))
vi.mock('@/lib/api/academic/campus', () => ({
  getCampusDropdown: vi.fn(async () => [{ campusGuid: 'c1', campusName: 'Kampala' }]),
}))
vi.mock('@/lib/api/academic/programMaster', () => ({
  getApprovedProgramsByCampus: vi.fn(async () => [{ programGuid: 'p1', programName: 'BSc IT' }]),
}))
vi.mock('@/lib/api/academic/semester', () => ({
  getSemestersForProgram: vi.fn(async () => [{ semesterGuid: 'sem1', semName: 'Semester 1' }]),
}))
vi.mock('@/lib/api/academic/batch', () => ({
  getBatchDropdownForSemesters: vi.fn(async () => [{ batchGuid: 'b1', batchCode: 'BIT-26' }]),
}))
vi.mock('@/lib/api/student/batchLifecycleReport', () => ({
  BATCH_LIFECYCLE_MAX_INTAKES: 50,
  getBatchLifecyclePreview: (...args: unknown[]) => getPreviewMock(...args),
  exportBatchLifecycleReport: (...args: unknown[]) => exportMock(...args),
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: ({ startExport }: { startExport: () => void }) => (
    <button type="button" onClick={startExport}>Export Excel</button>
  ),
}))

import BatchLifecycleReportPage from '@/app/student/reports/batch-lifecycle/page'

beforeEach(() => {
  vi.clearAllMocks()
  blMockState.intakes = [{ intakeGuid: 'in1', intakeCode: 20261, description: 'Spring 2026' }]
  if (!Element.prototype.scrollTo) Element.prototype.scrollTo = vi.fn()
  getPreviewMock.mockResolvedValue({
    summary: { totalPrograms: 1, started: 100, passedOut: 20, stillStudying: 60, droppedOut: 10, transferredOut: 10, completionPercent: 20, dropoutPercent: 10, matching: 50 },
    rows: {
      totalCount: 1,
      items: [{ programGuid: 'p1', programName: 'BSc IT', started: 100, passedOut: 20, stillStudying: 60, droppedOut: 10, transferredOut: 10, completionPercent: 20, dropoutPercent: 10, matching: 50 }],
    },
  })
  exportMock.mockResolvedValue({ jobId: 'job-1' })
})

describe('Batch Lifecycle Report page', () => {
  it('requires intake, loads preview + summary & export, and reveals Matching column when narrowed by semester', async () => {
    const { user } = renderUi(<BatchLifecycleReportPage />)
    const processBtn = screen.getByRole('button', { name: 'Process' })
    expect(processBtn).toBeDisabled()

    await user.click(screen.getByRole('button', { name: /Select one or more intakes/ }))
    await user.click(screen.getByText('Spring 2026'))

    expect(processBtn).toBeEnabled()
    await user.click(processBtn)
    await waitFor(() => expect(screen.getByText('BSc IT')).toBeInTheDocument())
    expect(screen.getByText('Summary')).toBeInTheDocument()
    expect(screen.queryByText('Matching')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Export Excel' }))
    expect(exportMock).toHaveBeenCalledWith(expect.objectContaining({ intakeGuids: ['in1'] }))

    await user.click(screen.getByRole('button', { name: /Show filters/ }))
    await pickOptionFor(user, 'Campus', 'Kampala')
    await waitFor(() => expect(screen.getByRole('button', { name: 'All programmes' })).toBeEnabled())
    await pickOptionFor(user, 'Programme', 'BSc IT')
    await waitFor(() => expect(screen.getByRole('button', { name: 'All semesters' })).toBeEnabled())
    await pickOptionFor(user, 'Semester', 'Semester 1')
    await user.click(screen.getByRole('button', { name: 'Process' }))

    await waitFor(() => expect(screen.getByRole('note')).toBeInTheDocument())
    expect(screen.getAllByText('Matching').length).toBeGreaterThanOrEqual(2)
  })

  it('shows retry state when preview request fails', async () => {
    getPreviewMock.mockRejectedValueOnce(new Error('Report service unavailable'))
    const { user } = renderUi(<BatchLifecycleReportPage />)
    await user.click(screen.getByRole('button', { name: /Select one or more intakes/ }))
    await user.click(screen.getByText('Spring 2026'))
    await user.click(screen.getByRole('button', { name: 'Process' }))

    await waitFor(() => expect(screen.getByText('Report service unavailable')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(screen.getByText('BSc IT')).toBeInTheDocument())
  })

  it('guards null intake descriptions and enforces max 50 intakes (ANL-030, ANL-019)', async () => {
    blMockState.intakes = Array.from({ length: 51 }, (_, idx) => ({
      intakeGuid: `in${idx + 1}`,
      intakeCode: 20260 + idx,
      description: idx === 0 ? null : `Intake ${idx + 1}`,
    }))

    const { user } = renderUi(<BatchLifecycleReportPage />)
    await user.click(screen.getByRole('button', { name: /Select one or more intakes/ }))
    const searchBox = screen.getByPlaceholderText('Search…')
    await user.type(searchBox, '20260')
    expect(screen.getByText('20260')).toBeInTheDocument()

    await user.clear(searchBox)
    await user.click(screen.getByText('Select All'))
    await user.click(screen.getByRole('button', { name: 'Process' }))
    expect(screen.getByText('Select at most 50 intakes (now 51)')).toBeInTheDocument()
    expect(getPreviewMock).not.toHaveBeenCalled()
  })
})
