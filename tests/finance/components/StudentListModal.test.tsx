// Finance Dashboard: part 2 "The forms and pop-ups" — the student list behind
// the Students Fully Cleared and Access Blocked cards
// (docs/finance-unit-tests/1-general/FINANCE_DASHBOARD_UNIT_TESTS.md).
// The list hooks and the campus/programme/semester/batch lists are stand-ins.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { renderUi } from '../../helpers/ui'
import type { DashboardStudentListParams } from '@/lib/api/finance/dashboard'

type Q = { data?: unknown; isError?: boolean; error?: unknown; refetch: () => void; isPlaceholderData?: boolean }
const lists: { cleared: Q; blocked: Q; params: DashboardStudentListParams[] } = { cleared: { refetch: vi.fn() }, blocked: { refetch: vi.fn() }, params: [] }
vi.mock('@/hooks/finance/useFinanceDashboard', () => ({
  useDashboardClearedStudents: (p: DashboardStudentListParams, on: boolean) => { if (on) lists.params.push(p); return lists.cleared },
  useDashboardBlockedStudents: (p: DashboardStudentListParams, on: boolean) => { if (on) lists.params.push(p); return lists.blocked },
}))
vi.mock('@/hooks/finance/useReportScopeOptions', () => ({
  useReportScopeOptions: () => ({
    campusesQuery: { isLoading: false }, programsQuery: { isFetching: false }, semestersQuery: { isFetching: false },
    batchesQuery: { isFetching: false, data: [{ batchGuid: 'b1', batchCode: 'BBA-24' }] },
    campusOptions: [{ value: 'c1', label: 'Kampala' }],
    programOptions: [{ value: 'p1', label: 'BBA (BBA)' }],
    semesterOptions: [{ value: 's1', label: 'Year 1 Sem 1' }],
    batchOptions: [{ value: 'b1', label: 'BBA-24' }],
  }),
}))

import { StudentListModal, type StudentListKind } from '@/app/finance/dashboard/_components/StudentListModal'

type User = ReturnType<typeof renderUi>['user']
const amt = { currencyCode: 'UGX', fee: 1000, collected: 1000, discount: 50 }
const cleared = (n = 2, over: Record<string, unknown> = {}) => ({
  items: Array.from({ length: Math.min(n, 15) }, (_, i) => ({ studentGuid: `g${i}`, studentName: `Student ${i}`, studentNumber: `SN${i}`, programName: i ? 'BBA' : null, amounts: [amt] })),
  totalCount: n, pageNumber: 1, pageSize: 15, generatedAt: '2026-12-09T14:32:10',
  totalsByCurrency: [{ currencyCode: 'UGX', fee: 2000, discount: 100, collected: 1900 }], ...over,
})
const blocked = (over: Record<string, unknown> = {}) => ({
  items: [{
    studentGuid: 'b1', studentName: 'Bob Blocked', studentNumber: 'SN9', programName: 'BIT', clearancePercent: 20,
    amounts: [{ currencyCode: 'USD', fee: 500, collected: 100, discount: 0, outstanding: 300, previousOutstanding: 100, totalOutstanding: 400 }],
  }],
  totalCount: 1, pageNumber: 1, pageSize: 15, generatedAt: '2026-12-09T09:05:00', blockedBelowPercent: 50,
  totalsByCurrency: [{ currencyCode: 'USD', fee: 500, discount: 0, collected: 100, outstanding: 300, previousOutstanding: 100, totalOutstanding: 400 }],
  ...over,
})

const onClose = vi.fn()
function open(kind: StudentListKind = 'cleared') {
  return renderUi(<StudentListModal kind={kind} intakeGuid="in1" intakeLabel="Jan 2026 (JAN26)" onClose={onClose} />)
}
const field = (label: string) => screen.getByText(label, { selector: 'label' }).closest('.fd-sl-field') as HTMLElement
const trigger = (label: string) => within(field(label)).getAllByRole('button')[0]
async function pick(user: User, label: string, option: string) {
  await user.click(trigger(label))
  const drop = document.querySelector('.ss-drop') as HTMLElement
  const byTitle = within(drop).queryByTitle(option)
  await user.click(byTitle ?? within(drop).getByLabelText(option))
  if (!byTitle) await user.click(document.body)
}
const lastParams = () => lists.params.at(-1)!
const openFilters = (user: User) => user.click(screen.getByRole('button', { name: /Filters/ }))

