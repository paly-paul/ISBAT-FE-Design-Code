// Course Allocation: docs/academic-unit-tests/2-course-unit-master/COURSE_ALLOCATION_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { deleteProgramPlanning, getProgramPlannings } from '@/lib/api/academic/programPlanning'
import { fieldOf, pickOptionFor, shownIn } from '../../helpers/ui'
import { ALL, fail, params, pickFilter, rowAction, rowOf, show } from '../core/helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
import Page from '@/app/academic/course-allocation/page'

const row = (n: number, more: object = {}) => ({ programPlanGuid: `a${n}`, lecturerGuid: 'e1', employeeName: `Lecturer ${n}`, unitGuid: `u${n}`, courseUnitCode: `BIT${n}`, courseUnitName: 'Programming', load: 5 as number | null, schoolGuid: 's1', facultyCode: 'SOC', facultyName: 'Computing', intakeGuid: 'i1', intakeCode: 20261, description: 'Spring 2026', term: 1 as number | null, ...more })
let rows: ReturnType<typeof row>[] = []
let free: object[] = []
const freeUnit = (n: number, more: object = {}) => ({ courseUnitGuid: `f${n}`, courseUnitCode: `CS${n}`, courseUnitName: `Free ${n}`, courseUnitRepetitionName: null, ...more })
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url); if (o !== undefined) return o
    if (url.includes('/course-unit-dropdown?')) return Promise.resolve({ items: free, totalCount: free.length })
    if (url.includes('/program-plannings?')) { const p = Number(params(url).page); return Promise.resolve({ items: rows.slice((p - 1) * 10, p * 10), totalCount: rows.length }) }
    if (url.includes('/intakes/dropdown')) return Promise.resolve([{ intakeGuid: 'i1', intakeCode: 20261, description: 'Spring 2026' }, { intakeGuid: 'i2', intakeCode: 20262, description: 'Fall 2026' }])
    if (url.includes('/employees/dropdown')) return Promise.resolve([{ employeeGuid: 'e1', displayName: 'A. Tutor' }, { employeeGuid: 'e2', displayName: 'B. Tutor' }])
    if (/facult/i.test(url)) return Promise.resolve([{ facultyGuid: 's1', facultyCode: 'SOC', facultyName: 'Computing' }])
    if (url.includes('/courseunits/dropdown')) return Promise.resolve([{ courseUnitGuid: 'u1', courseUnitCode: 'BIT1', courseUnitName: 'Programming' }])
    return Promise.resolve(null)
  })
}
const urls = (part: string) => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes(part))
const listUrls = () => urls('/program-plannings?')
const last = () => params(listUrls().at(-1)!)
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState(null, '')
  perms.value = { ...ALL }; rows = [row(1), row(2, { term: 3, load: null })]
  free = [freeUnit(1), freeUnit(2, { courseUnitRepetitionName: 'Rep A' }), freeUnit(3, { courseUnitCode: null, courseUnitName: null })]; serve()
  api.apiPost.mockResolvedValue([]); api.apiPut.mockResolvedValue(true)
  api.apiDelete.mockImplementation((u: string) => { rows = rows.filter(r => !u.endsWith(r.programPlanGuid)); return Promise.resolve(true) })
})
type User = Awaited<ReturnType<typeof open>>['user']
async function open() { const ui = show(<Page />); await screen.findByText('Lecturer 1'); return ui }
async function openForm() { const ui = await open(); await ui.user.click(screen.getByRole('button', { name: /Allocate Lecturer/ })); return ui }
const unitField = () => screen.getByText('Course Units').closest('.fg') as HTMLElement
const allocate = () => fireEvent.click(screen.getByRole('button', { name: /^Allocate( \d+ Units)?$/ }))
async function pickWho(user: User) {
  await pickOptionFor(user, 'Academic Session', 'Spring 2026 (20261)')
  await pickOptionFor(user, 'School / Faculty', 'SOC — Computing')
  await pickOptionFor(user, 'Lecturer Name', 'A. Tutor')
}
async function pickUnits(user: User, ...labels: string[]) {
  await user.click(within(unitField()).getAllByRole('button')[0])
  for (const l of labels) await user.click(await screen.findByText(l))
  fireEvent.mouseDown(document.body)
}
const unitRow = (code: string) => screen.getByLabelText(`Remove ${code}`).closest('.cau-row') as HTMLElement
const loadOf = (code: string, v: string) => fireEvent.change(screen.getByLabelText(`Teaching load for ${code}`), { target: { value: v } })

