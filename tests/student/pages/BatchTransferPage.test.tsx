// Batch Transfer page (/student/batch-transfer) integration tests.
import { screen, within } from '@testing-library/react'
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
      <button type="button" onClick={() => onLoad({ studentGuid: 's2', studentName: 'Other Person', studentRegNo: '999' })}>Load Other</button>
      {loaded && <button type="button" onClick={onClear}>Clear Student</button>}
    </div>
  ),
}))

import { AuthError } from '@/lib/api/client'
import BatchTransferPage from '@/app/student/batch-transfer/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { execute: true }
  Object.assign(guidStudentQuery, { data: undefined, isError: false, error: null })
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
    isError: false,
    error: null,
    refetch: vi.fn(),
  })
  transferMut.succeedWith({})
  transferMut.isPending = false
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

const discard = (name: RegExp) => within(screen.getByRole('alertdialog')).getByRole('button', { name })
const detailOf = (label: string) => screen.getByText(label, { selector: '.b-lbl' }).nextElementSibling?.textContent
const remarksBox = () => screen.getByPlaceholderText(/Describe the reason/)
async function load() {
  const r = renderUi(<BatchTransferPage />)
  await r.user.click(screen.getByRole('button', { name: 'Load Student' }))
  return r
}
async function toConfirm(remark = 'Evening shift') {
  const r = await load()
  await r.user.type(remarksBox(), remark)
  await r.user.click(screen.getByRole('button', { name: /Execute Transfer/ }))
  return r
}

describe('loading a student', () => {
  it('shows their current details, with "—" for anything missing', async () => {
    const { rerender } = await load()
    expect(screen.getByText('Kato loaded')).toBeInTheDocument()
    expect(['Student Name', 'Student Reg No.', 'Programme', 'Campus', 'Semester', 'Current Batch', 'Intake', 'Fee Structure'].map(detailOf))
      .toEqual(['Kato', 'ST1', 'BIT', 'Main', 'Sem 1', 'B-OLD', 'Spring', 'UGX-STD — Standard UGX'])
    detailQuery.data = undefined
    rerender(<BatchTransferPage />)
    expect(['Campus', 'Intake', 'Fee Structure'].map(detailOf)).toEqual(['—', '—', '—'])
  })

  it("says why a linked student can't be loaded", () => {
    searchParamsStr = 'studentGuid=s1'
    Object.assign(guidStudentQuery, { data: undefined, isError: true, error: new AuthError('not_found') })
    renderUi(<BatchTransferPage />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this student. This student’s record couldn’t be found.")
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })

  it('asks before switching students, and starts the next one with an empty form', async () => {
    eligibleQuery.data = [{ batchGuid: 'b-new', batchCode: 'B-EVE' }, { batchGuid: 'b-2', batchCode: 'B-NIGHT' }]
    const { user } = await load()
    await user.type(remarksBox(), 'for Kato')
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    await user.click(discard(/Keep editing/))
    expect(remarksBox()).toHaveValue('for Kato')
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    await user.click(discard(/Discard/))
    expect(await screen.findByText('Other Person loaded')).toBeInTheDocument()
    expect(remarksBox()).toHaveValue('')
    await user.type(remarksBox(), 'own reason')
    await user.click(screen.getByRole('button', { name: /Execute Transfer/ }))
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(transferMut.mutate).toHaveBeenCalledWith({ studentGuid: 's2', input: { newBatchGuid: 'b-new', remarks: 'own reason' } }, expect.any(Object))
  })

  it('switches straight away when nothing was changed', async () => {
    const { user } = await load()
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('Other Person loaded')).toBeInTheDocument()
  })

  it('Cancel asks first when something changed, else clears', async () => {
    const { user } = await load()
    await user.type(remarksBox(), 'x')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(discard(/Discard/))
    expect(await screen.findByText('No Student Loaded')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Load Student' }))
    expect(remarksBox()).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })
})

describe('transferring', () => {
  it('confirms with the details, and Cancel there keeps the form', async () => {
    const { user } = await toConfirm()
    const modal = screen.getByText('Confirm Batch Transfer').closest('.modal') as HTMLElement
    for (const t of ['Kato — ST1', 'B-OLD', 'B-EVE', 'Evening shift']) expect(within(modal).getByText(t)).toBeInTheDocument()
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }))
    expect(transferMut.mutate).not.toHaveBeenCalled()
    expect(remarksBox()).toHaveValue('Evening shift')
  })

  it('shows the transfer code, and no warning for a routine message', async () => {
    transferMut.succeedWith({ transferCode: 'BT/20313/1', message: 'Batch transferred successfully.' })
    const { user } = await toConfirm()
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText(/Transfer code: BT\/20313\/1\./)).toBeInTheDocument()
    expect(remarksBox()).toHaveValue('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps a finance problem on the page until another student is loaded', async () => {
    transferMut.succeedWith({ transferCode: 'BT/1', message: 'Finance recalculation failed.' })
    const { user } = await toConfirm()
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText('Batch Transfer Done!')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Finance recalculation failed.')
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it("can't be sent twice while it's sending", async () => {
    const { rerender } = await toConfirm()
    transferMut.isPending = true
    rerender(<BatchTransferPage />)
    expect(screen.getByRole('button', { name: /Executing…/ })).toBeDisabled()
  })

  it("shows the server's reason when refused", async () => {
    transferMut.failWith('Student is already in the target batch.')
    const { user } = await toConfirm()
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText("Couldn't Transfer Batch")).toBeInTheDocument()
    expect(screen.getByText('Student is already in the target batch.')).toBeInTheDocument()
  })

  it('needs a batch and the execute permission; remarks stop at 500', async () => {
    permissions = {}
    const { rerender } = await load()
    expect(screen.getByRole('button', { name: /Execute Transfer/ })).toBeDisabled()
    expect(remarksBox()).toHaveAttribute('maxlength', '500')
    permissions = { execute: true }
    eligibleQuery.data = []
    rerender(<BatchTransferPage />)
    expect(screen.getByRole('button', { name: /Execute Transfer/ })).toBeDisabled()
  })

  it("blames the student's batch record only when the server does", async () => {
    Object.assign(eligibleQuery, { data: [], isError: true, error: new AuthError('bad_request', 'Could not resolve the batch.') })
    const { rerender } = await load()
    expect(screen.getByText(/Could not resolve the batch\./)).toHaveTextContent(/batch record has a data issue/)
    eligibleQuery.error = new AuthError('forbidden', 'You do not have access.')
    rerender(<BatchTransferPage />)
    expect(screen.getByText(/You do not have access\./)).not.toHaveTextContent(/data issue/)
  })
})

describe('transfer history', () => {
  it('lists, says when empty, and offers Retry when it fails', async () => {
    const { user, rerender } = await load()
    const row = screen.getByText('BT-001').closest('tr') as HTMLElement
    expect(row).toHaveTextContent(/01\/09\/2026 \d\d:\d\d/)
    expect(row).toHaveTextContent('B-PRE')
    historyQuery.data = []
    rerender(<BatchTransferPage />)
    expect(screen.getByText('No transfers on record')).toBeInTheDocument()
    Object.assign(historyQuery, { isError: true, error: new Error('Down') })
    rerender(<BatchTransferPage />)
    expect(screen.getByText("Couldn't load transfer history")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(historyQuery.refetch).toHaveBeenCalledTimes(1)
  })
})
