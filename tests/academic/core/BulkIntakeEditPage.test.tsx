// Bulk Intake Edit: docs/academic-unit-tests/1-academic-core/BULK_INTAKE_EDIT_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf } from '../../helpers/ui'
import { ALL, NEVER, dateIn, fail, setDate, show } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPatch: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
vi.mock('@/components/DatePicker', () => ({ default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <input value={value} onChange={e => onChange(e.target.value)} /> }))
import Page from '@/app/academic/bulk-intake-edit/page'
import { useIntake } from '@/hooks/academic/useIntakes'
import { guardLeave } from '@/lib/leaveGuard'

const T = 'T00:00:00'
const row = (n: string, code: number, description: string, semCode: number, t1 = '2027-03-30') => ({
  intakeGuid: `i${n}`, intakeCode: code, description, academicCalendarGuid: `c${n}`, semCode,
  semesterStartDate: `2027-02-01${T}`, semesterEndDate: `2027-05-31${T}`, term1StartDate: `2027-02-01${T}`, term1EndDate: t1 + T, term2StartDate: `2027-04-01${T}`, term2EndDate: `2027-05-31${T}`,
  admissionStartDate: null, admissionLateFeeDate: null, admissionEndDate: null, reentryStartDate: null, reentryLateFeeDate: null, reentryEndDate: null, lumpsumDate: null,
  resitStartDate: null, resitEndDate: null, finalExamStartDate: null, finalExamEndDate: null, clearanceDate: null,
})
const ROWS = [row('1', 20271, 'Spring 2027', 1), row('2', 20262, 'Fall 2026', 2, '2027-03-15'), row('3', 20261, 'Spring 2026', 2)]
const URL_ = '/api/v1/academic/intakes/calendar-batch'

beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '')
  perms.value = { ...ALL }
  api.apiGet.mockResolvedValue(ROWS)
})
const tick = (code: number) => fireEvent.click(within(screen.getByText(String(code), { selector: 'td, td *' }).closest('tr') as HTMLElement).getByRole('checkbox'))
const save = () => screen.getByRole('button', { name: /Save Changes/ })
async function open() {
  const ui = show(<Page />)
  await screen.findByText('Fall 2026')
  return ui
}

