// Payment Console: parts 1–3 "Utility functions", "Components" and "Pages"
// (docs/finance-unit-tests/2-payment-collection/PAYMENT_CONSOLE_UNIT_TESTS.md).
// The page's own helpers (money format, names, initials, penalty check,
// balance after) live inside the page file, so they're checked through what
// the page shows and sends. Every data hook is replaced with fixed data; the
// pop-ups that have their own tests are stand-ins.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOptionFor, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))

// ── Masters ──
const currencyList: { current: unknown[] } = { current: [] }
vi.mock('@/hooks/finance/useCurrencies', () => ({ useCurrenciesDropdown: () => ({ data: currencyList.current }) }))
vi.mock('@/hooks/finance/useReceiptBooks', () => ({
  useReceiptBookDropdown: () => ({ data: [
    { receiptBookGuid: 'rb-cash', bookCode: 'RB-CASH', category: 0, isActive: true },
    { receiptBookGuid: 'rb-bank', bookCode: 'RB-BANK', category: 1, isActive: true },
    { receiptBookGuid: 'rb-old', bookCode: 'RB-OLD', category: 0, isActive: false },
  ] }),
}))
const todayRates: { current: { data?: unknown[]; isLoading: boolean; isError: boolean; isSuccess: boolean } } = { current: { data: [], isLoading: false, isError: false, isSuccess: true } }
const createRate = { mutateAsync: vi.fn() }
vi.mock('@/hooks/finance/useExchangeRates', () => ({ useExchangeRatesByDate: () => todayRates.current, useCreateExchangeRate: () => createRate }))
vi.mock('@/components/modals/finance/TodayExchangeRateModal', () => ({
  TodayExchangeRateModal: (p: { isOpen: boolean; initialCurrencyGuid?: string }) => p.isOpen ? <div role="dialog" aria-label="Rate modal">rate for {p.initialCurrencyGuid ?? 'none'}</div> : null,
}))
vi.mock('@/components/ProcBankSearchSelect', () => ({
  ProcBankSearchSelect: (p: { value: string; onChange: (v: string) => void }) => <button type="button" onClick={() => p.onChange('bk1')}>{p.value ? 'bank picked' : 'pick bank'}</button>,
}))
vi.mock('@/hooks/academic/useSemesters', () => ({ useSemestersForProgram: () => ({ data: [] }) }))

// ── Payment console data ──
type Q = { data?: unknown; isLoading?: boolean; isFetching?: boolean; isError?: boolean; error?: unknown; isPending?: boolean }
const search: { current: Q & { fetchNextPage?: () => void; hasNextPage?: boolean } } = { current: {} }
const searchCalls: { term: string; enabled: boolean }[] = []
const profileQ: { current: Q } = { current: {} }
const payable: { current: Q } = { current: {} }
const payableCalls: { payDate: string | null; currencyGuid: string | null }[] = []
const rateCheck: { current: Q } = { current: {} }
const rateCheckCalls: unknown[] = []
const history: { current: Q } = { current: { data: [] } }
const allOutstanding: { current: Q } = { current: { data: [] } }
const ledgerOthers: { current: unknown[] } = { current: [] }
const createPayment = fakeMutation<Record<string, unknown>, unknown>()
const createPaymentOther = fakeMutation<Record<string, unknown>, unknown>()
vi.mock('@/hooks/finance/usePaymentConsole', async o => ({
  ...(await o<typeof import('@/hooks/finance/usePaymentConsole')>()),
  useSearchStudentsInfinite: (term: string, _s: number, enabled: boolean) => {
    searchCalls.push({ term, enabled })
    return enabled ? { fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isFetching: false, ...search.current } : { data: undefined, isFetching: false }
  },
  useStudentProfile: (guid: string | null) => (guid ? profileQ.current : {}),
  useCurrentSemesterPayable: (guid: string | null, _e: boolean, _s: unknown, payDate: string | null, currencyGuid: string | null) => {
    payableCalls.push({ payDate, currencyGuid })
    return guid ? payable.current : {}
  },
  useExchangeRateCheck: (params: unknown) => { rateCheckCalls.push(params); return params ? rateCheck.current : { isPending: false } },
  useAllOutstandingLedgers: () => allOutstanding.current,
  useLedgerOthers: () => ({ data: ledgerOthers.current }),
  usePaymentHistory: () => history.current,
  usePayableLedgers: () => ({ data: undefined, isFetching: false }),
  useCreatePayment: () => createPayment,
  useCreatePaymentOther: () => createPaymentOther,
}))
const otherList: { current: Q } = { current: { data: { items: [], totalCount: 0, totalPaid: [] } } }
const resit: { current: Q } = { current: {} }
const grievance: { current: Q } = { current: {} }
const penalty: { current: Record<string, Q> } = { current: {} }
vi.mock('@/hooks/finance/usePaymentOthers', () => ({
  usePaymentOthersList: () => otherList.current,
  useResitFee: () => resit.current,
  useGrievanceFee: () => grievance.current,
  usePenaltyFee: (kind: string) => penalty.current[kind] ?? {},
}))

// ── Advance ──
const deposits: { current: unknown[] } = { current: [] }
const adjustments: { current: Q } = { current: { data: [] } }
const createAdjustment = fakeMutation<Record<string, unknown>, unknown>()
vi.mock('@/hooks/finance/useAdvancePayment', () => ({
  useAdvanceDeposits: () => ({ data: deposits.current, isLoading: false, isError: false }),
  useAdvanceBalance: () => ({ data: [] }),
  useAdjustmentsByAdvance: () => adjustments.current,
  useAdjustmentLedgerBreakdown: () => ({ data: [] }),
  useCreateAdjustment: () => createAdjustment,
}))
const advanceStatus: { current: Map<string, boolean> } = { current: new Map() }
vi.mock('@/hooks/finance/usePayments', () => ({ useAdvanceStatusByPayment: () => advanceStatus.current }))
vi.mock('@/hooks/finance/usePaymentCancel', () => ({
  useCancelPayment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useCancelAdvanceAdjustment: () => ({ isPending: false, mutateAsync: vi.fn() }),
}))

