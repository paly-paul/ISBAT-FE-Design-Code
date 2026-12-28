// Learning Mode Approval page (/student/learning-mode-approval) integration tests.
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, renderUi } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const pendingQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const approveMut = fakeMutation<string, { studentName?: string; learningModeLabel?: string }>()
const downloadDocMock = vi.fn()
const listCalls: unknown[][] = []

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useLearningMode', () => ({
  usePendingLearningModeApprovals: (...args: unknown[]) => { listCalls.push(args); return pendingQuery },
  useLearningModeApprovalDetail: () => detailQuery,
  useApproveLearningModeChange: () => approveMut,
}))
vi.mock('@/lib/documentViewer', () => ({
  downloadDocument: (...args: unknown[]) => downloadDocMock(...args),
  resolveDocumentPreview: vi.fn(async (url: string) => ({ kind: 'image', src: url, revoke: vi.fn() })),
}))

import { AuthError } from '@/lib/api/client'
import LearningModeApprovalPage from '@/app/student/learning-mode-approval/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { approve: true, download: true }
  Object.assign(pendingQuery, {
    data: {
      totalCount: 1,
      items: [{ studentGuid: 's1', studentName: 'Kato Samuel', studentNum: 'ST1', programName: 'BIT', semesterName: 'Sem 1', batchCode: 'B1', currentLearningModeLabel: 'Campus', requestedLearningModeLabel: 'Online', remarks: 'Job move' }],
    },
    isLoading: false,
    isError: false,
  })
  Object.assign(detailQuery, {
    data: {
      studentGuid: 's1',
      studentName: 'Kato Samuel',
      studentNum: 'ST1',
      programName: 'BIT',
      semesterName: 'Sem 1',
      learningModeChangeStatus: 1,
      learningModeChangeStatusLabel: 'Applied',
      requestedLearningModeLabel: 'Online',
      learningModeChangeRemarks: 'Job move to Jinja',
      learningModeChangeDocumentUrl: 'https://cdn.example.com/proof.png',
    },
    isLoading: false,
    isError: false,
  })
  approveMut.isPending = false
  listCalls.length = 0
  detailQuery.error = null
  approveMut.succeedWith({ studentName: 'Kato Samuel', learningModeLabel: 'Online' })
})

describe('Learning Mode Approval page', () => {
  it('shows submitted handoff toast, opens review, downloads/previews document, and approves request', async () => {
    searchParamsStr = 'notice=submitted'
    const { user } = renderUi(<LearningModeApprovalPage />)
    expect(screen.getByText('Learning mode change submitted — pending approval')).toBeInTheDocument()
    expect(screen.getByText('1 pending')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Review Kato Samuel' }))
    expect(screen.getByText('Job move to Jinja')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Download/ }))
    expect(downloadDocMock).toHaveBeenCalledWith('https://cdn.example.com/proof.png')

    await user.click(screen.getByRole('button', { name: /View Document/ }))
    expect(screen.getByText(/Supporting Document — Kato Samuel/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Close/ }))

    await user.click(screen.getByRole('button', { name: /Approve/ }))
    expect(approveMut.mutate).toHaveBeenCalledWith('s1', expect.any(Object))
    expect(screen.getByText('Request Approved!')).toBeInTheDocument()
  })

  it('shows already-approved empty message and strips ?studentGuid on Back to Approval List', async () => {
    searchParamsStr = 'studentGuid=s1'
    detailQuery.data = { studentGuid: 's1', studentName: 'Kato Samuel', learningModeChangeStatus: 2, learningModeLabel: 'Online' }
    const { user } = renderUi(<LearningModeApprovalPage />)
    expect(screen.getByText(/has already been approved/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Back to Approval List/ }))
    expect(replaceMock).toHaveBeenCalledWith('/student/learning-mode-approval')
  })
})

const row = (n: number) => ({ studentGuid: `g${n}`, studentName: `Student ${n}`, studentNum: `N${n}` })
const setRows = (items: Record<string, unknown>[], totalCount = items.length) => { pendingQuery.data = { items, totalCount } }
const detailOf = (label: string) => screen.getByText(label, { selector: '.b-lbl' }).nextElementSibling?.textContent
async function openReview() {
  const r = renderUi(<LearningModeApprovalPage />)
  await r.user.click(screen.getByRole('button', { name: /Review/ }))
  return r
}