describe('the list', () => {
  it('shows each allocation', async () => {
    await open()
    expect(screen.getByText('Allocated List')).toBeInTheDocument()
    expect(rowOf('Lecturer 1')).toHaveTextContent('Lecturer 1BIT1 — ProgrammingSOCSpring 2026 (20261)Term 15')
    expect(rowOf('Lecturer 2')).toHaveTextContent('Both—')
    expect(last()).toEqual({ page: '1', pageSize: '10' })
  })
  it('a failure gives the reason and a Retry, not "No data yet"', async () => {
    serve(u => u.includes('/program-plannings?') ? fail('Service down') : undefined)
    const { user } = show(<Page />)
    expect(await screen.findByText("Couldn't load allocations")).toBeInTheDocument()
    expect(screen.getByText('Service down')).toBeInTheDocument()
    expect(screen.queryByText('No data yet')).toBeNull()
    serve()
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('Lecturer 1')).toBeInTheDocument()
  })
  it('one search request once typing stops', async () => {
    const { user } = await open()
    await user.type(screen.getByLabelText('Search allocations'), 'bit101')
    await waitFor(() => expect(last()).toMatchObject({ search: 'bit101', page: '1' }))
    expect(listUrls()).toHaveLength(2)
  })
  it.each([['Lecturer', 'B. Tutor', 'lecturerGuids', 'e2'], ['Course Unit', 'BIT1 — Programming', 'unitGuids', 'u1'], ['School', 'SOC — Computing', 'schoolGuids', 's1'], ['Session', 'Fall 2026 (20262)', 'intakeGuids', 'i2']])('filters by %s', async (col, choice, key, value) => {
    await open()
    await pickFilter(col, choice)
    await waitFor(() => expect(last()).toMatchObject({ [key]: value, page: '1' }))
  })
  it('nothing matches: Clear filters', async () => {
    const { user } = await open()
    rows = []
    await user.type(screen.getByLabelText('Search allocations'), 'zz')
    expect(await screen.findByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/i }))
    expect(screen.getByLabelText('Search allocations')).toHaveValue('')
  })
  it('follows the permissions', async () => {
    perms.value = { get: true }
    await open()
    expect(screen.queryByRole('button', { name: /Allocate Lecturer/ })).toBeNull()
    await rowAction('Lecturer 1', 'View')
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
  it('Delete asks first; a refusal keeps the row', async () => {
    const { user } = await open()
    await rowAction('Lecturer 1', 'Delete'); await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.apiDelete).not.toHaveBeenCalled()
    api.apiDelete.mockRejectedValueOnce(new Error('Still in use'))
    await rowAction('Lecturer 1', 'Delete'); await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Still in use')).toBeInTheDocument()
    expect(screen.getByText('Lecturer 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Allocation removed')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Lecturer 1')).toBeNull())
  })
  it('deleting the only one on the last page goes back a page', async () => {
    rows = Array.from({ length: 11 }, (_, i) => row(i + 1))
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('Lecturer 11')
    await rowAction('Lecturer 11', 'Delete'); await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Lecturer 1')).toBeInTheDocument()
  })
})

