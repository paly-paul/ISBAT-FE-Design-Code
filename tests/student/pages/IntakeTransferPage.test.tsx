// Intake Transfer / Dropout Rejoin page (/student/intake-transfer) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const dropoutListQuery: Record<string, unknown> = {}
const candidateQuery: Record<string, unknown> = {}
const batchesQuery: Record<string, unknown> = {}
const rejoinMut = fakeMutation()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useDropoutRejoin', () => ({
  useDropoutStudents: () => dropoutListQuery,
  useRejoinCandidate: () => candidateQuery,
  useRejoinBatches: () => batchesQuery,
  useRejoinStudent: () => rejoinMut,
}))
vi.mock('@/hooks/config/useBatchTimes', () => ({
  useBatchTimesDropdown: () => ({ data: [{ batchTimeGuid: 'bt1', batchTime: 'Day' }] }),
}))
vi.mock('@/components/student/StudentAcademicRecord', () => ({
  StudentAcademicRecord: ({ studentGuid, source }: { studentGuid: string; source: string }) => <div data-testid="rejoin-academic">{studentGuid}:{source}</div>,
}))
vi.mock('@/components/student/StudentFinancialRecord', () => ({
  StudentFinancialRecord: ({ studentGuid }: { studentGuid: string }) => <div data-testid="rejoin-financial">{studentGuid}</div>,
}))

import IntakeTransferPage from '@/app/student/intake-transfer/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { execute: true }
  Object.assign(dropoutListQuery, {
    data: {
      totalCount: 1,
      items: [{ studentGuid: 'd1', studentName: 'Okello Moses', studentRegNo: '2024010', programName: 'BIT', semesterName: 'Sem 2', batchCode: 'BIT-24', canRejoin: true }],
    },
    isLoading: false,
    isPlaceholderData: false,
    isError: false,
  })
  Object.assign(candidateQuery, {
    data: {
      studentGuid: 'd1',
      studentName: 'Okello Moses',
      studentRegNo: '2024010',
      currentProgramName: 'BIT',
      currentSemesterGuid: 'sem2',
      currentSemesterName: 'Sem 2',
      availableSemesters: [{ semesterGuid: 'sem2', semName: 'Sem 2' }, { semesterGuid: 'sem3', semName: 'Sem 3' }],
      availableFeeHeads: [{ feeHdGuid: 'fh1', feeCode: 'UGX-2026' }],
    },
    isLoading: false,
    isError: false,
  })
  Object.assign(batchesQuery, {
    data: [{ batchGuid: 'b-day', batchCode: 'BIT-26-DAY' }],
    isFetching: false,
  })
  rejoinMut.succeedWith({})
})

describe('Intake Transfer / Dropout Rejoin page', () => {
  it('lists dropout candidates, opens candidate review tabs, cascades Batch Time -> Batch, and executes rejoin', async () => {
    const { user } = renderUi(<IntakeTransferPage />)
    expect(screen.getByText('Okello Moses')).toBeInTheDocument()
    expect(screen.getByText('Fees Cleared')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Rejoin' }))
    expect(screen.getByTestId('rejoin-academic')).toHaveTextContent('d1:dropout-rejoin')

    await user.click(screen.getByText('Financial Record'))
    expect(screen.getByTestId('rejoin-financial')).toHaveTextContent('d1')

    await user.click(screen.getByText('Rejoin', { selector: 'div' }))
    const rejoinBtn = screen.getByRole('button', { name: /Rejoin Student/ })
    expect(rejoinBtn).toBeDisabled()

    await pickOptionFor(user, 'Batch Time', 'Day')
    await pickOptionFor(user, 'Target Batch', 'BIT-26-DAY')
    expect(rejoinBtn).toBeEnabled()

    await user.click(rejoinBtn)
    expect(screen.getByText('Confirm Rejoin')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Confirm & Rejoin/ }))
    expect(rejoinMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 'd1', payload: { newSemesterGuid: 'sem2', newBatchGuid: 'b-day', newFeeGuid: 'fh1' } },
      expect.any(Object),
    )
    expect(screen.getByText('Student Rejoined!')).toBeInTheDocument()
  })

  it('supports ?studentGuid deep-link, candidate error state, and clearing back to list', async () => {
    searchParamsStr = 'studentGuid=d1'
    candidateQuery.isError = true
    candidateQuery.data = undefined
    const { user } = renderUi(<IntakeTransferPage />)
    expect(screen.getByText("Couldn't Load Candidate")).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Back to Dropout List/ }))
    expect(replaceMock).toHaveBeenCalledWith('/student/intake-transfer')
  })
})
