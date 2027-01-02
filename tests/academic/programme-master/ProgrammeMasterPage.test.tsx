// Programme Master, the list and its read-only pop-ups: docs/academic-unit-tests/3-programme-master/PROGRAMME_MASTER_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getProgramMastersPage } from '@/lib/api/academic/programMaster'
import { getProgramCourseUnits } from '@/lib/api/academic/programCourseUnits'
import { ALL, fail, openFilter, params, rowAction, rowOf, show, wait } from '../core/helpers'
import { fullOf, lists, paged, prog } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiPostForm: vi.fn(), apiPutForm: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
import Page from '@/app/academic/programme-master/page'

let progs: ReturnType<typeof prog>[] = []
let full: object
const CUR = [{ courseUnitGuid: 'u1', courseUnitCode: 'CU1', courseUnitName: 'Unit 1', semesterGuid: 'x1', semName: 'Sem One', flag: 1 }, { courseUnitGuid: 'u2', courseUnitCode: 'CU2', courseUnitName: 'Unit 2', semesterGuid: 'x2', semName: 'Sem Two', flag: 1 }]
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url); if (o !== undefined) return o
    if (url.includes('/full-details')) return Promise.resolve(full)
    if (url.includes('/program-course-units/')) return Promise.resolve(CUR)
    if (url.includes('/program-master?')) return Promise.resolve(paged(progs, url))
    return Promise.resolve(lists(url) ?? null)
  })
}
const listUrls = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes('/program-master?'))
const last = () => params(listUrls().at(-1)!)
const box = () => screen.getByPlaceholderText('Search by code or name…')
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState(null, '')
  perms.value = { ...ALL }; full = fullOf(1); serve()
  progs = [prog(1), prog(2, { pgmStatus: false, noIa: true, programGroupName: undefined, facultyName: undefined })]
})
async function open() { const ui = show(<Page />); await screen.findByText('BIT1'); return ui }

describe('the list', () => {
  it('shows each programme', async () => {
    await open()
    expect(document.querySelector('.pg-title')).toHaveTextContent('Programme Master')
    expect(rowOf('BIT1')).toHaveTextContent(/BIT1Info Tech 1ComputingBachelor · 1yr \/ 2semScience.*NoActive/)
    expect(rowOf('BIT2')).toHaveTextContent(/BIT2Info Tech 2—Bachelor.*—.*No Internal AssessmentInactive/)
    expect(last()).toEqual({ page: '1', pageNumber: '1', pageSize: '10' })
  })
  it('a failure gives the reason and a Retry, not "No data yet"', async () => {
    serve(u => u.includes('/program-master?') ? fail('Service down') : undefined)
    const { user } = show(<Page />)
    expect(await screen.findByText("Couldn't load programmes")).toBeInTheDocument()
    expect(screen.getByText('Service down')).toBeInTheDocument()
    expect(screen.queryByText('No data yet')).toBeNull()
    expect(listUrls()).toHaveLength(1)
    serve(); await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('BIT1')).toBeInTheDocument()
  })
  it('search: two letters, one request once typing stops, from page 1', async () => {
    progs = Array.from({ length: 12 }, (_, i) => prog(i + 1))
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: /Next/ })); await screen.findByText('BIT11')
    await user.type(box(), 'b'); await wait(450)
    expect(listUrls().some(u => u.includes('search='))).toBe(false)
    await user.type(box(), 'it1')
    await waitFor(() => expect(last()).toMatchObject({ search: 'bit1', pageNumber: '1' }))
    expect(listUrls().filter(u => u.includes('search='))).toHaveLength(1)
  })
  it('a result opens View, and the search stays', async () => {
    const { user } = await open()
    await user.type(box(), 'bit')
    await user.click(await screen.findByRole('button', { name: /BIT1/ }))
    await screen.findByText('Course Unit Allocation')
    await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    expect(box()).toHaveValue('bit')
  })
  it.each([['Group', 'Business', 'programGroupGuid', 'g2'], ['Programme Level', 'Diploma', 'programLevelGuid', 'l2'], ['Faculty → Campus', 'ART — Arts', 'facultyGuid', 'f2'], ['Admission Status', 'Inactive', 'pgmStatus', 'false']])('filters by %s', async (col, choice, key, value) => {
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
  it('empty: "No data yet", or "No results found" with Clear filters', async () => {
    progs = []; const { user } = show(<Page />)
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
    await user.type(box(), 'zz')
    expect(await screen.findByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/i }))
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
    expect(box()).toHaveValue('')
  })
  it('the row menu follows the permissions, and never offers Delete', async () => {
    const { unmount } = await open()
    fireEvent.click(within(rowOf('BIT1')).getAllByRole('button')[0])
    for (const n of ['View', 'Edit', 'Curriculum', 'Specializations']) expect(await screen.findByRole('button', { name: n })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    unmount(); perms.value = { get: true }; await open()
    expect(screen.queryByRole('button', { name: /Add Programme/ })).toBeNull()
    fireEvent.click(within(rowOf('BIT1')).getAllByRole('button')[0])
    expect(await screen.findByRole('button', { name: 'Curriculum' })).toBeInTheDocument()
    for (const n of ['Edit', 'Specializations']) expect(screen.queryByRole('button', { name: n })).toBeNull()
  })
})

