// Refugee Status Approval page (/student/refugee-approval) integration tests.
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, renderUi } from '../../helpers/ui'

const pushMock = vi.fn()
const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const pendingQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const approveMut = fakeMutation()
const downloadDocMock = vi.fn()
const listCalls: unknown[][] = []

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/config/useCountries', () => ({
  useCountryDropdown: () => ({ data: [{ countryGuid: 'cg1', countryName: 'South Sudan' }] }),
}))
vi.mock('@/hooks/student/useRefugee', () => ({
  usePendingRefugeeApprovals: (...args: unknown[]) => { listCalls.push(args); return pendingQuery },
  useRefugeeApprovalDetails: () => detailQuery,
  useApproveRefugeeStatus: () => approveMut,
}))
vi.mock('@/lib/documentViewer', () => ({
  downloadDocument: (...args: unknown[]) => downloadDocMock(...args),
  resolveDocumentPreview: vi.fn(async (url: string) => ({ kind: 'image', src: url, revoke: vi.fn() })),
}))

import { AuthError } from '@/lib/api/client'
import RefugeeApprovalPage from '@/app/student/refugee-approval/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { approve: true, download: true }
  Object.assign(pendingQuery, {
    data: {
      totalCount: 1,
      items: [{ studentGuid: 's1', studentName: 'Achol Mary', studentNum: 'ST9', programName: 'BBA', semesterName: 'Sem 1', batchCode: 'BBA-1', countryGuid: 'cg1', refugeeId: 'UNHCR-77', remarks: 'Verified card' }],
    },
    isLoading: false,
    isError: false,
  })
  Object.assign(detailQuery, {
    data: {
      studentGuid: 's1',
      studentName: 'Achol Mary',
      studentRegNo: 'ST9',
      programName: 'BBA',
      semesterName: 'Sem 1',
      countryGuid: 'cg1',
      countryName: 'South Sudan',
      refugeeId: 'UNHCR-77',
      remarks: 'Verified card',
      refugeeAssignmentStatus: 1,
      refugeeAssignmentStatusLabel: 'Applied',
      documentUrl: 'https://cdn.example.com/unhcr.png',
    },
    isLoading: false,
    isError: false,
  })
  approveMut.isPending = false
  listCalls.length = 0
  detailQuery.error = null
  approveMut.succeedWith({})
})

describe('Refugee Status Approval page', () => {
  it('displays notice toast, reviews request, and redirects to fee-structure-transfer upon approval', async () => {
    searchParamsStr = 'notice=updated'
    const { user } = renderUi(<RefugeeApprovalPage />)
    expect(screen.getByText('Refugee status update submitted — pending approval')).toBeInTheDocument()
    expect(screen.getByText('UNHCR-77')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Review/ }))
    expect(screen.getByText('South Sudan')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Download/ }))
    expect(downloadDocMock).toHaveBeenCalledWith('https://cdn.example.com/unhcr.png')

    await user.click(screen.getByRole('button', { name: /Approve/ }))
    expect(approveMut.mutate).toHaveBeenCalledWith('s1', expect.any(Object))
    expect(pushMock).toHaveBeenCalledWith('/student/fee-structure-transfer?studentGuid=s1&notice=refugee-approved')
  })

  it('handles approve errors and clears ?studentGuid on Back', async () => {
    searchParamsStr = 'studentGuid=s1'
    approveMut.failWith('Upstream timeout')
    const { user } = renderUi(<RefugeeApprovalPage />)

    await user.click(screen.getByRole('button', { name: /Approve/ }))
    expect(screen.getByText("Couldn't Approve Request")).toBeInTheDocument()
    expect(screen.getByText('Upstream timeout')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try Again' }))
    await user.click(screen.getByRole('button', { name: /Back to Approval List/ }))
    expect(replaceMock).toHaveBeenCalledWith('/student/refugee-approval')
  })
})

const row = (n: number) => ({ studentGuid: `g${n}`, studentName: `Student ${n}`, studentNum: `N${n}` })
const setRows = (items: Record<string, unknown>[], totalCount = items.length) => { pendingQuery.data = { items, totalCount } }
const detailOf = (label: string) => screen.getByText(label, { selector: '.b-lbl' }).nextElementSibling?.textContent
async function openReview() {
  const r = renderUi(<RefugeeApprovalPage />)
  await r.user.click(screen.getByRole('button', { name: /Review/ }))
  return r
}

