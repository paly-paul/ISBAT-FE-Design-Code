// Passout Confirmation page (/student/passout-confirmation) integration tests.
import { screen } from '@testing-library/react'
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
