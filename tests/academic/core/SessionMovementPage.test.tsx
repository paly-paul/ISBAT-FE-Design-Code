// Session Movement: docs/academic-unit-tests/1-academic-core/SESSION_MOVEMENT_UNIT_TESTS.md
import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor } from '../../helpers/ui'
import { ALL, NEVER, fail, params, pickFilter, rowOf, show } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
const push = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
import Page from '@/app/academic/session-movement/page'

const INTAKES = [
  { intakeGuid: 'i1', intakeCode: 20261, description: 'Spring 2026', currentIntake: true, currentAdmissionIntake: false },
  { intakeGuid: 'i2', intakeCode: 20262, description: 'Fall 2026', currentIntake: false, currentAdmissionIntake: true },
]
const session = (guid: string, code: string, more = {}) => ({ sessionGuid: guid, programName: `\tBSc ${code} `, programCode: code, semesterCode: '1', intakeText: 'Fall 2025', batchCodes: [`${code}-A`, ' ', `${code}-B`], sessionMoved: false, ...more })
const A = session('a', 'BIT'), B = session('b', 'BBA', { semesterCode: '2' })
let list: unknown[] = []
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url)
    if (o !== undefined) return o
    if (url.includes('/intakes/dropdown')) return Promise.resolve(INTAKES)
    if (url.includes('/campus/dropdown')) return Promise.resolve([{ campusGuid: 'k1', campusName: 'Kampala' }])
    if (url.endsWith('/movement-status')) return Promise.resolve({ result: 'MovementAllowed', description: '' })
    return Promise.resolve({ items: list, totalCount: list.length, totalPages: 1, pageSize: 50 })
  })
}
const listCalls = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes('session-management?'))
const move = (text: string) => within(rowOf(text)).getByRole('button')

beforeEach(() => { vi.clearAllMocks(); perms.value = { ...ALL }; list = [A, B]; serve() })
async function open(find: string | null = 'Session Movement') {
  const ui = show(<Page />)
  if (find) await waitFor(() => expect(listCalls().length).toBeGreaterThan(0))
  await ui.user.click(screen.getByRole('button', { name: 'Got it' }))
  return ui
}
const ready = () => screen.findByText('BIT-A, BIT-B')

describe('the reminder', () => {
  it('names both intakes, and opens Intake Master', async () => {
    const { user } = show(<Page />)
    const modal = document.getElementById('admission-intake-reminder-modal') as HTMLElement
    await waitFor(() => expect(modal).toHaveTextContent('Academic IntakeSpring 2026 (20261)Admission IntakeFall 2026 (20262)'))
    expect(modal).not.toHaveTextContent('still the same')
    await user.click(screen.getByRole('button', { name: /Go to Intake Master/ }))
    expect(push).toHaveBeenCalledWith('/academic/intake-master')
  })
  it('warns when they are the same intake', async () => {
    serve(u => u.includes('/intakes/dropdown') ? Promise.resolve([{ ...INTAKES[0], currentAdmissionIntake: true }]) : undefined)
    show(<Page />)
    expect(await screen.findByText(/still the same as the Academic Intake/)).toBeInTheDocument()
  })
})

