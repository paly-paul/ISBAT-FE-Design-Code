// The shared rule for View / Edit pop-ups (src/hooks/useRecordPopups.ts) on the
// real Academic pages: the record loads on every open, the list on every close.
import type { ComponentType } from 'react'
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor } from '../helpers/ui'
import { ALL, NEVER, rowAction, rowOf, show } from './core/helpers'
import { codeBox, descBox, fee, fullOf, line, lists, nameBox, prog, setIn } from './programme-master/helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiPostForm: vi.fn(), apiPutForm: vi.fn() }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => ALL }))
import IntakePage from '@/app/academic/intake-master/page'
import BatchPage from '@/app/academic/batch-management/page'
import TagPage from '@/app/academic/repetition-tag/page'
import UnitPage from '@/app/academic/course-units/page'
import ProgrammePage from '@/app/academic/programme-master/page'
import ApprovalPage from '@/app/academic/programme-approval/page'
import FeePage from '@/app/academic/fee-structure/page'
import TimetablePage from '@/app/academic/timetable/page'
import EventPage from '@/app/student/event-management/page'
import AnnouncementPage from '@/app/student/announcement-management/page'

type Serve = (url: string) => unknown
const serve = (f: Serve) => api.apiGet.mockImplementation((u: string) => { const r = f(u); return r instanceof Promise ? r : Promise.resolve(r !== undefined ? r : lists(u) ?? null) })
const calls = (re: RegExp) => api.apiGet.mock.calls.filter(c => re.test(c[0] as string)).length
const page = (...items: object[]) => ({ items, totalCount: items.length, totalPages: 1 })
const closeTop = async (user: ReturnType<typeof show>['user']) => user.click(document.querySelector('.modal-close') as HTMLElement)
const quiet = () => new Promise(r => setTimeout(r, 30))
beforeEach(() => { vi.clearAllMocks(); window.history.replaceState(null, '') })

const INTAKE = { intakeGuid: 'g1', intakeCode: 20261, description: 'Spring 2026', financialYear: 2026, examYear: 2026, intakes: 1, examMonth: 5, month: 'May', durationInWeeks: 19, currentIntake: true, currentAdmissionIntake: false, academicCalendar: [] }
const BATCH = { batchGuid: 'b1', batchCode: 'BAT1', description: 'x', programGuid: 'p1', active: 1 }
const TAG = { courseUnitRepetitionGuid: 'r1', tagCode: 'RT1', tagName: 'Tag one', programLevelGuid: 'l1' }
const UNIT = { courseUnitGuid: 'u1', courseUnitCode: 'CU1', courseUnitName: 'Unit 1', maxCredits: 3, outlines: [] }
const EVENT = { eventGuid: 'e1', subject: 'Gala', eventDate: '2026-10-15T00:00:00Z', eventBody: 'Ground' }
const ANN = { announcementGuid: 'a1', subject: 'Rules', isGlobal: true, announceDate: '2026-12-01T00:00:00Z', announcementBody: 'Hi' }
const CASES: [string, ComponentType, string, RegExp, RegExp, Serve][] = [
  ['Batch Management', BatchPage, 'BAT1', /batches\/b1$/, /batches\/?(filtered|paged|list)?\?/, u => /batches\/b1$/.test(u) ? BATCH : /filter-options/.test(u) ? {} : /batches/.test(u) ? page(BATCH) : undefined],
  ['Repetition Tag', TagPage, 'RT1', /course-unit-repetitions\/r1$/, /course-unit-repetitions\?/, u => /repetitions\/r1$/.test(u) ? TAG : /repetitions\?/.test(u) ? page(TAG) : undefined],
  ['Course Units', UnitPage, 'CU1', /courseunits\/u1/, /courseunits\?/, u => /courseunits\/u1/.test(u) ? UNIT : /courseunits\?/.test(u) ? page(UNIT) : undefined],
  ['Programme Master', ProgrammePage, 'BIT1', /full-details/, /program-master\?/, u => /full-details/.test(u) ? fullOf(1) : /program-master\?/.test(u) ? page(prog(1)) : undefined],
  ['Programme Approval', ApprovalPage, 'BIT1', /full-details/, /not-approved\?/, u => /full-details/.test(u) ? fullOf(1) : /not-approved\?/.test(u) ? page(prog(1)) : undefined],
  ['Fee Structure', FeePage, 'FEE1', /structure\/hd\/h1$/, /fee-structure\?/, u => /hd\/h1$/.test(u) ? fee(1) : /fee-lines/.test(u) ? [line(1, 100)] : /fee-structure\?/.test(u) ? page(fee(1)) : undefined],
  ['Event Management', EventPage, 'Gala', /events\/e1$/, /events\?/, u => /events\/e1$/.test(u) ? EVENT : /events\?/.test(u) ? { ...page(EVENT), events: [EVENT] } : undefined],
  ['Announcement Management', AnnouncementPage, 'Rules', /announcements\/a1$/, /announcements\?/, u => /announcements\/a1$/.test(u) ? ANN : /announcements\?/.test(u) ? { ...page(ANN), announcements: [ANN] } : undefined],
]

