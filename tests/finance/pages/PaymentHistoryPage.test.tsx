// Payment History: parts 1 and 3 "Utility functions" and "Pages"
// (docs/finance-unit-tests/3-analytics-finance/PAYMENT_HISTORY_UNIT_TESTS.md).
// The page's helpers (badge and pill colours, amount format) live inside the
// page file, so they're checked through what the page shows. Every data hook
// is replaced with fixed data; the Edit and Cancel pop-ups (tested on their
// own) are stand-ins that show what the page passes them.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { pickOption, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))

type ListState = { data?: { items: unknown[]; totalCount: number }; isLoading: boolean; isFetching: boolean; isPlaceholderData: boolean; isError: boolean; error: unknown; filterOptions: unknown }
const calls: { filters: Record<string, unknown>; page: number; pageSize: number }[] = []
const list: { current: ListState } = { current: { isLoading: false, isFetching: false, isPlaceholderData: false, isError: false, error: null, filterOptions: null } }
vi.mock('@/hooks/finance/usePaymentConsole', () => ({
  usePaymentHistoryList: (filters: Record<string, unknown>, page: number, pageSize: number) => { calls.push({ filters, page, pageSize }); return list.current },
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({ useProgramDropdown: () => ({ data: [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }], isLoading: false }) }))

vi.mock('@/lib/api/finance/paymentConsole', async o => ({
  ...(await o<typeof import('@/lib/api/finance/paymentConsole')>()),
  getPaymentReceiptPdf: vi.fn(),
  searchStudents: vi.fn(),
}))
vi.mock('@/lib/api/finance/paymentOthers', () => ({ getPaymentOtherReceiptPdf: vi.fn() }))
const openPdf = vi.fn()
vi.mock('@/lib/openPdf', () => ({ openPdfInNewTab: (...a: unknown[]) => openPdf(...a) }))

const cancelMutation = { isPending: false, mutateAsync: vi.fn(async () => undefined) }
vi.mock('@/hooks/finance/usePaymentCancel', () => ({
  useCancelPayment: () => cancelMutation,
  useCancelPermissions: () => ({
    advance: Boolean(perms.cancel),
    canCancel: () => Boolean(perms.cancel),
  }),
}))
vi.mock('@/components/modals/finance/EditPaymentModal', () => ({
  EditPaymentModal: (p: { isOpen: boolean; target: { label: string; paymentGuid: string } | null }) =>
    p.isOpen ? <div role="dialog" aria-label="Edit payment">edit {p.target?.paymentGuid} {p.target?.label}</div> : null,
}))
vi.mock('@/components/modals/finance/CancelPaymentModal', () => ({
  CancelPaymentModal: (p: { target: { label: string } | null; onConfirm: (r: string) => Promise<unknown> }) =>
    p.target ? <div role="dialog" aria-label="Cancel payment">{p.target.label}<button onClick={() => p.onConfirm('why')}>confirm</button></div> : null,
}))

import * as consoleApi from '@/lib/api/finance/paymentConsole'
import * as othersApi from '@/lib/api/finance/paymentOthers'
import Page from '@/app/finance/payment-history/page'

const row = (over: Record<string, unknown> = {}) => ({
  paymentGuid: 'g1', category: 1, receiptNo: 'R-1042', payDate: '2026-12-01T00:00:00', studentNo: 'STU001', studentName: 'Alice Tumukunde',
  programName: 'BBA', feeType: 'Tuition', amount: 1234567.891, currencyCode: 'UGX', ugxValue: 1234567.891, rate: 1, payType: { value: 1, name: 'Cash' },
  isCancelled: false, ...over,
})
const filterOptions = {
  categories: [{ value: 1, name: 'Tuition' }, { value: 2, name: 'Other' }],
  ledgers: [{ ledgerGuid: 'l1', ledgerName: 'Tuition Fee' }],
  currencies: [{ intCurrency: 1, currencyCode: 'UGX', currencyName: 'Shilling' }],
  payTypes: [{ value: 1, name: 'Cash' }],
  cancelledBy: [{ userId: 7, userName: 'Jane' }],
}
function setRows(items: unknown[], totalCount = items.length) {
  list.current = { data: { items, totalCount }, isLoading: false, isFetching: false, isPlaceholderData: false, isError: false, error: null, filterOptions }
}
const last = () => calls.at(-1)!
const openActions = async (user: ReturnType<typeof renderUi>['user'], i = 0) => {
  await user.click(document.querySelectorAll('.act-trigger')[i] as HTMLElement)
}

beforeEach(() => {
  calls.length = 0
  for (const k of Object.keys(perms)) delete perms[k]
  perms.print = true
  perms.edit = true
  perms.cancel = true
  setRows([row()])
  push.mockClear()
  openPdf.mockReset().mockResolvedValue(undefined)
  vi.mocked(consoleApi.searchStudents).mockReset()
})

describe('the table', () => {
  it('title, filters and columns', () => {
    renderUi(<Page />)
    expect(screen.getByText('Payment History')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Student name, number, phone or email…')).toBeInTheDocument()
    const headers = screen.getAllByRole('columnheader').map(h => h.textContent?.trim()).filter(Boolean)
    for (const h of ['Receipt #', 'Date', 'Student No.', 'Student Name', 'Programme', 'Fee Type', 'Paid', 'Cur.', 'UGX Value', 'Rate', 'Method'])
      expect(headers.some(x => x!.startsWith(h))).toBe(true)
  })
  it('amounts have separators and at most 2 decimals', () => {
    renderUi(<Page />)
    expect(screen.getAllByText('1,234,567.89').length).toBe(2)
  })
  it.each([
    [1, 'badge-green'], [2, 'badge-blue'], [3, 'badge-purple'], [4, 'badge-purple'], [5, 'badge-amber'], [9, 'badge-grey'],
  ])('category %i has a %s fee-type badge', (category, cls) => {
    setRows([row({ category, feeType: 'Fee' })])
    renderUi(<Page />)
    expect(screen.getByText('Fee')).toHaveClass(cls)
  })
  it.each([
    [1, 'pill-blue'], [2, 'pill-amber'], [3, 'pill-cyan'], [4, 'pill-purple'], [5, 'pill-green'], [9, 'pill-blue'],
  ])('method %i has a %s pill', (value, cls) => {
    setRows([row({ payType: { value, name: 'M' } })])
    renderUi(<Page />)
    expect(screen.getByText('M')).toHaveClass(cls)
  })
  it('missing values show —', () => {
    setRows([row({ receiptNo: '', currencyCode: '', payType: null, ugxValue: null, rate: null })])
    renderUi(<Page />)
    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
    expect(cells[1]).toHaveTextContent('—')
    expect(cells.slice(8).every(c => c.textContent === '—')).toBe(true)
  })
})

describe('search and filters', () => {
  it('1 character is not sent', async () => {
    const { user } = renderUi(<Page />)
    await user.type(screen.getByPlaceholderText('Student name, number, phone or email…'), 'A')
    await new Promise(r => setTimeout(r, 450))
    expect(last().filters.searchTerm).toBeUndefined()
  })
  it('2+ characters are sent after the pause; the table shows loading meanwhile', async () => {
    const { user } = renderUi(<Page />)
    await user.type(screen.getByPlaceholderText('Student name, number, phone or email…'), 'Al')
    expect(screen.getByText('Loading records…')).toBeInTheDocument()
    expect(last().filters.searchTerm).toBeUndefined()
    await waitFor(() => expect(last().filters.searchTerm).toBe('Al'))
    expect(screen.queryByText('Loading records…')).not.toBeInTheDocument()
  })
  it('receipt number is sent after the pause', async () => {
    const { user } = renderUi(<Page />)
    await user.type(screen.getByLabelText('Receipt number'), '1042')
    expect(last().filters.receiptNo).toBeUndefined()
    await waitFor(() => expect(last().filters.receiptNo).toBe('1042'))
  })
  it('From date after To date', async () => {
    const { user } = renderUi(<Page />)
    await user.type(screen.getByPlaceholderText('To date'), '01122026')
    await user.type(screen.getByPlaceholderText('From date'), '05122026')
    expect(screen.getByText('From date must not be after To date')).toBeInTheDocument()
  })
  it('Status = Cancelled shows the cancel filters; leaving it hides and clears them', async () => {
    const { user } = renderUi(<Page />)
    expect(screen.queryByLabelText('Cancelled reason')).not.toBeInTheDocument()
    await pickOption(user, /All statuses/, 'Cancelled')
    expect(last().filters.isCancelled).toBe(true)
    await user.type(screen.getByLabelText('Cancelled reason'), 'dup')
    await waitFor(() => expect(last().filters.cancelReason).toBe('dup'))
    expect(screen.getByPlaceholderText('Cancelled from')).toBeInTheDocument()
    await pickOption(user, /^Cancelled$/, 'Live')
    expect(screen.queryByLabelText('Cancelled reason')).not.toBeInTheDocument()
    expect(last().filters).toMatchObject({ isCancelled: false, cancelReason: undefined, cancelledByUserIds: [] })
    await pickOption(user, /^Live$/, 'Cancelled')
    expect(screen.getByLabelText('Cancelled reason')).toHaveValue('')
  })
  it('a filter change goes back to page 1', async () => {
    setRows([row()], 100)
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: /next/i }))
    expect(last().page).toBe(2)
    await pickOption(user, /All statuses/, 'Live')
    expect(last().page).toBe(1)
  })
  it('page sizes 10/20/50/100, default 20', async () => {
    const { user } = renderUi(<Page />)
    expect(last().pageSize).toBe(20)
    await user.click(screen.getByRole('button', { name: /20 \/ page/ }))
    const drop = document.querySelector('.ss-drop') as HTMLElement
    for (const s of ['10', '20', '50', '100']) expect(within(drop).getByTitle(`${s} / page`)).toBeInTheDocument()
    await user.click(within(drop).getByTitle('50 / page'))
    expect(last().pageSize).toBe(50)
  })
})

