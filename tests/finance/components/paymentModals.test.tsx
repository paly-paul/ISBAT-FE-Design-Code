// Payment History: part 2 "Components" — the Cancelled badge, the Edit
// Payment pop-up and the Cancel Payment pop-up
// (docs/finance-unit-tests/3-analytics-finance/PAYMENT_HISTORY_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOption, pickOptionFor, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const update = fakeMutation()
vi.mock('@/hooks/finance/usePaymentConsole', async o => ({
  ...(await o<typeof import('@/hooks/finance/usePaymentConsole')>()),
  useUpdatePayment: () => update,
}))
vi.mock('@/hooks/finance/useFinanceCurrencies', () => ({
  useFinanceCurrencies: () => ({ data: [
    { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Shilling' },
    { currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'Dollar' },
  ] }),
}))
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

import { CancelledBadge } from '@/components/finance/CancelledBadge'
import { EditPaymentModal } from '@/components/modals/finance/EditPaymentModal'
import { CancelPaymentModal } from '@/components/modals/finance/CancelPaymentModal'

beforeEach(() => {
  update.mutate.mockClear()
  update.succeedWith({})
  update.isPending = false
})

// ── Cancelled badge ──────────────────────────────────────────────────────

describe('CancelledBadge', () => {
  it('shows nothing for a live payment', () => {
    const { container } = render(<CancelledBadge row={{ isCancelled: false }} />)
    expect(container).toBeEmptyDOMElement()
  })
  it('a cancelled payment: badge, reason, and who · when', () => {
    render(<CancelledBadge row={{ isCancelled: true, cancelReason: 'Wrong student', cancelledByName: 'Jane', cancelledDate: '2026-12-08T10:00:00' }} />)
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getByText('Wrong student')).toBeInTheDocument()
    expect(screen.getByText(/^Jane · /)).toBeInTheDocument()
    const tip = screen.getByText('Cancelled').parentElement!.getAttribute('title')!
    expect(tip).toMatch(/^Reason: Wrong student\nCancelled by Jane · /)
  })
  it('compact: only the badge', () => {
    render(<CancelledBadge compact row={{ isCancelled: true, cancelReason: 'Wrong student', cancelledByName: 'Jane' }} />)
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.queryByText('Wrong student')).not.toBeInTheDocument()
    expect(screen.queryByText('Jane')).not.toBeInTheDocument()
  })
})

// ── Edit Payment ─────────────────────────────────────────────────────────

const target = { paymentGuid: 'p1', amount: 450000, payDate: '2026-12-01T00:00:00', payType: { value: 1, name: 'Cash' }, label: 'PAY-1042' }
function openEdit(extra: Partial<Parameters<typeof EditPaymentModal>[0]> = {}) {
  const onClose = vi.fn()
  const r = renderUi(<EditPaymentModal isOpen onClose={onClose} showToast={vi.fn()} target={target} {...extra} />)
  return { ...r, onClose }
}
const save = (user: ReturnType<typeof renderUi>['user']) => user.click(screen.getByRole('button', { name: /Save Changes/ }))
const sentInput = () => (update.mutate.mock.calls[0][0] as { input: Record<string, unknown> }).input
const amountBox = () => within(fieldOf('Amount')).getByRole('spinbutton')
const dateBox = () => within(fieldOf('Payment Date')).getByPlaceholderText('dd/mm/yyyy')