// ── Pop-ups and files ──
vi.mock('@/components/modals/finance/ViewPaymentModal', () => ({ ViewPaymentModal: (p: { entry?: { paymentCode: string } | null; isOpen?: boolean }) => (p.entry ? <div role="dialog" aria-label="View payment">{p.entry.paymentCode}</div> : null) }))
vi.mock('@/components/modals/finance/ViewOtherPaymentReceiptModal', () => ({ ViewOtherPaymentReceiptModal: () => null }))
vi.mock('@/components/modals/finance/UpcomingSemestersModal', () => ({ UpcomingSemestersModal: () => null }))
vi.mock('@/components/modals/finance/EditPaymentModal', () => ({ EditPaymentModal: (p: { isOpen: boolean }) => (p.isOpen ? <div role="dialog" aria-label="Edit payment" /> : null) }))
vi.mock('@/components/modals/finance/EditPaymentOtherModal', () => ({ EditPaymentOtherModal: () => null }))
vi.mock('@/components/modals/finance/CancelPaymentModal', () => ({ CancelPaymentModal: () => null }))
const getReceipt = vi.fn()
vi.mock('@/lib/api/finance/paymentConsole', async o => ({
  ...(await o<typeof import('@/lib/api/finance/paymentConsole')>()),
  getPaymentReceiptPdf: (...a: unknown[]) => getReceipt(...a),
}))
const download = vi.fn()
vi.mock('@/lib/downloadBlob', () => ({ downloadBlob: (...a: unknown[]) => download(...a) }))

import Page from '@/app/finance/payment-console/page'

// ── Fixtures ──
const UGX = { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Shilling', isDefault: true }
const USD = { currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'Dollar', isDefault: false }
const KSH = { currencyGuid: 'ksh', currencyCode: 'KSH', currencyName: 'Kenya Shilling', isDefault: false }
const hit = { applicationGuid: 'a1', appRefNo: 'APP20222/667', studentName: 'Tumukunde Alice', firstName: 'Tumukunde', studentGuid: 's1', phone: '0772', emailId: 'a@x.com' }
const profile = {
  applicationGuid: 'a1', studentGuid: 's1', firstName: 'Tumukunde', lastName: 'Alice', appRefNo: 'APP20222/667', programName: 'BBA', programGuid: 'p1',
  batchCode: 'B-22', semesterName: 'Semester 3', refugee: 1, studCategory: 2, isSelfPaid: null, sponsorCategoryName: 'HESFB', studentNo: 'STU001',
}
const ledger = (over: Record<string, unknown> = {}) => ({
  ledgerGuid: 'l1', ledgerName: 'Tuition Fee', semesterGuid: 'sem3', semesterName: 'Semester 3', currencyGuid: 'ugx', currencyName: 'Shilling',
  ledgerNum: 1, currencyCode: 'UGX', ledgerAmount: 1000000, paidAmount: 0, outstanding: 1000000, discountGuid: null, discountName: null, discountCalcType: null,
  discountAmtPer: null, discountGroupLedgerNums: [], discountAmount: 0, discountMessage: null, discountExcessAmount: 0, discountWarning: null, netPayable: 1000000,
  inSelectedCurrency: { ledgerAmount: 1000000, outstanding: 1000000, discountAmount: 0, netPayable: 1000000 }, ...over,
})
const payableResult = (ledgers: unknown[], over: Record<string, unknown> = {}) => ({
  data: { ledgers, upcomingSemesters: [], totalProgramAmount: 0, totalProgramOutstanding: 0, paidPercentage: 0, remainingPercentage: 0,
    currentSemesterAmount: 1000000, currentSemesterOutstanding: 1000000, currentSemesterPaidPercentage: 0, currentSemesterRemainingPercentage: 100,
    currentSemesterOutstandingInSelectedCurrency: 1000000, selectedCurrencyCode: 'UGX', ...over },
  isLoading: false,
})
const historyEntry = (over: Record<string, unknown> = {}) => ({
  paymentGuid: 'h1', paymentCode: 'PAY-1', receipt: 'R-1', bookCode: 'RB', payDate: '2026-11-01T00:00:00', category: 1, amount: 500000,
  currencyGuid: 'ugx', currencyName: 'Shilling', payType: { value: 1, name: 'Cash' }, isCancelled: false, ...over,
})

beforeEach(() => {
  for (const k of Object.keys(perms)) delete perms[k]
  Object.assign(perms, { add: true, edit: true, print: true })
  currencyList.current = [UGX, USD, KSH]
  todayRates.current = { data: [{ currencyGuid: 'usd', exRate: 3700 }, { currencyGuid: 'ksh', exRate: 28 }], isLoading: false, isError: false, isSuccess: true }
  createRate.mutateAsync.mockReset().mockResolvedValue({})
  search.current = { data: { pages: [{ items: [hit], totalCount: 1 }] } }
  searchCalls.length = 0
  profileQ.current = { data: profile, isLoading: false, isError: false }
  payable.current = payableResult([ledger()])
  rateCheck.current = { data: { isRateMissing: false, missingCurrencies: [], canAddRate: false, message: null }, isPending: false }
  rateCheckCalls.length = 0
  payableCalls.length = 0
  history.current = { data: [], isLoading: false, isError: false }
  allOutstanding.current = { data: [], isLoading: false, isError: false }
  ledgerOthers.current = [
    { ledgerOthersGuid: 'lfn', ledgerCode: 'LFN', ledgerName: 'Library Fine' },
    { ledgerOthersGuid: 'idc', ledgerCode: 'IDCF', ledgerName: 'ID Card Fee' },
    { ledgerOthersGuid: 'rsf', ledgerCode: 'RSF', ledgerName: 'Resit Exam Fee' },
    { ledgerOthersGuid: 'egf', ledgerCode: 'EGF', ledgerName: 'Exam Grievance Fee' },
    { ledgerOthersGuid: 'cbt', ledgerCode: 'CBT', ledgerName: 'Penalty-CBT' },
  ]
  createPayment.mutate.mockClear()
  createPayment.succeedWith({ paymentGuid: 'p9', paymentCode: 'PAY-9', receipt: 'RCP-9', balance: 0, advanceMessage: null, reRegistrationWarning: null })
  createPayment.isPending = false
  createPaymentOther.mutateAsync.mockReset().mockImplementation(async (v?: Record<string, unknown>) => {
    const line = (v!.lines as { amount: number }[])[0]
    return { paymentOtherGuid: `o${Math.random()}`, paymentCode: 'OTH-1', receipt: 'RCP-O', amount: line.amount }
  })
  otherList.current = { data: { items: [], totalCount: 0, totalPaid: [] }, isLoading: false, isError: false }
  resit.current = {}
  grievance.current = {}
  penalty.current = {}
  deposits.current = []
  adjustments.current = { data: [], isLoading: false, isError: false }
  createAdjustment.mutate.mockClear()
  advanceStatus.current = new Map()
  getReceipt.mockReset()
  download.mockReset()
  push.mockClear()
  window.history.replaceState(null, '', '/')
})

type User = ReturnType<typeof renderUi>['user']
const searchBox = () => screen.getByPlaceholderText('e.g. APP20222/667 or Tumukunde Alice')
async function loadStudent() {
  const r = renderUi(<Page />)
  await r.user.click(searchBox())
  await r.user.click(screen.getByText('Tumukunde Alice', { selector: '.font-bold' }))
  return r
}
const amountBox = () => screen.getByLabelText(/Amount Received/)
const saveBtn = () => screen.getByRole('button', { name: /Save & Generate Receipt/ })
async function pickReceiptBook(user: User, code = 'RB-CASH') { await pickOptionFor(user, 'Receipt Book', code) }
const payErrorOf = (label: string) => fieldOf(label).querySelector('.field-err')?.textContent

// ── Search ───────────────────────────────────────────────────────────────

describe('student search', () => {
  it('opens with the search card and no student', () => {
    renderUi(<Page />)
    expect(screen.getByText('Payment Collection Console')).toBeInTheDocument()
    expect(screen.getByText('Student Search')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Change Student/ })).not.toBeInTheDocument()
  })
  it('Enter with nothing typed', async () => {
    const { user } = renderUi(<Page />)
    await user.type(searchBox(), '{Enter}')
    expect(screen.getByText('Please enter a student number or name.')).toBeInTheDocument()
  })
  it('fewer than 3 characters', async () => {
    const { user } = renderUi(<Page />)
    await user.type(searchBox(), 'ab{Enter}')
    expect(screen.getByText('Search term must be at least 3 characters.')).toBeInTheDocument()
    expect(await screen.findByText('Type at least 3 characters to search.')).toBeInTheDocument()
    expect(searchCalls.at(-1)!.enabled).toBe(false)
  })
  it('searching, no matches, failed and 403', async () => {
    search.current = { isFetching: true }
    const { user, rerender } = renderUi(<Page />)
    await user.click(searchBox())
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    search.current = { data: { pages: [{ items: [] }] } }
    await user.type(searchBox(), 'zzz{Enter}')
    expect(screen.getByText('No matching applications found.')).toBeInTheDocument()
    search.current = { isError: true, error: new Error('') }
    rerender(<Page />)
    expect(screen.getByText('Search failed. Please try again.')).toBeInTheDocument()
    search.current = { isError: true, error: new AuthError('forbidden', 'x') }
    rerender(<Page />)
    expect(screen.getByText("You don't have access to search students. Please contact an administrator.")).toBeInTheDocument()
  })
  it('scrolling to the bottom loads the next page', async () => {
    const fetchNextPage = vi.fn()
    search.current = { data: { pages: [{ items: [hit] }] }, hasNextPage: true, fetchNextPage }
    const { user } = renderUi(<Page />)
    await user.click(searchBox())
    const list = screen.getByText('Tumukunde Alice', { selector: '.font-bold' }).parentElement!.parentElement!
    Object.defineProperties(list, { scrollTop: { value: 200, configurable: true }, scrollHeight: { value: 300, configurable: true }, clientHeight: { value: 80, configurable: true } })
    list.dispatchEvent(new Event('scroll'))
    expect(fetchNextPage).toHaveBeenCalled()
  })
  it('picking a student loads them, on Semester Payment, with "Loaded: …"', async () => {
    await loadStudent()
    expect(screen.getByText('Loaded: Tumukunde Alice')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Semester Payment/ })).toHaveClass('active')
    expect(screen.getByRole('button', { name: /Payment History/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Change Student/ })).toBeInTheDocument()
  })
  it('Change Student focuses the search box', async () => {
    const { user } = await loadStudent()
    await user.click(screen.getByRole('button', { name: /Change Student/ }))
    expect(searchBox()).toHaveFocus()
  })
  it('opening with ?applicationGuid=… loads that student', () => {
    window.history.replaceState(null, '', '/finance/payment-console?applicationGuid=a1&name=Tumukunde%20Alice&studentGuid=s1')
    renderUi(<Page />)
    expect(screen.getByText('Loaded: Tumukunde Alice')).toBeInTheDocument()
    expect(searchBox()).toHaveValue('Tumukunde Alice')
  })
})

