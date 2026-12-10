'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { SearchSelect } from '@/components/SearchSelect'
import { MultiSelect } from '@/components/MultiSelect'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import DatePicker from '@/components/DatePicker'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { Toast } from '@/components/Toast'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { usePaymentHistoryList } from '@/hooks/finance/usePaymentConsole'
import type { PaymentHistoryFilters, PaymentHistoryListEntry } from '@/hooks/finance/usePaymentConsole'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { getPaymentReceiptPdf, searchStudents, studentLookupErrorMessage } from '@/lib/api/finance/paymentConsole'
import { getPaymentOtherReceiptPdf } from '@/lib/api/finance/paymentOthers'
import { openPdfInNewTab } from '@/lib/openPdf'
import { formatDate } from '@/lib/date'
import { EditPaymentModal, EditablePaymentTarget } from '@/components/modals/finance/EditPaymentModal'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useActionGuard } from '@/hooks/users/useActionGuard'
import { CancelPaymentModal } from '@/components/modals/finance/CancelPaymentModal'
import { CancelledBadge } from '@/components/finance/CancelledBadge'
import { codeName } from '@/lib/codeName'
import { useCancelPayment /* , useCancelPermissions */ } from '@/hooks/finance/usePaymentCancel'
import { CancellableCategory, isCancellableCategory } from '@/lib/api/finance/paymentCancel'

// pageSize must be 1–100 (get-payment-receipts.md); default 20.
const PAGE_SIZE_OPTIONS = ['10', '20', '50', '100'].map(v => ({ value: v, label: `${v} / page` }))
const DEFAULT_PAGE_SIZE = 20
// searchTerm needs at least 2 characters; a shorter one returns an empty page.
const MIN_SEARCH_CHARS = 2
const SEARCH_DEBOUNCE_MS = 400

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'live', label: 'Live' },
  { value: 'cancelled', label: 'Cancelled' },
]

// category → fee-type badge colour (1 Tuition, 2 Other, 3 Nche, 4 Guild, 5 Advance).
const CATEGORY_BADGES: Record<number, string> = {
  1: 'badge-green',
  2: 'badge-blue',
  3: 'badge-purple',
  4: 'badge-purple',
  5: 'badge-amber',
}
function feeTypeBadge(category: number) { return CATEGORY_BADGES[category] ?? 'badge-grey' }

// payType.value → pill colour. The API resolves the label itself
// (payType.name), so this is cosmetic-only.
const PAY_TYPE_PILLS: Record<number, string> = {
  1: 'pill-blue',   // Cash
  2: 'pill-amber',  // Cheque
  3: 'pill-cyan',   // Bank
  4: 'pill-purple', // Demand Draft
  5: 'pill-green',  // Online
}
function payTypePill(value: number) { return PAY_TYPE_PILLS[value] ?? 'pill-blue' }

