// NCHE & Guild Payment: parts 1 and 3 "Utility functions" and "Pages"
// (docs/finance-unit-tests/5-outside-finance-menu/NCHE_GUILD_PAYMENT_UNIT_TESTS.md).
// Every data hook is replaced with fixed data; the View, Edit and Cancel
// pop-ups (tested on their own) are stand-ins that show what the page passes.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { fakeMutation, fieldOf, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))

const cancelAllowed = { current: true }
const cancelMutation = { isPending: false, mutateAsync: vi.fn(async (_v?: unknown) => undefined) }
vi.mock('@/hooks/finance/usePaymentCancel', () => ({
  useCancelPayment: () => cancelMutation,
  useCancelPermissions: () => ({ advance: false, canCancel: () => cancelAllowed.current }),
}))

type SearchState = { data?: { pages: { items: unknown[] }[] }; fetchNextPage: () => void; hasNextPage: boolean; isFetchingNextPage: boolean; isFetching: boolean; isError: boolean; error: unknown }
const blankSearch = (): SearchState => ({ data: { pages: [{ items: [] }] }, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isFetching: false, isError: false, error: null })
const ncheSearch: { current: SearchState; calls: { term: string; enabled: boolean }[] } = { current: blankSearch(), calls: [] }
const guildSearch: { current: SearchState; calls: { term: string; enabled: boolean }[] } = { current: blankSearch(), calls: [] }
const profileState: { current: { data?: unknown; isLoading: boolean; isError: boolean; error: unknown } } = { current: { isLoading: false, isError: false, error: null } }
vi.mock('@/hooks/finance/usePaymentConsole', async o => ({
  ...(await o<typeof import('@/hooks/finance/usePaymentConsole')>()),
  useSearchStudentsInfinite: (term: string, _s: number, enabled: boolean) => { guildSearch.calls.push({ term, enabled }); return guildSearch.current },
  useStudentProfile: (appGuid: string | null) => (appGuid ? profileState.current : { isLoading: false, isError: false, error: null }),
}))

const statusState: { current: { data?: unknown; isLoading: boolean; isError: boolean } } = { current: { isLoading: false, isError: false } }
const statusCalls: string[] = []
const historyState: { current: { data?: unknown; isLoading: boolean } } = { current: { isLoading: false } }
const create = fakeMutation()
const createdFor: string[] = []
vi.mock('@/hooks/finance/useNcheGuildPayment', async o => ({
  ...(await o<typeof import('@/hooks/finance/useNcheGuildPayment')>()),
  useNcheStudentSearchInfinite: (term: string, _s: number, enabled: boolean) => { ncheSearch.calls.push({ term, enabled }); return ncheSearch.current },
  useRegulatorySemesterStatus: (category: string, appGuid: string | null) => { if (appGuid) statusCalls.push(category); return appGuid ? statusState.current : { isLoading: false, isError: false } },
  useRegulatoryPaymentHistory: () => ({ dataUpdatedAt: 0, refetch: async () => historyState.current, ...historyState.current }),
  useCreateRegulatoryPayment: (category: string) => { createdFor.push(category); return create },
}))
const currencyState: { current: { data: unknown[]; isLoading: boolean } } = { current: { data: [], isLoading: false } }
vi.mock('@/hooks/finance/useCurrencies', () => ({ useCurrenciesDropdown: () => currencyState.current }))

vi.mock('@/components/modals/finance/ViewRegulatoryPaymentModal', () => ({
  ViewRegulatoryPaymentModal: (p: { isOpen: boolean; entry: { paymentGuid: string } | null; category: string }) =>
    p.isOpen ? <div role="dialog" aria-label="View payment">view {p.category} {p.entry?.paymentGuid}</div> : null,
}))
vi.mock('@/components/modals/finance/EditRegulatoryPaymentModal', () => ({
  EditRegulatoryPaymentModal: (p: { isOpen: boolean; target: { paymentGuid: string } | null; category: string }) =>
    p.isOpen ? <div role="dialog" aria-label="Edit payment">edit {p.category} {p.target?.paymentGuid}</div> : null,
}))
vi.mock('@/components/modals/finance/CancelPaymentModal', () => ({
  CancelPaymentModal: (p: { target: { label: string } | null; onConfirm: (r: string) => Promise<unknown> }) =>
    p.target ? <div role="dialog" aria-label="Cancel payment">{p.target.label}<button onClick={() => p.onConfirm('why')}>confirm</button></div> : null,
}))

