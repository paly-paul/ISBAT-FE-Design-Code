// Terminate Student page (/student/terminate-student) integration tests.
import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

let permissions: Record<string, boolean> = {}
const searchQuery: Record<string, unknown> = {}
const profileQuery: Record<string, unknown> = {}
const reasonsQuery: Record<string, unknown> = {}
const terminateMut = fakeMutation()
const searchCalls: unknown[][] = []

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/finance/usePaymentConsole', () => ({
  useSearchStudentsInfinite: (...args: unknown[]) => {
    searchCalls.push(args)
    return searchQuery
  },
  useStudentProfile: () => profileQuery,
}))
vi.mock('@/hooks/student/useTerminationReasons', () => ({
  useTerminationReasonsDropdown: () => reasonsQuery,
}))
vi.mock('@/hooks/student/useStudentTermination', () => ({
  useTerminateStudent: () => terminateMut,
}))
vi.mock('@/components/StudentAvatar', () => ({
  StudentAvatar: ({ initials }: { initials: string }) => <div data-testid="stu-avatar">{initials}</div>,
}))

import TerminateStudentPage from '@/app/student/terminate-student/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchCalls.length = 0
  permissions = { execute: true }
  Object.assign(searchQuery, {
    data: {
      pages: [{
        items: [{ applicationGuid: 'app-1', studentGuid: 'stu-1', studentName: 'Tumukunde Alice', firstName: 'Alice', appRefNo: 'APP/001', phone: '0700', emailId: 'alice@x.com' }],
      }],
    },
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetching: false,
    isError: false,
  })
  Object.assign(profileQuery, {
    data: { applicationGuid: 'app-1', studentGuid: 'stu-1', firstName: 'Alice', lastName: 'Tumukunde', appRefNo: 'APP/001', programName: 'BIT', regStatusName: 'Registered' },
    isLoading: false,
    isError: false,
  })
  Object.assign(reasonsQuery, {
    data: [{ terminationReasonGuid: 'tr1', reasonName: 'Disciplinary' }],
    isLoading: false,
  })
  terminateMut.succeedWith(true)
})

describe('Terminate Student page', () => {
  it('searches students, loads profile, confirms termination, and marks student as already terminated', async () => {
    const { user } = renderUi(<TerminateStudentPage />)
    const searchBox = screen.getByPlaceholderText(/e\.g\. APP20222\/667/)
    await user.click(searchBox)
    await user.type(searchBox, 'Ali')
    await user.keyboard('{Enter}')

    fireEvent.mouseDown(screen.getByText('Tumukunde Alice'))
    expect(screen.getByText('Alice Tumukunde')).toBeInTheDocument()

    const terminateBtn = screen.getByRole('button', { name: /Terminate Student/ })
    expect(terminateBtn).toBeDisabled()

    await pickOptionFor(user, 'Termination Reason', 'Disciplinary')
    await user.type(screen.getByPlaceholderText(/Reason detail/), 'Expelled by board')
    await user.click(terminateBtn)
    expect(screen.getByText('Confirm Termination')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Confirm & Terminate/ }))
    expect(terminateMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 'stu-1', input: { terminationReasonGuid: 'tr1', remarks: 'Expelled by board' } },
      expect.any(Object),
    )
    expect(screen.getByText('Student Terminated')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Continue/i }))
    expect(screen.getByText(/This student has already been terminated/)).toBeInTheDocument()
  })

  it('warns when an application has no linked student record', async () => {
    profileQuery.data = { applicationGuid: 'app-2', studentGuid: null, firstName: 'John', lastName: 'Doe', appRefNo: 'APP/002' }
    searchQuery.data = { pages: [{ items: [{ applicationGuid: 'app-2', studentGuid: null, studentName: 'John Doe', firstName: 'John', appRefNo: 'APP/002' }] }] }
    const { user } = renderUi(<TerminateStudentPage />)
    await user.click(screen.getByPlaceholderText(/e\.g\. APP20222\/667/))
    fireEvent.mouseDown(screen.getByText('John Doe'))
    expect(screen.getByText('No linked student record')).toBeInTheDocument()
  })
})
