// Finance Dashboard: part 3 "The whole page"
// (docs/finance-unit-tests/1-general/FINANCE_DASHBOARD_UNIT_TESTS.md).
// Every data hook is a stand-in the test fills in; the student list pop-up
// (tested on its own) is a stand-in that says which list it was opened for.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthError } from '@/lib/api/client'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

type Q = {
  data?: unknown; isError?: boolean; error?: unknown; isPending?: boolean; isSuccess?: boolean; isFetching?: boolean
  isPlaceholderData?: boolean; dataUpdatedAt?: number; refetch: ReturnType<typeof vi.fn>
}
const q = (data?: unknown, over: Partial<Q> = {}): Q => ({
  data, isError: false, isPending: data === undefined, isSuccess: data !== undefined, isFetching: false, dataUpdatedAt: 0, refetch: vi.fn(), ...over,
})
const failed = (error: unknown = new Error('Server down')): Q => q(undefined, { isError: true, isPending: false, error })

const s: Record<'current' | 'intakes' | 'summary' | 'out' | 'fees' | 'recent' | 'att' | 'coll' | 'disc', Q> = {} as never
const calls: { summary: unknown[][]; recent: unknown[][]; coll: unknown[][]; disc: unknown[][]; intakes: unknown[][] } = { summary: [], recent: [], coll: [], disc: [], intakes: [] }
vi.mock('@/hooks/academic/useIntakes', () => ({
  useCurrentAcademicIntake: () => s.current,
  useIntakesDropdown: (...a: unknown[]) => { calls.intakes.push(a); return s.intakes },
}))
vi.mock('@/hooks/finance/useFinanceDashboard', () => ({
  useDashboardSummary: (...a: unknown[]) => { calls.summary.push(a); return s.summary },
  useDashboardOutstanding: () => s.out,
  useDashboardCollectionByFeeType: () => s.fees,
  useDashboardRecentPayments: (...a: unknown[]) => { calls.recent.push(a); return s.recent },
  useDashboardAttention: () => s.att,
  useDashboardCollections: (...a: unknown[]) => { calls.coll.push(a); return s.coll },
  useDashboardDiscounts: (...a: unknown[]) => { calls.disc.push(a); return s.disc },
}))
vi.mock('@/app/finance/dashboard/_components/StudentListModal', () => ({
  StudentListModal: (p: { kind: string; intakeGuid: string; intakeLabel: string; onClose: () => void }) => (
    <div data-testid="student-list">list: {p.kind} · {p.intakeGuid} · {p.intakeLabel}<button onClick={p.onClose}>close list</button></div>
  ),
}))

import Page from '@/app/finance/dashboard/page'

// The trend chart only draws once it has a width; jsdom has no layout.
beforeAll(() => {
  ;(window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    cb: (e: unknown[]) => void
    constructor(cb: (e: unknown[]) => void) { this.cb = cb }
    observe() { this.cb([{ contentRect: { width: 800 } }]) }
    unobserve() {}
    disconnect() {}
  }
})

