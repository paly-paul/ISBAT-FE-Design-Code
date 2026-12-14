'use client'
import { useEffect, useState } from 'react'
import { ModalProps } from '../types'
import { SuccessPopup } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import { CALC_TYPE_LABELS, CALC_TYPE_VALUES, Discount, DiscountCalcType, DiscountInput } from '@/lib/api/finance/discount'
import { useDiscount } from '@/hooks/finance/useDiscounts'
import { AuthError } from '@/lib/api/client'
import { scrollToFirstError } from '@/lib/scrollToFirstError'

// Add and Edit share this form — differ in prefill and which mutation runs.
interface DiscountFormModalProps extends ModalProps {
  mode: 'new' | 'edit'
  discountGuid: string | null
  createDiscount: {
    mutate: (input: DiscountInput, options?: { onSuccess?: (data: Discount) => void; onError?: (error: Error) => void }) => void
    isPending: boolean
  }
  updateDiscount: {
    mutate: (variables: { guid: string; input: DiscountInput }, options?: { onSuccess?: () => void; onError?: (error: Error) => void }) => void
    isPending: boolean
  }
  onCreated?: (created: Discount) => void
}

export function DiscountFormModal({ isOpen, onClose, mode, discountGuid, createDiscount, updateDiscount, onCreated }: DiscountFormModalProps) {
  const isEdit = mode === 'edit'
  const { data: discount, isLoading, isError, error } = useDiscount(isEdit ? discountGuid : null, isEdit && isOpen)

  const [saved, setSaved]               = useState(false)
  const [failure, setFailure]           = useState<string | null>(null)
  const [discountCode, setDiscountCode] = useState('')
  const [discountName, setDiscountName] = useState('')
  const [calcType, setCalcType]         = useState<DiscountCalcType | ''>('')
  const [amtPer, setAmtPer]             = useState('')
  // Defaults to true on create (the long-standing behaviour); edit sends the
  // discount's current value back when untouched — the field is required.
  const [carryForward, setCarryForward] = useState(true)
  const [isCorporate, setIsCorporate]   = useState(false)
  const [errors, setErrors]             = useState<Record<string, string>>({})

  useEffect(() => {
    if (!isOpen) return
    if (isEdit && discount) {
      setDiscountCode(discount.discountCode)
      setDiscountName(discount.discountName)
      setCalcType(discount.calcType != null ? CALC_TYPE_LABELS[discount.calcType] ?? '' : '')
      setAmtPer(discount.amtPer != null ? String(discount.amtPer) : '')
      setCarryForward(discount.carryForward ?? true)
      setIsCorporate(discount.isCorporate ?? false)
    } else if (!isEdit) {
      setDiscountCode(''); setDiscountName(''); setCalcType(''); setAmtPer(''); setCarryForward(true); setIsCorporate(false)
    }
    setErrors({})
  }, [isOpen, isEdit, discount])

  if (!isOpen) return null

  function handleClose() { setSaved(false); setFailure(null); setErrors({}); onClose() }

  function clearError(field: string) {
    setErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev))
  }

  function validate() {
    const e: Record<string, string> = {}
    if (!discountCode.trim()) e.discountCode = 'Discount Code is required'
    if (!discountName.trim()) e.discountName = 'Discount Name is required'
    // Add: type and amount are both required. Edit: sent together or not at
    // all — a discount saved without them (e.g. the lumpsum discount) may stay
    // that way, but one that already has a type can't have it cleared.
    const hasType = !!calcType
    const hasAmt = amtPer.trim() !== ''
    const hadType = isEdit && discount?.calcType != null
    if (hadType && (!hasType || !hasAmt)) {
      e[hasType ? 'amtPer' : 'calcType'] = 'Calculation type and amount are required for this discount.'
    } else if (!isEdit || hasType || hasAmt) {
      if (!hasType) e.calcType = 'Calculation type is required.'
      if (!hasAmt || +amtPer <= 0) e.amtPer = 'Amount is required.'
      else if (calcType === 'Percentage' && +amtPer > 100) e.amtPer = 'Percentage cannot be more than 100.'
    }
    setErrors(e)
    scrollToFirstError(e)
    return Object.keys(e).length === 0
  }

  function handleSubmit() {
    if (isEdit && !discountGuid) return
    if (!validate()) return
    const input: DiscountInput = {
      discountCode,
      discountName,
      calcType: calcType ? CALC_TYPE_VALUES[calcType] : null,
      amtPer: amtPer.trim() ? +amtPer : null,
      isCorporate,
      carryForward,
    }
    const onSuccess = () => setSaved(true)
    const onError = (error: Error) => setFailure(error.message || `Failed to ${isEdit ? 'update' : 'add'} discount. Please try again.`)

    if (isEdit && discountGuid) {
      updateDiscount.mutate({ guid: discountGuid, input }, { onSuccess, onError })
    } else {
      createDiscount.mutate(input, {
        onSuccess: (created) => {
          onCreated?.(created)
          onSuccess()
        },
        onError,
      })
    }
  }

  const isPending = isEdit ? updateDiscount.isPending : createDiscount.isPending

  if (saved) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <SuccessPopup
            title={isEdit ? 'Discount Updated!' : 'Discount Added!'}
            subtitle={isEdit ? 'Your changes have been saved successfully.' : 'The new discount has been saved successfully.'}
            onClose={handleClose}
          />
        </div>
      </div>
    )
  }

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <FailurePopup title={isEdit ? "Couldn't Update Discount" : "Couldn't Add Discount"} subtitle={failure} onClose={() => setFailure(null)} />
        </div>
      </div>
    )
  }

  if (isEdit && isError) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <FailurePopup
            title="Couldn't Load Discount"
            subtitle={error instanceof AuthError ? (error.message || 'Failed to load discount details.') : 'Failed to load discount details.'}
            onClose={handleClose}
          />
        </div>
      </div>
    )
  }

  if (isEdit && (isLoading || !discount)) {
    return (
      <div className="modal-overlay open" id="edit-discount-modal">
        <div className="modal modal-md" onClick={e => e.stopPropagation()}>
          <div className="modal-hdr modal-hdr-blue">
            <div className="modal-title"><i className="lni lni-pencil"></i> Edit Discount</div>
            <button className="modal-close" onClick={handleClose}><i className="lni lni-close"></i></button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 180 }}>
            <span style={{ color: 'var(--g400)' }}>Loading discount details…</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="modal-overlay open" id={isEdit ? 'edit-discount-modal' : 'new-discount-modal'}>
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className={`lni ${isEdit ? 'lni-pencil' : 'lni-tag'}`}></i> {isEdit ? 'Edit Discount' : 'Add Discount'}</div>
          <button className="modal-close" onClick={handleClose}><i className="lni lni-close"></i></button>
        </div>
        <div className="g2">
          <div className="fg">
            <div className="lbl">Discount Code <span className="req">*</span></div>
            <input
              className="ctrl font-mono uppercase"
              type="text"
              placeholder={isEdit ? undefined : 'e.g. DIS-001'}
              value={discountCode}
              onChange={e => { setDiscountCode(e.target.value.toUpperCase()); clearError('discountCode') }}
              style={errors.discountCode ? { borderColor: 'var(--red)' } : undefined}
            />
            {errors.discountCode && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.discountCode}</p>}
          </div>
          <div className="fg">
            <div className="lbl">Discount Name <span className="req">*</span></div>
            <input
              className="ctrl"
              type="text"
              placeholder={isEdit ? undefined : 'e.g. Discount code 1'}
              value={discountName}
              onChange={e => { setDiscountName(e.target.value); clearError('discountName') }}
              style={errors.discountName ? { borderColor: 'var(--red)' } : undefined}
            />
            {errors.discountName && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.discountName}</p>}
          </div>
          <div className="fg">
            <div className="lbl">Calculation Type {(!isEdit || discount?.calcType != null) && <span className="req">*</span>}</div>
            <SearchSelect
              options={['Amount', 'Percentage']}
              value={calcType}
              onChange={val => { setCalcType(val as DiscountCalcType); clearError('calcType'); clearError('amtPer') }}
              placeholder="Select type"
            />
            {errors.calcType && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.calcType}</p>}
          </div>
          <div className="fg">
            <div className="lbl">{calcType === 'Percentage' ? 'Percentage' : 'Amount'} {(!isEdit || discount?.calcType != null) && <span className="req">*</span>}</div>
            <div className="flex items-center gap-2">
              {calcType === 'Percentage' && <span className="text-g500 font-bold" style={{ fontSize: 'var(--fs-sm)' }}>%</span>}
              <input
                className="ctrl flex-1"
                type="number"
                placeholder="0"
                min={0}
                max={calcType === 'Percentage' ? 100 : undefined}
                disabled={!calcType}
                value={amtPer}
                onChange={e => { setAmtPer(e.target.value); clearError('amtPer') }}
                style={errors.amtPer ? { borderColor: 'var(--red)' } : undefined}
              />
            </div>
            {errors.amtPer && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.amtPer}</p>}
          </div>
          <div className="fg">
            <div className="lbl">Carry Forward</div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={carryForward} onChange={e => setCarryForward(e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--b500)', cursor: 'pointer' }} />
              <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)', fontWeight: 600 }}>Carry forward to later semesters</span>
            </label>
            <p style={{ fontSize: 12, color: 'var(--g500)', marginTop: 4 }}>
              {carryForward
                ? 'Keeps applying each semester until it is cancelled.'
                : 'Applies to one semester only — the one it is assigned in. It ends automatically after that.'}
              {isEdit && ' Changing this affects new assignments only.'}
            </p>
          </div>
          <div className="fg">
            <div className="lbl">COP</div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={isCorporate} onChange={e => setIsCorporate(e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--b500)', cursor: 'pointer' }} />
              <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)', fontWeight: 600 }}>Corporate discount</span>
            </label>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-neu" onClick={handleClose}>Cancel</button>
          <button className="btn btn-primary" disabled={isPending} onClick={handleSubmit}>
            <i className="lni lni-checkmark"></i> {isPending ? (isEdit ? 'Updating…' : 'Adding…') : (isEdit ? 'Update Discount' : 'Add Discount')}
          </button>
        </div>
      </div>
    </div>
  )
}