import Page from '@/app/finance/nche-guild-payment/page'

type User = ReturnType<typeof renderUi>['user']
const profile = (over: Record<string, unknown> = {}) => ({
  applicationGuid: 'a1', appRefNo: 'APP-1', firstName: 'Alice', lastName: 'Tumukunde', phone: '0700', emailId: 'a@x.com', intakeCode: 'JAN-2024',
  yearCode: 'Y1', campusName: 'Main', programName: 'BBA', semesterName: 'Semester 2', batchCode: 'B1', refugee: 0, studCategory: 1, isSelfPaid: true,
  regStatusName: 'Registered', studentGuid: 's1', studentNum: 'STU1', studentRegNo: 'STU1', universityEmail: null, ...over,
})
const sem = (n: number, status: string, amount: number | undefined = 10000) => ({ semesterGuid: `sem${n}`, semCode: n, semName: `Semester ${n}`, status, amount })
const hit = { studentGuid: 's1', studentName: 'Alice Tumukunde', studentNum: '027240104', applicationGuid: 'a1', programName: 'BBA', semesterName: 'Semester 2' }
const payment = (over: Record<string, unknown> = {}) => ({ paymentGuid: 'p1', applicationGuid: 'a1', studentGuid: 's1', intakeGuid: null, payDate: '2026-12-01T00:00:00', amount: 10000, pnrNumber: '123', remarks: 'sem 1', bankDeposit: 'SLIP-1', isCancelled: false, ...over })

