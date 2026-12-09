// Refugee Status Approval page (/student/refugee-approval) integration tests.
import { screen } from '@testing-library/react'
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

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/users/useActionGuard', () => ({
  useActionGuard: () => (_action: string, fn: () => void) => fn(),
}))
vi.mock('@/hooks/config/useCountries', () => ({
  useCountryDropdown: () => ({ data: [{ countryGuid: 'cg1', countryName: 'South Sudan' }] }),
}))
vi.mock('@/hooks/student/useRefugee', () => ({
  usePendingRefugeeApprovals: () => pendingQuery,
  useRefugeeApprovalDetails: () => detailQuery,
  useApproveRefugeeStatus: () => approveMut,
}))
vi.mock('@/lib/documentViewer', () => ({
  downloadDocument: (...args: unknown[]) => downloadDocMock(...args),
  resolveDocumentPreview: vi.fn(async (url: string) => ({ kind: 'image', src: url, revoke: vi.fn() })),
}))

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
