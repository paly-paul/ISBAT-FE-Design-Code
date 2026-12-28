// Passout Confirmation page (/student/passout-confirmation) integration tests.
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOption, renderUi } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const listQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const listCalls: unknown[][] = []
const confirmMut = fakeMutation()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/usePassoutConfirmation', () => ({
  usePassoutCandidates: (...args: unknown[]) => {
    listCalls.push(args)
    return listQuery
  },
  usePassoutCandidateDetail: () => detailQuery,
  useConfirmPassout: () => confirmMut,
}))

import { AuthError } from '@/lib/api/client'
import PassoutConfirmationPage from '@/app/student/passout-confirmation/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  listCalls.length = 0
  permissions = { approve: true }
  Object.assign(listQuery, {
    data: {
      totalCount: 1,
      items: [{ studentGuid: 'p1', studentName: 'Nadia Grace', studentRegNo: '2025011', programName: 'PCSE Cert', programGroup: 'PCSE', batchCode: 'PCSE-1' }],
    },
    isLoading: false,
    isError: false,
  })
  Object.assign(detailQuery, {
    data: { studentGuid: 'p1', studentName: 'Nadia Grace', studentRegNo: '2025011', programName: 'PCSE Cert', programGroup: 'PCSE', semesterName: 'Sem 2', campusName: 'Main', batchCode: 'PCSE-1' },
    isLoading: false,
    isError: false,
  })
  detailQuery.error = null
  confirmMut.isPending = false
  confirmMut.succeedWith({})
})

describe('Passout Confirmation page', () => {
  it('filters by programme group, reviews a candidate, and confirms passout with optional remarks', async () => {
    const { user } = renderUi(<PassoutConfirmationPage />)
    expect(screen.getByText('Nadia Grace')).toBeInTheDocument()

    await pickOption(user, /PCSE & PCIM/, 'PCSE')
    expect(listCalls.at(-1)?.[2]).toMatchObject({ programGroup: 'PCSE' })

    await user.click(screen.getByRole('button', { name: /Review/ }))
    await user.type(screen.getByPlaceholderText(/Confirmed complete per registrar/), 'Cleared all modules')
    await user.click(screen.getByRole('button', { name: /Confirm Passout/ }))
    expect(screen.getByText('Confirm Passout', { selector: '.modal-title' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Confirm & Passout/ }))
    expect(confirmMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 'p1', payload: { remarks: 'Cleared all modules' } },
      expect.any(Object),
    )
    expect(screen.getByText('Passout Confirmed')).toBeInTheDocument()
  })

  it('hides Confirm Passout when approve permission is missing and strips ?studentGuid on Back', async () => {
    searchParamsStr = 'studentGuid=p1'
    permissions = { approve: false }
    const { user } = renderUi(<PassoutConfirmationPage />)
    expect(screen.queryByRole('button', { name: /Confirm Passout/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Back to Candidates/ }))
    expect(replaceMock).toHaveBeenCalledWith('/student/passout-confirmation')
  })
})

const REMARKS = /Confirmed complete per registrar/
const last = () => listCalls.at(-1)
const detailOf = (label: string) => screen.getByText(label, { selector: '.b-lbl' }).nextElementSibling?.textContent
const setRows = (items: Record<string, unknown>[], totalCount = items.length) => { listQuery.data = { items, totalCount } }
const NADIA = { studentGuid: 'p1', studentName: 'Nadia Grace', studentRegNo: '2025011', programCode: 'PCSE-F21', programName: 'PCSE Cert', programGroup: 'PCSE', batchCode: null }
async function openReview() {
  const r = renderUi(<PassoutConfirmationPage />)
  await r.user.click(screen.getByRole('button', { name: /Review/ }))
  return r
}
async function toConfirm(remarks = '') {
  const r = await openReview()
  if (remarks) await r.user.type(screen.getByPlaceholderText(REMARKS), remarks)
  await r.user.click(screen.getByRole('button', { name: /Confirm Passout/ }))
  return r
}

