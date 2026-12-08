'use client'
import { useEffect, useState } from 'react'
import { stripLeadingZeros } from '@/lib/errorMessages'
import { ModalProps } from '../types'
import DatePicker from '@/components/DatePicker'
import { SearchSelect } from '@/components/SearchSelect'
import { getDefaultFinanceCurrencyGuid } from '@/hooks/finance/useFinanceCurrencies'
import { useCurrencyDropdownOptions } from '@/hooks/finance/useCurrencies'
import { isPayDateError, studentLookupErrorMessage } from '@/lib/api/finance/paymentConsole'
import { useReceiptBookDropdown } from '@/hooks/finance/useReceiptBooks'
import { ProcBankSearchSelect } from '@/components/ProcBankSearchSelect'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import {
  useSearchStudents,
  useCreateAdvanceDeposit,
  PAY_TYPE_LABELS,
  PAY_TYPE_TO_RECEIPT_CATEGORY,
} from '@/hooks/finance/usePaymentConsole'
import { FieldError } from '@/components/FieldError'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { SuccessPopupModal } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'

function todayYmd() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

// Search results come from FinanceStudentSearchDto (PaymentConsoleStudentSearch.bru)
// — no lastName, just a pre-combined studentName (or firstName alone for an
// application that isn't a student yet). Same helper as payment-console/page.tsx.
function applicantName(a: { studentName: string | null; firstName: string | null }) {
  return a.studentName || a.firstName || '—'
}

interface DepositResult {
  code: string
  receipt: string
  balance: number
  currencyCode: string
}

