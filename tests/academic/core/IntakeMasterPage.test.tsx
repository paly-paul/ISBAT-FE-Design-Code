// Intake Master: docs/academic-unit-tests/1-academic-core/INTAKE_MASTER_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor, shownIn } from '../../helpers/ui'
import { ALL, NEVER, dateIn, fail, openFilter, params, pickFilter, rowAction, setDate, show, wait } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
vi.mock('@/components/DatePicker', () => ({ default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <input value={value} onChange={e => onChange(e.target.value)} /> }))
import Page from '@/app/academic/intake-master/page'

const CAL = {
  academicCalendarGuid: 'c1', semCode: 1, semesterStartDate: '2026-02-01T00:00:00', semesterEndDate: '2026-05-31T00:00:00',
  term1StartDate: '2026-02-01T00:00:00', term1EndDate: '2026-03-30T00:00:00', term2StartDate: '2026-04-01T00:00:00', term2EndDate: '2026-05-31T00:00:00',
}
const intake = (guid: string, code: number, description: string, more = {}) => ({
  intakeGuid: guid, intakeCode: code, description, financialYear: Math.floor(code / 10), examYear: Math.floor(code / 10), intakes: code % 10, examMonth: 5, month: 'May',
  durationInWeeks: 19, lastDateForReRegistration: '2026-06-15T00:00:00', grievanceStartDate: '2026-06-01T00:00:00', grievanceEndDate: '2026-06-10T00:00:00',
  currentIntake: false, currentAdmissionIntake: false, academicCalendar: [CAL], ...more,
})
const SPRING = intake('g1', 20261, 'Spring 2026', { currentIntake: true })
const FALL = intake('g2', 20262, 'Fall 2026', { currentAdmissionIntake: true })
const OLD = intake('g3', 20252, 'Fall 2025')
let rows = [SPRING, FALL, OLD]
type Over = (url: string) => unknown
function serve(over: Over = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url)
    if (o !== undefined) return o
    if (url.endsWith('/financial-years')) return Promise.resolve([2026, 2025])
    if (url.endsWith('/dropdown')) return Promise.resolve(rows)
    if (url.includes('/intakes?')) return Promise.resolve({ items: rows, totalCount: rows.length })
    return Promise.resolve(rows.find(r => url.endsWith(`/${r.intakeGuid}`)))
  })
}
const listCalls = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes('/intakes?'))
const SEARCH = 'Search by code or description…'
const table = () => within(document.querySelector('table') as HTMLElement)
// "Spring 2026" is also on the card, so rows are found by their code.
const byCode = (c: number) => table().getByText(String(c)).closest('tr') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15T09:00:00') })
  window.history.replaceState(null, '')
  rows = [SPRING, FALL, OLD]
  perms.value = { ...ALL }
  serve()
})
afterEach(() => { vi.useRealTimers() })

describe('the list and cards', () => {
  it('shows both current intakes and every row', async () => {
    show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    expect(byCode(20261)).toHaveTextContent('20261Spring 20262026–2710/06/202615/06/2026 Current—')
    expect(byCode(20262)).toHaveTextContent(/— Current$/)
    const academic = screen.getByText('Current Academic Intake').parentElement as HTMLElement
    await waitFor(() => expect(academic).toHaveTextContent('Sem Start01/02/2026Term 1 End30/03/2026Sem End31/05/2026'))
    const admission = screen.getByText('Current Admission Intake').parentElement as HTMLElement
    expect(admission).toHaveTextContent('Fall 2026')
    expect(admission).toHaveTextContent('Grievance Window01/06/2026 – 10/06/2026Last Re-registration Date15/06/2026')
  })
  it('an empty or invalid date is a dash', async () => {
    rows = [intake('g9', 20271, 'Spring 2027', { grievanceEndDate: null, lastDateForReRegistration: 'soon' })]
    show(<Page />)
    await waitFor(() => expect(byCode(20271)).toHaveTextContent('2027–28————'))
  })
  it('says when no intake is current, and when there are none', async () => {
    rows = []
    show(<Page />)
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
    expect(await screen.findByText('No intake is currently flagged as the active academic intake.')).toBeInTheDocument()
    expect(screen.getByText('No intake is currently flagged as the active admission intake.')).toBeInTheDocument()
  })
  it('while loading, neither the cards nor the list claim to be empty', () => {
    serve(() => NEVER)
    show(<Page />)
    expect(screen.getByText('Loading records…')).toBeInTheDocument()
    expect(screen.getAllByText('Loading…')).toHaveLength(2)
    expect(screen.queryByText(/No intake is currently flagged/)).toBeNull()
  })
  it('a failed load says so, with the reason', async () => {
    serve(() => fail('Academic service is down'))
    show(<Page />)
    expect(await screen.findByText("Couldn't load intakes")).toBeInTheDocument()
    expect(screen.getByText('Academic service is down')).toBeInTheDocument()
    expect(screen.queryByText('No data yet')).toBeNull()
    expect(await screen.findByText('Couldn’t load the current academic intake: Academic service is down')).toBeInTheDocument()
    expect(screen.getByText('Couldn’t load the current admission intake: Academic service is down')).toBeInTheDocument()
  })
  it('follows the permissions', async () => {
    perms.value = { get: true }
    const first = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /New Intake/ })).toBeNull()
    fireEvent.click(within(byCode(20252)).getAllByRole('button')[0])
    expect(await screen.findByRole('button', { name: 'View' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    first.unmount()
    perms.value = {}
    show(<Page />)
    expect(await screen.findByText('No permission to view records')).toBeInTheDocument()
  })
})

