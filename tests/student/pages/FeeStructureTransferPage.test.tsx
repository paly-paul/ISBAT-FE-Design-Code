// Fee Structure Transfer page (/student/fee-structure-transfer) integration tests.
import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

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
      <button type="button" onClick={() => onLoad({ studentGuid: 's2', studentName: 'Other Person', studentRegNo: '999' })}>Load Other</button>
      {loaded && <button type="button" onClick={onClear}>Clear Student</button>}
    </div>
  ),
}))

import { AuthError } from '@/lib/api/client'
import FeeStructureTransferPage from '@/app/student/fee-structure-transfer/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { execute: true }
  Object.assign(guidStudentQuery, { data: undefined, isError: false, error: null })
  Object.assign(ctxQuery, {
    data: { studentName: 'Achol', studentRegNo: '2026003', programGuid: 'p1', programName: 'BIT', campusName: 'Main', semesterName: 'Sem 1', batchName: 'B1', intakeName: 'Spring', currentFeeGuid: 'f-old', currentFeeDesc: 'International' },
    isFetching: false,
    isError: false,
    error: null,
  })
  Object.assign(feeStructuresQuery, {
    data: [{ feeHdGuid: 'f-old', feeCode: 'INTL' }, { feeHdGuid: 'f-refugee', feeCode: 'REFUGEE-UGX' }],
    isFetching: false,
    isError: false,
    error: null,
  })
  Object.assign(historyQuery, {
    data: [{ feeTransferGuid: 'ft1', transferCode: 'FT-100', transferDate: '2026-10-01', oldFeeDesc: 'Standard', newFeeDesc: 'Scholarship' }],
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  })
  execMut.succeedWith({})
  execMut.isPending = false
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
    expect(screen.getByText('Confirm Fee Structure Transfer')).toBeInTheDocument()
    expect(screen.getByText('Previous semesters will change too.')).toBeInTheDocument()
    expect(execMut.mutate).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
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
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText("Couldn't Transfer Fee Structure")).toBeInTheDocument()
    expect(screen.getByText('Ledger locked')).toBeInTheDocument()
  })
})

const discard = (name: RegExp) => within(screen.getByRole('alertdialog')).getByRole('button', { name })
const detailOf = (label: string) => screen.getByText(label, { selector: '.b-lbl' }).nextElementSibling?.textContent
const remarksBox = () => screen.getByPlaceholderText('Provide details for this transfer...')
const tick = () => screen.getByLabelText(/Fee change apply to previous semester also/)
async function load() {
  const r = renderUi(<FeeStructureTransferPage />)
  await r.user.click(screen.getByRole('button', { name: 'Load Student' }))
  return r
}
async function fill(user: Awaited<ReturnType<typeof load>>['user']) {
  await pickOptionFor(user, 'New Fee Structure', 'REFUGEE-UGX')
  await user.type(remarksBox(), 'Refugee')
}

