// Programme Approval: docs/academic-unit-tests/3-programme-master/PROGRAMME_APPROVAL_UNIT_TESTS.md
import { fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCreateProgramMasterStep1, useProgramMastersPaged } from '@/hooks/academic/useProgramMaster'
import { getProgramApprovals, updateProgramApproval } from '@/lib/api/academic/programApproval'
import { ALL, appClient, fail, openFilter, params, rowAction, rowOf, show, wait } from '../core/helpers'
import { fullOf, lists, paged, prog } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiPostForm: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
import Page from '@/app/academic/programme-approval/page'

let progs: ReturnType<typeof prog>[] = []
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url); if (o !== undefined) return o
    if (url.includes('/not-approved?')) return Promise.resolve(paged(progs, url))
    if (url.includes('/full-details')) return Promise.resolve(fullOf(1))
    return Promise.resolve(lists(url) ?? null)
  })
}
const listUrls = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes('/not-approved?'))
const last = () => params(listUrls().at(-1)!)
const box = () => screen.getByPlaceholderText('Search by code or name…')
const dialog = () => document.querySelector('.perm-delete-card') as HTMLElement
const press = (name: string | RegExp) => fireEvent.click(within(dialog()).getByRole('button', { name }))
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState(null, '')
  perms.value = { ...ALL, approve: true }; serve()
  progs = [prog(1), prog(2, { dateAcc: null, programGroupName: null, facultyName: null })]
  api.apiPut.mockImplementation((_u: string, b: { programGuid: string }) => { progs = progs.filter(p => p.programGuid !== b.programGuid); return Promise.resolve(true) })
  api.apiDelete.mockImplementation((u: string) => { progs = progs.filter(p => !u.includes(`/${p.programGuid}/`)); return Promise.resolve(true) })
})
async function open() { const ui = show(<Page />); await screen.findByText('BIT1'); return ui }

