// Programme Transfer page (/student/prog-transfer) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const detailQuery: Record<string, unknown> = {}
const transferDetailQuery: Record<string, unknown> = {}
const historyQuery: Record<string, unknown> = {}
const postMut = fakeMutation()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useStudents', () => ({
  useStudent: () => detailQuery,
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [{ programGuid: 'p-new', programName: 'BSc AI' }] }),
}))
vi.mock('@/hooks/academic/useSemesters', () => ({
  useSemestersForProgram: () => ({ data: [{ semesterGuid: 'sem-new', semName: 'Semester 1' }] }),
}))
vi.mock('@/hooks/student/useProgramTransfer', () => ({
  useProgramTransferDetail: () => transferDetailQuery,
  useProgramTransferBatches: () => ({ data: [{ batchGuid: 'b-new', batchCode: 'AI-27' }] }),
  useProgramTransferFeeStructures: () => ({ data: [{ feeHdGuid: 'f-new', feeDesc: 'AI Standard UGX' }] }),
  useProgramTransferHistory: () => historyQuery,
  usePostProgramTransfer: () => postMut,
}))
vi.mock('@/components/student/StudentLookup', () => ({
  StudentLookup: ({ onLoad, onClear, loaded }: { onLoad: (s: unknown) => void; onClear: () => void; loaded: boolean }) => (
    <div>
      <button type="button" onClick={() => onLoad({ studentGuid: 's1', studentName: 'Grace', studentRegNo: '2026002', programName: 'BBA', semesterName: 'Sem 1' })}>Load Student</button>
      {loaded && <button type="button" onClick={onClear}>Clear Student</button>}
    </div>
  ),
}))

import ProgTransferPage from '@/app/student/prog-transfer/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { execute: true }
  Object.assign(detailQuery, { data: undefined })
  Object.assign(transferDetailQuery, {
    data: { programName: 'BBA', campusName: 'Kampala', semesterName: 'Sem 1', intakeDescription: 'Spring', feeDesc: 'BBA Fee', admissionTypeLabel: 'Direct', discountName: 'Lumpsum Discount', discountAmtPer: 20, discountCalcType: 2 },
  })
  Object.assign(historyQuery, {
    data: [{ programTransferId: 1, programTransferCode: 'PT-01', programTransferDate: '2026-08-01T00:00:00Z', oldProgramName: 'DBM', newProgramName: 'BBA', newBatchCode: 'BBA-1', newSemesterName: 'Sem 1' }],
  })
  postMut.succeedWith({ programTransferCode: 'PT-99' })
})

describe('Programme Transfer page', () => {
  it('displays baseline discount preference, cascades programme -> semester -> batch/fee, and executes transfer', async () => {
    const { user } = renderUi(<ProgTransferPage />)
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load Student' }))
    expect(screen.getByDisplayValue('Lumpsum Discount — 20%')).toBeInTheDocument()
    expect(screen.getByText('PT-01')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Execute Transfer/ })).toBeDisabled()

    await pickOptionFor(user, 'New Programme', 'BSc AI')
    await pickOptionFor(user, 'New Semester', 'Semester 1')
    await pickOptionFor(user, 'New Batch', 'AI-27')
    await pickOptionFor(user, 'New Fee Structure', 'AI Standard UGX')
    await user.type(screen.getByPlaceholderText(/Reason for programme transfer/), 'Career shift')

    const execBtn = screen.getByRole('button', { name: /Execute Transfer/ })
    expect(execBtn).toBeEnabled()
    await user.click(execBtn)
    expect(screen.getByText('Confirm Programme Transfer')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(postMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 's1', input: { newProgramGuid: 'p-new', newBatchGuid: 'b-new', newSemesterGuid: 'sem-new', newFeeGuid: 'f-new', remarks: 'Career shift' } },
      expect.any(Object),
    )
    expect(screen.getByText('Programme Transfer Done!')).toBeInTheDocument()
    expect(screen.getByText(/PT-99/)).toBeInTheDocument()
  })

  it('drops ?studentGuid on Clear and surfaces transfer error', async () => {
    searchParamsStr = 'studentGuid=s1'
    detailQuery.data = { studentGuid: 's1', studentName: 'Grace', regNo: '2026002', programme: 'BBA', semester: 'Sem 1' }
    postMut.failWith('Active balance blocks transfer')
    const { user } = renderUi(<ProgTransferPage />)

    await pickOptionFor(user, 'New Programme', 'BSc AI')
    await pickOptionFor(user, 'New Semester', 'Semester 1')
    await pickOptionFor(user, 'New Batch', 'AI-27')
    await pickOptionFor(user, 'New Fee Structure', 'AI Standard UGX')
    await user.click(screen.getByRole('button', { name: /Execute Transfer/ }))
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText("Couldn't Transfer Programme")).toBeInTheDocument()
    expect(screen.getByText('Active balance blocks transfer')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear Student' }))
    expect(replaceMock).toHaveBeenCalledWith('/student/prog-transfer')
  })
})