// ── Student details ──────────────────────────────────────────────────────

describe('student details', () => {
  it('loading, failed and 403', async () => {
    profileQ.current = { isLoading: true }
    const { rerender } = await loadStudent()
    expect(screen.getByText('Loading applicant profile…')).toBeInTheDocument()
    profileQ.current = { isError: true, error: new Error('') }
    rerender(<Page />)
    expect(screen.getByText("Couldn't load this applicant's profile.")).toBeInTheDocument()
    profileQ.current = { isError: true, error: new AuthError('forbidden', 'x') }
    rerender(<Page />)
    expect(screen.getByText("You don't have access to view this student's details. Please contact an administrator.")).toBeInTheDocument()
  })
  it('shows the facts, the name and its initials', async () => {
    await loadStudent()
    const card = screen.getByRole('region', { name: 'Student' })
    expect(within(card).getByText('Tumukunde Alice')).toBeInTheDocument()
    expect(within(card).getByText('TA')).toBeInTheDocument()
    for (const t of ['Semester', 'Batch · Year', 'Fee Structure', 'Refugee', 'Category']) expect(within(card).getAllByText(t).length).toBeGreaterThan(0)
    expect(within(card).getByText('Refugee', { selector: 'dd' })).toBeInTheDocument()
    expect(within(card).getAllByText('HESFB').length).toBeGreaterThan(0)
  })
})

// ── Semester Payment form ────────────────────────────────────────────────

