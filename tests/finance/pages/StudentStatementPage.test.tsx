// Student Statement: part 3 "The whole page"
// (docs/finance-unit-tests/1-general/STUDENT_STATEMENT_UNIT_TESTS.md).
// The statement, fee summary, search and exchange-rate hooks are stand-ins;
// the receipt pop-up (shared with Payment History) is a stand-in that shows
// what it was given.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { pickOption, renderUi } from '../../helpers/ui'

const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))

type Search = { data?: { pages: { items: unknown[] }[] }; isLoading: boolean; fetchNextPage: ReturnType<typeof vi.fn>; hasNextPage: boolean; isFetchingNextPage: boolean }
const st: {
  search: Search; searchCalls: [string, boolean][]
  stmt: { data?: unknown; isLoading?: boolean; isError?: boolean; error?: unknown }
  fee: { data?: unknown }
  ratesByDate: Map<string, unknown[]>; ratesLoading: boolean; today: unknown[] | undefined
} = {} as never
vi.mock('@/hooks/student/useStudentStatement', () => ({
  useStudentStatementSearch: (term: string, enabled: boolean) => { st.searchCalls.push([term, enabled]); return st.search },
  useStudentStatement: (g: string | null) => (g ? st.stmt : { data: undefined, isLoading: false, isError: false }),
  useStudentFeeSummary: (g: string | null) => (g ? st.fee : { data: undefined }),
}))
vi.mock('@/hooks/finance/useExchangeRates', () => ({
  useExchangeRatesByDates: () => ({ byDate: st.ratesByDate, isLoading: st.ratesLoading }),
  useExchangeRatesByDate: () => ({ data: st.today }),
}))
vi.mock('@/components/modals/finance/ViewPaymentReceiptModal', () => ({
  ViewPaymentReceiptModal: (p: { isOpen: boolean; onClose: () => void; entry: Record<string, unknown> | null; autoPrint: boolean }) =>
    p.isOpen ? (
      <div data-testid="receipt">
        {['receiptNo', 'feeType', 'studentName', 'studentNo', 'programName', 'amount', 'currencyCode'].map(k => `${k}=${p.entry?.[k]}`).join(' ')} print={String(p.autoPrint)}
        <button onClick={p.onClose}>close receipt</button>
      </div>
    ) : null,
}))

import Page from '@/app/finance/student-statements/page'

type User = ReturnType<typeof renderUi>['user']
const usdRate = (exRate = 3700) => ({ exchangeRateGuid: 'x', currencyGuid: 'usd-guid', currencyCode: 'USD', currencyName: 'US Dollar', exRate, exDate: '' })
const header = (over: Record<string, unknown> = {}) => ({
  applicationGuid: 'a1', appRefNo: 'APP-1', studentName: 'Ann Mary Nakato', studentNum: '2400001', studentRegNo: '027240104', studentGuid: 'stu1',
  programGuid: 'p', programName: 'Bachelor of Business Administration', semesterGuid: 's', semesterName: 'Year Two - Semester One',
  batchGuid: 'b', batchCode: 'BBA-24', admissionTypeLabel: null, photoUrl: null, ...over,
})
const pay = (over: Record<string, unknown> = {}) => ({
  slNo: 1, paymentGuid: 'p1', category: 1, paymentCode: 'PC-1', payDate: '2025-10-10T00:00:00', amount: 1_000_000, currencyGuid: 'ugx',
  currencyName: 'Uganda Shillings', receipt: 'R-1', payType: 'Cash', semesterName: 'Year One - Semester One',
  ledgers: [{ ledgerGuid: 'l1', ledgerCode: 'TF', ledgerName: 'Tuition', amount: 600_000 }, { ledgerGuid: 'l1', ledgerCode: 'TF', ledgerName: 'Tuition', amount: 400_000 }],
  ...over,
})
const payments = () => [
  pay(),
  pay({ paymentGuid: 'p2', category: 3, paymentCode: 'PC-2', payDate: '2026-02-10T00:00:00', amount: 100, currencyGuid: 'USD-GUID', currencyName: 'US Dollar', receipt: 'R-2', payType: 'Bank', semesterName: 'Year Two - Semester One', ledgers: [] }),
  pay({ paymentGuid: 'p3', category: 4, paymentCode: 'PC-3', payDate: '2026-02-11T00:00:00', amount: 37_000, currencyGuid: 'ugx', currencyName: 'UGX', receipt: null, payType: null, semesterName: 'Year Two - Semester One', ledgers: null }),
]
const owe = (over: Record<string, unknown> = {}) => ({
  slNo: 1, category: 1, ledgerGuid: 'o1', semesterGuid: 's', semesterName: 'Year Two - Semester One', description: 'Tuition Fee',
  currencyGuid: 'usd-guid', currencyCode: 'USD', currencyName: 'US Dollar', outstanding: 450, ...over,
})
const outstanding = () => [
  owe(),
  owe({ ledgerGuid: 'o2', category: 3, semesterName: null, description: 'NCHE', currencyCode: null, currencyName: null, outstanding: 20_000 }),
  owe({ ledgerGuid: 'o3', description: 'Rounding leftover', outstanding: 0.004 }),
]
const future = () => [
  { slNo: 1, description: 'Semester 2 fee', semesterName: 'Year Two - Semester Two', amountDue: 900, currencyName: 'USD' },
  { slNo: 2, description: 'Graduation', semesterName: null, amountDue: 50_000, currencyName: 'UGX' },
]
const statement = (over: Record<string, unknown> = {}) => ({ header: header(), paymentHistory: payments(), outstandingItems: outstanding(), futurePayments: future(), ...over })
const results = [
  { studentGuid: 'stu1', applicationGuid: 'a1', studentRegNo: '027240104', studentName: 'Ann Mary Nakato', email: 'ann@isbat.ac.ug', phone: '0778643270', programName: 'BBA', semesterName: null, batchCode: 'BBA-24' },
  { studentGuid: 'stu2', applicationGuid: 'a2', studentRegNo: '027240105', studentName: 'Bob Okello', email: null, phone: null, programName: 'BIT', semesterName: null, batchCode: 'BIT-24' },
]