describe('the list', () => {
  it('one row per intake and semester, with its dates', async () => {
    await open()
    expect(api.apiGet).toHaveBeenCalledTimes(1)
    expect(api.apiGet).toHaveBeenCalledWith(URL_)
    expect(screen.getByText('Fall 2026').closest('tr')).toHaveTextContent('15/03/2027')
  })
  it('loading, empty, failed and not allowed', async () => {
    api.apiGet.mockReturnValueOnce(NEVER)
    let ui = show(<Page />); expect(screen.getByText('Loading records…')).toBeInTheDocument(); ui.unmount()
    api.apiGet.mockResolvedValueOnce([])
    ui = show(<Page />); expect(await screen.findByText('No data yet')).toBeInTheDocument(); ui.unmount()
    api.apiGet.mockImplementationOnce(() => fail('No admission intake found.'))
    ui = show(<Page />)
    expect(await screen.findByText("Couldn't load the calendar")).toBeInTheDocument()
    expect(screen.getByText('No admission intake found.')).toBeInTheDocument()
    expect(screen.queryByText('No data yet')).toBeNull(); ui.unmount()
    perms.value = {}
    show(<Page />); expect(await screen.findByText('No permission to view calendar records')).toBeInTheDocument()
  })
  it('searches by code, description or semester, and the heading box ticks what is showing', async () => {
    const { user } = await open()
    await user.type(screen.getByPlaceholderText(/Search by intake code/), 'sem 2')
    expect(screen.queryByText('Spring 2027')).toBeNull()
    await user.click(screen.getAllByRole('checkbox')[0])
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    await user.clear(screen.getByPlaceholderText(/Search by intake code/))
    await user.type(screen.getByPlaceholderText(/Search by intake code/), 'fall')
    expect(screen.queryByText('Spring 2026')).toBeNull()
  })
  it('without the edit permission there is no panel or tick box', async () => {
    perms.value = { get: true }
    await open()
    expect(screen.queryByText('Edit Calendar Dates')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
})

describe('the panel', () => {
  it('shows the ticked row; nothing changed means nothing to save', async () => {
    await open()
    expect(screen.getByText(/Select an intake.s checkbox below/)).toBeInTheDocument()
    tick(20262)
    expect(dateIn('Term 1 End Date')).toHaveValue('2027-03-15')
    expect(dateIn('Admission Start Date')).toHaveValue('')
    expect(save()).toBeDisabled()
  })
  it('changes one date on every ticked row and leaves their other dates alone', async () => {
    api.apiPatch.mockResolvedValue(ROWS)
    const { user } = await open()
    tick(20271); tick(20262)
    expect(screen.getByText(/You've selected 2 intakes/)).toBeInTheDocument()
    expect(dateIn('Term 1 End Date')).toHaveValue('2027-03-30')
    setDate('Lumpsum Date', '2027-02-10')
    expect(screen.getByText('2 of 2 selected rows changed')).toBeInTheDocument()
    await user.click(save())
    const pop = within(document.querySelector('.confirm-modal-pop') as HTMLElement)
    expect(pop.getByText(/about to overwrite the calendar dates for/)).toHaveTextContent("2 intakes at once. This can't be undone.")
    expect(pop.getAllByText('Lumpsum Date')).toHaveLength(2)
    expect(pop.getAllByText('10/02/2027')).toHaveLength(2)
    await user.click(pop.getByRole('button', { name: /Confirm & Update/ }))
    expect(await screen.findByText('Updated 2 calendar entries successfully.')).toBeInTheDocument()
    expect(api.apiPatch).toHaveBeenCalledWith(URL_, [{ ...ROWS[0], lumpsumDate: `2027-02-10${T}` }, { ...ROWS[1], lumpsumDate: `2027-02-10${T}` }])
  })
  it('names the row an error comes from, and counts the others', async () => {
    const { user } = await open()
    tick(20262); tick(20261)
    setDate('Term 1 End Date', '2027-01-01')
    expect(within(fieldOf('Term 1 End Date')).getByText('Intake 20262 Sem 2: Term 1 End Date must be on or after Term 1 Start Date (+1 more row)')).toBeInTheDocument()
    await user.click(save())
    expect(screen.queryByText('Confirm Calendar Update')).toBeNull()
  })
  it('checks the required dates and every order rule; the same day is fine', async () => {
    await open()
    tick(20271)
    for (const f of ['Semester Start Date', 'Semester End Date', 'Term 1 Start Date', 'Term 1 End Date', 'Term 2 Start Date', 'Term 2 End Date']) {
      const was = dateIn(f).value
      setDate(f, ''); expect(screen.getByText(`${f} is required`)).toBeInTheDocument(); setDate(f, was)
    }
    for (const [start, end] of [['Term 2 Start Date', 'Term 2 End Date'], ['Admission Start Date', 'Admission Late Fee Date'], ['Admission Late Fee Date', 'Admission End Date'], ['Re-entry Start Date', 'Re-entry Late Fee Date'], ['Re-entry Start Date', 'Re-entry End Date'], ['Resit Start Date', 'Resit End Date'], ['Final Exam Start Date', 'Final Exam End Date']]) {
      setDate(start, '2027-04-02'); setDate(end, '2027-04-01')
      expect(screen.getByText(`${end} must be on or after ${start}`)).toBeInTheDocument()
      setDate(end, '2027-04-02')
      expect(screen.queryByText(`${end} must be on or after ${start}`)).toBeNull()
    }
  })
  it('unticking a row, and Reset, drop the changes', async () => {
    const { user } = await open()
    tick(20271); setDate('Term 1 End Date', '2027-03-01')
    tick(20271); tick(20271)
    expect(dateIn('Term 1 End Date')).toHaveValue('2027-03-30')
    setDate('Term 1 End Date', '2027-03-01')
    await user.click(screen.getByRole('button', { name: /Reset/ }))
    expect(screen.getByText('0 selected')).toBeInTheDocument()
    expect(screen.queryByText('01/03/2027')).toBeNull()
  })
})

describe('saving', () => {
  async function change() {
    const ui = await open()
    tick(20271); tick(20262); setDate('Term 1 End Date', '2027-03-15')
    await ui.user.click(save())
    return ui
  }
  it('sends only changed rows, then shows what the server sent back', async () => {
    const after = [{ ...ROWS[0], term1EndDate: `2027-03-15${T}` }, ROWS[1], ROWS[2]]
    api.apiPatch.mockResolvedValue(after)
    const { user } = await change()
    await user.click(screen.getByRole('button', { name: /Confirm & Update/ }))
    expect(await screen.findByText('Updated 1 calendar entry successfully.')).toBeInTheDocument()
    expect(api.apiPatch.mock.calls[0][1]).toEqual([after[0]])
    expect(screen.getByText('Spring 2027').closest('tr')).toHaveTextContent('15/03/2027')
    expect(screen.getByText('0 selected')).toBeInTheDocument()
  })
  it('can’t be confirmed again or closed while it runs', async () => {
    api.apiPatch.mockReturnValue(NEVER)
    const { user } = await change()
    await user.click(screen.getByRole('button', { name: /Confirm & Update/ }))
    expect(screen.getByRole('button', { name: 'Updating…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(document.querySelector('.confirm-modal-pop .modal-close')).toBeDisabled()
  })
  it('Cancel saves nothing; a failure keeps the changes and isn’t retried', async () => {
    api.apiPatch.mockImplementation(() => fail('Row 1 is locked.'))
    const { user } = await change()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.apiPatch).not.toHaveBeenCalled()
    await user.click(save())
    await user.click(screen.getByRole('button', { name: /Confirm & Update/ }))
    expect(await screen.findByText("Couldn't Update Calendar")).toBeInTheDocument()
    expect(screen.getByText('Row 1 is locked.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/ }))
    expect(screen.getByText('Confirm Calendar Update')).toBeInTheDocument()
    expect(api.apiPatch).toHaveBeenCalledTimes(1)
    expect(dateIn('Term 1 End Date')).toHaveValue('2027-03-15')
  })
  it('Intake Master’s View and Edit get the new dates', async () => {
    let calls = 0
    api.apiGet.mockImplementation((u: string) => u === URL_ ? Promise.resolve(ROWS) : Promise.resolve({ description: `version ${++calls}` }))
    api.apiPatch.mockResolvedValue(ROWS)
    const One = () => <p>{useIntake('i1', true).data?.description ?? 'nothing yet'}</p>
    const before = show(<One />); await screen.findByText('version 1'); before.unmount()
    const page = show(<Page />, before.client)
    await screen.findByText('Fall 2026')
    tick(20271); setDate('Term 1 End Date', '2027-03-15')
    await page.user.click(save())
    await page.user.click(screen.getByRole('button', { name: /Confirm & Update/ }))
    await screen.findByText('Calendar Updated!')
    page.unmount()
    show(<One />, before.client)
    expect(screen.getByText('nothing yet')).toBeInTheDocument() // the old dates never show
    expect(await screen.findByText('version 2')).toBeInTheDocument()
  })
})

describe('leaving the page', () => {
  it('asks only when dates have been changed', async () => {
    await open()
    const go = vi.fn()
    guardLeave(go); expect(go).toHaveBeenCalledTimes(1)
    tick(20271)
    guardLeave(go); expect(go).toHaveBeenCalledTimes(2)
    setDate('Term 1 End Date', '2027-03-15')
    guardLeave(go)
    expect(await screen.findByRole('button', { name: 'Discard & leave' })).toBeInTheDocument()
    expect(go).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(dateIn('Term 1 End Date')).toHaveValue('2027-03-15')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Discard & leave' })).toBeNull())
  })
})