describe('every open and close', () => {
  it.each(CASES)('%s: View loads the record each time, and closing reloads the list once', async (_n, Page, row, record, list, server) => {
    serve(server)
    const { user } = show(<Page />)
    await screen.findByText(row)
    const before = calls(list)
    expect(calls(record)).toBe(0)
    for (const n of [1, 2]) {
      await rowAction(row, 'View')
      await waitFor(() => expect(calls(record)).toBe(n))
      await waitFor(() => expect(document.querySelector('.modal, .drawer')).not.toHaveTextContent('Loading'))
      await closeTop(user)
      await waitFor(() => expect(calls(list)).toBe(before + n))
      await quiet()
      expect([calls(record), calls(list)]).toEqual([n, before + n])
    }
  })
  it('Intake Master: the current-intake card stays while its View reloads', async () => {
    serve(u => u.endsWith('/intakes/g1') ? INTAKE : u.includes('/intakes?') ? page(INTAKE) : u.endsWith('/intakes/dropdown') ? [INTAKE] : undefined)
    const { user } = show(<IntakePage />)
    await screen.findByText('20261')
    await waitFor(() => expect(calls(/intakes\/g1$/)).toBe(1))
    for (const n of [1, 2]) {
      await rowAction('20261', 'View')
      await waitFor(() => expect(calls(/intakes\/g1$/)).toBe(1 + n))
      await closeTop(user)
      await waitFor(() => expect(calls(/\/intakes\?/)).toBe(1 + n))
    }
  })
})

describe('Programme Master with a second user', () => {
  let saved: ReturnType<typeof fullOf>
  const server: Serve = u => /full-details/.test(u) ? saved : /program-master\?/.test(u) ? page(prog(1, { programName: saved.programName })) : undefined
  beforeEach(() => { saved = fullOf(1); serve(server) })

  it('Edit waits for the record, then shows the other user’s change; closing updates the row', async () => {
    const { user } = show(<ProgrammePage />)
    await screen.findByText('BIT1'); await rowAction('BIT1', 'Edit')
    await waitFor(() => expect(nameBox()).toHaveValue('Info Tech 1'))
    await closeTop(user)
    await waitFor(() => expect(document.querySelector('.modal')).toBeNull())

    saved = fullOf(1, { programName: 'Renamed by user 2' })
    let arrive!: (v: unknown) => void
    serve(u => /full-details/.test(u) ? new Promise(r => { arrive = r }) : server(u))
    await rowAction('BIT1', 'Edit'); await quiet()
    expect(screen.queryByDisplayValue('Info Tech 1')).toBeNull()
    arrive(saved)
    await waitFor(() => expect(nameBox()).toHaveValue('Renamed by user 2'))
    expect(codeBox()).toHaveValue('BIT1')
    serve(server)
    await closeTop(user)
    await waitFor(() => expect(rowOf('BIT1')).toHaveTextContent('Renamed by user 2'))
  })
  it('View → Edit loads the record again without reloading the list', async () => {
    const { user } = show(<ProgrammePage />)
    await screen.findByText('BIT1'); await rowAction('BIT1', 'View')
    await screen.findByText('Course Unit Allocation')
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    await waitFor(() => expect(nameBox()).toHaveValue('Info Tech 1'))
    expect([calls(/full-details/), calls(/program-master\?/)]).toEqual([2, 1])
  })
  it('Add opens and closes without extra calls', async () => {
    const { user } = show(<ProgrammePage />)
    await screen.findByText('BIT1'); await user.click(screen.getByRole('button', { name: /Add Programme/ }))
    await closeTop(user); await quiet()
    expect(calls(/program-master\?/)).toBe(1)
  })
})