describe('Semester Payment form', () => {
  it('Save with no receipt book', async () => {
    const { user } = await loadStudent()
    await user.click(saveBtn())
    expect(screen.getByText('Amount is required.')).toBeInTheDocument()
    expect(payErrorOf('Receipt Book')).toBe('Please select a receipt book.')
    expect(createPayment.mutate).not.toHaveBeenCalled()
  })
  it('no currency at all', async () => {
    currencyList.current = []
    const { user } = await loadStudent()
    await user.click(saveBtn())
    expect(screen.getByText('Please select the currency received.')).toBeInTheDocument()
  })
  it('a negative amount', async () => {
    const { user } = await loadStudent()
    await user.click(amountBox())
    await user.paste('-5')
    await user.click(saveBtn())
    expect(screen.getByText('Amount must be zero or greater.')).toBeInTheDocument()
  })
  it('amount 0 is accepted', async () => {
    const { user } = await loadStudent()
    await user.type(amountBox(), '0')
    await pickReceiptBook(user)
    await user.click(saveBtn())
    expect(createPayment.mutate.mock.calls[0][0]).toMatchObject({ amount: 0, currencyGuid: 'ugx', receiptBookGuid: 'rb-cash', payType: 1, procBankGuid: null, confirmOverride: false })
  })
  it('date cleared', async () => {
    const { user } = await loadStudent()
    await user.clear(within(fieldOf('Payment Date')).getByPlaceholderText('dd/mm/yyyy'))
    await user.tab()
    await user.click(saveBtn())
    expect(screen.getByText('Payment date is required.')).toBeInTheDocument()
  })
  it('non-cash with no bank; Cash has no bank fields', async () => {
    const { user } = await loadStudent()
    expect(screen.queryByText('pick bank')).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Bank reference number')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Bank' }))
    expect(screen.getByPlaceholderText('Bank reference number')).toBeInTheDocument()
    await user.click(saveBtn())
    expect(screen.getByText('Bank account is required for non-cash payments.')).toBeInTheDocument()
  })
  it('receipt books: only active ones that match the method', async () => {
    const { user } = await loadStudent()
    await user.click(within(fieldOf('Receipt Book')).getByRole('button'))
    let drop = document.querySelector('.ss-drop') as HTMLElement
    expect(within(drop).getByTitle('RB-CASH')).toBeInTheDocument()
    expect(within(drop).queryByTitle('RB-OLD')).not.toBeInTheDocument()
    expect(within(drop).queryByTitle('RB-BANK')).not.toBeInTheDocument()
    await user.click(within(drop).getByTitle('RB-CASH'))
    await user.click(screen.getByRole('radio', { name: 'Online' }))
    await user.click(within(fieldOf('Receipt Book')).getByRole('button'))
    drop = document.querySelector('.ss-drop') as HTMLElement
    expect(within(drop).getByTitle('RB-BANK')).toBeInTheDocument()
  })
  it('Cancel resets the form', async () => {
    const { user } = await loadStudent()
    await user.type(amountBox(), '500')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(amountBox()).toHaveValue(null)
    expect(createPayment.mutate).not.toHaveBeenCalled()
  })
  it("can't add: no Save button", async () => {
    perms.add = false
    await loadStudent()
    expect(screen.queryByRole('button', { name: /Save & Generate Receipt/ })).not.toBeInTheDocument()
  })
  it('coverage is capped at 100%', async () => {
    const { user } = await loadStudent()
    await user.type(amountBox(), '5000000')
    expect(screen.getByRole('img', { name: /^100\.0 percent of .* covered by this payment$/ })).toBeInTheDocument()
  })
  it('a student with no first or last name is shown as —', async () => {
    profileQ.current = { data: { ...profile, firstName: null, lastName: null }, isLoading: false }
    const { user } = await loadStudent()
    await user.type(amountBox(), '1000')
    await pickReceiptBook(user)
    await user.click(saveBtn())
    expect(screen.getByText('Student Name').nextSibling).toHaveTextContent('—')
  })
  it('while saving: "Saving…" and disabled', async () => {
    createPayment.isPending = true
    await loadStudent()
    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
  })
  it('balance after this payment, and beyond it', async () => {
    const { user } = await loadStudent()
    await user.type(amountBox(), '400000')
    expect(screen.getByText('Balance after', { selector: '.pcx-summary dt' }).nextSibling).toHaveTextContent('UGX 600,000.00')
    await user.clear(amountBox())
    await user.type(amountBox(), '1200000')
    expect(screen.getByText('Beyond billed fees', { selector: '.pcx-summary dt' }).nextSibling).toHaveTextContent('UGX 200,000.00')
  })
})

// ── Exchange rate check ──────────────────────────────────────────────────

describe('exchange rate check', () => {
  const missing = { isRateMissing: true, canAddRate: true, message: 'No USD rate for this date.', missingCurrencies: [{ currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'Dollar', lastRate: 3650, lastRateDate: '2026-12-01' }] }
  it('a missing rate shows the message and disables Save', async () => {
    rateCheck.current = { data: missing, isPending: false }
    await loadStudent()
    expect(screen.getByText('No USD rate for this date.')).toBeInTheDocument()
    expect(saveBtn()).toBeDisabled()
    expect(screen.getByText(/Add exchange rate · USD for/)).toBeInTheDocument()
  })
  it('adding with nothing typed', async () => {
    rateCheck.current = { data: missing, isPending: false }
    const { user } = await loadStudent()
    await user.click(screen.getByRole('button', { name: 'Add exchange rate' }))
    expect(screen.getByText('Enter the USD rate.')).toBeInTheDocument()
  })
  it('rate saved', async () => {
    rateCheck.current = { data: missing, isPending: false }
    const { user } = await loadStudent()
    await user.type(screen.getByLabelText('USD rate in UGX'), '3700')
    await user.click(screen.getByRole('button', { name: 'Add exchange rate' }))
    expect(createRate.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ currencyGuid: 'usd', exRate: 3700 }))
    expect(await screen.findByText(/^USD rate saved for /)).toBeInTheDocument()
  })
  it('already added by someone else', async () => {
    rateCheck.current = { data: missing, isPending: false }
    createRate.mutateAsync.mockRejectedValue(new Error('Rate already exists'))
    const { user } = await loadStudent()
    await user.type(screen.getByLabelText('USD rate in UGX'), '3700')
    await user.click(screen.getByRole('button', { name: 'Add exchange rate' }))
    expect(await screen.findByText(/^A USD rate for .* was already added\.$/)).toBeInTheDocument()
  })
  it('saving fails', async () => {
    rateCheck.current = { data: missing, isPending: false }
    createRate.mutateAsync.mockRejectedValue(new Error(''))
    const { user } = await loadStudent()
    await user.type(screen.getByLabelText('USD rate in UGX'), '3700')
    await user.click(screen.getByRole('button', { name: 'Add exchange rate' }))
    expect(await screen.findByText('Could not save the USD rate.')).toBeInTheDocument()
  })
  it('Exchange Rates toggles today\'s rates', async () => {
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: /Exchange Rates/ }))
    expect(screen.getByText("Today's Exchange Rates")).toBeInTheDocument()
    expect(screen.getByText('3,700.00')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Exchange Rates/ }))
    expect(screen.queryByText("Today's Exchange Rates")).not.toBeInTheDocument()
  })
  it("today's KSH rate missing: a Set button", async () => {
    todayRates.current = { ...todayRates.current, data: [{ currencyGuid: 'usd', exRate: 3700 }] }
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: /Exchange Rates/ }))
    expect(screen.getByTitle('No KSH rate for today — click to enter it')).toHaveTextContent('Set KSH rate')
  })
})

