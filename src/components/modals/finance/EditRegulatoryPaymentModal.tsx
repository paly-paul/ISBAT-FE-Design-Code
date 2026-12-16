'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { useEffect, useState } from 'react'
import { stripLeadingZeros } from '@/lib/errorMessages'
import { ModalProps } from '../types'
import DatePicker from '@/components/DatePicker'
import { useUpdateRegulatoryPayment, PaymentCategory, RegulatoryPaymentHistoryEntry } from '@/hooks/finance/useNcheGuildPayment'
import { digitsOnly, REFERENCE_FIELD, REFERENCE_MAX, REFERENCE_REQUIRED, regulatoryErrorField, validateReference } from '@/lib/api/finance/ncheGuildPayment'
import { isRetryableVerifyError } from '@/lib/api/finance/paymentCancel'
import { FieldError } from '@/components/FieldError'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { SuccessPopupModal } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'

interface EditRegulatoryPaymentModalProps extends ModalProps {
  target: RegulatoryPaymentHistoryEntry | null
  category: PaymentCategory
  applicationGuid: string | null
  studentGuid: string | null
}

const CATEGORY_LABEL: Record<PaymentCategory, string> = { nche: 'NCHE', guild: 'Guild' }

function isoToYmd(iso: string) {
  return iso.slice(0, 10)
}