describe('search and filters', () => {
  it('needs two letters and sends one request once the typing pauses', async () => {
    const { user } = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    const before = listCalls().length
    await user.type(screen.getByPlaceholderText(SEARCH), 's')
    await wait(400)
    expect(listCalls()).toHaveLength(before)
    await user.type(screen.getByPlaceholderText(SEARCH), 'pring')
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    expect(screen.queryByText('No matches')).toBeNull()
    await waitFor(() => expect(listCalls()).toHaveLength(before + 1))
    expect(params(listCalls().at(-1)!)).toEqual({ page: '1', pageSize: '10', search: 'spring' })
  })
  it('picking a result opens View and clears the search', async () => {
    const { user } = show(<Page />)
    await user.type(await screen.findByPlaceholderText(SEARCH), 'fall')
    await user.click(await screen.findByRole('button', { name: /20252.*Fall 2025/ }))
    expect(await screen.findByText('Intake Details')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(SEARCH)).toHaveValue('')
  })
  it('filters Fin. Year on the server, loading its choices when first opened', async () => {
    show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    expect(api.apiGet).not.toHaveBeenCalledWith('/api/v1/academic/intakes/financial-years')
    openFilter('Fin. Year')
    fireEvent.click(await screen.findByText('2025–26', { selector: 'label, label *' }))
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(params(listCalls().at(-1)!)).toMatchObject({ financialYear: '2025', page: '1' }))
  })
  it('"Current" on both flags keeps only intakes that are both', async () => {
    show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await pickFilter('Academic', 'Current')
    await waitFor(() => expect(params(listCalls().at(-1)!)).toMatchObject({ currentIntake: 'true' }))
    rows = [SPRING, FALL, { ...OLD, currentIntake: true, currentAdmissionIntake: true }]
    await pickFilter('Admission', 'Current')
    await waitFor(() => expect(params(listCalls().at(-1)!)).toMatchObject({ currentIntake: 'true', currentAdmissionIntake: 'true' }))
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    expect(table().queryByText('20261')).toBeNull()
  })
  it('steps back a page when the last row on the last page is deleted', async () => {
    let total = 11
    serve(u => u.includes('/intakes?') ? Promise.resolve({ items: params(u).page === '2' && total === 10 ? [] : [OLD], totalCount: total }) : undefined)
    api.apiDelete.mockImplementation(() => { total = 10; return Promise.resolve(true) })
    const { user } = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await waitFor(() => expect(params(listCalls().at(-1)!).page).toBe('2'))
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await rowAction('20252', 'Delete')
    await user.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!)
    expect(await screen.findByText('Intake deleted successfully')).toBeInTheDocument()
    await waitFor(() => expect(params(listCalls().at(-1)!).page).toBe('1'))
  })
})

describe('deleting', () => {
  it('Cancel deletes nothing; a refusal shows the server’s message', async () => {
    api.apiDelete.mockImplementation(() => fail('This intake is in use.'))
    const { user } = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await rowAction('20252', 'Delete')
    expect(screen.getByText('Delete Fall 2025?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.apiDelete).not.toHaveBeenCalled()
    await rowAction('20252', 'Delete')
    await user.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!)
    expect(api.apiDelete).toHaveBeenCalledWith('/api/v1/academic/intakes/g3')
    expect(await screen.findByText('This intake is in use.')).toBeInTheDocument()
  })
  it('says "Deleting…" while it runs', async () => {
    api.apiDelete.mockReturnValue(NEVER)
    const { user } = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await rowAction('20252', 'Delete')
    await user.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!)
    expect(await screen.findByRole('button', { name: 'Deleting…' })).toBeDisabled()
  })
})