// ── Saving a tuition payment ─────────────────────────────────────────────

describe('saving a tuition payment', () => {
  async function fillAndSave(amount = '400000') {
    const r = await loadStudent()
    await r.user.type(amountBox(), amount)
    await pickReceiptBook(r.user)
    await r.user.click(saveBtn())
    return r
  }
  it('success: the receipt card with its details', async () => {
    await fillAndSave()
    expect(screen.getByText('Official Fee Payment Receipt')).toBeInTheDocument()
    expect(screen.getByText('RCP-9', { exact: false })).toBeInTheDocument()
    expect(screen.getAllByText('UGX 400,000.00').length).toBeGreaterThan(0)
    expect(screen.queryByText('Recorded as Advance')).not.toBeInTheDocument()
  })
  it('money left over is shown as an advance, with the server notes', async () => {
    createPayment.succeedWith({ paymentGuid: 'p9', paymentCode: 'PAY-9', receipt: 'RCP-9', balance: 50000, advanceMessage: 'UGX 50,000 kept as advance.', reRegistrationWarning: 'Student must re-register.' })
    await fillAndSave()
    expect(screen.getByText('Recorded as Advance')).toBeInTheDocument()
    expect(screen.getByText('UGX 50,000.00')).toBeInTheDocument()
    expect(screen.getByText('UGX 50,000 kept as advance.')).toBeInTheDocument()
    expect(screen.getByText('Student must re-register.')).toBeInTheDocument()
  })
  it('behind on results (409): confirm, then resend with the override', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    createPayment.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('reregistration_required', 'Results are pending.')))
    await fillAndSave()
    expect(confirm).toHaveBeenCalledWith('Results are pending.\n\nProceed with this payment anyway?')
    expect(createPayment.mutate).toHaveBeenCalledTimes(2)
    expect(createPayment.mutate.mock.calls[1][0]).toMatchObject({ confirmOverride: true })
  })
  it('no exchange rate: failure pop-up and the check runs again', async () => {
    createPayment.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('exchange_rate_missing', 'No rate for 09-Dec-2026.')))
    await fillAndSave()
    expect(screen.getByText("Couldn't Save Payment")).toBeInTheDocument()
    expect(screen.getByText('No rate for 09-Dec-2026.')).toBeInTheDocument()
  })
  it('base currency not set up', async () => {
    createPayment.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('base_currency_not_configured', 'No base currency.')))
    await fillAndSave()
    expect(screen.getByText('No base currency. Please contact an administrator.')).toBeInTheDocument()
  })
  it('more than the programme owes goes under Amount', async () => {
    createPayment.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('amount_exceeds_program_outstanding', 'Amount exceeds the programme outstanding.')))
    await fillAndSave()
    expect(screen.getByText('Amount exceeds the programme outstanding.')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't Save Payment")).not.toBeInTheDocument()
  })
  it.each([
    ['Receipt book is exhausted.', 'Receipt Book'],
    ['Payment date must be today for cash.', 'Payment Date'],
    ['Currency not found.', 'Currency Received'],
  ])('"%s" goes under %s', async (msg, label) => {
    createPayment.failWith(msg)
    await fillAndSave()
    expect(payErrorOf(label)).toBe(msg)
  })
  it('another cashier paid first', async () => {
    createPayment.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('concurrent_update', 'Another payment settled these fees.')))
    await fillAndSave()
    expect(screen.getByText("Couldn't Save Payment")).toBeInTheDocument()
    expect(screen.getByText('Another payment settled these fees.')).toBeInTheDocument()
  })
  it('any other error, or none', async () => {
    createPayment.failWith('')
    await fillAndSave()
    expect(screen.getByText('Failed to save payment. Please try again.')).toBeInTheDocument()
  })
  it('"Next Student" clears the student and focuses the search', async () => {
    const { user } = await fillAndSave()
    await user.click(screen.getByRole('button', { name: /Next Student/ }))
    expect(screen.queryByText('Official Fee Payment Receipt')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Student' })).not.toBeInTheDocument()
    expect(searchBox()).toHaveValue('')
  })
  it('"← New Payment" keeps the student with a blank form', async () => {
    const { user } = await fillAndSave()
    await user.click(screen.getByRole('button', { name: /New Payment/ }))
    expect(screen.queryByText('Official Fee Payment Receipt')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Student' })).toBeInTheDocument()
    expect(amountBox()).toHaveValue(null)
  })
})

// ── Balance states ───────────────────────────────────────────────────────