describe('Allocate Lecturer', () => {
  it('needs everything, and a session and lecturer before the units', async () => {
    await openForm()
    expect(screen.getByText('Choose a session and lecturer first')).toBeInTheDocument()
    allocate()
    for (const m of ['Academic Session is required', 'Lecturer Name is required', 'School / Faculty is required', 'Select at least one course unit']) expect(screen.getByText(m)).toBeInTheDocument()
    expect(urls('/course-unit-dropdown')).toHaveLength(0)
  })
  it.each([['Academic Session', '/intakes/dropdown', 'academic sessions'], ['School / Faculty', 'facult', 'schools'], ['Lecturer Name', '/employees/dropdown', 'lecturers']])('says when the %s list can’t be loaded', async (label, part, what) => {
    serve(u => u.toLowerCase().includes(part) ? fail('It is down') : undefined)
    await openForm()
    expect(await within(fieldOf(label)).findByText(`Couldn’t load ${what}: It is down`)).toBeInTheDocument()
  })
  it('says when the units can’t be loaded', async () => {
    serve(u => u.includes('/course-unit-dropdown') ? fail('Units are down') : undefined)
    const { user } = await openForm(); await pickWho(user)
    expect(await screen.findByText('Units are down')).toBeInTheDocument()
  })
  it('allocates several units, each with its own term and load', async () => {
    const { user } = await openForm(); await pickWho(user)
    await user.click(within(unitField()).getAllByRole('button')[0])
    expect(await screen.findByText('— — Course unit')).toBeInTheDocument()
    await user.click(within(unitField()).getAllByRole('button')[0])
    await pickUnits(user, 'CS1 — Free 1', 'CS2 — Free 2 (Rep A)')
    expect(params(urls('/course-unit-dropdown').at(-1)!)).toEqual({ lecturerGuid: 'e1', intakeGuid: 'i1', page: '1', pageSize: '20' })
    allocate()
    expect(screen.getAllByText('Required')).toHaveLength(2)
    await user.click(within(unitRow('CS1')).getAllByRole('button')[0])
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Term 2'))
    await pickOptionFor(user, 'Default Term', 'Term 1')
    loadOf('CS1', '0'); allocate()
    expect(screen.getByText('Must be at least 1')).toBeInTheDocument()
    loadOf('CS1', '5a'); allocate()
    expect(await screen.findByText('Course Units Allocated!')).toBeInTheDocument()
    expect(screen.getByText('A. Tutor has been allocated to 2 course units.')).toBeInTheDocument()
    expect(api.apiPost).toHaveBeenCalledTimes(1)
    expect(api.apiPost).toHaveBeenCalledWith('/api/v1/academic/program-plannings', { lecturerGuid: 'e1', schoolGuid: 's1', intakeGuid: 'i1', units: [{ unitGuid: 'f1', load: 5, term: 2 }, { unitGuid: 'f2', load: null, term: 1 }] })
    await waitFor(() => expect(listUrls().length).toBeGreaterThan(1))
    // the next one starts with the session, term and school kept
    await user.click(within(document.querySelector('.modal') as HTMLElement).getAllByRole('button').at(-1)!)
    await user.click(screen.getByRole('button', { name: /Allocate Lecturer/ }))
    expect([shownIn('Academic Session'), shownIn('Default Term'), shownIn('School / Faculty')]).toEqual(['Spring 2026 (20261)', 'Term 1', 'SOC — Computing'])
    expect(shownIn('Lecturer Name')).toBe('— Select Lecturer —')
    expect(screen.queryByLabelText('Remove CS1')).toBeNull()
  })
  it('a unit can be removed; another lecturer clears them all', async () => {
    const { user } = await openForm(); await pickWho(user)
    await pickUnits(user, 'CS1 — Free 1', 'CS2 — Free 2 (Rep A)')
    await user.click(screen.getByLabelText('Remove CS1'))
    expect(screen.queryByLabelText('Remove CS1')).toBeNull()
    await pickOptionFor(user, 'Lecturer Name', 'B. Tutor')
    expect(screen.queryByLabelText('Remove CS2')).toBeNull()
  })
  it('at most 50 units', async () => {
    free = Array.from({ length: 51 }, (_, i) => freeUnit(i + 1))
    const { user } = await openForm(); await pickWho(user)
    await user.click(within(unitField()).getAllByRole('button')[0])
    await screen.findByText('CS51 — Free 51')
    for (let i = 1; i <= 51; i++) fireEvent.click(screen.getByText(`CS${i} — Free ${i}`))
    fireEvent.mouseDown(document.body)
    allocate()
    expect(screen.getByText('Select at most 50 course units (now 51)')).toBeInTheDocument()
    expect(api.apiPost).not.toHaveBeenCalled()
  }, 20000)
  it('one unit: clash, failure, then saved', async () => {
    const { user } = await openForm(); await pickWho(user)
    await pickOptionFor(user, 'Default Term', 'Term 1'); await pickUnits(user, 'CS1 — Free 1')
    api.apiPost.mockRejectedValueOnce(new AuthError('conflict', 'Already has CS1.')); allocate()
    expect(await within(unitField()).findByText('Already has CS1.')).toBeInTheDocument()
    api.apiPost.mockRejectedValueOnce(new Error('Server is down')); allocate()
    expect(await screen.findByText("Couldn't Allocate Course Unit")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/i }))
    let done!: (v: unknown) => void
    api.apiPost.mockReturnValueOnce(new Promise(r => { done = r })); allocate()
    expect(await screen.findByRole('button', { name: 'Allocating…' })).toBeDisabled()
    done([])
    expect(await screen.findByText('Course Unit Allocated!')).toBeInTheDocument()
    expect(screen.getByText('A. Tutor has been allocated to CS1 — Free 1.')).toBeInTheDocument()
  })
  it('asks before closing with changes', async () => {
    const { user } = await openForm()
    await pickOptionFor(user, 'Default Term', 'Term 1')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText(/Discard changes/i)).toBeInTheDocument()
  })
})

