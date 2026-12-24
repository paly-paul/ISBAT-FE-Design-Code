'use client'
import { useEffect, useMemo, useState } from 'react'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { TableSearch } from '@/components/TableSearch'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { NewAdvanceDepositModal } from '@/components/modals/finance/NewAdvanceDepositModal'
import { usePaymentAdvances, PaymentAdvance } from '@/hooks/finance/usePayments'
import { PAY_TYPE_LABELS } from '@/hooks/finance/usePaymentConsole'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { formatDate } from '@/lib/date'
import { ActionMenu } from '@/components/ActionMenu'
import { CancelPaymentModal } from '@/components/modals/finance/CancelPaymentModal'
import { EditAdvanceDepositModal, EditableAdvanceDeposit } from '@/components/modals/finance/EditAdvanceDepositModal'
import { CancelledBadge } from '@/components/finance/CancelledBadge'
import { useCancelPayment, useCancelPermissions } from '@/hooks/finance/usePaymentCancel'
import { useCurrencyDropdownOptions } from '@/hooks/finance/useCurrencies'
import { useFinanceEnum } from '@/hooks/finance/useFinanceEnum'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the academic
// master pages' / payment-history's search boxes.
const MIN_SEARCH_CHARS = 2

function fmtAmount(n: number) {
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

// balance/amount is all GetPaymentAdvances actually tells us about a
// deposit's drawdown state — there's no "applied to X ledger" detail
// anywhere in this API (that would require per-drawdown records the
// backend doesn't expose), so this is a genuinely derived status, not a
// real ledger reference. The old mock's "Applied To: Tuition S1 ✓" style
// labels implied more than the API can actually say.
function depositStatus(balance: number, amount: number): { label: string; badge: string } {
  if (balance <= 0) return { label: 'Fully Drawn', badge: 'badge-green' }
  if (balance >= amount) return { label: 'Available', badge: 'badge-blue' }
  return { label: 'Partially Drawn', badge: 'badge-amber' }
}

type ColumnKey = 'currencyGuids' | 'payTypes' | 'drawStatuses'
const NO_COLUMN_FILTERS: Record<ColumnKey, string[]> = { currencyGuids: [], payTypes: [], drawStatuses: [] }
const DRAW_STATUS_LABELS: Record<number, string> = { 1: 'Available', 2: 'Partially Drawn', 3: 'Fully Drawn' }

export default function Page() {
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [showNewDeposit, setShowNewDeposit] = useState(false)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  // Cancel a deposit (post-advance-deposit-cancel.md). Needs
  // finance.advancedpayments.cancel.
  const cancelPerms = useCancelPermissions()
  const cancelPayment = useCancelPayment()
  const [cancelTarget, setCancelTarget] = useState<PaymentAdvance | null>(null)

  // Edit a deposit (put-advance-deposit.md). Not tied to a permission yet,
  // per request (2026-12-03) — shown on every deposit that isn't cancelled.
  const [editTarget, setEditTarget] = useState<EditableAdvanceDeposit | null>(null)

  // Column filters, sent to the list API so they cover every page. Options
  // load the first time a filter opens.
  const [columnFilters, setColumnFilters] = useState<Record<ColumnKey, string[]>>(NO_COLUMN_FILTERS)
  const [openFilter, setOpenFilter] = useState<ColumnKey | null>(null)
  const currenciesQuery = useCurrencyDropdownOptions(openFilter === 'currencyGuids')
  const payTypesQuery = useFinanceEnum('payment-types', openFilter === 'payTypes')
  const drawStatusesQuery = useFinanceEnum('advance-draw-statuses', openFilter === 'drawStatuses')
  const currencyOptions = (currenciesQuery.data ?? []).map(c => ({ value: c.currencyGuid, label: c.currencyCode ? `${c.currencyCode} — ${c.currencyName}` : c.currencyName }))
  const payTypeOptions = (payTypesQuery.data ?? []).map(t => ({ value: String(t.value), label: PAY_TYPE_LABELS[t.value] ?? t.name }))
  const drawStatusOptions = (drawStatusesQuery.data ?? []).map(d => ({ value: String(d.value), label: DRAW_STATUS_LABELS[d.value] ?? d.name }))
  const hasColumnFilter = Object.values(columnFilters).some(v => v.length > 0)

  function setColumnFilter(key: ColumnKey, vals: string[]) {
    setColumnFilters(prev => ({ ...prev, [key]: vals }))
    setPage(1)
    setOpenFilter(null)
  }

  function columnFilter(key: ColumnKey, label: string, options: { value: string; label: string }[], loading: boolean) {
    return (
      <GuidColumnFilter
        label={label}
        options={options}
        isLoading={loading}
        isOpen={openFilter === key}
        activeFilter={columnFilters[key]}
        onToggle={e => { e.stopPropagation(); setOpenFilter(o => (o === key ? null : key)) }}
        onSelect={vals => setColumnFilter(key, vals)}
        onClear={() => setColumnFilter(key, [])}
        onClose={() => setOpenFilter(null)}
      />
    )
  }

  // Server-side search, sent once typing pauses.
  const searchTerm = search.trim().length >= MIN_SEARCH_CHARS ? search.trim() : ''
  const [appliedSearch, setAppliedSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => { if (searchTerm !== appliedSearch) { setAppliedSearch(searchTerm); setPage(1) } }, 400)
    return () => clearTimeout(t)
  }, [searchTerm, appliedSearch])
  const searchPending = searchTerm !== appliedSearch

  function clearFilters() { setSearch(''); setAppliedSearch(''); setColumnFilters(NO_COLUMN_FILTERS); setPage(1) }

  const { data, isLoading, isError, error, refetch } = usePaymentAdvances(page, PAGE_SIZE, true, null, {
    currencyGuids: columnFilters.currencyGuids,
    payTypes: columnFilters.payTypes.map(Number),
    drawStatuses: columnFilters.drawStatuses.map(Number),
    search: appliedSearch,
  })
  const rows = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  function studentLabel(r: PaymentAdvance) {
    return { name: r.studentName || '—', ref: r.studentNum || '—' }
  }

  const searchMatches = useMemo(() => {
    if (!searchTerm || searchPending) return []
    return (data?.items ?? []).slice(0, 8).map(r => {
      const s = studentLabel(r)
      return { id: r.paymentAdvanceGuid, primary: s.name, secondary: `${s.ref} · ${r.advPaymentCode}` }
    })
  }, [data, searchTerm, searchPending])

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Advanced Payments &amp; Deposits</div>
            <div className="pg-sub">Pre-payment deposits · Lock favorable exchange rates · Offset against future ledgers</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.create && (
              <button className="btn btn-primary" onClick={() => setShowNewDeposit(true)}>
                <i className="lni lni-plus"></i> New Deposit
              </button>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-arrow-up-circle"></i></span> Active Deposit Accounts</div>
            <TableSearch
              className="w-56"
              placeholder="Search by name, student no, code or receipt…"
              value={search}
              onChange={setSearch}
              results={searchMatches}
              minChars={MIN_SEARCH_CHARS}
              loading={searchPending || isLoading}
            />
          </div>
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 48 }}><span className="sr-only">Actions</span></th>
                  {/* Left-aligned explicitly: globals.css centres the first
                      column for the usual Actions column. */}
                  <th style={{ textAlign: 'left' }}>Student</th><th>Deposit Code</th><th>Deposit Date</th>
                  <th>Deposited</th>
                  {columnFilter('currencyGuids', 'Cur.', currencyOptions, currenciesQuery.isLoading)}
                  {columnFilter('payTypes', 'Method', payTypeOptions, payTypesQuery.isLoading)}
                  {/* Base Value (baseCurrency/baseAmount) commented out, not
                      removed — a real live sample (10-row page) had
                      baseCurrency: null on 8 of 10 rows despite baseAmount
                      always being populated, so the currency label can't be
                      shown reliably; showing a bare number with no unit
                      would be worse than not showing the column. Re-enable
                      if the backend starts populating baseCurrency
                      consistently. */}
                  {/* <th>Base Value</th> */}
                  {/* Programme and Status columns removed per request
                      (2026-09-01) — status.label is still computed below (it
                      colors the Remaining cell). The draw-status filter sits
                      on Remaining, the column it describes. */}
                  {columnFilter('drawStatuses', 'Remaining', drawStatusOptions, drawStatusesQuery.isLoading)}
                  <th>Receipt #</th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? <TableLoadingState colSpan={999} />
                  : isError
                    ? <TableErrorState colSpan={999} title="Couldn't load deposits" error={error} onRetry={() => refetch()} />
                  : rows.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!appliedSearch || hasColumnFilter} onClearFilters={clearFilters} />
                    : null}
                {!isLoading && !isError && rows.map(r => {
                  const s = studentLabel(r)
                  const status = depositStatus(r.balance, r.amount)
                  return (
                    <tr key={r.paymentAdvanceGuid}>
                      <td>
                        {!r.isCancelled && (
                          <ActionMenu>
                            <button className="btn btn-neu btn-sm" onClick={() => setEditTarget({
                              paymentAdvanceGuid: r.paymentAdvanceGuid,
                              advPaymentCode: r.advPaymentCode,
                              amount: r.amount,
                              balance: r.balance,
                              baseAmount: r.baseAmount,
                              payType: r.payType,
                              payDate: r.payDate,
                              bankGuid: r.bank?.bankGuid ?? null,
                              bankName: r.bank?.bankName ?? null,
                              remarks: r.remarks,
                              currencyCode: r.currency?.currencyCode ?? null,
                              studentLabel: `${s.name} · ${s.ref}`,
                            })}>
                              <i className="lni lni-pencil-alt"></i> Edit
                            </button>
                            {cancelPerms.advance && (
                              <button className="btn btn-neu btn-sm" onClick={() => setCancelTarget(r)}>
                                <i className="lni lni-ban"></i> Cancel
                              </button>
                            )}
                          </ActionMenu>
                        )}
                      </td>
                      <td style={{ textAlign: 'left' }}>
                        <strong>{s.name}</strong>
                        <div className="font-mono text-blue" style={{ fontSize: 11 }}>{s.ref}</div>
                        {r.isCancelled && <div className="mt-1"><CancelledBadge row={r} /></div>}
                      </td>
                      <td className="font-mono text-blue" style={{ fontSize: 12 }}>{r.advPaymentCode}</td>
                      <td>{formatDate(r.payDate)}</td>
                      <td className="font-bold">{fmtAmount(r.amount)}</td>
                      <td><span className="badge badge-gold">{r.currency?.currencyCode ?? '—'}</span></td>
                      <td>{PAY_TYPE_LABELS[r.payType] ?? `Type ${r.payType}`}</td>
                      {/* <td className="font-bold">{r.baseCurrency?.currencyCode ?? ''} {fmtAmount(r.baseAmount)}</td> */}
                      {/* balance is NOT in the deposit's own `currency` despite
                          get-payment-advances.md's wording ("what is still
                          undrawn") reading as if it were — confirmed on a
                          real live row: amount 46 (USD), balance 165600, a
                          ~3600x jump that only makes sense as a UGX (base
                          currency) figure, not $165,600 undrawn from a $46
                          deposit. So this is shown unitless rather than
                          mislabeled with r.currency.currencyCode (which
                          would have been actively wrong here) — baseCurrency
                          would be the correct label but is unreliable (see
                          the commented Base Value column above). */}
                      <td className={`font-bold ${status.label === 'Fully Drawn' ? 'text-muted' : 'text-amber'}`}>
                        {status.label === 'Fully Drawn' ? '—' : fmtAmount(r.balance)}
                      </td>
                      <td className="font-mono text-blue">{r.receipt ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="deposit accounts" onPageChange={setPage} />
        </div>
      </div>
      <NewAdvanceDepositModal isOpen={showNewDeposit} onClose={() => setShowNewDeposit(false)} showToast={showToast} />
      <EditAdvanceDepositModal isOpen={!!editTarget} onClose={() => setEditTarget(null)} showToast={showToast} target={editTarget} />
      <CancelPaymentModal
        target={cancelTarget && {
          label: `Advance deposit ${cancelTarget.advPaymentCode} · ${cancelTarget.receipt ?? 'no receipt'} · ${fmtAmount(cancelTarget.amount)} ${cancelTarget.currency?.currencyCode ?? ''} · ${studentLabel(cancelTarget).name}`,
        }}
        onClose={() => setCancelTarget(null)}
        showToast={showToast}
        isPending={cancelPayment.isPending}
        onConfirm={reason => cancelPayment.mutateAsync({ category: 5, guid: cancelTarget!.paymentAdvanceGuid, reason })}
      />
      <Toast toast={toast} />
    </>
  )
}