describe('balance states', () => {
  it('checking', async () => {
    payable.current = { isLoading: true }
    await loadStudent()
    expect(screen.getByText('Checking outstanding balance…')).toBeInTheDocument()
  })
  it('nothing this semester but later semesters owe', async () => {
    payable.current = payableResult([], { totalProgramOutstanding: 2000000 })
    await loadStudent()
    expect(screen.getByText('Current semester fully paid')).toBeInTheDocument()
  })
  it('nothing at all', async () => {
    payable.current = payableResult([], { totalProgramOutstanding: 0 })
    await loadStudent()
    expect(screen.getByText('Fully settled')).toBeInTheDocument()
    expect(screen.getByText('This application has no outstanding tuition ledgers — there is nothing to bill right now.')).toBeInTheDocument()
  })
  it('a date or currency change asks for the balance again', async () => {
    const { user } = await loadStudent()
    expect(payableCalls.at(-1)!.currencyGuid).toBe('ugx')
    await pickOptionFor(user, 'Currency Received', 'USD — Dollar')
    expect(payableCalls.at(-1)!.currencyGuid).toBe('usd')
    const box = within(fieldOf('Payment Date')).getByPlaceholderText('dd/mm/yyyy')
    await user.clear(box)
    await user.type(box, '01122026')
    expect(payableCalls.at(-1)!.payDate).toBe('2026-12-01')
  })
})

// ── Apply Advance ────────────────────────────────────────────────────────

