// Learning Mode Report page (/student/learning-mode-report) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi } from '../../helpers/ui'

const reportQuery: Record<string, unknown> = {}
const reportCalls: unknown[][] = []

vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Main Campus' }] }),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [{ intakeGuid: 'in1', description: 'Spring 2027' }] }),
}))
vi.mock('@/hooks/student/useLearningMode', () => ({
  useLearningModeOptions: () => ({ data: [{ value: 1, label: 'Campus' }, { value: 3, label: 'Online' }] }),
  useLearningModeReport: (...args: unknown[]) => {
    reportCalls.push(args)
    return reportQuery
  },
}))

import LearningModeReportPage from '@/app/student/learning-mode-report/page'

beforeEach(() => {
  vi.clearAllMocks()
  reportCalls.length = 0
  Object.assign(reportQuery, {
    data: {
      totalCount: 1,
      items: [{ studentGuid: 's1', studentNum: 'ST1', studentName: 'Kato Samuel', programName: 'BSc IT', semesterName: 'Sem 1', batchCode: 'BIT-1', learningModeLabel: 'Online' }],
    },
    isLoading: false,
  })
})

describe('Learning Mode Report page', () => {
  it('prompts for campus first, passes campus/mode/intake/search filters, and clears empty filters', async () => {
    const { user } = renderUi(<LearningModeReportPage />)
    expect(screen.getByText('Select a campus to load the roster.')).toBeInTheDocument()
    expect(reportCalls.at(-1)?.[0]).toBeNull()

    await pickOptionFor(user, 'Campus', 'Main Campus')
    expect(screen.getByText('Kato Samuel')).toBeInTheDocument()

    await pickOptionFor(user, 'Learning Mode', 'Online')
    await pickOptionFor(user, 'Intake', 'Spring 2027')
    await user.type(screen.getByPlaceholderText('Student number, reg. no, or name…'), 'Kato')
    expect(reportCalls.at(-1)).toEqual([{ campusGuid: 'c1', learningMode: 3, intakeGuid: 'in1', search: 'Kato' }, 1, 10])

    reportQuery.data = { totalCount: 0, items: [] }
    await user.clear(screen.getByPlaceholderText('Student number, reg. no, or name…'))
    await user.type(screen.getByPlaceholderText('Student number, reg. no, or name…'), 'None')
    await user.click(screen.getByRole('button', { name: /Clear filters/i }))
    expect(reportCalls.at(-1)?.[0]).toEqual({ campusGuid: 'c1', learningMode: null, intakeGuid: null, search: null })
  })
})
