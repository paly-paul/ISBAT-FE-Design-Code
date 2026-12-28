// Intake Transfer / Dropout Rejoin page (/student/intake-transfer) integration tests.
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const dropoutListQuery: Record<string, unknown> = {}
const candidateQuery: Record<string, unknown> = {}
const batchesQuery: Record<string, unknown> = {}
const rejoinMut = fakeMutation()
const batchTimesQuery: Record<string, unknown> = {}
// The reg-no lookup for a student who isn't on the list page being shown.
let rowLookup: Record<string, unknown> = {}
const listCalls: { searchTerm?: string; page: number; pageSize: number }[] = []

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useDropoutRejoin', () => ({
  useDropoutStudents: (params: { searchTerm?: string; page: number; pageSize: number }, enabled: boolean) => {
    if (params.searchTerm === '2024010') return enabled ? rowLookup : {}
    listCalls.push(params)
    return dropoutListQuery
  },
  useRejoinCandidate: () => candidateQuery,
  useRejoinBatches: () => batchesQuery,
  useRejoinStudent: () => rejoinMut,
}))
vi.mock('@/hooks/config/useBatchTimes', () => ({
  useBatchTimesDropdown: () => batchTimesQuery,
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
    error: null,
  })
  rowLookup = {}
  listCalls.length = 0
  Object.assign(batchTimesQuery, { data: [{ batchTimeGuid: 'bt1', batchTime: 'Day' }, { batchTimeGuid: 'bt2', batchTime: 'Evening' }], isError: false, error: null })
  Object.assign(batchesQuery, {
    isError: false,
    error: null,
    data: [{ batchGuid: 'b-day', batchCode: 'BIT-26-DAY' }],
    isFetching: false,
  })
  rejoinMut.succeedWith({})
  rejoinMut.isPending = false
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

const ROW = { studentGuid: 'd1', studentName: 'Okello Moses', studentRegNo: '2024010', programName: 'BIT', semesterName: 'Sem 2', batchCode: 'BIT-24', canRejoin: true }
const setRows = (items: Record<string, unknown>[], totalCount = items.length) => { dropoutListQuery.data = { items, totalCount } }
async function openRejoin() {
  const r = renderUi(<IntakeTransferPage />)
  await r.user.click(screen.getByRole('button', { name: 'Rejoin' }))
  await r.user.click(screen.getByText('Rejoin', { selector: 'div' }))
  return r
}
async function toConfirm() {
  const r = await openRejoin()
  await pickOptionFor(r.user, 'Batch Time', 'Day')
  await pickOptionFor(r.user, 'Target Batch', 'BIT-26-DAY')
  await r.user.click(screen.getByRole('button', { name: /Rejoin Student/ }))
  return r
}

describe('the dropout list', () => {
  it('shows each student with their fee status', () => {
    setRows([ROW, { ...ROW, studentGuid: 'd2', studentName: 'Brian', programCode: 'DN', programName: 'Nursing', canRejoin: false }])
    renderUi(<IntakeTransferPage />)
    expect(screen.getByText('Okello Moses').closest('tr')).toHaveTextContent('2024010BITSem 2BIT-24Fees Cleared')
    expect(screen.getByText('Brian').closest('tr')).toHaveTextContent('DN — Nursing')
    expect(screen.getByText('Fees Pending')).toBeInTheDocument()
  })

  it('searches after a pause, from page 1, and opens a suggestion', async () => {
    setRows([ROW], 30)
    const { user } = renderUi(<IntakeTransferPage />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(listCalls.at(-1)).toMatchObject({ page: 3, pageSize: 10 })
    await user.type(screen.getByPlaceholderText(/Search by name/), 'Oke')
    expect(listCalls.at(-1)?.searchTerm).toBe('')
    await waitFor(() => expect(listCalls.at(-1)).toMatchObject({ searchTerm: 'Oke', page: 1 }))
    await user.click(await screen.findByText('2024010 · BIT'))
    expect(screen.getByTestId('rejoin-academic')).toHaveTextContent('d1')
  })

  it('says when nobody matches, nobody dropped out, or the list failed', async () => {
    setRows([])
    const { user, rerender } = renderUi(<IntakeTransferPage />)
    expect(screen.getByText('No dropout students')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/Search by name/), 'zz')
    expect(await screen.findByText('No matching students')).toBeInTheDocument()
    expect(screen.getByText(/must match exactly/)).toBeInTheDocument()
    dropoutListQuery.isError = true
    rerender(<IntakeTransferPage />)
    expect(screen.getByText(/Couldn't load the dropout list/)).toBeInTheDocument()
  })

  it('keeps the rows while a page loads, and steps back from an emptied last page', async () => {
    setRows([ROW], 11)
    const { user, rerender } = renderUi(<IntakeTransferPage />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    dropoutListQuery.isPlaceholderData = true
    rerender(<IntakeTransferPage />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading page 2…')
    expect(screen.getByText('Okello Moses')).toBeInTheDocument()
    dropoutListQuery.isPlaceholderData = false
    setRows([], 10)
    rerender(<IntakeTransferPage />)
    expect(listCalls.at(-1)?.page).toBe(1)
  })
})

describe('reviewing a student', () => {
  it('shows the banner', async () => {
    const { user } = renderUi(<IntakeTransferPage />)
    await user.click(screen.getByRole('button', { name: 'Rejoin' }))
    const banner = screen.getByRole('region', { name: 'Student summary' })
    for (const t of ['OM', 'Okello Moses', '2024010', 'BIT', 'Sem 2', 'BIT-24', 'Dropped Out', 'Fees Cleared']) expect(banner).toHaveTextContent(t)
  })

  it("looks up a linked student who isn't on the page of the list being shown", async () => {
    searchParamsStr = 'studentGuid=d1'
    setRows([])
    rowLookup = { isFetching: true }
    const { user, rerender } = renderUi(<IntakeTransferPage />)
    await user.click(screen.getByText('Rejoin', { selector: 'div' }))
    expect(screen.getByRole('status')).toHaveTextContent('Checking the student’s fee status…')
    rowLookup = { isFetching: false, isError: true }
    rerender(<IntakeTransferPage />)
    expect(screen.getByRole('status')).toHaveTextContent('couldn’t be confirmed, so they can’t rejoin yet')
    rowLookup = { isFetching: false, data: { items: [ROW] } }
    rerender(<IntakeTransferPage />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByText('Fees Cleared')).toBeInTheDocument()
  })

  it("gives the server's reason when the student can't be loaded", () => {
    searchParamsStr = 'studentGuid=d1'
    Object.assign(candidateQuery, { data: undefined, isError: true, error: new Error('Student is terminated.') })
    const { rerender } = renderUi(<IntakeTransferPage />)
    expect(screen.getByText('Student is terminated.')).toBeInTheDocument()
    candidateQuery.error = null
    rerender(<IntakeTransferPage />)
    expect(screen.getByText(/may no longer be a dropout/)).toBeInTheDocument()
  })
})

describe('the rejoin form', () => {
  it('starts from the current semester and first fee head, with no remarks box', async () => {
    const { user } = await openRejoin()
    expect(shownIn('Target Semester')).toBe('Sem 2')
    expect(shownIn('Fee Head')).toBe('UGX-2026')
    expect(screen.queryByText('Remarks')).not.toBeInTheDocument()
    await user.click(within(fieldOf('Target Semester')).getAllByRole('button')[0])
    expect(document.querySelector('.ss-drop')).toHaveTextContent('Sem 3')
  })

  it('locks the batch until a batch time is picked, and empties it when that changes', async () => {
    const { user } = await openRejoin()
    expect(within(fieldOf('Target Batch')).getAllByRole('button')[0]).toBeDisabled()
    await pickOptionFor(user, 'Batch Time', 'Day')
    await pickOptionFor(user, 'Target Batch', 'BIT-26-DAY')
    await pickOptionFor(user, 'Batch Time', 'Evening')
    expect(shownIn('Target Batch')).toBe('— Select batch —')
    await pickOptionFor(user, 'Target Batch', 'BIT-26-DAY')
    await pickOptionFor(user, 'Target Semester', 'Sem 3')
    expect(shownIn('Target Batch')).toBe('— Select batch —')
  })

  it("says when the batch times or batches couldn't be loaded", async () => {
    const { rerender } = await openRejoin()
    Object.assign(batchTimesQuery, { data: undefined, isError: true, error: new Error('Denied') })
    Object.assign(batchesQuery, { data: undefined, isError: true, error: new Error('No programme') })
    rerender(<IntakeTransferPage />)
    expect(within(fieldOf('Batch Time')).getByRole('alert')).toHaveTextContent('Couldn’t load batch times: Denied')
    expect(within(fieldOf('Target Batch')).getByRole('alert')).toHaveTextContent('Couldn’t load batches: No programme')
  })

  it('blocks a student whose fees are not paid', async () => {
    setRows([{ ...ROW, canRejoin: false }])
    const { user } = await openRejoin()
    await pickOptionFor(user, 'Batch Time', 'Day')
    await pickOptionFor(user, 'Target Batch', 'BIT-26-DAY')
    expect(screen.getByRole('status')).toHaveTextContent('Payment must be completed before the student can rejoin.')
    expect(screen.getByRole('button', { name: /Rejoin Student/ })).toBeDisabled()
  })

  it('has no Rejoin Student button without the execute permission', async () => {
    permissions = {}
    await openRejoin()
    expect(screen.queryByRole('button', { name: /Rejoin Student/ })).not.toBeInTheDocument()
  })

  it('confirms with the details, and Cancel there keeps the form', async () => {
    const { user, rerender } = await toConfirm()
    const modal = screen.getByText('Confirm Rejoin').closest('.modal') as HTMLElement
    for (const t of ['Okello Moses — 2024010', 'Sem 2', 'BIT-26-DAY', 'UGX-2026']) expect(within(modal).getByText(t)).toBeInTheDocument()
    rejoinMut.isPending = true
    rerender(<IntakeTransferPage />)
    expect(screen.getByRole('button', { name: /Rejoining…/ })).toBeDisabled()
    rejoinMut.isPending = false
    rerender(<IntakeTransferPage />)
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }))
    expect(rejoinMut.mutate).not.toHaveBeenCalled()
    expect(shownIn('Target Batch')).toBe('BIT-26-DAY')
  })

  it('goes back to the list after a rejoin, without asking to discard', async () => {
    const { user } = await toConfirm()
    await user.click(screen.getByRole('button', { name: /Confirm & Rejoin/ }))
    expect(await screen.findByText('Dropout Students')).toBeInTheDocument()
    expect(screen.queryByText('Discard changes?')).not.toBeInTheDocument()
  })

  it("shows the server's reason when refused", async () => {
    rejoinMut.failWith('Fee structure not found')
    const { user } = await toConfirm()
    await user.click(screen.getByRole('button', { name: /Confirm & Rejoin/ }))
    expect(screen.getByText("Couldn't Rejoin Student")).toBeInTheDocument()
    expect(screen.getByText('Fee structure not found')).toBeInTheDocument()
  })

  it.each([/Back to Dropout List/, /^Cancel$/])('%s asks first only when something changed', async name => {
    const { user } = await openRejoin()
    await pickOptionFor(user, 'Batch Time', 'Day')
    await user.click(screen.getByRole('button', { name }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Discard/ }))
    expect(await screen.findByText('Dropout Students')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rejoin' }))
    await user.click(screen.getByText('Rejoin', { selector: 'div' }))
    await user.click(screen.getByRole('button', { name }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('Dropout Students')).toBeInTheDocument()
  })
})