describe('View', () => {
  it('shows the details and calendar with dates written as on the page', async () => {
    const { user } = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await rowAction('20252', 'View')
    const modal = () => document.querySelector('.modal') as HTMLElement
    await waitFor(() => expect(modal()).toHaveTextContent('Last Date for Re-registration15/06/2026'))
    expect(modal()).toHaveTextContent('Not Academic Intake')
    expect(modal()).toHaveTextContent('Not Admission Intake')
    await user.click(within(modal()).getByRole('tab', { name: /Planning Calendar/ }))
    expect(modal()).toHaveTextContent('Starts 01/02/2026')
    expect(modal()).toHaveTextContent('Semester/Term 1 Start Date01/02/2026')
    expect(modal()).toHaveTextContent('Admission Start Date—')
    expect(modal()).toHaveTextContent('Duration (weeks)17')
    expect(modal().textContent).not.toContain('2026-02-01')
    await user.click(within(modal()).getByRole('button', { name: 'Edit' }))
    expect(await screen.findByText(/Edit Intake —/)).toBeInTheDocument()
  })
  it('no Edit button without the permission; a failure gives the reason', async () => {
    perms.value = { get: true }
    const first = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await rowAction('20252', 'View')
    await screen.findByText('Not Academic Intake')
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    first.unmount()
    serve(u => u.endsWith('/g3') ? fail('x') : undefined)
    show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await rowAction('20252', 'View')
    expect(await screen.findByText("Couldn't Load Intake")).toBeInTheDocument()
  })
})