describe('the approval list', () => {
  it('searches after a pause, from page 1', async () => {
    setRows([row(1)], 25)
    const { user } = renderUi(<RefugeeApprovalPage />)
    expect(screen.getByText('25 pending')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(listCalls.at(-1)).toEqual(['', 2, 10])
    await user.type(screen.getByPlaceholderText(/^Search/), ' Kato ')
    expect(listCalls.at(-1)).toEqual(['', 2, 10])
    await waitFor(() => expect(listCalls.at(-1)).toEqual(['Kato', 1, 10]))
  })

  it('says when nobody matches, nothing is waiting, or the list failed', async () => {
    setRows([])
    const { user, rerender } = renderUi(<RefugeeApprovalPage />)
    expect(screen.getByText('Nothing to approve')).toBeInTheDocument()
    expect(screen.queryByText(/\d+ pending$/)).not.toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/^Search/), 'zz')
    expect(await screen.findByText('No matches')).toBeInTheDocument()
    pendingQuery.isError = true
    rerender(<RefugeeApprovalPage />)
    expect(screen.getByText(/Couldn't load pending requests/)).toBeInTheDocument()
  })

  it('steps back from a last page that was emptied', async () => {
    setRows([row(1)], 11)
    const { user, rerender } = renderUi(<RefugeeApprovalPage />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    setRows([], 10)
    rerender(<RefugeeApprovalPage />)
    expect(listCalls.at(-1)).toEqual(['', 1, 10])
  })

  it('shows each request, leaving out a country it has no name for', () => {
    setRows([
      { studentGuid: 'a', studentName: 'Achol Mary', studentNum: 'N1', programCode: 'BBA', programName: 'Business', semesterName: 'Sem 1', batchCode: 'B1', refugeeId: 'REF-1', countryGuid: 'cg1', remarks: 'Card seen' },
      { studentGuid: 'b', studentName: 'Prince', refugeeId: 'REF-2', countryGuid: 'gone' },
      { studentGuid: 'c', studentName: null },
    ])
    renderUi(<RefugeeApprovalPage />)
    for (const t of ['AM', 'P', '?', 'N1', 'REF-1', 'REF-2', 'South Sudan', '· Card seen']) expect(screen.getByText(t)).toBeInTheDocument()
    expect(screen.getByText('N1').closest('.person-row')).toHaveTextContent('N1 · BBA — Business · Sem 1 · B1')
    expect(screen.queryByText('gone')).not.toBeInTheDocument()
  })
})

describe('reviewing a request', () => {
  it('says when it was opened after a new request', () => {
    searchParamsStr = 'studentGuid=s1&notice=submitted'
    renderUi(<RefugeeApprovalPage />)
    expect(screen.getByText('Refugee status request submitted — pending approval')).toBeInTheDocument()
    expect(screen.getByText('Decision')).toBeInTheDocument()
  })

  it('shows the details, filling gaps from the list row', async () => {
    Object.assign(detailQuery.data as object, { programName: null, semesterName: null, countryName: null, countryGuid: null })
    const { user } = await openReview()
    expect(['Student', 'Student No.', 'Programme', 'Semester', 'Refugee ID', 'Country of Origin', 'Status'].map(detailOf))
      .toEqual(['Achol Mary', 'ST9', 'BBA', 'Sem 1', 'UNHCR-77', 'South Sudan', 'Applied — pending approval'])
    await user.click(screen.getByRole('button', { name: /View Document/ }))
    expect(screen.getByText(/Refugee Document — Achol Mary/)).toBeInTheDocument()
  })

  it('shows "—" when neither has it', () => {
    searchParamsStr = 'studentGuid=s1'
    setRows([])
    Object.assign(detailQuery.data as object, { programName: null, semesterName: null, countryName: null, countryGuid: null, refugeeId: null })
    renderUi(<RefugeeApprovalPage />)
    expect(['Programme', 'Semester', 'Refugee ID', 'Country of Origin'].map(detailOf)).toEqual(['—', '—', '—', '—'])
  })

  it('says when it was already approved, or there is no request', async () => {
    detailQuery.data = { studentGuid: 's1', studentName: 'Achol Mary', refugeeAssignmentStatus: 2 }
    const { rerender } = await openReview()
    expect(screen.getByText("Achol Mary's refugee status has already been approved.")).toBeInTheDocument()
    detailQuery.data = null
    rerender(<RefugeeApprovalPage />)
    expect(screen.getByText('Achol Mary has no refugee status request awaiting approval.')).toBeInTheDocument()
  })

  it('says when there are no remarks and no document', async () => {
    Object.assign(detailQuery.data as object, { remarks: null, documentUrl: null })
    pendingQuery.data = { items: [{ studentGuid: 's1', studentName: 'A B' }], totalCount: 1 }
    await openReview()
    expect(screen.getByText('No remarks provided.')).toBeInTheDocument()
    expect(screen.getByDisplayValue('No document found')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /View Document/ })).not.toBeInTheDocument()
  })

  it("downloads nothing without the download permission, and says why", async () => {
    permissions = { approve: true }
    const { user } = await openReview()
    await user.click(screen.getByRole('button', { name: /Download/ }))
    expect(downloadDocMock).not.toHaveBeenCalled()
    expect(screen.getByText('You don’t have permission to download this document. Ask an administrator to grant it.')).toBeInTheDocument()
  })

  it("gives the reason when the request can't be loaded", async () => {
    Object.assign(detailQuery, { data: undefined, isError: true, error: new AuthError('forbidden', 'You do not have access.') })
    const { rerender } = await openReview()
    expect(screen.getByText("Couldn't Load Request")).toBeInTheDocument()
    expect(screen.getByText('You do not have access.')).toBeInTheDocument()
    detailQuery.error = new AuthError('unknown')
    rerender(<RefugeeApprovalPage />)
    expect(screen.getByText(/couldn’t be fetched/)).toBeInTheDocument()
  })

  it('Cancel goes back to the list; nothing in the address is touched when it came from the list', async () => {
    const { user } = await openReview()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Awaiting Approval')).toBeInTheDocument()
    expect(replaceMock).not.toHaveBeenCalled()
  })
})

describe('approving', () => {
  it("can't be clicked while sending, or without the approve permission", async () => {
    approveMut.isPending = true
    const { rerender } = await openReview()
    expect(screen.getByRole('button', { name: /Approving…/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    approveMut.isPending = false
    permissions = { download: true }
    rerender(<RefugeeApprovalPage />)
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
  })

  it('keeps the request open when the server refuses', async () => {
    approveMut.failWith('No pending request found for this student.')
    const { user } = await openReview()
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(screen.getByText("Couldn't Approve Request")).toBeInTheDocument()
    expect(screen.getByText('No pending request found for this student.')).toBeInTheDocument()
    expect(screen.getByText('Decision')).toBeInTheDocument()
  })

  it('says what will change', async () => {
    await openReview()
    expect(screen.getByText(/Approving activates refugee status for/)).toHaveTextContent(/syncs the country of origin to their admission record/)
  })
})