const searchBox = () => screen.getByPlaceholderText(/Search student by Name/)
const filterBox = () => screen.getByPlaceholderText('Filter records…')
async function loadStudent(user: User, name = 'Ann Mary Nakato') {
  await user.click(searchBox())
  await user.click(screen.getByRole('button', { name: new RegExp(name) }))
}
const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(name) })
const groupBtn = (label: string) => screen.getByText(label, { selector: '.stmt-group-name' }).closest('button') as HTMLElement
const row = (text: string) => screen.getByText(text).closest('tr') as HTMLElement
const cells = (r: HTMLElement) => within(r).getAllByRole('cell').map(c => c.textContent)
const openActions = (user: User, r: HTMLElement) => user.click(r.querySelector('.act-trigger') as HTMLElement)
const fact = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling!.textContent

beforeEach(() => {
  for (const k of Object.keys(perms)) delete perms[k]
  perms.print = true
  st.search = { data: { pages: [{ items: results }] }, isLoading: false, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false }
  st.searchCalls = []
  st.stmt = { data: statement(), isLoading: false, isError: false }
  st.fee = { data: { totalAmountPaidUgx: 1_037_000, totalAmountPaidUsd: 100, toBePaidUgx: 0, toBePaidUsd: 0 } }
  st.ratesByDate = new Map([['2025-10-10', [usdRate()]], ['2026-02-10', [usdRate()]]])
  st.ratesLoading = false
  st.today = [usdRate()]
})
afterEach(() => window.history.replaceState(null, '', '/'))

// ── Finding a student ───────────────────────────────────────────────────────