function ymd(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const today = ymd(new Date())
const yesterday = ymd(new Date(Date.now() - 86_400_000))
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (v: string) => { const [y, m, d] = v.split('-').map(Number); return `${String(d).padStart(2, '0')} ${MON[m - 1]} ${y}` }

const intake = { intakeGuid: 'in1', description: 'January 2026', intakeCode: 'JAN26' }
const totals = (net: number) => ({ gross: net, discount: 0, net, receiptCount: 1 })
const summary = (over: Record<string, unknown> = {}) => ({
  currencies: [{ currencyCode: 'UGX', current: totals(57_400_000), previous: totals(51_000_000), netChangePercent: 12.5 }], ...over,
})
const outstanding = (over: Record<string, unknown> = {}) => ({
  generatedAt: '2026-12-09T10:15:00', studentCount: 200, owingStudentCount: 120, clearedStudentCount: 60, blockedStudentCount: 20,
  owingNotBlockedStudentCount: 100, clearedStudentPercent: 30, owingNotBlockedStudentPercent: 50, blockedStudentPercent: 10, blockedBelowPercent: 50,
  byCurrency: [{ currencyCode: 'UGX', owingStudentCount: 120, fee: 9e9, collected: 4e9, discount: 1e8, outstanding: 4e9, previousOutstanding: 1.48e9, totalOutstanding: 5.48e9 }],
  byLedger: [{ ledgerGuid: 'l1', ledgerCode: 'INST1', ledgerName: 'Tuition', currencyCode: 'UGX', owingStudentCount: 80, fee: 0, collected: 0, discount: 0, outstanding: 0, previousOutstanding: 0, totalOutstanding: 3e9 }],
  byProgram: [{ programName: 'BBA', currencyCode: 'UGX', owingStudentCount: 40, outstanding: 0, previousOutstanding: 0, totalOutstanding: 2e9 }],
  bySponsorCategory: [{ sponsorCategory: 'Not specified', currencyCode: 'UGX', owingStudentCount: 120, totalOutstanding: 5.48e9 }],
  topDefaulters: [{ currencyCode: 'UGX', defaulters: [{ studentGuid: 'd1', studentNumber: 'SN1', studentName: 'Dan Default', programName: 'BBA', clearancePercent: 12, totalOutstanding: 9_000_000 }] }],
  ...over,
})
const feeType = (over: Record<string, unknown> = {}) => ({
  feeType: 3, feeTypeName: 'Tuition', currencyCode: 'UGX', studentCount: 10, fullyPaidStudentCount: 5,
  expected: 1_000_000, collected: 750_000, overpaid: 0, discount: 0, outstanding: 250_000, collectionRatePercent: 75, ...over,
})
const fees = (over: Record<string, unknown> = {}) => ({
  generatedAt: '2026-12-09T10:20:00', studentCount: 200, registeredCount: 150, feeTypes: [feeType()], regulatoryFees: [], ...over,
})
const payment = (over: Record<string, unknown> = {}) => ({
  category: 1, categoryName: 'Tuition', receipt: 'RCP-1', studentNumber: 'SN1', studentName: 'Ann Payer', programName: 'BBA',
  feeTypes: ['Tuition', 'Library'], amount: 500000, currencyCode: 'UGX', payType: 1, payTypeName: 'Cash', payDate: today, entryTime: `${today}T15:50:02`, ...over,
})
const recent = (over: Record<string, unknown> = {}) => ({ date: `${today}T00:00:00`, totalCount: 1, items: [payment()], ...over })
const attention = (over: Record<string, unknown> = {}) => ({
  asOfDate: today, bankUsageDays: 30, blockedBanks: [], lowReceiptBooks: [], categoriesWithoutActiveBook: [], missingExchangeRates: [], ...over,
})
const collections = (over: Record<string, unknown> = {}) => ({ fromDate: '', toDate: '', trend: [], byCategory: [], byPayType: [], topLedgers: [], byUser: [], ...over })
const discounts = (over: Record<string, unknown> = {}) => ({
  fromDate: '', toDate: '', discountedStudentCount: 14,
  byCurrency: [{
    currencyCode: 'UGX', discount: 3_200_000, tuitionGross: 0, percentOfTuitionGross: 12.5,
    types: [{ discountGuid: 'd1', discountCode: 'STAFF', discountName: 'Staff discount', studentCount: 4, lineCount: 4, amount: 2_000_000, sharePercent: 62.5 }],
  }],
  ...over,
})

let client: ReturnType<typeof makeQueryClient>
function renderPage() {
  client = makeQueryClient()
  const user = userEvent.setup()
  return { user, ...render(<Page />, { wrapper: withQueryClient(client) }) }
}
type User = ReturnType<typeof renderPage>['user']
const pickers = () => screen.getAllByPlaceholderText('dd/mm/yyyy') as HTMLInputElement[]
async function typeDate(user: User, box: HTMLInputElement, digits: string) {
  await user.clear(box)
  await user.type(box, digits)
}
const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(name) })
const card = (title: string) => screen.getByText(title, { selector: '.card-title' }).closest('.card') as HTMLElement

beforeEach(() => {
  push.mockClear()
  for (const k of Object.keys(calls) as (keyof typeof calls)[]) calls[k] = []
  s.current = q(intake)
  s.intakes = q(undefined, { isPending: true })
  s.summary = q(summary())
  s.out = q(outstanding())
  s.fees = q(fees())
  s.recent = q(recent())
  s.att = q(attention())
  s.coll = q(collections())
  s.disc = q(discounts())
})

// ── Picking the intake ──────────────────────────────────────────────────────

describe('picking the intake', () => {
  it('the current intake: its figures, labelled "{description} ({code})"', () => {
    renderPage()
    expect(screen.getByText(/January 2026 \(JAN26\) · Real-time overview/)).toBeInTheDocument()
    expect(calls.summary.at(-1)).toEqual(['in1', ''])
    expect(calls.intakes.at(-1)).toEqual([false])
  })
  it('no current intake: the newest from the intake list', () => {
    s.current = q(null)
    s.intakes = q([{ intakeGuid: 'a', description: 'Jan 2025', intakeCode: '2025-01' }, { intakeGuid: 'b', description: 'Sep 2026', intakeCode: '2026-09' }, { intakeGuid: 'c', description: 'May 2026', intakeCode: '2026-05' }])
    renderPage()
    expect(calls.intakes.at(-1)).toEqual([true])
    expect(calls.summary.at(-1)![0]).toBe('b')
    expect(screen.getByText(/Sep 2026 \(2026-09\)/)).toBeInTheDocument()
  })
  it('no intakes at all: "No intake is set up yet"', () => {
    s.current = q(null)
    s.intakes = q([])
    renderPage()
    expect(screen.getByText('No intake is set up yet')).toBeInTheDocument()
    expect(screen.getByText(/Add one in Intake Master\./)).toBeInTheDocument()
    expect(screen.queryByText('Live')).not.toBeInTheDocument()
  })
  it('both intake lookups fail: "Couldn’t load the intake" and Try again reloads both', async () => {
    s.current = failed()
    s.intakes = failed(new Error('Intakes unavailable'))
    const { user } = renderPage()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Couldn’t load the intake')
    expect(alert).toHaveTextContent('Intakes unavailable')
    await user.click(within(alert).getByRole('button', { name: /Try again/ }))
    expect(s.current.refetch).toHaveBeenCalled()
    expect(s.intakes.refetch).toHaveBeenCalled()
  })
  it('no permission (any part refused): one message for the page', () => {
    s.fees = failed(new AuthError('forbidden', 'Forbidden'))
    renderPage()
    expect(screen.getByText('You don’t have permission to view the Finance Dashboard')).toBeInTheDocument()
    expect(screen.queryByText('Needs Attention')).not.toBeInTheDocument()
  })
})

