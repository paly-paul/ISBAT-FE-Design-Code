// Communications hub page (/student/communications) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../../helpers/ui'

const pushMock = vi.fn()
const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/app/student/communications/_components/MailList', () => ({
  EMPTY_LIST_FILTERS: { status: '', search: '', from: '', to: '', page: 1 },
  MailList: ({ filters, onFiltersChange, onOpen, onCompose, canCompose }: { filters: { status: string; page: number }; onFiltersChange: (f: unknown) => void; onOpen: (id: string) => void; onCompose: () => void; canCompose: boolean }) => (
    <div data-testid="mail-list">
      <span>status:{filters.status || 'all'} page:{filters.page} canCompose:{String(canCompose)}</span>
      <button type="button" onClick={() => onOpen('job-42')}>Open Job</button>
      <button type="button" onClick={onCompose}>Trigger Compose</button>
      <button type="button" onClick={() => onFiltersChange({ status: 'Failed', search: 'fee', from: '', to: '', page: 2 })}>Change Filters</button>
    </div>
  ),
}))
vi.mock('@/app/student/communications/_components/MailDetail', () => ({
  MailDetail: ({ jobGuid, onBack }: { jobGuid: string; onBack: () => void }) => (
    <div data-testid="mail-detail">
      <span>job:{jobGuid}</span>
      <button type="button" onClick={onBack}>Back From Detail</button>
    </div>
  ),
}))
vi.mock('@/app/student/communications/_components/Compose', () => ({
  Compose: ({ onCancel, onSent, allowSend }: { onCancel: () => void; onSent: (n: number) => void; allowSend: boolean }) => (
    <div data-testid="mail-compose">
      <span>allowSend:{String(allowSend)}</span>
      <button type="button" onClick={onCancel}>Cancel Compose</button>
      <button type="button" onClick={() => onSent(150)}>Simulate Sent</button>
    </div>
  ),
}))

import CommunicationsPage from '@/app/student/communications/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { add: true, send: true }
})

describe('Communications page', () => {
  it('renders MailList with URL filters and routes to job detail or compose preserving filters', async () => {
    searchParamsStr = 'status=Completed&page=3'
    const { user, rerender } = renderUi(<CommunicationsPage />)
    expect(screen.getByTestId('mail-list')).toHaveTextContent('status:Completed page:3 canCompose:true')

    await user.click(screen.getByRole('button', { name: 'Change Filters' }))
    expect(replaceMock).toHaveBeenCalledWith('/student/communications?status=Failed&q=fee&page=2', { scroll: false })

    await user.click(screen.getByRole('button', { name: 'Open Job' }))
    expect(pushMock).toHaveBeenCalledWith('/student/communications?status=Completed&page=3&job=job-42', { scroll: false })

    await user.click(screen.getByRole('button', { name: 'Compose' }))
    expect(pushMock).toHaveBeenCalledWith('/student/communications?status=Completed&page=3&view=compose', { scroll: false })

    searchParamsStr = 'job=job-42'
    rerender(<CommunicationsPage />)
    expect(screen.getByTestId('mail-detail')).toHaveTextContent('job:job-42')
  })

  it('ignores an unknown status or page in the address, and goes back with the same filters', async () => {
    searchParamsStr = 'status=Nope&page=abc'
    const { user, rerender } = renderUi(<CommunicationsPage />)
    expect(screen.getByTestId('mail-list')).toHaveTextContent('status:all page:1')
    for (const [query, button] of [['job=j1', 'Back From Detail'], ['view=compose', 'Cancel Compose']]) {
      searchParamsStr = `status=Failed&q=fee&page=2&${query}`
      rerender(<CommunicationsPage />)
      await user.click(screen.getByRole('button', { name: button }))
      expect(pushMock).toHaveBeenLastCalledWith('/student/communications?status=Failed&q=fee&page=2', { scroll: false })
    }
    searchParamsStr = 'status=Failed&page=2&view=compose'
    rerender(<CommunicationsPage />)
    await user.click(screen.getByRole('button', { name: 'Simulate Sent' }))
    expect(pushMock).toHaveBeenLastCalledWith('/student/communications?status=Failed', { scroll: false })
  })

  it('guards Compose by add permission, passes send permission, and opens Email Queued popup on sent', async () => {
    searchParamsStr = 'view=compose'
    permissions = { add: false, send: false }
    const { user, rerender } = renderUi(<CommunicationsPage />)
    expect(screen.queryByTestId('mail-compose')).not.toBeInTheDocument()
    expect(screen.getByTestId('mail-list')).toHaveTextContent('canCompose:false')

    permissions = { add: true, send: true }
    rerender(<CommunicationsPage />)
    expect(screen.getByTestId('mail-compose')).toHaveTextContent('allowSend:true')
    await user.click(screen.getByRole('button', { name: 'Simulate Sent' }))
    expect(screen.getByText('Email Queued!')).toBeInTheDocument()
    expect(screen.getByText(/150 students/)).toBeInTheDocument()
  })
})
