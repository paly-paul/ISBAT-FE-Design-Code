// Employee Master's Sex and Status header filters are run by the server
// (get-employees.md, 2027-01-02: `sex` 0/1/2 and `status` by name).
import { useSyncExternalStore } from 'react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { openFilter, params, show } from '../academic/core/helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiPostForm: vi.fn(), apiPutForm: vi.fn() }))
const url = vi.hoisted(() => ({ qs: '', subs: new Set<() => void>() }))
const go = (href: string) => act(() => { url.qs = href.split('?')[1] ?? ''; url.subs.forEach(f => f()) })
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', async () => {
  const { useMemo } = await import('react')
  return {
    useRouter: () => router, usePathname: () => '/employee/employee-master',
    useSearchParams: () => { const qs = useSyncExternalStore(f => { url.subs.add(f); return () => { url.subs.delete(f) } }, () => url.qs); return useMemo(() => new URLSearchParams(qs), [qs]) },
  }
})
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => ({ add: true, edit: true }) }))
import Page from '@/app/employee/employee-master/page'

const PERSON = { employeeGuid: 'e1', shortCode: 'AD/1', empName: 'ANN ONE', title: 'Ms.', surname: 'ONE', firstName: 'ANN', sex: 1, genderLabel: 'Female', isApproved: false, status: 4, statusName: 'Blocked' }
let items: object[] = []
const lists = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => /users\/employees\?/.test(u))
const last = () => params(lists().at(-1)!)
beforeEach(() => {
  vi.clearAllMocks(); url.qs = ''; items = [PERSON]
  router.push.mockImplementation(go); router.replace.mockImplementation(go)
  api.apiGet.mockImplementation(async (u: string) => /users\/employees\?/.test(u) ? { items, totalCount: items.length ? 25 : 0, pageNumber: 1, pageSize: 10 } : [])
})
// One value at a time, so the choices are radio buttons.
async function pickFilter(column: string, choice: string) {
  openFilter(column)
  fireEvent.click(await screen.findByRole('radio', { name: choice }))
  fireEvent.click(screen.getByRole('button', { name: 'OK' }))
}
const ready = () => screen.findByText('AD/1')

it('sends neither filter until one is picked', async () => {
  show(<Page />); await ready()
  for (const k of ['sex', 'status', 'isApproved']) expect(last()).not.toHaveProperty(k)
})

it.each([['Male', '0'], ['Female', '1'], ['Other', '2']])('Sex %s sends sex=%s', async (label, code) => {
  show(<Page />); await ready()
  await pickFilter('Sex', label)
  await waitFor(() => expect(last().sex).toBe(code))
})

it.each(['Active', 'Pending', 'Blocked', 'Locked'])('Status %s is sent by name', async status => {
  show(<Page />); await ready()
  await pickFilter('Status', status)
  await waitFor(() => expect(last().status).toBe(status))
  expect(last()).not.toHaveProperty('isApproved')
})

it('the two work together with the search, from page 1', async () => {
  url.qs = 'page=3&search=ann'
  show(<Page />); await ready()
  expect(last().pageNumber).toBe('3')
  await pickFilter('Sex', 'Male')
  await waitFor(() => expect(last().sex).toBe('0'))
  await ready()
  await pickFilter('Status', 'Blocked')
  await waitFor(() => expect(last()).toMatchObject({ sex: '0', status: 'Blocked', search: 'ann', pageNumber: '1' }))
})

it('ignores values in the link the server would reject', async () => {
  url.qs = 'sex=9&status=Deleted'
  show(<Page />); await ready()
  expect(last()).not.toHaveProperty('sex'); expect(last()).not.toHaveProperty('status')
})

it('nothing matches: Clear filters drops both', async () => {
  url.qs = 'sex=2&status=Locked'; items = []
  show(<Page />)
  const clear = await screen.findByRole('button', { name: /clear/i })
  expect(last()).toMatchObject({ sex: '2', status: 'Locked' })
  items = [PERSON]
  fireEvent.click(clear)
  await ready()
  expect(url.qs).not.toMatch(/sex|status/)
})