describe('finding a student', () => {
  it('no student picked: "No Student Statement Loaded" with the tip', () => {
    renderUi(<Page />)
    expect(screen.getByText('No Student Statement Loaded')).toBeInTheDocument()
    expect(screen.getByText(/Tip: Try searching/)).toBeInTheDocument()
    expect(st.searchCalls.at(-1)).toEqual(['', true])
  })
  it('click into the empty box: lists students, name then reg no, programme and batch', async () => {
    const { user } = renderUi(<Page />)
    await user.click(searchBox())
    const hit = screen.getByRole('button', { name: /Ann Mary Nakato/ })
    expect(hit).toHaveTextContent('027240104 • BBA • BBA-24')
  })
  it('searched by email or phone: shown in the result too', async () => {
    const { user } = renderUi(<Page />)
    await user.type(searchBox(), 'ann@isbat')
    expect(screen.getByRole('button', { name: /Ann Mary Nakato/ })).toHaveTextContent('027240104 • ann@isbat.ac.ug • BBA')
    await user.clear(searchBox())
    await user.type(searchBox(), '0778')
    expect(screen.getByRole('button', { name: /Ann Mary Nakato/ })).toHaveTextContent('027240104 • 0778643270 • BBA')
    expect(screen.getByRole('button', { name: /Bob Okello/ })).toHaveTextContent('027240105 • BIT • BIT-24')
  })
  it('no match: "No students found matching your search"', async () => {
    st.search.data = { pages: [{ items: [] }] }
    const { user } = renderUi(<Page />)
    await user.type(searchBox(), 'zzz')
    expect(screen.getByText('No students found matching your search')).toBeInTheDocument()
  })
  it('more results: scrolling to the end loads the next page', async () => {
    st.search.hasNextPage = true
    const { user } = renderUi(<Page />)
    await user.click(searchBox())
    const list = screen.getByRole('button', { name: /Bob Okello/ }).parentElement as HTMLElement
    list.scrollTop = 10
    fireEvent.scroll(list)
    expect(st.search.fetchNextPage).toHaveBeenCalled()
  })
  it('pick a student: their statement loads, their name stays in the box, the search stops', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByRole('heading', { name: 'Ann Mary Nakato' })).toBeInTheDocument()
    expect(searchBox()).toHaveValue('Ann Mary Nakato')
    expect(st.searchCalls.at(-1)).toEqual(['Ann Mary Nakato', false])
  })
  it('type in the box again: the loaded student is cleared', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.type(searchBox(), 'x')
    expect(screen.getByText('No Student Statement Loaded')).toBeInTheDocument()
  })
  it('Change Student: clears the student and the box', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(screen.getByRole('button', { name: /Change Student/ }))
    expect(screen.getByText('No Student Statement Loaded')).toBeInTheDocument()
    expect(searchBox()).toHaveValue('')
  })
  it('opened with ?studentGuid=: loads straight away and fills the box; no back link', () => {
    window.history.replaceState(null, '', '/finance/student-statements?studentGuid=stu1')
    renderUi(<Page />)
    expect(screen.getByRole('heading', { name: 'Ann Mary Nakato' })).toBeInTheDocument()
    expect(searchBox()).toHaveValue('Ann Mary Nakato')
    expect(screen.queryByRole('link', { name: /Back to Payment Console/ })).not.toBeInTheDocument()
  })
  it('from the Payment Console: a back link to the same student', () => {
    window.history.replaceState(null, '', '/finance/student-statements?studentGuid=stu1&applicationGuid=a1&from=payment-console')
    renderUi(<Page />)
    expect(screen.getByRole('link', { name: /Back to Payment Console/ })).toHaveAttribute(
      'href', '/finance/payment-console?applicationGuid=a1&studentGuid=stu1&name=Ann+Mary+Nakato')
  })
})

// ── Loading and errors ──────────────────────────────────────────────────────

describe('loading and errors', () => {
  it('while loading', async () => {
    st.stmt = { isLoading: true }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Fetching student financial statement, ledgers, and transactions…')).toBeInTheDocument()
  })
  it('fails with a message: "Failed to Load Statement" and the message', async () => {
    st.stmt = { isError: true, error: new Error('Student has no ledger') }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Failed to Load Statement')).toBeInTheDocument()
    expect(screen.getByText('Student has no ledger')).toBeInTheDocument()
  })
  it('fails with "not found" or no message: the general message', async () => {
    st.stmt = { isError: true, error: new Error('not_found') }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText("Unable to retrieve the student's statement records.")).toBeInTheDocument()
  })
  it('Search Another Student: clears the student', async () => {
    st.stmt = { isError: true, error: new Error('x') }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(screen.getByRole('button', { name: 'Search Another Student' }))
    expect(screen.getByText('No Student Statement Loaded')).toBeInTheDocument()
  })
})

// ── Student card ────────────────────────────────────────────────────────────