describe('the form', () => {
  async function openNew() {
    const ui = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await ui.user.click(screen.getByRole('button', { name: /New Intake/ }))
    return ui
  }
  async function step1(user: Awaited<ReturnType<typeof openNew>>['user'], season = 'Fall') {
    await pickOptionFor(user, 'Financial Year', 'Next Year (2027)')
    await pickOptionFor(user, 'Intakes', season)
    await pickOptionFor(user, 'Exam Month', 'June')
    setDate('Last Date for Re-registration', '2027-07-01')
    setDate('Grievance Start Date', '2027-06-01')
    setDate('Grievance End Date', '2027-06-10')
  }
  const next = (user: Awaited<ReturnType<typeof openNew>>['user']) => user.click(screen.getByRole('button', { name: /Continue/ }))
  function semester(s = '2027-02-01', t1 = '2027-03-30', t2 = '2027-04-01', e = '2027-05-31') {
    setDate('Semester/Term 1 Start Date', s); setDate('Term 1 End Date', t1); setDate('Term 2 Start Date', t2); setDate('Semester/Term 2 End Date', e)
  }

  it('step 1: year choices, filled-in values and required fields', async () => {
    const { user } = await openNew()
    await next(user)
    for (const m of ['Description is required', 'Financial Year is required', 'Exam Year is required', 'Please select an Exam Month', 'Intakes is required', 'Last Date for Re-registration is required', 'Grievance Start Date is required', 'Grievance End Date is required']) {
      expect(screen.getByText(m)).toBeInTheDocument()
    }
    await user.click(within(fieldOf('Financial Year')).getAllByRole('button')[0])
    expect([...document.querySelectorAll('.ss-drop [title]')].map(e => e.getAttribute('title'))).toEqual(['Current Year (2026)', 'Next Year (2027)'])
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Next Year (2027)'))
    await pickOptionFor(user, 'Intakes', 'Fall')
    expect(shownIn('Exam Year')).toBe('Next Year (2027)')
    expect(within(fieldOf('Intake Code')).getByRole('textbox')).toHaveValue('20272')
    expect(within(fieldOf('Intake Code')).getByRole('textbox')).toHaveAttribute('readonly')
    const description = within(fieldOf('Description')).getByRole('textbox')
    expect(description).toHaveValue('Fall 2027')
    fireEvent.change(description, { target: { value: 'My intake' } })
    await pickOptionFor(user, 'Intakes', 'Spring')
    expect(description).toHaveValue('My intake')
    expect(within(fieldOf('Intake Code')).getByRole('textbox')).toHaveValue('20271')
  })
  it('grievance dates out of order are flagged at once; the same day is fine', async () => {
    await openNew()
    setDate('Grievance Start Date', '2027-06-10')
    setDate('Grievance End Date', '2027-06-01')
    expect(screen.getByText('Grievance End Date must be on or after the Grievance Start Date')).toBeInTheDocument()
    setDate('Grievance End Date', '2027-06-10')
    expect(screen.queryByText(/must be on or after the Grievance/)).toBeNull()
  })
  it('step 2: required dates, the earliest date for the season, and Back keeps everything', async () => {
    const { user } = await openNew()
    await step1(user, 'Spring')
    await next(user)
    await user.click(screen.getByRole('button', { name: /Save Intake/ }))
    for (const m of ['start date', 'term 1 end date', 'term 2 start date', 'end date']) expect(screen.getByText(`Semester 1 ${m} is required`)).toBeInTheDocument()
    setDate('Semester/Term 1 Start Date', '2026-09-30')
    expect(screen.getByText("Semester 1 start date can't be before 01-Oct-2026")).toBeInTheDocument()
    setDate('Semester/Term 1 Start Date', '2026-10-01')
    expect(screen.queryByText(/can't be before/)).toBeNull()
    await user.click(screen.getByRole('button', { name: /Back/ }))
    expect(within(fieldOf('Description')).getByRole('textbox')).toHaveValue('Spring 2027')
    await pickOptionFor(user, 'Intakes', 'Fall')
    await next(user)
    expect(dateIn('Semester/Term 1 Start Date')).toHaveValue('2026-10-01')
    setDate('Semester/Term 1 Start Date', '2026-12-31')
    expect(screen.getByText("Semester 1 start date can't be before 01-Jan-2027")).toBeInTheDocument()
  })
  it('step 2: every date-order rule, including the terms inside the semester', async () => {
    const { user } = await openNew()
    await step1(user)
    await next(user)
    const rule = (label: string, bad: string, good: string, message: string) => {
      setDate(label, bad); expect(screen.getByText(message)).toBeInTheDocument()
      setDate(label, good); expect(screen.queryByText(message)).toBeNull()
    }
    semester()
    expect(within(fieldOf('Duration (weeks)')).getByRole('textbox')).toHaveValue('17')
    rule('Semester/Term 2 End Date', '2027-01-20', '2027-05-31', 'Semester 1 end date must be on or after its start date')
    rule('Term 1 End Date', '2027-01-31', '2027-02-01', 'Semester 1 term 1 end date must be on or after the semester start date')
    rule('Term 2 Start Date', '2027-06-01', '2027-05-31', 'Semester 1 term 2 start date must be on or before the semester end date')
    rule('Admission Start Date', '2026-07-31', '2026-08-01', "Semester 1 admission start date can't be more than 6 months before the semester start date")
    rule('Admission Late Fee Date', '2026-07-01', '2026-10-01', 'Admission late fee date must be on or after the admission start date')
    rule('Admission End Date', '2026-09-01', '2026-10-01', 'Admission end date must be on or after the admission late fee date')
    setDate('Re-entry Start Date', '2027-01-10')
    rule('Re-entry Late Fee Date', '2027-01-09', '2027-01-10', 'Re-entry late fee date must be on or after the re-entry start date')
    rule('Re-entry End Date', '2027-01-09', '2027-01-10', 'Re-entry end date must be on or after the re-entry start date')
    setDate('Resit Start Date', '2027-06-10')
    rule('Resit End Date', '2027-06-09', '2027-06-10', 'Resit end date must be on or after the resit start date')
    setDate('Final Exam Start Date', '2027-06-10')
    rule('Final Exam End Date', '2027-06-09', '2027-06-10', 'Final exam end date must be on or after the final exam start date')
  })
  it('adds and removes semesters, opens the one with a mistake, and sends the longest length plus 2', async () => {
    api.apiPost.mockResolvedValue({})
    const { user } = await openNew()
    await step1(user)
    await next(user)
    expect(screen.queryByTitle('Remove semester')).toBeNull()
    semester()
    expect(screen.getByText('Starts 01/02/2027')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Add Semester/ }))
    await user.click(screen.getByRole('button', { name: /Add Semester/ }))
    expect(screen.getAllByTitle('Remove semester')).toHaveLength(3)
    await user.click(screen.getAllByTitle('Remove semester')[2])
    await user.click(screen.getByText('Semester 1'))
    await user.click(screen.getByRole('button', { name: /Save Intake/ }))
    expect(screen.getByText('Semester 2 Planning Calendar')).toBeInTheDocument()
    expect(screen.getByText('Semester 2 start date is required')).toBeInTheDocument()
    semester('2027-08-01', '2027-09-30', '2027-10-01', '2027-12-19')
    await user.click(screen.getByRole('button', { name: /Save Intake/ }))
    expect(await screen.findByText('Intake Created!')).toBeInTheDocument()
    const [url, body] = api.apiPost.mock.calls[0]
    expect(url).toBe('/api/v1/academic/intakes')
    expect(body).toMatchObject({ intakeCode: 20272, description: 'Fall 2027', financialYear: 2027, examYear: 2027, intakes: 2, examMonth: 6, month: 'June', durationInWeeks: 22, currentIntake: false })
    expect(body.academicCalendar).toHaveLength(2)
    expect(body.academicCalendar[0]).toMatchObject({
      semCode: 1, semesterStartDate: '2027-02-01T00:00:00', term1StartDate: '2027-02-01T00:00:00', term1EndDate: '2027-03-30T00:00:00',
      term2StartDate: '2027-04-01T00:00:00', semesterEndDate: '2027-05-31T00:00:00', term2EndDate: '2027-05-31T00:00:00', lumpsumDate: null, clearanceDate: null,
    })
  })
  it('warns when another intake is already current, and still saves', async () => {
    api.apiPost.mockResolvedValue({})
    const { user } = await openNew()
    await step1(user)
    expect(screen.queryByText(/is already the current/)).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: 'Academic Intake' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Spring 2026 (20261) is already the current academic intake.')
    await user.click(screen.getByRole('checkbox', { name: 'Admission Intake' }))
    expect(screen.getAllByRole('alert')[1]).toHaveTextContent('Fall 2026 (20262) is already the current admission intake.')
    await next(user)
    semester()
    await user.click(screen.getByRole('button', { name: /Save Intake/ }))
    await waitFor(() => expect(api.apiPost.mock.calls[0]?.[1]).toMatchObject({ currentIntake: true, currentAdmissionIntake: true }))
  })
  it('Edit: filled in, no warning about itself, sent to its own address; a refusal keeps what was typed', async () => {
    api.apiPut.mockImplementationOnce(() => fail('Intake code already exists.')).mockResolvedValue({})
    const { user } = show(<Page />)
    await waitFor(() => expect(table().getByText('20261')).toBeInTheDocument())
    await rowAction('20261', 'Edit')
    await screen.findByText(/Edit Intake —/)
    expect(screen.getByRole('checkbox', { name: 'Academic Intake' })).toBeChecked()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(dateIn('Grievance End Date')).toHaveValue('2026-06-10')
    fireEvent.change(within(fieldOf('Description')).getByRole('textbox'), { target: { value: 'Renamed' } })
    await next(user)
    expect(dateIn('Semester/Term 2 End Date')).toHaveValue('2026-05-31')
    await user.click(screen.getByRole('button', { name: /Update Intake/ }))
    expect(await screen.findByText("Couldn't Update Intake")).toBeInTheDocument()
    expect(screen.getByText('Intake code already exists.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/ }))
    await user.click(screen.getByRole('button', { name: /Update Intake/ }))
    expect(await screen.findByText('Intake Updated!')).toBeInTheDocument()
    expect(api.apiPut.mock.calls[1]).toEqual(['/api/v1/academic/intakes/g1', expect.objectContaining({ description: 'Renamed' })])
  })
  it('an old intake keeps its own year in the list', async () => {
    const { user } = show(<Page />)
    await waitFor(() => expect(table().getByText('20252')).toBeInTheDocument())
    await rowAction('20252', 'Edit')
    await screen.findByText(/Edit Intake —/)
    await user.click(within(fieldOf('Financial Year')).getAllByRole('button')[0])
    expect([...document.querySelectorAll('.ss-drop [title]')].map(e => e.getAttribute('title'))).toEqual(['2025', 'Current Year (2026)', 'Next Year (2027)'])
  })
  it('Saving… can’t be clicked again', async () => {
    api.apiPost.mockReturnValue(NEVER)
    const { user } = await openNew()
    await step1(user); await next(user); semester()
    await user.click(screen.getByRole('button', { name: /Save Intake/ }))
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
  })
  it('asks before throwing changes away, but not when nothing changed; clicking outside does nothing', async () => {
    const { user } = await openNew()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Create New Intake')).toBeNull()
    await user.click(screen.getByRole('button', { name: /New Intake/ }))
    setDate('Grievance Start Date', '2027-06-01')
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(screen.getByText('Create New Intake')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(await screen.findByRole('button', { name: 'Discard & close' }))
    await waitFor(() => expect(screen.queryByText('Create New Intake')).toBeNull())
  })
})