describe('the candidate list', () => {
  it('shows each student and asks for the next page', async () => {
    setRows([NADIA], 25)
    const { user } = renderUi(<PassoutConfirmationPage />)
    const cells = within(screen.getByText('Nadia Grace').closest('tr') as HTMLElement).getAllByRole('cell').map(c => c.textContent?.trim())
    expect(cells).toEqual(['Nadia Grace', '2025011', 'PCSE-F21 — PCSE Cert', 'PCSE', '—', 'Review'])
    expect(last()?.slice(0, 2)).toEqual([1, 10])
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(last()?.slice(0, 2)).toEqual([2, 10])
  })

  it('searches after a pause or on Enter, from page 1', async () => {
    setRows([NADIA], 25)
    const { user } = renderUi(<PassoutConfirmationPage />)
    // The first pause after opening has passed.
    await new Promise(r => setTimeout(r, 450))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    const box = screen.getByPlaceholderText(/Search by name/)
    await user.type(box, 'Nad')
    expect(last()?.[0]).toBe(2)
    await waitFor(() => expect(last()).toEqual([1, 10, { searchTerm: 'Nad', programGroup: undefined }]))
    await user.type(box, 'ia{Enter}')
    expect(last()?.[2]).toMatchObject({ searchTerm: 'Nadia' })
  })

  it('clears the search and group when nobody matches', async () => {
    setRows([])
    const { user } = renderUi(<PassoutConfirmationPage />)
    expect(screen.getByText('No Passout candidates')).toBeInTheDocument()
    await pickOption(user, /PCSE & PCIM/, 'PCIM')
    await user.type(screen.getByPlaceholderText(/Search by name/), 'zz{Enter}')
    expect(last()?.[2]).toEqual({ searchTerm: 'zz', programGroup: 'PCIM' })
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(last()).toEqual([1, 10, { searchTerm: undefined, programGroup: undefined }])
    expect(screen.getByPlaceholderText(/Search by name/)).toHaveValue('')
  })

  it('steps back from an emptied last page, and says when the list failed', async () => {
    setRows([NADIA], 11)
    const { user, rerender } = renderUi(<PassoutConfirmationPage />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    setRows([], 10)
    rerender(<PassoutConfirmationPage />)
    expect(last()?.[0]).toBe(1)
    listQuery.isError = true
    rerender(<PassoutConfirmationPage />)
    expect(screen.getByText(/Couldn't load Passout candidates/)).toBeInTheDocument()
  })
})

describe('reviewing a student', () => {
  it('shows their details, with "—" for anything missing; remarks stop at 500', async () => {
    Object.assign(detailQuery.data as object, { campusName: null })
    await openReview()
    expect(['Student', 'Reg No.', 'Programme', 'Programme Group', 'Semester', 'Campus', 'Batch', 'Status'].map(detailOf))
      .toEqual(['Nadia Grace', '2025011', 'PCSE Cert', 'PCSE', 'Sem 2', '—', 'PCSE-1', 'Registered'])
    expect(screen.getByPlaceholderText(REMARKS)).toHaveAttribute('maxlength', '500')
  })

  it("gives the reason when the student can't be loaded", async () => {
    Object.assign(detailQuery, { data: undefined, isError: true, error: new Error('Student has no active registration history.') })
    const { rerender } = await openReview()
    expect(screen.getByText('Student has no active registration history.')).toBeInTheDocument()
    detailQuery.error = new AuthError('unknown')
    rerender(<PassoutConfirmationPage />)
    expect(screen.getByText(/may no longer have an active registration/)).toBeInTheDocument()
  })
})

describe('confirming', () => {
  it('warns first, and Cancel there keeps the remarks', async () => {
    const { user, rerender } = await toConfirm('Done')
    const modal = screen.getByText('Confirm Passout', { selector: '.modal-title' }).closest('.modal') as HTMLElement
    expect(within(modal).getByText('This cannot be undone.')).toBeInTheDocument()
    for (const t of ['Nadia Grace — 2025011', 'PCSE Cert', 'Passout']) expect(within(modal).getByText(t)).toBeInTheDocument()
    confirmMut.isPending = true
    rerender(<PassoutConfirmationPage />)
    expect(screen.getByRole('button', { name: /Confirming…/ })).toBeDisabled()
    confirmMut.isPending = false
    rerender(<PassoutConfirmationPage />)
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }))
    expect(confirmMut.mutate).not.toHaveBeenCalled()
    expect(screen.getByPlaceholderText(REMARKS)).toHaveValue('Done')
  })

  it('sends no remarks when blank, names the student, and goes back to the list', async () => {
    searchParamsStr = 'studentGuid=p1'
    const { user } = renderUi(<PassoutConfirmationPage />)
    await user.type(screen.getByPlaceholderText(REMARKS), '   ')
    await user.click(screen.getByRole('button', { name: /Confirm Passout/ }))
    await user.click(screen.getByRole('button', { name: /Confirm & Passout/ }))
    expect(confirmMut.mutate).toHaveBeenCalledWith({ studentGuid: 'p1', payload: { remarks: undefined } }, expect.any(Object))
    expect(await screen.findByText('Passout Candidates')).toBeInTheDocument()
    expect(screen.getByText('Nadia Grace (2025011) has been marked as Passout.')).toBeInTheDocument()
    expect(replaceMock).toHaveBeenCalledWith('/student/passout-confirmation')
  })

  it("shows the server's reason and keeps the remarks when refused", async () => {
    confirmMut.failWith('Student is not currently Registered.')
    const { user } = await toConfirm('Done')
    await user.click(screen.getByRole('button', { name: /Confirm & Passout/ }))
    expect(screen.getByText("Couldn't Confirm Passout")).toBeInTheDocument()
    expect(screen.getByText('Student is not currently Registered.')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(REMARKS)).toHaveValue('Done')
  })
})

describe('leaving with unsaved changes', () => {
  it.each([/Back to Candidates/, /^Cancel$/])('%s asks first only when remarks were typed', async name => {
    const { user } = await openReview()
    await user.type(screen.getByPlaceholderText(REMARKS), 'x')
    await user.click(screen.getByRole('button', { name }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Discard/ }))
    expect(await screen.findByText('Passout Candidates')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Review/ }))
    expect(screen.getByPlaceholderText(REMARKS)).toHaveValue('')
    await user.click(screen.getByRole('button', { name }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('Passout Candidates')).toBeInTheDocument()
  })
})
