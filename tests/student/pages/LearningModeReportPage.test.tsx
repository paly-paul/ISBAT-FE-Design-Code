// Learning Mode Report page (/student/learning-mode-report) integration tests.
import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi } from '../../helpers/ui'

const reportQuery: Record<string, unknown> = {}
const reportCalls: unknown[][] = []
const exportMock = vi.fn()

vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Main Campus' }] }),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [{ intakeGuid: 'in1', description: 'Spring 2027' }] }),
}))
vi.mock('@/hooks/student/useLearningMode', () => ({
  LEARNING_MODE_KEY: ['learning-mode'],
  useLearningModeOptions: () => ({ data: [{ value: 1, label: 'Campus' }, { value: 3, label: 'Online' }] }),
  useLearningModeReport: (...args: unknown[]) => {
    reportCalls.push(args)
    return reportQuery
  },
}))
vi.mock('@/lib/api/student/learningMode', async o => ({
  ...(await o<typeof import('@/lib/api/student/learningMode')>()),
  exportLearningModeReport: (...args: unknown[]) => exportMock(...args),
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: ({ startExport }: { startExport: () => void }) => (
    <button type="button" onClick={startExport}>Export Excel</button>
  ),
}))

import LearningModeReportPage from '@/app/student/learning-mode-report/page'

beforeEach(() => {
  vi.clearAllMocks()
  reportCalls.length = 0
  Object.assign(reportQuery, {
    data: {
      totalCount: 1,
      items: [{ studentGuid: 's1', studentRegNo: 'R1', studentNum: 'ST1', studentName: 'Kato Samuel', campusName: 'Main Campus', programCode: 'BIT22', programName: 'BSc IT', semesterName: 'Sem 1', batchCode: 'BIT-1', learningModeLabel: 'Online' }],
    },
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  })
})

const NONE = { campusGuid: null, learningMode: null, learningModeChangeStatus: null, intakeGuid: null, search: null }
const load = () => screen.getByRole('button', { name: 'Load' })

describe('Learning Mode Report page', () => {
  it('loads nothing until Load, then every campus when no filter is chosen', async () => {
    const { user } = renderUi(<LearningModeReportPage />)
    expect(screen.queryByText('Kato Samuel')).not.toBeInTheDocument()
    expect(reportCalls.at(-1)).toEqual([null, 1, 10])

    await user.click(load())
    expect(reportCalls.at(-1)).toEqual([NONE, 1, 10])
    expect(screen.getByText('All campuses')).toBeInTheDocument()
    expect(within(screen.getByRole('table')).getAllByRole('cell').map(c => c.textContent)).toEqual(
      ['R1', 'ST1', 'Kato Samuel', 'Main Campus', 'BIT22', 'BSc IT', 'Sem 1', 'BIT-1', 'Online'])
  })

  it('uses the filters as they were when Load was clicked, for the list and the export', async () => {
    const { user } = renderUi(<LearningModeReportPage />)
    await pickOptionFor(user, 'Campus', 'Main Campus')
    await pickOptionFor(user, 'Learning Mode', 'Online')
    await pickOptionFor(user, 'Change Request Status', 'Pending approval')
    await pickOptionFor(user, 'Intake', 'Spring 2027')
    await user.type(screen.getByPlaceholderText('Student number, reg. no, or name…'), ' Kato ')
    expect(reportCalls.at(-1)?.[0]).toBeNull()

    await user.click(load())
    const filters = { campusGuid: 'c1', learningMode: 3, learningModeChangeStatus: 1, intakeGuid: 'in1', search: 'Kato' }
    expect(reportCalls.at(-1)).toEqual([filters, 1, 10])

    await user.click(screen.getByRole('button', { name: /^Filters/ }))
    await user.type(screen.getByPlaceholderText('Student number, reg. no, or name…'), 'x')
    expect(reportCalls.at(-1)).toEqual([filters, 1, 10])
    await user.click(screen.getByRole('button', { name: 'Export Excel' }))
    expect(exportMock).toHaveBeenCalledWith(filters)

    // Reset clears the report as well as the filters.
    await user.click(screen.getByRole('button', { name: /^Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(reportCalls.at(-1)).toEqual([null, 1, 10])
    expect(screen.queryByText('Kato Samuel')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export Excel' })).not.toBeInTheDocument()

    await user.click(load())
    expect(reportCalls.at(-1)).toEqual([NONE, 1, 10])
  })

  it('says when no student matches, without an export', async () => {
    reportQuery.data = { totalCount: 0, items: [] }
    const { user } = renderUi(<LearningModeReportPage />)
    await user.click(load())
    expect(screen.getByText('No students match these filters')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export Excel' })).not.toBeInTheDocument()
  })

  it('shows the server’s message when it fails to load', async () => {
    Object.assign(reportQuery, { data: undefined, isError: true, error: new Error('Report service unavailable') })
    const { user } = renderUi(<LearningModeReportPage />)
    await user.click(load())
    expect(screen.getByText('Couldn’t load the report')).toBeInTheDocument()
    expect(screen.getByText('Report service unavailable')).toBeInTheDocument()
  })
})
