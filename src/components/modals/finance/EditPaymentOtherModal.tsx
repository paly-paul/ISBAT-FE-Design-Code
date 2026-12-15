'use client'
import { useEffect, useState } from 'react'
import { stripLeadingZeros } from '@/lib/errorMessages'
import { ModalProps } from '../types'
import DatePicker from '@/components/DatePicker'
import { ProcBankSearchSelect } from '@/components/ProcBankSearchSelect'
import { useUpdatePaymentOther } from '@/hooks/finance/usePaymentConsole'
import { AuthError } from '@/lib/api/client'
import { isRetryableVerifyError } from '@/lib/api/finance/paymentCancel'
import { isPayDateError } from '@/lib/api/finance/paymentConsole'
import { FieldError } from '@/components/FieldError'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { SuccessPopupModal } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'

// Deliberately much narrower than EditPaymentModal (tuition's own edit) —
// put-payment-other.md's request body is just amount/payDate/bankGuid/
// remarks; the fee type (ledgerOthersGuid) and currency aren't on this
// request at all and can't be changed here (reverse + re-enter instead, per
// the doc). No payType/receiptBookGuid concept either, so there's nothing
// resembling that modal's "Also change payment type / bank / receipt book"
// toggle — Bank is just its own plain optional field.
export interface EditablePaymentOtherTarget {
  paymentOtherGuid: string
  amount: number
  payDate: string
  bankGuid: string | null
  // The record's own bank name, shown if its bank is no longer in the dropdown (e.g. blocked).
  bankName?: string | null
  label: string
}

interface EditPaymentOtherModalProps extends ModalProps {
  target: EditablePaymentOtherTarget | null
}

function isoToYmd(iso: string) {
  return iso.slice(0, 10)
}

// Correct a recorded OTHER payment (put-payment-other.md) — reached from the
// Edit action on the Other Payment tab's history table ActionMenu. A row
// funded from an advance deposit (PaymentOtherDto.advance === 1) is
// pre-blocked by the caller (Edit disabled + tooltip, same convention as
// EditPaymentModal's own isAdvanceFunded check) rather than here, since this
// modal only ever receives target for rows the caller already decided are
// editable — a rejection would still surface as the server's own message if
// that ever turns out wrong.
export function EditPaymentOtherModal({ isOpen, onClose, target }: EditPaymentOtherModalProps) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [payDate, setPayDate] = useState('')
  const [bankGuid, setBankGuid] = useState('')
  const [remarks, setRemarks] = useState('')
  // "The usage of this payment could not be verified. Please try again." —
  // shown inline with a Try Again button instead of a toast.
  const [retryError, setRetryError] = useState<string | null>(null)
  // "Cash payments must be dated today." — shown beside the Payment Date field.
  const [payDateError, setPayDateError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen && target) {
      setAmount(String(target.amount))
      setPayDate(isoToYmd(target.payDate))
      setBankGuid(target.bankGuid ?? '')
      setRemarks('')
      setRetryError(null)
      setPayDateError(null)
      setErrors({})
      setSaved(false)
      setFailure(null)
    }
  }, [isOpen, target])

  const updatePaymentOther = useUpdatePaymentOther()

  if (!isOpen || !target) return null

  function handleClose() {
    onClose()
  }

  function handleSave() {
    if (!target) return
    const amt = parseFloat(amount)
    // Mirrors UpdatePaymentOtherCommandValidator — amount must be > 0 (not
    // "0 or greater" like tuition's own edit; see put-payment-other.md).
    const e: Record<string, string> = {}
    if (!amount.trim() || isNaN(amt) || amt <= 0) e.amount = 'Amount must be greater than 0.'
    if (!payDate) e.payDate = 'Please select a payment date.'
    setErrors(e)
    if (Object.keys(e).length) { scrollToFirstError(e); return }
    setRetryError(null)

    updatePaymentOther.mutate(
      {
        paymentOtherGuid: target.paymentOtherGuid,
        input: {
          amount: amt,
          payDate,
          bankGuid: bankGuid || null,
          remarks: remarks.trim() || null,
        },
      },
      {
        onSuccess: () => setSaved(true),
        onError: (error: Error) => {
          // Business-rule rejections (advance-funded, bank not found,
          // receipt book no longer active, grievances / penalties already
          // used, penalty multiple, …) all come back as a plain
          // message on the generic-failure branch — surface it as-is.
          if (isRetryableVerifyError(error.message)) { setRetryError(error.message); return }
          if (isPayDateError(error.message || '')) { setPayDateError(error.message); return }
          setFailure(error.message || 'Failed to update payment. Please try again.')
        },
      },
    )
  }

  if (saved) {
    return <SuccessPopupModal title="Payment Updated!" subtitle={`Payment ${target.label} has been updated.`} onClose={handleClose} />
  }

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
          <FailurePopup title="Couldn't Update Payment" subtitle={failure} onClose={() => setFailure(null)} />
        </div>
      </div>
    )
  }

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-pencil-alt"></i> Edit Payment — {target.label}</div>
          <button className="modal-close" onClick={handleClose}><i className="lni lni-close"></i></button>
        </div>
        <div>
          <div className="g2 mb-[14px]">
            <div className="fg">
              <div className="lbl">Amount <span className="req">*</span></div>
              <input className="ctrl" type="number" value={amount} aria-invalid={!!errors.amount} onChange={e => { setAmount(stripLeadingZeros(e.target.value)); setErrors(p => ({ ...p, amount: '' })) }} />
              <FieldError msg={errors.amount} />
            </div>
            <div className="fg">
              <div className="lbl">Payment Date <span className="req">*</span></div>
              <DatePicker value={payDate} onChange={v => { setPayDate(v); setPayDateError(null); setErrors(p => ({ ...p, payDate: '' })) }} hasError={!!payDateError || !!errors.payDate} />
              <FieldError msg={payDateError || errors.payDate} />
            </div>
          </div>

          <div className="fg mb-[14px]">
            <div className="lbl">Bank <span className="text-g400" style={{ fontWeight: 500 }}>(optional)</span></div>
            <ProcBankSearchSelect
              placeholder="— Select Bank —"
              showAccountCode
              value={bankGuid}
              onChange={setBankGuid}
              selectedLabel={bankGuid === target.bankGuid ? target.bankName : null}
            />
          </div>

          <div className="fg mb-[14px]">
            <div className="lbl">Remarks <span className="text-g400" style={{ fontWeight: 500 }}>(blank clears it)</span></div>
            <textarea className="ctrl" rows={2} placeholder="Reason for this correction" value={remarks} onChange={e => setRemarks(e.target.value)} />
          </div>

          {retryError && (
            <div className="warn-box" role="alert" style={{ alignItems: 'center' }}>
              <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--amber)', flexShrink: 0 }}></i>
              <div style={{ flex: 1 }}>{retryError}</div>
              <button className="btn btn-neu btn-sm" disabled={updatePaymentOther.isPending} onClick={handleSave}><i className="lni lni-reload"></i> Try again</button>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-neu" onClick={handleClose}>Cancel</button>
          <button className="btn btn-primary" disabled={updatePaymentOther.isPending} onClick={handleSave}>
            <i className="lni lni-checkmark"></i> {updatePaymentOther.isPending ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}