describe('Fee Structure', () => {
  it('Edit takes its fields from the record, not the row; a save reloads the list once', async () => {
    serve(u => /hd\/h1$/.test(u) ? fee(1, { feeDesc: 'Changed by user 2' }) : /fee-lines/.test(u) ? [line(1, 100)] : /fee-structure\?/.test(u) ? page(fee(1)) : undefined)
    api.apiPut.mockResolvedValue(fee(1))
    const { user } = show(<FeePage />)
    await screen.findByText('FEE1'); await rowAction('FEE1', 'Edit')
    await waitFor(() => expect(descBox()).toHaveValue('Changed by user 2'))
    setIn(descBox(), 'Mine'); await user.click(screen.getByRole('button', { name: /Save Fee Structure/ }))
    await screen.findByText('Fee Structure Updated!')
    await waitFor(() => expect(calls(/fee-structure\?.*pageSize=10/)).toBe(2))
    await user.click(document.querySelector('.modal .btn-primary') as HTMLElement); await quiet()
    expect(calls(/fee-structure\?.*pageSize=10/)).toBe(2)
  })
})

describe('Timetable', () => {
  const entry = (more = {}) => ({ timetableGuid: 't1', term: 1, batchTimeGuid: 'bt1', batchTimeName: 'Day', timeSlotGuid: 's1', timeSlotCode: '1', startTime: '09:00', endTime: '11:00', weekDayGuid: 'd1', dayCode: 'MON', dayName: 'Monday', dayOrder: 1, roomGuid: 'rm1', roomCode: 'RM1', roomLocation: null, roomCapacity: 40, lecturerGuid: 'le1', lecturerName: 'Ann', load: 3, url: 'https://old.example.com', headCount: 20, batches: [{ courseUnitGuid: 'u1', courseUnitCode: 'CU1', courseUnitName: 'Unit 1', batchGuid: 'b1', batchCode: 'BAT1', semesterGuid: 'x1', semesterName: null, studentCount: 20 }], ...more })
  let entries: object[]
  const server: Serve = u => u.endsWith('/timetables/intakes') ? { currentIntakeGuid: 'i1', nextIntakeGuid: null, editableIntakeGuids: ['i1'] }
    : u.includes('/batchtimes/dropdown') ? [{ batchTimeGuid: 'bt1', batchTime: 'Day' }]
    : u.includes('/timetables/lecturers') ? [{ employeeGuid: 'le1', empName: 'Ann' }]
    : u.includes('/rooms/available') ? [{ roomGuid: 'rm1', roomCode: 'RM1', capacity: 40 }]
    : u.includes('/by-lecturer') ? { lecturerGuid: 'le1', lecturerName: 'Ann', totalLoad: 3, entries } : undefined
  const BY = /by-lecturer/
  const url = () => screen.getByPlaceholderText('https://teams.microsoft.com/…')
  async function open() {
    entries = [entry()]; serve(server)
    const ui = show(<TimetablePage />)
    await waitFor(() => expect(calls(/timetables\/lecturers/)).toBeGreaterThan(0))
    await pickOptionFor(ui.user, 'Lecturer', 'Ann')
    await waitFor(() => expect(document.querySelector('tbody .act-trigger')).not.toBeNull())
    return ui
  }
  const edit = async (user: ReturnType<typeof show>['user']) => {
    await user.click(document.querySelector('tbody .act-trigger') as HTMLElement)
    await user.click(screen.getAllByRole('button', { name: /^Edit$/ }).at(-1)!)
  }
  it('Edit reloads the calendar first, and closing reloads it again', async () => {
    const { user } = await open()
    expect(calls(BY)).toBe(1)
    entries = [entry({ url: 'https://new.example.com' })]
    await edit(user)
    await waitFor(() => expect(url()).toHaveValue('https://new.example.com'))
    expect(calls(BY)).toBe(2)
    await closeTop(user)
    await waitFor(() => expect(calls(BY)).toBe(3))
  })
  it('closing while it loads opens nothing', async () => {
    const { user } = await open()
    serve(u => BY.test(u) ? NEVER : server(u))
    await edit(user)
    expect(await screen.findByText('Loading slot details…')).toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('a session someone removed says so', async () => {
    const { user } = await open()
    entries = []
    await edit(user)
    expect(await screen.findByText('This session is no longer on this timetable.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