beforeEach(() => {
  onClose.mockClear()
  lists.params = []
  lists.cleared = { data: cleared(), refetch: vi.fn() }
  lists.blocked = { data: blocked(), refetch: vi.fn() }
})

describe('header and closing', () => {
  it('cleared: title and the intake name', () => {
    open()
    expect(screen.getByRole('dialog')).toHaveTextContent('Students Fully Cleared')
    expect(screen.getByText('Jan 2026 (JAN26)')).toBeInTheDocument()
  })
  it('blocked: title "Access Blocked"', () => {
    open('blocked')
    expect(screen.getByRole('dialog')).toHaveTextContent('Access Blocked')
    expect(screen.getByText('below 50% clearance')).toBeInTheDocument()
  })
  it('the ✕ closes it', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })
  it('asks for page 1 of 15, for the intake', () => {
    open()
    expect(lastParams()).toMatchObject({ intakeGuid: 'in1', pageNumber: 1, pageSize: 15 })
    expect(lastParams().search).toBeUndefined()
  })
})

describe('search and filters', () => {
  it('search is sent after a pause, trimmed, and goes back to page 1', async () => {
    lists.cleared = { data: cleared(40), refetch: vi.fn() }
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(lastParams().pageNumber).toBe(2)
    await user.type(screen.getByRole('searchbox', { name: 'Search students' }), ' ann ')
    expect(lastParams().search).toBeUndefined()
    await waitFor(() => expect(lastParams().search).toBe('ann'))
    expect(lastParams().pageNumber).toBe(1)
  })
  it('campus lists the campuses', async () => {
    const { user } = open()
    await openFilters(user)
    await user.click(trigger('Campus'))
    expect(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Kampala')).toBeInTheDocument()
  })
  it('the later filters wait for the one before', async () => {
    const { user } = open()
    await openFilters(user)
    expect(trigger('Programme')).toHaveTextContent('Choose a campus first')
    expect(trigger('Programme')).toBeDisabled()
    expect(trigger('Semesters')).toHaveTextContent('Choose a programme first')
    expect(trigger('Semesters')).toBeDisabled()
    expect(trigger('Batches')).toHaveTextContent('Choose a semester first')
    expect(trigger('Batches')).toBeDisabled()
  })
  it('each filter is sent, and the count badge shows how many are on', async () => {
    const { user } = open()
    await openFilters(user)
    await pick(user, 'Campus', 'Kampala')
    await pick(user, 'Programme', 'BBA (BBA)')
    await pick(user, 'Semesters', 'Year 1 Sem 1')
    await pick(user, 'Batches', 'BBA-24')
    await pick(user, 'Registration status', 'Yet to Clear')
    expect(lastParams()).toMatchObject({ campusGuid: 'c1', programGuid: 'p1', semesterGuids: ['s1'], batchGuids: ['b1'], regStatuses: [4] })
    expect(screen.getByLabelText('5 active')).toHaveTextContent('5')
  })
  it('changing the campus clears programme, semesters and batches', async () => {
    const { user } = open()
    await openFilters(user)
    await pick(user, 'Campus', 'Kampala')
    await pick(user, 'Programme', 'BBA (BBA)')
    await pick(user, 'Semesters', 'Year 1 Sem 1')
    expect(lastParams()).toMatchObject({ programGuid: 'p1', semesterGuids: ['s1'] })
    await pick(user, 'Campus', 'Kampala')
    expect(lastParams()).toMatchObject({ campusGuid: 'c1', programGuid: undefined, semesterGuids: undefined, batchGuids: undefined })
  })
  it('registration statuses offered: Registered (1), Yet to Register (2), Yet to Clear (4)', async () => {
    const { user } = open()
    await openFilters(user)
    await user.click(trigger('Registration status'))
    const drop = document.querySelector('.ss-drop') as HTMLElement
    for (const s of ['Registered', 'Yet to Register', 'Yet to Clear']) await user.click(within(drop).getByLabelText(s))
    expect(lastParams().regStatuses).toEqual([1, 2, 4])
  })
  it('"Clear all" clears search and filters', async () => {
    const { user } = open()
    expect(screen.queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument()
    await openFilters(user)
    await pick(user, 'Campus', 'Kampala')
    await user.type(screen.getByRole('searchbox', { name: 'Search students' }), 'ann')
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByRole('searchbox', { name: 'Search students' })).toHaveValue('')
    expect(lastParams().campusGuid).toBeUndefined()
    expect(screen.queryByLabelText(/active$/)).not.toBeInTheDocument()
  })
})

describe('count and totals', () => {
  it('"{n} students"', () => {
    open()
    expect(screen.getByRole('status')).toHaveTextContent('2 students')
  })
  it('"{n} match" with filters on', async () => {
    const { user } = open()
    await openFilters(user)
    await pick(user, 'Campus', 'Kampala')
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('2 students match')
  })
  it('totals per currency: Fee, Discount and Collected', () => {
    open()
    const stats = document.querySelector('.fd-sl-stats') as HTMLElement
    expect(stats).toHaveTextContent('Fee2,000.00')
    expect(stats).toHaveTextContent('Discount100.00')
    expect(stats).toHaveTextContent('Collected1,900.00')
    expect(stats).toHaveTextContent('UGX')
    expect(stats).not.toHaveTextContent('Total owed')
  })
  it('blocked list also shows "Total owed"', () => {
    open('blocked')
    expect(document.querySelector('.fd-sl-stats')).toHaveTextContent('Total owed400.00')
  })
})

describe('loading, errors and empty lists', () => {
  it('while loading: "Loading students…"', () => {
    lists.cleared = { data: undefined, refetch: vi.fn() }
    open()
    expect(screen.getByText('Loading students…')).toBeInTheDocument()
    expect(screen.getByText('The first load can take a few seconds.')).toBeInTheDocument()
  })
  it('fails: message and "Try again" loads it again', async () => {
    const refetch = vi.fn()
    lists.cleared = { data: undefined, isError: true, error: new Error('Server busy'), refetch }
    const { user } = open()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Couldn’t load the students')
    expect(alert).toHaveTextContent('Server busy')
    await user.click(within(alert).getByRole('button', { name: /Try again/ }))
    expect(refetch).toHaveBeenCalled()
  })
  it('nobody cleared: "No student is fully cleared yet"', () => {
    lists.cleared = { data: cleared(0, { totalsByCurrency: [] }), refetch: vi.fn() }
    open()
    expect(screen.getByText('No student is fully cleared yet')).toBeInTheDocument()
  })
  it('nobody blocked: "No student is blocked"', () => {
    lists.blocked = { data: blocked({ items: [], totalCount: 0 }), refetch: vi.fn() }
    open('blocked')
    expect(screen.getByText('No student is blocked')).toBeInTheDocument()
  })
  it('filters match nobody: message and "Clear filters"', async () => {
    lists.cleared = { data: cleared(0, { totalsByCurrency: [] }), refetch: vi.fn() }
    const { user } = open()
    await openFilters(user)
    await pick(user, 'Campus', 'Kampala')
    expect(screen.getByText('No students match these filters')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(lastParams().campusGuid).toBeUndefined()
  })
})

describe('the table', () => {
  const heads = () => screen.getAllByRole('columnheader').map(h => h.textContent)
  it('cleared columns', () => {
    open()
    expect(heads()).toEqual(['Student', 'Programme', 'Fee', 'Discount', 'Collected'])
    const row = screen.getByText('Student 1').closest('tr') as HTMLElement
    expect(row).toHaveTextContent('SN1')
    expect(row).toHaveTextContent('BBA')
    expect(row).toHaveTextContent('1,000.00UGX')
    expect(screen.getByText('Student 0').closest('tr')).toHaveTextContent('—')
  })
  it('blocked columns and the clearance bar', () => {
    open('blocked')
    expect(heads()).toEqual(['Student', 'Programme', 'Clearance', 'Fee', 'Collected', 'This sem.', 'Earlier', 'Total owed'])
    const row = screen.getByText('Bob Blocked').closest('tr') as HTMLElement
    const cells = within(row).getAllByRole('cell').map(c => c.textContent)
    expect(cells.slice(2)).toEqual(['20%', '500.00USD', '100.00USD', '300.00USD', '100.00USD', '400.00USD'])
    expect(within(row).getByTitle('20% cleared · blocked below 50%')).toBeInTheDocument()
  })
  it('footer: "As of HH:MM"', () => {
    open()
    expect(screen.getByText(/As of 14:32/)).toBeInTheDocument()
  })
  it('15 or fewer: no page buttons', () => {
    open()
    expect(screen.queryByRole('button', { name: /Next/ })).not.toBeInTheDocument()
  })
  it('more than 15: pages of 15', async () => {
    lists.cleared = { data: cleared(40), refetch: vi.fn() }
    const { user } = open()
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(lastParams().pageNumber).toBe(2)
  })
})