describe('Edit and View', () => {
  const loadBox = () => screen.getByPlaceholderText('e.g. 5')
  const update = () => fireEvent.click(screen.getByRole('button', { name: 'Update Allocation' }))
  it('Edit opens with the saved details and saves them', async () => {
    await open(); await rowAction('Lecturer 1', 'Edit')
    expect([shownIn('Academic Session'), shownIn('Term'), shownIn('School / Faculty')]).toEqual(['Spring 2026 (20261)', 'Term 1', 'SOC — Computing'])
    expect(loadBox()).toHaveValue('5')
    fireEvent.change(loadBox(), { target: { value: '0' } }); update()
    expect(screen.getByText('Teaching Load must be at least 1')).toBeInTheDocument()
    fireEvent.change(loadBox(), { target: { value: '7' } })
    api.apiPut.mockRejectedValueOnce(new AuthError('conflict', 'x')); update()
    expect(await screen.findByText('This lecturer is already allocated to this course unit for this academic session.')).toBeInTheDocument()
    update()
    expect(await screen.findByText('Allocation Updated!')).toBeInTheDocument()
    expect(api.apiPut).toHaveBeenLastCalledWith('/api/v1/academic/program-plannings/a1', { lecturerGuid: 'e1', unitGuid: 'u1', load: 7, schoolGuid: 's1', intakeGuid: 'i1', term: 1 })
  })
  it('"Both" must be given a term; the unit can’t be left out', async () => {
    const { user } = await open(); await rowAction('Lecturer 2', 'Edit')
    expect(screen.getByText(/This allocation was saved as “Both”/)).toBeInTheDocument()
    await user.click(within(fieldOf('Course Unit')).getByLabelText('Clear selection')); update()
    expect(screen.getByText('Term is required')).toBeInTheDocument()
    expect(screen.getByText('Course Unit is required')).toBeInTheDocument()
  })
  it('a failed update gives the reason', async () => {
    api.apiPut.mockRejectedValueOnce(new Error('Server is down'))
    await open(); await rowAction('Lecturer 1', 'Edit'); update()
    expect(await screen.findByText("Couldn't Update Allocation")).toBeInTheDocument()
    expect(screen.getByText('Server is down')).toBeInTheDocument()
  })
  it('View shows it all, and Edit opens the form', async () => {
    rows[1] = row(2, { term: null, load: null, facultyName: null, facultyCode: null })
    const { user } = await open(); await rowAction('Lecturer 2', 'View')
    const modal = document.querySelector('.modal') as HTMLElement
    expect(modal).toHaveTextContent(/BIT2Programming.*Allocated to Lecturer 2School \/ Faculty—Academic SessionSpring 202620261Term—Teaching Load—/)
    await user.click(within(modal).getByRole('button', { name: 'Edit' }))
    expect(screen.getByText('Edit Allocation')).toBeInTheDocument()
  })
})

describe('requests', () => {
  it('sends each choice one by one, and copes with an empty answer', async () => {
    api.apiGet.mockResolvedValue(null)
    await expect(getProgramPlannings({ unitGuids: ['a', 'b'], search: ' X ' }, 2, 10)).resolves.toMatchObject({ items: [], totalCount: 0 })
    expect(api.apiGet).toHaveBeenLastCalledWith('/api/v1/academic/program-plannings?page=2&pageSize=10&unitGuids=a&unitGuids=b&search=x')
    api.apiDelete.mockReturnValueOnce(fail('no'))
    await expect(deleteProgramPlanning('a1')).rejects.toThrow('no')
  })
})
