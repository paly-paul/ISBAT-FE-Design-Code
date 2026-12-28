// Batch Management: docs/academic-unit-tests/1-academic-core/BATCH_MANAGEMENT_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { fieldOf, pickOptionFor, shownIn } from '../../helpers/ui'
import { ALL, NEVER, dateIn, fail, openFilter, params, rowAction, rowOf, setDate, show, wait } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
vi.mock('@/components/DatePicker', () => ({ default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <input value={value} onChange={e => onChange(e.target.value)} /> }))
import Page from '@/app/academic/batch-management/page'

const batch = (n: string, more = {}) => ({ batchGuid: n, batchCode: `BIT-${n}`, programGuid: 'p1', programCode: 'BIT', programName: 'Info Tech', semesterGuid: 's1', semCode: 1, semesterName: 'Sem One', streamGuid: 't1', streamName: 'General', batchTimeGuid: 'd1', batchTimeName: 'Day', bStartDate: '2026-02-12T00:00:00', bEndDate: '2028-06-07T00:00:00', bInCharge: 'e1', bInChargeName: 'A. Tutor', pHead: null, pHeadName: null, headCount: 25, studentCount: 25, active: 1, intakeGuid: 'i1', intakeDescription: 'Spring 2026', ...more })
const intakes = [['i1', 20261, 'Spring 2026', true, false], ['i2', 20262, 'Fall 2026', false, true], ['i3', 20271, 'Spring 2027', false, false]].map(([intakeGuid, intakeCode, description, currentIntake, currentAdmissionIntake]) => ({ intakeGuid, intakeCode, description, currentIntake, currentAdmissionIntake }))
let rows: ReturnType<typeof batch>[] = []
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url); if (o !== undefined) return o
    if (url.includes('/batches?')) return Promise.resolve({ items: rows, totalCount: rows.length, summary: { totalBatches: 42, totalStudents: 900, averageBatchSize: 21 } })
    if (url.includes('/filter-options')) return Promise.resolve({ batchCodes: ['BIT-1'], hasBatchesWithoutProgramHead: true, programHeads: [{ employeeGuid: 'aaaaaaaa-1', employeeName: 'Same Name' }, { employeeGuid: 'bbbbbbbb-2', employeeName: 'Same Name' }] })
    if (url.includes('/intakes/dropdown')) return Promise.resolve(intakes)
    if (/\/intakes\/i\d$/.test(url)) return Promise.resolve({ ...intakes.find(i => url.endsWith(i.intakeGuid as string)), financialYear: 2026, intakes: 1, month: 'May' })
    if (url.includes('/campus/dropdown')) return Promise.resolve([{ campusGuid: 'k1', campusName: 'Kampala' }])
    if (url.includes('/program-master/dropdown')) return Promise.resolve([{ programGuid: 'p1', programCode: 'BIT', programName: 'Info Tech' }])
    if (url.includes('/semesters/')) return Promise.resolve([{ semesterGuid: 's1', semName: 'Sem One' }])
    if (url.includes('/specializations/')) return Promise.resolve([{ guid: 't1', name: 'General' }])
    if (url.includes('/batchtimes/')) return Promise.resolve([{ batchTimeGuid: 'd1', batchTime: 'Day' }])
    if (url.includes('/employees/')) return Promise.resolve([{ employeeGuid: 'e1', displayName: 'A. Tutor' }, { employeeGuid: 'e2', displayName: 'B. Head' }])
    return Promise.resolve(rows.find(r => url.endsWith(`/batches/${r.batchGuid}`)))
  })
}
const listCalls = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes('/batches?'))
const last = () => params(listCalls().at(-1)!)
const SEARCH = 'Search batch, programme…'
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15T09:00:00Z') })
  window.history.replaceState(null, '')
  perms.value = { ...ALL }; rows = [batch('1'), batch('2', { semesterName: null, semCode: 3, programName: null, bStartDate: null, active: 0 })]
  api.apiPost.mockResolvedValue({}); serve()
})
afterEach(() => { vi.useRealTimers() })
async function open() { const ui = show(<Page />); await screen.findByText('BIT-1'); return ui }

