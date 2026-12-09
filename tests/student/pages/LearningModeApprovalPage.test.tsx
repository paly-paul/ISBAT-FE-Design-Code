// Learning Mode Approval page (/student/learning-mode-approval) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, renderUi } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const pendingQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const approveMut = fakeMutation<string, { studentName?: string; learningModeLabel?: string }>()
const downloadDocMock = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/users/useActionGuard', () => ({
  useActionGuard: () => (_action: string, fn: () => void) => fn(),
}))
vi.mock('@/hooks/student/useLearningMode', () => ({
  usePendingLearningModeApprovals: () => pendingQuery,
  useLearningModeApprovalDetail: () => detailQuery,
  useApproveLearningModeChange: () => approveMut,
}))
vi.mock('@/lib/documentViewer', () => ({
  downloadDocument: (...args: unknown[]) => downloadDocMock(...args),
  resolveDocumentPreview: vi.fn(async (url: string) => ({ kind: 'image', src: url, revoke: vi.fn() })),
}))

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
