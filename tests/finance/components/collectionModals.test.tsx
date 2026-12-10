// Finance: part 2 "Components" — the NCHE &
// Guild View / Edit / Recorded pop-ups, the Student Lookup used by Refugee
// Status, the Adjust Ledger Entry pop-up, and the New / Edit Advance Deposit
// pop-ups (docs/finance-unit-tests/2-payment-collection/ and 5-outside-finance-menu/).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const updateRegulatory = fakeMutation()
vi.mock('@/hooks/finance/useNcheGuildPayment', async o => ({
  ...(await o<typeof import('@/hooks/finance/useNcheGuildPayment')>()),
  useUpdateRegulatoryPayment: () => updateRegulatory,
}))

const studentSearch: { calls: unknown[]; items: unknown[] } = { calls: [], items: [] }
vi.mock('@/hooks/student/useStudentSearch', () => ({
  useStudentSearchAdvanced: (params: unknown, enabled: boolean) => {
    if (enabled) studentSearch.calls.push(params)
    return { data: { items: enabled ? studentSearch.items : [] }, isLoading: false }
  },
}))

const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))
const currencies: { current: unknown[] } = { current: [] }
vi.mock('@/hooks/finance/useCurrencies', () => ({ useCurrencyDropdownOptions: () => ({ data: currencies.current }) }))
vi.mock('@/hooks/finance/useReceiptBooks', () => ({
  useReceiptBookDropdown: () => ({ data: [
    { receiptBookGuid: 'rb-cash', bookCode: 'RB-CASH', category: 0 },
    { receiptBookGuid: 'rb-bank', bookCode: 'RB-BANK', category: 1 },
  ] }),
}))
vi.mock('@/components/ProcBankSearchSelect', () => ({
  ProcBankSearchSelect: (p: { value: string; onChange: (v: string) => void }) =>
    <button type="button" onClick={() => p.onChange('bk1')}>{p.value ? `bank ${p.value}` : 'pick bank'}</button>,
}))
const depositSearch: { current: { data?: { items: unknown[] }; isFetching: boolean; isError: boolean; error: unknown } } = { current: { isFetching: false, isError: false, error: null } }
const createDeposit = fakeMutation()
vi.mock('@/hooks/finance/usePaymentConsole', async o => ({
  ...(await o<typeof import('@/hooks/finance/usePaymentConsole')>()),
  useSearchStudents: () => depositSearch.current,
  useCreateAdvanceDeposit: () => createDeposit,
}))
const updateDeposit = fakeMutation()
vi.mock('@/hooks/finance/useAdvancePayment', () => ({ useUpdateAdvanceDeposit: () => updateDeposit }))

import { ViewRegulatoryPaymentModal } from '@/components/modals/finance/ViewRegulatoryPaymentModal'
import { EditRegulatoryPaymentModal } from '@/components/modals/finance/EditRegulatoryPaymentModal'
import { PaymentSuccessModal } from '@/components/modals/finance/PaymentSuccessModal'
import { StudentLookup } from '@/components/student/StudentLookup'
import { AdjustLedgerModal } from '@/components/modals/finance/AdjustLedgerModal'
import { NewAdvanceDepositModal } from '@/components/modals/finance/NewAdvanceDepositModal'
import { EditAdvanceDepositModal, type EditableAdvanceDeposit } from '@/components/modals/finance/EditAdvanceDepositModal'

type User = ReturnType<typeof renderUi>['user']
const closeX = () => document.querySelector('.modal-close') as HTMLElement