describe('Apply Advance', () => {
  const deposit = { paymentAdvanceGuid: 'adv1', advPaymentCode: 'ADV-1', receipt: 'R-A', payDate: '2026-11-01', originalAmount: 300000, balance: 200000, currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Shilling' }
  it('no deposits: no Apply Advance box', async () => {
    await loadStudent()
    expect(screen.queryByLabelText('Apply Advance')).not.toBeInTheDocument()
  })
  it('no deposit picked', async () => {
    deposits.current = [deposit]
    const { user } = await loadStudent()
    await user.click(screen.getByLabelText('Apply Advance'))
    await user.click(screen.getByRole('button', { name: /^Apply Advance$/ }))
    expect(screen.getByText('Please select an advance deposit to draw from.')).toBeInTheDocument()
    expect(screen.getByText('Amount must be greater than 0.')).toBeInTheDocument()
  })
  it('applied: "Adjustment Recorded"', async () => {
    deposits.current = [deposit]
    createAdjustment.succeedWith({ adjustmentCode: 'ADJ-1', adjustedAmount: 200000, receipt: 'R-ADJ', remainingAdvanceBalance: 0, newAdvanceMessage: null })
    const { user } = await loadStudent()
    await user.click(screen.getByLabelText('Apply Advance'))
    await user.click(screen.getAllByText('ADV-1')[0])
    expect(screen.getByText('No adjustments recorded against this deposit yet.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Apply Advance$/ }))
    expect(createAdjustment.mutate.mock.calls[0][0]).toMatchObject({ paymentAdvanceGuid: 'adv1', applicationGuid: 'a1', input: { amount: 200000, currencyGuid: 'ugx' } })
    expect(screen.getByText('Adjustment Recorded')).toBeInTheDocument()
    expect(screen.getByText('ADJ-1')).toBeInTheDocument()
  })
  it('it fails', async () => {
    deposits.current = [deposit]
    createAdjustment.failWith('')
    const { user } = await loadStudent()
    await user.click(screen.getByLabelText('Apply Advance'))
    await user.click(screen.getAllByText('ADV-1')[0])
    await user.click(screen.getByRole('button', { name: /^Apply Advance$/ }))
    expect(screen.getByText("Couldn't Apply Advance")).toBeInTheDocument()
    expect(screen.getByText('Failed to record adjustment. Please try again.')).toBeInTheDocument()
  })
})

// ── Other Payment ────────────────────────────────────────────────────────

describe('Other Payment form', () => {
  async function openOther() {
    const r = await loadStudent()
    await r.user.click(screen.getByRole('button', { name: /Other Payment/ }))
    return r
  }
  const ledgerPickers = () => screen.getAllByRole('button', { name: /Select Ledger|Library Fine|ID Card Fee|Resit Exam Fee|Exam Grievance Fee|Penalty-CBT/ })
  async function setRow(user: User, i: number, ledgerName: string, amount?: string) {
    await user.click(ledgerPickers()[i])
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle(ledgerName))
    if (amount !== undefined) {
      const box = screen.getByLabelText(`Amount for ${ledgerName}`)
      await user.clear(box)
      await user.type(box, amount)
    }
  }
  const save = (user: User) => user.click(screen.getByRole('button', { name: /Save Payment/ }))

  it('opens with one empty row, UGX and today', async () => {
    await openOther()
    expect(ledgerPickers()).toHaveLength(1)
    expect(within(fieldOf('Currency')).getByText('UGX — Shilling')).toBeInTheDocument()
    expect(within(fieldOf('Payment Date')).getByPlaceholderText('dd/mm/yyyy')).not.toHaveValue('')
  })
  it('rows can be added; the last cannot be removed', async () => {
    const { user } = await openOther()
    await user.click(screen.getByRole('button', { name: /Add Row/ }))
    expect(ledgerPickers()).toHaveLength(2)
    await user.click(screen.getAllByRole('button', { name: 'Remove row' })[0])
    expect(ledgerPickers()).toHaveLength(1)
    const remove = screen.queryAllByRole('button', { name: 'Remove row' })
    if (remove.length) { await user.click(remove[0]); expect(ledgerPickers()).toHaveLength(1) }
  })
  it('no ledger with an amount', async () => {
    const { user } = await openOther()
    await save(user)
    expect(screen.getByText('Add at least one ledger with an amount greater than 0.')).toBeInTheDocument()
  })
  it("a ledger used in another row isn't offered", async () => {
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '1000')
    await user.click(screen.getByRole('button', { name: /Add Row/ }))
    await user.click(ledgerPickers()[1])
    const drop = document.querySelector('.ss-drop') as HTMLElement
    expect(within(drop).queryByTitle('Library Fine')).not.toBeInTheDocument()
    expect(within(drop).getByTitle('ID Card Fee')).toBeInTheDocument()
  })
  it('a ledger with no amount', async () => {
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '1000')
    await user.click(screen.getByRole('button', { name: /Add Row/ }))
    await setRow(user, 1, 'ID Card Fee')
    await save(user)
    expect(screen.getByText('Every ledger row needs an amount greater than 0.')).toBeInTheDocument()
  })
  it('an amount with no ledger', async () => {
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '1000')
    await user.click(screen.getByRole('button', { name: /Add Row/ }))
    await user.type(screen.getByLabelText('Amount for this row'), '500')
    await save(user)
    expect(screen.getByText('Every amount entered needs a ledger selected.')).toBeInTheDocument()
  })
  it('no date', async () => {
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '1000')
    await user.clear(within(fieldOf('Payment Date')).getByPlaceholderText('dd/mm/yyyy'))
    await user.tab()
    await save(user)
    expect(screen.getByText('Payment date is required.')).toBeInTheDocument()
  })
  it('no receipt book; non-cash with no bank', async () => {
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '1000')
    await save(user)
    expect(screen.getByText('Please select a receipt book.')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Cheque' }))
    await save(user)
    expect(screen.getByText('Please select a bank.')).toBeInTheDocument()
  })
  it('resit row for a student not yet registered', async () => {
    profileQ.current = { data: { ...profile, studentGuid: null }, isLoading: false }
    hit.studentGuid = null as never
    const { user } = await openOther()
    hit.studentGuid = 's1'
    await setRow(user, 0, 'Resit Exam Fee')
    await save(user)
    expect(screen.getAllByText('The resit fee can only be collected from a registered student.').length).toBeGreaterThan(0)
  })
  it('resit row while loading, with nothing owed, and in USD', async () => {
    resit.current = { isFetching: true }
    const { user, rerender } = await openOther()
    await setRow(user, 0, 'Resit Exam Fee')
    await save(user)
    expect(screen.getByText('Still fetching the resit fee — please wait a moment.')).toBeInTheDocument()
    resit.current = { data: { amount: 0, units: [], semesters: [] }, isFetching: false }
    rerender(<Page />)
    await save(user)
    expect(screen.getByText('This student has no resit fee to pay. Remove the resit ledger row.')).toBeInTheDocument()
    resit.current = { data: { amount: 150000, units: [], semesters: [] }, isFetching: false }
    rerender(<Page />)
    expect(screen.getByLabelText('Amount for Resit Exam Fee')).toHaveValue('150000')
    expect(screen.getByLabelText('Amount for Resit Exam Fee')).toBeDisabled()
    await pickOptionFor(user, 'Currency', 'USD — Dollar')
    await save(user)
    expect(screen.getByText('The resit fee is in UGX — switch the currency to UGX.')).toBeInTheDocument()
  })
  it('grievance amount must be a multiple of the unit fee', async () => {
    grievance.current = { data: { unitFeeAmount: 50000 }, isFetching: false }
    const { user } = await openOther()
    await setRow(user, 0, 'Exam Grievance Fee')
    expect(screen.getByLabelText('Amount for Exam Grievance Fee')).toHaveValue('50000')
    const box = screen.getByLabelText('Amount for Exam Grievance Fee')
    await user.clear(box)
    await user.type(box, '70000')
    await pickOptionFor(user, 'Receipt Book', 'RB-CASH')
    await save(user)
    expect(screen.getByText('Enter a multiple of 50,000 (one unit is UGX 50,000).')).toBeInTheDocument()
    expect(createPaymentOther.mutateAsync).not.toHaveBeenCalled()
  })
  it('penalty amount must be a multiple of the unit fee', async () => {
    penalty.current = { ClassTest: { data: { unitAmount: 20000, paidTotal: 0, totalAmount: 40000, usage: [], overdueItems: [] }, isFetching: false } }
    const { user } = await openOther()
    await setRow(user, 0, 'Penalty-CBT')
    const box = screen.getByLabelText('Amount for Penalty-CBT')
    expect(box).toHaveValue('40000')
    await user.clear(box)
    await user.type(box, '30000')
    await pickOptionFor(user, 'Receipt Book', 'RB-CASH')
    await save(user)
    expect(screen.getByText('Enter a multiple of 20,000.')).toBeInTheDocument()
  })
  it('from an advance: deposit table, currency follows it, total over balance', async () => {
    deposits.current = [{ paymentAdvanceGuid: 'adv1', advPaymentCode: 'ADV-1', receipt: 'R-A', payDate: '2026-11-01', originalAmount: 300000, balance: 2000, currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'Dollar' }]
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '3000')
    await user.click(screen.getByLabelText('Advance Payment'))
    await save(user)
    expect(screen.getByText('Please select an advance deposit to draw from.')).toBeInTheDocument()
    await user.click(screen.getAllByText('ADV-1')[0])
    expect(screen.getByDisplayValue('Dollar')).toBeInTheDocument()
    await save(user)
    expect(screen.getByText(/Total exceeds this deposit's remaining balance \(2,000\)\./)).toBeInTheDocument()
    await user.click(screen.getAllByText('ADV-1').find(el => el.closest('tr, .recgrid-row'))!)
    expect(screen.getByDisplayValue('Shilling')).toBeInTheDocument()
  })
  it('several rows are sent one at a time; the receipt lists each', async () => {
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '1000')
    await user.click(screen.getByRole('button', { name: /Add Row/ }))
    await setRow(user, 1, 'ID Card Fee', '2000')
    await pickOptionFor(user, 'Receipt Book', 'RB-CASH')
    await save(user)
    expect(createPaymentOther.mutateAsync).toHaveBeenCalledTimes(2)
    expect(createPaymentOther.mutateAsync.mock.calls[0][0]).toMatchObject({ lines: [{ ledgerOthersGuid: 'lfn', amount: 1000 }], receiptBookGuid: 'rb-cash', paymentAdvanceGuid: null })
    expect(createPaymentOther.mutateAsync.mock.calls[1][0]).toMatchObject({ lines: [{ ledgerOthersGuid: 'idc', amount: 2000 }] })
    expect(await screen.findByText('Official Other Payment Receipt')).toBeInTheDocument()
    expect(screen.getByText('UGX 3,000.00')).toBeInTheDocument()
    expect(ledgerPickers()).toHaveLength(1)
  })
  it('a row fails half way: saved rows leave, the rest stay', async () => {
    createPaymentOther.mutateAsync.mockReset()
      .mockResolvedValueOnce({ paymentOtherGuid: 'o1', paymentCode: 'OTH-1', receipt: 'R1', amount: 1000 })
      .mockRejectedValueOnce(new Error('Ledger is inactive.'))
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '1000')
    await user.click(screen.getByRole('button', { name: /Add Row/ }))
    await setRow(user, 1, 'ID Card Fee', '2000')
    await pickOptionFor(user, 'Receipt Book', 'RB-CASH')
    await save(user)
    expect(await screen.findByText("Couldn't Save Payment")).toBeInTheDocument()
    expect(screen.getByText('Ledger is inactive.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Amount for Library Fine')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Amount for ID Card Fee')).toHaveValue('2000')
  })
  it('server date and grievance rejections go next to the field', async () => {
    createPaymentOther.mutateAsync.mockReset().mockRejectedValueOnce(new Error('Payment date cannot be in the future.'))
    const { user } = await openOther()
    await setRow(user, 0, 'Library Fine', '1000')
    await pickOptionFor(user, 'Receipt Book', 'RB-CASH')
    await save(user)
    await waitFor(() => expect(within(fieldOf('Payment Date')).getByText('Payment date cannot be in the future.')).toBeInTheDocument())
    createPaymentOther.mutateAsync.mockRejectedValueOnce(new Error('Grievance fee amount must be a multiple of 50000.'))
    await setRow(user, 0, 'Exam Grievance Fee', '1000')
    await save(user)
    expect(await screen.findByText('Grievance fee amount must be a multiple of 50000.')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't Save Payment")).not.toBeInTheDocument()
  })
  it("the balance can't be loaded", async () => {
    allOutstanding.current = { data: [], isLoading: false, isError: true }
    await openOther()
    expect(screen.getByText("Couldn't load the outstanding balance.")).toBeInTheDocument()
  })
})