describe('student card', () => {
  it('name, programme, initials and facts', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    const cardEl = screen.getByRole('region', { name: 'Student' })
    expect(cardEl).toHaveTextContent('Bachelor of Business Administration')
    expect(cardEl).toHaveTextContent('AM')
    expect(fact('Student no.')).toBe('2400001')
    expect(fact('Reg. no.')).toBe('027240104')
    expect(fact('Current semester')).toBe('Year 2 · Semester 1')
    expect(fact('Batch')).toBe('BBA-24')
    expect(fact('Admission type')).toBe('Regular Student')
    expect(fact('Application ref.')).toBe('APP-1')
  })
  it('same student and reg no: one "Student / Reg. no." fact; an empty fact shows "—"', async () => {
    st.stmt = { data: statement({ header: header({ studentNum: '027240104', batchCode: null, admissionTypeLabel: 'Fresh' }) }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(fact('Student / Reg. no.')).toBe('027240104')
    expect(screen.queryByText('Student no.', { selector: 'dt' })).not.toBeInTheDocument()
    expect(fact('Batch')).toBe('—')
    expect(fact('Admission type')).toBe('Fresh')
  })
  it('anything pending: "Balance pending"', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Balance pending')).toBeInTheDocument()
  })
  it('pending that rounds to 0.00 counts as cleared', async () => {
    st.stmt = { data: statement({ outstandingItems: [owe({ outstanding: 0.004 })] }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Balance cleared')).toBeInTheDocument()
  })
  it('Copy Reg No: copies it and says so', async () => {
    const { user } = renderUi(<Page />)
    const write = vi.spyOn(navigator.clipboard, 'writeText')
    await loadStudent(user)
    await user.click(screen.getByRole('button', { name: /Copy Reg No/ }))
    expect(write).toHaveBeenCalledWith('027240104')
    expect(await screen.findByText('Reg No copied to clipboard')).toBeInTheDocument()
  })
  it('copying fails: "Failed to copy Reg No"', async () => {
    const { user } = renderUi(<Page />)
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    await loadStudent(user)
    await user.click(screen.getByRole('button', { name: /Copy Reg No/ }))
    expect(await screen.findByText('Failed to copy Reg No')).toBeInTheDocument()
  })
  it('no reg no: the Copy Reg No button can\'t be clicked', async () => {
    st.stmt = { data: statement({ header: header({ studentRegNo: null }) }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByRole('button', { name: /Copy Reg No/ })).toBeDisabled()
  })
})

// ── Views ───────────────────────────────────────────────────────────────────

describe('views', () => {
  const view = (name: string) => screen.getByRole('button', { name })
  it('default Overview: the chart and the lists', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(view('Overview')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Fee clearance')).toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Statement lists' })).toBeInTheDocument()
  })
  it('Analytics: the chart only', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(view('Analytics'))
    expect(screen.getByText('Fee clearance')).toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Statement lists' })).not.toBeInTheDocument()
  })
  it('Ledger View: three figure tiles and the lists, no chart', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(view('Ledger View'))
    expect(screen.queryByText('Fee clearance')).not.toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Statement lists' })).toBeInTheDocument()
    const tile = (label: string) => screen.getByText(label, { selector: '.fd-kpi-lbl' }).closest('.fd-kpi') as HTMLElement
    expect(tile('Amount paid')).toHaveTextContent('UGX 1,037,000.00USD 100.003 recorded payments')
    expect(tile('Pending fee')).toHaveTextContent('UGX 20,000.00USD 450.002 pending dues')
    expect(tile('Future payments')).toHaveTextContent('UGX 50,000.00USD 900.002 upcoming fees')
  })
  it('one item each: singular words', async () => {
    st.stmt = { data: statement({ paymentHistory: [pay()], outstandingItems: [owe()], futurePayments: [future()[0]] }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(view('Ledger View'))
    expect(screen.getByText('1 recorded payment')).toBeInTheDocument()
    expect(screen.getByText('1 pending due')).toBeInTheDocument()
    expect(screen.getByText('1 upcoming fee')).toBeInTheDocument()
  })
})

// ── Fee clearance chart ─────────────────────────────────────────────────────

describe('fee clearance chart', () => {
  const term = (label: string) => screen.getByText(label, { selector: '.ss-eq-lbl' }).closest('.ss-eq-term') as HTMLElement
  const centre = () => document.querySelector('.ss-donut-center') as HTMLElement
  it('paid from the fee summary; pending and future from the rows; per currency', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(term('Amount Paid')).toHaveTextContent('UGX1,037,000.00USD100.00')
    expect(term('Pending Fee')).toHaveTextContent('UGX20,000.00USD450.00')
    expect(term('Future Payments')).toHaveTextContent('UGX50,000.00USD900.00')
  })
  it('paid from the payment rows until the fee summary loads', async () => {
    st.fee = { data: undefined }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    // Rows: 1,000,000 Uganda Shillings + 37,000 UGX, and USD 100.
    expect(term('Amount Paid')).toHaveTextContent('UGX1,037,000.00USD100.00')
  })
  it('UGX and USD with today\'s rate: weighed at it, and the centre shows the paid share', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Shares weighed at 1 USD = UGX 3,700.00')).toBeInTheDocument()
    // Paid 1,407,000 · pending 1,685,000 · future 3,380,000 (UGX) → 22% paid.
    expect(centre()).toHaveTextContent('22%Paid')
    expect(screen.getByRole('img', { name: 'Amount Paid 22%, Pending Fee 26%, Future Payments 52%' })).toBeInTheDocument()
  })
  it('no rate today: the latest payment day\'s rate', async () => {
    st.today = []
    st.ratesByDate = new Map([['2025-10-10', [usdRate(3000)]], ['2026-02-10', [usdRate(3500)]]])
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Shares weighed at 1 USD = UGX 3,500.00')).toBeInTheDocument()
  })
  it('no rate at all: UGX only', async () => {
    st.today = []
    st.ratesByDate = new Map()
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Shares count UGX only — no USD rate on file')).toBeInTheDocument()
  })
  it('one currency only: "Paid so far and still due", and only UGX shown', async () => {
    st.stmt = { data: statement({ paymentHistory: [pay()], outstandingItems: [owe({ currencyCode: 'UGX', outstanding: 500_000 })], futurePayments: [] }) }
    st.fee = { data: { totalAmountPaidUgx: 1_000_000, totalAmountPaidUsd: 0 } }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Paid so far and still due')).toBeInTheDocument()
    expect(term('Amount Paid')).not.toHaveTextContent('USD')
    expect(centre()).toHaveTextContent('67%Paid')
  })
  it('nothing at all: UGX alone', async () => {
    st.stmt = { data: statement({ paymentHistory: [], outstandingItems: [], futurePayments: [] }) }
    st.fee = { data: { totalAmountPaidUgx: 0, totalAmountPaidUsd: 0 } }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(term('Amount Paid')).toHaveTextContent('UGX0.00')
    expect(term('Amount Paid')).not.toHaveTextContent('USD')
  })
  it('hover a figure: the centre shows that part', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.hover(term('Future Payments'))
    expect(centre()).toHaveTextContent('52%Future')
    await user.unhover(term('Future Payments'))
    expect(centre()).toHaveTextContent('22%Paid')
  })
  it('pending: "Fee clearance pending" and the dues count', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Fee clearance pending')).toBeInTheDocument()
    expect(term('Pending Fee')).toHaveTextContent('2 pending dues')
  })
  it('cleared: "Cleared" and "Nothing overdue"', async () => {
    st.stmt = { data: statement({ outstandingItems: [] }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Cleared', { selector: '.pcx-pill' })).toBeInTheDocument()
    expect(term('Pending Fee')).toHaveTextContent('Nothing overdue')
  })
})