describe('the approval list', () => {
  it('searches after a pause, from page 1', async () => {
    setRows([row(1)], 25)
    const { user } = renderUi(<LearningModeApprovalPage />)
    expect(screen.getByText('25 pending')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(listCalls.at(-1)).toEqual(['', 2, 10])
    await user.type(screen.getByPlaceholderText(/^Search/), ' Kato ')
    expect(listCalls.at(-1)).toEqual(['', 2, 10])
    await waitFor(() => expect(listCalls.at(-1)).toEqual(['Kato', 1, 10]))
  })

  it('says when nobody matches, nothing is waiting, or the list failed', async () => {
    setRows([])
    const { user, rerender } = renderUi(<LearningModeApprovalPage />)
    expect(screen.getByText('Nothing to approve')).toBeInTheDocument()
    expect(screen.queryByText(/\d+ pending$/)).not.toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/^Search/), 'zz')
    expect(await screen.findByText('No matches')).toBeInTheDocument()
    pendingQuery.isError = true
    rerender(<LearningModeApprovalPage />)
    expect(screen.getByText(/Couldn't load pending requests/)).toBeInTheDocument()
  })

  it('steps back from a last page that was emptied', async () => {
    setRows([row(1)], 11)
    const { user, rerender } = renderUi(<LearningModeApprovalPage />)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    setRows([], 10)
    rerender(<LearningModeApprovalPage />)
    expect(listCalls.at(-1)).toEqual(['', 1, 10])
  })

  it('shows each request, with no page buttons for a single page', () => {
    setRows([
      { studentGuid: 'a', studentName: 'Kato Samuel', studentRegNo: 'R1', programCode: 'BIT', programName: 'Info Tech', semesterName: 'Sem 1', batchCode: 'B1', currentLearningModeLabel: 'Campus', requestedLearningModeLabel: 'Online', remarks: 'Job move' },
      { studentGuid: 'b', studentName: 'Prince', requestedLearningModeLabel: 'Blended' },
      { studentGuid: 'c', studentName: null },
    ])
    renderUi(<LearningModeApprovalPage />)
    for (const t of ['KS', 'P', '?', 'R1', 'BIT — Info Tech', 'Sem 1 · B1', 'Campus', 'Online', 'Job move']) expect(screen.getByText(t)).toBeInTheDocument()
    expect(screen.getAllByText('No remarks')).toHaveLength(2)
    expect(screen.getByLabelText('Current mode to Blended')).toHaveTextContent(/^Blended$/)
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
  })
})

describe('reviewing a request', () => {
  it('opens from anywhere on the row, and fills a missing programme from it', async () => {
    Object.assign(detailQuery.data as object, { programName: null, semesterName: null })
    const { user, rerender } = renderUi(<LearningModeApprovalPage />)
    await user.click(screen.getByText('Kato Samuel'))
    expect(['Student', 'Student No.', 'Programme', 'Semester', 'Requested Mode', 'Status'].map(detailOf))
      .toEqual(['Kato Samuel', 'ST1', 'BIT', 'Sem 1', 'Online', 'Applied — pending approval'])
    setRows([])
    rerender(<LearningModeApprovalPage />)
    expect(['Programme', 'Semester'].map(detailOf)).toEqual(['—', '—'])
  })

  it('says when the student has nothing awaiting approval', () => {
    searchParamsStr = 'studentGuid=s1'
    detailQuery.data = { studentGuid: 's1', studentName: 'Kato Samuel', learningModeChangeStatus: null }
    renderUi(<LearningModeApprovalPage />)
    expect(screen.getByText('Kato Samuel has no learning mode change awaiting approval.')).toBeInTheDocument()
  })

  it('says when there are no remarks and no document', async () => {
    Object.assign(detailQuery.data as object, { learningModeChangeRemarks: null, learningModeChangeDocumentUrl: null })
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
    rerender(<LearningModeApprovalPage />)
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
    rerender(<LearningModeApprovalPage />)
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

  it('says what will change, then returns to the list', async () => {
    const { user } = await openReview()
    expect(screen.getByText(/active learning mode for attendance, finance and exam eligibility/)).toHaveTextContent('Online')
    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(screen.getByText('Kato Samuel is now in Online.')).toBeInTheDocument()
    expect(screen.getByText('Awaiting Approval')).toBeInTheDocument()
  })
})