describe('the list', () => {
  it('opens on the current academic intake, all campuses, with tidy names', async () => {
    await open(); await ready()
    expect(params(listCalls()[0])).toEqual({ intakeGuid: 'i1', pageNumber: '1', pageSize: '50' })
    expect(rowOf('BIT-A, BIT-B')).toHaveTextContent('Fall 2025BSc BIT (BIT)BIT-A, BIT-B1— Move Session')
  })
  it('a missing half of the programme is left out; both missing is a dash', async () => {
    list = [session('a', 'X', { programCode: null }), session('b', 'Y', { programName: ' ' }), session('c', 'Z', { programName: null, programCode: null })]
    await open()
    expect((await screen.findByText('X-A, X-B')).closest('tr')).toHaveTextContent('Fall 2025BSc XX-A')
    expect(rowOf('Y-A, Y-B')).toHaveTextContent('Fall 2025 (Y)Y-A')
    expect(rowOf('Z-A, Z-B')).toHaveTextContent('Fall 2025—Z-A')
  })
  it('loads every page and joins them', async () => {
    serve(u => u.includes('session-management?') ? Promise.resolve({ items: params(u).pageNumber === '2' ? [B] : [A], totalCount: 60, totalPages: 2, pageSize: 50 }) : undefined)
    await open(); await ready()
    expect(screen.getByText('BBA-A, BBA-B')).toBeInTheDocument()
  })
  it('picks another session or campus', async () => {
    const { user } = await open(); await ready()
    await pickOptionFor(user, 'Campus', 'Kampala')
    await waitFor(() => expect(params(listCalls().at(-1)!)).toMatchObject({ intakeGuid: 'i1', campusGuid: 'k1' }))
    await pickOptionFor(user, 'Academic Session', 'Fall 2026 (20262)')
    await waitFor(() => expect(params(listCalls().at(-1)!)).toMatchObject({ intakeGuid: 'i2', campusGuid: 'k1' }))
  })
  it('shows 10 rows to a page', async () => {
    list = Array.from({ length: 11 }, (_, i) => session(`s${i}`, `P${String(i).padStart(2, '0')}`))
    const { user } = await open()
    await screen.findByText('P00-A, P00-B')
    expect(screen.getAllByRole('button', { name: /Move Session/ })).toHaveLength(10)
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(screen.getByText('P10-A, P10-B')).toBeInTheDocument()
  })
  it('filters by batch when any of a row’s batches match', async () => {
    await open(); await ready()
    await pickFilter('Batch', 'BIT-B')
    await waitFor(() => expect(screen.queryByText('BBA-A, BBA-B')).toBeNull())
    expect(screen.getByText('BIT-A, BIT-B')).toBeInTheDocument()
  })
  it('empty, and failed with the reason', async () => {
    list = []
    const ui = await open(); expect(await screen.findByText('No sessions found')).toBeInTheDocument(); ui.unmount()
    serve(u => u.includes('session-management?') ? fail('Sessions are locked.') : u.includes('/campus/') ? fail('No campuses') : undefined)
    await open()
    expect(await screen.findByText("Couldn't load sessions")).toBeInTheDocument()
    expect(screen.getByText('Sessions are locked.')).toBeInTheDocument()
    expect(within(fieldOf('Campus')).getByText('Couldn’t load campuses: No campuses')).toBeInTheDocument()
  })
  it('no academic sessions: says so and the bulk button is off', async () => {
    serve(u => u.includes('/intakes/dropdown') ? fail('Down') : undefined)
    await open(null)
    expect(await screen.findByText('Couldn’t load academic sessions: Down')).toBeInTheDocument()
    expect(screen.getByText('Select an Academic Session to load sessions.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Bulk Session Movement/ })).toBeDisabled()
  })
  it('without the execute permission there are no buttons', async () => {
    perms.value = { get: true }
    await open(); await ready()
    expect(screen.queryByRole('button', { name: /Move Session|Bulk Session/ })).toBeNull()
  })
})

describe('moving one', () => {
  const exec = () => screen.getByRole('button', { name: /Execute Movement|Executing/ })
  it('needs CONFIRM, then moves it and refreshes the sessions and batches', async () => {
    api.apiPost.mockResolvedValue({})
    const { user, client } = await open(); await ready()
    client.setQueryData(['batches', 'x'], 1)
    await user.click(move('BIT-A, BIT-B'))
    const modal = await waitFor(() => document.getElementById('confirm-movement-modal') as HTMLElement)
    expect(modal).toHaveTextContent('Admission Intake Fall 2025Programme BSc BIT (BIT)Semester 1')
    expect(exec()).toBeDisabled()
    await user.type(screen.getByPlaceholderText('Type CONFIRM'), 'confirm')
    const before = listCalls().length
    await user.click(exec())
    expect(api.apiPost).toHaveBeenCalledWith('/api/v1/academic/session-management/a/move', {})
    expect(await screen.findByText('Session Moved!')).toBeInTheDocument()
    expect(screen.getByText('BSc BIT, Semester 1 has been moved to the next semester.')).toBeInTheDocument()
    expect(listCalls().length).toBe(before + 1)
    expect(client.getQueryState(['batches', 'x'])?.isInvalidated).toBe(true)
  })
  it('only one row can be checked at a time, so the pop-up can’t change programme', async () => {
    let answer!: (v: unknown) => void
    serve(u => u.endsWith('/a/movement-status') ? new Promise(r => { answer = r }) : undefined)
    const { user } = await open(); await ready()
    await user.click(move('BIT-A, BIT-B'))
    expect(move('BIT-A, BIT-B')).toHaveTextContent('Checking…')
    expect(move('BBA-A, BBA-B')).toBeDisabled()
    await user.click(move('BBA-A, BBA-B'))
    expect(api.apiGet).not.toHaveBeenCalledWith(expect.stringContaining('/b/movement-status'))
    await act(async () => answer({ result: 'MovementAllowed', description: '' }))
    expect(document.getElementById('confirm-movement-modal')).toHaveTextContent('BSc BIT (BIT)')
    expect(move('BBA-A, BBA-B')).toBeEnabled()
  })
  it('can’t be closed or sent again while executing', async () => {
    api.apiPost.mockReturnValue(NEVER)
    const { user } = await open(); await ready()
    await user.click(move('BIT-A, BIT-B'))
    await user.type(await screen.findByPlaceholderText('Type CONFIRM'), 'CONFIRM')
    await user.click(exec())
    expect(exec()).toHaveTextContent('Executing…')
    expect(exec()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(document.getElementById('confirm-movement-modal')).toBeInTheDocument()
  })
  it('Cancel moves nothing; a failure gives the reason and leaves the pop-up open', async () => {
    api.apiPost.mockImplementation(() => fail('Results changed.'))
    const { user } = await open(); await ready()
    await user.click(move('BIT-A, BIT-B'))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(api.apiPost).not.toHaveBeenCalled()
    await user.click(move('BIT-A, BIT-B'))
    await user.type(await screen.findByPlaceholderText('Type CONFIRM'), 'CONFIRM')
    await user.click(exec())
    expect(await screen.findByText("Couldn't Move Session")).toBeInTheDocument()
    expect(screen.getByText('Results changed.')).toBeInTheDocument()
    expect(document.getElementById('confirm-movement-modal')).toBeInTheDocument()
  })
  it.each([['AlreadyMoved', 'Session Movement Completed'], ['NotPossible', 'Not Possible'], ['FinalSemester', 'Final Semester'], ['NoStudents', 'No Students'], ['ResultsNotPublished', 'Results Not Published'], [2, 'Cannot Be Moved']])('%s replaces the button', async (result, label) => {
    serve(u => u.endsWith('/movement-status') ? Promise.resolve({ result, description: 'Because.' }) : undefined)
    const { user } = await open(); await ready()
    await user.click(move('BIT-A, BIT-B'))
    await waitFor(() => expect(rowOf('BIT-A, BIT-B')).toHaveTextContent(label))
    expect(within(rowOf('BIT-A, BIT-B')).queryByRole('button')).toBeNull()
    expect(screen.getByText('Because.')).toBeInTheDocument()
  })
  it('the API’s numeric 5 means allowed: opens the pop-up and sends the move', async () => {
    api.apiPost.mockResolvedValue({})
    serve(u => u.endsWith('/movement-status') ? Promise.resolve({ result: 5, description: 'Session movement is allowed.' }) : undefined)
    const { user } = await open(); await ready()
    await user.click(move('BIT-A, BIT-B'))
    await user.type(await screen.findByPlaceholderText('Type CONFIRM'), 'CONFIRM')
    await user.click(screen.getByRole('button', { name: /Execute Movement/ }))
    await waitFor(() => expect(api.apiPost).toHaveBeenCalledWith('/api/v1/academic/session-management/a/move', {}))
  })
  it('a failed check, a row that isn’t eligible and one already moved', async () => {
    list = [A, session('b', 'BBA', { movementEligibility: { isEligible: false, reason: 'Fees not cleared' } }), session('c', 'LLB', { sessionMoved: true })]
    serve(u => u.endsWith('/movement-status') ? fail('Try later') : undefined)
    const { user } = await open(); await ready()
    expect(move('BBA-A, BBA-B')).toBeDisabled()
    expect(rowOf('BBA-A, BBA-B')).toHaveTextContent('Fees not cleared')
    expect(rowOf('LLB-A, LLB-B')).toHaveTextContent('Session Movement Completed')
    await user.click(move('BIT-A, BIT-B'))
    expect(await screen.findByText("Couldn't Check Movement Status")).toBeInTheDocument()
    expect(screen.getByText('Try later')).toBeInTheDocument()
  })
})

describe('moving in bulk', () => {
  async function run() {
    const ui = await open(); await ready()
    await ui.user.click(screen.getByRole('button', { name: /Bulk Session Movement/ }))
    expect(screen.getByRole('button', { name: /Execute Bulk Movement/ })).toBeDisabled()
    await ui.user.type(screen.getByPlaceholderText('Type CONFIRM'), 'CONFIRM')
    return ui
  }
  const go = () => screen.getByRole('button', { name: /Execute Bulk Movement/ })
  it('is sent once, and can’t be closed while it is sent', async () => {
    api.apiPost.mockReturnValue(NEVER)
    const { user } = await run()
    await user.dblClick(go())
    expect(api.apiPost.mock.calls).toEqual([['/api/v1/academic/session-management/move-all?intakeGuid=i1', {}]])
    expect(screen.getByRole('button', { name: 'Executing…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
  })
  it('keeps checking while it runs, then lists every outcome', async () => {
    api.apiPost.mockResolvedValue({ bulkMovementGuid: 'r1' })
    let checks = 0
    const e = (n: string, reason: string | null = null) => ({ sessionGuid: n, programName: n, reason })
    serve(u => u.endsWith('/move-all/r1/status') ? Promise.resolve(++checks === 1 ? { status: 'InProgress' } : { status: 'PartiallyFailed', moved: [e('One'), e('Two')], skipped: [e('Three', 'Final semester')], failed: [e('Four', 'No students')] }) : undefined)
    const { user } = await run()
    await user.click(go())
    expect(await screen.findByText('Running bulk session movement…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
    await waitFor(() => expect(screen.getByText('MOVED').parentElement).toHaveTextContent('MOVED2'), { timeout: 3000 })
    expect(screen.getByText('SKIPPED').parentElement).toHaveTextContent('SKIPPED1')
    expect(screen.getByText('FAILED').parentElement).toHaveTextContent('FAILED1')
    expect(rowOf('Three')).toHaveTextContent('SkippedFinal semester')
    expect(rowOf('Four')).toHaveTextContent('FailedNo students')
  })
  it('nothing to move, can’t start, and a result that won’t load', async () => {
    api.apiPost.mockResolvedValueOnce({ bulkMovementGuid: 'r1' }).mockImplementationOnce(() => fail('Another run is active.')).mockResolvedValueOnce({ bulkMovementGuid: 'r2' })
    serve(u => u.endsWith('r1/status') ? Promise.resolve({ status: 'Completed' }) : u.endsWith('r2/status') ? fail('Timeout') : undefined)
    let ui = await run(); await ui.user.click(go())
    expect(await screen.findByText('No sessions were eligible for movement.')).toBeInTheDocument(); ui.unmount()
    ui = await run(); await ui.user.click(go())
    expect(await screen.findByText("Couldn't Start Bulk Movement")).toBeInTheDocument()
    expect(screen.getByText('Another run is active.')).toBeInTheDocument(); ui.unmount()
    ui = await run(); await ui.user.click(go())
    expect(await screen.findByText("Couldn't Load Bulk Movement Result")).toBeInTheDocument()
    expect(screen.getByText(/\(Timeout\).*Check the sessions list before running it again/)).toBeInTheDocument()
  })
})