// ── Statement lists ─────────────────────────────────────────────────────────

describe('statement lists', () => {
  it('tabs with counts; Payment History grouped by semester first', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(tab('Payment History')).toHaveTextContent('Payment History3')
    expect(tab('Outstanding Items')).toHaveTextContent('Outstanding Items2')
    expect(tab('Future Payments')).toHaveTextContent('Future Payments2')
    expect(tab('Payment History')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('switch', { name: /By Semester/ })).toHaveAttribute('aria-checked', 'true')
  })
  it('groups by year then semester; only the latest open', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    const names = [...document.querySelectorAll('.stmt-group-name')].map(n => n.textContent)
    expect(names).toEqual(['Year 1 · Semester 1', 'Year 2 · Semester 1'])
    expect(groupBtn('Year 1 · Semester 1')).toHaveAttribute('aria-expanded', 'false')
    expect(groupBtn('Year 2 · Semester 1')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByText('PC-1')).not.toBeInTheDocument()
    expect(screen.getByText('PC-2')).toBeInTheDocument()
  })
  it('click a group to open or close it', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(groupBtn('Year 1 · Semester 1'))
    expect(screen.getByText('PC-1')).toBeInTheDocument()
    await user.click(groupBtn('Year 2 · Semester 1'))
    expect(screen.queryByText('PC-2')).not.toBeInTheDocument()
  })
  it('Expand all / Collapse all; row numbers run on across groups', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(screen.getByRole('button', { name: 'Expand all' }))
    expect(cells(row('PC-1'))[1]).toBe('1')
    expect(cells(row('PC-2'))[1]).toBe('2')
    expect(cells(row('PC-3'))[1]).toBe('3')
    await user.click(screen.getByRole('button', { name: 'Collapse all' }))
    expect(screen.queryByText('PC-2')).not.toBeInTheDocument()
  })
  it('one group only: no Expand all', async () => {
    st.stmt = { data: statement({ paymentHistory: [pay()] }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.queryByRole('button', { name: /Expand all|Collapse all/ })).not.toBeInTheDocument()
  })
  it('typing in the list filter opens every group', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.type(filterBox(), 'pc-')
    expect(screen.getByText('PC-1')).toBeInTheDocument()
    expect(screen.getByText('PC-2')).toBeInTheDocument()
  })
  it('All Records: one flat list with a Semester column', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(screen.getByRole('switch', { name: /By Semester/ }))
    expect(screen.getByRole('columnheader', { name: 'Semester' })).toBeInTheDocument()
    expect(document.querySelector('.stmt-group-name')).toBeNull()
    expect(cells(row('PC-1'))[3]).toBe('Year 1 · Semester 1')
  })
  it('a payment with no semester: under the current semester, else "General / Unassigned"', async () => {
    st.stmt = { data: statement({ paymentHistory: [pay({ semesterName: null }), pay({ paymentGuid: 'p9', paymentCode: 'PC-9', semesterName: 'Year One - Semester One' })] }) }
    const { user, unmount } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('Year 2 · Semester 1', { selector: '.stmt-group-name' })).toBeInTheDocument()
    unmount()
    st.stmt = { data: statement({ header: header({ semesterName: null }), paymentHistory: [pay({ semesterName: null })] }) }
    const again = renderUi(<Page />)
    await loadStudent(again.user)
    expect(screen.getByText('General / Unassigned', { selector: '.stmt-group-name' })).toBeInTheDocument()
  })
  it('an outstanding row with no semester: "General / Unassigned"; a future one: "Future Assessments"', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Outstanding Items'))
    expect(screen.getByText('General / Unassigned', { selector: '.stmt-group-name' })).toBeInTheDocument()
    await user.click(tab('Future Payments'))
    expect(screen.getByText('Future Assessments', { selector: '.stmt-group-name' })).toBeInTheDocument()
  })
})