// ── Header ──────────────────────────────────────────────────────────────────

describe('header', () => {
  it('normal: "Live" with the last-updated time', () => {
    const at = new Date(2026, 11, 9, 9, 7).getTime()
    s.summary = q(summary(), { dataUpdatedAt: at })
    renderPage()
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(screen.getByText('Live').parentElement).toHaveTextContent('updated 09:07')
  })
  it('today\'s figures failed: "Updates paused"', () => {
    s.summary = failed()
    renderPage()
    expect(screen.getByText('Updates paused')).toBeInTheDocument()
  })
  it('recent payments failed: "Updates paused"', () => {
    s.recent = failed()
    renderPage()
    expect(screen.getByText('Updates paused')).toBeInTheDocument()
  })
  it('a past day picked: "Past day"', async () => {
    const { user } = renderPage()
    await typeDate(user, pickers()[0], '01112026')
    expect(screen.getByText('Past day')).toBeInTheDocument()
  })
  it('refresh reloads every dashboard figure', async () => {
    const { user } = renderPage()
    const spy = vi.spyOn(client, 'invalidateQueries')
    await user.click(screen.getByRole('button', { name: 'Refresh the dashboard' }))
    expect(spy).toHaveBeenCalledWith({ queryKey: ['finance', 'dashboard'] })
  })
  it('Exchange Rates and Collect Payment buttons', async () => {
    const { user } = renderPage()
    await user.click(screen.getByRole('button', { name: /Exchange Rates/ }))
    expect(push).toHaveBeenLastCalledWith('/finance/exchange-rates')
    await user.click(screen.getByRole('button', { name: /Collect Payment/ }))
    expect(push).toHaveBeenLastCalledWith('/finance/payment-console')
  })
})

// ── Summary cards ───────────────────────────────────────────────────────────

