// Payment Refund: parts 1–2 "Utility functions" and "Components" — the three
// tabs, the student card and the single-ledger refund form
// (docs/finance-unit-tests/2-payment-collection/PAYMENT_REFUND_UNIT_TESTS.md).
// Helpers kept inside the tab files (linesFor, currencyTotals, pinSelected)
// aren't exported, so they're checked through what the tab shows and sends.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOption, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

// ── Searches ──
type Q = { data?: unknown; isLoading: boolean; isError: boolean }
const searchCalls: { kind: string; params: Record<string, unknown>; enabled: boolean }[] = []
const searchResult: Record<string, Q> = {}
const ok = (items: unknown[]): Q => ({ data: { items, totalCount: items.length }, isLoading: false, isError: false })
const byStudent: { current: Q } = { current: { data: undefined, isLoading: false, isError: false } }
vi.mock('@/hooks/academic/useRefundSearch', () => {
  const hook = (kind: string) => (params: Record<string, unknown>, enabled: boolean) => {
    searchCalls.push({ kind, params, enabled })
    return enabled ? searchResult[kind] ?? ok([]) : { data: undefined, isLoading: false, isError: false }
  }
  return {
    useRejectedApplicationsSearch: hook('rejected'),
    useFakeCertificateTerminationsSearch: hook('fake'),
    usePassoutLibraryDepositSearch: hook('passout'),
    usePassoutLibraryDepositByStudent: (guid: string | null) => (guid ? byStudent.current : { data: undefined, isLoading: false, isError: false }),
  }
})

