// Service Tickets page (/student/service-tickets) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const queueQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const queueCalls: unknown[] = []
const updateMut = fakeMutation()

vi.mock('@/hooks/student/useServiceCategories', () => ({
  useServiceCategoryDropdown: () => ({
    data: [{ serviceCategoryGuid: 'cat1', categoryName: 'Transcripts' }, { serviceCategoryGuid: 'cat2', categoryName: 'Finance' }],
    isLoading: false,
  }),
}))
vi.mock('@/hooks/student/useServiceTickets', () => ({
  useTicketStatuses: () => ({
    data: [{ value: 1, name: 'Open' }, { value: 2, name: 'InProgress' }, { value: 3, name: 'Closed' }],
    isLoading: false,
  }),
  useServiceTicketQueue: (params: unknown) => {
    queueCalls.push(params)
    return queueQuery
  },
  useServiceTicket: () => detailQuery,
  useUpdateServiceTicket: () => updateMut,
}))

import ServiceTicketsPage from '@/app/student/service-tickets/page'

beforeEach(() => {
  vi.clearAllMocks()
  queueCalls.length = 0
  Object.assign(queueQuery, {
    data: {
      totalCount: 1,
      items: [{ ticketGuid: 'tk1', ticketCode: 'TK-101', studentName: 'Kato', studentRegNo: '2026001', categoryName: 'Transcripts', ticketDate: '2026-09-10T09:00:00Z', statusName: 'Open' }],
    },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    dataUpdatedAt: 0,
    refetch: vi.fn(),
  })
  Object.assign(detailQuery, {
    data: {
      ticketGuid: 'tk1',
      ticketCode: 'TK-101',
      studentName: 'Kato',
      studentRegNo: '2026001',
      serviceCategoryGuid: 'cat1',
      categoryName: 'Transcripts',
      status: 1,
      statusName: 'Open',
      serviceText: 'Need official transcript',
      responseText: '',
      ticketDate: '2026-09-10T09:00:00Z',
      closedDate: null,
    },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  })
  updateMut.succeedWith({})
})

describe('Service Tickets page', () => {
  it('filters queue by Status and Category, triages a ticket in panel, and saves notification update', async () => {
    const { user } = renderUi(<ServiceTicketsPage />)
    expect(screen.getByText('TK-101')).toBeInTheDocument()

    await pickOptionFor(user, 'Status', 'In Progress')
    expect(queueCalls.at(-1)).toMatchObject({ status: 2, page: 1 })

    await user.click(screen.getByRole('button', { name: /Clear/ }))
    expect(queueCalls.at(-1)).toMatchObject({ status: undefined, categoryGuid: undefined })

    await user.click(screen.getByRole('button', { name: /Open/ }))
    expect(screen.getByText('Need official transcript')).toBeInTheDocument()
    const saveBtn = screen.getByRole('button', { name: /Save & Notify/ })
    expect(saveBtn).toBeDisabled()

    await user.type(screen.getByPlaceholderText('Write a response to the student…'), 'Ready for pickup')
    expect(saveBtn).toBeEnabled()
    await user.click(saveBtn)
    expect(updateMut.mutate).toHaveBeenCalledWith(
      { ticketGuid: 'tk1', payload: { serviceCategoryGuid: 'cat1', status: 'Open', responseText: 'Ready for pickup' } },
      expect.any(Object),
    )
    expect(screen.getByText('Ticket Updated!')).toBeInTheDocument()
  })

  it('handles stale 404 detail errors by closing panel and refreshing queue', async () => {
    detailQuery.isError = true
    detailQuery.data = undefined
    detailQuery.error = { code: 'not_found', message: 'Ticket removed' }
    queueQuery.data = { totalCount: 1, items: [{ ticketGuid: 'tk1', ticketCode: 'TK-101', studentName: 'Kato', studentRegNo: '2026001', categoryName: 'Transcripts', ticketDate: '2026-09-10', statusName: 'Open' }] }
    const { user } = renderUi(<ServiceTicketsPage />)
    await user.click(screen.getByRole('button', { name: /Open/ }))
    expect(screen.getByText('Ticket Not Found')).toBeInTheDocument()
    expect(queueQuery.refetch).toHaveBeenCalled()
  })
})
