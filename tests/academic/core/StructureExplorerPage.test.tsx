// Structure Explorer: docs/academic-unit-tests/1-academic-core/STRUCTURE_EXPLORER_UNIT_TESTS.md
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NEVER, fail, params, rowOf, show, wait } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn() }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
import Page from '@/app/academic/structure-explorer/page'

const B1 = { batchGuid: 'b1', batchCode: 'BIT26A', intakeLabel: 'January 2026', specializationName: 'General', currentSemesterName: 'Sem One', batchTime: '', status: 'Active' }
const unit = (n: number) => ({ programUnitGuid: `pu${n}`, courseUnitGuid: `u${n}`, courseUnitCode: `CU${n}`, courseUnitName: `Unit ${n}`, credits: n, unitType: null, unitCategory: 'Core', isElective: n === 2 })
const DATA: Record<string, unknown> = {
  '/programs/p1': { programGuid: 'p1', programCode: 'BIT', programName: 'Information Technology', facultyName: null, durationYears: 3, semesterCount: 2, feeCodes: [{ feeHdGuid: 'f1', feeCode: 'F1', feeDescription: 'Tuition', isActive: false, isLocal: true }], currentIntakeBatches: [B1], semesters: [{ semesterGuid: 's1', semesterCode: 1, semesterName: 'Sem One', yearNumber: 1, courseUnits: [unit(1), unit(2)] }, { semesterGuid: 's2', semesterCode: 2, semesterName: 'Sem Two', yearNumber: 1, courseUnits: [] }] },
  '/programs/p2': { programGuid: 'p2', programCode: 'BBA', programName: 'Business', facultyName: 'Commerce', durationYears: 1, semesterCount: 0, feeCodes: [], currentIntakeBatches: [], semesters: [] },
  '/course-units/u1': { courseUnitGuid: 'u1', courseUnitCode: 'CU1', courseUnitName: 'Unit 1', credits: 3, programs: [{ programGuid: 'p1', programCode: 'BIT', programName: 'Information Technology', facultyName: 'Science', semesterNames: ['Sem One'], currentIntakeBatches: [B1] }, { programGuid: 'p2', programCode: 'BBA', programName: 'Business', facultyName: 'Commerce', semesterNames: [], currentIntakeBatches: [] }] },
  '/course-units/u2': { courseUnitGuid: 'u2', courseUnitCode: 'CU2', courseUnitName: 'Unit 2', credits: 3, programs: [] },
  '/batches/b1': { ...B1, programCode: 'BIT', programName: 'Information Technology', facultyName: 'Science', startDate: '2026-01-13T00:00:00', endDate: null, batchInChargeName: 'A. Tutor', programHeadName: null, lateralEntryCount: 2, creditExemptionCount: 5, semesterProgress: ['Completed', 'Current', 'Not Started', 'Not Started'].map((status, i) => ({ semCode: i + 1, semesterName: `Stage ${i + 1}`, intakeLabel: '', status, registeredStudentCount: 30 + i, dropoutStudentCount: i })) },
}
const lecturer = (term: string) => ({ lecturerGuid: 'l1', lecturerName: null, designationName: 'Senior Lecturer', departmentName: null, campusNames: ['Kampala'], skills: ['Python', null], totalLoad: term === '1' ? 12 : 8, courseUnits: [{ courseUnitGuid: 'u1', courseUnitCode: 'CU1', courseUnitName: 'Unit 1', load: null }], timetableEntries: term === '2' ? [] : [{ timetableGuid: 't1', dayName: 'Monday', startTime: '08:00', endTime: '10:00', timeSlotCode: 'M1', roomCode: 'R1', roomLocation: 'Block A', batchTimeName: 'Day', headCount: 40, load: 2, batches: [{ courseUnitGuid: 'u1', courseUnitName: 'Unit 1', courseUnitCode: 'CU1', batchGuid: 'b1', batchCode: 'BIT26A', studentCount: 40 }] }] })
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((full: string) => {
    const o = over(full); if (o !== undefined) return o
    const url = full.replace('/api/v1/academic/structure', ''); const q = params(full)
    if (url.startsWith('/programs?')) return Promise.resolve([{ programGuid: 'p1', programCode: 'BIT', programName: 'Information Technology', facultyName: null }, { programGuid: 'p2', programCode: 'BBA', programName: 'Business', facultyName: 'Commerce' }].filter(p => `${p.programCode} ${p.programName}`.toLowerCase().includes(q.search.toLowerCase())))
    if (url.startsWith('/course-units?')) return Promise.resolve({ items: [{ courseUnitGuid: 'u1', courseUnitCode: 'CU1', courseUnitName: q.page === '2' ? 'Page two unit' : 'Unit 1', credits: 1 }], totalCount: 11 })
    if (url.startsWith('/batches?')) return Promise.resolve({ items: [{ ...B1, programCode: 'BIT', batchTime: 'Day' }], totalCount: 1 })
    if (url.startsWith('/lecturers?')) return Promise.resolve([{ lecturerGuid: 'l1', lecturerName: null, totalLoad: q.term === '1' ? 12 : 8 }])
    if (url.startsWith('/lecturers/l1')) return Promise.resolve(lecturer(q.term))
    return DATA[url] ? Promise.resolve(DATA[url]) : fail('Not found')
  })
}
const calls = () => api.apiGet.mock.calls.map(c => (c[0] as string).replace('/api/v1/academic/structure', ''))
const box = () => screen.getByLabelText(/^Search (programs|course units|batches|lecturers)$/)
const aside = () => within(document.querySelector('.se-aside') as HTMLElement)
const main = () => document.querySelector('.se-main') as HTMLElement
type User = ReturnType<typeof show>['user']
async function findBy(user: User, kind: string) {
  await user.click(aside().getAllByRole('button')[0])
  await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle(kind))
}
async function openTop(user: User, text: string, kind?: string) {
  if (kind) await findBy(user, kind)
  await user.type(box(), `${text}{Enter}`)
}
const link = (name: string) => within(main()).getAllByRole('button', { name })[0]
const crumbs = () => screen.queryByRole('navigation', { name: 'Breadcrumb' })?.textContent ?? ''