beforeEach(() => {
  for (const m of [updateRegulatory, createDeposit, updateDeposit]) { m.mutate.mockClear(); m.succeedWith({}); m.isPending = false }
  createDeposit.succeedWith({ advPaymentCode: 'ADV-1', receipt: 'RCP-1', balance: 50000 })
  updateRegulatory.succeedWith({ remainingBalance: 0 })
  for (const key of Object.keys(perms)) delete perms[key]
  perms.create = true
  studentSearch.calls = []
  studentSearch.items = []
  currencies.current = [
    { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Uganda Shilling', isDefault: 1 },
    { currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'US Dollar', isDefault: 0 },
  ]
  depositSearch.current = { data: { items: [] }, isFetching: false, isError: false, error: null }
})

// ── View NCHE / Guild payment ───────────────────────────────────────────────

const entry = { paymentGuid: 'p1', applicationGuid: 'a1', studentGuid: 's1', intakeGuid: null, payDate: '2026-12-01T00:00:00', amount: 10000, pnrNumber: '123456', remarks: 'First sem', bankDeposit: 'SLIP-9', receipt: 'RCP-1' }

describe('ViewRegulatoryPaymentModal', () => {
  it('NCHE: amount, date, PNR and remarks', () => {
    render(<ViewRegulatoryPaymentModal isOpen onClose={vi.fn()} showToast={vi.fn()} entry={entry} category="nche" />)
    expect(screen.getByText('NCHE Payment')).toBeInTheDocument()
    for (const t of ['Amount', 'Payment Date', 'PNR Number', 'Remarks', '10,000', '123456', 'First sem']) expect(screen.getByText(t)).toBeInTheDocument()
    expect(screen.queryByText('Receipt')).not.toBeInTheDocument()
  })
  it('Guild: slip number and receipt', () => {
    render(<ViewRegulatoryPaymentModal isOpen onClose={vi.fn()} showToast={vi.fn()} entry={entry} category="guild" />)
    expect(screen.getByText('Guild Payment')).toBeInTheDocument()
    for (const t of ['Bank Deposit Slip Number', 'SLIP-9', 'Receipt', 'RCP-1']) expect(screen.getByText(t)).toBeInTheDocument()
    expect(screen.queryByText('PNR Number')).not.toBeInTheDocument()
  })
  it('a field with no value shows —', () => {
    render(<ViewRegulatoryPaymentModal isOpen onClose={vi.fn()} showToast={vi.fn()} entry={{ ...entry, pnrNumber: null, remarks: null }} category="nche" />)
    expect(screen.getAllByText('—')).toHaveLength(2)
  })
  it('Close and ✕ close it', async () => {
    const onClose = vi.fn()
    const { user } = renderUi(<ViewRegulatoryPaymentModal isOpen onClose={onClose} showToast={vi.fn()} entry={entry} category="nche" />)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(closeX())
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

// ── Edit NCHE / Guild payment ───────────────────────────────────────────────

function openRegEdit(category: 'nche' | 'guild' = 'nche', extra: Record<string, unknown> = {}) {
  const onClose = vi.fn()
  const r = renderUi(<EditRegulatoryPaymentModal isOpen onClose={onClose} showToast={vi.fn()} target={entry} category={category} applicationGuid="a1" studentGuid="s1" {...extra} />)
  return { ...r, onClose }
}
const amountIn = (label = 'Amount') => within(fieldOf(label)).getByRole('spinbutton')
const dateIn = (label: string) => within(fieldOf(label)).getByPlaceholderText('dd/mm/yyyy')
const regSent = () => updateRegulatory.mutate.mock.calls.at(-1)![0] as { paymentGuid: string; input: Record<string, unknown>; applicationGuid: string; studentGuid: string }
const saveChanges = (user: User) => user.click(screen.getByRole('button', { name: /Save Changes/ }))

describe('EditRegulatoryPaymentModal', () => {
  it('opens filled in from the payment', () => {
    openRegEdit()
    expect(screen.getByText('Edit NCHE Payment')).toBeInTheDocument()
    expect(amountIn()).toHaveValue(10000)
    expect(dateIn('Payment Date')).toHaveValue('01/12/2026')
    expect(screen.getByLabelText(/PNR Number/)).toHaveValue('123456')
    expect(screen.getByPlaceholderText('Optional notes')).toHaveValue('First sem')
  })
  it('Guild: no Remarks, and the reference is the bank deposit slip number', () => {
    openRegEdit('guild')
    expect(screen.getByText('Edit Guild Payment')).toBeInTheDocument()
    expect(screen.getByLabelText(/Bank Deposit Slip Number/)).toHaveValue('SLIP-9')
    expect(screen.queryByPlaceholderText('Optional notes')).not.toBeInTheDocument()
  })
  it.each(['', '0', '-5'])('amount "%s" is refused', async v => {
    const { user } = openRegEdit()
    await user.clear(amountIn())
    if (v) await user.type(amountIn(), v)
    await saveChanges(user)
    expect(screen.getByText('Amount must be greater than 0.')).toBeInTheDocument()
    expect(updateRegulatory.mutate).not.toHaveBeenCalled()
  })
  it('date cleared', async () => {
    const { user } = openRegEdit()
    await user.clear(dateIn('Payment Date'))
    await user.tab()
    await saveChanges(user)
    expect(screen.getByText('Please select a payment date.')).toBeInTheDocument()
  })
  it('letters typed into an NCHE PNR are dropped', async () => {
    const { user } = openRegEdit()
    const box = screen.getByLabelText(/PNR Number/)
    await user.clear(box)
    await user.type(box, '12ab3')
    expect(box).toHaveValue('123')
  })
  it('a blank reference is sent as empty', async () => {
    const { user } = openRegEdit()
    await user.clear(screen.getByLabelText(/PNR Number/))
    await user.clear(screen.getByPlaceholderText('Optional notes'))
    await saveChanges(user)
    expect(regSent()).toEqual({ paymentGuid: 'p1', input: { amount: 10000, payDate: '2026-12-01', pnrNumber: null, remarks: null }, applicationGuid: 'a1', studentGuid: 's1' })
  })
  it('Guild sends the slip number only', async () => {
    const { user } = openRegEdit('guild')
    await saveChanges(user)
    expect(regSent().input).toEqual({ amount: 10000, payDate: '2026-12-01', bankDeposit: 'SLIP-9' })
  })
  it('saved: "NCHE Payment Updated!" with the remaining balance', async () => {
    updateRegulatory.succeedWith({ remainingBalance: 20000 })
    const { user } = openRegEdit()
    await saveChanges(user)
    expect(screen.getByText('NCHE Payment Updated!')).toBeInTheDocument()
    expect(screen.getByText('Remaining balance: 20,000.')).toBeInTheDocument()
  })
  it('a reference error from the server shows under the reference', async () => {
    updateRegulatory.failWith('PNR number is already used.')
    const { user } = openRegEdit()
    await saveChanges(user)
    expect(screen.getByText('PNR number is already used.')).toHaveClass('field-err')
  })
  it('"… could not be verified" shows inside with a Try again button', async () => {
    updateRegulatory.failWith("The student's semesters could not be verified. Please try again.")
    const { user } = openRegEdit()
    await saveChanges(user)
    expect(screen.getByRole('alert')).toHaveTextContent("The student's semesters could not be verified. Please try again.")
    await user.click(screen.getByRole('button', { name: /Try again/ }))
    expect(updateRegulatory.mutate).toHaveBeenCalledTimes(2)
  })
  it('any other error: failure pop-up with the message, or the fallback', async () => {
    updateRegulatory.failWith('Exceeds outstanding balance.')
    const { user } = openRegEdit()
    await saveChanges(user)
    expect(screen.getByText("Couldn't Update NCHE Payment")).toBeInTheDocument()
    expect(screen.getByText('Exceeds outstanding balance.')).toBeInTheDocument()
  })
  it('an error with no message gives the fallback', async () => {
    updateRegulatory.failWith('')
    const { user } = openRegEdit('guild')
    await saveChanges(user)
    expect(screen.getByText('Failed to update Guild payment. Please try again.')).toBeInTheDocument()
  })
  it('no application: it does not open', () => {
    const { container } = render(<EditRegulatoryPaymentModal isOpen onClose={vi.fn()} showToast={vi.fn()} target={entry} category="nche" applicationGuid={null} studentGuid="s1" />)
    expect(container).toBeEmptyDOMElement()
  })
})

// ── Payment recorded ────────────────────────────────────────────────────────

describe('PaymentSuccessModal', () => {
  it('shows the title and rows in order; OK and ✕ close it', async () => {
    const onClose = vi.fn()
    const { user } = renderUi(<PaymentSuccessModal isOpen onClose={onClose} showToast={vi.fn()} title="NCHE Payment Recorded" rows={[['Amount', '10,000'], ['Remaining Balance', '30,000']]} />)
    expect(screen.getByText('NCHE Payment Recorded')).toBeInTheDocument()
    const rows = Array.from(document.querySelectorAll('.receipt-row')).map(r => r.textContent)
    expect(rows).toEqual(['Amount10,000', 'Remaining Balance30,000'])
    await user.click(screen.getByRole('button', { name: 'OK' }))
    await user.click(closeX())
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

// ── Student lookup ──────────────────────────────────────────────────────────

describe('StudentLookup', () => {
  const alice = { studentGuid: 's1', studentName: 'Alice Tumukunde', studentNum: 'STU1', studentRegNo: '0272' }
  const box = () => screen.getByPlaceholderText('Student ID, name, or registration number…')
  it('digits only search by registration number; anything else by name', async () => {
    const { user } = renderUi(<StudentLookup onLoad={vi.fn()} onClear={vi.fn()} loaded={false} />)
    await user.type(box(), '0272')
    expect(studentSearch.calls.at(-1)).toEqual({ studentRegNo: '0272', studentName: null, pageNumber: 1, pageSize: 8 })
    await user.clear(box())
    await user.type(box(), 'Alice')
    expect(studentSearch.calls.at(-1)).toEqual({ studentRegNo: null, studentName: 'Alice', pageNumber: 1, pageSize: 8 })
  })
  it('results show the name and "{student no} · {reg no}"; picking one loads it', async () => {
    studentSearch.items = [alice]
    const onLoad = vi.fn()
    const { user } = renderUi(<StudentLookup onLoad={onLoad} onClear={vi.fn()} loaded={false} />)
    await user.type(box(), 'Ali')
    expect(screen.getByText('STU1 · 0272')).toBeInTheDocument()
    await user.click(screen.getByText('Alice Tumukunde'))
    expect(onLoad).toHaveBeenCalledWith(alice)
  })
  it('no results: "No students found"', async () => {
    const { user } = renderUi(<StudentLookup onLoad={vi.fn()} onClear={vi.fn()} loaded={false} />)
    await user.type(box(), 'Zed')
    expect(screen.getByText('No students found')).toBeInTheDocument()
  })
  it('Clear empties the box and clears the student', async () => {
    const onClear = vi.fn()
    const { user } = renderUi(<StudentLookup onLoad={vi.fn()} onClear={onClear} loaded />)
    await user.type(box(), 'Ali')
    await user.click(screen.getByRole('button', { name: /Clear/ }))
    expect(box()).toHaveValue('')
    expect(onClear).toHaveBeenCalled()
  })
})

// ── Adjust Ledger Entry ─────────────────────────────────────────────────────

describe('AdjustLedgerModal', () => {
  const target = { semester: 'S1 2025', feeType: 'Tuition Fee', originalAmount: '750', currency: 'USD' as const }
  function open() {
    const onClose = vi.fn(); const showToast = vi.fn()
    const r = renderUi(<AdjustLedgerModal isOpen onClose={onClose} showToast={showToast} target={target} />)
    return { ...r, onClose, showToast }
  }
  const save = (user: User) => user.click(screen.getByRole('button', { name: /Save Adjustment/ }))
  it('opens on the row, read-only fields filled, the rest empty', () => {
    open()
    expect(screen.getByDisplayValue('Tuition Fee — S1 2025')).toHaveAttribute('readonly')
    expect(screen.getByDisplayValue('USD 750')).toHaveAttribute('readonly')
    expect(screen.getByPlaceholderText('New amount')).toHaveValue(null)
    expect(screen.getByPlaceholderText(/Provide a detailed reason/)).toHaveValue('')
    expect(screen.getByRole('combobox')).toHaveValue('USD')
  })
  it('save with nothing: both messages; fixing a field clears its message', async () => {
    const { user, showToast } = open()
    await save(user)
    expect(screen.getByText('New amount is required')).toBeInTheDocument()
    expect(screen.getByText('Justification is required for the audit trail')).toBeInTheDocument()
    expect(showToast).not.toHaveBeenCalled()
    await user.type(screen.getByPlaceholderText('New amount'), '700')
    expect(screen.queryByText('New amount is required')).not.toBeInTheDocument()
  })
  it('the currency can be changed', async () => {
    const { user } = open()
    await user.selectOptions(screen.getByRole('combobox'), 'UGX')
    expect(screen.getByRole('combobox')).toHaveValue('UGX')
  })
  it('save with both filled: the message, and it closes', async () => {
    const { user, showToast, onClose } = open()
    await user.type(screen.getByPlaceholderText('New amount'), '700')
    await user.type(screen.getByPlaceholderText(/Provide a detailed reason/), 'Board approval')
    await save(user)
    expect(showToast).toHaveBeenCalledWith('Ledger adjusted. Audit trail updated.', 'warn')
    expect(onClose).toHaveBeenCalled()
  })
  it('Cancel and ✕ close without saving', async () => {
    const { user, showToast, onClose } = open()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(closeX())
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(showToast).not.toHaveBeenCalled()
  })
})

// ── New Advance Deposit ─────────────────────────────────────────────────────

const applicant = { applicationGuid: 'a1', studentGuid: 's1', studentName: 'Alice Tumukunde', firstName: 'Alice', appRefNo: 'APP-1', phone: '0700', emailId: 'a@x.com' }
function openNew() {
  const onClose = vi.fn()
  const r = renderUi(<NewAdvanceDepositModal isOpen onClose={onClose} showToast={vi.fn()} />)
  return { ...r, onClose }
}
const searchBox = () => screen.getByPlaceholderText('e.g. APP20222/667 or Tumukunde Alice')
async function pickApplicant(user: User) {
  depositSearch.current = { data: { items: [applicant] }, isFetching: false, isError: false, error: null }
  await user.type(searchBox(), 'Al')
  await user.click(await screen.findByText('Alice Tumukunde'))
}
const saveDeposit = (user: User) => user.click(screen.getByRole('button', { name: /Save Deposit/ }))
const depositSent = () => createDeposit.mutate.mock.calls.at(-1)![0] as Record<string, unknown>
const dropTitles = () => Array.from(document.querySelectorAll('.ss-drop [title]')).map(e => e.getAttribute('title'))

describe('NewAdvanceDepositModal', () => {
  it('opens with only the search; Save Deposit disabled', () => {
    openNew()
    expect(screen.getByText('New Advance Deposit')).toBeInTheDocument()
    expect(screen.queryByText('Amount')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save Deposit/ })).toBeDisabled()
  })
  it('2+ characters: matching applications after the pause', async () => {
    depositSearch.current = { data: { items: [applicant] }, isFetching: false, isError: false, error: null }
    const { user } = openNew()
    await user.type(searchBox(), 'Al')
    expect(screen.queryByText('Alice Tumukunde')).not.toBeInTheDocument()
    expect(await screen.findByText('APP-1 · 0700 · a@x.com')).toBeInTheDocument()
  })
  it('no results', async () => {
    const { user } = openNew()
    await user.type(searchBox(), 'Zed')
    expect(await screen.findByText('No matching applications found.')).toBeInTheDocument()
  })
  it('search fails: the error message', async () => {
    depositSearch.current = { data: { items: [] }, isFetching: false, isError: true, error: new Error('Search is down') }
    const { user } = openNew()
    await user.type(searchBox(), 'Zed')
    expect(await screen.findByText('Search is down')).toBeInTheDocument()
  })
  it('pick a student: "Selected" and the form; typing again clears the pick', async () => {
    const { user } = openNew()
    await pickApplicant(user)
    expect(screen.getByText(/Selected: Alice Tumukunde/)).toBeInTheDocument()
    expect(fieldOf('Amount')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save Deposit/ })).toBeEnabled()
    await user.type(searchBox(), 'x')
    expect(screen.queryByText(/Selected:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Receipt Book')).not.toBeInTheDocument()
  })
  it('currency starts on the default; method on Cash; date today', async () => {
    const { user } = openNew()
    await pickApplicant(user)
    expect(shownIn('Currency')).toBe('UGX — Uganda Shilling')
    expect(shownIn('Payment Method')).toBe('Cash')
    const now = new Date()
    expect(dateIn('Deposit Date')).toHaveValue(`${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`)
  })
  it('receipt books match the method; changing the method clears the book; non-cash adds Bank Name', async () => {
    const { user } = openNew()
    await pickApplicant(user)
    await user.click(within(fieldOf('Receipt Book')).getAllByRole('button')[0])
    expect(dropTitles()).toEqual(['RB-CASH'])
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('RB-CASH'))
    expect(screen.queryByText('Bank Name')).not.toBeInTheDocument()
    await pickOptionFor(user, 'Payment Method', 'Cheque')
    expect(shownIn('Receipt Book')).toBe('— Select Receipt Book —')
    expect(fieldOf('Bank Name')).toBeInTheDocument()
    await user.click(within(fieldOf('Receipt Book')).getAllByRole('button')[0])
    expect(dropTitles()).toEqual(['RB-BANK'])
  })
  it('the date can\'t be after today', async () => {
    const { user } = openNew()
    await pickApplicant(user)
    await user.clear(dateIn('Deposit Date'))
    await user.type(dateIn('Deposit Date'), '01012099')
    expect(screen.getByText('Date cannot be in the future')).toBeInTheDocument()
  })
  it('save with nothing: amount and receipt book messages', async () => {
    const { user } = openNew()
    await pickApplicant(user)
    await saveDeposit(user)
    expect(screen.getByText('Amount must be greater than 0.')).toBeInTheDocument()
    expect(screen.getByText('Please select a receipt book.')).toBeInTheDocument()
    expect(createDeposit.mutate).not.toHaveBeenCalled()
  })
  it('non-cash with no bank: "Please select a bank."', async () => {
    const { user } = openNew()
    await pickApplicant(user)
    await pickOptionFor(user, 'Payment Method', 'Bank')
    await saveDeposit(user)
    expect(screen.getByText('Please select a bank.')).toBeInTheDocument()
  })
  it('no currency: "Please select a currency."', async () => {
    currencies.current = []
    const { user } = openNew()
    await pickApplicant(user)
    await saveDeposit(user)
    expect(screen.getByText('Please select a currency.')).toBeInTheDocument()
  })
  async function fillCash(user: User) {
    await pickApplicant(user)
    await user.type(amountIn(), '50000')
    await pickOptionFor(user, 'Receipt Book', 'RB-CASH')
  }
  it('save sends the deposit; bank empty for Cash, blank remarks empty', async () => {
    const { user } = openNew()
    await fillCash(user)
    await saveDeposit(user)
    expect(depositSent()).toEqual({
      applicationGuid: 'a1', studentGuid: 's1', amount: 50000, currencyGuid: 'ugx', receiptBookGuid: 'rb-cash',
      payDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), payType: 1, procBankGuid: null, remarks: null,
    })
  })
  it('a cheque deposit sends its bank and remarks', async () => {
    const { user } = openNew()
    await pickApplicant(user)
    await user.type(amountIn(), '100')
    await pickOptionFor(user, 'Payment Method', 'Cheque')
    await pickOptionFor(user, 'Receipt Book', 'RB-BANK')
    await user.click(screen.getByRole('button', { name: 'pick bank' }))
    await user.type(screen.getByPlaceholderText('Optional notes…'), ' paid early ')
    await saveDeposit(user)
    expect(depositSent()).toMatchObject({ payType: 2, receiptBookGuid: 'rb-bank', procBankGuid: 'bk1', remarks: 'paid early' })
  })
  it('saved: "Deposit Saved!" with the receipt, code and balance', async () => {
    createDeposit.succeedWith({ advPaymentCode: 'ADV-1', receipt: 'RCP-1', balance: 50000 })
    const { user } = openNew()
    await fillCash(user)
    await saveDeposit(user)
    expect(screen.getByText('Deposit Saved!')).toBeInTheDocument()
    expect(screen.getByText('Receipt RCP-1 (code ADV-1). Balance available to draw down: UGX 50,000.')).toBeInTheDocument()
  })
  it('a date error from the server shows under Deposit Date', async () => {
    createDeposit.failWith('Cash payments must be dated today.')
    const { user } = openNew()
    await fillCash(user)
    await saveDeposit(user)
    expect(within(fieldOf('Deposit Date')).getByText('Cash payments must be dated today.')).toBeInTheDocument()
  })
  it('any other error: "Couldn\'t Save Deposit"', async () => {
    createDeposit.failWith('Receipt book is exhausted.')
    const { user } = openNew()
    await fillCash(user)
    await saveDeposit(user)
    expect(screen.getByText("Couldn't Save Deposit")).toBeInTheDocument()
    expect(screen.getByText('Receipt book is exhausted.')).toBeInTheDocument()
  })
  it('close and reopen: blank again', async () => {
    const { user, onClose, rerender } = openNew()
    await pickApplicant(user)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    rerender(<NewAdvanceDepositModal isOpen={false} onClose={onClose} showToast={vi.fn()} />)
    rerender(<NewAdvanceDepositModal isOpen onClose={onClose} showToast={vi.fn()} />)
    expect(searchBox()).toHaveValue('')
    expect(screen.queryByText(/Selected:/)).not.toBeInTheDocument()
  })
  it('no create permission: Save Deposit stays disabled', async () => {
    delete perms.create
    const { user } = openNew()
    await pickApplicant(user)
    expect(screen.getByRole('button', { name: /Save Deposit/ })).toBeDisabled()
  })
})

// ── Edit Advance Deposit ────────────────────────────────────────────────────

const deposit: EditableAdvanceDeposit = { paymentAdvanceGuid: 'g1', advPaymentCode: 'ADV-1', amount: 100, balance: 100, baseAmount: 100, payType: 3, payDate: '2026-12-01T00:00:00', bankGuid: null, remarks: 'early', currencyCode: 'USD', studentLabel: 'Alice Tumukunde · STU1' }
function openEditDeposit(over: Partial<typeof deposit> = {}) {
  const onClose = vi.fn()
  const r = renderUi(<EditAdvanceDepositModal isOpen onClose={onClose} showToast={vi.fn()} target={{ ...deposit, ...over }} />)
  return { ...r, onClose }
}
const depositEditSent = () => updateDeposit.mutate.mock.calls.at(-1)![0] as { paymentAdvanceGuid: string; input: Record<string, unknown> }

describe('EditAdvanceDepositModal', () => {
  it('opens filled in, with the code, student and currency', () => {
    openEditDeposit()
    expect(screen.getByText('Edit Deposit — ADV-1')).toBeInTheDocument()
    expect(screen.getByText('Alice Tumukunde · STU1')).toBeInTheDocument()
    expect(amountIn('Amount (USD)')).toHaveValue(100)
    expect(amountIn('Amount (USD)')).toBeEnabled()
    expect(dateIn('Payment Date')).toHaveValue('01/12/2026')
    expect(screen.getByPlaceholderText('Reason for this correction')).toHaveValue('early')
  })
  it('no currency: label is just "Amount"', () => {
    openEditDeposit({ currencyCode: null })
    expect(amountIn('Amount')).toBeInTheDocument()
  })
  it('partly used: amount locked with the note; save sends the original amount', async () => {
    const { user } = openEditDeposit({ balance: 40 })
    expect(amountIn('Amount (USD)')).toBeDisabled()
    expect(screen.getByText(/Funds have already been drawn from this deposit, so its amount can't change/)).toBeInTheDocument()
    await saveChanges(user)
    expect(depositEditSent().input.amount).toBe(100)
  })
  it.each(['', '0'])('amount "%s" is refused', async v => {
    const { user } = openEditDeposit()
    await user.clear(amountIn('Amount (USD)'))
    if (v) await user.type(amountIn('Amount (USD)'), v)
    await saveChanges(user)
    expect(screen.getByText('Amount must be greater than 0.')).toBeInTheDocument()
    expect(updateDeposit.mutate).not.toHaveBeenCalled()
  })
  it('date cleared', async () => {
    const { user } = openEditDeposit()
    await user.clear(dateIn('Payment Date'))
    await user.tab()
    await saveChanges(user)
    expect(screen.getByText('Please select a payment date.')).toBeInTheDocument()
  })
  it('save sends amount, date, bank and remarks (blanks as empty)', async () => {
    const { user } = openEditDeposit()
    await user.clear(amountIn('Amount (USD)'))
    await user.type(amountIn('Amount (USD)'), '120')
    await user.clear(screen.getByPlaceholderText('Reason for this correction'))
    await saveChanges(user)
    expect(depositEditSent()).toEqual({ paymentAdvanceGuid: 'g1', input: { amount: 120, payDate: '2026-12-01', bankGuid: null, remarks: null } })
  })
  it('a picked bank is sent', async () => {
    const { user } = openEditDeposit()
    await user.click(screen.getByRole('button', { name: 'pick bank' }))
    await saveChanges(user)
    expect(depositEditSent().input.bankGuid).toBe('bk1')
  })
  it('saved: "Deposit Updated!"', async () => {
    const { user } = openEditDeposit()
    await saveChanges(user)
    expect(screen.getByText('Deposit Updated!')).toBeInTheDocument()
    expect(screen.getByText('Advance deposit ADV-1 has been updated.')).toBeInTheDocument()
  })
  it('a date error from the server shows under Payment Date', async () => {
    updateDeposit.failWith('Cash payments must be dated today.')
    const { user } = openEditDeposit()
    await saveChanges(user)
    expect(within(fieldOf('Payment Date')).getByText('Cash payments must be dated today.')).toBeInTheDocument()
  })
  it('any other error: "Couldn\'t Update Deposit"', async () => {
    updateDeposit.failWith('No exchange rate for that date.')
    const { user } = openEditDeposit()
    await saveChanges(user)
    expect(screen.getByText("Couldn't Update Deposit")).toBeInTheDocument()
    expect(screen.getByText('No exchange rate for that date.')).toBeInTheDocument()
  })
  it('Cancel and ✕ close it', async () => {
    const { user, onClose } = openEditDeposit()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