function fmtAmount(n: number) {
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

const NO_LISTS = { programGuids: [] as string[], categories: [] as string[], ledgerGuids: [] as string[], intCurrencies: [] as string[], payTypes: [] as string[], cancelledByUserIds: [] as string[] }
type ListFilter = keyof typeof NO_LISTS
type HeaderFilter = 'programGuids' | 'ledgerGuids' | 'intCurrencies' | 'payTypes'

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  // Receipt / view-student failures.
  const [result, setResult] = useState<ActionResult | null>(null)
  const guard = useActionGuard(showToast)

  // ── Filters (all server-side, get-payment-receipts.md) ──────────────────
  const [search, setSearch] = useState('')
  const [receiptNo, setReceiptNo] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [status, setStatus] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [cancelledFrom, setCancelledFrom] = useState('')
  const [cancelledTo, setCancelledTo] = useState('')
  const [lists, setLists] = useState(NO_LISTS)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [openFilter, setOpenFilter] = useState<HeaderFilter | null>(null)

  function setList(key: ListFilter, values: string[]) { setLists(prev => ({ ...prev, [key]: values })) }

  const debouncedSearch = useDebounced(search.trim(), SEARCH_DEBOUNCE_MS)
  const debouncedReceiptNo = useDebounced(receiptNo.trim(), SEARCH_DEBOUNCE_MS)
  const debouncedCancelReason = useDebounced(cancelReason.trim(), SEARCH_DEBOUNCE_MS)

  // The cancelled reason, date and user filters only match cancelled
  // receipts, so they're offered (and sent) only with Status = Cancelled.
  const showCancelFilters = status === 'cancelled'

  const filters = useMemo<PaymentHistoryFilters>(() => ({
    searchTerm: debouncedSearch.length >= MIN_SEARCH_CHARS ? debouncedSearch : undefined,
    receiptNo: debouncedReceiptNo || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    programGuids: lists.programGuids,
    categories: lists.categories.map(Number),
    ledgerGuids: lists.ledgerGuids,
    intCurrencies: lists.intCurrencies.map(Number),
    payTypes: lists.payTypes.map(Number),
    isCancelled: status === 'cancelled' ? true : status === 'live' ? false : undefined,
    cancelReason: showCancelFilters ? debouncedCancelReason || undefined : undefined,
    cancelledFrom: showCancelFilters ? cancelledFrom || undefined : undefined,
    cancelledTo: showCancelFilters ? cancelledTo || undefined : undefined,
    cancelledByUserIds: showCancelFilters ? lists.cancelledByUserIds.map(Number) : [],
  }), [debouncedSearch, debouncedReceiptNo, fromDate, toDate, lists, status, showCancelFilters, debouncedCancelReason, cancelledFrom, cancelledTo])

  // Back to page 1 on any filter, search or page-size change: the page
  // belongs to one set of filters and reads as 1 as soon as they change.
  const pageKey = JSON.stringify([filters, pageSize])
  const [pageState, setPageState] = useState({ key: pageKey, page: 1 })
  const page = pageState.key === pageKey ? pageState.page : 1
  function setPage(p: number) { setPageState({ key: pageKey, page: p }) }

  const { data, isLoading, isFetching, isPlaceholderData, isError, error, filterOptions } = usePaymentHistoryList(filters, page, pageSize)
  // Typed text not sent yet (still debouncing), or a new search, filter or
  // page loading while the previous rows are kept — show the table's
  // loading state instead of the old rows, same as Room Management.
  const typingPending = (search.trim().length >= MIN_SEARCH_CHARS && search.trim() !== debouncedSearch)
    || receiptNo.trim() !== debouncedReceiptNo
    || (showCancelFilters && cancelReason.trim() !== debouncedCancelReason)
  const tableLoading = isLoading || typingPending || (isFetching && isPlaceholderData)
  const rows = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))

  // Programme options come from the academic program dropdown — the
  // register's own filter lists don't include programmes.
  const programsQuery = useProgramDropdown(undefined, openFilter === 'programGuids' || lists.programGuids.length > 0)
  const programOptions = (programsQuery.data ?? []).map(p => ({ value: p.programGuid, label: p.programCode ? `${p.programName} (${p.programCode})` : p.programName }))
  const categoryOptions = (filterOptions?.categories ?? []).map(c => ({ value: String(c.value), label: c.name }))
  const ledgerOptions = (filterOptions?.ledgers ?? []).map(l => ({ value: l.ledgerGuid, label: l.ledgerName }))
  const currencyOptions = (filterOptions?.currencies ?? []).map(c => ({ value: String(c.intCurrency), label: c.currencyCode || c.currencyName }))
  const payTypeOptions = (filterOptions?.payTypes ?? []).map(p => ({ value: String(p.value), label: p.name }))
  const cancelledByOptions = (filterOptions?.cancelledBy ?? []).map(u => ({ value: String(u.userId), label: u.userName ?? '—' }))

  const hasFilters = !!search.trim() || !!receiptNo.trim() || !!fromDate || !!toDate || !!status
    || Object.values(lists).some(v => v.length > 0)
  function clearFilters() {
    setSearch(''); setReceiptNo(''); setFromDate(''); setToDate(''); setStatus('')
    setCancelReason(''); setCancelledFrom(''); setCancelledTo(''); setLists(NO_LISTS)
  }
  function changeStatus(v: string) {
    setStatus(v)
    if (v !== 'cancelled') {
      setCancelReason(''); setCancelledFrom(''); setCancelledTo(''); setList('cancelledByUserIds', [])
    }
  }

  // Some kinds of payment can't match some filters, so they drop out: NCHE
  // and guild have no currency or method, and a fee type filter also leaves
  // out advance deposits.
  const hiddenKinds = lists.ledgerGuids.length > 0 ? 'Advance, NCHE and guild payments'
    : lists.intCurrencies.length > 0 || lists.payTypes.length > 0 ? 'NCHE and guild payments'
      : null
  const emptySubtitle = hiddenKinds
    ? `No transactions match. ${hiddenKinds} are left out by the Fee Type, Cur. or Method filters; clear them to see everything.`
    : 'No transactions match the active filters. Try adjusting or clearing them.'

  // The register's own 400s (bad page, page size or a reversed date range),
  // 403 and anything else are shown as the server sent them.
  const errorMessage = error instanceof Error && error.message ? error.message : 'Could not load the payment history.'

  // Edit (put-payment.md) — Tuition rows only (category 1).
  const [editEntry, setEditEntry] = useState<EditablePaymentTarget | null>(null)

  // Cancel permission check commented out for now (2026-11-27): /me/menu
  // doesn't send `cancel` on Payment Console / NCHE & Guild / Advanced
  // Payments yet, which hid the button on every row. Restore it, and the
  // canCancel condition on the button below, once the menu sends it.
  // const cancelPerms = useCancelPermissions()
  const cancelPayment = useCancelPayment()
  const [cancelTarget, setCancelTarget] = useState<{ category: CancellableCategory; guid: string; label: string } | null>(null)

  // Receipt PDF: tuition rows from the payment-console receipt, other rows
  // from the other-payment receipt (the row's paymentGuid is the
  // paymentOtherGuid). NCHE, guild and advance rows have no PDF.
  function hasReceiptPdf(r: PaymentHistoryListEntry) { return r.category === 1 || r.category === 2 }
  const [printingGuid, setPrintingGuid] = useState<string | null>(null)
  function printReceipt(r: PaymentHistoryListEntry) {
    if (printingGuid) return
    const load = r.category === 1 ? () => getPaymentReceiptPdf(r.paymentGuid) : () => getPaymentOtherReceiptPdf(r.paymentGuid)
    setPrintingGuid(r.paymentGuid)
    openPdfInNewTab(load, `Receipt_${r.receiptNo || r.paymentGuid}.pdf`)
      .catch(err => setResult({ ok: false, title: "Couldn't Open Receipt", msg: err instanceof Error && err.message ? err.message : 'Could not load the receipt.' }))
      .finally(() => setPrintingGuid(null))
  }

  // View student: rows carry studentNo but no applicationGuid, so find the
  // student with the payment-console search and open them in the console.
  // That search leaves out passed-out students.
  const [openingStudentNo, setOpeningStudentNo] = useState<string | null>(null)
  async function viewStudent(r: PaymentHistoryListEntry) {
    const studentNo = r.studentNo?.trim()
    if (!studentNo || openingStudentNo) return
    setOpeningStudentNo(studentNo)
    try {
      const { items } = await searchStudents(studentNo, 1, 20)
      const match = items.find(i => i.appRefNo?.trim().toLowerCase() === studentNo.toLowerCase()) ?? (items.length === 1 ? items[0] : null)
      if (!match) {
        setResult({ ok: false, title: "Couldn't Open Student", msg: `${studentNo} can't be opened in the Payment Console. The student may have passed out.` })
        return
      }
      const params = new URLSearchParams({ applicationGuid: match.applicationGuid, name: match.studentName || match.firstName || r.studentName || '' })
      if (match.studentGuid) params.set('studentGuid', match.studentGuid)
      router.push(`/finance/payment-console?${params.toString()}`)
    } catch (err) {
      setResult({ ok: false, title: "Couldn't Open Student", msg: studentLookupErrorMessage(err, 'search', 'Could not find the student.') })
    } finally {
      setOpeningStudentNo(null)
    }
  }

  function headerFilter(key: HeaderFilter, label: string, options: { value: string; label: string }[], loading = false) {
    return (
      <GuidColumnFilter
        label={label}
        options={options}
        isLoading={loading}
        isOpen={openFilter === key}
        activeFilter={lists[key]}
        onToggle={e => { e.stopPropagation(); setOpenFilter(o => (o === key ? null : key)) }}
        onSelect={vals => { setList(key, vals); setOpenFilter(null) }}
        onClear={() => { setList(key, []); setOpenFilter(null) }}
        onClose={() => setOpenFilter(null)}
      />
    )
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Payment History</div>
            <div className="pg-sub">Complete transaction ledger · Search and filters cover the whole register</div>
          </div>
        </div>

        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-list"></i></span> Transactions</div>
          </div>
          <div className="flex flex-wrap gap-2 mb-[14px]">
            <TableSearch
              className="w-72"
              placeholder="Student name, number, phone or email…"
              value={search}
              onChange={setSearch}
              minChars={Infinity}
              loading={typingPending}
            />
            <div className="w-40">
              <input
                className="ctrl"
                placeholder="Receipt #"
                value={receiptNo}
                onChange={e => setReceiptNo(e.target.value)}
                aria-label="Receipt number"
              />
            </div>
            <SearchSelect
              className="w-44"
              options={ledgerOptions}
              value={lists.ledgerGuids.length === 1 ? lists.ledgerGuids[0] : ''}
              onChange={v => setList('ledgerGuids', v ? [v] : [])}
              placeholder={lists.ledgerGuids.length > 1 ? `${lists.ledgerGuids.length} fee types` : 'All Fee Types'}
            />
            <MultiSelect
              className="w-40"
              options={categoryOptions}
              value={lists.categories}
              onChange={v => setList('categories', v)}
              placeholder="All categories"
            />
            <div className="w-36"><DatePicker value={fromDate} onChange={setFromDate} placeholder="From date" maxYmd={toDate || undefined} rangeMessage="From date must not be after To date" /></div>
            <div className="w-36"><DatePicker value={toDate} onChange={setToDate} placeholder="To date" minYmd={fromDate || undefined} rangeMessage="To date must not be before From date" /></div>
            <SearchSelect className="w-36" options={STATUS_OPTIONS} value={status} onChange={changeStatus} />
          </div>
          {showCancelFilters && (
            <div className="flex flex-wrap gap-2 mb-[14px]">
              <div className="w-56">
                <input
                  className="ctrl"
                  placeholder="Cancelled reason"
                  value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  aria-label="Cancelled reason"
                />
              </div>
              <div className="w-36"><DatePicker value={cancelledFrom} onChange={setCancelledFrom} placeholder="Cancelled from" maxYmd={cancelledTo || undefined} rangeMessage="Cancelled from must not be after Cancelled to" /></div>
              <div className="w-36"><DatePicker value={cancelledTo} onChange={setCancelledTo} placeholder="Cancelled to" minYmd={cancelledFrom || undefined} rangeMessage="Cancelled to must not be before Cancelled from" /></div>
              <MultiSelect
                className="w-48"
                options={cancelledByOptions}
                value={lists.cancelledByUserIds}
                onChange={v => setList('cancelledByUserIds', v)}
                placeholder="Cancelled by anyone"
              />
            </div>
          )}
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th>Receipt #</th><th>Date</th><th>Student No.</th><th>Student Name</th>
                  {headerFilter('programGuids', 'Programme', programOptions, programsQuery.isLoading)}
                  {headerFilter('ledgerGuids', 'Fee Type', ledgerOptions)}
                  <th>Paid</th>
                  {headerFilter('intCurrencies', 'Cur.', currencyOptions)}
                  <th>UGX Value</th><th>Rate</th>
                  {headerFilter('payTypes', 'Method', payTypeOptions)}
                </tr>
              </thead>
              <tbody>
                {tableLoading
                  ? <TableLoadingState colSpan={999} />
                  : isError
                    ? <EmptyState colSpan={999} title="Couldn't load transactions" subtitle={errorMessage} />
                    : rows.length === 0
                      ? <EmptyState colSpan={999} hasFilters={hasFilters} subtitle={hasFilters ? emptySubtitle : undefined} onClearFilters={clearFilters} />
                      : null}
                {!tableLoading && !isError && rows.map((r, i) => (
                  <tr key={`${r.paymentGuid}-${i}`}>
                    <td>
                      <ActionMenu>
                        {/* A cancelled receipt still prints, with a CANCELLED stamp. */}
                        {hasReceiptPdf(r) && (
                          <button className="btn btn-neu btn-sm" disabled={!!printingGuid} onClick={() => guard('print', () => printReceipt(r), 'receipts')}>
                            <i className="lni lni-printer"></i> {printingGuid === r.paymentGuid ? 'Loading…' : 'Print'}
                          </button>
                        )}
                        {r.studentNo && (
                          <button className="btn btn-neu btn-sm" disabled={!!openingStudentNo} onClick={() => viewStudent(r)}>
                            <i className="lni lni-user"></i> {openingStudentNo === r.studentNo ? 'Opening…' : 'View student'}
                          </button>
                        )}
                        {r.category === 1 && permissions.edit && (
                          <button
                            className="btn btn-neu btn-sm"
                            disabled={!!r.isCancelled}
                            onClick={() => setEditEntry({ paymentGuid: r.paymentGuid, amount: r.amount, payDate: r.payDate, payType: r.payType, label: r.receiptNo || '—' })}
                          >
                            <i className="lni lni-pencil-alt"></i> Edit
                          </button>
                        )}
                        {isCancellableCategory(r.category) /* && cancelPerms.canCancel(r.category) */ && !r.isCancelled && (
                          <button
                            className="btn btn-neu btn-sm"
                            onClick={() => setCancelTarget({
                              category: r.category as CancellableCategory,
                              guid: r.paymentGuid,
                              label: `${r.feeType || 'Payment'} · ${r.receiptNo || 'no receipt'} · ${fmtAmount(r.amount)} ${r.currencyCode || ''} · ${r.studentName || r.studentNo || '—'}`,
                            })}
                          >
                            <i className="lni lni-ban"></i> Cancel
                          </button>
                        )}
                      </ActionMenu>
                    </td>
                    {/* `||`, not `??` — NCHE/Guild rows can send receiptNo and
                        currencyCode empty, not just null. */}
                    <td className="text-blue font-bold font-mono">
                      {r.receiptNo || <span className="text-g400">—</span>}
                      {r.isCancelled && <div className="font-sans font-normal mt-1"><CancelledBadge row={r} /></div>}
                    </td>
                    <td className="text-muted">{formatDate(r.payDate)}</td>
                    <td className="font-mono text-blue">{r.studentNo || '—'}</td>
                    <td><strong>{r.studentName || '—'}</strong></td>
                    <td>{codeName(r.programCode, r.programName) || '—'}</td>
                    <td>{r.feeType ? <span className={`badge ${feeTypeBadge(r.category)}`}>{r.feeType}</span> : <span className="text-g400">—</span>}</td>
                    <td className="text-green font-bold">{fmtAmount(r.amount)}</td>
                    <td>{r.currencyCode ? <span className="badge badge-gold">{r.currencyCode}</span> : <span className="text-g400">—</span>}</td>
                    <td className="font-bold">{r.ugxValue != null ? fmtAmount(r.ugxValue) : <span className="text-g400">—</span>}</td>
                    <td className="text-g400" style={{ fontSize: 11 }}>{r.rate != null ? fmtAmount(r.rate) : '—'}</td>
                    <td>{r.payType ? <span className={`pill ${payTypePill(r.payType.value)}`}>{r.payType.name}</span> : <span className="text-g400">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <div className="flex items-center justify-end gap-2 mt-2">
            <SearchSelect className="w-32" options={PAGE_SIZE_OPTIONS} value={String(pageSize)} onChange={v => setPageSize(Number(v) || DEFAULT_PAGE_SIZE)} />
          </div>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="records" onPageChange={setPage} />
        </div>
      </div>
      <EditPaymentModal
        isOpen={!!editEntry}
        onClose={() => setEditEntry(null)}
        showToast={showToast}
        target={editEntry}
      />
      <CancelPaymentModal
        target={cancelTarget && { label: cancelTarget.label }}
        onClose={() => setCancelTarget(null)}
        showToast={showToast}
        isPending={cancelPayment.isPending}
        onConfirm={reason => cancelPayment.mutateAsync({ category: cancelTarget!.category, guid: cancelTarget!.guid, reason })}
      />
      <Toast toast={toast} />
      <ResultPopup result={result} onClose={() => setResult(null)} />
    </>
  )
}