beforeEach(() => { vi.clearAllMocks(); serve() })

describe('finding an item', () => {
  it('lists and requests nothing until something is searched', async () => {
    show(<Page />)
    expect(screen.getByText(/Search to find programs in the current intake/)).toBeInTheDocument()
    expect(screen.getByText(/Search for a program on the left and pick it/)).toBeInTheDocument()
    await wait(350)
    expect(api.apiGet).not.toHaveBeenCalled()
  })
  it('one request after the typing pauses; click a match to open it', async () => {
    const { user } = show(<Page />)
    await user.type(box(), 'bit')
    const match = await screen.findByRole('button', { name: /Information TechnologyBIT · —/ })
    expect(calls()).toEqual(['/programs?search=bit'])
    expect(screen.getByText('1 program')).toBeInTheDocument()
    await user.click(match)
    expect(await screen.findByRole('heading', { name: 'Information Technology' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear search text' }))
    expect(aside().queryByRole('button', { name: /Information Technology/ })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Information Technology' })).toBeInTheDocument()
  })
  it('a new search never shows the last one’s matches or "Nothing matches"', async () => {
    serve(u => u.includes('search=bbax') ? NEVER : undefined)
    const { user } = show(<Page />)
    await user.type(box(), 'zzz')
    expect(await screen.findByText('Nothing matches “zzz”.')).toBeInTheDocument()
    await user.clear(box())
    await user.type(box(), 'bba')
    expect(screen.queryByText(/Nothing matches/)).toBeNull()
    await screen.findByRole('button', { name: /Business/ })
    await user.type(box(), 'x')
    expect(aside().queryByRole('button', { name: /Business/ })).toBeNull()
    await wait(400)
    expect(aside().queryByRole('button', { name: /Business/ })).toBeNull()
    expect(screen.getByText('Loading programs…')).toBeInTheDocument()
  })
  it('Enter searches at once and opens the exact match, else the first', async () => {
    serve(u => u.includes('/programs?') ? Promise.resolve([{ programGuid: 'p1', programCode: 'BIT', programName: 'Information Technology' }, { programGuid: 'p2', programCode: 'BBA', programName: 'Business' }]) : undefined)
    const { user } = show(<Page />)
    await openTop(user, 'bba')
    expect(await screen.findByRole('heading', { name: 'Business' })).toBeInTheDocument()
    await user.clear(box())
    await user.type(box(), 'b{Enter}')
    expect(await screen.findByRole('heading', { name: 'Information Technology' })).toBeInTheDocument()
  })
  it('Enter with no match opens nothing', async () => {
    const { user } = show(<Page />)
    await openTop(user, 'zzz')
    expect(await screen.findByText('Nothing matches “zzz”.')).toBeInTheDocument()
    expect(calls()).toHaveLength(1)
  })
  it('pages course units, keeping the rows while a page loads', async () => {
    let answer!: (v: unknown) => void
    serve(u => u.includes('page=2') ? new Promise(r => { answer = r }) : undefined)
    const { user } = show(<Page />)
    await findBy(user, 'Course unit')
    await user.type(box(), 'un')
    await screen.findByRole('button', { name: /Unit 1.*1 credit$/ })
    expect(params(calls()[0])).toEqual({ page: '1', pageSize: '10', search: 'un' })
    await user.click(aside().getByRole('button', { name: /Next/ }))
    expect(aside().getByRole('button', { name: /Unit 1/ })).toBeInTheDocument()
    answer({ items: [{ courseUnitGuid: 'u9', courseUnitCode: 'CU9', courseUnitName: 'Page two unit', credits: 2 }], totalCount: 11 })
    expect(await screen.findByRole('button', { name: /Page two unit/ })).toBeInTheDocument()
    await user.type(box(), 'i')
    await waitFor(() => expect(params(calls().at(-1)!)).toEqual({ page: '1', pageSize: '10', search: 'uni' }))
  })
  it('changing "Find by" empties the box; batches show their program and time', async () => {
    const { user } = show(<Page />)
    await user.type(box(), 'bit')
    await findBy(user, 'Batch')
    expect(box()).toHaveValue('')
    await user.type(box(), 'bit')
    expect(await screen.findByRole('button', { name: /BIT26ABIT · January 2026 intakeDay/ })).toBeInTheDocument()
  })
  it('a failed list gives the server’s reason, including no permission', async () => {
    serve(() => fail('You do not have permission.'))
    const { user } = show(<Page />)
    await user.type(box(), 'bit')
    expect(await screen.findByText('You do not have permission.')).toBeInTheDocument()
  })
})

describe('the details', () => {
  it('program: header, semesters, batches and fee codes', async () => {
    const { user } = show(<Page />)
    await openTop(user, 'bit')
    await screen.findByRole('heading', { name: 'Information Technology' })
    expect(main()).toHaveTextContent('Faculty—Duration3 yearsSemesters2Course units2')
    expect(rowOf('CU2')).toHaveTextContent('CU2Unit 22—CoreYes')
    expect(screen.getByText('No course units are allocated to this semester.')).toBeInTheDocument()
    expect(main()).toHaveTextContent('Current intake batches1 batch')
    expect(rowOf('BIT26A')).toHaveTextContent('BIT26AJanuary 2026GeneralSem One—Active')
    expect(rowOf('F1')).toHaveTextContent('F1TuitionLocalInactive')
    await user.click(screen.getByRole('button', { name: /^Sem Two/ }))
    expect(screen.queryByText('CU2')).toBeNull()
    await user.click(screen.getByRole('button', { name: /^All/ }))
    expect(screen.getByText('CU2')).toBeInTheDocument()
  })
  it('program with nothing in it says so', async () => {
    const { user } = show(<Page />)
    await openTop(user, 'bba')
    expect(await screen.findByText('No semesters are set up for this program.')).toBeInTheDocument()
    expect(main()).toHaveTextContent('Duration1 year')
    expect(main()).toHaveTextContent('0 batches')
    expect(screen.getByText('No batches of this program are running in the current intake.')).toBeInTheDocument()
    expect(screen.getByText('No fee codes are set up for this program.')).toBeInTheDocument()
  })
  it('course unit: its programs, filtered by program or faculty', async () => {
    const { user } = show(<Page />)
    await openTop(user, 'cu1', 'Course unit')
    expect(await screen.findByText('Taught in 2 programs')).toBeInTheDocument()
    expect(rowOf('Business')).toHaveTextContent('BBABusinessCommerce—None this intake')
    const filter = screen.getByLabelText('Filter programs')
    await user.type(filter, 'commerce')
    expect(screen.getByText('Showing 1 of 2')).toBeInTheDocument()
    expect(within(main()).queryByText('Information Technology')).toBeNull()
    await user.type(filter, 'x')
    expect(screen.getByText('No program matches “commercex”.')).toBeInTheDocument()
  })
  it('batch: details, admission types and progress', async () => {
    const { user } = show(<Page />)
    await openTop(user, 'bit26a', 'Batch')
    await screen.findByText('Batch details')
    expect(main()).toHaveTextContent('Start Date13/01/2026End Date—')
    expect(main()).toHaveTextContent('Batch In-ChargeA. TutorProgramme Head—')
    expect(main()).toHaveTextContent('Lateral entry2Credit exemption5')
    expect(screen.getByText('25% complete')).toBeInTheDocument()
    expect(main()).toHaveTextContent('Stage 2Registered 31Dropped out 1Current')
    expect(main()).toHaveTextContent('Stage 3Not started yetNot Started')
  })
  it('lecturer: details for the chosen term', async () => {
    const { user } = show(<Page />)
    await findBy(user, 'Lecturer')
    expect(screen.getByRole('button', { name: 'Term 1' })).toHaveAttribute('aria-pressed', 'true')
    await user.type(box(), 'tu{Enter}')
    expect(await screen.findByRole('heading', { name: '—' })).toBeInTheDocument()
    expect(main()).toHaveTextContent('Senior LecturerTotal load · Term 112Department—CampusesKampalaSkillsPython')
    expect(rowOf('Monday')).toHaveTextContent('Monday08:00–10:00M1R1Block ADayUnit 1BIT26A · 40 students402')
    await user.click(screen.getByRole('button', { name: 'Term 2' }))
    expect(await screen.findByText('Nothing is scheduled for this lecturer in Term 2.')).toBeInTheDocument()
    expect(main()).toHaveTextContent('Total load · Term 28')
    expect(aside().getByRole('button', { name: /Load 8/ })).toBeInTheDocument()
    expect(calls().filter(u => u.startsWith('/lecturers/'))).toEqual(['/lecturers/l1?term=1', '/lecturers/l1?term=2'])
  })
  it('loading and failed', async () => {
    serve(u => u.endsWith('/programs/p1') ? NEVER : u.endsWith('/programs/p2') ? fail('Program was removed') : undefined)
    const { user } = show(<Page />)
    await openTop(user, 'bit')
    expect(await screen.findByText('Loading the program…')).toBeInTheDocument()
    await user.clear(box()); await user.type(box(), 'bba{Enter}')
    expect(await screen.findByText('Program was removed')).toBeInTheDocument()
  })
})

describe('moving between items', () => {
  it('follows links, and goes back by Back or the trail', async () => {
    const { user } = show(<Page />)
    await openTop(user, 'bit')
    await screen.findByText('CU1')
    await user.click(link('Unit 1'))
    await screen.findByText('Taught in 2 programs')
    expect(crumbs()).toContain('ProgramBITCourse unitCU1')
    await user.click(link('BIT26A'))
    await screen.findByText('Batch details')
    expect(crumbs()).toContain('ProgramBITCourse unitCU1BatchBIT26A')
    await user.click(screen.getByRole('button', { name: /Back/ }))
    expect(await screen.findByText('Taught in 2 programs')).toBeInTheDocument()
    // back to an item already in the trail, instead of adding it again
    await user.click(link('Information Technology'))
    expect(screen.getByRole('heading', { name: 'Information Technology' })).toBeInTheDocument()
    expect(crumbs()).toBe('')
    expect(calls().filter(u => u === '/programs/p1')).toHaveLength(1)
  })
  it('a lecturer reopens on their term, and a new pick starts the trail again', async () => {
    const { user } = show(<Page />)
    await findBy(user, 'Lecturer')
    await user.click(screen.getByRole('button', { name: 'Term 2' }))
    await user.type(box(), 'tu{Enter}')
    await screen.findByText('Senior Lecturer')
    await user.click(link('Unit 1'))
    await screen.findByText('Taught in 2 programs')
    await user.click(screen.getByRole('button', { name: /^Lecturer/ }))
    expect(await screen.findByText(/Total load · Term 2/)).toBeInTheDocument()
    await user.click(link('Unit 1'))
    expect(crumbs()).not.toBe('')
    await user.type(box(), 'cu1{Enter}')
    await waitFor(() => expect(crumbs()).toBe(''))
  })
})