describe('summary cards', () => {
  const kpi = (label: string) => screen.getByText(label, { selector: '.fd-kpi-lbl' }).closest('.fd-kpi') as HTMLElement
  it('collected card: "Collected Today", a line per currency, spelt-out amount with the full figure on hover', () => {
    s.summary = q(summary({ currencies: [
      { currencyCode: 'UGX', current: totals(57_400_000), previous: totals(51_000_000), netChangePercent: 12.5 },
      { currencyCode: 'USD', current: totals(1250), previous: totals(1500), netChangePercent: -16.7 },
    ] }))
    renderPage()
    const c = kpi('Collected Today')
    expect(c).toHaveTextContent('UGX57.4 million')
    expect(within(c).getByTitle('UGX 57,400,000')).toBeInTheDocument()
    expect(c).toHaveTextContent('USD1,250')
    expect(c).toHaveTextContent('↑ 12.5%vs yesterday')
    expect(c).toHaveTextContent('↓ 16.7%vs yesterday')
    expect(within(c).getByTitle('Yesterday UGX 51,000,000')).toBeInTheDocument()
  })
  it('no figure for the day before: "—"', () => {
    s.summary = q(summary({ currencies: [{ currencyCode: 'UGX', current: totals(10), previous: totals(0), netChangePercent: null }] }))
    renderPage()
    expect(kpi('Collected Today')).toHaveTextContent('10—vs yesterday')
  })
  it('nothing collected: "Nothing collected today or yesterday"', () => {
    s.summary = q(summary({ currencies: [] }))
    renderPage()
    expect(kpi('Collected Today')).toHaveTextContent('Nothing collected today or yesterday')
  })
  it('pick an earlier day: "Collected {dd Mon yyyy}", that day asked for, "vs day before"', async () => {
    const { user } = renderPage()
    await typeDate(user, pickers()[0], '01112026')
    const c = kpi('Collected 01 Nov 2026')
    expect(calls.summary.at(-1)).toEqual(['in1', '2026-11-01'])
    expect(calls.recent.at(-1)).toEqual(['in1', 3, '2026-11-01'])
    expect(c).toHaveTextContent('vs day before')
  })
  it('nothing collected on a past day: "…that day or the day before"', async () => {
    s.summary = q(summary({ currencies: [] }))
    const { user } = renderPage()
    await typeDate(user, pickers()[0], '01112026')
    expect(kpi('Collected 01 Nov 2026')).toHaveTextContent('Nothing collected that day or the day before')
  })
  it('the date picker refuses a day after today', async () => {
    const { user } = renderPage()
    const t = new Date(Date.now() + 2 * 86_400_000)
    await typeDate(user, pickers()[0], `${String(t.getDate()).padStart(2, '0')}${String(t.getMonth() + 1).padStart(2, '0')}${t.getFullYear()}`)
    expect(screen.getByText('Pick today or an earlier day')).toBeInTheDocument()
    expect(calls.summary.at(-1)).toEqual(['in1', ''])
  })
  it('pick today again: back to "Collected Today"', async () => {
    const { user } = renderPage()
    await typeDate(user, pickers()[0], '01112026')
    const [y, m, d] = today.split('-')
    await typeDate(user, pickers()[0], `${d}${m}${y}`)
    expect(kpi('Collected Today')).toBeInTheDocument()
    expect(calls.summary.at(-1)).toEqual(['in1', ''])
  })
  it('Students Fully Cleared: count, and opens the cleared list for the intake', async () => {
    const { user } = renderPage()
    const btn = screen.getByRole('button', { name: /Students Fully Cleared/ })
    expect(btn).toHaveTextContent('60students')
    expect(btn).toHaveTextContent('of 200 students')
    await user.click(btn)
    expect(screen.getByTestId('student-list')).toHaveTextContent('list: cleared · in1 · January 2026 (JAN26)')
    await user.click(screen.getByRole('button', { name: 'close list' }))
    expect(screen.queryByTestId('student-list')).not.toBeInTheDocument()
  })
  it('Access Blocked: count, and opens the blocked list', async () => {
    const { user } = renderPage()
    const btn = screen.getByRole('button', { name: /Access Blocked/ })
    expect(btn).toHaveTextContent('20students')
    expect(btn).toHaveTextContent('Below 50% clearance')
    await user.click(btn)
    expect(screen.getByTestId('student-list')).toHaveTextContent('list: blocked')
  })
  it('Outstanding Balances: owed per currency, and opens the Outstanding tab', async () => {
    const { user } = renderPage()
    const btn = screen.getByRole('button', { name: /Outstanding Balances/ })
    expect(btn).toHaveTextContent('120owing')
    expect(btn).toHaveTextContent('UGX 5.48 billion owed')
    expect(tab('Outstanding')).toHaveAttribute('aria-selected', 'false')
    await user.click(btn)
    expect(tab('Outstanding')).toHaveAttribute('aria-selected', 'true')
  })
  it('nothing owed: "Nothing owed"', () => {
    s.out = q(outstanding({ byCurrency: [] }))
    renderPage()
    expect(screen.getByRole('button', { name: /Outstanding Balances/ })).toHaveTextContent('Nothing owed')
  })
  it('a card fails: "Couldn’t load" with a Retry, and is not a button', async () => {
    s.out = failed()
    const { user } = renderPage()
    const c = kpi('Students Fully Cleared')
    expect(c.tagName).toBe('DIV')
    expect(c).toHaveTextContent('Couldn’t load')
    await user.click(within(c).getByRole('button', { name: 'Retry' }))
    expect(s.out.refetch).toHaveBeenCalled()
  })
})

// ── Needs attention ─────────────────────────────────────────────────────────

