// Fee Structure Transfer page (/student/fee-structure-transfer) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const guidStudentQuery: Record<string, unknown> = {}
const ctxQuery: Record<string, unknown> = {}
const historyQuery: Record<string, unknown> = {}
const feeStructuresQuery: Record<string, unknown> = {}
const execMut = fakeMutation()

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
vi.mock('@/hooks/student/useFeeTransfer', () => ({
  useFeeTransferContext: () => ctxQuery,
  useFeeTransferHistory: () => historyQuery,
  useExecuteFeeTransfer: () => execMut,
}))
vi.mock('@/hooks/student/useProgramTransfer', () => ({
  useProgramTransferFeeStructures: () => feeStructuresQuery,
}))
vi.mock('@/components/student/StudentLookup', () => ({
  StudentLookup: ({ onLoad, onClear, loaded }: { onLoad: (s: unknown) => void; onClear: () => void; loaded: boolean }) => (
    <div>
      <button type="button" onClick={() => onLoad({ studentGuid: 's1', studentName: 'Achol', studentRegNo: '2026003' })}>Load Student</button>
      {loaded && <button type="button" onClick={onClear}>Clear Student</button>}
    </div>
  ),
}))

import FeeStructureTransferPage from '@/app/student/fee-structure-transfer/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { execute: true }
  Object.assign(guidStudentQuery, { data: undefined })
  Object.assign(ctxQuery, {
    data: { studentName: 'Achol', studentRegNo: '2026003', programGuid: 'p1', programName: 'BIT', campusName: 'Main', semesterName: 'Sem 1', batchName: 'B1', intakeName: 'Spring', currentFeeGuid: 'f-old', currentFeeDesc: 'International' },
    isFetching: false,
  })
  Object.assign(feeStructuresQuery, {
    data: [{ feeHdGuid: 'f-old', feeCode: 'INTL' }, { feeHdGuid: 'f-refugee', feeCode: 'REFUGEE-UGX' }],
    isFetching: false,
  })
  Object.assign(historyQuery, {
    data: [{ feeTransferGuid: 'ft1', transferCode: 'FT-100', transferDate: '2026-10-01', oldFeeDesc: 'Standard', newFeeDesc: 'Scholarship' }],
    isFetching: false,
  })
  execMut.succeedWith({})
})

describe('Fee Structure Transfer page', () => {
  it('shows handoff notice toast, excludes current fee structure, and submits transfer with changeAllSemesters flag', async () => {
    searchParamsStr = 'studentGuid=s1&notice=refugee-approved'
    guidStudentQuery.data = { studentGuid: 's1', studentName: 'Achol', regNo: '2026003' }
    const { user } = renderUi(<FeeStructureTransferPage />)

    expect(screen.getByText('Refugee status approved — review the fee structure below')).toBeInTheDocument()
    expect(screen.getByText('FT-100')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '-Select-' }))
    expect(document.querySelector('.ss-drop')).not.toHaveTextContent('INTL')
    await user.click(screen.getByRole('button', { name: '-Select-' }))

    await pickOptionFor(user, 'New Fee Structure', 'REFUGEE-UGX')
    await user.click(screen.getByLabelText(/Fee change apply to previous semester also/))
    await user.type(screen.getByPlaceholderText('Provide details for this transfer...'), 'Approved UNHCR refugee')

    await user.click(screen.getByRole('button', { name: /Submit/ }))
    expect(execMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 's1', payload: { newFeeGuid: 'f-refugee', changeAllSemesters: true, remarks: 'Approved UNHCR refugee' } },
      expect.any(Object),
    )
    expect(screen.getByText('Transfer Successful')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear Student' }))
    expect(replaceMock).toHaveBeenCalledWith('/student/fee-structure-transfer')
  })

  it('hides Submit when execute permission is absent and shows error popup on rejection', async () => {
    permissions = { execute: false }
    const { user, rerender } = renderUi(<FeeStructureTransferPage />)
    await user.click(screen.getByRole('button', { name: 'Load Student' }))
    expect(screen.queryByRole('button', { name: /Submit/ })).not.toBeInTheDocument()

    permissions = { execute: true }
    execMut.failWith('Ledger locked')
    rerender(<FeeStructureTransferPage />)
    await pickOptionFor(user, 'New Fee Structure', 'REFUGEE-UGX')
    await user.type(screen.getByPlaceholderText('Provide details for this transfer...'), 'Retry')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    expect(screen.getByText("Couldn't Transfer Fee Structure")).toBeInTheDocument()
    expect(screen.getByText('Ledger locked')).toBeInTheDocument()
  })
})
