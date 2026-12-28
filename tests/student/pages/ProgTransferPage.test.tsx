// Programme Transfer page (/student/prog-transfer) integration tests.
import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const detailQuery: Record<string, unknown> = {}
const transferDetailQuery: Record<string, unknown> = {}
const historyQuery: Record<string, unknown> = {}
const postMut = fakeMutation()
const programmesQuery: Record<string, unknown> = {}
const semestersQuery: Record<string, unknown> = {}
const batchesQuery: Record<string, unknown> = {}
const feesQuery: Record<string, unknown> = {}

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
  useProgramDropdown: () => programmesQuery,
}))
vi.mock('@/hooks/academic/useSemesters', () => ({
  useSemestersForProgram: () => semestersQuery,
}))
vi.mock('@/hooks/student/useProgramTransfer', () => ({
  useProgramTransferDetail: () => transferDetailQuery,
  useProgramTransferBatches: () => batchesQuery,
  useProgramTransferFeeStructures: () => feesQuery,
  useProgramTransferHistory: () => historyQuery,
  usePostProgramTransfer: () => postMut,
}))
vi.mock('@/components/student/StudentLookup', () => ({
  StudentLookup: ({ onLoad, onClear, loaded }: { onLoad: (s: unknown) => void; onClear: () => void; loaded: boolean }) => (
    <div>
      <button type="button" onClick={() => onLoad({ studentGuid: 's1', studentName: 'Grace', studentRegNo: '2026002', programName: 'BBA', semesterName: 'Sem 1' })}>Load Student</button>
      <button type="button" onClick={() => onLoad({ studentGuid: 's2', studentName: 'Other Person', studentRegNo: '999' })}>Load Other</button>
      {loaded && <button type="button" onClick={onClear}>Clear Student</button>}
    </div>
  ),
}))

import { AuthError } from '@/lib/api/client'
import ProgTransferPage from '@/app/student/prog-transfer/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { execute: true }
  Object.assign(detailQuery, { data: undefined, isError: false, error: null })
  const ok = { isError: false, error: null }
  Object.assign(programmesQuery, { ...ok, data: [{ programGuid: 'p-new', programName: 'BSc AI' }, { programGuid: 'p-two', programCode: 'BBA', programName: 'Business' }] })
  Object.assign(semestersQuery, { ...ok, data: [{ semesterGuid: 'sem-new', semName: 'Semester 1' }, { semesterGuid: 'sem-2', semName: 'Semester 2' }] })
  Object.assign(batchesQuery, { ...ok, data: [{ batchGuid: 'b-new', batchCode: 'AI-27' }] })
  Object.assign(feesQuery, { ...ok, data: [{ feeHdGuid: 'f-new', feeDesc: 'AI Standard UGX' }] })
  Object.assign(transferDetailQuery, {
    data: { programName: 'BBA', campusName: 'Kampala', semesterName: 'Sem 1', intakeDescription: 'Spring', feeDesc: 'BBA Fee', admissionTypeLabel: 'Direct', discountName: 'Lumpsum Discount', discountAmtPer: 20, discountCalcType: 2 },
  })
  Object.assign(historyQuery, {
    data: [{ programTransferId: 1, programTransferCode: 'PT-01', programTransferDate: '2026-08-01T00:00:00Z', oldProgramName: 'DBM', newProgramName: 'BBA', newBatchCode: 'BBA-1', newSemesterName: 'Sem 1' }],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  })
  postMut.succeedWith({ programTransferCode: 'PT-99' })
  postMut.isPending = false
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
    expect(replaceMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Discard & clear' }))
    expect(replaceMock).toHaveBeenCalledWith('/student/prog-transfer')
  })
})