describe('EditPaymentModal', () => {
  it('opens filled from the payment, with empty remarks', () => {
    openEdit()
    expect(screen.getByText('Edit Payment — PAY-1042')).toBeInTheDocument()
    expect(amountBox()).toHaveValue(450000)
    expect(dateBox()).toHaveValue('01/12/2026')
    expect(screen.getByPlaceholderText('Reason for this correction')).toHaveValue('')
  })
  it('renders nothing when closed', () => {
    const { container } = render(<EditPaymentModal isOpen={false} onClose={vi.fn()} showToast={vi.fn()} target={target} />)
    expect(container).toBeEmptyDOMElement()
  })
  it('amount empty or negative', async () => {
    const { user } = openEdit()
    await user.clear(amountBox())
    await save(user)
    expect(screen.getByText('Amount must be 0 or greater.')).toBeInTheDocument()
    await user.type(amountBox(), '-5')
    await save(user)
    expect(screen.getByText('Amount must be 0 or greater.')).toBeInTheDocument()
    expect(update.mutate).not.toHaveBeenCalled()
  })
  it('amount 0 is accepted', async () => {
    const { user } = openEdit()
    await user.clear(amountBox())
    await user.type(amountBox(), '0')
    await save(user)
    expect(sentInput().amount).toBe(0)
  })
  it('date cleared', async () => {
    const { user } = openEdit()
    await user.clear(dateBox())
    await user.tab()
    await save(user)
    expect(screen.getByText('Please select a payment date.')).toBeInTheDocument()
  })
  it('date in the future or before 20-Oct-2016', async () => {
    const { user } = openEdit()
    await user.clear(dateBox())
    await user.type(dateBox(), '01012099')
    expect(screen.getByText('Payment date must be between 20-Oct-2016 and today.')).toBeInTheDocument()
    await user.clear(dateBox())
    await user.type(dateBox(), '19102016')
    expect(screen.getByText('Payment date must be between 20-Oct-2016 and today.')).toBeInTheDocument()
  })
  it('"Also change currency" with none picked', async () => {
    const { user } = openEdit()
    await user.click(screen.getByLabelText('Also change currency'))
    await save(user)
    expect(screen.getByText('Please select a currency, or turn off “Also change currency”.')).toBeInTheDocument()
  })
  it('changing the method with no receipt book', async () => {
    const { user } = openEdit()
    await user.click(screen.getByLabelText('Also change payment type / bank / receipt book'))
    await save(user)
    expect(screen.getByText('Please select a receipt book for the new payment type.')).toBeInTheDocument()
  })
  it('a non-cash type with no bank; Cash has no Bank field', async () => {
    const { user } = openEdit()
    await user.click(screen.getByLabelText('Also change payment type / bank / receipt book'))
    expect(screen.queryByText('pick bank')).not.toBeInTheDocument()
    await pickOptionFor(user, 'Payment Type', 'Bank')
    await save(user)
    expect(screen.getByText('Please select a bank for the new payment type.')).toBeInTheDocument()
  })
  it('receipt books match the type; changing the type clears them', async () => {
    const { user } = openEdit()
    await user.click(screen.getByLabelText('Also change payment type / bank / receipt book'))
    await user.click(within(fieldOf('Receipt Book')).getByRole('button'))
    let list = document.querySelector('.ss-drop') as HTMLElement
    expect(within(list).getByTitle('RB-CASH')).toBeInTheDocument()
    expect(within(list).queryByTitle('RB-BANK')).not.toBeInTheDocument()
    await user.click(within(list).getByTitle('RB-CASH'))
    await pickOptionFor(user, 'Payment Type', 'Cheque')
    expect(within(fieldOf('Receipt Book')).getByText('— Select Receipt Book —')).toBeInTheDocument()
    await user.click(within(fieldOf('Receipt Book')).getByRole('button'))
    list = document.querySelector('.ss-drop') as HTMLElement
    expect(within(list).getByTitle('RB-BANK')).toBeInTheDocument()
    expect(within(list).queryByTitle('RB-CASH')).not.toBeInTheDocument()
  })
  it('a plain save leaves currency, receipt book, type and bank unchanged; blank remarks sent empty', async () => {
    const { user } = openEdit()
    await save(user)
    expect(update.mutate.mock.calls[0][0]).toMatchObject({ paymentGuid: 'p1' })
    expect(sentInput()).toEqual({
      amount: 450000, payDate: '2026-12-01', bankGuid: null, remarks: null,
      currencyGuid: null, receiptBookGuid: null, payType: null, changeAllSemesters: false,
    })
  })
  it('sends the new method, bank, currency and remarks when changed', async () => {
    const { user } = openEdit({ applicationGuid: 'a1' })
    await user.type(screen.getByPlaceholderText('Reason for this correction'), '  typo  ')
    await user.click(screen.getByLabelText('Change All Semesters'))
    await user.click(screen.getByLabelText('Also change currency'))
    await pickOption(user, /Select currency/, 'USD — Dollar')
    await user.click(screen.getByLabelText('Also change payment type / bank / receipt book'))
    await pickOptionFor(user, 'Payment Type', 'Bank')
    await pickOptionFor(user, 'Receipt Book', 'RB-BANK')
    await user.click(screen.getByText('pick bank'))
    await save(user)
    expect(update.mutate.mock.calls[0][0]).toMatchObject({ applicationGuid: 'a1' })
    expect(sentInput()).toMatchObject({ remarks: 'typo', changeAllSemesters: true, currencyGuid: 'usd', payType: 3, receiptBookGuid: 'rb-bank', bankGuid: 'bk1' })
  })
  it('save succeeds', async () => {
    const { user } = openEdit()
    await save(user)
    expect(screen.getByText('Payment Updated!')).toBeInTheDocument()
    expect(screen.getByText('Payment PAY-1042 has been updated.')).toBeInTheDocument()
  })
  it('a date rejection goes under Payment Date', async () => {
    update.failWith('Payment date is outside the allowed range.')
    const { user } = openEdit()
    await save(user)
    expect(within(fieldOf('Payment Date')).getByText('Payment date is outside the allowed range.')).toBeInTheDocument()
  })
  it('base currency not set up', async () => {
    update.mutate.mockImplementationOnce((_v, opts) => opts?.onError?.(new AuthError('base_currency_not_configured', 'No base currency.')))
    const { user } = openEdit()
    await save(user)
    expect(screen.getByText("Couldn't Update Payment")).toBeInTheDocument()
    expect(screen.getByText('No base currency. Please contact an administrator.')).toBeInTheDocument()
  })
  it("any other error shows the server's message, or a fallback", async () => {
    update.failWith('Linked to an advance.')
    const { user } = openEdit()
    await save(user)
    expect(screen.getByText('Linked to an advance.')).toBeInTheDocument()
  })
  it('fallback message when the server gives none', async () => {
    update.failWith('')
    const { user } = openEdit()
    await save(user)
    expect(screen.getByText('Failed to update payment. Please try again.')).toBeInTheDocument()
  })
  it('while saving: "Saving…" and disabled', () => {
    update.isPending = true
    openEdit()
    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
  })
})

