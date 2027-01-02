// useProgramDropdown with a campus: the options of a Programme filter that
// follows a Campus filter (Enquiry List, Vetting, the two Followup pages).
import { renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { withQueryClient } from '../../helpers/ui'

const apiGet = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), apiGet }))
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'

it('asks for the campus’s programmes, and never shows another campus’s while loading', async () => {
  apiGet.mockImplementation((url: string) => url.includes('campusGuid=c2')
    ? new Promise(() => {})
    : Promise.resolve([{ programGuid: url.includes('c1') ? 'p-c1' : 'p-all', programCode: 'X', programName: 'X' }]))
  const { result, rerender } = renderHook(({ campus }) => useProgramDropdown(undefined, true, campus), { wrapper: withQueryClient(), initialProps: { campus: '' } })
  await waitFor(() => expect(result.current.data?.[0].programGuid).toBe('p-all'))
  expect(apiGet).toHaveBeenLastCalledWith('/api/v1/academic/program-master/dropdown')
  rerender({ campus: 'c1' })
  await waitFor(() => expect(result.current.data?.[0].programGuid).toBe('p-c1'))
  expect(apiGet).toHaveBeenLastCalledWith('/api/v1/academic/program-master/dropdown?campusGuid=c1')
  rerender({ campus: 'c2' })
  expect(result.current.data).toBeUndefined()
  expect(result.current.isLoading).toBe(true)
})