describe('the list', () => {
  it('shows each one, newest accreditation first', async () => {
    progs = [prog(2, { dateAcc: null, programGroupName: null, facultyName: null }), prog(1), prog(3, { dateAcc: '2026-05-01T00:00:00' })]
    await open()
    expect(document.querySelector('.pg-title')).toHaveTextContent('Programme Approval')
    expect(screen.getByText('Approve or delete pending programmes')).toBeInTheDocument()
    expect([...document.querySelectorAll('tbody tr')].map(r => r.textContent!.match(/BIT\d/)![0])).toEqual(['BIT3', 'BIT1', 'BIT2'])
    expect(rowOf('BIT1')).toHaveTextContent(/ComputingBachelor · 1yr \/ 2semScience/)
    expect(rowOf('BIT2')).toHaveTextContent(/Info Tech 2—Bachelor · 1yr \/ 2sem——No/)
    expect(last()).toEqual({ pageNumber: '1', pageSize: '10' })
  })
  it('a failure gives the reason and a Retry, not "No data yet"', async () => {
    serve(u => u.includes('/not-approved?') ? fail('Service down') : undefined)
    const { user } = show(<Page />)
    expect(await screen.findByText("Couldn't load pending programmes")).toBeInTheDocument()
    expect(screen.getByText('Service down')).toBeInTheDocument()
    expect(screen.queryByText('No data yet')).toBeNull()
    serve(); await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('BIT1')).toBeInTheDocument()
  })
  it('search: two letters, one request; a result opens View without Edit', async () => {
    const { user } = await open()
    await user.type(box(), 'b'); await wait(450); expect(listUrls()).toHaveLength(1)
    await user.type(box(), 'it')
    await waitFor(() => expect(last()).toMatchObject({ search: 'bit', pageNumber: '1' }))
    expect(listUrls()).toHaveLength(2)
    await user.click(await screen.findByRole('button', { name: /BIT1/ }))
    await screen.findByText('Total Course Units')
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull()
  })
  it.each([['Group', 'Business', 'programGroupGuid', 'g2'], ['Programme Level', 'Diploma', 'programLevelGuid', 'l2']])('filters by %s', async (col, choice, key, value) => {
    await open(); openFilter(col)
    fireEvent.click(await screen.findByRole('radio', { name: choice })); fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(last()).toMatchObject({ [key]: value, pageNumber: '1' }))
  })
  it('a picked Programme Level narrows Group to its groups, and clears the picked Group', async () => {
    serve(u => u.includes('/program-groups?') ? Promise.resolve({ items: [{ programGroupGuid: 'g3', groupCode: 'DIT', groupName: 'Diploma IT', programLevelGuid: 'l2', programLevelName: 'Diploma' }], totalCount: 1 }) : undefined)
    await open()
    const choose = async (col: string, choice: string) => { openFilter(col); fireEvent.click(await screen.findByRole('radio', { name: choice })); fireEvent.click(screen.getByRole('button', { name: 'OK' })) }
    await choose('Group', 'Business')
    await waitFor(() => expect(last()).toMatchObject({ programGroupGuid: 'g2' }))
    await choose('Programme Level', 'Diploma')
    await waitFor(() => expect(last()).toMatchObject({ programLevelGuid: 'l2' }))
    expect(last()).not.toHaveProperty('programGroupGuid')
    openFilter('Group')
    expect(await screen.findByRole('radio', { name: 'Diploma IT' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Business' })).toBeNull()
    expect(api.apiGet.mock.calls.some(c => /\/program-groups\?.*programLevelGuid=l2/.test(c[0] as string))).toBe(true)
  })
  it('nothing waiting: "No data yet", or "No results found" with Clear filters', async () => {
    progs = []; const { user } = show(<Page />)
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
    await user.type(box(), 'zz')
    expect(await screen.findByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/i }))
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
  })
  it('follows the permissions', async () => {
    perms.value = { get: true }; await open()
    fireEvent.click(within(rowOf('BIT1')).getAllByRole('button')[0])
    await screen.findByRole('button', { name: 'View' })
    for (const n of ['Approve', 'Delete']) expect(screen.queryByRole('button', { name: n })).toBeNull()
  })
  it('a programme added in Programme Master is there on coming back', async () => {
    const client = appClient()
    const first = show(<Page />, client); await screen.findByText('BIT1'); first.unmount()
    const { result } = renderHook(() => useCreateProgramMasterStep1(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
    api.apiPostForm.mockResolvedValue(prog(9)); progs = [prog(9), ...progs]
    await result.current.mutateAsync({ streamGuids: [] } as never)
    show(<Page />, client)
    expect(await screen.findByText('BIT9')).toBeInTheDocument()
  })
})

describe('Approve and Delete', () => {
  it('Approve asks first, then the programme leaves the list', async () => {
    await open(); await rowAction('BIT1', 'Approve')
    expect(dialog()).toHaveTextContent('Approve Info Tech 1?')
    press('Cancel'); expect(api.apiPut).not.toHaveBeenCalled()
    await rowAction('BIT1', 'Approve')
    let done!: () => void
    api.apiPut.mockImplementationOnce(() => new Promise(r => { done = () => { progs = progs.slice(1); r(true) } }))
    press('Approve')
    expect(await screen.findByRole('button', { name: /Approving…/ })).toBeDisabled()
    done()
    expect(await screen.findByText('Programme Approved!')).toBeInTheDocument()
    expect(screen.getByText('Info Tech 1 has been approved successfully.')).toBeInTheDocument()
    expect(api.apiPut).toHaveBeenCalledWith('/api/v1/academic/program-approval', { programGuid: 'p1', isApproved: true })
    await waitFor(() => expect(screen.queryByText('BIT1')).toBeNull())
  })
  it('a refused approval keeps it', async () => {
    api.apiPut.mockRejectedValueOnce(new Error('Not found'))
    await open(); await rowAction('BIT1', 'Approve'); press('Approve')
    expect(await screen.findByText("Couldn't Approve Programme")).toBeInTheDocument()
    expect(screen.getByText('Not found')).toBeInTheDocument()
    expect(screen.getByText('BIT1')).toBeInTheDocument()
  })
  it('Delete asks first; a refusal keeps the row', async () => {
    await open(); await rowAction('BIT1', 'Delete')
    expect(dialog()).toHaveTextContent(/Delete Info Tech 1\?.*all its course units and fee structures/)
    press('Cancel'); expect(api.apiDelete).not.toHaveBeenCalled()
    api.apiDelete.mockRejectedValueOnce(new Error('It is in use'))
    await rowAction('BIT1', 'Delete'); press('Delete')
    expect(await screen.findByText('It is in use')).toBeInTheDocument()
    press('Delete')
    expect(await screen.findByText('Programme deleted successfully')).toBeInTheDocument()
    expect(api.apiDelete).toHaveBeenLastCalledWith('/api/v1/academic/program-master/p1/delete-complete')
    await waitFor(() => expect(screen.queryByText('BIT1')).toBeNull())
  })
  it('approving the only one on the last page goes back a page', async () => {
    progs = Array.from({ length: 11 }, (_, i) => prog(i + 1))
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: /Next/ })); await screen.findByText('BIT11')
    await rowAction('BIT11', 'Approve'); press('Approve')
    expect(await screen.findByText('BIT1')).toBeInTheDocument()
  })
})

describe('data loading', () => {
  it('approving refreshes the Programme Master list too', async () => {
    const client = appClient()
    const Both = () => { useProgramMastersPaged(1, 10, ''); return <Page /> }
    show(<Both />, client); await screen.findByText('BIT1')
    const asked = () => api.apiGet.mock.calls.filter(c => (c[0] as string).includes('/program-master?')).length
    expect(asked()).toBe(1)
    await rowAction('BIT1', 'Approve'); press('Approve')
    await waitFor(() => expect(asked()).toBe(2))
  })
})

describe('requests', () => {
  it('copes with an empty answer and passes errors on', async () => {
    api.apiGet.mockResolvedValue(null)
    await expect(getProgramApprovals(2, 10, 'a', 'l1', 'g1')).resolves.toMatchObject({ items: [], totalCount: 0 })
    expect(params(api.apiGet.mock.calls[0][0])).toEqual({ pageNumber: '2', pageSize: '10', search: 'a', programLevelGuid: 'l1', programGroupGuid: 'g1' })
    api.apiPut.mockReturnValueOnce(fail('no'))
    await expect(updateProgramApproval('p1', true)).rejects.toThrow('no')
  })
})
