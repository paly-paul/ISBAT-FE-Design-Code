// Batch Transfer page (/student/batch-transfer) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, renderUi } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const guidStudentQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const eligibleQuery: Record<string, unknown> = {}
const historyQuery: Record<string, unknown> = {}
const transferMut = fakeMutation()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useStudents', () => ({
  useStudent: () => guidStudentQuery,
}))
vi.mock('@/hooks/student/useBatchTransfer', () => ({
  useBatchTransferDetail: () => detailQuery,
  useEligibleBatches: () => eligibleQuery,
  useBatchTransferHistory: () => historyQuery,
  useExecuteBatchTransfer: () => transferMut,
}))
vi.mock('@/components/student/StudentLookup', () => ({
  StudentLookup: ({ onLoad, onClear, loaded }: { onLoad: (s: unknown) => void; onClear: () => void; loaded: boolean }) => (
    <div>
      <button type="button" onClick={() => onLoad({ studentGuid: 's1', studentName: 'Kato', studentRegNo: '2026001', studentNum: 'ST1', programName: 'BIT', batchCode: 'B-OLD', semesterName: 'Sem 1' })}>Load Student</button>
      {loaded && <button type="button" onClick={onClear}>Clear Student</button>}
    </div>
  ),
}))

import BatchTransferPage from '@/app/student/batch-transfer/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { execute: true }
  Object.assign(guidStudentQuery, { data: undefined })
  Object.assign(detailQuery, {
    data: { studentName: 'Kato', studentNum: 'ST1', programName: 'BIT', campusName: 'Main', semesterName: 'Sem 1', currentBatchCode: 'B-OLD', intakeDescription: 'Spring', feeCode: 'UGX-STD', feeDesc: 'Standard UGX' },
    isLoading: false,
  })
  Object.assign(eligibleQuery, {
    data: [{ batchGuid: 'b-new', batchCode: 'B-EVE' }],
    isLoading: false,
    isError: false,
    error: null,
  })
  Object.assign(historyQuery, {
    data: [{ batchTransferGuid: 'h1', transferCode: 'BT-001', transferDate: '2026-09-01T10:00:00Z', oldBatchCode: 'B-OLD', newBatchCode: 'B-PRE' }],
    isLoading: false,
  })
  transferMut.succeedWith({})
})

describe('Batch Transfer page', () => {
  it('shows empty state until loaded, validates remarks, confirms & executes transfer, and shows ResultPopup', async () => {
    const { user } = renderUi(<BatchTransferPage />)
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load Student' }))
    expect(screen.getAllByText('B-OLD').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('BT-001')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Execute Transfer/ }))
    expect(screen.getByText('Remarks are required.')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText(/Describe the reason/), 'Evening shift requested')
    await user.click(screen.getByRole('button', { name: /Execute Transfer/ }))
    expect(screen.getByText('Confirm Batch Transfer')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(transferMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 's1', input: { newBatchGuid: 'b-new', remarks: 'Evening shift requested' } },
      expect.any(Object),
    )
    expect(screen.getByText('Batch Transfer Done!')).toBeInTheDocument()
  })

  it('surfaces eligible-batch errors, routes remarks API errors under field, and strips ?studentGuid on Clear', async () => {
    searchParamsStr = 'studentGuid=s1'
    guidStudentQuery.data = { studentGuid: 's1', studentName: 'Kato', regNo: '2026001', programme: 'BIT', batch: 'B-OLD', semester: 'Sem 1' }
    eligibleQuery.isError = true
    eligibleQuery.data = []
    eligibleQuery.error = new Error('Missing semester mapping')
    const { user, rerender } = renderUi(<BatchTransferPage />)

    expect(screen.getByText(/Missing semester mapping/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Execute Transfer/ })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Clear Student' }))
    expect(replaceMock).toHaveBeenCalledWith('/student/batch-transfer')

    eligibleQuery.isError = false
    eligibleQuery.data = [{ batchGuid: 'b-new', batchCode: 'B-EVE' }]
    transferMut.failWith('Invalid remarks length')
    rerender(<BatchTransferPage />)
    await user.click(screen.getByRole('button', { name: 'Load Student' }))
    await user.type(screen.getByPlaceholderText(/Describe the reason/), 'Reason')
    await user.click(screen.getByRole('button', { name: /Execute Transfer/ }))
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText('Invalid remarks length')).toBeInTheDocument()
  })
})
