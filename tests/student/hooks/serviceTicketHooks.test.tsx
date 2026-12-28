// useServiceTickets.ts with the app's own defaults (kept until invalidated).
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { withQueryClient } from '../../helpers/ui'

const api = vi.hoisted(() => ({ getTicketStatuses: vi.fn(), getServiceTicketQueue: vi.fn(), getServiceTicket: vi.fn(), updateServiceTicket: vi.fn() }))
vi.mock('@/lib/api/student/serviceTickets', () => api)
import { useServiceTicket, useServiceTicketQueue, useTicketStatuses, useUpdateServiceTicket } from '@/hooks/student/useServiceTickets'

let wrapper: ReturnType<typeof withQueryClient>
beforeEach(() => {
  vi.resetAllMocks()
  api.getTicketStatuses.mockResolvedValue([])
  api.getServiceTicketQueue.mockImplementation(async p => ({ items: [], totalCount: p.page, pageNumber: p.page, pageSize: 10 }))
  api.getServiceTicket.mockResolvedValue({ ticketGuid: 't1' })
  wrapper = withQueryClient(new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } } }))
})

// Opens the hook, waits for its data, and closes it again.
async function openOnce(fn: () => { isSuccess: boolean }) {
  const h = renderHook(fn, { wrapper })
  await waitFor(() => expect(h.result.current.isSuccess).toBe(true))
  await act(async () => {})
  h.unmount()
}

describe('useServiceTickets.ts', () => {
  it('keeps the statuses, but loads a ticket again each time it is opened', async () => {
    await openOnce(() => useTicketStatuses())
    await openOnce(() => useTicketStatuses())
    expect(api.getTicketStatuses).toHaveBeenCalledTimes(1)
    await openOnce(() => useServiceTicket('t1'))
    await openOnce(() => useServiceTicket('t1'))
    expect(api.getServiceTicket).toHaveBeenCalledTimes(2)
  })

  it('keeps the old rows until the next page arrives', async () => {
    const h = renderHook(({ page }) => useServiceTicketQueue({ page, pageSize: 10 }), { wrapper, initialProps: { page: 1 } })
    await waitFor(() => expect(h.result.current.data?.totalCount).toBe(1))
    h.rerender({ page: 2 })
    expect(h.result.current.data?.totalCount).toBe(1)
    await waitFor(() => expect(h.result.current.data?.totalCount).toBe(2))
  })

  it.each([true, false])('loads the list again after a save (worked: %s)', async ok => {
    if (ok) api.updateServiceTicket.mockResolvedValue({})
    else api.updateServiceTicket.mockRejectedValue(new Error('no'))
    const h = renderHook(() => ({ list: useServiceTicketQueue({ page: 1, pageSize: 10 }), save: useUpdateServiceTicket() }), { wrapper })
    await waitFor(() => expect(h.result.current.list.isSuccess).toBe(true))
    await act(async () => { await h.result.current.save.mutateAsync({ ticketGuid: 't1', payload: { serviceCategoryGuid: 'c', status: 'Open', responseText: '' } }).catch(() => {}) })
    await waitFor(() => expect(api.getServiceTicketQueue).toHaveBeenCalledTimes(2))
  })
})