const ncheBox = () => screen.getByPlaceholderText('Reg. no or name, e.g. 027240104')
function setNcheHits(items: unknown[]) { ncheSearch.current = { ...blankSearch(), data: { pages: [{ items }] } } }
async function pickStudent(user: User) {
  setNcheHits([hit])
  await user.click(ncheBox())
  await user.click(screen.getByText('Alice Tumukunde'))
}
const save = (user: User) => user.click(screen.getByRole('button', { name: /Save Payment/ }))
const amountBox = () => screen.getByLabelText(/Amount Received/)
const refBox = () => screen.getByLabelText(/PNR Number|Bank Deposit Slip Number/)
const fieldError = (text: string) => screen.getByText(text, { selector: '.field-err' })
const sent = () => create.mutate.mock.calls.at(-1)![0] as Record<string, unknown>
const todayDmy = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` }

beforeEach(() => {
  for (const k of Object.keys(perms)) delete perms[k]
  perms.add = true
  perms.edit = true
  cancelAllowed.current = true
  cancelMutation.mutateAsync.mockClear()
  ncheSearch.current = blankSearch(); ncheSearch.calls = []
  guildSearch.current = blankSearch(); guildSearch.calls = []
  profileState.current = { data: profile(), isLoading: false, isError: false, error: null }
  statusState.current = { data: [sem(1, 'Paid'), sem(2, 'Due'), sem(3, '')], isLoading: false, isError: false }
  statusCalls.length = 0
  historyState.current = { data: { items: [payment()], totalPaid: [{ currency: { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Shilling' }, totalAmount: 10000 }] }, isLoading: false }
  create.mutate.mockClear()
  create.succeedWith({ paymentGuid: 'p9', amount: 10000, remainingBalance: 20000 })
  create.isPending = false
  createdFor.length = 0
  currencyState.current = { data: [{ currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Uganda Shilling', isDefault: true }], isLoading: false }
})

// ── Finding a student ───────────────────────────────────────────────────────

describe('finding a student', () => {
  it('the list opens on focus; 1 character asks for 2', async () => {
    const { user } = renderUi(<Page />)
    expect(screen.queryByText('No applications found.')).not.toBeInTheDocument()
    await user.click(ncheBox())
    expect(screen.getByText('No applications found.')).toBeInTheDocument()
    await user.type(ncheBox(), 'A')
    expect(screen.getByText('Type at least 2 characters to search.')).toBeInTheDocument()
    expect(ncheSearch.calls.at(-1)!.enabled).toBe(false)
    await user.type(ncheBox(), 'l')
    expect(ncheSearch.calls.at(-1)).toEqual({ term: 'Al', enabled: true })
  })
  it('NCHE results: name, then "Reg. No … · programme · semester"', async () => {
    setNcheHits([hit])
    const { user } = renderUi(<Page />)
    await user.click(ncheBox())
    expect(screen.getByText('Reg. No 027240104 · BBA · Semester 2')).toBeInTheDocument()
  })
  it('an NCHE result with no application is greyed out and can\'t be picked', async () => {
    setNcheHits([{ ...hit, applicationGuid: null }])
    const { user } = renderUi(<Page />)
    await user.click(ncheBox())
    const row = screen.getByText('Alice Tumukunde').parentElement!
    expect(row).toHaveAttribute('title', 'No active application on file — cannot be selected here.')
    await user.click(row)
    expect(screen.queryByText('Registered')).not.toBeInTheDocument()
  })
  it('searching, failure and access refused', async () => {
    ncheSearch.current = { ...blankSearch(), data: undefined, isFetching: true }
    const { user, rerender } = renderUi(<Page />)
    await user.click(ncheBox())
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    ncheSearch.current = { ...blankSearch(), data: undefined, isError: true, error: new Error('Search is down') }
    rerender(<Page />)
    expect(screen.getByText('Search is down')).toBeInTheDocument()
    ncheSearch.current = { ...blankSearch(), data: undefined, isError: true, error: new AuthError('forbidden') }
    rerender(<Page />)
    expect(screen.getByText(/You don't have access to search students/)).toBeInTheDocument()
  })
  it('scrolling to the bottom loads more, with "Loading more…"', async () => {
    const fetchNextPage = vi.fn()
    ncheSearch.current = { ...blankSearch(), data: { pages: [{ items: [hit] }] }, hasNextPage: true, fetchNextPage }
    const { user, rerender } = renderUi(<Page />)
    await user.click(ncheBox())
    const list = screen.getByText('Alice Tumukunde').closest('[style*="overflow"]') as HTMLElement
    Object.defineProperties(list, { scrollHeight: { value: 300 }, clientHeight: { value: 260 }, scrollTop: { value: 10, writable: true } })
    list.dispatchEvent(new Event('scroll'))
    expect(fetchNextPage).toHaveBeenCalled()
    ncheSearch.current = { ...ncheSearch.current, isFetchingNextPage: true }
    rerender(<Page />)
    expect(screen.getByText('Loading more…')).toBeInTheDocument()
  })
  it('clicking outside closes the list', async () => {
    const { user } = renderUi(<Page />)
    await user.click(ncheBox())
    expect(screen.getByText('No applications found.')).toBeInTheDocument()
    await user.click(screen.getByText('NCHE & Guild Payment'))
    expect(screen.queryByText('No applications found.')).not.toBeInTheDocument()
  })
  it('picking a student loads the profile', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByRole('heading', { name: 'Alice Tumukunde' })).toBeInTheDocument()
    expect(ncheBox()).toHaveValue('Alice Tumukunde')
  })
  it('the profile won\'t load: the message under the search', async () => {
    profileState.current = { isLoading: false, isError: true, error: new Error('Profile unavailable') }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByText('Profile unavailable')).toBeInTheDocument()
  })
  it('New Search clears the student and says "Form cleared."', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), '10000')
    await user.click(screen.getByRole('button', { name: /New Search/ }))
    expect(screen.queryByRole('heading', { name: 'Alice Tumukunde' })).not.toBeInTheDocument()
    expect(ncheBox()).toHaveValue('')
    expect(screen.getByText('Form cleared.')).toBeInTheDocument()
  })
})

// ── The student card ────────────────────────────────────────────────────────

describe('the student card', () => {
  const fact = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling!.textContent
  it('name, programme, application, intake and registration status', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    for (const t of ['BBA', 'APP-1', 'JAN-2024', 'Registered']) expect(screen.getAllByText(t).length).toBeGreaterThan(0)
  })
  it('equal student and reg numbers show once; different ones show twice', async () => {
    const { user, rerender } = renderUi(<Page />)
    await pickStudent(user)
    expect(fact('Student / Reg. no.')).toBe('STU1')
    profileState.current = { data: profile({ studentRegNo: 'REG9' }), isLoading: false, isError: false, error: null }
    rerender(<Page />)
    expect(fact('Student no.')).toBe('STU1')
    expect(fact('Reg. no.')).toBe('REG9')
  })
  it('semesters due with the first due one, and the paid figure', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    const due = screen.getByText('NCHE semesters due').parentElement!
    expect(due).toHaveTextContent('1')
    expect(due).toHaveTextContent('Semester 2')
    const paid = screen.getByText('NCHE paid').parentElement!
    expect(paid).toHaveTextContent('33.3%')
    expect(paid).toHaveTextContent('1 of 3 semesters')
  })
  it('every semester paid: "Fully settled"', async () => {
    statusState.current = { data: [sem(1, 'Paid'), sem(2, 'Paid')], isLoading: false, isError: false }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByText('NCHE paid').parentElement).toHaveTextContent('100% Fully settled')
  })
})

// ── Tabs ────────────────────────────────────────────────────────────────────

describe('tabs', () => {
  it('NCHE is active first; Guild keeps the student, resets the form and loads Guild data', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByRole('button', { name: /NCHE/ })).toHaveClass('active')
    await user.type(amountBox(), '10000')
    await user.click(screen.getByRole('button', { name: /Guild/ }))
    expect(screen.getByRole('button', { name: /Guild/ })).toHaveClass('active')
    expect(screen.getByRole('heading', { name: 'Alice Tumukunde' })).toBeInTheDocument()
    expect(amountBox()).toHaveValue(null)
    expect(statusCalls.at(-1)).toBe('guild')
    expect(createdFor.at(-1)).toBe('guild')
    expect(screen.getByText('Guild semesters due')).toBeInTheDocument()
  })
  it('clicking the active tab changes nothing', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), '10000')
    await user.click(screen.getByRole('button', { name: /NCHE/ }))
    expect(amountBox()).toHaveValue(10000)
  })
  it('Guild search: name, then "ref · phone · email"', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.click(screen.getByRole('button', { name: /Guild/ }))
    guildSearch.current = { ...blankSearch(), data: { pages: [{ items: [{ applicationGuid: 'a2', studentGuid: 's2', studentName: 'Bob Okello', firstName: 'Bob', appRefNo: 'APP-2', phone: null, emailId: 'b@x.com' }] }] } }
    await user.click(screen.getByPlaceholderText('Reg. no, App ref, name, phone or email'))
    expect(screen.getByText('APP-2 · — · b@x.com')).toBeInTheDocument()
  })
})

// ── Outstanding balance ─────────────────────────────────────────────────────

describe('outstanding balance', () => {
  it('while loading', async () => {
    statusState.current = { isLoading: true, isError: false }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByText('Checking outstanding balance…')).toBeInTheDocument()
    expect(screen.queryByText('Record Payment')).not.toBeInTheDocument()
  })
  it('no schedule: card and no form', async () => {
    statusState.current = { data: [], isLoading: false, isError: false }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByText('No NCHE schedule')).toBeInTheDocument()
    expect(screen.queryByText('Record Payment')).not.toBeInTheDocument()
  })
  it('every semester paid: "Fully settled" card and no form', async () => {
    statusState.current = { data: [sem(1, 'Paid')], isLoading: false, isError: false }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByText(/Every semester's NCHE fee is paid/)).toBeInTheDocument()
    expect(screen.queryByText('Record Payment')).not.toBeInTheDocument()
  })
  it('one row per semester with fee and status; blank status reads "Not Yet Due"', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    const rows = Array.from(document.querySelectorAll('.recgrid-body')).map(r => r.textContent)
    expect(rows).toEqual(['Semester 110,000.00Paid', 'Semester 210,000.00Due', 'Semester 310,000.00Not Yet Due'])
    expect(screen.getByText('Paid', { selector: '.badge' })).toHaveClass('badge-green')
    expect(screen.getByText('Due', { selector: '.badge' })).toHaveClass('badge-red')
    expect(screen.getByText('Not Yet Due', { selector: '.badge' })).toHaveClass('badge-grey')
  })
  it('summary: paid, due and amount due', async () => {
    statusState.current = { data: [sem(1, 'Paid'), sem(2, 'Due'), sem(3, 'Due')], isLoading: false, isError: false }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    const summary = document.querySelector('.pcx-summary')!
    expect(summary).toHaveTextContent('Semesters paid1 of 3')
    expect(summary).toHaveTextContent('Semesters due2')
    expect(summary).toHaveTextContent('Amount due20,000.00')
  })
  it('no fee amounts: "—" and no Amount due', async () => {
    const noFee = (n: number, status: string) => { const { amount: _a, ...rest } = sem(n, status); void _a; return rest }
    statusState.current = { data: [noFee(1, 'Paid'), noFee(2, 'Due')], isLoading: false, isError: false }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(document.querySelector('.recgrid-body')).toHaveTextContent('Semester 1—Paid')
    expect(document.querySelector('.pcx-summary')).not.toHaveTextContent('Amount due')
  })
  it('status can\'t be loaded: the message, and the form still shows', async () => {
    statusState.current = { isLoading: false, isError: true }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByText(/Couldn't load the outstanding balance./)).toBeInTheDocument()
    expect(screen.getByText('Record Payment')).toBeInTheDocument()
  })
})

// ── Recording a payment ─────────────────────────────────────────────────────

describe('recording a payment', () => {
  it('currency is read-only on the default; "Loading…" / "Not available"', async () => {
    const { user, rerender } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByLabelText(/Currency Received/)).toHaveValue('UGX — Uganda Shilling')
    expect(screen.getByLabelText(/Currency Received/)).toHaveAttribute('readonly')
    currencyState.current = { data: [], isLoading: true }
    rerender(<Page />)
    expect(screen.getByLabelText(/Currency Received/)).toHaveValue('Loading…')
    currencyState.current = { data: [], isLoading: false }
    rerender(<Page />)
    expect(screen.getByLabelText(/Currency Received/)).toHaveValue('Not available')
  })
  it('no default currency', async () => {
    currencyState.current = { data: [{ currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'Dollar', isDefault: false }], isLoading: false }
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), '10000')
    await save(user)
    expect(fieldError('No default currency is available. Ask an administrator to check Currency Master.')).toBeInTheDocument()
  })
  it('amount empty, then 0', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await save(user)
    expect(fieldError('Amount is required.')).toBeInTheDocument()
    await user.type(amountBox(), '0')
    await save(user)
    expect(fieldError('Amount must be greater than 0.')).toBeInTheDocument()
    expect(create.mutate).not.toHaveBeenCalled()
  })
  it('e, E, + and − can\'t be typed into the amount', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), 'e+-E5')
    expect(amountBox()).toHaveValue(5)
  })
  it('date cleared', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    const date = within(fieldOf('Payment Date')).getByPlaceholderText('dd/mm/yyyy')
    expect(date).toHaveValue(todayDmy())
    await user.clear(date)
    await user.tab()
    await save(user)
    expect(fieldError('Payment date is required.')).toBeInTheDocument()
  })
  it('the "Amount to collect" summary follows the form', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    const meta = () => document.querySelector('.pcx-collect-meta')!.textContent
    expect(meta()).toMatch(/^NCHE · \d{4}-\d{2}-\d{2} · No PNR number yet$/)
    await user.type(amountBox(), '20000')
    await user.type(refBox(), '777')
    expect(document.querySelector('.pcx-collect-val')).toHaveTextContent('20,000')
    expect(meta()).toMatch(/ · 777$/)
  })
  it('NCHE: PNR digits only, at most 20, and optional Remarks', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(refBox()).toHaveAttribute('maxLength', '20')
    await user.type(refBox(), '12ab34')
    expect(refBox()).toHaveValue('1234')
    expect(screen.getByPlaceholderText('Notes')).toBeInTheDocument()
  })
  it('Guild: bank deposit slip number (at most 20), no Remarks', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.click(screen.getByRole('button', { name: /Guild/ }))
    expect(screen.getByLabelText(/Bank Deposit Slip Number/)).toHaveAttribute('maxLength', '20')
    await user.type(screen.getByLabelText(/Bank Deposit Slip Number/), 'SLIP-1')
    expect(screen.getByLabelText(/Bank Deposit Slip Number/)).toHaveValue('SLIP-1')
    expect(screen.queryByPlaceholderText('Notes')).not.toBeInTheDocument()
  })
  it('save NCHE: application, student, amount, currency, date, PNR and remarks', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), '10000')
    await user.type(refBox(), '555')
    await save(user)
    expect(sent()).toEqual({ applicationGuid: 'a1', studentGuid: 's1', amount: 10000, currencyGuid: 'ugx', payDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), pnrNumber: '555', remarks: null })
  })
  it('save Guild: the slip number instead of PNR and remarks', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.click(screen.getByRole('button', { name: /Guild/ }))
    await user.type(amountBox(), '20000')
    await user.type(refBox(), ' SLIP-1 ')
    await save(user)
    expect(sent()).toEqual({ applicationGuid: 'a1', studentGuid: 's1', amount: 20000, currencyGuid: 'ugx', payDate: expect.any(String), bankDeposit: 'SLIP-1' })
  })
  it('saved: "NCHE Payment Recorded" with amount and balance; the form resets', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), '10000')
    await save(user)
    expect(screen.getByText('NCHE Payment Recorded')).toBeInTheDocument()
    expect(Array.from(document.querySelectorAll('.receipt-row')).map(r => r.textContent)).toEqual(['Amount10,000', 'Remaining Balance20,000'])
    expect(amountBox()).toHaveValue(null)
  })
  it.each([
    ['Amount is not a multiple of the configured rate.', 'Amount Received'],
    ['PNR number must not exceed 20 characters.', 'PNR Number'],
    ['Only Uganda Shillings are accepted.', 'Currency Received'],
  ])('"%s" shows under %s', async (msg, label) => {
    create.failWith(msg)
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), '10000')
    await save(user)
    expect(fieldError(msg).closest('.fg')).toHaveTextContent(label)
  })
  it('any other error: "Couldn\'t Record NCHE Payment" pop-up', async () => {
    create.failWith('Application not found.')
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), '10000')
    await save(user)
    expect(screen.getByRole('alertdialog')).toHaveTextContent("Couldn't Record NCHE Payment")
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Application not found.')
  })
  it('while saving: "Saving…" and disabled', async () => {
    create.isPending = true
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
  })
  it('Cancel puts the form back to blank with today\'s date', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.type(amountBox(), '10000')
    await user.type(refBox(), '12')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(amountBox()).toHaveValue(null)
    expect(refBox()).toHaveValue('')
    expect(within(fieldOf('Payment Date')).getByPlaceholderText('dd/mm/yyyy')).toHaveValue(todayDmy())
  })
  it('no add permission: no Save Payment', async () => {
    delete perms.add
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    expect(screen.queryByRole('button', { name: /Save Payment/ })).not.toBeInTheDocument()
  })
})

// ── Payment history pop-up ──────────────────────────────────────────────────

describe('payment history pop-up', () => {
  async function openHistory(user: User, from = 0) {
    await pickStudent(user)
    await user.click(screen.getAllByRole('button', { name: /Payment History/ })[from])
  }
  const actions = (user: User) => user.click(document.querySelector('.act-trigger') as HTMLElement)
  it('opens from the header or from Record Payment', async () => {
    const { user } = renderUi(<Page />)
    await openHistory(user, 1)
    expect(screen.getByRole('columnheader', { name: 'Payment Date' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('columnheader', { name: 'Payment Date' })).not.toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: /Payment History/ })[0])
    expect(screen.getByRole('columnheader', { name: 'Payment Date' })).toBeInTheDocument()
  })
  it('loading, then no payments', async () => {
    historyState.current = { isLoading: true }
    const { user, rerender } = renderUi(<Page />)
    await openHistory(user)
    expect(screen.getByText('Loading payment history…')).toBeInTheDocument()
    historyState.current = { data: { items: [], totalPaid: [] }, isLoading: false }
    rerender(<Page />)
    expect(screen.getByText('No NCHE payments recorded yet.')).toBeInTheDocument()
  })
  it('NCHE columns and row', async () => {
    const { user } = renderUi(<Page />)
    await openHistory(user)
    const headers = screen.getAllByRole('columnheader').map(h => h.textContent).filter(Boolean)
    expect(headers).toEqual(['Payment Date', 'PNR Number', 'Amount', 'Remarks'])
    expect(within(screen.getAllByRole('row')[1]).getAllByRole('cell').slice(1).map(c => c.textContent)).toEqual(['2026-12-01', '123', '10,000', 'sem 1'])
  })
  it('Guild columns', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.click(screen.getByRole('button', { name: /Guild/ }))
    await user.click(screen.getAllByRole('button', { name: /Payment History/ })[0])
    const headers = screen.getAllByRole('columnheader').map(h => h.textContent).filter(Boolean)
    expect(headers).toEqual(['Payment Date', 'Bank Deposit Slip Number', 'Amount'])
    expect(screen.getByText('SLIP-1')).toBeInTheDocument()
  })
  it('more than 10: pages of 10, and the total says "· all pages"', async () => {
    historyState.current = { data: { items: Array.from({ length: 12 }, (_, i) => payment({ paymentGuid: `p${i}` })), totalPaid: [{ currency: { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'S' }, totalAmount: 120000 }] }, isLoading: false }
    const { user } = renderUi(<Page />)
    await openHistory(user)
    expect(document.querySelectorAll('tbody tr')).toHaveLength(10)
    expect(document.querySelector('tfoot')).toHaveTextContent('Total paid · all pages')
    expect(document.querySelector('tfoot')).toHaveTextContent('UGX 120,000')
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(document.querySelectorAll('tbody tr')).toHaveLength(2)
  })
  it('one total row per currency', async () => {
    historyState.current = { data: { items: [payment()], totalPaid: [
      { currency: { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'S' }, totalAmount: 50000 },
      { currency: { currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'D' }, totalAmount: 20 },
    ] }, isLoading: false }
    const { user } = renderUi(<Page />)
    await openHistory(user)
    const rows = Array.from(document.querySelectorAll('tfoot tr')).map(r => r.textContent)
    expect(rows).toEqual(['Total paidUGX 50,000', 'USD 20'])
  })
  it('View opens the view pop-up', async () => {
    const { user } = renderUi(<Page />)
    await openHistory(user)
    await actions(user)
    await user.click(screen.getByRole('button', { name: /View/ }))
    expect(await screen.findByRole('dialog', { name: 'View payment' })).toHaveTextContent('view nche p1')
  })
  it('Edit opens the edit pop-up; no edit permission hides it', async () => {
    const { user } = renderUi(<Page />)
    await openHistory(user)
    await actions(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    expect(await screen.findByRole('dialog', { name: 'Edit payment' })).toHaveTextContent('edit nche p1')
  })
  it('no edit permission: no Edit; no cancel permission: no Cancel', async () => {
    delete perms.edit
    cancelAllowed.current = false
    const { user } = renderUi(<Page />)
    await openHistory(user)
    await actions(user)
    const menu = screen.getByRole('button', { name: /View/ }).parentElement!
    expect(within(menu).queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /View/ })).toBeInTheDocument()
  })
  it('a cancelled payment: badge, Edit disabled, no Cancel', async () => {
    historyState.current = { data: { items: [payment({ isCancelled: true, cancelReason: 'Duplicate' })], totalPaid: [] }, isLoading: false }
    const { user } = renderUi(<Page />)
    await openHistory(user)
    expect(screen.getByText('Duplicate')).toBeInTheDocument()
    await actions(user)
    expect(screen.getByRole('button', { name: /Edit/ })).toBeDisabled()
    expect(within(screen.getByRole('button', { name: /Edit/ }).parentElement!).queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
  })
  it('Cancel: the pop-up names the payment; confirming cancels it as category 3 (Guild 4)', async () => {
    const { user } = renderUi(<Page />)
    await openHistory(user)
    await actions(user)
    const menu = screen.getByRole('button', { name: /Edit/ }).parentElement!
    await user.click(within(menu).getByRole('button', { name: /Cancel/ }))
    expect(screen.getByRole('dialog', { name: 'Cancel payment' })).toHaveTextContent('NCHE payment of 10,000 dated 2026-12-01')
    await user.click(screen.getByRole('button', { name: 'confirm' }))
    expect(cancelMutation.mutateAsync).toHaveBeenCalledWith({ category: 3, guid: 'p1', reason: 'why' })
  })
  it('Guild cancels as category 4', async () => {
    const { user } = renderUi(<Page />)
    await pickStudent(user)
    await user.click(screen.getByRole('button', { name: /Guild/ }))
    await user.click(screen.getAllByRole('button', { name: /Payment History/ })[0])
    await actions(user)
    const menu = screen.getByRole('button', { name: /Edit/ }).parentElement!
    await user.click(within(menu).getByRole('button', { name: /Cancel/ }))
    await user.click(screen.getByRole('button', { name: 'confirm' }))
    expect(cancelMutation.mutateAsync).toHaveBeenCalledWith({ category: 4, guid: 'p1', reason: 'why' })
  })
})