describe('the list', () => {
  it('opens on the current intake with the totals and rows', async () => {
    await open()
    expect(params(listCalls()[0])).toEqual({ pageNumber: '1', pageSize: '10' })
    expect(rowOf('BIT-1')).toHaveTextContent(/1BIT-1BIT — Info TechSem OneGeneralDayA\. Tutor—2512 Feb 20267 Jun 2028.*Active/)
    expect(rowOf('BIT-2')).toHaveTextContent(/2BIT-2BITYear 2 - Semester 1.*—7 Jun 2028.*Inactive/)
    for (const [label, value] of [['Total Batches', '42'], ['Total Students', '900'], ['Avg Batch Size', '21']]) expect(screen.getByText(label).parentElement).toHaveTextContent(value)
  })
  it('a campus or intake narrows it', async () => {
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: 'All Campuses' }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Kampala'))
    await waitFor(() => expect(last()).toMatchObject({ campusGuid: 'k1' }))
    await user.click(screen.getByRole('button', { name: 'Current Intake' }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('20262 — Fall 2026'))
    await waitFor(() => expect(last()).toMatchObject({ campusGuid: 'k1', intakeGuid: 'i2' }))
  })
  it('search: two letters, one request, "Searching…" and then the matches', async () => {
    let answer!: (v: unknown) => void
    serve(u => u.includes('/batches?') && u.includes('search=') ? new Promise(r => { answer = r }) : undefined)
    const { user } = await open()
    await user.type(screen.getByPlaceholderText(SEARCH), 'b')
    await wait(400)
    expect(listCalls()).toHaveLength(1)
    await user.type(screen.getByPlaceholderText(SEARCH), 'ba')
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    expect(screen.queryByText('No matches')).toBeNull()
    await waitFor(() => expect(listCalls()).toHaveLength(2))
    expect(last().search).toBe('bba')
    // the old rows stay in the table but aren't offered as matches
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    expect(screen.getAllByText('BIT-1')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('Loading batches…')
    answer({ items: [rows[1]], totalCount: 1 })
    await user.click(await screen.findByRole('button', { name: /BIT-2/ }))
    expect(await screen.findByText(/View Batch —/)).toBeInTheDocument()
  })
  it('"None" programme head is its own filter; repeated names can be told apart', async () => {
    await open()
    openFilter('Programme Head')
    expect(await screen.findByText('Same Name (aaaaaaaa)')).toBeInTheDocument()
    expect(screen.getByText('Same Name (bbbbbbbb)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'None' }))
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(last()).toMatchObject({ noProgramHead: 'true' }))
    expect(last().pHeadGuids).toBeUndefined()
  })
  it('a failure gives the reason, and Retry loads it', async () => {
    serve(u => u.includes('/batches?') ? fail('Service down') : undefined)
    const { user } = show(<Page />)
    expect(await screen.findByText("Couldn't load batches")).toBeInTheDocument()
    expect(screen.getByText('Service down')).toBeInTheDocument()
    serve()
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('BIT-1')).toBeInTheDocument()
  })
  it('follows the permissions', async () => {
    perms.value = { get: true }
    await open()
    expect(screen.queryByRole('button', { name: /Create Batch/ })).toBeNull()
    fireEvent.click(within(rowOf('BIT-1')).getAllByRole('button')[0])
    await screen.findByRole('button', { name: 'View' })
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})

describe('View and Delete', () => {
  it('View writes dates as in the list', async () => {
    await open()
    await rowAction('BIT-2', 'View')
    await screen.findByText(/View Batch —/)
    const modal = document.querySelector('.modal') as HTMLElement
    expect(modal).toHaveTextContent('Start Date—End Date7 Jun 2028')
    expect(modal).toHaveTextContent('IntakeSpring 2026')
  })
  it('View says why it can’t load', async () => {
    serve(u => u.endsWith('/batches/1') ? Promise.reject(new AuthError('not_found', 'Batch was removed.')) : undefined)
    await open()
    await rowAction('BIT-1', 'View')
    expect(await screen.findByText("Couldn't Load Batch")).toBeInTheDocument()
    expect(screen.getByText('Batch was removed.')).toBeInTheDocument()
  })
  it('Delete warns about enrolled students, then deletes or gives the reason', async () => {
    api.apiPost.mockResolvedValue({ 1: 3 })
    api.apiDelete.mockImplementationOnce(() => fail('Batch is in use')).mockResolvedValue(true)
    const { user } = await open()
    await rowAction('BIT-1', 'Delete')
    expect(await screen.findByText(/3 students are currently enrolled/)).toBeInTheDocument()
    expect(api.apiPost).toHaveBeenCalledWith('/api/v1/students/counts-by-batch', { batchGuids: ['1'] })
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.apiDelete).not.toHaveBeenCalled()
    await rowAction('BIT-1', 'Delete')
    await user.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!)
    expect(await screen.findByText('Batch is in use')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!)
    expect(await screen.findByText('Batch deleted successfully')).toBeInTheDocument()
    expect(api.apiDelete).toHaveBeenLastCalledWith('/api/v1/academic/batches/1')
  })
  it('no warning for a batch the count doesn’t list', async () => {
    await open()
    await rowAction('BIT-1', 'Delete')
    await waitFor(() => expect(api.apiPost).toHaveBeenCalled())
    expect(screen.queryByText(/currently enrolled/)).toBeNull()
  })
})

describe('the form', () => {
  const openNew = async () => {
    const ui = await open()
    await ui.user.click(screen.getByRole('button', { name: /Create Batch/ }))
    await waitFor(() => expect(shownIn('Intake')).toBe('20261 — Spring 2026 · Current'))
    return ui
  }
  it('Create opens with the current intake picked every time, and that alone isn’t a change to discard', async () => {
    const { user } = await openNew()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Create New Batch')).toBeNull()
    await user.click(screen.getByRole('button', { name: /Create Batch/ }))
    await pickOptionFor(user, 'Intake', '20262 — Fall 2026 · Next & Admission')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Discard & close' }))
    await waitFor(() => expect(screen.queryByText('Create New Batch')).toBeNull())
    await user.click(screen.getByRole('button', { name: /Create Batch/ }))
    expect(shownIn('Intake')).toBe('20261 — Spring 2026 · Current')
  })
  it('Create picks the current intake when the intakes arrive after it opens', async () => {
    let answer!: (v: unknown) => void
    serve(u => u.includes('/intakes/dropdown') ? new Promise(r => { answer = r }) : undefined)
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: /Create Batch/ }))
    answer(intakes)
    await waitFor(() => expect(shownIn('Intake')).toBe('20261 — Spring 2026 · Current'))
  })
  const submit = () => screen.getAllByRole('button', { name: /^(Create|Update) Batch$/ }).at(-1)!
  async function fill(user: ReturnType<typeof show>['user']) {
    await pickOptionFor(user, 'Programme', 'Info Tech (BIT)')
    await waitFor(() => expect(api.apiGet).toHaveBeenCalledWith(expect.stringContaining('/semesters/')))
    await pickOptionFor(user, 'Semester', 'Sem One')
    await pickOptionFor(user, 'Specialization', 'General')
    await pickOptionFor(user, 'Batch Time', 'Day')
    await pickOptionFor(user, 'Batch In-Charge', 'A. Tutor')
  }
  it('offers the current, next and admission intakes, and asks for what’s missing', async () => {
    const { user } = await openNew()
    expect(shownIn('Semester')).toBe('Select a programme first')
    expect(screen.queryByText('Inactive', { selector: 'label *' })).toBeNull()
    await user.click(within(fieldOf('Intake')).getAllByRole('button')[0])
    expect([...document.querySelectorAll('.ss-drop [title]')].map(e => e.getAttribute('title'))).toEqual(['20261 — Spring 2026 · Current', '20262 — Fall 2026 · Next & Admission'])
    await user.click(submit())
    for (const m of ['a Programme', 'a Semester', 'a Specialization', 'a Batch Time', 'a Batch In-Charge']) expect(screen.getByText(`Please select ${m}`)).toBeInTheDocument()
    expect(api.apiPost).not.toHaveBeenCalled()
  })
  it('checks the dates, saves without a programme head or dates, and switches to the new batch’s intake', async () => {
    const { user } = await openNew()
    await fill(user)
    setDate('Start Date', '2025-09-30')
    await user.click(submit())
    expect(screen.getByText("Start date can't be before 01-Oct-2025 for this intake")).toBeInTheDocument()
    setDate('Start Date', '2026-02-01'); setDate('End Date', '2026-02-01')
    await user.click(submit())
    expect(screen.getByText('End date must be after the start date')).toBeInTheDocument()
    setDate('Start Date', ''); setDate('End Date', '')
    await user.click(submit())
    expect(await screen.findByText('Batch Added!')).toBeInTheDocument()
    expect(api.apiPost).toHaveBeenCalledWith('/api/v1/academic/batches', { programGuid: 'p1', semesterGuid: 's1', streamGuid: 't1', batchTimeGuid: 'd1', bStartDate: null, bEndDate: null, bInCharge: 'e1', intakeGuid: 'i1', pHead: null, active: 1 })
    await waitFor(() => expect(last()).toMatchObject({ intakeGuid: 'i1' }))
  })
  it('server refusals go under their field, or in a pop-up that keeps the form', async () => {
    api.apiPost.mockRejectedValueOnce(new AuthError('validation_error', 'Stream not found.')).mockRejectedValueOnce(new Error('Batch already exists.'))
    const { user } = await openNew()
    await fill(user)
    await user.click(submit())
    expect(await within(fieldOf('Specialization')).findByText('This specialization no longer exists. Pick another one.')).toBeInTheDocument()
    await user.click(submit())
    expect(await screen.findByText('A batch already exists for this programme, intake and batch time combination.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/ }))
    expect(shownIn('Batch Time')).toBe('Day')
  })
  it('says which lists couldn’t be loaded, and why', async () => {
    serve(u => /program-master|specializations|batchtimes|employees/.test(u) ? fail('Down') : undefined)
    await openNew()
    for (const [f, what] of [['Programme', 'programmes'], ['Specialization', 'specializations'], ['Batch Time', 'batch times'], ['Batch In-Charge', 'staff'], ['Programme Head', 'staff']]) {
      expect(await within(fieldOf(f)).findByText(`Couldn’t load ${what}: Down`)).toBeInTheDocument()
    }
  })
  it('says when the semesters or intakes couldn’t be loaded', async () => {
    serve(u => /semesters/.test(u) ? fail('Down') : undefined)
    const first = await openNew()
    expect(screen.queryByText(/Couldn’t load/)).toBeNull()
    await pickOptionFor(first.user, 'Programme', 'Info Tech (BIT)')
    expect(await screen.findByText('Couldn’t load semesters: Down')).toBeInTheDocument()
    first.unmount()
    serve(u => /intakes\/dropdown/.test(u) ? fail('Down') : undefined)
    const { user } = await open()
    await user.click(screen.getByRole('button', { name: /Create Batch/ }))
    expect(await screen.findByText('Couldn’t load intakes: Down')).toBeInTheDocument()
  })
  it('no current intake, or one with no month', async () => {
    serve(u => u.includes('/intakes/dropdown') ? Promise.resolve([]) : undefined)
    const first = await open()
    await first.user.click(screen.getByRole('button', { name: /Create Batch/ }))
    await first.user.click(submit())
    expect(await screen.findByText('No intake is set as the current intake. Set one in Intake Master first.')).toBeInTheDocument()
    first.unmount()
    serve(u => /\/intakes\/i1$/.test(u) ? Promise.resolve({ intakeGuid: 'i1', intakeCode: 20261, month: '', financialYear: 0 }) : undefined)
    const { user } = await openNew()
    await user.click(submit())
    expect(await screen.findByText('This intake has no month or financial year set. Update it in Intake Master first.')).toBeInTheDocument()
  })
  it('Edit: locked fields, saved dates can’t be cleared, sent to its own address', async () => {
    api.apiPut.mockResolvedValue({})
    const { user } = await open()
    await rowAction('BIT-1', 'Edit')
    await screen.findByText(/Edit Batch — BIT-1/)
    await waitFor(() => expect(shownIn('Semester')).toBe('Sem One'))
    for (const f of ['Intake', 'Programme', 'Semester', 'Batch Time']) expect(within(fieldOf(f)).getAllByRole('button')[0]).toBeDisabled()
    setDate('Start Date', ''); setDate('End Date', '')
    await user.click(submit())
    expect(screen.getByText('A saved start date can’t be removed. Pick a new date instead.')).toBeInTheDocument()
    expect(screen.getByText('A saved end date can’t be removed. Pick a new date instead.')).toBeInTheDocument()
    setDate('Start Date', '2026-02-12'); setDate('End Date', '2028-07-01')
    await user.click(screen.getByRole('radio', { name: 'Inactive' }))
    await user.click(submit())
    expect(await screen.findByText('Batch Updated!')).toBeInTheDocument()
    expect(api.apiPut).toHaveBeenCalledWith('/api/v1/academic/batches/1', expect.objectContaining({ bEndDate: '2028-07-01T00:00:00', active: 0 }))
  })
  it('an ended batch only takes a later end date', async () => {
    rows = [batch('1', { bEndDate: '2026-06-01T00:00:00' })]
    const { user } = await open()
    await rowAction('BIT-1', 'Edit')
    expect(await screen.findByText(/This batch ended on/)).toHaveTextContent('01/06/2026')
    expect(within(fieldOf('Specialization')).getAllByRole('button')[0]).toBeDisabled()
    expect(dateIn('Start Date')).toHaveAttribute('readonly')
    setDate('End Date', '2026-06-15')
    await user.click(submit())
    expect(screen.getByText('This batch has ended. Extend the end date to a date after today to save.')).toBeInTheDocument()
  })
  it('saving, clicking outside, and Cancel after a change', async () => {
    api.apiPost.mockReturnValue(NEVER)
    const { user } = await openNew()
    await fill(user)
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(screen.getByText('Create New Batch')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
    await user.click(submit())
    expect(await screen.findByRole('button', { name: 'Creating…' })).toBeDisabled()
  })
})