// ── Cancel Payment ───────────────────────────────────────────────────────

function openCancel(onConfirm = vi.fn(async () => undefined), isPending = false) {
  const onClose = vi.fn()
  const r = renderUi(<CancelPaymentModal target={{ label: 'Receipt R-1042 · 450,000 UGX' }} onClose={onClose} showToast={vi.fn()} isPending={isPending} onConfirm={onConfirm} />)
  return { ...r, onClose, onConfirm }
}
const reasonBox = () => screen.getByLabelText(/Reason/)

describe('CancelPaymentModal', () => {
  it('shows the title, label and warning', () => {
    openCancel()
    expect(screen.getByRole('dialog', { name: 'Cancel Payment' })).toBeInTheDocument()
    expect(screen.getByText('Receipt R-1042 · 450,000 UGX')).toBeInTheDocument()
    expect(screen.getByText("Cancelling recalculates this student's later payments.")).toBeInTheDocument()
  })
  it('renders nothing without a target', () => {
    const { container } = render(<CancelPaymentModal target={null} onClose={vi.fn()} showToast={vi.fn()} isPending={false} onConfirm={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
  it('no reason: Cancel Payment disabled', async () => {
    const { user } = openCancel()
    const btn = screen.getByRole('button', { name: /Cancel Payment/ })
    expect(btn).toBeDisabled()
    await user.type(reasonBox(), '   ')
    expect(btn).toBeDisabled()
  })
  it('counter and the 200-character limit', async () => {
    const { user } = openCancel()
    await user.type(reasonBox(), 'abc')
    expect(screen.getByText('3/200')).toBeInTheDocument()
    expect(reasonBox()).toHaveAttribute('maxLength', '200')
  })
  it('sends the reason trimmed and shows success', async () => {
    const { user, onConfirm } = openCancel()
    await user.type(reasonBox(), '  Wrong student  ')
    await user.click(screen.getByRole('button', { name: /Cancel Payment/ }))
    expect(onConfirm).toHaveBeenCalledWith('Wrong student')
    expect(screen.getByText('Payment Cancelled!')).toBeInTheDocument()
    expect(screen.getByText('Receipt R-1042 · 450,000 UGX has been cancelled.')).toBeInTheDocument()
  })
  it("a refusal shows the server's message and keeps the reason", async () => {
    const { user } = openCancel(vi.fn(async () => { throw new Error('Payment is already cancelled.') }))
    await user.type(reasonBox(), 'Dup')
    await user.click(screen.getByRole('button', { name: /Cancel Payment/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('Payment is already cancelled.')
    expect(reasonBox()).toHaveValue('Dup')
  })
  it('"could not be verified" turns the button into Try Again', async () => {
    const { user } = openCancel(vi.fn(async () => { throw new Error('The usage of this payment could not be verified. Please try again.') }))
    await user.type(reasonBox(), 'Dup')
    await user.click(screen.getByRole('button', { name: /Cancel Payment/ }))
    expect(screen.getByRole('button', { name: /Try Again/ })).toBeInTheDocument()
  })
  it('while cancelling: "Cancelling…" and it cannot be closed', async () => {
    const { user, onClose } = openCancel(undefined, true)
    expect(screen.getByRole('button', { name: /Cancelling…/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Keep Payment' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).not.toHaveBeenCalled()
  })
  it('Keep Payment closes and clears the reason', async () => {
    const { user, onClose } = openCancel()
    await user.type(reasonBox(), 'x')
    await user.click(screen.getByRole('button', { name: 'Keep Payment' }))
    expect(onClose).toHaveBeenCalled()
    expect(reasonBox()).toHaveValue('')
  })
})