describe('needs attention', () => {
  const att = () => card('Needs Attention')
  it('nothing to flag', () => {
    renderPage()
    expect(att()).toHaveTextContent('Nothing needs attention')
    expect(att()).toHaveTextContent('Rates, receipt books and banks all look fine.')
  })
  it('blocked banks used recently', () => {
    s.att = q(attention({ blockedBanks: [{ shortCode: 'XB', bankName: 'Ex Bank', reason: 'Closed', recentPaymentCount: 3 }] }))
    renderPage()
    expect(att()).toHaveTextContent('Blocked banks in use')
    expect(att()).toHaveTextContent('Payments in the last 30 days')
    expect(att()).toHaveTextContent('Ex Bank')
    expect(att()).toHaveTextContent('3 payments')
  })
  it('receipt books: a category with none active, and a book running low, with a link', async () => {
    s.att = q(attention({
      categoriesWithoutActiveBook: ['NCHE', { categoryName: 'Guild' }],
      lowReceiptBooks: [{ receiptBookGuid: 'rb1', bookCode: 'BK-07', categoryName: 'Tuition', remaining: 12, totalCount: 100 }],
    }))
    const { user } = renderPage()
    expect(att()).toHaveTextContent('Receipt books running low')
    expect(within(att()).getAllByText('No active book')).toHaveLength(2)
    expect(within(att()).getAllByText('Cashiers can’t issue receipts')).toHaveLength(2)
    expect(att()).toHaveTextContent('Guild')
    expect(att()).toHaveTextContent('BK-07')
    expect(att()).toHaveTextContent('Tuition · book of 100')
    expect(att()).toHaveTextContent('12 left')
    await user.click(within(att()).getByRole('button', { name: /Receipt books/ }))
    expect(push).toHaveBeenCalledWith('/finance/receipt-books')
  })
  it('exchange rates not set today, and never set', async () => {
    s.att = q(attention({ missingExchangeRates: [
      { currencyCode: 'USD', currencyName: 'US Dollar', lastRateDate: '2026-12-06', daysSinceLastRate: 3 },
      { currencyCode: 'EUR', currencyName: 'Euro', lastRateDate: '2026-12-08', daysSinceLastRate: 1 },
      { currencyCode: 'KES', currencyName: 'Kenyan Shilling', lastRateDate: null, daysSinceLastRate: null },
    ] }))
    const { user } = renderPage()
    expect(att()).toHaveTextContent('Exchange rates not set today')
    expect(att()).toHaveTextContent('Last set 06/Dec/2026')
    expect(att()).toHaveTextContent('3 days old')
    expect(att()).toHaveTextContent('1 day old')
    expect(att()).toHaveTextContent('No rate on record')
    expect(att()).toHaveTextContent('Never set')
    await user.click(within(att()).getByRole('button', { name: /Set rates/ }))
    expect(push).toHaveBeenCalledWith('/finance/exchange-rates')
  })
  it('count: urgent items in the heading', () => {
    s.att = q(attention({
      blockedBanks: [{ shortCode: 'XB', bankName: 'Ex Bank', reason: 'Closed', recentPaymentCount: 1 }],
      lowReceiptBooks: [{ receiptBookGuid: 'rb1', bookCode: 'BK-07', categoryName: 'Tuition', remaining: 12, totalCount: 100 }],
      missingExchangeRates: [{ currencyCode: 'KES', currencyName: 'Kenyan Shilling', lastRateDate: null, daysSinceLastRate: null }],
    }))
    renderPage()
    expect(att()).toHaveTextContent('2 urgent · 3 items to review')
  })
  it('fails: "Couldn’t load the attention list"', () => {
    s.att = failed()
    renderPage()
    expect(att()).toHaveTextContent('Couldn’t load the attention list')
  })
})

// ── Analysis tabs ───────────────────────────────────────────────────────────