const discard = (name: RegExp) => within(screen.getByRole('alertdialog')).getByRole('button', { name })
const detailOf = (label: string) => screen.getByText(label, { selector: '.b-lbl' }).nextElementSibling?.textContent
async function load() {
  const r = renderUi(<ProgTransferPage />)
  await r.user.click(screen.getByRole('button', { name: 'Load Student' }))
  return r
}
async function fill(user: Awaited<ReturnType<typeof load>>['user']) {
  await pickOptionFor(user, 'New Programme', 'BSc AI')
  await pickOptionFor(user, 'New Semester', 'Semester 1')
  await pickOptionFor(user, 'New Batch', 'AI-27')
  await pickOptionFor(user, 'New Fee Structure', 'AI Standard UGX')
}
async function toConfirm() {
  const r = await load()
  await fill(r.user)
  await r.user.click(screen.getByRole('button', { name: /Execute Transfer/ }))
  return r
}
const EMPTY = ['— Select new programme —', '— Select new semester —', '— Select new batch —', '— Select new fee structure —']
const picked = () => ['New Programme', 'New Semester', 'New Batch', 'New Fee Structure'].map(shownIn)
const locked = (label: string) => within(fieldOf(label)).getAllByRole('button')[0].hasAttribute('disabled')

describe('loading a student', () => {
  it('shows their current programme, with "—" for anything missing', async () => {
    const { rerender } = await load()
    expect(screen.getByText('Grace loaded')).toBeInTheDocument()
    expect(['Student Name', 'Programme', 'Campus', 'Semester', 'Intake', 'Fee Structure', 'Admission Type'].map(detailOf))
      .toEqual(['Grace', 'BBA', 'Kampala', 'Sem 1', 'Spring', 'BBA Fee', 'Direct'])
    transferDetailQuery.data = undefined
    rerender(<ProgTransferPage />)
    expect(['Campus', 'Intake', 'Fee Structure', 'Admission Type'].map(detailOf)).toEqual(['—', '—', '—', '—'])
    expect(screen.getByDisplayValue('None')).toBeInTheDocument()
  })

  it("says why a linked student can't be loaded", () => {
    searchParamsStr = 'studentGuid=s1'
    Object.assign(detailQuery, { data: undefined, isError: true, error: new AuthError('not_found') })
    renderUi(<ProgTransferPage />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this student. This student’s record couldn’t be found.")
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })

  it("shows the student's own discount when the transfer details have none", () => {
    searchParamsStr = 'studentGuid=s1'
    detailQuery.data = { studentGuid: 's1', studentName: 'Grace', discountStatus: 'Active', calcType: '2', amtPer: 15 }
    transferDetailQuery.data = { discountName: null }
    renderUi(<ProgTransferPage />)
    expect(screen.getByDisplayValue('15%')).toHaveAttribute('readonly')
  })

  it('asks before switching students, and starts the next one with an empty form', async () => {
    const { user } = await load()
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    await user.click(discard(/Keep editing/))
    expect(shownIn('New Batch')).toBe('AI-27')
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    await user.click(discard(/Discard/))
    expect(await screen.findByText('Other Person loaded')).toBeInTheDocument()
    expect(picked()).toEqual(EMPTY)
    expect(screen.getByRole('button', { name: /Execute Transfer/ })).toBeDisabled()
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

describe('picking the new programme', () => {
  it('opens each box in turn, and empties the ones that depend on a change', async () => {
    const { user } = await load()
    expect(['New Semester', 'New Batch', 'New Fee Structure'].map(locked)).toEqual([true, true, true])
    await pickOptionFor(user, 'New Programme', 'BSc AI')
    expect(['New Semester', 'New Batch', 'New Fee Structure'].map(locked)).toEqual([false, true, false])
    await pickOptionFor(user, 'New Semester', 'Semester 1')
    await pickOptionFor(user, 'New Batch', 'AI-27')
    await pickOptionFor(user, 'New Fee Structure', 'AI Standard UGX')
    await pickOptionFor(user, 'New Semester', 'Semester 2')
    expect(picked()).toEqual(['BSc AI', 'Semester 2', EMPTY[2], 'AI Standard UGX'])
    await pickOptionFor(user, 'New Programme', 'BBA — Business')
    expect(picked()).toEqual(['BBA — Business', ...EMPTY.slice(1)])
  })

  it("says which options couldn't be loaded, and why", async () => {
    const { rerender } = await load()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    for (const [q, label, what] of [[programmesQuery, 'New Programme', 'programmes'], [semestersQuery, 'New Semester', 'semesters'], [batchesQuery, 'New Batch', 'batches'], [feesQuery, 'New Fee Structure', 'fee structures']] as const) {
      Object.assign(q, { data: undefined, isError: true, error: new Error('Denied') })
      rerender(<ProgTransferPage />)
      expect(within(fieldOf(label)).getByRole('alert')).toHaveTextContent(`Couldn’t load ${what}: Denied`)
    }
  })

  it('says when there are no programmes, and limits the optional remarks to 100', async () => {
    programmesQuery.data = []
    const { user } = await load()
    await user.click(within(fieldOf('New Programme')).getAllByRole('button')[0])
    expect(document.querySelector('.ss-drop')).toHaveTextContent('No programmes available')
    expect(screen.getByPlaceholderText(/Reason for programme transfer/)).toHaveAttribute('maxlength', '100')
  })
})

describe('transferring', () => {
  it('confirms with the details, and Cancel there keeps the form', async () => {
    const { user } = await toConfirm()
    const modal = screen.getByText('Confirm Programme Transfer').closest('.modal') as HTMLElement
    for (const t of ['Grace', 'BBA', 'BSc AI', 'AI-27', 'Semester 1']) expect(within(modal).getByText(t)).toBeInTheDocument()
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }))
    expect(postMut.mutate).not.toHaveBeenCalled()
    expect(shownIn('New Batch')).toBe('AI-27')
  })

  it('empties the form after, with nothing more to act on for an ordinary transfer', async () => {
    postMut.succeedWith({ programTransferCode: 'PT-99', regNoRegenerated: false, newStudentRegNo: null, message: 'Transferred successfully.' })
    const { user } = await toConfirm()
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(picked()).toEqual(EMPTY)
    expect(postMut.mutate.mock.calls[0][0]).toMatchObject({ input: { remarks: null } })
    expect(screen.queryByText(/new registration number/)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps a new registration number and a finance problem on the page until another student is loaded', async () => {
    postMut.succeedWith({ programTransferCode: 'PT-99', regNoRegenerated: true, newStudentRegNo: 'KLA0125001', newStudentNum: 'KLA-N1', message: 'Ledger rebuild failed.' })
    const { user } = await toConfirm()
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    const notice = screen.getByText('This student has a new registration number.').closest('.success-box')
    expect(notice).toHaveTextContent('KLA0125001')
    expect(notice).toHaveTextContent('KLA-N1')
    expect(screen.getByRole('alert')).toHaveTextContent('Ledger rebuild failed.')
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    expect(screen.queryByText('KLA0125001')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it("keeps the form when refused, and can't be sent twice", async () => {
    postMut.failWith('Student is terminated.')
    const { user, rerender } = await toConfirm()
    postMut.isPending = true
    rerender(<ProgTransferPage />)
    expect(screen.getByRole('button', { name: /Executing…/ })).toBeDisabled()
    postMut.isPending = false
    rerender(<ProgTransferPage />)
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/ }))
    expect(screen.getByText('Student is terminated.')).toBeInTheDocument()
    expect(shownIn('New Batch')).toBe('AI-27')
  })

  it('needs the execute permission', async () => {
    permissions = {}
    const { user } = await load()
    await fill(user)
    expect(screen.getByRole('button', { name: /Execute Transfer/ })).toBeDisabled()
  })
})

describe('transfer history', () => {
  it('lists, says when empty, and offers Retry when it fails', async () => {
    const { user, rerender } = await load()
    const cells = Array.from((screen.getByText('PT-01').closest('tr') as HTMLTableRowElement).cells).map(c => c.textContent)
    expect(cells).toEqual(['PT-01', '01/08/2026', 'DBM', 'BBA', 'BBA-1', 'Sem 1'])
    historyQuery.data = []
    rerender(<ProgTransferPage />)
    expect(screen.getByText('No transfers on record')).toBeInTheDocument()
    Object.assign(historyQuery, { isError: true, error: new Error('Down') })
    rerender(<ProgTransferPage />)
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(historyQuery.refetch).toHaveBeenCalledTimes(1)
  })
})