describe('empty and error states', () => {
  it('no rows, no filters: the plain empty state', () => {
    setRows([])
    renderUi(<Page />)
    expect(screen.getByText('No data yet')).toBeInTheDocument()
  })
  it('no rows with a Fee Type filter', async () => {
    setRows([])
    const { user } = renderUi(<Page />)
    await pickOption(user, /All Fee Types/, 'Tuition Fee')
    expect(screen.getByText('No transactions match. Advance, NCHE and guild payments are left out by the Fee Type, Cur. or Method filters; clear them to see everything.')).toBeInTheDocument()
  })
  it('no rows with a Cur. filter names only NCHE and guild', async () => {
    setRows([])
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('columnheader', { name: /Cur\./ }))
    await user.click(screen.getByRole('checkbox', { name: 'UGX' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(last().filters.intCurrencies).toEqual([1]))
    expect(screen.getByText('No transactions match. NCHE and guild payments are left out by the Fee Type, Cur. or Method filters; clear them to see everything.')).toBeInTheDocument()
  })
  it('no rows with other filters, and Clear filters resets everything', async () => {
    setRows([])
    const { user } = renderUi(<Page />)
    await pickOption(user, /All statuses/, 'Live')
    expect(screen.getByText('No transactions match the active filters. Try adjusting or clearing them.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(last().filters.isCancelled).toBeUndefined()
    expect(screen.getByText('No data yet')).toBeInTheDocument()
  })
  it("a server error shows its message, or a fallback", () => {
    list.current = { ...list.current, isError: true, error: new Error('Page size must be between 1 and 100.') }
    const { unmount } = renderUi(<Page />)
    expect(screen.getByText("Couldn't load transactions")).toBeInTheDocument()
    expect(screen.getByText('Page size must be between 1 and 100.')).toBeInTheDocument()
    unmount()
    list.current = { ...list.current, error: null }
    renderUi(<Page />)
    expect(screen.getByText('Could not load the payment history.')).toBeInTheDocument()
  })
})

describe('row actions', () => {
  it('a cancelled row: badge, no Cancel, Edit disabled', async () => {
    setRows([row({ isCancelled: true, cancelReason: 'Dup' })])
    const { user } = renderUi(<Page />)
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    await openActions(user)
    expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Edit/ })).toBeDisabled()
  })
  it('Print on tuition and other rows uses the right receipt', async () => {
    setRows([row(), row({ paymentGuid: 'g2', category: 2, receiptNo: 'R-2' })])
    const { user } = renderUi(<Page />)
    await openActions(user, 0)
    await user.click(screen.getByRole('button', { name: /Print/ }))
    await openPdf.mock.calls[0][0]()
    expect(consoleApi.getPaymentReceiptPdf).toHaveBeenCalledWith('g1')
    expect(openPdf.mock.calls[0][1]).toBe('Receipt_R-1042.pdf')
    await openActions(user, 1)
    await user.click(screen.getByRole('button', { name: /Print/ }))
    await openPdf.mock.calls[1][0]()
    expect(othersApi.getPaymentOtherReceiptPdf).toHaveBeenCalledWith('g2')
  })
  it.each([3, 4, 5])('category %i has no Print', async category => {
    setRows([row({ category })])
    const { user } = renderUi(<Page />)
    await openActions(user)
    expect(screen.queryByRole('button', { name: /Print/ })).not.toBeInTheDocument()
  })
  it("print fails: \"Couldn't Open Receipt\"", async () => {
    openPdf.mockRejectedValue(new Error(''))
    const { user } = renderUi(<Page />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Print/ }))
    expect(await screen.findByText("Couldn't Open Receipt")).toBeInTheDocument()
    expect(screen.getByText('Could not load the receipt.')).toBeInTheDocument()
  })
  it('no print permission blocks Print', async () => {
    perms.print = false
    const { user } = renderUi(<Page />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Print/ }))
    expect(openPdf).not.toHaveBeenCalled()
    expect(screen.getByText(/You don’t have permission to print receipts/)).toBeInTheDocument()
  })
  it('View student opens the console on the matching student', async () => {
    vi.mocked(consoleApi.searchStudents).mockResolvedValue({ items: [{ applicationGuid: 'a1', appRefNo: 'stu001', studentName: 'Alice T', studentGuid: 's1' }], totalCount: 1 } as never)
    const { user } = renderUi(<Page />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /View student/ }))
    await waitFor(() => expect(push).toHaveBeenCalled())
    expect(consoleApi.searchStudents).toHaveBeenCalledWith('STU001', 1, 20)
    const url = new URL(push.mock.calls[0][0], 'http://x')
    expect(url.pathname).toBe('/finance/payment-console')
    expect(Object.fromEntries(url.searchParams)).toEqual({ applicationGuid: 'a1', name: 'Alice T', studentGuid: 's1' })
  })
  it('View student with no match', async () => {
    vi.mocked(consoleApi.searchStudents).mockResolvedValue({ items: [], totalCount: 0 } as never)
    const { user } = renderUi(<Page />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /View student/ }))
    expect(await screen.findByText("Couldn't Open Student")).toBeInTheDocument()
    expect(screen.getByText("STU001 can't be opened in the Payment Console. The student may have passed out.")).toBeInTheDocument()
  })
  it('View student refused (403)', async () => {
    vi.mocked(consoleApi.searchStudents).mockRejectedValue(new AuthError('forbidden', 'x'))
    const { user } = renderUi(<Page />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /View student/ }))
    expect(await screen.findByText("You don't have access to search students. Please contact an administrator.")).toBeInTheDocument()
  })
  it('no student number: no View student', async () => {
    setRows([row({ studentNo: null })])
    const { user } = renderUi(<Page />)
    await openActions(user)
    expect(screen.queryByRole('button', { name: /View student/ })).not.toBeInTheDocument()
  })
  it('Edit on a tuition row opens the Edit pop-up', async () => {
    const { user } = renderUi(<Page />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    expect(screen.getByRole('dialog', { name: 'Edit payment' })).toHaveTextContent('edit g1 R-1042')
  })
  it('no Edit on other categories or without edit rights', async () => {
    setRows([row({ category: 2 })])
    const { user, unmount } = renderUi(<Page />)
    await openActions(user)
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument()
    unmount()
    perms.edit = false
    setRows([row()])
    const r = renderUi(<Page />)
    await openActions(r.user)
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument()
  })
  it('Cancel opens the pop-up with the row label and cancels that payment', async () => {
    setRows([row({ category: 3, feeType: 'NCHE', amount: 20000, currencyCode: 'UGX' })])
    const { user } = renderUi(<Page />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Cancel/ }))
    const dialog = screen.getByRole('dialog', { name: 'Cancel payment' })
    expect(dialog).toHaveTextContent('NCHE · R-1042 · 20,000 UGX · Alice Tumukunde')
    await user.click(within(dialog).getByText('confirm'))
    expect(cancelMutation.mutateAsync).toHaveBeenCalledWith({ category: 3, guid: 'g1', reason: 'why' })
  })
  it('hides Cancel without cancel permission and disables Edit on negative discount lines', async () => {
    perms.cancel = false
    setRows([row({ category: 1, feeType: 'Discount', amount: -1300000 })])
    const { user } = renderUi(<Page />)
    await openActions(user)
    expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Edit/ })).toBeDisabled()
  })
})
