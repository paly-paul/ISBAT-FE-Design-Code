// Terminate Student's own search and profile routes, and the search's paging.
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/client', async o => ({ ...(await o<typeof import('@/lib/api/client')>()), apiGet: vi.fn() }))

import { useSearchStudentsInfinite, useStudentProfile } from '@/hooks/finance/usePaymentConsole'
import { useLearningModeOptions } from '@/hooks/student/useLearningMode'
import { apiGet } from '@/lib/api/client'
import { getStudentProfile } from '@/lib/api/finance/paymentConsole'

const get = vi.mocked(apiGet)
beforeEach(() => { get.mockReset() })

it('loads the profile from the termination route, with the student when known', async () => {
  get.mockResolvedValue({})
  await getStudentProfile('a1', 's1', 'termination')
  await getStudentProfile('a1', null, 'termination')
  expect(get.mock.calls.map(c => c[0])).toEqual([
    '/api/v1/students/termination/student-profile/a1?studentGuid=s1',
    '/api/v1/students/termination/student-profile/a1',
  ])
})

it('searches only when enabled, then page by page until there are no more', async () => {
  get.mockImplementation(async (url: string) => ({ items: [{ applicationGuid: url }], totalCount: 2 }))
  const view = renderHook(({ on }) => useSearchStudentsInfinite('Ali', 1, on, 'termination'), { initialProps: { on: false }, wrapper: withQueryClient() })
  expect(get).not.toHaveBeenCalled()
  view.rerender({ on: true })
  await waitFor(() => expect(view.result.current.hasNextPage).toBe(true))
  await act(async () => { await view.result.current.fetchNextPage() })
  await waitFor(() => expect(view.result.current.hasNextPage).toBe(false))
  expect(get.mock.calls.map(c => new URL(c[0], 'http://x').searchParams.get('pageNumber'))).toEqual(['1', '2'])
})

it('loads a profile only once a student is chosen', async () => {
  get.mockResolvedValue({ applicationGuid: 'a1' })
  const view = renderHook(({ guid }: { guid: string | null }) => useStudentProfile(guid, true, null, 'termination'), { initialProps: { guid: null as string | null }, wrapper: withQueryClient() })
  expect(get).not.toHaveBeenCalled()
  view.rerender({ guid: 'a1' })
  await waitFor(() => expect(view.result.current.data).toEqual({ applicationGuid: 'a1' }))
})

it('loads the learning modes', async () => {
  get.mockResolvedValue([{ value: 1, label: 'Campus Mode' }])
  const view = renderHook(() => useLearningModeOptions(), { wrapper: withQueryClient() })
  await waitFor(() => expect(view.result.current.data).toHaveLength(1))
  expect(get).toHaveBeenCalledWith('/api/v1/students/learning-mode/options')
})