// ── Payment History pop-up ───────────────────────────────────────────────

describe('Payment History pop-up', () => {
  async function openHistory(tab: 'tuition' | 'other' = 'tuition') {
    const r = await loadStudent()
    if (tab === 'other') await r.user.click(screen.getByRole('button', { name: /Other Payment/ }))
    await r.user.click(screen.getByRole('button', { name: /^Payment History$/ }))
    return r
  }
  it('opens on the tab you were on', async () => {
    await openHistory('other')
    expect(screen.getByRole('tab', { name: /Other Payments/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('No other payments recorded for this application.')).toBeInTheDocument()
  })
  it('no tuition payments', async () => {
    await openHistory()
    expect(screen.getByRole('tab', { name: /Semester Payments/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('No payment history for this application.')).toBeInTheDocument()
  })
  it('10 per page', async () => {
    history.current = { data: Array.from({ length: 12 }, (_, i) => historyEntry({ paymentGuid: `h${i}`, paymentCode: `PAY-${i}` })), isLoading: false }
    const { user } = await openHistory()
    expect(screen.getAllByTitle('View payment details')).toHaveLength(10)
    await user.click(screen.getByRole('button', { name: /next/i }))
    expect(screen.getAllByTitle('View payment details')).toHaveLength(2)
  })
  it('total paid per currency leaves out cancelled payments', async () => {
    history.current = { data: [historyEntry({ amount: 100 }), historyEntry({ paymentGuid: 'h2', amount: 900, isCancelled: true }), historyEntry({ paymentGuid: 'h3', amount: 5, currencyGuid: 'usd', currencyName: 'Dollar' })], isLoading: false }
    await openHistory()
    const dialog = screen.getByText('Payment History', { selector: '.modal-title' }).closest('.modal') as HTMLElement
    const totals = within(dialog).getAllByRole('row').filter(r => /Shilling|Dollar/.test(r.textContent ?? '') && !r.querySelector('.act-trigger'))
    expect(totals.map(r => r.textContent)).toEqual(expect.arrayContaining([expect.stringMatching(/^Total paid\s*100Shilling$/), expect.stringMatching(/^5Dollar$/)]))
  })
  it('clicking a row opens its details', async () => {
    history.current = { data: [historyEntry()], isLoading: false }
    const { user } = await openHistory()
    await user.click(screen.getByTitle('View payment details'))
    expect(screen.getByRole('dialog', { name: 'View payment' })).toHaveTextContent('PAY-1')
  })
  it('advance-funded: badge and Edit disabled', async () => {
    history.current = { data: [historyEntry()], isLoading: false }
    advanceStatus.current = new Map([['h1', true]])
    const { user } = await openHistory()
    expect(screen.getByTitle('Funded from an advance deposit')).toBeInTheDocument()
    await user.click(document.querySelector('.modal .act-trigger') as HTMLElement)
    const edit = screen.getByRole('button', { name: /Edit/ })
    expect(edit).toBeDisabled()
    expect(edit).toHaveAttribute('title', 'Linked to an advance deposit — adjust the deposit instead.')
  })
  it('cancelled: badge, Edit disabled, no Cancel', async () => {
    history.current = { data: [historyEntry({ isCancelled: true })], isLoading: false }
    const { user } = await openHistory()
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    await user.click(document.querySelector('.modal .act-trigger') as HTMLElement)
    const edit = screen.getByRole('button', { name: /Edit/ })
    expect(edit).toBeDisabled()
    expect(within(edit.parentElement as HTMLElement).queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
  })
  it("can't edit: no Edit", async () => {
    perms.edit = false
    history.current = { data: [historyEntry()], isLoading: false }
    const { user } = await openHistory()
    await user.click(document.querySelector('.modal .act-trigger') as HTMLElement)
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument()
  })
  it('Print opens the PDF in a new tab, else downloads', async () => {
    history.current = { data: [historyEntry()], isLoading: false }
    getReceipt.mockResolvedValue({ blob: new Blob(['x'], { type: 'application/pdf' }), filename: 'r.pdf' })
    const tab = { closed: false, location: { href: '' }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as never)
    const { user } = await openHistory()
    await user.click(document.querySelector('.modal .act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: /Print \/ Reprint/ }))
    await waitFor(() => expect(tab.location.href).toMatch(/^blob:/))
    expect(getReceipt).toHaveBeenCalledWith('h1')
    open.mockReturnValue(null)
    await user.click(document.querySelector('.modal .act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: /Print \/ Reprint/ }))
    await waitFor(() => expect(download).toHaveBeenCalled())
    expect(download.mock.calls[0][1]).toBe('r.pdf')
  })
  it('Print fails', async () => {
    history.current = { data: [historyEntry()], isLoading: false }
    getReceipt.mockRejectedValue(new Error(''))
    vi.spyOn(window, 'open').mockReturnValue(null)
    const { user } = await openHistory()
    await user.click(document.querySelector('.modal .act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: /Print \/ Reprint/ }))
    expect(await screen.findByText('Could not load the receipt.')).toBeInTheDocument()
  })
})