describe('loading a student', () => {
  it('shows their current details, with "—" for anything missing', async () => {
    const { rerender } = await load()
    expect(['Name', 'Student Number', 'Programme', 'Campus', 'Semester', 'Batch', 'Intake', 'Fee Structure'].map(detailOf))
      .toEqual(['Achol', '2026003', 'BIT', 'Main', 'Sem 1', 'B1', 'Spring', 'International'])
    ctxQuery.data = undefined
    rerender(<FeeStructureTransferPage />)
    expect(['Programme', 'Campus', 'Fee Structure'].map(detailOf)).toEqual(['—', '—', '—'])
  })

  it("says why a linked student can't be loaded", () => {
    searchParamsStr = 'studentGuid=s1'
    Object.assign(guidStudentQuery, { data: undefined, isError: true, error: new AuthError('not_found') })
    renderUi(<FeeStructureTransferPage />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this student. This student’s record couldn’t be found.")
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })

  it('says when it was opened after a refugee removal', () => {
    searchParamsStr = 'studentGuid=s1&notice=refugee-removed'
    renderUi(<FeeStructureTransferPage />)
    expect(screen.getByText('Refugee status removed — review the fee structure below')).toBeInTheDocument()
  })

  it('asks before switching students, and starts the next one with an empty form', async () => {
    const { user } = await load()
    await fill(user)
    await user.click(tick())
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    await user.click(discard(/Keep editing/))
    expect(remarksBox()).toHaveValue('Refugee')
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    await user.click(discard(/Discard/))
    expect(await screen.findByText('Other Person loaded')).toBeInTheDocument()
    expect(shownIn('New Fee Structure')).toBe('-Select-')
    expect(tick()).not.toBeChecked()
    expect(remarksBox()).toHaveValue('')
    expect(screen.getByRole('button', { name: /Submit/ })).toBeDisabled()
  })

  it('switches, and Cancel clears, straight away when nothing was changed', async () => {
    const { user } = await load()
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    expect(screen.getByText('Other Person loaded')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })
})

describe('transferring', () => {
  it("says when the student's details or the fee structures couldn't be loaded", async () => {
    Object.assign(feeStructuresQuery, { data: undefined, isError: true, error: new Error('Denied') })
    const { rerender } = await load()
    expect(within(fieldOf('New Fee Structure')).getByRole('alert')).toHaveTextContent('Couldn’t load fee structures: Denied')
    Object.assign(ctxQuery, { data: undefined, isError: true, error: new Error('Down') })
    rerender(<FeeStructureTransferPage />)
    expect(within(fieldOf('New Fee Structure')).getByRole('alert')).toHaveTextContent('Couldn’t load this student’s details: Down')
  })

  it('needs a fee structure and remarks, which stop at 500', async () => {
    const { user } = await load()
    expect(tick()).not.toBeChecked()
    expect(remarksBox()).toHaveAttribute('maxlength', '500')
    await pickOptionFor(user, 'New Fee Structure', 'REFUGEE-UGX')
    expect(screen.getByRole('button', { name: /Submit/ })).toBeDisabled()
    await user.type(remarksBox(), '  ')
    expect(screen.getByRole('button', { name: /Submit/ })).toBeDisabled()
    await user.type(remarksBox(), 'ok')
    expect(screen.getByRole('button', { name: /Submit/ })).toBeEnabled()
  })

  it('confirms with the details; Cancel keeps the form, Confirm shows the transfer code', async () => {
    execMut.succeedWith({ transferCode: 'FT/20313/2' })
    const { user } = await load()
    await fill(user)
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    const modal = screen.getByText('Confirm Fee Structure Transfer').closest('.modal') as HTMLElement
    for (const t of ['Achol', 'International', 'REFUGEE-UGX', 'Not changed']) expect(within(modal).getByText(t)).toBeInTheDocument()
    expect(within(modal).queryByText('Previous semesters will change too.')).not.toBeInTheDocument()
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }))
    expect(execMut.mutate).not.toHaveBeenCalled()
    expect(remarksBox()).toHaveValue('Refugee')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText(/Transfer code: FT\/20313\/2\./)).toBeInTheDocument()
    expect(remarksBox()).toHaveValue('')
    expect(shownIn('New Fee Structure')).toBe('-Select-')
  })

  it("keeps the form when refused, and can't be sent twice", async () => {
    execMut.failWith('Same fee already assigned')
    const { user, rerender } = await load()
    await fill(user)
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    execMut.isPending = true
    rerender(<FeeStructureTransferPage />)
    expect(screen.getByRole('button', { name: /Executing…/ })).toBeDisabled()
    execMut.isPending = false
    rerender(<FeeStructureTransferPage />)
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText('Same fee already assigned')).toBeInTheDocument()
    expect(remarksBox()).toHaveValue('Refugee')
  })
})

describe('transfer history', () => {
  it('shows 10 to a page, and starts from page 1 for another student', async () => {
    historyQuery.data = Array.from({ length: 12 }, (_, i) => ({ feeTransferGuid: `g${i}`, transferCode: `FT-${i + 1}`, transferDate: '2026-10-01', oldFeeCode: 'OLD', newFeeCode: 'NEW' }))
    const { user } = await load()
    expect((screen.getByText('FT-1').closest('tr') as HTMLElement).textContent).toBe('FT-101/10/2026OLDNEW')
    expect(screen.queryByText('FT-11')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('FT-11')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    expect(screen.getByText('FT-1')).toBeInTheDocument()
  })

  it('says loading, then none, and offers Retry when it fails', async () => {
    Object.assign(historyQuery, { data: undefined, isFetching: true })
    const { user, rerender } = await load()
    expect(screen.getByText('Loading transfer history…')).toBeInTheDocument()
    expect(screen.queryByText('No transfers found')).not.toBeInTheDocument()
    Object.assign(historyQuery, { data: [], isFetching: false })
    rerender(<FeeStructureTransferPage />)
    expect(screen.getByText('No transfers found')).toBeInTheDocument()
    Object.assign(historyQuery, { isError: true, error: new Error('Down') })
    rerender(<FeeStructureTransferPage />)
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(historyQuery.refetch).toHaveBeenCalledTimes(1)
  })
})