// CreateAdvanceDeposit (payment-console/post-advance-deposit.md) — records
// money paid ahead of any specific fee, held as a credit and later drawn
// down by an "other" payment. Same student-picker pattern as
// payment-console/page.tsx's own Step 1, condensed into a modal since this
// is triggered from advanced-payments' "New Deposit" button rather than a
// dedicated page.
export function NewAdvanceDepositModal({ isOpen, onClose }: ModalProps) {
  const permissions = usePagePermissions()
  const [search, setSearch] = useState('')
  const [committedSearch, setCommittedSearch] = useState('')
  const [selectedApplicationGuid, setSelectedApplicationGuid] = useState<string | null>(null)
  const [selectedStudentGuid, setSelectedStudentGuid] = useState<string | null>(null)
  const [selectedStudentName, setSelectedStudentName] = useState('')

  const [amount, setAmount] = useState('')
  const [currencyGuid, setCurrencyGuid] = useState('')
  const [payDate, setPayDate] = useState(todayYmd)
  // "Cash payments must be dated today." — shown beside the Deposit Date field.
  const [payDateError, setPayDateError] = useState<string | null>(null)
  const [payType, setPayType] = useState('1')
  const [receiptBookGuid, setReceiptBookGuid] = useState('')
  const [procBankGuid, setProcBankGuid] = useState('')
  const [remarks, setRemarks] = useState('')

  const [result, setResult] = useState<DepositResult | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)

  // GET /finance/currencies/dropdown (get-currency-dropdown.md) — the full
  // unpaged list, shared with the page's Currency column filter.
  const { data: currencies = [] } = useCurrencyDropdownOptions(isOpen)
  const { data: activeReceiptBooks = [] } = useReceiptBookDropdown(isOpen)
  const receiptBooks = activeReceiptBooks.filter(r => r.category === PAY_TYPE_TO_RECEIPT_CATEGORY[Number(payType)])
  const showBankFields = Number(payType) > 1

  // Defaults the currency picker to Finance's own default (UGX) once the
  // list loads, rather than leaving it blank — the currency list resolves
  // async, so this can't just be the useState initializer above.
  useEffect(() => {
    if (isOpen && !currencyGuid && currencies.length > 0) setCurrencyGuid(getDefaultFinanceCurrencyGuid(currencies))
  }, [isOpen, currencyGuid, currencies])

  // Debounced live search, same convention as payment-console's own Step 1.
  useEffect(() => {
    const t = setTimeout(() => setCommittedSearch(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])
  const searchTermLen = committedSearch.trim().length
  const { data: searchResults, isFetching: isSearching, isError: isSearchError, error: searchError } = useSearchStudents(
    committedSearch, 1, 20, searchTermLen >= 2,
  )
  const matches = searchResults?.items ?? []

  const createAdvanceDeposit = useCreateAdvanceDeposit()
  const selectedCurrency = currencies.find(c => c.currencyGuid === currencyGuid)

  function reset() {
    setSearch('')
    setCommittedSearch('')
    setSelectedApplicationGuid(null)
    setSelectedStudentGuid(null)
    setSelectedStudentName('')
    setAmount('')
    setCurrencyGuid(getDefaultFinanceCurrencyGuid(currencies))
    setPayDate(todayYmd())
    setPayDateError(null)
    setPayType('1')
    setReceiptBookGuid('')
    setProcBankGuid('')
    setRemarks('')
    setResult(null)
    setErrors({})
    setFailure(null)
  }

  function handleClose() {
    reset()
    onClose()
  }

  function selectStudent(applicationGuid: string, studentGuid: string | null, name: string) {
    setSelectedApplicationGuid(applicationGuid)
    setSelectedStudentGuid(studentGuid)
    setSelectedStudentName(name)
    setSearch(name)
    setCommittedSearch('')
  }

  function clearError(field: string) {
    setErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev))
  }

  function handleSave() {
    if (!permissions.create) return
    const amt = parseFloat(amount) || 0
    const e: Record<string, string> = {}
    if (!selectedApplicationGuid) e.student = 'Please select a student first.'
    if (amt <= 0) e.amount = 'Amount must be greater than 0.'
    if (!selectedCurrency) e.currency = 'Please select a currency.'
    if (!receiptBookGuid) e.receiptBook = 'Please select a receipt book.'
    if (!payDate) e.payDate = 'Please select a deposit date.'
    if (showBankFields && !procBankGuid) e.bank = 'Please select a bank.'
    setErrors(e)
    if (Object.keys(e).length || !selectedApplicationGuid || !selectedCurrency) { scrollToFirstError(e); return }
    const payTypeNum = Number(payType)

    createAdvanceDeposit.mutate(
      {
        applicationGuid: selectedApplicationGuid,
        studentGuid: selectedStudentGuid,
        amount: amt,
        currencyGuid: selectedCurrency.currencyGuid,
        receiptBookGuid,
        payDate,
        payType: payTypeNum,
        procBankGuid: showBankFields ? procBankGuid : null,
        remarks: remarks.trim() || null,
      },
      {
        onSuccess: res => {
          setResult({ code: res.advPaymentCode, receipt: res.receipt, balance: res.balance, currencyCode: selectedCurrency.currencyCode })
        },
        onError: (error: Error) => {
          if (isPayDateError(error.message || '')) { setPayDateError(error.message); return }
          setFailure(error.message || 'Failed to save deposit. Please try again.')
        },
      },
    )
  }

  if (!isOpen) return null

  if (result) {
    return (
      <SuccessPopupModal
        title="Deposit Saved!"
        subtitle={`Receipt ${result.receipt} (code ${result.code}). Balance available to draw down: ${result.currencyCode} ${result.balance.toLocaleString()}.`}
        onClose={handleClose}
      />
    )
  }

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
          <FailurePopup title="Couldn't Save Deposit" subtitle={failure} onClose={() => setFailure(null)} />
        </div>
      </div>
    )
  }

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }} onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue" style={{ flexShrink: 0 }}>
          <div className="modal-title"><i className="lni lni-arrow-up-circle"></i> New Advance Deposit</div>
          <button className="modal-close" onClick={handleClose}><i className="lni lni-close"></i></button>
        </div>

        <div style={{ padding: 20, overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          <>
              <div className="fg" style={{ position: 'relative' }}>
                <div className="lbl">Search by Applicant Name, Ref No, Phone, or Email <span className="req">*</span></div>
                <div className="inp-wrap">
                  <span className="inp-icon"><i className="lni lni-search-alt"></i></span>
                  <input
                    className="ctrl"
                    type="text"
                    placeholder="e.g. APP20222/667 or Tumukunde Alice"
                    value={search}
                    onChange={e => { setSearch(e.target.value); setSelectedApplicationGuid(null) }}
                  />
                </div>
                <FieldError msg={errors.student} />
                {!selectedApplicationGuid && committedSearch.trim().length >= 2 && (
                  <div
                    className="mt-1"
                    style={{
                      position: 'relative', border: '1.5px solid var(--b200)', borderRadius: 'var(--rsm)',
                      maxHeight: 200, overflowY: 'auto', boxShadow: 'var(--neu-out)',
                    }}
                  >
                    {isSearching && <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>Searching…</div>}
                    {!isSearching && isSearchError && matches.length === 0 && (
                      <div className="text-clr-red px-3 py-2" style={{ fontSize: 12.5 }}>
                        <i className="lni lni-warning"></i> {studentLookupErrorMessage(searchError, 'search', 'Search failed. Please try again.')}
                      </div>
                    )}
                    {!isSearching && !isSearchError && matches.length === 0 && (
                      <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>No matching applications found.</div>
                    )}
                    {matches.map(a => (
                      <div
                        key={a.applicationGuid}
                        className="cursor-pointer px-3 py-2 hover:bg-b50 border-b border-g100 last:border-b-0"
                        onClick={() => selectStudent(a.applicationGuid, a.studentGuid, applicantName(a))}
                      >
                        <div className="font-bold">{applicantName(a)}</div>
                        <div className="text-g500" style={{ fontSize: 11 }}>{a.appRefNo} · {a.phone ?? '—'} · {a.emailId ?? '—'}</div>
                      </div>
                    ))}
                  </div>
                )}
                {selectedApplicationGuid && (
                  <div className="mt-1 text-green" style={{ fontSize: 12 }}>
                    <i className="lni lni-checkmark-circle"></i> Selected: {selectedStudentName}
                  </div>
                )}
              </div>

              {selectedApplicationGuid && (
                <>
                  <div className="g2 mb-[14px] mt-[14px]">
                    <div className="fg">
                      <div className="lbl">Amount <span className="req">*</span></div>
                      <input type="number" min={0} step={0.01} className="ctrl" placeholder="0.00" value={amount} aria-invalid={!!errors.amount} onChange={e => { setAmount(stripLeadingZeros(e.target.value)); clearError('amount') }} />
                      <FieldError msg={errors.amount} />
                    </div>
                    <div className="fg">
                      <div className="lbl">Currency <span className="req">*</span></div>
                      <SearchSelect
                        placeholder="— Select Currency —"
                        options={currencies.map(c => ({ value: c.currencyGuid, label: `${c.currencyCode} — ${c.currencyName}` }))}
                        value={currencyGuid}
                        onChange={v => { setCurrencyGuid(v); clearError('currency') }}
                      />
                      <FieldError msg={errors.currency} />
                    </div>
                  </div>

                  <div className="g2 mb-[14px]">
                    <div className="fg">
                      <div className="lbl">Deposit Date <span className="req">*</span></div>
                      <DatePicker value={payDate} onChange={v => { setPayDate(v); setPayDateError(null); clearError('payDate') }} maxYmd={todayYmd()} hasError={!!payDateError || !!errors.payDate} />
                      <FieldError msg={payDateError || errors.payDate} />
                    </div>
                    <div className="fg">
                      <div className="lbl">Payment Method <span className="req">*</span></div>
                      <SearchSelect
                        options={Object.entries(PAY_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
                        value={payType}
                        onChange={val => { setPayType(val); setReceiptBookGuid(''); setPayDateError(null); clearError('receiptBook'); clearError('bank') }}
                      />
                    </div>
                  </div>

                  <div className="fg mb-[14px]">
                    <div className="lbl">Receipt Book <span className="req">*</span></div>
                    <SearchSelect
                      placeholder="— Select Receipt Book —"
                      options={receiptBooks.map(r => ({ value: r.receiptBookGuid, label: r.bookCode }))}
                      value={receiptBookGuid}
                      onChange={v => { setReceiptBookGuid(v); clearError('receiptBook') }}
                    />
                    <FieldError msg={errors.receiptBook} />
                  </div>

                  {showBankFields && (
                    <div className="fg mb-[14px]">
                      <div className="lbl">Bank Name <span className="req">*</span></div>
                      <ProcBankSearchSelect
                        placeholder="— Select Bank —"
                        value={procBankGuid}
                        onChange={v => { setProcBankGuid(v); clearError('bank') }}
                      />
                      <FieldError msg={errors.bank} />
                    </div>
                  )}

                  <div className="fg mb-0">
                    <div className="lbl">Remarks</div>
                    <textarea className="ctrl" rows={2} placeholder="Optional notes…" value={remarks} onChange={e => setRemarks(e.target.value)} />
                  </div>
                </>
              )}
          </>
        </div>

        <div className="modal-footer" style={{ flexShrink: 0 }}>
          <button className="btn btn-neu" onClick={handleClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!selectedApplicationGuid || createAdvanceDeposit.isPending || !permissions.create} onClick={handleSave}>
            <i className="lni lni-save"></i> {createAdvanceDeposit.isPending ? 'Saving…' : 'Save Deposit'}
          </button>
        </div>
      </div>
    </div>
  )
}