// ── Refund data ──
const lines: { current: Q } = { current: ok([]) }
const history: { current: Q } = { current: { data: [], isLoading: false, isError: false } }
const totalPaid: Record<string, unknown> = {}
const createRefund = fakeMutation<{ applicationGuid: string; input: Record<string, unknown> }, { refundGuid: string }>()
const bulkRefund = fakeMutation<Record<string, unknown>[], unknown[]>()
vi.mock('@/hooks/finance/usePaymentRefund', () => ({
  useLedgerDetailsBatch: (guids: string[]) => ({ ...lines.current, data: lines.current.data ? { [guids[0]]: (lines.current.data as { items: unknown[] }).items } : undefined }),
  useRefundsByApplication: () => history.current,
  useTotalPaid: (_a: string, ledger: string | null) => ({ data: ledger ? totalPaid[ledger] ?? null : undefined }),
  useCreateRefund: () => createRefund,
  useBulkRefundPassoutLibraryDeposit: () => bulkRefund,
}))
vi.mock('@/hooks/finance/useCurrencies', () => ({
  useCurrencyDropdownOptions: () => ({ data: [
    { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Shilling', isDefault: 1 },
    { currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'Dollar', isDefault: 0 },
  ] }),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({ useIntakesDropdown: () => ({ data: [{ intakeGuid: 'i1', intakeCode: '20261', description: 'Jan 2026' }], isLoading: false }) }))
vi.mock('@/hooks/config/useCampuses', () => ({ useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Kampala' }], isLoading: false }) }))
vi.mock('@/lib/api/academic/programMaster', () => ({ getApprovedProgramsByCampus: vi.fn(async () => [{ programGuid: 'p1', programName: 'BBA' }]) }))
vi.mock('@/hooks/academic/useBatches', () => ({ useFilteredBatches: () => ({ data: { items: [{ batchGuid: 'b1', batchCode: 'B-26' }] } }) }))

import { fmtAmt, initialsFor, RefundLedgerPicker, RefundStudentCard, todayYmd } from '@/app/finance/payment-refund/_components/shared'
import { RejectedTab } from '@/app/finance/payment-refund/_components/RejectedTab'
import { FakeCertTab } from '@/app/finance/payment-refund/_components/FakeCertTab'
import { PassoutLibraryDepositTab } from '@/app/finance/payment-refund/_components/PassoutLibraryDepositTab'

const tuitionLine = { ledgerGuid: 'l1', ledgerName: 'Tuition Fee', currencyGuid: 'UGX', currencyCode: 'UGX', amount: 500000, payDate: '2026-11-01', receipt: 'R-1', receiptBookCode: 'RB' }

beforeEach(() => {
  searchCalls.length = 0
  for (const k of Object.keys(searchResult)) delete searchResult[k]
  for (const k of Object.keys(totalPaid)) delete totalPaid[k]
  lines.current = ok([tuitionLine])
  history.current = { data: [], isLoading: false, isError: false }
  byStudent.current = { data: undefined, isLoading: false, isError: false }
  createRefund.mutate.mockClear()
  createRefund.mutateAsync.mockReset().mockResolvedValue({ refundGuid: 'r1' })
  createRefund.succeedWith({ refundGuid: 'r1' })
  createRefund.isPending = false
  bulkRefund.mutate.mockClear()
  bulkRefund.isPending = false
})

// ── Part 1 ───────────────────────────────────────────────────────────────

describe('shared helpers', () => {
  it('fmtAmt: separators, at most 2 decimals', () => {
    expect(fmtAmt(50000)).toBe('50,000')
    expect(fmtAmt(1234.567)).toBe('1,234.57')
  })
  it('initialsFor: first letters of the first two words', () => {
    expect(initialsFor('ashfa maryam khan')).toBe('AM')
    expect(initialsFor('  ')).toBe('—')
  })
  it("todayYmd: today's date", () => {
    const d = new Date()
    expect(todayYmd()).toBe(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  })
})

// ── Student card ─────────────────────────────────────────────────────────

describe('RefundStudentCard', () => {
  it('shows the name, status, chips and facts; a missing fact is —', () => {
    render(<RefundStudentCard name="Ashfa Maryam" status="Rejected by Registrar" chips={[{ label: 'Application', value: 'APP20241/145' }]} facts={[{ label: 'Email', value: 'a@x.com' }, { label: 'Phone', value: null }]} />)
    expect(screen.getByRole('heading', { name: 'Ashfa Maryam' })).toBeInTheDocument()
    expect(screen.getByText('Rejected by Registrar')).toBeInTheDocument()
    expect(screen.getByText('APP20241/145')).toBeInTheDocument()
    expect(screen.getByText('a@x.com')).toBeInTheDocument()
    expect(screen.getByText('Phone').nextSibling).toHaveTextContent('—')
  })
})

// ── Searching ────────────────────────────────────────────────────────────

const rejected = { applicationGuid: 'a1', studentGuid: null, applicantName: 'Ashfa Maryam', appRefNo: 'APP20241/145', email: 'a@x.com', phone: '0772' }
const lastCall = (kind: string) => searchCalls.filter(c => c.kind === kind).at(-1)!

function renderRejected(permissionsCreate = true) {
  const onRefunded = vi.fn()
  const showToast = vi.fn()
  const r = renderUi(<RejectedTab showToast={showToast} permissionsCreate={permissionsCreate} onRefunded={onRefunded} />)
  return { ...r, onRefunded, showToast, box: screen.getByPlaceholderText('e.g. APP20241/145 or Ashfa Maryam') }
}

describe('searching', () => {
  it('nothing is searched until the box is clicked; then it loads', async () => {
    const { user, box } = renderRejected()
    expect(lastCall('rejected').enabled).toBe(false)
    await user.click(box)
    expect(lastCall('rejected').enabled).toBe(true)
  })
  it('1 character sends nothing; 2 or more after the pause', async () => {
    const { user, box } = renderRejected()
    await user.click(box)
    await user.type(box, 'A')
    await waitFor(() => expect(lastCall('rejected').params.search).toBe('A'))
    expect(lastCall('rejected').enabled).toBe(false)
    await user.type(box, 's')
    await waitFor(() => expect(lastCall('rejected').params.search).toBe('As'))
    expect(lastCall('rejected').enabled).toBe(true)
  })
  it('Enter sends straight away', async () => {
    const { user, box } = renderRejected()
    await user.click(box)
    await user.type(box, 'Ashfa{Enter}')
    expect(lastCall('rejected').params.search).toBe('Ashfa')
  })
  it('searching, failed and empty states', async () => {
    const { user, box, rerender } = renderRejected()
    searchResult.rejected = { isLoading: true, isError: false }
    await user.click(box)
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    searchResult.rejected = { isLoading: false, isError: true }
    rerender(<RejectedTab showToast={vi.fn()} permissionsCreate onRefunded={vi.fn()} />)
    expect(screen.getByText('Search failed. Please try again.')).toBeInTheDocument()
    searchResult.rejected = ok([])
    rerender(<RejectedTab showToast={vi.fn()} permissionsCreate onRefunded={vi.fn()} />)
    expect(screen.getByText('No rejected applications found.')).toBeInTheDocument()
  })
  it('clicking outside closes the list', async () => {
    const { user, box } = renderRejected()
    await user.click(box)
    expect(screen.getByText('No rejected applications found.')).toBeInTheDocument()
    await user.click(document.body)
    expect(screen.queryByText('No rejected applications found.')).not.toBeInTheDocument()
  })
  it('picking a result shows the card and Clear; Clear resets', async () => {
    searchResult.rejected = ok([rejected])
    const { user, box } = renderRejected()
    await user.click(box)
    await user.click(screen.getByText('Ashfa Maryam'))
    expect(screen.getByRole('heading', { name: 'Ashfa Maryam' })).toBeInTheDocument()
    expect(screen.getByText('Rejected by Registrar')).toBeInTheDocument()
    expect(box).toHaveValue('Ashfa Maryam')
    await user.click(within(box.closest('.fg') as HTMLElement).getByRole('button', { name: 'Clear' }))
    expect(screen.queryByRole('heading', { name: 'Ashfa Maryam' })).not.toBeInTheDocument()
    expect(box).toHaveValue('')
  })
  it('fake-certificate: empty message, card and the no-application case', async () => {
    const ui = () => <FakeCertTab showToast={vi.fn()} permissionsCreate onRefunded={vi.fn()} />
    const { user, rerender } = renderUi(ui())
    const box = screen.getByPlaceholderText('e.g. 022210001 or Tusingwire Drake')
    await user.click(box)
    expect(screen.getByText('No fake-certificate terminations found.')).toBeInTheDocument()
    searchResult.fake = ok([{ studentGuid: 's1', applicationGuid: null, studentName: 'Tusingwire Drake', studentRegNo: '022210001', terminationRemarks: 'Forged UACE' }])
    rerender(ui())
    await user.click(screen.getByText('Tusingwire Drake'))
    expect(screen.getByText('Terminated — Fake Certificate')).toBeInTheDocument()
    expect(screen.getByText('Forged UACE')).toBeInTheDocument()
    expect(screen.getByText('Application record not found')).toBeInTheDocument()
    expect(screen.getByText("Couldn't resolve this student's application record — refunding isn't possible without it.")).toBeInTheDocument()
  })
})

// ── Refunding one ledger ─────────────────────────────────────────────────

function renderPicker(permissionsCreate = true) {
  const onRefunded = vi.fn()
  const showToast = vi.fn()
  const r = renderUi(<RefundLedgerPicker applicationGuid="a1" studentGuid="s1" showToast={showToast} onRefunded={onRefunded} permissionsCreate={permissionsCreate} />)
  return { ...r, onRefunded, showToast }
}
const amountBox = () => within(fieldOf('Refund Amount')).getByRole('spinbutton')
const submit = () => screen.getByRole('button', { name: /Submit/ })

describe('RefundLedgerPicker', () => {
  it('loading, failed and nothing-to-refund states', () => {
    lines.current = { isLoading: true, isError: false }
    const { rerender } = renderPicker()
    expect(screen.getByText('Loading unrefunded payments…')).toBeInTheDocument()
    lines.current = { isLoading: false, isError: true }
    rerender(<RefundLedgerPicker applicationGuid="a1" studentGuid="s1" showToast={vi.fn()} onRefunded={vi.fn()} permissionsCreate />)
    expect(screen.getByText("Couldn't load payment ledger lines.")).toBeInTheDocument()
    lines.current = ok([])
    rerender(<RefundLedgerPicker applicationGuid="a1" studentGuid="s1" showToast={vi.fn()} onRefunded={vi.fn()} permissionsCreate />)
    expect(screen.getByText('Nothing to refund')).toBeInTheDocument()
    expect(screen.getByText('No unrefunded ledger payments found for this application.')).toBeInTheDocument()
  })
  it('no line picked: the form and Submit are disabled', () => {
    renderPicker()
    expect(amountBox()).toBeDisabled()
    expect(screen.getByPlaceholderText('Reason for this refund')).toBeDisabled()
    expect(submit()).toBeDisabled()
  })
  it('picking a line fills amount and currency from the total paid', async () => {
    totalPaid.l1 = { amount: 450000, currencyGuid: 'usd', currencyName: 'Dollar' }
    const { user } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    expect(screen.getByText('Selected')).toBeInTheDocument()
    expect(amountBox()).toHaveValue(450000)
    expect(within(fieldOf('Currency')).getByText('USD — Dollar')).toBeInTheDocument()
  })
  it("without a total paid, the line's own amount and currency", async () => {
    const { user } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    expect(amountBox()).toHaveValue(500000)
    expect(within(fieldOf('Currency')).getByText('UGX — Shilling')).toBeInTheDocument()
  })
  it('several payments on one ledger: the note counts them', async () => {
    lines.current = ok([tuitionLine, { ...tuitionLine, receipt: 'R-2' }])
    const { user } = renderPicker()
    await user.click(screen.getAllByText('Tuition Fee')[0])
    expect(screen.getByText(/Covers every unrefunded "Tuition Fee" payment for this application \(2 payments, highlighted on the left\) — a ledger can only be refunded once, ever\./)).toBeInTheDocument()
  })
  it('amount empty or 0', async () => {
    const { user } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    await user.clear(amountBox())
    await user.click(submit())
    expect(screen.getByText('Refund amount must be greater than 0.')).toBeInTheDocument()
    await user.type(amountBox(), '0')
    await user.click(submit())
    expect(screen.getByText('Refund amount must be greater than 0.')).toBeInTheDocument()
  })
  it('more than was paid in the same currency', async () => {
    totalPaid.l1 = { amount: 450000, currencyGuid: 'ugx', currencyName: 'Shilling' }
    const { user } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    await user.clear(amountBox())
    await user.type(amountBox(), '450001')
    await user.click(submit())
    expect(screen.getByText('Refund amount exceeds the total paid into this ledger (450,000).')).toBeInTheDocument()
    expect(createRefund.mutate).not.toHaveBeenCalled()
  })
  it('no refund date', async () => {
    const { user } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    await user.clear(within(fieldOf('Refund Date')).getByPlaceholderText('dd/mm/yyyy'))
    await user.tab()
    await user.click(submit())
    expect(screen.getByText('Please select a refund date.')).toBeInTheDocument()
  })
  it("can't create refunds: Submit disabled", async () => {
    const { user } = renderPicker(false)
    await user.click(screen.getByText('Tuition Fee'))
    expect(submit()).toBeDisabled()
  })
  it('a refund succeeds: sends it, reports it and clears the form', async () => {
    const { user, onRefunded } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    await pickOption(user, /UGX — Shilling/, 'USD — Dollar')
    await user.type(screen.getByPlaceholderText('Reason for this refund'), '  Overpaid  ')
    await user.click(submit())
    const call = createRefund.mutate.mock.calls[0][0]
    expect(call.applicationGuid).toBe('a1')
    expect(call.input).toMatchObject({ ledgerGuid: 'l1', currencyGuid: 'usd', amount: 500000, studentGuid: 's1', remarks: 'Overpaid', refundDate: todayYmd() })
    expect(onRefunded).toHaveBeenCalledWith([['Ledger', 'Tuition Fee'], ['Amount', 'Dollar 500,000'], ['Refund Date', expect.any(String)]])
    expect(amountBox()).toHaveValue(null)
    expect(screen.queryByText('Selected')).not.toBeInTheDocument()
  })
  it("a refund fails: the server's message, or a fallback", async () => {
    createRefund.failWith('This ledger was already refunded.')
    const { user } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    await user.click(submit())
    expect(screen.getByText("Couldn't Record Refund")).toBeInTheDocument()
    expect(screen.getByText('This ledger was already refunded.')).toBeInTheDocument()
  })
  it('fallback message', async () => {
    createRefund.failWith('')
    const { user } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    await user.click(submit())
    expect(screen.getByText('Failed to record refund. Please try again.')).toBeInTheDocument()
  })
  it('Cancel clears the form', async () => {
    const { user } = renderPicker()
    await user.click(screen.getByText('Tuition Fee'))
    await user.click(screen.getByRole('button', { name: /Cancel/ }))
    expect(screen.queryByText('Selected')).not.toBeInTheDocument()
    expect(amountBox()).toBeDisabled()
  })
  it('Refund History: rows, empty and failed', async () => {
    history.current = { data: [{ refundGuid: 'r1', ledgerName: 'Tuition Fee', amount: 1000, currencyGuid: 'ugx', currencyName: 'Shilling', refundDate: '2026-12-01', remarks: null }], isLoading: false, isError: false }
    const { user, rerender } = renderPicker()
    await user.click(screen.getByRole('button', { name: /Refund History/ }))
    const dialog = screen.getByText('Refund History', { selector: '.modal-title' }).closest('.modal') as HTMLElement
    expect(within(dialog).getByText('1,000')).toBeInTheDocument()
    expect(within(dialog).getByText('Shilling')).toBeInTheDocument()
    history.current = { data: [], isLoading: false, isError: false }
    rerender(<RefundLedgerPicker applicationGuid="a1" studentGuid="s1" showToast={vi.fn()} onRefunded={vi.fn()} permissionsCreate />)
    expect(screen.getByText('No records found.')).toBeInTheDocument()
    history.current = { data: undefined, isLoading: false, isError: true }
    rerender(<RefundLedgerPicker applicationGuid="a1" studentGuid="s1" showToast={vi.fn()} onRefunded={vi.fn()} permissionsCreate />)
    expect(screen.getByText("Couldn't load refund history.")).toBeInTheDocument()
  })
})

// ── Passout / Library Deposit ────────────────────────────────────────────

const ldLine = (ledgerGuid: string, amount: number, currencyCode = 'UGX') => ({ ledgerGuid, ledgerName: 'Library Deposit', currencyGuid: currencyCode.toLowerCase(), currencyCode, amount })
const passout = (over: Record<string, unknown> = {}) => ({
  studentGuid: 's1', applicationGuid: 'a1', studentName: 'Majok Joseph', studentRegNo: 'REG-1', programName: 'BBA', batchCode: 'B-22', campusName: 'Kampala', photoUrl: null,
  mainLedgerLines: [ldLine('m1', 50000)], otherLedgerLines: [ldLine('o1', 20, 'USD')], ...over,
})

async function pickPassout(student = passout(), permissionsCreate = true) {
  searchResult.passout = ok([student])
  byStudent.current = { data: student, isLoading: false, isError: false }
  const r = renderUi(<PassoutLibraryDepositTab showToast={vi.fn()} permissionsCreate={permissionsCreate} />)
  await r.user.click(screen.getByPlaceholderText('e.g. MAJOK JOSEPH MADIT'))
  await r.user.click(screen.getByText('Majok Joseph'))
  return r
}
const rowBoxes = () => screen.getAllByRole('checkbox').filter(c => !c.getAttribute('aria-label'))
const refundBtn = () => screen.getByRole('button', { name: /^Refund/ })

describe('PassoutLibraryDepositTab', () => {
  it('starts in Single Student mode', () => {
    renderUi(<PassoutLibraryDepositTab showToast={vi.fn()} permissionsCreate />)
    expect(screen.getByRole('button', { name: /Single Student/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Search Passout Student')).toBeInTheDocument()
  })
  it("a student's lines: main first, then other, each with its source", async () => {
    await pickPassout()
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Main Ledger')
    expect(rows[0]).toHaveTextContent('UGX 50,000')
    expect(rows[1]).toHaveTextContent('Other Ledger')
    expect(rows[1]).toHaveTextContent('USD 20')
  })
  it('no linked application: warning, greyed lines that cannot be ticked', async () => {
    await pickPassout(passout({ applicationGuid: null }))
    expect(screen.getByText('No linked application for this student — cannot refund on either ledger.')).toBeInTheDocument()
    expect(rowBoxes()).toHaveLength(2)
    for (const box of rowBoxes()) expect(box).toBeDisabled()
  })
  it("the student can't be loaded", async () => {
    searchResult.passout = ok([passout()])
    byStudent.current = { data: undefined, isLoading: false, isError: true }
    const { user } = renderUi(<PassoutLibraryDepositTab showToast={vi.fn()} permissionsCreate />)
    await user.click(screen.getByPlaceholderText('e.g. MAJOK JOSEPH MADIT'))
    await user.click(screen.getByText('Majok Joseph'))
    expect(screen.getByText("Couldn't load this student, or they're no longer marked Passout.")).toBeInTheDocument()
  })
  it('no library deposit lines', async () => {
    await pickPassout(passout({ mainLedgerLines: [], otherLedgerLines: [] }))
    expect(screen.getByText('No unrefunded Library Deposit lines found for this student.')).toBeInTheDocument()
  })
  it('nothing ticked: prompt and disabled button', async () => {
    await pickPassout()
    expect(screen.getByText('Select a line to refund it.')).toBeInTheDocument()
    expect(refundBtn()).toBeDisabled()
  })
  it('ticking lines: totals per currency, count and button label', async () => {
    const { user } = await pickPassout()
    await user.click(rowBoxes()[0])
    expect(screen.getByText('1 line selected', { exact: false })).toBeInTheDocument()
    expect(refundBtn()).toHaveTextContent('Refund 1 Line')
    await user.click(rowBoxes()[1])
    expect(screen.getByText('UGX 50,000 + USD 20')).toBeInTheDocument()
    expect(refundBtn()).toHaveTextContent('Refund 2 Lines')
  })
  it('select all ticks every line; some ticked shows part-ticked', async () => {
    const { user } = await pickPassout()
    const all = screen.getByRole('checkbox', { name: 'Select all refundable lines' }) as HTMLInputElement
    await user.click(rowBoxes()[0])
    expect(all.indeterminate).toBe(true)
    await user.click(all)
    expect(rowBoxes().every(b => (b as HTMLInputElement).checked)).toBe(true)
  })
  it('no refund date', async () => {
    const { user } = await pickPassout()
    await user.click(rowBoxes()[0])
    await user.clear(within(fieldOf('Refund Date')).getByPlaceholderText('dd/mm/yyyy'))
    await user.tab()
    await user.click(refundBtn())
    expect(screen.getByText('Please select a refund date.')).toBeInTheDocument()
  })
  it("can't create refunds", async () => {
    await pickPassout(passout(), false)
    expect(screen.getByText("You don't have permission to create refunds.")).toBeInTheDocument()
    expect(refundBtn()).toBeDisabled()
  })
  it('single mode: one refund per line, all lines refunded', async () => {
    const { user } = await pickPassout()
    await user.click(rowBoxes()[0])
    await user.click(rowBoxes()[1])
    await user.type(screen.getByPlaceholderText('Applied to every selected line'), 'Graduated')
    await user.click(refundBtn())
    expect(createRefund.mutateAsync).toHaveBeenCalledTimes(2)
    expect(createRefund.mutateAsync.mock.calls[0][0]).toMatchObject({ applicationGuid: 'a1', input: { ledgerGuid: 'm1', ledgerOthersGuid: null, amount: 50000, currencyGuid: 'ugx', remarks: 'Graduated' } })
    expect(createRefund.mutateAsync.mock.calls[1][0]).toMatchObject({ input: { ledgerGuid: null, ledgerOthersGuid: 'o1', currencyGuid: 'usd' } })
    expect(await screen.findByText('Refunds Recorded!')).toBeInTheDocument()
    expect(screen.getByText('Refunded 2 line(s) successfully.')).toBeInTheDocument()
    expect(screen.getAllByText('Refunded').length).toBe(2)
  })
  it('some lines fail: message, results and failed lines stay ticked', async () => {
    createRefund.mutateAsync.mockReset()
      .mockResolvedValueOnce({ refundGuid: 'r1' })
      .mockRejectedValueOnce(new AuthError('validation_error', 'Already refunded.'))
    const { user } = await pickPassout()
    await user.click(screen.getByRole('checkbox', { name: 'Select all refundable lines' }))
    await user.click(refundBtn())
    expect(await screen.findByText('Some Refunds Failed')).toBeInTheDocument()
    expect(screen.getByText('1 of 2 line(s) refunded — 1 failed. Failed lines are still selected; see the results below.')).toBeInTheDocument()
    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByText('Already refunded.')).toBeInTheDocument()
    expect(refundBtn()).toHaveTextContent('Refund 1 Line')
  })
  it('every line fails: "Couldn\'t Record Refunds"', async () => {
    createRefund.mutateAsync.mockReset().mockRejectedValue(new Error(''))
    const { user } = await pickPassout()
    await user.click(rowBoxes()[0])
    await user.click(refundBtn())
    expect(await screen.findByText("Couldn't Record Refunds")).toBeInTheDocument()
    expect(screen.getByText('Failed to refund.')).toBeInTheDocument()
  })
  it('switching mode clears the selection', async () => {
    const { user } = await pickPassout()
    await user.click(rowBoxes()[0])
    await user.click(screen.getByRole('button', { name: /Bulk/ }))
    await user.click(screen.getByRole('button', { name: /Single Student/ }))
    expect(screen.getByText('Select a line to refund it.')).toBeInTheDocument()
  })

  describe('bulk', () => {
    async function openBulk(items = [passout(), passout({ studentGuid: 's2', applicationGuid: 'a2', studentName: 'Achieng Rose', otherLedgerLines: [] })]) {
      searchResult.passout = ok(items)
      const r = renderUi(<PassoutLibraryDepositTab showToast={vi.fn()} permissionsCreate />)
      await r.user.click(screen.getByRole('button', { name: /Bulk/ }))
      return r
    }
    it('Programme needs a campus, Batch needs a programme', async () => {
      await openBulk()
      expect(screen.getByRole('button', { name: /Select a campus first/ })).toBeDisabled()
      expect(screen.getByRole('button', { name: /Select a programme first/ })).toBeDisabled()
    })
    it('changing a filter goes back to page 1 and clears the selection', async () => {
      const { user } = await openBulk()
      await user.click(rowBoxes()[0])
      await pickOption(user, /All campuses/, 'Kampala')
      expect(lastCall('passout').params).toMatchObject({ page: 1, campusGuid: 'c1' })
      expect(screen.getByText('Select a line to refund it.')).toBeInTheDocument()
    })
    it('no matches with filters', async () => {
      const { user } = await openBulk([])
      expect(screen.getByText('No unrefunded Library Deposit lines found.')).toBeInTheDocument()
      await pickOption(user, /All intakes/, 'Jan 2026 (20261)')
      expect(screen.getByText('No unrefunded Library Deposit lines match these filters. Try clearing one.')).toBeInTheDocument()
    })
    it('counts students too, and sends every line in one request', async () => {
      bulkRefund.succeedWith([
        { applicationGuid: 'a1', ledgerGuid: 'm1', ledgerOthersGuid: null, success: true, refundGuid: 'r1', error: null },
        { applicationGuid: 'a2', ledgerGuid: 'm1', ledgerOthersGuid: null, success: true, refundGuid: 'r2', error: null },
      ])
      const { user } = await openBulk()
      await user.click(rowBoxes()[0])
      await user.click(rowBoxes()[2])
      expect(screen.getByText(/2 lines selected · 2 students/)).toBeInTheDocument()
      await user.click(refundBtn())
      expect(bulkRefund.mutate).toHaveBeenCalledTimes(1)
      expect(bulkRefund.mutate.mock.calls[0][0]).toHaveLength(2)
      expect(createRefund.mutateAsync).not.toHaveBeenCalled()
      expect(screen.getByText('Refunds Recorded!')).toBeInTheDocument()
    })
    it('a picked programme stays shown when the new list leaves it out', async () => {
      const programs = vi.mocked((await import('@/lib/api/academic/programMaster')).getApprovedProgramsByCampus)
      programs.mockResolvedValueOnce([{ programGuid: 'p1', programName: 'BBA' }] as never).mockResolvedValue([] as never)
      const { user } = await openBulk()
      await pickOption(user, /All campuses/, 'Kampala')
      await pickOption(user, /All programmes at this campus/, 'BBA')
      await user.click(screen.getByRole('button', { name: /BBA/ }))
      await waitFor(() => expect(programs).toHaveBeenCalledTimes(2))
      expect(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('BBA')).toBeInTheDocument()
    })
    it('the whole request fails', async () => {
      bulkRefund.failWith('boom')
      const { user } = await openBulk()
      await user.click(rowBoxes()[0])
      await user.click(refundBtn())
      expect(screen.getByText("Couldn't Record Refunds")).toBeInTheDocument()
      expect(screen.getByText('Bulk refund request failed. Please try again.')).toBeInTheDocument()
    })
    it('a failed line with no error says "Unknown error"', async () => {
      bulkRefund.succeedWith([{ applicationGuid: 'a1', ledgerGuid: 'm1', ledgerOthersGuid: null, success: false, refundGuid: null, error: null }])
      const { user } = await openBulk()
      await user.click(rowBoxes()[0])
      await user.click(refundBtn())
      expect(screen.getByText('Unknown error')).toBeInTheDocument()
    })
  })
})
