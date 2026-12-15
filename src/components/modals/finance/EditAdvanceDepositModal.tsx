'use client'
import { useCallback, useEffect, useState } from 'react'
import { stripLeadingZeros } from '@/lib/errorMessages'
import { ModalProps } from '../types'
import DatePicker from '@/components/DatePicker'
import { ProcBankSearchSelect } from '@/components/ProcBankSearchSelect'
import { FailurePopup } from '../shared/FailurePopup'
import { SuccessPopupModal } from '../shared/SuccessPopup'
import { useUpdateAdvanceDeposit } from '@/hooks/finance/useAdvancePayment'
import { isPayDateError } from '@/lib/api/finance/paymentConsole'
import { scrollToFirstError } from '@/lib/scrollToFirstError'

const PAY_TYPE_CASH = 1

export interface EditableAdvanceDeposit {
  paymentAdvanceGuid: string
  advPaymentCode: string
  amount: number
  balance: number
  // `balance` and `baseAmount` are both in the base currency; `amount` isn't.
  baseAmount: number
  payType: number
  payDate: string
  bankGuid: string | null
  // The record's own bank name, shown if its bank is no longer in the dropdown (e.g. blocked).
  bankName?: string | null
  remarks: string | null
  currencyCode: string | null
  // "Student name · ref" — shown for context only.
  studentLabel: string
}

interface Props extends ModalProps {
  target: EditableAdvanceDeposit | null
}

// Correct an advance deposit (put-advance-deposit.md): amount, payment date,
// bank (non-cash only) and remarks. Currency can't change — it isn't on the
// request. The amount is frozen once any of the deposit has been drawn (the
// server's rule is baseAmount - balance > 0; mirrored here so the field is
// locked up front).
// Other rejections — a Cash deposit moved off its date, a missing exchange
// rate for the new date, bank / receipt book problems — come back as the
// server's own message.
export function EditAdvanceDepositModal({ isOpen, onClose, target }: Props) {
  const [amount, setAmount] = useState('')
  const [payDate, setPayDate] = useState('')
  const [bankGuid, setBankGuid] = useState('')
  const [remarks, setRemarks] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const updateDeposit = useUpdateAdvanceDeposit()

  useEffect(() => {
    if (isOpen && target) {
      setAmount(String(target.amount))
      setPayDate(target.payDate.slice(0, 10))
      setBankGuid(target.bankGuid ?? '')
      setRemarks(target.remarks ?? '')
      setErrors({})
      setFailure(null)
      setSaved(false)
    }
  }, [isOpen, target])

  const closeSaved = useCallback(() => { setSaved(false); onClose() }, [onClose])

  if (!isOpen || !target) return null

  const amountLocked = target.baseAmount - target.balance > 0
  const isCash = target.payType === PAY_TYPE_CASH

  function clearError(key: string) {
    setErrors(prev => (prev[key] ? { ...prev, [key]: '' } : prev))
  }

  function handleSave() {
    if (!target) return
    const amt = parseFloat(amount)
    const e: Record<string, string> = {}
    // UpdateAdvanceDepositCommandValidator: amount > 0, payDate required.
    if (!amount.trim() || isNaN(amt) || amt <= 0) e.amount = 'Amount must be greater than 0.'
    if (!payDate) e.payDate = 'Please select a payment date.'
    setErrors(e)
    if (Object.values(e).some(Boolean)) { scrollToFirstError(e); return }

    updateDeposit.mutate(
      {
        paymentAdvanceGuid: target.paymentAdvanceGuid,
        input: {
          // A drawn deposit keeps its stored amount, so an unchanged value
          // never trips the server's "amount cannot be changed" rule.
          amount: amountLocked ? target.amount : amt,
          payDate,
          // Left out for cash: the server rejects a bank on a cash deposit.
          ...(isCash ? {} : { bankGuid: bankGuid || null }),
          remarks: remarks.trim() || null,
        },
      },
      {
        onSuccess: () => setSaved(true),
        onError: (error: Error) => {
          const msg = error.message || 'Failed to update the deposit. Please try again.'
          // "Cash payments must be dated today." belongs beside the date.
          if (isPayDateError(msg)) { setErrors(prev => ({ ...prev, payDate: msg })); scrollToFirstError({ payDate: msg }); return }
          setFailure(msg)
        },
      },
    )
  }

  if (saved) {
    return (
      <SuccessPopupModal
        title="Deposit Updated!"
        subtitle={`Advance deposit ${target.advPaymentCode} has been updated.`}
        onClose={closeSaved}
      />
    )
  }

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
          <FailurePopup title="Couldn't Update Deposit" subtitle={failure} onClose={() => setFailure(null)} />
        </div>
      </div>
    )
  }

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-pencil-alt"></i> Edit Deposit — {target.advPaymentCode}</div>
          <button className="modal-close" onClick={onClose} aria-label="Close"><i className="lni lni-close"></i></button>
        </div>
        <div>
          <p className="text-sm text-g500 mb-[14px]">{target.studentLabel}</p>

          <div className="g2 mb-[14px]">
            <div className="fg">
              <div className="lbl">Amount{target.currencyCode ? ` (${target.currencyCode})` : ''} <span className="req">*</span></div>
              <input
                className="ctrl"
                type="number"
                min={0}
                value={amount}
                disabled={amountLocked}
                title={amountLocked ? 'Funds have already been drawn from this deposit' : undefined}
                onChange={e => { setAmount(stripLeadingZeros(e.target.value)); clearError('amount') }}
              />
              {errors.amount
                ? <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.amount}</p>
                : amountLocked && <p className="text-g400" style={{ fontSize: 12, marginTop: 4 }}>Funds have already been drawn from this deposit, so its amount can&apos;t change. The date{isCash ? '' : ', bank'} and remarks still can.</p>}
            </div>
            <div className="fg">
              <div className="lbl">Payment Date <span className="req">*</span></div>
              <DatePicker value={payDate} onChange={v => { setPayDate(v); clearError('payDate') }} hasError={!!errors.payDate} />
              {errors.payDate && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.payDate}</p>}
            </div>
          </div>

          {!isCash && (
            <div className="fg mb-[14px]">
              <div className="lbl">Bank <span className="text-g400" style={{ fontWeight: 500 }}>(optional)</span></div>
              <ProcBankSearchSelect placeholder="— Select Bank —" showAccountCode value={bankGuid} onChange={setBankGuid} selectedLabel={bankGuid === target.bankGuid ? target.bankName : null} />
            </div>
          )}

          <div className="fg mb-[14px]">
            <div className="lbl">Remarks <span className="text-g400" style={{ fontWeight: 500 }}>(optional)</span></div>
            <textarea className="ctrl" rows={2} placeholder="Reason for this correction" value={remarks} onChange={e => setRemarks(e.target.value)} />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-neu" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={updateDeposit.isPending} onClick={handleSave}>
            <i className="lni lni-checkmark"></i> {updateDeposit.isPending ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}