describe('View', () => {
  it('shows the details, units and fees, and opens Edit', async () => {
    const { user } = await open(); await rowAction('BIT1', 'View')
    await screen.findByText('Total Course Units')
    const modal = document.querySelector('.modal') as HTMLElement
    expect(modal).toHaveTextContent(/FacultyScienceCampusMainIntakeSpring 2026/)
    expect(modal).toHaveTextContent('2 semesters · 2 course units · 1 fee structure')
    await user.click(screen.getByRole('tab', { name: /Course Unit Allocation/ }))
    expect(modal).toHaveTextContent('CU1Unit 1CompulsorySpecializationAICU2Unit 2—Core—')
    await user.click(screen.getByRole('tab', { name: /Fee Structure/ }))
    expect(modal).toHaveTextContent('2 items · 150 UGX')
    await user.click(screen.getByRole('button', { name: /Edit Details/ }))
    await waitFor(() => expect(screen.getByPlaceholderText('e.g. BCA-2031')).toHaveValue('BIT1'))
  })
  it('says when there are no semesters or fees; no Edit without the permission', async () => {
    perms.value = { get: true }; full = fullOf(1, { semesters: [], programUnits: [], feeStructures: [], campusName: null })
    const { user } = await open(); await rowAction('BIT1', 'View')
    await screen.findByText('Total Course Units')
    expect(document.querySelector('.modal')).toHaveTextContent('Campus—')
    await user.click(screen.getByRole('tab', { name: /Course Unit Allocation/ }))
    expect(screen.getByText('No semesters have been set up for this programme.')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Fee Structure/ }))
    expect(screen.getByText('No fee structures have been configured for this programme.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Edit Details/ })).toBeNull()
  })
  it('says when it can’t load', async () => {
    serve(u => u.includes('/full-details') ? fail('x') : undefined)
    await open(); await rowAction('BIT1', 'View')
    expect(await screen.findByText("Couldn't Load Programme")).toBeInTheDocument()
  })
})

describe('Specializations and Curriculum', () => {
  it('lists the specializations, with proper symbols', async () => {
    full = fullOf(1, { streamNames: ['Networks', null] })
    await open(); await rowAction('BIT1', 'Specializations')
    expect(await screen.findByText('2 specializations')).toBeInTheDocument()
    const modal = document.querySelector('#specialization-modal') as HTMLElement
    expect([...modal.querySelectorAll('li')].map(l => l.textContent)).toEqual(['Networks', '—'])
  })
  it('none yet, or not loaded', async () => {
    full = fullOf(1, { streamGuids: [], streamNames: [] })
    const { unmount } = await open(); await rowAction('BIT1', 'Specializations')
    expect(await screen.findByText('No specializations yet')).toBeInTheDocument()
    expect(screen.getByText('Add them from Edit → Programme Details.')).toBeInTheDocument()
    unmount(); serve(u => u.includes('/full-details') ? fail('x') : undefined)
    await open(); await rowAction('BIT1', 'Specializations')
    expect(await screen.findByText("Couldn't load specializations")).toBeInTheDocument()
  })
  it('the curriculum is grouped by semester', async () => {
    await open(); await rowAction('BIT1', 'Curriculum')
    await screen.findByText('Sem One')
    expect(document.querySelector('#curriculum-modal')).toHaveTextContent('1 unitSem OneCU1Unit 11 unitSem TwoCU2Unit 2')
  })
  it('a curriculum that can’t load isn’t called empty', async () => {
    serve(u => u.includes('/program-course-units/') ? Promise.resolve([]) : undefined)
    const { unmount } = await open(); await rowAction('BIT1', 'Curriculum')
    expect(await screen.findByText('No course units assigned to this programme yet.')).toBeInTheDocument()
    unmount(); serve(u => u.includes('/program-course-units/') ? fail('It is down') : undefined)
    await open(); await rowAction('BIT1', 'Curriculum')
    expect(await screen.findByText('Couldn’t load the curriculum: It is down')).toBeInTheDocument()
    expect(screen.queryByText('No course units assigned to this programme yet.')).toBeNull()
  })
})

describe('requests', () => {
  it('sends only what is used, and copes with an empty answer', async () => {
    api.apiGet.mockResolvedValue(null)
    await expect(getProgramMastersPage(2, 10, ' a ', { pgmStatus: false })).resolves.toMatchObject({ items: [], totalCount: 0 })
    expect(params(api.apiGet.mock.calls[0][0])).toEqual({ page: '2', pageNumber: '2', pageSize: '10', search: 'a', pgmStatus: 'false' })
    await expect(getProgramCourseUnits('p1')).resolves.toEqual([])
  })
})