// Correct a recorded NCHE/Guild payment (put-payment-nche.md /
// put-payment-guild.md) — reached from the history table's own Edit
// action, replacing the page's old "populate the create form, scroll down,
// Save routes through a confirm dialog" flow with a direct modal edit, same
// convention as Payment Console's own EditPaymentModal. No confirm step
// here (unlike this page's own Delete, which still confirms first) —
// correcting an amount/date/remark isn't the irreversible, cascading
// operation Payment Console's tuition edit is, so a plain Save is enough.
export function EditRegulatoryPaymentModal({ isOpen, onClose, target, category, applicationGuid, studentGuid }: EditRegulatoryPaymentModalProps) {
  const [amount, setAmount] = useState('')
  const [payDate, setPayDate] = useState('')
  const [pnrNumber, setPnrNumber] = useState('')
  const [remarks, setRemarks] = useState('')
  const [bankDeposit, setBankDeposit] = useState('')
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  // "The student's semesters could not be verified. Please try again." —
  // shown inline with a Try Again button instead of a toast.
  const [retryError, setRetryError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen && target) {
      setAmount(String(target.amount))
      setPayDate(isoToYmd(target.payDate))
      setPnrNumber(target.pnrNumber ?? '')
      setRemarks(target.remarks ?? '')
      setBankDeposit(target.bankDeposit ?? '')
      setReferenceError(null)
      setRetryError(null)
      setErrors({})
      setSavedMsg(null)
      setFailure(null)
    }
  }, [isOpen, target])

  const updatePayment = useUpdateRegulatoryPayment(category)

  // Ask before ✕ / Cancel / browser Back throw away edits. The form is
  // filled from the payment when it opens, so that's the starting point.
  const guard = useUnsavedChangesGuard({
    isOpen: isOpen && !!target && !!applicationGuid,
    saved: !!savedMsg,
    snapshot: JSON.stringify({ amount, payDate, pnrNumber, remarks, bankDeposit }),
    onDiscard: () => onClose(),
  })

  if (!isOpen || !target || !applicationGuid) return null

  function handleClose() {
    onClose()
  }

  function handleSave() {
    if (!target || !applicationGuid) return
    const amt = parseFloat(amount)
    const e: Record<string, string> = {}
    if (!amount.trim() || isNaN(amt) || amt <= 0) e.amount = 'Amount must be greater than 0.'
    if (!payDate) e.payDate = 'Please select a payment date.'
    const refError = category === 'nche'
      ? validateReference(category, pnrNumber, target.pnrNumber)
      : validateReference(category, bankDeposit)
    setErrors(e)
    setReferenceError(refError)
    if (Object.keys(e).length || refError) { scrollToFirstError({ ...e, ...(refError ? { reference: refError } : {}) }); return }

    const categoryFields = category === 'nche'
      ? { pnrNumber: pnrNumber.trim() || null, remarks: remarks.trim() || null }
      : { bankDeposit: bankDeposit.trim() || null }
    setRetryError(null)

    updatePayment.mutate(
      { paymentGuid: target.paymentGuid, input: { amount: amt, payDate, ...categoryFields }, applicationGuid, studentGuid },
      {
        onSuccess: result => {
          setSavedMsg(`Remaining balance: ${result.remainingBalance.toLocaleString()}.`)
        },
        onError: (error: Error) => {
          // Same "not a multiple of the configured rate"/"exceeds
          // outstanding balance" / "would leave semester N unpaid" business
          // errors post/put-payment-{category}.md describe — surfaced as-is.
          // A bad reference goes under its field.
          if (regulatoryErrorField(error.message || '') === 'reference') { setReferenceError(error.message); return }
          if (isRetryableVerifyError(error.message)) { setRetryError(error.message); return }
          setFailure(error.message || `Failed to update ${CATEGORY_LABEL[category]} payment. Please try again.`)
        },
      },
    )
  }

  if (savedMsg) {
    return <SuccessPopupModal title={`${CATEGORY_LABEL[category]} Payment Updated!`} subtitle={savedMsg} onClose={handleClose} />
  }

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
          <FailurePopup title={`Couldn't Update ${CATEGORY_LABEL[category]} Payment`} subtitle={failure} onClose={() => setFailure(null)} />
        </div>
        {guard.dialog}
      </div>
    )
  }

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-pencil-alt"></i> Edit {CATEGORY_LABEL[category]} Payment</div>
          <button className="modal-close" onClick={guard.requestClose}><i className="lni lni-close"></i></button>
        </div>
        <div>
          <div className="g2 mb-[14px]">
            <div className="fg">
              <div className="lbl">Amount <span className="req">*</span></div>
              <input className="ctrl" type="number" value={amount} aria-invalid={!!errors.amount} onChange={e => { setAmount(stripLeadingZeros(e.target.value)); setErrors(p => ({ ...p, amount: '' })) }} />
              <FieldError msg={errors.amount} />
              <div className="text-g400 mt-1" style={{ fontSize: 11 }}>Must be a multiple of the configured {CATEGORY_LABEL[category]} rate — enforced server-side.</div>
            </div>
            <div className="fg">
              <div className="lbl">Payment Date <span className="req">*</span></div>
              <DatePicker value={payDate} onChange={v => { setPayDate(v); setErrors(p => ({ ...p, payDate: '' })) }} hasError={!!errors.payDate} />
              <FieldError msg={errors.payDate} />
            </div>
          </div>
          <div className="fg mb-[14px]">
            <label className="lbl" htmlFor="edit-reg-reference">{REFERENCE_FIELD[category].label} {REFERENCE_REQUIRED ? <span className="req">*</span> : <span className="text-g400" style={{ fontWeight: 500 }}>(optional)</span>}</label>
            <input
              id="edit-reg-reference" className="ctrl" type="text" maxLength={REFERENCE_REQUIRED || category === 'nche' ? REFERENCE_MAX : undefined}
              inputMode={category === 'nche' ? 'numeric' : undefined}
              placeholder={REFERENCE_FIELD[category].placeholder}
              aria-invalid={!!referenceError}
              style={referenceError ? { borderColor: 'var(--red)' } : undefined}
              value={category === 'nche' ? pnrNumber : bankDeposit}
              // An old PNR with letters or slashes stays as loaded until it's
              // edited; once changed, only digits are kept.
              onChange={e => { if (category === 'nche') setPnrNumber(digitsOnly(e.target.value)); else setBankDeposit(e.target.value); setReferenceError(null) }}
            />
            {referenceError && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{referenceError}</p>}
          </div>
          {category === 'nche' && (
            <div className="fg mb-[14px]">
              <div className="lbl">Remarks</div>
              <textarea className="ctrl" rows={2} placeholder="Optional notes" value={remarks} onChange={e => setRemarks(e.target.value)} />
            </div>
          )}

          {retryError && (
            <div className="warn-box" role="alert" style={{ alignItems: 'center' }}>
              <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--amber)', flexShrink: 0 }}></i>
              <div style={{ flex: 1 }}>{retryError}</div>
              <button className="btn btn-neu btn-sm" disabled={updatePayment.isPending} onClick={handleSave}><i className="lni lni-reload"></i> Try again</button>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-neu" onClick={guard.requestClose}>Cancel</button>
          <button className="btn btn-primary" disabled={updatePayment.isPending} onClick={handleSave}>
            <i className="lni lni-checkmark"></i> {updatePayment.isPending ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
      {guard.dialog}
    </div>
  )
}