describe('analysis: trends', () => {
  const chart = () => screen.getByRole('img', { name: /Collections over/ })
  async function novemberRange(user: User) {
    await typeDate(user, pickers()[1], '01112026')
    await typeDate(user, pickers()[2], '30112026')
  }
  const novTrend = collections({ trend: [
    { currencyCode: 'UGX', net: 100, periodStart: '2026-11-02T00:00:00' },
    { currencyCode: 'UGX', net: 50, periodStart: '2026-11-03T00:00:00' },
    { currencyCode: 'UGX', net: 25, periodStart: '2026-11-20T00:00:00' },
    { currencyCode: 'USD', net: 9, periodStart: '2026-11-02T00:00:00' },
  ] })

  it('default: Collection Trends, the 1st of this month to today, by Day', () => {
    renderPage()
    expect(tab('Collection Trends')).toHaveAttribute('aria-selected', 'true')
    const first = `${today.slice(0, 8)}01`
    expect(calls.coll.at(-1)).toEqual(['in1', first, today, 'Day', true])
    expect(pickers()[1]).toHaveValue(`01/${today.slice(5, 7)}/${today.slice(0, 4)}`)
  })
  it('From after To: refused', async () => {
    const { user } = renderPage()
    await typeDate(user, pickers()[1], '01112026')
    await typeDate(user, pickers()[2], '10112026')
    await typeDate(user, pickers()[1], '20112026')
    expect(screen.getByText('From date can’t be after the to date')).toBeInTheDocument()
  })
  it('range over 366 days: message, and nothing is loaded', async () => {
    const { user } = renderPage()
    await typeDate(user, pickers()[1], '01012025')
    expect(screen.getByRole('alert')).toHaveTextContent('The date range cannot exceed 366 days.')
    expect(calls.coll.at(-1)![4]).toBe(false)
    expect(calls.disc.at(-1)![3]).toBe(false)
    expect(screen.getByText('Pick a date range to see collections.')).toBeInTheDocument()
  })
  it('by Day: one point per day, days with no payments at zero', async () => {
    s.coll = q(novTrend)
    const { user } = renderPage()
    await novemberRange(user)
    expect(chart()).toHaveAccessibleName('Collections over 30 periods, UGX 175 in total')
  })
  it('by Week: days added up into weeks, labelled "w/c {d} {Mon}"', async () => {
    s.coll = q(novTrend)
    const { user } = renderPage()
    await novemberRange(user)
    await user.click(screen.getByRole('button', { name: 'Day' }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Week'))
    expect(calls.coll.at(-1)).toEqual(['in1', '2026-11-01', '2026-11-30', 'Day', true])
    expect(chart()).toHaveAccessibleName('Collections over 6 periods, UGX 175 in total')
    expect(within(chart()).getByText('w/c 26 Oct')).toBeInTheDocument()
    expect(within(chart()).getByText('w/c 30 Nov')).toBeInTheDocument()
  })
  it('by Month: asked of the server by month, labelled "{Mon} {yyyy}"', async () => {
    s.coll = q(collections({ trend: [{ currencyCode: 'UGX', net: 40, periodStart: '2026-10-01T00:00:00' }, { currencyCode: 'UGX', net: 60, periodStart: '2026-11-01T00:00:00' }] }))
    const { user } = renderPage()
    await typeDate(user, pickers()[1], '15102026')
    await typeDate(user, pickers()[2], '30112026')
    await user.click(screen.getByRole('button', { name: 'Day' }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Month'))
    expect(calls.coll.at(-1)).toEqual(['in1', '2026-10-15', '2026-11-30', 'Month', true])
    expect(chart()).toHaveAccessibleName('Collections over 2 periods, UGX 100 in total')
    expect(within(chart()).getByText('Oct 2026')).toBeInTheDocument()
    expect(within(chart()).getByText('Nov 2026')).toBeInTheDocument()
  })
  it('several currencies: a switch, UGX first, and the chart follows the pick', async () => {
    s.coll = q(novTrend)
    const { user } = renderPage()
    await novemberRange(user)
    const sw = screen.getByRole('radiogroup', { name: 'Currency' })
    expect(within(sw).getByRole('radio', { name: 'UGX' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Collected over time · UGX')).toBeInTheDocument()
    await user.click(within(sw).getByRole('radio', { name: 'USD' }))
    expect(chart()).toHaveAccessibleName('Collections over 30 periods, USD 9 in total')
  })
  it('one currency only (not UGX): no switch, that currency picked', () => {
    s.coll = q(collections({ trend: [{ currencyCode: 'USD', net: 5, periodStart: `${today}T00:00:00` }] }))
    renderPage()
    expect(screen.queryByRole('radiogroup', { name: 'Currency' })).not.toBeInTheDocument()
    expect(screen.getByText('Collected over time · USD')).toBeInTheDocument()
  })
  it('breakdown by Category, Method, Fee type and Cashier', async () => {
    s.coll = q(collections({
      trend: [{ currencyCode: 'UGX', net: 1, periodStart: `${today}T00:00:00` }],
      byCategory: [{ currencyCode: 'UGX', net: 900, category: 1, categoryName: 'Tuition', receiptCount: 4 }, { currencyCode: 'USD', net: 5, category: 1, categoryName: 'Tuition USD', receiptCount: 1 }],
      byPayType: [{ currencyCode: 'UGX', net: 700, payType: 3, payTypeName: 'BANK', receiptCount: 2 }, { currencyCode: 'UGX', net: 200, payType: null, payTypeName: 'Unclassified', receiptCount: 1 }],
      topLedgers: [{ ledgerGuid: 'l1', ledgerCode: 'TF', ledgerName: 'Tuition Fee', category: 1, categoryName: 'Tuition', currencyCode: 'UGX', gross: 950 }, { ledgerGuid: 'l2', ledgerCode: null, ledgerName: 'Misc', category: 2, categoryName: 'Other', currencyCode: 'UGX', gross: 10 }],
      byUser: [{ currencyCode: 'UGX', net: 900, userName: 'Unknown user', receiptCount: 4 }],
    }))
    const { user } = renderPage()
    const side = () => screen.getByText('Breakdown').closest('.fd-side') as HTMLElement
    expect(side()).toHaveTextContent('Tuition · 4 receipts')
    expect(side()).not.toHaveTextContent('Tuition USD')
    await user.click(screen.getByRole('radio', { name: 'Method' }))
    expect(side()).toHaveTextContent('Bank · 2 receipts')
    expect(side()).toHaveTextContent('Unclassified · 1 receipts')
    await user.click(screen.getByRole('radio', { name: 'Fee type' }))
    expect(side()).toHaveTextContent('TF · Tuition Fee')
    expect(side()).toHaveTextContent('Misc')
    expect(side()).toHaveTextContent('Top fee types in UGX, fee value before discount')
    await user.click(screen.getByRole('radio', { name: 'Cashier' }))
    expect(side()).toHaveTextContent('Imported payments show as “Unknown user”')
    expect(side()).toHaveTextContent('Unknown user · 4 receipts')
  })
  it('a long list: "Show all {n}" opens the rest', async () => {
    s.coll = q(collections({
      trend: [{ currencyCode: 'UGX', net: 1, periodStart: `${today}T00:00:00` }],
      byCategory: Array.from({ length: 10 }, (_, i) => ({ currencyCode: 'UGX', net: 100 - i, category: i, categoryName: `Cat ${i}`, receiptCount: 1 })),
    }))
    const { user } = renderPage()
    expect(screen.queryByText(/^Cat 9/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Show all 10 rows/ }))
    expect(screen.getByText(/^Cat 9/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Show top 8 only/ })).toBeInTheDocument()
  })
  it('nothing in the range', () => {
    s.coll = q(collections())
    renderPage()
    expect(screen.getByText('Nothing in this range.')).toBeInTheDocument()
  })
  it('fails: "Couldn’t load collections" and Try again', async () => {
    s.coll = failed(new Error('Trend error'))
    const { user } = renderPage()
    const panel = screen.getByText('Couldn’t load collections').closest('[role="alert"]') as HTMLElement
    expect(panel).toHaveTextContent('Trend error')
    await user.click(within(panel).getByRole('button', { name: /Try again/ }))
    expect(s.coll.refetch).toHaveBeenCalled()
  })
})

describe('analysis: discounts', () => {
  it('total given, share of tuition and the list by discount type', async () => {
    const { user } = renderPage()
    await user.click(tab('Discounts'))
    expect(screen.getByText('Total discount given · UGX')).toBeInTheDocument()
    expect(screen.getByText('Total discount given · UGX').parentElement).toHaveTextContent('UGX 3.2 million')
    expect(screen.getByText(/1 discount type · 14 students in all currencies/)).toBeInTheDocument()
    expect(screen.getByText('Share of UGX tuition fee value').nextElementSibling).toHaveTextContent('12.5%')
    expect(screen.getByText('Staff discount').parentElement).toHaveTextContent('4 students')
  })
  it('no discounts: "No discounts given in this range."', async () => {
    s.disc = q(discounts({ byCurrency: [] }))
    const { user } = renderPage()
    await user.click(tab('Discounts'))
    expect(screen.getByText('No discounts given in this range.')).toBeInTheDocument()
  })
  it('the Discount report link', async () => {
    const { user } = renderPage()
    await user.click(tab('Discounts'))
    await user.click(screen.getByRole('button', { name: /Discount report/ }))
    expect(push).toHaveBeenCalledWith('/finance/reports/discount')
  })
})

describe('analysis: outstanding', () => {
  async function openTab(user: User) { await user.click(tab('Outstanding')) }
  it('student clearance and the total owed, split current / earlier', async () => {
    const { user } = renderPage()
    await openTab(user)
    expect(screen.getByText('Student clearance')).toBeInTheDocument()
    expect(screen.getByText('200 students in this intake')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Students by clearance: Fully cleared 30%, Owing, not blocked 50%, Blocked · below 50% 10%' })).toBeInTheDocument()
    expect(screen.getByText('Total owed · UGX')).toBeInTheDocument()
    expect(screen.getByText(/owed by 120 students/)).toBeInTheDocument()
    expect(screen.getByText('Current semester')).toBeInTheDocument()
    expect(screen.getByText('Earlier semesters')).toBeInTheDocument()
  })
  it('by ledger, by programme and top defaulters', async () => {
    const { user } = renderPage()
    await openTab(user)
    expect(screen.getByText(/INST1 · Tuition/)).toBeInTheDocument()
    expect(screen.getByText('BBA', { selector: '.fd-bars-lbl' })).toHaveTextContent('BBA · 40 students')
    const row = screen.getByText('Dan Default').closest('tr') as HTMLElement
    expect(row).toHaveTextContent('12%')
    expect(row).toHaveTextContent('9,000,000')
  })
  it('by sponsor: hidden when every student is "Not specified"', async () => {
    const { user } = renderPage()
    await openTab(user)
    expect(screen.queryByText('By sponsor category')).not.toBeInTheDocument()
  })
  it('by sponsor: shown when categories are set up', async () => {
    s.out = q(outstanding({ bySponsorCategory: [{ sponsorCategory: 'Government', currencyCode: 'UGX', owingStudentCount: 3, totalOutstanding: 10 }] }))
    const { user } = renderPage()
    await openTab(user)
    expect(screen.getByText('By sponsor category')).toBeInTheDocument()
  })
  it('nothing owed: "Nothing is owed by this intake’s students."', async () => {
    s.out = q(outstanding({ byCurrency: [] }))
    const { user } = renderPage()
    await openTab(user)
    expect(screen.getByText('Nothing is owed by this intake’s students.')).toBeInTheDocument()
  })
  it('the Outstanding report link', async () => {
    const { user } = renderPage()
    await openTab(user)
    await user.click(screen.getByRole('button', { name: /Outstanding report/ }))
    expect(push).toHaveBeenCalledWith('/finance/reports/outstanding')
  })
  it('fails: "Couldn’t load outstanding balances"', async () => {
    s.out = failed()
    const { user } = renderPage()
    await openTab(user)
    expect(screen.getByText('Couldn’t load outstanding balances')).toBeInTheDocument()
  })
})

// ── Collection by fee type ──────────────────────────────────────────────────

describe('collection by fee type', () => {
  const feeCard = () => card('Collection by Fee Type — January 2026')
  it('each fee type: expected, collected and rate per currency', () => {
    renderPage()
    expect(feeCard()).toHaveTextContent('Tuition')
    expect(feeCard()).toHaveTextContent('75.0%')
    expect(feeCard()).toHaveTextContent('750,000 of 1,000,000')
    expect(feeCard()).toHaveTextContent('250,000 outstanding')
    expect(feeCard()).toHaveTextContent('As of 10:20')
  })
  it('overpaid by 1% or more: flagged', () => {
    s.fees = q(fees({ feeTypes: [feeType({ overpaid: 10_000 })] }))
    renderPage()
    expect(feeCard()).toHaveTextContent('Overpaid UGX 10,000: check payments')
  })
  it('overpaid by less than 1%: not flagged', () => {
    s.fees = q(fees({ feeTypes: [feeType({ overpaid: 9_999 })] }))
    renderPage()
    expect(feeCard()).not.toHaveTextContent('Overpaid')
  })
  it('registration fee: "{registered}/{students} registered"', () => {
    s.fees = q(fees({ feeTypes: [feeType({ feeType: 2, feeTypeName: 'Registration' })] }))
    renderPage()
    expect(feeCard()).toHaveTextContent('150/200 registered')
  })
  it('NCHE and Guild: their own strip', () => {
    s.fees = q(fees({ regulatoryFees: [{ category: 3, categoryName: 'NCHE', currencyCode: 'UGX', collected: 20000, receiptCount: 1, studentCount: 1 }] }))
    renderPage()
    expect(feeCard()).toHaveTextContent('NCHE & Guild collected')
    expect(feeCard()).toHaveTextContent('NCHE UGX 20,000')
  })
  it('still loading: "Loading…" and the first-load note', () => {
    s.fees = q(undefined)
    renderPage()
    expect(feeCard()).toHaveTextContent('Loading…')
    expect(feeCard()).toHaveTextContent('The first load can take a few seconds.')
  })
})

// ── Recent payments ─────────────────────────────────────────────────────────

describe('recent payments', () => {
  const rp = () => screen.getByText(/^Recent Payments/, { selector: '.card-title' }).closest('.card') as HTMLElement
  it('today: the latest 3, headed "— Today"', () => {
    renderPage()
    expect(calls.recent.at(-1)).toEqual(['in1', 3, ''])
    expect(rp()).toHaveTextContent('Recent Payments — Today')
    const row = within(rp()).getByText('Ann Payer').closest('tr') as HTMLElement
    expect(within(row).getAllByRole('cell').map(c => c.textContent)).toEqual(['RCP-1', 'Ann PayerSN1', 'BBA', 'Tuition, Library', '500,000', 'UGX', 'Cash', '15:50'])
  })
  it('none today: the latest day with payments, and "(3 of {n})"', () => {
    s.recent = q(recent({ date: `${yesterday}T00:00:00`, totalCount: 10, items: [payment(), payment({ receipt: 'R2' }), payment({ receipt: 'R3' })] }))
    renderPage()
    expect(rp()).toHaveTextContent(`Recent Payments — ${dayLabel(yesterday)}`)
    expect(rp()).toHaveTextContent('No payments yet today · showing the latest day with payments (3 of 10)')
  })
  it('no method: "Unclassified"; no entry time: "—"', () => {
    s.recent = q(recent({ items: [payment({ payType: null, payTypeName: 'Unclassified', entryTime: null, receipt: null })] }))
    renderPage()
    const row = within(rp()).getByText('Ann Payer').closest('tr') as HTMLElement
    const cells = within(row).getAllByRole('cell').map(c => c.textContent)
    expect(cells[6]).toBe('Unclassified')
    expect(cells[7]).toBe('—')
    expect(cells[0]).toBe('—')
  })
  it('a payment that arrived since the last refresh is highlighted; the first load is not', async () => {
    const { user } = renderPage()
    expect(within(rp()).getByText('Ann Payer').closest('tr')).not.toHaveClass('fd-new')
    s.recent = q(recent({ totalCount: 2, items: [payment({ receipt: 'RCP-2', studentName: 'Ben New' }), payment()] }))
    await user.click(tab('Discounts'))
    expect(within(rp()).getByText('Ben New').closest('tr')).toHaveClass('fd-new')
    expect(within(rp()).getByText('Ann Payer').closest('tr')).not.toHaveClass('fd-new')
  })
  it('View all: the Transaction report for that day', async () => {
    const { user } = renderPage()
    await user.click(within(rp()).getByRole('button', { name: /View all/ }))
    expect(push).toHaveBeenCalledWith(`/finance/reports/transaction?date=${today}`)
  })
  it('nothing yet: "No payments recorded yet."', () => {
    s.recent = q(recent({ items: [], totalCount: 0 }))
    renderPage()
    expect(rp()).toHaveTextContent('No payments recorded yet.')
  })
})