// ── Payment history ─────────────────────────────────────────────────────────

describe('payment history', () => {
  async function flat(user: User) {
    await loadStudent(user)
    await user.click(screen.getByRole('switch', { name: /By Semester/ }))
  }
  it('row: code and date, receipt and method, amount and currency, USD, ledgers', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    const c = cells(row('PC-2'))
    expect(c.slice(2)).toEqual(['PC-210 Feb 2026', 'Year 2 · Semester 1', 'R-2Bank', '100.00US Dollar', '100.00', 'NCHE'])
  })
  it('the same ledger twice is added up', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    const ledgers = within(row('PC-1')).getAllByRole('listitem')
    expect(ledgers).toHaveLength(1)
    expect(ledgers[0]).toHaveTextContent('Tuition1,000,000.00')
  })
  it('no ledgers: the category badge (Guild); empty values "—"', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    const c = cells(row('PC-3'))
    expect(c[4]).toBe('——')
    expect(c[7]).toBe('Guild')
  })
  it('category badge colours', async () => {
    st.stmt = { data: statement({ paymentHistory: [3, 4, 1, 5, 6, 2].map((category, i) => pay({ paymentGuid: `c${i}`, paymentCode: `C-${category}`, category, ledgers: [] })) }) }
    const { user } = renderUi(<Page />)
    await flat(user)
    const badge = (cat: number) => within(row(`C-${cat}`)).getAllByRole('cell')[7].querySelector('.badge') as HTMLElement
    expect(badge(3)).toHaveClass('badge-green')
    expect(badge(4)).toHaveClass('badge-amber')
    expect(badge(1)).toHaveClass('badge-blue')
    expect(badge(1)).toHaveTextContent('Semester Fee')
    expect(badge(5)).toHaveClass('badge-purple')
    expect(badge(5)).toHaveTextContent('Advance Deposit')
    expect(badge(6)).toHaveClass('badge-cyan')
    expect(badge(6)).toHaveTextContent('Application Fee')
    expect(badge(2)).toHaveClass('badge-grey')
    expect(badge(2)).toHaveTextContent('Other')
  })
  it('USD: converted at the payment day\'s rate; a USD payment as is; no rate "—" with a hint', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    expect(cells(row('PC-1'))[6]).toBe('270.27')
    expect(cells(row('PC-2'))[6]).toBe('100.00')
    expect(cells(row('PC-3'))[6]).toBe('—')
    expect(within(row('PC-3')).getByTitle('No exchange rate recorded for 11 Feb 2026')).toBeInTheDocument()
  })
  it('totals: "Total (USD)" with a warning for payments left out', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    const foot = document.querySelector('.ss-foot') as HTMLElement
    expect(foot).toHaveTextContent('Showing 3 of 3 payment records')
    expect(foot).toHaveTextContent('Total (USD)370.27')
    expect(within(foot).getByLabelText('1 not converted')).toHaveAttribute('title',
      '1 payment has no exchange rate for its payment date and is not included in this total')
  })
  it('group header: count and the group\'s USD total', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(groupBtn('Year 2 · Semester 1')).toHaveTextContent('2 payments')
    expect(groupBtn('Year 2 · Semester 1')).toHaveTextContent('Total (USD)100.00')
    expect(groupBtn('Year 1 · Semester 1')).toHaveTextContent('1 payment')
  })
  it('All Currencies: "Paid in" per currency', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    expect(screen.queryByText('Paid in')).not.toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: /All Currencies/ }))
    expect(document.querySelector('.ss-foot .stmt-total-breakdown')).toHaveTextContent('Paid inUGX 1,037,000.00·USD 100.00')
  })
  it('category filter', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    await pickOption(user, /All Categories/, 'NCHE Fee')
    expect(screen.getByText('PC-2')).toBeInTheDocument()
    expect(screen.queryByText('PC-1')).not.toBeInTheDocument()
    expect(document.querySelector('.ss-foot')).toHaveTextContent('Showing 1 of 3 payment records')
  })
  it('list filter: receipt, method, semester, ledger or category', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    const shown = () => ['PC-1', 'PC-2', 'PC-3'].filter(c => screen.queryByText(c))
    for (const [q, want] of [['r-2', ['PC-2']], ['cash', ['PC-1']], ['year one', ['PC-1']], ['tf', ['PC-1']], ['guild', ['PC-3']]] as const) {
      await user.clear(filterBox())
      await user.type(filterBox(), q)
      expect(shown()).toEqual(want)
    }
  })
  it('nothing recorded: "No payments recorded"', async () => {
    st.stmt = { data: statement({ paymentHistory: [] }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    expect(screen.getByText('No payments recorded')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Clear filters/ })).not.toBeInTheDocument()
  })
  it('filters match nothing: "No matching payments" and Clear filters clears both', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    await pickOption(user, /All Categories/, 'Advance Deposit')
    await user.type(filterBox(), 'zzz')
    expect(screen.getByText('No matching payments')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(filterBox()).toHaveValue('')
    expect(screen.getByText('PC-1')).toBeInTheDocument()
    expect(screen.getByText('PC-2')).toBeInTheDocument()
  })
})

