// Students in Programme Report page (/student/reports/students-in-programme) integration tests.
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi } from '../../helpers/ui'

const getPreviewMock = vi.fn()
const exportMock = vi.fn()
let lastHideWithoutPermission: boolean | undefined

vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [{ programGuid: 'p1', programName: 'BSc IT', programCode: 'BIT' }], isLoading: false }),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: Array.from({ length: 51 }, (_, idx) => ({
      intakeGuid: `in${idx + 1}`,
      intakeCode: 20270 + idx,
      description: `Intake ${idx + 1}`,
      currentIntake: idx === 0,
    })),
    isLoading: false,
  }),
}))
vi.mock('@/hooks/academic/useSemesters', () => ({
  useSemestersForProgram: () => ({ data: [{ semesterGuid: 'sem1', semName: 'Semester 1' }], isFetching: false }),
}))
vi.mock('@/lib/api/student/studentsInProgrammeReport', async o => {
  const real = await o<typeof import('@/lib/api/student/studentsInProgrammeReport')>()
  return {
    ...real,
    getStudentsInProgrammePreview: (...args: unknown[]) => getPreviewMock(...args),
    exportStudentsInProgrammeReport: (...args: unknown[]) => exportMock(...args),
  }
})
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: ({ startExport, hideWithoutPermission }: { startExport: () => void; hideWithoutPermission?: boolean }) => {
    lastHideWithoutPermission = hideWithoutPermission
    return <button type="button" onClick={startExport}>Export Excel</button>
  },
}))

import StudentsInProgrammeReportPage from '@/app/student/reports/students-in-programme/page'

beforeEach(() => {
  vi.clearAllMocks()
  getPreviewMock.mockResolvedValue({
    rows: {
      totalCount: 2,
      items: [
        { studentGuid: 's1', studentRegNo: 'REG-1', studentNum: 'ST1', studentName: 'Kato Samuel', semesterName: 'Semester 1', batchCode: 'BIT-1', intakeName: 'Spring 2027', campusName: 'Kampala', status: 1, statusName: 'Registered', sponsorCategory: 'Self' },
        { studentGuid: 's2', studentRegNo: 'REG-2', studentNum: 'ST2', studentName: 'Grace Drop', semesterName: 'Semester 1', batchCode: 'BIT-1', intakeName: 'Spring 2027', campusName: 'Kampala', status: 3, statusName: 'Drop Out', sponsorCategory: null },
      ],
    },
  })
  exportMock.mockResolvedValue({ jobId: 'job-2' })
})

describe('Students in Programme Report page', () => {
  it('requires programme, shows recap chips and table rows after Process, and triggers Excel export', async () => {
    const { user } = renderUi(<StudentsInProgrammeReportPage />)
    expect(screen.getByText('Choose a programme, then Process')).toBeInTheDocument()
    const processBtn = screen.getByRole('button', { name: 'Process' })
    expect(processBtn).toBeDisabled()

    await pickOptionFor(user, 'Programme', 'BSc IT (BIT)')
    expect(processBtn).toBeEnabled()
    await user.click(processBtn)

    await waitFor(() => expect(screen.getByText('Kato Samuel')).toBeInTheDocument())
    expect(screen.getByText('BSc IT (BIT)')).toBeInTheDocument()
    expect(screen.getByText('Drop Out').closest('tr')).toHaveClass('text-g400')

    await user.click(screen.getByRole('button', { name: 'Export Excel' }))
    expect(exportMock).toHaveBeenCalledWith({ programGuid: 'p1', semesterGuids: undefined, intakeGuids: undefined, statuses: undefined })
    expect(lastHideWithoutPermission).toBe(true)
  })

  it('displays error card with Try again button on failure and resets back to form', async () => {
    getPreviewMock.mockRejectedValueOnce(new Error('Preview timeout'))
    const { user } = renderUi(<StudentsInProgrammeReportPage />)
    await pickOptionFor(user, 'Programme', 'BSc IT (BIT)')
    await user.click(screen.getByRole('button', { name: 'Process' }))

    await waitFor(() => expect(screen.getByText('Preview timeout')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /Try again/ }))
    await waitFor(() => expect(screen.getByText('Kato Samuel')).toBeInTheDocument())
  })

  it('blocks Process with inline validation when more than 50 intakes are selected (ANL-019)', async () => {
    const { user } = renderUi(<StudentsInProgrammeReportPage />)
    await pickOptionFor(user, 'Programme', 'BSc IT (BIT)')
    await user.click(screen.getByRole('button', { name: 'All intakes' }))
    await user.click(screen.getByText('Select All'))
    await user.click(screen.getByRole('button', { name: 'Process' }))

    expect(screen.getByText('Select at most 50 intakes (now 51)')).toBeInTheDocument()
    expect(getPreviewMock).not.toHaveBeenCalled()
  })
})