// ── Receipt actions ─────────────────────────────────────────────────────────

describe('receipt actions', () => {
  async function flat(user: User) {
    await loadStudent(user)
    await user.click(screen.getByRole('switch', { name: /By Semester/ }))
  }
  it('View Receipt: the payment, the student and the programme', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    await openActions(user, row('PC-2'))
    await user.click(screen.getByRole('button', { name: /View Receipt/ }))
    expect(screen.getByTestId('receipt')).toHaveTextContent(
      'receiptNo=R-2 feeType=NCHE studentName=Ann Mary Nakato studentNo=2400001 programName=Bachelor of Business Administration amount=100 currencyCode=US Dollar print=false')
  })
  it('Print Receipt with permission: opened set to print; closing switches print off', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    await openActions(user, row('PC-1'))
    await user.click(screen.getByRole('button', { name: /Print Receipt/ }))
    expect(screen.getByTestId('receipt')).toHaveTextContent('print=true')
    await user.click(screen.getByRole('button', { name: 'close receipt' }))
    expect(screen.queryByTestId('receipt')).not.toBeInTheDocument()
    await openActions(user, row('PC-1'))
    await user.click(screen.getByRole('button', { name: /View Receipt/ }))
    expect(screen.getByTestId('receipt')).toHaveTextContent('print=false')
  })
  it('Print Receipt without permission: a message, nothing opens', async () => {
    perms.print = false
    const { user } = renderUi(<Page />)
    await flat(user)
    await openActions(user, row('PC-1'))
    await user.click(screen.getByRole('button', { name: /Print Receipt/ }))
    expect(screen.getByText('You don’t have permission to print receipts. Ask an administrator to grant it.')).toBeInTheDocument()
    expect(screen.queryByTestId('receipt')).not.toBeInTheDocument()
  })
  it('a payment with no receipt: no receipt number for the pop-up and no Copy Receipt #', async () => {
    const { user } = renderUi(<Page />)
    await flat(user)
    await openActions(user, row('PC-3'))
    expect(screen.queryByRole('button', { name: /Copy Receipt #/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /View Receipt/ }))
    expect(screen.getByTestId('receipt')).toHaveTextContent('receiptNo=PC-3')
  })
  it('Copy Receipt # and Copy Code', async () => {
    const { user } = renderUi(<Page />)
    const write = vi.spyOn(navigator.clipboard, 'writeText')
    await flat(user)
    await openActions(user, row('PC-1'))
    await user.click(screen.getByRole('button', { name: /Copy Receipt #/ }))
    expect(write).toHaveBeenLastCalledWith('R-1')
    expect(await screen.findByText('Receipt Number copied to clipboard')).toBeInTheDocument()
    await openActions(user, row('PC-1'))
    await user.click(screen.getByRole('button', { name: /Copy Code/ }))
    expect(write).toHaveBeenLastCalledWith('PC-1')
    expect(await screen.findByText('Payment Code copied to clipboard')).toBeInTheDocument()
  })
  it('no payment code: no Copy Code', async () => {
    st.stmt = { data: statement({ paymentHistory: [pay({ paymentCode: null, receipt: 'R-ONLY' })] }) }
    const { user } = renderUi(<Page />)
    await flat(user)
    await openActions(user, row('R-ONLY'))
    expect(screen.queryByRole('button', { name: /Copy Code/ })).not.toBeInTheDocument()
  })
})

// ── Outstanding items ───────────────────────────────────────────────────────

describe('outstanding items', () => {
  it('rows, with 0.00 rows left out and a missing currency shown as UGX', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Outstanding Items'))
    await user.click(screen.getByRole('switch', { name: /By Semester/ }))
    expect(cells(row('Tuition Fee'))).toEqual(['1', 'Tuition Fee', 'Year 2 · Semester 1', 'Semester Fee', '450.00', 'USD'])
    expect(cells(screen.getByText('20,000.00', { selector: 'td' }).closest('tr') as HTMLElement)).toEqual(['2', 'NCHE', '—', 'NCHE', '20,000.00', 'UGX'])
    expect(screen.queryByText('Rounding leftover')).not.toBeInTheDocument()
  })
  it('no description: "Fee Assessment"', async () => {
    st.stmt = { data: statement({ outstandingItems: [owe({ description: null })] }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Outstanding Items'))
    expect(screen.getByText('Fee Assessment')).toBeInTheDocument()
  })
  it('group header: "{n} due" and the total per currency', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Outstanding Items'))
    expect(groupBtn('Year 2 · Semester 1')).toHaveTextContent('1 due')
    expect(groupBtn('Year 2 · Semester 1')).toHaveTextContent('USD450.00')
  })
  it('footer: counts and the total per currency', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Outstanding Items'))
    const foot = document.querySelector('.ss-foot') as HTMLElement
    expect(foot).toHaveTextContent('Showing 2 of 2 outstanding items')
    expect(foot).toHaveTextContent('Total Current Outstanding:USD 450.00 • UGX 20,000.00')
  })
  it('nothing owed: "Fully settled"', async () => {
    st.stmt = { data: statement({ outstandingItems: [] }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Outstanding Items'))
    expect(screen.getByText('Fully settled')).toBeInTheDocument()
  })
  it('filters match nothing: "No matching items"', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Outstanding Items'))
    await user.type(filterBox(), 'zzz')
    expect(screen.getByText('No matching items')).toBeInTheDocument()
  })
})

// ── Future payments ─────────────────────────────────────────────────────────

describe('future payments', () => {
  it('rows; no category dropdown on this tab', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Future Payments'))
    expect(screen.queryByRole('button', { name: /All Categories/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: /By Semester/ }))
    expect(cells(row('Semester 2 fee'))).toEqual(['1', 'Semester 2 fee', 'Year 2 · Semester 2', '900.00', 'USD'])
    expect(cells(row('Graduation'))).toEqual(['2', 'Graduation', '—', '50,000.00', 'UGX'])
  })
  it('group header: "{n} scheduled" and the total per currency', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Future Payments'))
    await user.click(screen.getByRole('button', { name: 'Expand all' }))
    expect(groupBtn('Year 2 · Semester 2')).toHaveTextContent('1 scheduled')
    expect(groupBtn('Year 2 · Semester 2')).toHaveTextContent('USD900.00')
  })
  it('footer: counts and "Total Future Due" (amounts added as they are, whatever the currency)', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Future Payments'))
    const foot = document.querySelector('.ss-foot') as HTMLElement
    expect(foot).toHaveTextContent('Showing 2 of 2 future payments')
    expect(foot).toHaveTextContent('Total Future Due:50,900.00')
  })
  it('none: "No future payments"', async () => {
    st.stmt = { data: statement({ futurePayments: [] }) }
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Future Payments'))
    expect(screen.getByText('No future payments')).toBeInTheDocument()
  })
  it('filter matches nothing: "No matching scheduled items"', async () => {
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(tab('Future Payments'))
    await user.type(filterBox(), 'zzz')
    expect(screen.getByText('No matching scheduled items')).toBeInTheDocument()
  })
})

// ── Statement PDF ───────────────────────────────────────────────────────────

describe('statement PDF', () => {
  const pdf = () => screen.getByRole('button', { name: /PDF/ })
  it('no student: can\'t be clicked', () => {
    renderUi(<Page />)
    expect(pdf()).toBeDisabled()
  })
  it('with print permission: opens the signed PDF in a new tab', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(pdf())
    expect(open).toHaveBeenCalledWith('/api/v1/students/studentstatement/stu1/pdf', '_blank')
    expect(screen.getByText('Opening official signed statement PDF…')).toBeInTheDocument()
  })
  it('without it: a message and nothing opens', async () => {
    perms.print = false
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { user } = renderUi(<Page />)
    await loadStudent(user)
    await user.click(pdf())
    expect(open).not.toHaveBeenCalled()
    expect(screen.getByText('You don’t have permission to print student statements. Ask an administrator to grant it.')).toBeInTheDocument()
  })
})
