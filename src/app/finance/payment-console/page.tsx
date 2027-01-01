'use client'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { StudentAvatar } from '@/components/StudentAvatar'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { Pagination } from '@/components/Pagination'
import { PaymentSuccessModal } from '@/components/modals/finance/PaymentSuccessModal'
import { FailurePopup } from '@/components/modals/shared/FailurePopup'
import { FieldError } from '@/components/FieldError'
import { UpcomingSemestersModal } from '@/components/modals/finance/UpcomingSemestersModal'
import { SemesterPaymentsModal } from '@/components/modals/finance/SemesterPaymentsModal'
import { ViewPaymentModal } from '@/components/modals/finance/ViewPaymentModal'
import { ViewOtherPaymentReceiptModal } from '@/components/modals/finance/ViewOtherPaymentReceiptModal'
import { getPaymentOtherReceiptPdf, OVERDUE_ITEMS_UNAVAILABLE, type OtherReceiptRef, type PaymentOtherDto } from '@/lib/api/finance/paymentOthers'
import { EditPaymentModal, EditablePaymentTarget } from '@/components/modals/finance/EditPaymentModal'
import { EditPaymentOtherModal, EditablePaymentOtherTarget } from '@/components/modals/finance/EditPaymentOtherModal'
import { CancelPaymentModal } from '@/components/modals/finance/CancelPaymentModal'
import { CancelledBadge } from '@/components/finance/CancelledBadge'
import { useCancelAdvanceAdjustment, useCancelPayment, useCancelPermissions } from '@/hooks/finance/usePaymentCancel'
import DatePicker from '@/components/DatePicker'
import { SearchSelect } from '@/components/SearchSelect'
import { ProcBankSearchSelect } from '@/components/ProcBankSearchSelect'
import { useReceiptBookDropdown } from '@/hooks/finance/useReceiptBooks'
import { useCurrenciesDropdown } from '@/hooks/finance/useCurrencies'
import { getDefaultFinanceCurrencyGuid } from '@/hooks/finance/useFinanceCurrencies'
import { useExchangeRatesByDate, useCreateExchangeRate, ExchangeRate } from '@/hooks/finance/useExchangeRates'
import { TodayExchangeRateModal } from '@/components/modals/finance/TodayExchangeRateModal'
import { RatesAlreadySetNote } from '@/components/finance/RatesAlreadySetNote'
import { useAdvanceStatusByPayment } from '@/hooks/finance/usePayments'
import {
  useAdvanceDeposits,
  useAdvanceBalance,
  useAdjustmentsByAdvance,
  useAdjustmentLedgerBreakdown,
  useCreateAdjustment,
  AdvanceDepositSummary,
} from '@/hooks/finance/useAdvancePayment'
import { useSemestersForProgram } from '@/hooks/academic/useSemesters'
import { useProgramFeeStructures } from '@/hooks/academic/useProgramFeeStructure'
import {
  useSearchStudentsInfinite,
  useStudentProfile,
  useCurrentSemesterPayable,
  useExchangeRateCheck,
  useAllOutstandingLedgers,
  useLedgerOthers,
  usePaymentHistory,
  usePayableLedgers,
  useCreatePayment,
  useCreatePaymentOther,
  PAYMENT_CATEGORY_LABELS,
  PAY_TYPE_LABELS,
  PAY_TYPE_TO_RECEIPT_CATEGORY,
  AllOutstandingItem,
  CurrentSemesterPayableTotal,
  MissingExchangeRateCurrency,
  PaymentHistoryEntry,
} from '@/hooks/finance/usePaymentConsole'
import { useGrievanceFee, usePaymentOthersList, usePenaltyFee, useResitFee, type PenaltyKind, type PenaltyOverdueItem, type ResitFee, type ResitFeeSemester } from '@/hooks/finance/usePaymentOthers'
import { EARLIEST_PAYMENT_YMD, PAY_DATE_RANGE_MESSAGE, findGrievanceLedger, findPenaltyLedger, getPaymentReceiptPdf, isPayDateError, studentLookupErrorMessage, isResitLedger, isSelfPaidStudent, refugeeLabel, sponsorCategoryLabel } from '@/lib/api/finance/paymentConsole'
import { downloadBlob } from '@/lib/downloadBlob'
import { formatDate, formatDateTime } from '@/lib/date'
import { formatTotalAmount } from '@/lib/api/finance/totalPaid'
import { AuthError } from '@/lib/api/client'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { stripLeadingZeros } from '@/lib/errorMessages'
import { semesterLabel } from '@/lib/semesterLabel'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useActionGuard } from '@/hooks/users/useActionGuard'

// Real "what's owed" table for the Other Payment tab, sourced from GET
// .../outstanding-all (get-all-outstanding-ledgers.md) filtered to
// category 2 client-side. That doc documents ledgerGuid/semesterName/
// currency as null on NCHE/Guild rows specifically (not ledger-based) —
// this page no longer renders those categories, but the same fields
// aren't confirmed non-null for Other either, so the defensive '—'
// fallbacks stay.
function OutstandingCategoryTable({ items, isLoading, isError }: { items: AllOutstandingItem[]; isLoading: boolean; isError: boolean }) {
  if (isLoading) return <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading outstanding balance…</div>
  if (isError) return <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> Couldn&apos;t load the outstanding balance.</div>
  // No "Fully settled" empty state here (removed per request, 2026-09-04)
  // — Other Payment's own Payment Detail form always renders right below
  // this regardless of whether there's anything outstanding, so an empty
  // items list just renders nothing above it instead of a redundant
  // checkmark block.
  if (items.length === 0) return null
  const total = items.reduce((sum, it) => sum + it.outstanding, 0)
  return (
    <>
      {/* Itemized card rows (.pc-ledger-item), same treatment as Step 2's
          own tuition ledger list — matches the reference "Completing
          Registration" panel's layout instead of a Description/Semester/
          Outstanding table. */}
      {items.map((it, i) => (
        <div className="pc-ledger-item" key={`${it.ledgerGuid ?? it.description}-${i}`}>
          <span className="pc-ledger-icon"><i className="lni lni-wallet"></i></span>
          <div className="flex-1 min-w-0">
            <div className="pc-ledger-name truncate">{it.description}</div>
            {it.semesterName && <div className="pc-ledger-sub">{semesterLabel(it.semesterName)}</div>}
          </div>
          <span className="flex items-baseline gap-1.5 justify-end shrink-0">
            {it.currencyCode && <span className="text-g400 font-semibold" style={{ fontSize: 11 }}>{it.currencyCode}</span>}
            <span className="font-bold text-amber">{fmtAmt(it.outstanding)}</span>
          </span>
        </div>
      ))}
      <div className="pc-total-due">
        <span className="text-muted" style={{ fontSize: 12 }}>Total Outstanding</span>
        <span className="font-bold text-amber" style={{ fontSize: 15 }}>{fmtAmt(total)}</span>
      </div>
    </>
  )
}

// Outstanding/total figures (Outstanding Balance, Total Outstanding, Total
// Due) always render with exactly 2 decimal places, matching how these
// amounts are quoted elsewhere in Finance — plain toLocaleString() would
// drop the decimals entirely for a whole-number amount (e.g. "500" instead
// of "500.00"), which reads as imprecise next to a currency figure.
function fmtAmt(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// The units behind the locked resit amount (get-resit-fee.md): grouped by
// semester, each semester showing its capped amount. Unit amounts are before
// the cap, so they're never summed here; the total is the API's amount, which
// always equals the sum of the semester amounts. "Applied to resit", not
// "scheduled": these units have no exam date yet.
const RESIT_FEE_TYPE: Record<string, { label: string; badge: string; title: string }> = {
  UE: { label: 'Resit exam', badge: 'badge-blue', title: 'University exam resit (a unit applied for both is charged as UE)' },
  IA: { label: 'Coursework', badge: 'badge-purple', title: 'Coursework (IA) resit only' },
}

function ResitUnitsBreakdown({ fee, isLoading }: { fee: ResitFee | undefined; isLoading: boolean }) {
  if (isLoading || !fee) return <div className="text-g400 text-center" style={{ padding: 12, fontSize: 12.5 }}>Loading resit units…</div>
  if (fee.amount === 0 && fee.units.length === 0) {
    return (
      <div className="pc-ledger-item">
        <span className="pc-ledger-icon"><i className="lni lni-checkmark-circle"></i></span>
        <div className="flex-1 min-w-0">
          <div className="pc-ledger-name">No resit exams to pay</div>
          <div className="pc-ledger-sub">Nothing applied to resit is unpaid for this student.</div>
        </div>
      </div>
    )
  }
  // Semesters in the API's order; a unit whose semester isn't listed (or is
  // null and unlisted) goes in a trailing "Semester not resolved" group.
  const listed = new Set(fee.semesters.map(s => s.semesterGuid))
  const groups = fee.semesters.map(s => ({ key: s.semesterGuid ?? 'none', name: s.semesterName || 'Semester not resolved', semester: s as ResitFeeSemester | null, units: fee.units.filter(u => u.semesterGuid === s.semesterGuid) }))
  const orphans = fee.units.filter(u => !listed.has(u.semesterGuid))
  if (orphans.length) groups.push({ key: 'orphans', name: 'Semester not resolved', semester: null, units: orphans })

  return (
    <div className="flex flex-col gap-2" aria-label="Resit units included in the resit fee">
      <div className="pc-ledger-sub" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em' }}>
        Resit units applied for · {fee.units.length} {fee.units.length === 1 ? 'unit' : 'units'}
      </div>
      {groups.map(g => {
        const capped = !!g.semester && g.semester.subtotal > g.semester.amount
        return (
          <div key={g.key} style={{ border: '1.5px solid var(--g200)', borderRadius: 'var(--rsm)', overflow: 'hidden' }}>
            <div className="flex items-center gap-2" style={{ padding: '8px 12px', background: 'var(--surface)', borderBottom: '1px solid var(--g200)' }}>
              <span className="font-semibold text-g800 flex-1 min-w-0 truncate" style={{ fontSize: 13 }}>{semesterLabel(g.name)}</span>
              {g.semester && (
                <span className="flex items-baseline gap-1.5 shrink-0">
                  <span className="text-g400 font-semibold" style={{ fontSize: 11 }}>UGX</span>
                  <span className="font-bold text-amber">{fmtAmt(g.semester.amount)}</span>
                </span>
              )}
            </div>
            {capped && (
              <div style={{ padding: '6px 12px', fontSize: 'var(--fs-xs)', color: 'var(--g600)', background: 'var(--amber-bg)', borderBottom: '1px solid var(--amber-bd)' }}>
                <i className="lni lni-information" aria-hidden="true"></i> Units add up to UGX {fmtAmt(g.semester!.subtotal)}; this semester is capped at UGX {fmtAmt(g.semester!.amount)}.
              </div>
            )}
            {g.units.map((u, idx) => {
              const t = RESIT_FEE_TYPE[u.feeType] ?? { label: u.feeType, badge: 'badge-grey', title: u.feeType }
              return (
                <div key={`${u.courseUnitGuid}-${u.feeType}-${idx}`} className="flex items-center gap-3" style={{ padding: '8px 12px', borderTop: '1px solid var(--g100)' }}>
                  <div className="flex-1 min-w-0">
                    <div className="truncate text-g900" style={{ fontSize: 13, fontWeight: 500 }} title={u.unitName}>{u.unitName}</div>
                    <div className="font-mono text-g500" style={{ fontSize: 11.5 }}>{u.unitCode}</div>
                  </div>
                  <span className={`badge ${t.badge} shrink-0`} title={t.title}>{t.label}</span>
                  <span className="tabular-nums text-g700 shrink-0" style={{ fontSize: 13, minWidth: 90, textAlign: 'right' }}
                    title={capped ? 'Unit fee before the semester cap' : undefined}>{fmtAmt(u.amount)}</span>
                </div>
              )
            })}
          </div>
        )
      })}
      <div className="pc-total-due">
        <span className="text-muted" style={{ fontSize: 12 }}>Resit fee (UGX)</span>
        <span className="font-bold text-amber" style={{ fontSize: 15 }}>{fmtAmt(fee.amount)}</span>
      </div>
    </div>
  )
}

// The penalty preview's overdueItems (get-penalty-fee.md): the student's
// class tests or coursework past their end time and not submitted, in the
// current semester. Shown in the server's order (end date, then unit name)
// with nothing counted, filtered or re-sorted here.
function PenaltyOverdueItems({ kind, items, isLoading }: { kind: PenaltyKind; items: PenaltyOverdueItem[] | undefined; isLoading: boolean }) {
  const title = kind === 'ClassTest' ? 'Overdue class tests' : 'Overdue coursework'
  if (isLoading || !items) return <div className="text-g400 text-center" style={{ padding: 12, fontSize: 12.5 }}>Loading overdue items…</div>
  return (
    <div className="flex flex-col gap-2" aria-label={title}>
      <div className="pc-ledger-sub" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em' }}>{title}</div>
      <div style={{ border: '1.5px solid var(--g200)', borderRadius: 'var(--rsm)', overflow: 'hidden' }}>
        {items.length === 0 ? (
          <div className="text-g500" style={{ padding: '10px 12px', fontSize: 13 }}>No overdue items</div>
        ) : items.map((it, i) => (
          <div key={`${it.courseUnitGuid}-${it.courseworkNumber ?? 'ct'}-${i}`} className="flex items-center gap-3" style={{ padding: '8px 12px', borderTop: i ? '1px solid var(--g100)' : undefined }}>
            <div className="flex-1 min-w-0">
              <div className="truncate text-g900" style={{ fontSize: 13, fontWeight: 500 }} title={it.unitName}>{it.unitName}</div>
              <div className="text-g500" style={{ fontSize: 11.5 }}>
                <span className="font-mono">{it.unitCode}</span> · {it.semesterName}
              </div>
            </div>
            {kind === 'Coursework' && it.courseworkNumber != null && (
              <span className="badge badge-purple shrink-0">Coursework {it.courseworkNumber}</span>
            )}
            <span className="tabular-nums text-g700 shrink-0" style={{ fontSize: 12, textAlign: 'right' }}>
              {formatDateTime(it.scheduledStartDateTime)} – {formatDateTime(it.scheduledEndDateTime)}
            </span>
            {it.isExempt && <span className="badge badge-green shrink-0">Exempt</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

// Icons for Record Payment's method choice, keyed like PAY_TYPE_LABELS.
const PAY_TYPE_ICONS: Record<number, string> = {
  1: 'lni-coin',
  2: 'lni-pencil-alt',
  3: 'lni-apartment',
  4: 'lni-files',
  5: 'lni-world',
}

// Stable reference for todayRates' "no data yet" case — `data = []` as a
// destructuring default creates a NEW array literal every render while
// `data` is undefined (loading, or between an invalidation and its refetch
// resolving), not just once per actual fetch. That new reference fed
// straight into the rateBarInputs effect's dependency array below, so the
// effect fired every render, called setRateBarInputs, triggered a
// re-render, got a new [] again, and looped forever ("Maximum update depth
// exceeded", confirmed live) — same bug, same fix as exchange-rates/
// page.tsx's own EMPTY_RATES. A module-level constant has one identity for
// the app's whole lifetime.
const EMPTY_RATES: ExchangeRate[] = []

function applicantName(a: { firstName: string | null; lastName: string | null }) {
  return `${a.firstName ?? ''}${a.lastName ? ` ${a.lastName}` : ''}`.trim() || '—'
}

// Search results come from FinanceStudentSearchDto (PaymentConsoleStudentSearch.bru)
// now, which has no lastName — it carries a pre-combined studentName instead,
// falling back to firstName alone for an application that isn't a student yet.
function searchResultName(a: { studentName: string | null; firstName: string | null }) {
  return a.studentName || a.firstName || '—'
}

function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '—'
}

function todayYmd() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

interface ReceiptData {
  paymentGuid: string; ref: string; code: string; name: string; refNo: string; prog: string; method: string
  // Display strings, all "UGX 1,234.00". allocated = amount − balance (what
  // went to ledgers); balance = PaymentResultDto.balance, the part of this
  // payment left over (recorded as an advance), never the student's total owed.
  date: string; amount: string; allocated: string; balance: string; hasLeftover: boolean
  advanceMessage: string | null; reRegistrationWarning: string | null
}

// Other Payment's receipt card — same layout as the tuition one above. The
// page POSTs each ledger row separately (its own choice — the API accepts
// several `lines` in one call), so a card can hold several payments, each
// with its own receipt number and code.
interface OtherReceiptLine {
  paymentOtherGuid: string; paymentCode: string; receipt: string | null
  ledgerName: string; amount: string // display string, "UGX 1,558"
}
interface OtherReceiptData {
  name: string; refNo: string; prog: string; method: string; source: string | null; date: string
  total: string; lines: OtherReceiptLine[]
}

function fmtMoney(code: string, n: number) {
  return `${code} ${fmtAmt(n)}`.trim()
}

// Fee-category tab (flow doc: "This page covers the tuition tab only.
// Other fee categories (other/NCHE/guild)... live on their own tabs/pages
// and are not documented here.") — 'tuition' is wired to real endpoints,
// 'other' stays a UI-first mock. NCHE and Guild were here too at one
// point (also mocked, then wired to their own real POST endpoints) but
// are dropped as of this page — they're getting dedicated pages of their
// own instead, so there's no reason to keep their now-unused state/JSX
// around as dead weight. Recoverable from git history if that plan
// changes.
type PayCategory = 'tuition' | 'other'

// Gate for the Allocation Preview card — commented out (not removed) per
// request. Typed `: boolean` rather than left as the bare literal `false`:
// `{false && (...)}` makes TypeScript's control-flow analysis treat that
// whole branch as statically unreachable, which disables narrowing inside
// it (payableLedgers/previewError go back to their raw nullable types even
// after the isPreviewError/!payableLedgers checks that would normally
// narrow them) — surfacing spurious "possibly undefined/null" errors on
// code that's otherwise unchanged. Widening the type to `boolean` keeps
// the branch reachable as far as the checker is concerned, so normal
// narrowing applies, while still always evaluating to false at runtime.
const SHOW_ALLOCATION_PREVIEW: boolean = false

// Gate for Other Payment's own "Paid Fee Details" log — commented out (not
// removed) per request, now that the left column's Payment History card
// calls the dedicated get-payment-others.md list while the Other Payment tab
// is active (usePaymentOthersList below), making this second list redundant.
const SHOW_OTHER_PAID_FEE_DETAILS: boolean = false

// Tuition's own Payment History (left column) is fetched whole per
// application — not server-paginated (usePaymentHistory takes no
// page/pageSize) — so this pages it client-side instead, same Pagination
// component the rest of the app's server-paginated lists use. The Other
// Payment tab's own history (usePaymentOthersList) is genuinely
// server-paginated, so it uses this same page size but its own page state
// and Pagination instance further down — the two histories come from
// different endpoints and can't share one paging cursor.
const HISTORY_PAGE_SIZE = 10

// Student search needs at least this many characters (empty = browse all) —
// the backend errors on shorter terms.
const MIN_SEARCH_CHARS = 3

export default function PaymentConsolePage() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  const guard = useActionGuard(showToast)

  // Step 8 — server-rendered receipt PDF: tuition by default, or an other
  // payment's receipt when `fetchPdf` is getPaymentOtherReceiptPdf. The tab is
  // opened synchronously on click, before the fetch, because popup blockers
  // drop a window.open that happens after an await; the PDF is loaded into
  // it once it arrives. If the popup was blocked anyway, it downloads
  // instead. On a 404 ("Payment not found." etc.) the blank tab is closed
  // and the server's message shown.
  const [printingGuid, setPrintingGuid] = useState<string | null>(null)
  async function printReceipt(paymentGuid: string, fallbackName: string, fetchPdf = getPaymentReceiptPdf) {
    if (printingGuid) return
    const tab = window.open('', '_blank')
    setPrintingGuid(paymentGuid)
    try {
      const { blob, filename } = await fetchPdf(paymentGuid)
      const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' })
      if (tab && !tab.closed) {
        // Not revoked — the tab needs the blob URL for as long as it's open.
        tab.location.href = URL.createObjectURL(pdf)
      } else {
        downloadBlob(pdf, filename ?? `Receipt_${fallbackName}.pdf`)
      }
    } catch (err) {
      tab?.close()
      showToast(err instanceof Error && err.message ? err.message : 'Could not load the receipt.', 'error')
    } finally {
      setPrintingGuid(null)
    }
  }

  // Success confirmation for every payment category's submit (Tuition/
  // Other; NCHE/Guild before they were dropped from this page) — replaces
  // the plain success toast; errors still use showToast (see each submit
  // handler's own onError). null when closed.
  // A refused save (tuition, other payment, apply advance) — shared failure popup.
  const [failure, setFailure] = useState<{ title: string; msg: string } | null>(null)
  // Inline field checks for the Other Payment and Apply Advance forms
  // (tuition has its own payErrors).
  const [otherErrors, setOtherErrors] = useState<Record<string, string>>({})
  const [adjErrors, setAdjErrors] = useState<Record<string, string>>({})
  function clearOtherError(field: string) { setOtherErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev)) }
  const [successModal, setSuccessModal] = useState<{ title: string; rows: [string, string][]; notices?: string[]; otherReceipts?: OtherReceiptRef[] } | null>(null)

  const { data: receiptBookOptions = [] } = useReceiptBookDropdown()
  const activeReceiptBooks = receiptBookOptions.filter(r => r.isActive)
  // The dropdown returns isDefault as a boolean and may omit currencyGuid;
  // the rest of Payment Console expects the full FinanceCurrency shape.
  const { data: currencyDropdownItems = [] } = useCurrenciesDropdown()
  const currencies = useMemo(
    () => currencyDropdownItems.flatMap(c => c.currencyGuid
      ? [{ currencyGuid: c.currencyGuid, currencyCode: c.currencyCode, currencyName: c.currencyName, isDefault: c.isDefault ? 1 : 0 }]
      : []),
    [currencyDropdownItems],
  )

  // Exchange Rate bar now lives behind the header's "Exchange Rates"
  // toggle instead of always showing — collapsed by default so the page
  // opens straight to Student Search per the redesign.
  const [showExchangeRates, setShowExchangeRates] = useState(false)

  const [search, setSearch] = useState('')
  const [committedSearch, setCommittedSearch] = useState('')
  // Drives the results dropdown's visibility, separately from whether it
  // has matches — clicking into the box shows it (listing everything if
  // the box is still empty; PaymentConsoleStudentSearch.bru: searchTerm is
  // optional, omit to browse all), clicking away or picking a result
  // hides it again. searchBoxRef scopes the click-outside check to the
  // search field + dropdown, same pattern as ActionMenu.tsx's trigger/
  // dropdown refs.
  const [searchFocused, setSearchFocused] = useState(false)
  const searchBoxRef = useRef<HTMLDivElement>(null)
  // Scroll target for the full-width student card (see its own ref below) —
  // that card renders below the fold on a shorter viewport once a student
  // is picked, so selectStudent() scrolls it into view instead of leaving
  // the cashier to notice and scroll manually. See the effect right after
  // selectStudent.
  const mainAreaRef = useRef<HTMLDivElement>(null)
  const [selectedApplicationGuid, setSelectedApplicationGuid] = useState<string | null>(null)
  // studentGuid straight off the search hit (PaymentConsoleStudentSearch.bru
  // returns it directly) — passed into useStudentProfile below so the first
  // profile fetch already resolves full student fields instead of falling
  // back to application-only ones. Distinct from the `studentGuid` derived
  // from the loaded profile further down, which stays the source of truth
  // for every query after the profile has actually loaded.
  const [selectedStudentGuidHint, setSelectedStudentGuidHint] = useState<string | null>(null)

  // Fee-category menu, Column 1 (sketch: a stacked list, not a tab bar).
  // Resets to 'tuition' on every new student pick, same as the rest of the
  // payment form (selectStudent's resetPaymentForm call).
  const [activePayTab, setActivePayTab] = useState<PayCategory>('tuition')

  // Semester Payment tab mode toggle — 'payment' is the regular tuition
  // payment form (existing, below); 'adjustment' swaps in Payment Console
  // Adjustments' own "Apply Advance" fields/functionality, moved here
  // 2026-09-08 (that standalone page is retired — see its own git history
  // for the original). Both modes share the same Outstanding Balance ledger
  // table above the toggle; only the Payment Detail section below it swaps.
  // Resets to 'payment' on every new student pick, same as activePayTab.
  const [tuitionMode, setTuitionMode] = useState<'payment' | 'adjustment'>('payment')

  // Other Payment tab — same UI-first mock treatment NCHE/Guild had before
  // they were dropped from this page (they'll get their own pages later),
  // laid out after the matching legacy reference screen
  // (frmTrnPaymentOther.aspx). No per-semester Paid/Due grid here (that
  // screen's own header fields — Student/Programme/Semester — are already
  // covered by the Student Profile Details bar above the 3-column body, so
  // they aren't repeated); this tab is closer to a flat payment log keyed
  // by a ledger picker rather than a semester, now wired to the real
  // post-payment-other.md submit (ledgerOthersGuid sourced from
  // getLedgerOthers()). Receipt Book/Bank fields mirror Tuition's own
  // (narrowed by payType via PAY_TYPE_TO_RECEIPT_CATEGORY, bank only when
  // the payment method isn't cash) since the real endpoint needs
  // receiptBookGuid/procBankGuid, not the free-text "Bank Account" field the
  // old mock form had.
  //
  // otherIsAdvance mirrors the legacy form's "Advance Payment" checkbox —
  // now wired for real (2026-09-01) via get-advance-deposits.md's
  // per-application list (useAdvanceDeposits, same hook Payment Console
  // Adjustments' own Apply Advance dropdown uses — switched 2026-09-08 from
  // the studentGuid-scoped get-payment-advances.md list). Checking the box
  // reveals an inline deposit-picker table below it (see the "Advance
  // Payment" block further down) rather than opening a popup — selecting a
  // row there sets selectedAdvance (see selectAdvanceDeposit below), and
  // unchecking clears both. No separate "Advance Payment Date" field any
  // more — the picker table's own Deposit Date column already shows when
  // the selected deposit was originally paid in; otherPayDate is the one
  // date that actually reaches CreatePaymentOther (when this draw-down
  // happens).
  const [otherPayments, setOtherPayments] = useState<{ id: string; code: string; receiptNo: string | null; payDate: string; ledgerName: string; amount: string; currencyCode: string }[]>([])
  // Multi-row Ledger/Ledger Amount table (2026-09-10, per request) — replaces
  // the old single Ledger + "Amount to Apply" pair. CreatePaymentOther itself
  // still only ever accepts one ledgerOthersGuid + one amount per call (see
  // PaymentOtherInput's own comment — no batch/array support on the real
  // endpoint), so this is purely a staging table: otherSaveEntry() below
  // loops it and fires one real payment call per row with a valid ledger +
  // amount, sharing the rest of the form's fields (currency/date/receipt
  // book/bank/remarks) across every call. Starts with one blank row, same
  // "at least one entry" convention as calendarEntries on the Intake form.
  interface OtherLedgerRow { id: number; ledgerOthersGuid: string; amount: string }
  const [otherLedgerRows, setOtherLedgerRows] = useState<OtherLedgerRow[]>([{ id: 1, ledgerOthersGuid: '', amount: '' }])
  const nextOtherRowIdRef = useRef(2)
  function addOtherLedgerRow() {
    setOtherLedgerRows(prev => [...prev, { id: nextOtherRowIdRef.current++, ledgerOthersGuid: '', amount: '' }])
  }
  function removeOtherLedgerRow(id: number) {
    setOtherLedgerRows(prev => prev.length <= 1 ? prev : prev.filter(r => r.id !== id))
  }
  function updateOtherLedgerRow(id: number, field: 'ledgerOthersGuid' | 'amount', value: string) {
    setOtherLedgerRows(prev => prev.map(r => {
      if (r.id !== id) return r
      if (field === 'amount') return { ...r, amount: value.replace(/[^0-9.]/g, '') }
      // Switching onto or off the resit ledger clears the amount — onto it,
      // the resit-fee effect below fills it in; off it, the locked fee
      // shouldn't carry over to a ledger the cashier types into.
      const touchesResit = r.ledgerOthersGuid === resitLedgerGuid || value === resitLedgerGuid
      // Grievance: onto it, default to one unit's fee (editable); off it,
      // clear that default, same as resit.
      const ontoGrievance = !!grievanceLedgerGuid && value === grievanceLedgerGuid
      const offGrievance = !!grievanceLedgerGuid && r.ledgerOthersGuid === grievanceLedgerGuid && !ontoGrievance
      grievanceDefaultPendingRef.current.delete(r.id)
      if (ontoGrievance) {
        if (grievanceUnitFee) return { ...r, ledgerOthersGuid: value, amount: String(grievanceUnitFee) }
        grievanceDefaultPendingRef.current.add(r.id) // filled once the fee loads
        return { ...r, ledgerOthersGuid: value, amount: '' }
      }
      // Penalty: onto it, prefill the preview's totalAmount (editable; 0
      // leaves it empty); off it, clear that suggestion, same as grievance.
      const ontoPenalty = penaltyFor(value)
      const offPenalty = !ontoPenalty && !!penaltyFor(r.ledgerOthersGuid)
      penaltyDefaultPendingRef.current.delete(r.id)
      if (ontoPenalty) {
        const total = ontoPenalty.query.data?.totalAmount
        if (total !== undefined) return { ...r, ledgerOthersGuid: value, amount: total > 0 ? String(total) : '' }
        penaltyDefaultPendingRef.current.set(r.id, value) // filled once the preview loads
        return { ...r, ledgerOthersGuid: value, amount: '' }
      }
      return { ...r, ledgerOthersGuid: value, amount: touchesResit || offGrievance || offPenalty ? '' : r.amount }
    }))
    setGrievanceRowError(null)
    setPenaltyRowError(null)
  }
  // Sum of every row's amount, in the one shared Currency picked below —
  // drives both the Total row under the table and the "Amount to Collect"
  // summary strip (this replaced the old single free-typed Amount field, so
  // there's no separate figure to keep in sync with it any more).
  const otherLedgerRowsTotal = otherLedgerRows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0)
  // Guards the whole submit loop in otherSaveEntry() — createPaymentOther's
  // own isPending flag briefly drops back to false BETWEEN each row's call,
  // which would let the button re-enable mid-loop without this.
  const [isSavingOtherBatch, setIsSavingOtherBatch] = useState(false)
  const [otherPayDate, setOtherPayDate] = useState(todayYmd)
  const [otherIsAdvance, setOtherIsAdvance] = useState(false)
  const [selectedAdvance, setSelectedAdvance] = useState<AdvanceDepositSummary | null>(null)
  const [otherPayType, setOtherPayType] = useState('1')
  // Narrowed to only the category CreatePaymentOther will accept for the
  // currently-selected Payment Type — same reasoning as Tuition's own
  // receiptBooks derivation above.
  const otherReceiptBooks = activeReceiptBooks.filter(r => r.category === PAY_TYPE_TO_RECEIPT_CATEGORY[Number(otherPayType)])
  const [otherReceiptBookGuid, setOtherReceiptBookGuid] = useState('')
  const [otherProcBankGuid, setOtherProcBankGuid] = useState('')
  // No more standalone Amount field — otherLedgerRowsTotal (summed from the
  // Ledger/Ledger Amount table above) is what's shown/collected now.
  const [otherCurrencyGuid, setOtherCurrencyGuid] = useState('')
  const [otherRemarks, setOtherRemarks] = useState('')

  const [amount, setAmount] = useState('')
  const [currencyGuid, setCurrencyGuid] = useState('')
  const [payDate, setPayDate] = useState(todayYmd)
  const [payType, setPayType] = useState('1')
  // Narrowed to only the category CreatePayment will accept for the
  // currently-selected Payment Method — see PAY_TYPE_TO_RECEIPT_CATEGORY above.
  const receiptBooks = activeReceiptBooks.filter(r => r.category === PAY_TYPE_TO_RECEIPT_CATEGORY[Number(payType)])
  const [receiptBookGuid, setReceiptBookGuid] = useState('')
  const [procBankGuid, setProcBankGuid] = useState('')
  const [bankRef, setBankRef] = useState('')
  const [remarks, setRemarks] = useState('')
  // Inline field errors for the tuition Payment Detail form, keyed by field
  // (amount, currencyGuid, payDate, payType, receiptBookGuid, procBankGuid).
  const [payErrors, setPayErrors] = useState<Record<string, string>>({})
  function clearPayError(field: string) {
    setPayErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev))
  }
  function payErr(field: string) {
    return payErrors[field] ? <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{payErrors[field]}</p> : null
  }

  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  // Bring the receipt card into view once a tuition payment saves.
  const receiptRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!receipt) return
    const raf = requestAnimationFrame(() => receiptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return () => cancelAnimationFrame(raf)
  }, [receipt])
  // Same for an Other Payment save.
  const [otherReceiptCard, setOtherReceiptCard] = useState<OtherReceiptData | null>(null)
  const otherReceiptRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!otherReceiptCard) return
    const raf = requestAnimationFrame(() => otherReceiptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return () => cancelAnimationFrame(raf)
  }, [otherReceiptCard])

  // ── Apply Advance (tuitionMode === 'adjustment') ────────────────────────
  // Draws down one of this application's own advance deposits against its
  // outstanding TUITION ledgers via the dedicated post-adjustment.md
  // endpoint (port of the legacy T_InsertPaymentAdjustments_Advance
  // procedure) — a genuinely different mechanism from Other Payment's own
  // "Advance Payment" checkbox above (that one settles Other-category
  // ledgers through the regular CreatePaymentOther endpoint with a
  // paymentAdvanceGuid attached). Field names are prefixed adj*/paymentAdvanceGuid
  // rather than reusing amount/currencyGuid above so switching tuitionMode
  // never mixes up the two forms' state.
  const [paymentAdvanceGuid, setPaymentAdvanceGuid] = useState('')
  const [adjCurrencyGuid, setAdjCurrencyGuid] = useState('')
  const [adjAmount, setAdjAmount] = useState('')
  const [adjustmentDate, setAdjustmentDate] = useState(todayYmd)
  const [adjRemarks, setAdjRemarks] = useState('')
  // Ledger breakdown for one adjustment-history row, shown in a small modal
  // on click (get-adjustment-ledger-breakdown.md) — fetched on demand.
  const [breakdownGuid, setBreakdownGuid] = useState<string | null>(null)

  // Debounced so GetPayableLedgers isn't hit on every keystroke.
  const [debouncedAmount, setDebouncedAmount] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedAmount(amount), 400)
    return () => clearTimeout(t)
  }, [amount])

  // Debounced so the dropdown updates live as the user types (like every
  // other search box in the app), without hitting GetStudentSearch on every
  // keystroke. Search click / Enter still commit immediately for anyone who
  // types fast and hits Enter before the debounce would've fired.
  useEffect(() => {
    const t = setTimeout(() => setCommittedSearch(search.trim()), 400)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    if (!searchFocused) return
    function handle(e: MouseEvent) {
      if (!searchBoxRef.current?.contains(e.target as Node)) setSearchFocused(false)
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [searchFocused])

  // isError kept separate from the [] fallback on purpose — same reasoning
  // as usePaymentHistory below: a failed search (a 401, or any other
  // downstream failure) must not render as the same "No matching
  // applications found" a genuinely empty result gets, or a real error goes
  // unnoticed as "this student doesn't exist". MIN_SEARCH_CHARS (3) matches
  // the backend: PaymentConsoleStudentSearch.bru documents no validator,
  // but a 2-char term was confirmed to fail on the dev backend with a
  // generic "An unexpected error occurred." while 3 chars work — so 1–2
  // chars show a "keep typing" hint instead of firing a request. An
  // empty committedSearch is allowed too, but only once the box has focus
  // (searchFocused) — that's the "list everything" case for clicking into
  // an empty box, not something to fetch on mount before the user has
  // interacted with the field at all.
  const searchTermLen = committedSearch.trim().length
  const searchTooShort = searchTermLen > 0 && searchTermLen < MIN_SEARCH_CHARS
  // Infinite-scroll variant (same mechanism as the student module's own
  // student-master search dropdown, useStudentSearchAdvancedInfinite) —
  // scrolling the results list near its bottom below fetches the next page
  // instead of this dropdown being capped at a single fixed page of 20.
  const {
    data: searchPages, fetchNextPage, hasNextPage, isFetchingNextPage,
    isFetching: isSearching, isError: isSearchError, error: searchError,
  } = useSearchStudentsInfinite(
    committedSearch, 20,
    searchFocused && !searchTooShort,
  )
  const matches = searchPages?.pages.flatMap(p => p.items) ?? []

  // Same scrollTop > 0 guard TableSearch's own handleResultsScroll uses —
  // see that component's comment: a plain distance-to-bottom check alone
  // fires spuriously on a short list right after a new page loads, even
  // with no user interaction.
  function handleSearchResultsScroll(e: React.UIEvent<HTMLDivElement>) {
    if (!hasNextPage || isFetchingNextPage) return
    const el = e.currentTarget
    if (el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 48) fetchNextPage()
  }

  // isError surfaced explicitly — without it, a profile fetch failure (e.g.
  // a real "Application not found." 404 for a guid the search endpoint just
  // returned, confirmed live) silently renders nothing once isLoading flips
  // false, leaving the whole "select a student" action look like it did
  // nothing rather than showing why.
  const { data: profile, isLoading: isProfileLoading, isError: isProfileError, error: profileError } = useStudentProfile(selectedApplicationGuid, !!selectedApplicationGuid, selectedStudentGuidHint)
  // profile.studentGuid — confirmed via a real live student-profile
  // response, not documented in the spec's own sample — is the studentGuid
  // outstanding-ledgers/payable-ledgers/createPayment all optionally
  // accept (see the .md docs' notes on it narrowing the billed semester
  // range). Falls back to selectedStudentGuidHint (straight off the search
  // hit) while the profile is still loading — the flow doc says to "always
  // pass studentGuid when known", and the hint is already known before the
  // profile fetch resolves, not just after. Once profile loads, its own
  // studentGuid takes over as the source of truth (it can also newly appear
  // there even when the search hit had none, so it isn't just a one-time
  // override).
  const studentGuid = profile?.studentGuid ?? selectedStudentGuidHint ?? null

  // After a payment: straight to this student's statement to see the updated
  // payment details. Only offered once there's a studentGuid — an applicant
  // who isn't a registered student yet has no statement.
  function openStudentStatement() {
    if (!studentGuid) return
    setSuccessModal(null)
    // from + applicationGuid let the statement offer "Back to Payment Console"
    // that reopens this same student (see the URL preload effect below).
    const q = new URLSearchParams({ studentGuid, from: 'payment-console' })
    if (selectedApplicationGuid) q.set('applicationGuid', selectedApplicationGuid)
    router.push(`/finance/student-statements?${q.toString()}`)
  }

  // Re-added per request — hide the Other Payment tab's Advance Payment
  // checkbox entirely when this application has zero advance deposits on
  // record at all (matching the inline picker table's own EmptyState
  // condition, rows.length === 0), rather than always showing it and
  // letting the table's empty state be the only place that says so.
  // Scoped by applicationGuid, not studentGuid (2026-09-08 fix) — the
  // earlier studentGuid-scoped check never fired at all for an applicant
  // who hasn't been converted into an enrolled student yet, silently hiding
  // the checkbox even when real deposits existed on their application. This
  // same query also backs the inline picker table itself (checking the box
  // just reveals rows already sitting in cache, no second fetch) and
  // Semester Payment's own Apply Advance dropdown below.
  const { data: otherAdvancesCheck, isLoading: isAdvanceDepositsLoading, isError: isAdvanceDepositsError } = useAdvanceDeposits(selectedApplicationGuid, !!selectedApplicationGuid)
  const hasAdvanceDeposits = (otherAdvancesCheck?.length ?? 0) > 0

  // Semester Payment tab's "Apply Advance" mode reuses this same per-
  // application deposit list (get-advance-deposits.md, not category-scoped)
  // rather than firing a second identical query.
  const deposits = otherAdvancesCheck ?? []
  const selectedDeposit = deposits.find(d => d.paymentAdvanceGuid === paymentAdvanceGuid)

  // Advance balance strip — per-currency undrawn total (get-advance-balance.md),
  // informational only. Backs Semester Payment's own Apply Advance mode and
  // (2026-09-09, per request) Other Payment's Advance Payment checkbox too,
  // same data either way since it's scoped by applicationGuid, not
  // category — only fetched while one of those two flows is actually active.
  const { data: advanceBalances = [] } = useAdvanceBalance(
    selectedApplicationGuid,
    !!selectedApplicationGuid && (
      (activePayTab === 'tuition' && tuitionMode === 'adjustment') ||
      (activePayTab === 'other' && otherIsAdvance)
    ),
  )

  // This deposit's own adjustment history (get-adjustments-by-advance.md), unpaged.
  const {
    data: adjustmentHistory = [], isLoading: isAdjHistoryLoading, isError: isAdjHistoryError,
  } = useAdjustmentsByAdvance(paymentAdvanceGuid || null, !!paymentAdvanceGuid)

  const {
    data: adjBreakdown = [], isLoading: isAdjBreakdownLoading, isError: isAdjBreakdownError,
  } = useAdjustmentLedgerBreakdown(breakdownGuid, !!breakdownGuid)

  const createAdjustment = useCreateAdjustment()

  // Defaults the Apply Advance currency picker to the deposit's own currency
  // as soon as it's picked (the common case is applying it in the currency
  // it was deposited in, still freely changeable), falling back to
  // Finance's own default before any deposit is picked rather than sitting
  // blank — same convention as Other Payment's own currency effect above.
  useEffect(() => {
    if (selectedDeposit?.currencyGuid) setAdjCurrencyGuid(selectedDeposit.currencyGuid)
    else if (!adjCurrencyGuid && currencies.length > 0) setAdjCurrencyGuid(getDefaultFinanceCurrencyGuid(currencies))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDeposit?.currencyGuid, currencies])

  // Apply Advance's own deposit picker — an inline selectable table now
  // (2026-09-09, same move as Other Payment's own AdvanceDepositPickerModal
  // → inline table), not a SearchSelect dropdown. Clicking the
  // already-selected row again deselects it, same as Other Payment's own
  // selectAdvanceDeposit; adjCurrencyGuid/adjAmount are cleared alongside
  // (currency falls back to Finance's own default via the effect above once
  // it's blank) rather than sitting on the abandoned deposit's own figures.
  // Selecting a deposit now prefills both fields the same way Other
  // Payment's own checkbox does (2026-09-09 per request) — Amount defaults
  // to the full undrawn balance but stays freely editable for a partial
  // draw-down, Currency to the deposit's own (the effect above would get
  // there too, just one render later; setting it here directly avoids that
  // flash). Both fields also stay whatever the cashier already typed if
  // this fires again for the same deposit (only the guid-equality branch
  // above touches previously-entered values).
  function selectApplyAdvanceDeposit(deposit: AdvanceDepositSummary) {
    if (deposit.paymentAdvanceGuid === paymentAdvanceGuid) {
      setPaymentAdvanceGuid('')
      setAdjCurrencyGuid('')
      setAdjAmount('')
      return
    }
    setPaymentAdvanceGuid(deposit.paymentAdvanceGuid)
    setAdjCurrencyGuid(deposit.currencyGuid)
    setAdjAmount(String(deposit.balance))
  }

  // Discount-aware replacement for the old useOutstandingLedgers — same
  // current-semester scoping, but each ledger also carries its applicable
  // discount (discountName/discountAmount/netPayable), which
  // outstanding-ledgers has no fields for at all (see
  // get-current-semester-payable-ledgers.md). `ledgers` here is already
  // scoped to "this semester" server-side, so there's no client-side
  // semester-grouping/picking step left to do the way the old
  // ledgerGroups/currentSemesterGroup had to.
  // Sent with the Payment Date and Currency Received, and refetched when
  // either changes (2026-12-01): the figures are for that date, and each
  // ledger carries inSelectedCurrency amounts for the Fee Breakdown.
  const { data: currentSemesterPayable, isLoading: isLedgersLoading, isPlaceholderData: isPayablePlaceholder } = useCurrentSemesterPayable(selectedApplicationGuid, !!selectedApplicationGuid, studentGuid, payDate || null, currencyGuid || null)
  const currentLedgers = currentSemesterPayable?.ledgers ?? []
  // Current semester paid up → the cashier can bill the next semester that
  // still owes. This only changes which ledgers Fee Breakdown shows: the
  // payment itself carries no semester, the server allocates it.
  const [payNextSemester, setPayNextSemester] = useState(false)
  const nextSemester = currentLedgers.length > 0 ? null
    : [...(currentSemesterPayable?.upcomingSemesters ?? [])]
        .sort((a, b) => a.semCode - b.semCode)
        .find(s => s.ledgers.some(l => l.outstanding > 0)) ?? null
  const payingNextSemester = payNextSemester && !!nextSemester
  const ledgers = payingNextSemester ? nextSemester.ledgers : currentLedgers
  // More than one semester in the list (a sponsored student's arrears) →
  // Fee Breakdown labels each semester's run of rows.
  const ledgersSpanSemesters = new Set(ledgers.map(l => l.semesterGuid ?? l.semesterName ?? null)).size > 1
  // Back to the current semester's view on a new student or a saved payment,
  // so the screen never moves on to a further semester by itself.
  useEffect(() => setPayNextSemester(false), [selectedApplicationGuid, receipt])
  // Whole-programme progress (every semester, not just the current one) —
  // shown alongside the current semester's own ledger table below, not
  // folded into ledgerTotals/convertedLedgers which stay scoped to `ledgers`.
  const totalProgramOutstanding = currentSemesterPayable?.totalProgramOutstanding ?? 0
  const paidPercentage = currentSemesterPayable?.paidPercentage ?? 0
  const remainingPercentage = currentSemesterPayable?.remainingPercentage ?? 0
  // Same figures for the current semester alone (system default currency).
  // Amount 0 means the semester has no fee, so there's nothing to show.
  const semesterAmount = currentSemesterPayable?.currentSemesterAmount ?? 0
  const semesterOutstanding = currentSemesterPayable?.currentSemesterOutstanding ?? 0
  const semesterPaidPercentage = currentSemesterPayable?.currentSemesterPaidPercentage ?? 0
  const semesterRemainingPercentage = currentSemesterPayable?.currentSemesterRemainingPercentage ?? 0
  const semesterComplete = semesterAmount > 0 && semesterOutstanding <= 0
  // Sponsored (sponsored-students guide): `ledgers` also carries earlier-
  // semester arrears and the currentSemester* figures above cover every
  // semester billed so far, so they're labelled as such, never as "this
  // semester's fee". Unknown category (null) is treated as self-paid.
  const isSponsored = !!profile && isSelfPaidStudent(profile) === false
  const billedLabel = isSponsored && !payingNextSemester
  // The discount on these ledgers is not applied yet, whatever has been paid:
  // it's earned only by one payment of at least minimumPaymentForDiscount
  // (2026-11-25). A partly paid ledger still shows it. What the typed amount
  // really earns comes from the allocation preview (earnedDiscount below).
  // 2026-09-03 backend change: the endpoint used to return a
  // { ledgers, totals } wrapper with a server-computed per-currency totals[]
  // block; it now returns the flat ledger list only (see
  // getCurrentSemesterPayable's own comment) — sum client-side, per
  // currency, same grouping key (currencyGuid, falling back to currencyName)
  // the old server-side totals used.
  const ledgerTotals = useMemo<CurrentSemesterPayableTotal[]>(() => {
    const byCurrency = new Map<string, CurrentSemesterPayableTotal>()
    for (const l of ledgers) {
      const key = l.currencyGuid ?? l.currencyName
      const entry = byCurrency.get(key) ?? { currencyGuid: l.currencyGuid, currencyName: l.currencyName, totalOutstanding: 0, totalDiscount: 0, totalNetPayable: 0 }
      entry.totalOutstanding += l.outstanding
      entry.totalDiscount += l.discountAmount
      entry.totalNetPayable += l.netPayable
      byCurrency.set(key, entry)
    }
    return Array.from(byCurrency.values())
  }, [ledgers])
  // Outstanding Balance shows one currency's table at a time, converted
  // into whichever currency the cashier has picked as "Currency Received"
  // below — per a follow-up request (2026-09-05) that dropped the separate
  // "Convert to Currency" picker above the ledger table in favour of
  // reusing that one field, rather than asking the cashier to keep two
  // currency pickers in sync on one form.
  //
  // Default (payment-console-page.md step 3, Currency Received default): the
  // student's fee-structure currency, as current-semester-payable returns it
  // (feeStructureCurrencyGuid) on the call made without a currencyGuid.
  // Picking it changes the query key, so the endpoint is called again with
  // that currencyGuid (the converted amounts are null until it's sent), and
  // the exchange rate check and preview run off it as for a cashier's pick.
  // Null fields (or a 404 "No outstanding ledgers found.") leave the dropdown
  // unselected. Once the cashier picks a currency it is never overwritten;
  // the flag clears when the form is reset.
  const currencyTouchedRef = useRef(false)
  useEffect(() => {
    if (currencyGuid || currencyTouchedRef.current) return
    // Placeholder data is the previous student's or date's — not this one's.
    if (!currentSemesterPayable || isPayablePlaceholder) return
    const feeCurrencyGuid = currentSemesterPayable.feeStructureCurrencyGuid
    if (feeCurrencyGuid && currencies.some(c => c.currencyGuid === feeCurrencyGuid)) setCurrencyGuid(feeCurrencyGuid)
  }, [currentSemesterPayable, isPayablePlaceholder, currencies, currencyGuid])
  // Converts Scheduled Bill/Outstanding (regardless of a given ledger's own
  // original currency) into whichever currency is picked above — per
  // request (2026-09-04). Scheduled Amt and Paid deliberately do NOT
  // convert (per a follow-up correction, same date): those are the actual
  // fee-line figures — a student's Admission Fee ledger can genuinely be
  // billed in USD while their Semester Fee ledger is billed in UGX, so
  // showing Scheduled Amt/Paid pre-converted would misreport what was
  // actually charged/collected on that specific ledger. Only Scheduled Bill
  // (the same ledgerAmount, but converted — the two now deliberately
  // diverge where they used to read the same figure twice) and Outstanding
  // exist to be compared/totalled across a mixed-currency ledger set, so
  // those are what actually need a common currency. Each ledger's own
  // native code is shown right under its Scheduled Amt figure; the target
  // currency for Scheduled Bill/Outstanding is named in the "Total Payable
  // (…)" footer and the picker above.
  // Today's board (get-exchange-rates-by-date.md) — a rate is only ever
  // entered for "today", so that's the only date meaningful for a live
  // "what does this student owe right now" figure; there's no historical
  // date on this screen to convert as of.
  const todayRatesQuery = useExchangeRatesByDate(todayYmd())
  const todayRates = todayRatesQuery.data ?? EMPTY_RATES
  // Today's Exchange Rates bar (header toggle) — read-only display of
  // today's USD/KSH rates (exRate = "1 {currency} = {exRate} UGX", as-is).
  // A missing rate is entered through TodayExchangeRateModal (POST, with a
  // currency dropdown), same as Application Payment; correcting an
  // already-set rate stays on Exchange Rate Management.
  const usdCurrency = currencies.find(c => c.currencyCode === 'USD')
  const kesCurrency = currencies.find(c => c.currencyCode === 'KSH') // Kenyan Shilling — backend's Currency Master uses code KSH, not KES
  const todayRateByCurrency = new Map(todayRates.map(r => [r.currencyGuid, r]))
  const usdRateMissing = !!usdCurrency && todayRatesQuery.isSuccess && !todayRateByCurrency.has(usdCurrency.currencyGuid)
  const kesRateMissing = !!kesCurrency && todayRatesQuery.isSuccess && !todayRateByCurrency.has(kesCurrency.currencyGuid)

  const baseCurrency = currencies.find(c => c.isDefault === 1)
  const rateCurrencies = currencies.filter(c => c.currencyGuid !== baseCurrency?.currencyGuid)
  const [rateModal, setRateModal] = useState<{ open: boolean; currencyGuid?: string }>({ open: false })
  function openRateModal(currencyGuid?: string) { setRateModal({ open: true, currencyGuid }) }
  const [ratesSetNote, setRatesSetNote] = useState(false)
  // No USD rate for today → ask for it once, as soon as that's known. After
  // a Cancel it stays closed; the bar's buttons reopen it.
  const usdPromptShown = useRef(false)
  useEffect(() => {
    if (usdRateMissing && !usdPromptShown.current) { usdPromptShown.current = true; openRateModal(usdCurrency?.currencyGuid) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usdRateMissing])
  const targetOutstandingCurrency = currencies.find(c => c.currencyGuid === currencyGuid)
  const targetCurrencyName = targetOutstandingCurrency?.currencyName ?? ''
  // Amounts in the Currency Received come from the server
  // (ledgers[].inSelectedCurrency, current-semester-payable with currencyGuid
  // and payDate) — never converted here. null when no currency is picked or
  // the rate for the payment date is missing; that row then shows its own
  // currency only.
  const convertedLedgers = ledgers.map(l => ({
    ...l,
    convScheduled: l.inSelectedCurrency?.ledgerAmount ?? null,
    convOutstanding: l.inSelectedCurrency?.outstanding ?? null,
  }))
  // The backend's own wording, once each (a discount group's ledgers repeat it).
  const discountMessages = [...new Set(ledgers.flatMap(l => l.discountMessage ? [l.discountMessage] : []))]
  const discountWarnings = [...new Set(ledgers.flatMap(l => l.discountWarning ? [l.discountWarning] : []))]
  const convertedTotalOutstanding = convertedLedgers.reduce((sum, l) => sum + (l.convOutstanding ?? 0), 0)
  // What the ledgers offer (discountAmount), earned or not.
  const availableDiscount = ledgers.reduce((sum, l) => sum + (l.inSelectedCurrency?.discountAmount ?? 0), 0)
  // Total Payable / Due after discount: the server's semester total after
  // discount, in the selected currency — never added up here. null without a
  // currency or a needed rate; then no amount is shown. Placeholder data is
  // from an earlier call (another currency), so it's never used here.
  const netPayableInSelected = isPayablePlaceholder ? null : payingNextSemester
    ? nextSemester.semesterNetPayable ?? null
    : currentSemesterPayable?.currentSemesterNetPayable ?? null
  // Decides which shortcut button shows: Due after discount or Full semester
  // balance, never both.
  const hasDiscount = ledgers.some(l => l.discountAmount > 0)
  // Full semester balance: the server's figure for the current semester
  // (before discounts, UGX last-fee rounding included). For an upcoming
  // semester there's no such figure, so its ledgers' outstanding in the
  // selected currency is added up — null if any has no amount.
  const fullSemesterBalance = payingNextSemester
    ? (convertedLedgers.every(l => l.convOutstanding != null) ? convertedTotalOutstanding : null)
    : currentSemesterPayable?.currentSemesterOutstandingInSelectedCurrency ?? null
  const hasUnconvertibleLedger = convertedLedgers.some(l => l.convOutstanding === null)
  // The header's semester tile follows the semester being paid. A selected
  // later semester's figures come from semesterPayments as returned
  // (upcomingSemesters leaves out paid ledgers); a null total shows no amount.
  const semesterPayments = currentSemesterPayable?.semesterPayments ?? null
  const semesterPaymentsCurrencyCode = currentSemesterPayable?.semesterPaymentsCurrencyCode ?? null
  const laterSemestersPaidAmount = currentSemesterPayable?.laterSemestersPaidAmount ?? 0
  const selectedSemesterPayment = payingNextSemester ? semesterPayments?.find(s => s.semesterGuid === nextSemester.semesterGuid) ?? null : null
  const tileAmount = payingNextSemester ? selectedSemesterPayment?.scheduledAmount ?? null : semesterAmount
  const tileOutstanding = payingNextSemester ? selectedSemesterPayment?.outstanding ?? null : semesterOutstanding
  const tilePaidPct = payingNextSemester ? selectedSemesterPayment?.paidPercentage ?? 0 : semesterPaidPercentage
  const tileComplete = !payingNextSemester && semesterComplete
  // All four categories in one call (get-all-outstanding-ledgers.md) — used
  // to show a real outstanding figure on the Other Payment tab, whose own
  // payment-entry form stays mock (no documented single-category submit
  // endpoint for it). isError surfaced explicitly, same reasoning as the
  // other queries on this page.
  const { data: allOutstanding = [], isLoading: isAllOutstandingLoading, isError: isAllOutstandingError } = useAllOutstandingLedgers(selectedApplicationGuid, !!selectedApplicationGuid, studentGuid)
  const otherOutstanding = allOutstanding.filter(i => i.category === 2)
  // isError kept separate from the [] fallback on purpose — a failed fetch
  // (confirmed live: this endpoint can 500 with server_error for some
  // applications) must not render the same "No payment history" message as
  // a genuinely empty result, since that would misreport a backend failure
  // as "this student has no payment history."
  // Fetched only while the Semester Payment tab is active — the left-column
  // Payment History card now sources the Other Payment tab from the
  // dedicated get-payment-others.md list further down instead (that
  // endpoint has no Tuition rows to filter out, so there's nothing this
  // cross-category list adds there any more; it used to be shown there
  // unfiltered, spanning every category, which is what this change fixes).
  // Also fetched (regardless of active tab) whenever this application has
  // advance deposits — get-advance-deposits.md's own response normalizes
  // every deposit to the base currency (originalAmount/balance/currencyGuid
  // all in USD terms, confirmed live: a deposit made in 3,000,000 UGX comes
  // back as baseAmount 810.81), with no native-currency figure of its own.
  // getPaymentHistory's category-5 rows are the one place that native
  // amount/currency still exists (paymentGuid there is the same guid as
  // paymentAdvanceGuid) — advanceNativeByGuid below cross-references it so
  // the picker can show what the cashier actually deposited, not just its
  // base-currency equivalent.
  //
  // Payment History (2026-09-11, per request) — a popup opened from the
  // page header's button (only there; the copies inside the two Record
  // Payment panels were removed 2026-11-11). It lists both Semester (tuition)
  // and Other payments in its own two tabs whichever pay tab is active, so
  // both lists also load while it's open; it opens on the matching tab.
  // Kept inline here since it reads a long list of page-scoped state (both
  // history queries/pagination, advanceByPayment, the View/Edit setters).
  const [showPaymentHistory, setShowPaymentHistory] = useState(false)
  const [historyTab, setHistoryTab] = useState<'tuition' | 'other'>('tuition')
  function openPaymentHistory() {
    setHistoryTab(activePayTab === 'other' ? 'other' : 'tuition')
    setShowPaymentHistory(true)
  }
  const { data: paymentHistory = [], isLoading: isHistoryLoading, isError: isHistoryError } = usePaymentHistory(selectedApplicationGuid, !!selectedApplicationGuid && (activePayTab === 'tuition' || hasAdvanceDeposits || showPaymentHistory))
  const tuitionPaymentHistory = useMemo(() => paymentHistory.filter(h => h.category === 1), [paymentHistory])
  const advanceNativeByGuid = useMemo(() => {
    const map = new Map<string, { amount: number; currencyName: string }>()
    paymentHistory.forEach(h => {
      if (h.category === 5) map.set(h.paymentGuid, { amount: h.amount, currencyName: h.currencyName })
    })
    return map
  }, [paymentHistory])
  const [historyPage, setHistoryPage] = useState(1)
  // Reset to page 1 on a new student so the view doesn't get stranded on a
  // now out-of-range page.
  useEffect(() => setHistoryPage(1), [selectedApplicationGuid])
  const historyTotalPages = Math.max(1, Math.ceil(tuitionPaymentHistory.length / HISTORY_PAGE_SIZE))
  const pagedPaymentHistory = tuitionPaymentHistory.slice((historyPage - 1) * HISTORY_PAGE_SIZE, historyPage * HISTORY_PAGE_SIZE)
  // payment-history/{applicationGuid} has no totalPaid (MR !137 didn't cover
  // it), but it returns every payment at once, so the semester total is
  // summed here: one entry per currency, never converted or added together.
  // Cancelled payments stay in the list but never count as paid.
  const tuitionTotalPaid = useMemo(() => {
    const byCurrency = new Map<string, { currencyName: string; totalAmount: number }>()
    tuitionPaymentHistory.forEach(h => {
      if (h.isCancelled) return
      const key = h.currencyGuid ?? h.currencyName ?? ''
      const entry = byCurrency.get(key) ?? { currencyName: h.currencyName ?? '—', totalAmount: 0 }
      entry.totalAmount += h.amount ?? 0
      byCurrency.set(key, entry)
    })
    return [...byCurrency.entries()].map(([key, v]) => ({ key, ...v }))
  }, [tuitionPaymentHistory])

  // View/Edit (get-payments.md/put-payment.md) — this table's own
  // ActionMenu, Tuition rows only (this is already the Tuition tab's own
  // history, so every row here qualifies). No separate fetch for View: the
  // row itself (PaymentHistoryEntry) already carries everything shown.
  const [viewEntry, setViewEntry] = useState<PaymentHistoryEntry | null>(null)
  const [editTarget, setEditTarget] = useState<EditablePaymentTarget | null>(null)
  const [showUpcomingSemesters, setShowUpcomingSemesters] = useState(false)
  const [showSemesterPayments, setShowSemesterPayments] = useState(false)
  // Other Payment tab's own Edit target (put-payment-other.md) — a
  // genuinely different shape/endpoint from Tuition's editTarget above, so
  // kept as its own state rather than reused.
  const [editOtherTarget, setEditOtherTarget] = useState<EditablePaymentOtherTarget | null>(null)
  // Cancel (post-payment-cancel.md, post-payment-other-cancel.md,
  // post-adjustment-cancel.md): tuition and other history rows, and the
  // selected deposit's adjustments. Each needs its own cancel permission:
  // tuition and other payments Payment Console's `cancel`, adjustments
  // Advanced Payments' `cancel` (useCancelPermissions). Restored 2026-12-22
  // now that /me/menu sends `cancel` (it was commented out on 2026-11-27).
  const cancelPerms = useCancelPermissions()
  const cancelPayment = useCancelPayment()
  const cancelAdjustment = useCancelAdvanceAdjustment()
  const [cancelTarget, setCancelTarget] = useState<{ category: 1 | 2 | 'adjustment'; guid: string; label: string } | null>(null)
  function confirmCancel(reason: string) {
    if (!cancelTarget) return Promise.resolve()
    return cancelTarget.category === 'adjustment'
      ? cancelAdjustment.mutateAsync({ adjustmentGuid: cancelTarget.guid, reason })
      : cancelPayment.mutateAsync({ category: cancelTarget.category, guid: cancelTarget.guid, reason })
  }
  // Which of this application's payments are advance-funded — put-payment.md
  // rejects editing those outright ("adjust the advance deposit instead"),
  // and the fee-line row itself has no `advance` field to check ahead of
  // time (see useAdvanceStatusByPayment's own comment). Only fetched while
  // the Tuition tab is actually active, matching this table's own gating.
  const advanceByPayment = useAdvanceStatusByPayment(selectedApplicationGuid, !!selectedApplicationGuid && (activePayTab === 'tuition' || showPaymentHistory))

  // Other Payment tab's own Payment History — genuinely server-paginated
  // (get-payment-others.md), unlike Tuition's own fetch-whole-then-slice
  // approach above. Filtered by studentGuid once known (narrows to the
  // enrolled student's own rows), falling back to applicationGuid before
  // that — same precedence Payment Console's other studentGuid-optional
  // queries use elsewhere on this page.
  // Other payment whose details are open in View.
  const [otherReceipt, setOtherReceipt] = useState<PaymentOtherDto | null>(null)
  function printOtherReceipt(p: PaymentOtherDto) {
    guard('print', () => printReceipt(p.paymentOtherGuid, p.receipt ?? p.paymentCode, getPaymentOtherReceiptPdf), 'receipts')
  }
  // Same PDF as Print / Reprint, saved to disk instead of opened in a tab.
  const [downloadingGuid, setDownloadingGuid] = useState<string | null>(null)
  async function downloadOtherReceipt(p: OtherReceiptRef) {
    if (downloadingGuid) return
    setDownloadingGuid(p.paymentOtherGuid)
    try {
      const { blob, filename } = await getPaymentOtherReceiptPdf(p.paymentOtherGuid)
      downloadBlob(blob, filename ?? `Receipt_${p.receipt ?? p.paymentCode}.pdf`)
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : 'Could not download the receipt.', 'error')
    } finally {
      setDownloadingGuid(null)
    }
  }
  const [otherHistoryPage, setOtherHistoryPage] = useState(1)
  useEffect(() => setOtherHistoryPage(1), [selectedApplicationGuid])
  const {
    data: otherPaymentHistory, isLoading: isOtherHistoryLoading, isError: isOtherHistoryError,
  } = usePaymentOthersList(
    { applicationGuid: studentGuid ? undefined : selectedApplicationGuid, studentGuid, page: otherHistoryPage, pageSize: HISTORY_PAGE_SIZE },
    !!selectedApplicationGuid && (activePayTab === 'other' || showPaymentHistory),
  )
  const otherHistoryItems = otherPaymentHistory?.items ?? []
  // Same on every page: covers all of this student's other payments.
  const otherHistoryTotalPaid = otherPaymentHistory?.totalPaid ?? []
  const otherHistoryTotalPages = Math.max(1, Math.ceil((otherPaymentHistory?.totalCount ?? 0) / HISTORY_PAGE_SIZE))

  // Campus/Programme/Batch client-side fallback lookups (useCampuses/
  // useProgramMasters/useBatches) dropped entirely (2026-09-09, per
  // request) — they existed only to cover the rare case of the server
  // sending null for its own pre-resolved programName/batchCode (and, for
  // Campus, because the DTO never carried a name at all), at the cost of
  // three full-list fetches. Now reading straight off profile's own fields;
  // Campus has nothing to read since it was never anything but that lookup,
  // so it's dropped from the hero card below rather than left permanently
  // blank. Semester keeps its own fallback (useSemestersForProgram) — that
  // one wasn't part of this request and is scoped to just this student's
  // programme, not a full-list fetch.
  const { data: semesters = [] } = useSemestersForProgram(profile?.programGuid ?? '', !!profile?.programGuid)

  const programName = profile?.programName
  const batchCode = profile?.batchCode
  const semName = profile?.semesterName ?? semesters.find(s => s.semesterGuid === profile?.semesterGuid)?.semName
  // The student-profile API returns only feeCode/feeHdGuid, while Student
  // Profile shows the fee structure's name (feeDesc). Look the name up from the
  // programme's fee structures so both pages show the same value; fall back to
  // the code while it loads or if it isn't found.
  const { data: programFeeStructures } = useProgramFeeStructures(1, 1000, profile?.programGuid ?? undefined, !!profile?.programGuid && !!profile?.feeHdGuid)
  const feeStructureName = profile?.feeHdGuid
    ? programFeeStructures?.items.find(f => f.feeHdGuid === profile.feeHdGuid)?.feeDesc?.trim() || null
    : null

  const selectedCurrency = currencies.find(c => c.currencyGuid === currencyGuid)

  const payAmountNum = parseFloat(amount) || 0
  const payCurrencyCode = selectedCurrency?.currencyCode ?? ''

  // Exchange rate check (get-exchange-rate-check.md): on a date or currency
  // change, before the preview. A missing rate shows the server's message,
  // skips the preview and disables Save and Full semester balance until the
  // rate is added. A failed check doesn't block — the preview and submit
  // apply the same rule and return their own message.
  const rateCheckParams = useMemo(() => (
    tuitionMode === 'payment' && selectedApplicationGuid && selectedCurrency && payDate
      ? { applicationGuid: selectedApplicationGuid, studentGuid, currencyGuid: selectedCurrency.currencyGuid, payDate }
      : null
  ), [tuitionMode, selectedApplicationGuid, studentGuid, selectedCurrency, payDate])
  const rateCheck = useExchangeRateCheck(rateCheckParams)
  const rateMissing = rateCheck.data?.isRateMissing === true
  const rateCheckPending = !!rateCheckParams && rateCheck.isPending

  // Re-run everything that depends on the rate for this date: the check, the
  // student figures and the preview (after a rate is added, or when the
  // server reports one missing on submit).
  const queryClient = useQueryClient()
  function recheckExchangeRates() {
    queryClient.invalidateQueries({ queryKey: ['payment-console', 'exchange-rate-check'] })
    queryClient.invalidateQueries({ queryKey: ['payment-console', 'current-semester-payable'] })
    queryClient.invalidateQueries({ queryKey: ['payment-console', 'payable-ledgers'] })
  }

  // Add exchange rate, per missing currency (post-exchange-rate.md). Saved
  // for the selected Payment Date, not today — exDate is that yyyy-mm-dd
  // string as-is, never converted to UTC. The currency can differ from
  // Currency Received (UGX paid for a USD fee needs the USD rate).
  const createExchangeRate = useCreateExchangeRate()
  const [missingRateInputs, setMissingRateInputs] = useState<Record<string, string>>({})
  const [savingRateGuid, setSavingRateGuid] = useState<string | null>(null)
  async function addMissingRate(c: MissingExchangeRateCurrency) {
    const rate = parseFloat(missingRateInputs[c.currencyGuid] ?? '')
    if (!(rate > 0)) { showToast(`Enter the ${c.currencyCode} rate.`, 'warn'); return }
    setSavingRateGuid(c.currencyGuid)
    try {
      await createExchangeRate.mutateAsync({ currencyGuid: c.currencyGuid, exRate: rate, exDate: payDate })
      setMissingRateInputs(prev => ({ ...prev, [c.currencyGuid]: '' }))
      showToast(`${c.currencyCode} rate saved for ${formatDate(payDate)}.`, 'success')
      recheckExchangeRates()
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      // Someone else added it in the meantime — just check again.
      if (/already exists/i.test(msg)) {
        showToast(`A ${c.currencyCode} rate for ${formatDate(payDate)} was already added.`, 'success')
        recheckExchangeRates()
      } else {
        showToast(msg || `Could not save the ${c.currencyCode} rate.`, 'error')
      }
    } finally {
      setSavingRateGuid(null)
    }
  }

  const payableLedgersParams = useMemo(() => {
    const amt = parseFloat(debouncedAmount) || 0
    if (!selectedApplicationGuid || !selectedCurrency || amt <= 0 || !payDate) return null
    if (rateCheckPending || rateMissing) return null
    return { applicationGuid: selectedApplicationGuid, studentGuid, amount: amt, currencyGuid: selectedCurrency.currencyGuid, payDate }
  }, [selectedApplicationGuid, studentGuid, selectedCurrency, debouncedAmount, payDate, rateCheckPending, rateMissing])

  // isError surfaced explicitly — same reasoning as isSearchError/
  // isProfileError above. A real failure here (confirmed live: "Today's
  // exchange rate has not been entered for the payment date... Please add
  // it before proceeding." when the currency has no rate on file for
  // payDate) must not render as the same "No payable ledger lines for this
  // amount" a genuinely empty allocation gets, or the cashier has no idea
  // why the preview is blank.
  const { data: payableLedgers, isFetching: isPreviewLoading, isError: isPreviewError, error: previewError } = usePayableLedgers(payableLedgersParams, !!payableLedgersParams)

  // The discount this payment earns, from the preview (what the POST will
  // write), for the semesters on screen: a larger payment can also settle
  // later ones. Ignored until the preview matches the typed amount, and in
  // Apply Advance, which has no preview.
  const previewCurrent = tuitionMode === 'payment' && (parseFloat(debouncedAmount) || 0) === payAmountNum
  const previewPending = tuitionMode === 'payment' && payAmountNum > 0 && (!previewCurrent || isPreviewLoading)
  const previewFailed = previewCurrent && payAmountNum > 0 && isPreviewError
  // A discount line in the preview means that ledger's discount is earned;
  // its amount in the Currency Received is the ledger's own
  // inSelectedCurrency.discountAmount (the discount is all-or-nothing), so
  // nothing is converted here.
  const earnedDiscountKeys = new Set(
    !previewCurrent ? [] : (payableLedgers?.lines ?? [])
      .filter(l => l.isDiscountLine)
      .map(l => `${l.semesterGuid}|${l.ledgerGuid}`),
  )
  const earnedDiscount = ledgers
    .filter(l => earnedDiscountKeys.has(`${l.semesterGuid}|${l.ledgerGuid}`))
    .reduce((sum, l) => sum + (l.inSelectedCurrency?.discountAmount ?? 0), 0)
  // Fee Breakdown's total and coverage bar, and Record Payment's summary. The
  // ledger table converts into the Currency Received, so the typed amount is
  // already in the same currency. Paying more than this semester owes is
  // allowed (it carries on to later semesters), so a negative balance shows as
  // "beyond this semester", not an error.
  const totalPayable = netPayableInSelected
  const payableCurrencyCode = currentSemesterPayable?.selectedCurrencyCode ?? payCurrencyCode
  const balanceAfterPayment = totalPayable != null ? totalPayable - payAmountNum : null
  const paymentCoverage = totalPayable != null && totalPayable > 0 ? Math.min(1, payAmountNum / totalPayable) : 0

  const createPayment = useCreatePayment()
  const { data: ledgerOthers = [] } = useLedgerOthers()
  const createPaymentOther = useCreatePaymentOther()

  // Resit fee auto-fill (get-resit-fee.md) — picking the resit ledger in any
  // Ledger row fills that row's amount from the backend and locks it, same
  // as the legacy page's txtAmount.Enabled = false. The fee is always UGX,
  // and the API needs a real studentGuid (an applicant-only record can't owe
  // a resit fee), so both are checked again on submit in otherSaveEntry.
  const resitLedgerGuid = ledgerOthers.find(isResitLedger)?.ledgerOthersGuid ?? null
  const hasResitRow = !!resitLedgerGuid && otherLedgerRows.some(r => r.ledgerOthersGuid === resitLedgerGuid)
  const {
    data: resitFeeData, isFetching: isResitFeeLoading, isError: isResitFeeError, error: resitFeeError,
  } = useResitFee(studentGuid, selectedApplicationGuid, activePayTab === 'other' && hasResitRow)
  // The locked amount stays the API's total; units/semesters only explain it.
  const resitFee = resitFeeData?.amount
  const resitFeeErrorMsg = resitFeeError instanceof Error ? resitFeeError.message : 'Could not fetch the resit fee.'
  useEffect(() => {
    if (!resitLedgerGuid || resitFee === undefined) return
    const amount = String(resitFee)
    setOtherLedgerRows(prev => prev.some(r => r.ledgerOthersGuid === resitLedgerGuid && r.amount !== amount)
      ? prev.map(r => r.ledgerOthersGuid === resitLedgerGuid ? { ...r, amount } : r)
      : prev)
  }, [resitFee, resitLedgerGuid, hasResitRow])

  // Grievance fee (get-grievance-fee.md) — picking the grievance ledger
  // defaults that row's amount to one unit's fee and shows the per-unit
  // rule. Unlike resit the amount stays editable: the cashier may pay for
  // several units at once, and the server only accepts a positive multiple.
  const grievanceLedgerGuid = findGrievanceLedger(ledgerOthers)?.ledgerOthersGuid ?? null
  const hasGrievanceRow = !!grievanceLedgerGuid && otherLedgerRows.some(r => r.ledgerOthersGuid === grievanceLedgerGuid)
  const {
    data: grievanceFeeData, isFetching: isGrievanceFeeLoading, isError: isGrievanceFeeError, error: grievanceFeeError,
  } = useGrievanceFee(activePayTab === 'other' && hasGrievanceRow)
  const grievanceUnitFee = grievanceFeeData?.unitFeeAmount && grievanceFeeData.unitFeeAmount > 0 ? grievanceFeeData.unitFeeAmount : 0
  const grievanceFeeErrorMsg = grievanceFeeError instanceof Error ? grievanceFeeError.message : 'Could not fetch the grievance fee.'
  // Rows switched onto the grievance ledger before the fee had loaded: they
  // get the default once, when it arrives — never refilled after the cashier
  // clears the field to type their own amount.
  const grievanceDefaultPendingRef = useRef<Set<number>>(new Set())
  // A rejected grievance amount, shown under that row (client check or the
  // server's 400). Cleared on any edit to the ledger rows.
  const [grievanceRowError, setGrievanceRowError] = useState<{ rowId: number; msg: string } | null>(null)
  useEffect(() => {
    const pending = grievanceDefaultPendingRef.current
    if (!grievanceUnitFee || !grievanceLedgerGuid || pending.size === 0) return
    const amount = String(grievanceUnitFee)
    setOtherLedgerRows(prev => prev.map(r => (pending.has(r.id) && r.ledgerOthersGuid === grievanceLedgerGuid && r.amount === '' ? { ...r, amount } : r)))
    pending.clear()
  }, [grievanceUnitFee, grievanceLedgerGuid])
  const isGrievanceMultiple = (amount: number) =>
    !grievanceUnitFee || (amount > 0 && Math.abs(amount / grievanceUnitFee - Math.round(amount / grievanceUnitFee)) < 1e-9)

  // Penalty fee preview (step 3b, get-penalty-fee.md) — picking the class
  // test or coursework penalty ledger shows its price and what the student
  // has paid this intake, as returned. The amount stays editable and must be
  // a multiple of unitAmount. There's no maximum: the cap was removed
  // (2026-12-01).
  const ctLedgerGuid = findPenaltyLedger(ledgerOthers, 'ClassTest')?.ledgerOthersGuid ?? null
  const cwLedgerGuid = findPenaltyLedger(ledgerOthers, 'Coursework')?.ledgerOthersGuid ?? null
  const hasCtRow = !!ctLedgerGuid && otherLedgerRows.some(r => r.ledgerOthersGuid === ctLedgerGuid)
  const hasCwRow = !!cwLedgerGuid && otherLedgerRows.some(r => r.ledgerOthersGuid === cwLedgerGuid)
  const ctPenalty = usePenaltyFee('ClassTest', studentGuid, activePayTab === 'other' && hasCtRow)
  const cwPenalty = usePenaltyFee('Coursework', studentGuid, activePayTab === 'other' && hasCwRow)
  // A rejected penalty amount, shown under that row (client check or the
  // server's 400). Cleared on any edit to the ledger rows.
  const [penaltyRowError, setPenaltyRowError] = useState<{ rowId: number; msg: string } | null>(null)
  // Rows switched onto a penalty ledger before its preview had loaded (row id
  // → ledger): they get totalAmount once, when it arrives — never refilled
  // after the cashier clears the field to type their own amount.
  const penaltyDefaultPendingRef = useRef<Map<number, string>>(new Map())
  const ctTotal = ctPenalty.data?.totalAmount
  const cwTotal = cwPenalty.data?.totalAmount
  useEffect(() => {
    const pending = penaltyDefaultPendingRef.current
    if (pending.size === 0) return
    const totals = new Map<string, number>()
    if (ctLedgerGuid && ctTotal !== undefined) totals.set(ctLedgerGuid, ctTotal)
    if (cwLedgerGuid && cwTotal !== undefined) totals.set(cwLedgerGuid, cwTotal)
    const ready = [...pending].filter(([, ledger]) => totals.has(ledger))
    if (ready.length === 0) return
    ready.forEach(([id]) => pending.delete(id))
    setOtherLedgerRows(prev => prev.map(r => {
      const ledger = ready.find(([id]) => id === r.id)?.[1]
      if (!ledger || r.ledgerOthersGuid !== ledger || r.amount !== '') return r
      const total = totals.get(ledger) ?? 0
      return total > 0 ? { ...r, amount: String(total) } : r
    }))
  }, [ctTotal, cwTotal, ctLedgerGuid, cwLedgerGuid])
  function penaltyFor(ledgerOthersGuid: string) {
    if (ctLedgerGuid && ledgerOthersGuid === ctLedgerGuid) return { label: 'Class test', query: ctPenalty }
    if (cwLedgerGuid && ledgerOthersGuid === cwLedgerGuid) return { label: 'Coursework', query: cwPenalty }
    return null
  }
  // The client-side form of the server's rule, so the cashier fixes the
  // amount in place: null when it's fine (or the preview isn't in yet).
  function penaltyAmountError(ledgerOthersGuid: string, amount: number): string | null {
    const fee = penaltyFor(ledgerOthersGuid)?.query.data
    if (!fee) return null
    const fmt = (n: number) => n.toLocaleString('en-US')
    if (fee.unitAmount > 0 && Math.abs(amount / fee.unitAmount - Math.round(amount / fee.unitAmount)) >= 1e-9) return `Enter a multiple of ${fmt(fee.unitAmount)}.`
    return null
  }

  function handleSearchClick() {
    const term = search.trim()
    if (!term) { showToast('Please enter a student number or name.', 'warn'); return }
    if (term.length < MIN_SEARCH_CHARS) { showToast(`Search term must be at least ${MIN_SEARCH_CHARS} characters.`, 'warn'); return }
    setCommittedSearch(term)
  }

  function resetPaymentForm() {
    setAmount('')
    setCurrencyGuid('')
    currencyTouchedRef.current = false
    setPayDate(todayYmd())
    setPayType('1')
    setReceiptBookGuid('')
    setProcBankGuid('')
    setBankRef('')
    setRemarks('')
    setReceipt(null)
    setPayErrors({})
  }

  function resetAdjustmentForm() {
    setPaymentAdvanceGuid('')
    setAdjCurrencyGuid(getDefaultFinanceCurrencyGuid(currencies))
    setAdjAmount('')
    setAdjustmentDate(todayYmd())
    setAdjRemarks('')
    setAdjErrors({})
  }

  function resetOtherForm() {
    setOtherLedgerRows([{ id: nextOtherRowIdRef.current++, ledgerOthersGuid: '', amount: '' }])
    setOtherPayDate(todayYmd())
    setOtherIsAdvance(false)
    setSelectedAdvance(null)
    setOtherPayType('1')
    setOtherReceiptBookGuid('')
    setOtherProcBankGuid('')
    setOtherCurrencyGuid(getDefaultFinanceCurrencyGuid(currencies))
    setOtherRemarks('')
    setOtherErrors({})
  }

  // Other Payment's own currency picker has no ledger to default off of the
  // way Tuition's does (see that tab's own currencyGuid effect) — just
  // Finance's own default (UGX) once the currency list loads, rather than
  // sitting blank. Only fires while nothing's been picked yet (an advance
  // draw-down's own currency, set in selectAdvanceDeposit above, or a
  // manual pick both take priority).
  useEffect(() => {
    if (!otherCurrencyGuid && currencies.length > 0) setOtherCurrencyGuid(getDefaultFinanceCurrencyGuid(currencies))
  }, [otherCurrencyGuid, currencies])

  // Checking the box just flips the flag straight away now (2026-09-09 —
  // moved from a popup picker to an inline table, see the "Advance Payment"
  // block below) and reveals the deposit-picker table; nothing's selected
  // yet until a row in it is clicked. Unchecking clears both right away.
  function toggleAdvancePayment(checked: boolean) {
    setOtherIsAdvance(checked)
    if (!checked) setSelectedAdvance(null)
  }

  function selectAdvanceDeposit(advance: AdvanceDepositSummary) {
    // Clicking the already-selected row again deselects it — the table has
    // no separate "clear" affordance, so the same radio/row that picked a
    // deposit is what un-picks it too. Currency goes back to blank (the
    // Currency effect below re-defaults it) rather than left sitting on the
    // now-abandoned deposit's own currency.
    if (advance.paymentAdvanceGuid === selectedAdvance?.paymentAdvanceGuid) {
      setSelectedAdvance(null)
      setOtherCurrencyGuid('')
      return
    }
    setSelectedAdvance(advance)
    // Currency should normally stay as-is (CreatePaymentOther draws down in
    // the deposit's own currency) — the amount to draw is whatever the
    // cashier has already keyed into the Ledger/Ledger Amount table's rows
    // (otherLedgerRowsTotal), validated against this deposit's balance at
    // submit time in otherSaveEntry() rather than pre-filled here.
    setOtherCurrencyGuid(advance.currencyGuid)
  }

  // No edit/delete here, unlike Tuition's receipt — the legacy Other
  // Payment reference screen's own "Paid Fee Details" table has no edit/
  // delete affordance, so this stays a flat append-only log to match; each
  // successful submit appends the real result (post-payment-other.md) to it.
  // Loops the Ledger/Ledger Amount table, firing one real
  // CreatePaymentOther call per valid row (ledger picked + amount > 0) — N
  // rows means N sequential calls sharing every other field (currency/date/
  // receipt book/bank/remarks), each sent as its own single-entry `lines`
  // array (see PaymentOtherInput's own comment: the endpoint itself now
  // accepts several lines under one call/receipt, as of 2026-09-10, but
  // this page still claims one receipt per row rather than batching every
  // valid row into one call). Sequential rather than Promise.all so a
  // mid-batch failure stops cleanly instead of leaving a partial,
  // hard-to-reconcile set of receipts firing concurrently; rows that
  // already succeeded stay recorded (both here and on the server) even if a
  // later row fails — only the table itself is left as-is for the cashier
  // to fix and retry the remainder.
  async function otherSaveEntry() {
    if (!profile || !selectedApplicationGuid) return
    // Field checks show inline: ledger-table problems under the ledger rows,
    // the rest under their own field.
    const fail = (field: string, msg: string) => { const e = { [field]: msg }; setOtherErrors(e); scrollToFirstError(e) }
    setOtherErrors({})

    // Resit row checks run first — their amount is locked, so the generic
    // "needs an amount greater than 0" message below would be misleading.
    if (hasResitRow) {
      if (!studentGuid) { fail('ledgers', 'The resit fee can only be collected from a registered student.'); return }
      if (isResitFeeLoading) { fail('ledgers', 'Still fetching the resit fee — please wait a moment.'); return }
      if (isResitFeeError) { fail('ledgers', resitFeeErrorMsg); return }
      if (resitFee === 0) { fail('ledgers', 'This student has no resit fee to pay. Remove the resit ledger row.'); return }
      const currencyCode = currencies.find(c => c.currencyGuid === otherCurrencyGuid)?.currencyCode
      if (currencyCode && currencyCode !== 'UGX') { fail('currency', 'The resit fee is in UGX — switch the currency to UGX.'); return }
    }

    const validRows = otherLedgerRows.filter(r => r.ledgerOthersGuid && parseFloat(r.amount) > 0)
    const ledgerNoAmount = otherLedgerRows.find(r => r.ledgerOthersGuid && !(parseFloat(r.amount) > 0))
    const amountNoLedger = otherLedgerRows.find(r => !r.ledgerOthersGuid && parseFloat(r.amount) > 0)
    // Backstop only — the dropdown already excludes a ledger picked in
    // another row, so this shouldn't normally be reachable.
    const seenLedgers = new Set<string>()
    const duplicateLedger = validRows.find(r => {
      if (seenLedgers.has(r.ledgerOthersGuid)) return true
      seenLedgers.add(r.ledgerOthersGuid)
      return false
    })
    if (validRows.length === 0) { fail('ledgers', 'Add at least one ledger with an amount greater than 0.'); return }
    if (duplicateLedger) {
      const name = ledgerOthers.find(l => l.ledgerOthersGuid === duplicateLedger.ledgerOthersGuid)?.ledgerName ?? 'That ledger'
      fail('ledgers', `${name} is added more than once — each ledger can only appear in one row.`)
      return
    }
    if (ledgerNoAmount) { fail('ledgers', 'Every ledger row needs an amount greater than 0.'); return }
    if (amountNoLedger) { fail('ledgers', 'Every amount entered needs a ledger selected.'); return }
    // Grievance amount must be a whole number of unit fees (the server
    // rejects anything else); caught here so the cashier fixes it in place.
    const badGrievanceRow = grievanceLedgerGuid
      ? validRows.find(r => r.ledgerOthersGuid === grievanceLedgerGuid && !isGrievanceMultiple(parseFloat(r.amount)))
      : undefined
    if (badGrievanceRow) {
      setGrievanceRowError({ rowId: badGrievanceRow.id, msg: `Enter a multiple of ${grievanceUnitFee.toLocaleString('en-US')} (one unit is UGX ${grievanceUnitFee.toLocaleString('en-US')}).` })
      return
    }
    // Penalty rows: a multiple of unitAmount.
    for (const r of validRows) {
      const msg = penaltyAmountError(r.ledgerOthersGuid, parseFloat(r.amount))
      if (msg) { setPenaltyRowError({ rowId: r.id, msg }); return }
    }
    if (!otherCurrencyGuid) { fail('currency', 'Please select a currency.'); return }
    if (!otherPayDate) { fail('payDate', 'Payment date is required.'); return }
    const payTypeNum = Number(otherPayType)
    const showOtherBankFields = payTypeNum > 1

    // Advance mode: draw down against the selected deposit's own
    // paymentAdvanceGuid instead of claiming a new receipt — no receipt
    // book/bank needed (the money was already receipted when the advance
    // was deposited), same reasoning PaymentOtherInput's own comment gives.
    // Checked against the TABLE'S TOTAL now, since every row draws from the
    // same single deposit.
    if (otherIsAdvance) {
      if (!selectedAdvance) { fail('advance', 'Please select an advance deposit to draw from.'); return }
      if (otherLedgerRowsTotal > selectedAdvance.balance) { fail('advance', `Total exceeds this deposit's remaining balance (${selectedAdvance.balance.toLocaleString()}).`); return }
    } else {
      const e: Record<string, string> = {}
      if (!otherReceiptBookGuid) e.receiptBook = 'Please select a receipt book.'
      if (showOtherBankFields && !otherProcBankGuid) e.bank = 'Please select a bank.'
      if (Object.keys(e).length) { setOtherErrors(e); scrollToFirstError(e); return }
    }

    const currencyCode = currencies.find(c => c.currencyGuid === otherCurrencyGuid)?.currencyCode ?? ''

    setIsSavingOtherBatch(true)
    setGrievanceRowError(null)
    setPenaltyRowError(null)
    setOtherReceiptCard(null)
    // Captured before resetOtherForm clears them — the receipt card shows them.
    const methodLabel = otherIsAdvance ? 'Advance draw-down' : (PAY_TYPE_LABELS[payTypeNum] ?? `Type ${payTypeNum}`)
    const sourceLabel = otherIsAdvance && selectedAdvance ? `Advance deposit ${selectedAdvance.advPaymentCode}` : null
    const receiptLines: OtherReceiptLine[] = []
    let receiptTotal = 0
    const succeededIds: number[] = []
    let currentRowId: number | null = null
    try {
      for (const row of validRows) {
        currentRowId = row.id
        const ledgerName = ledgerOthers.find(l => l.ledgerOthersGuid === row.ledgerOthersGuid)?.ledgerName ?? '—'
        const result = await createPaymentOther.mutateAsync({
          applicationGuid: selectedApplicationGuid,
          studentGuid,
          lines: [{ ledgerOthersGuid: row.ledgerOthersGuid, amount: parseFloat(row.amount) }],
          currencyGuid: otherCurrencyGuid,
          payDate: otherPayDate,
          payType: payTypeNum,
          remarks: otherRemarks.trim() || null,
          receiptBookGuid: otherIsAdvance ? null : otherReceiptBookGuid,
          procBankGuid: otherIsAdvance ? null : (showOtherBankFields ? otherProcBankGuid : null),
          paymentAdvanceGuid: otherIsAdvance ? selectedAdvance?.paymentAdvanceGuid ?? null : null,
        })
        succeededIds.push(row.id)
        setOtherPayments(prev => [...prev, {
          id: result.paymentOtherGuid,
          code: result.paymentCode,
          receiptNo: result.receipt,
          payDate: otherPayDate, ledgerName, amount: String(result.amount), currencyCode,
        }])
        // receipt is null when drawn from an advance deposit — nothing to print.
        receiptLines.push({
          paymentOtherGuid: result.paymentOtherGuid,
          paymentCode: result.paymentCode,
          receipt: result.receipt ?? null,
          ledgerName,
          amount: fmtMoney(currencyCode, result.amount),
        })
        receiptTotal += result.amount
      }
      // Inline receipt card, same as a tuition payment (no success popup).
      setOtherReceiptCard({
        name: profile ? applicantName(profile) : '—',
        refNo: profile?.appRefNo ?? '—',
        prog: programName ?? '—',
        method: methodLabel,
        source: sourceLabel,
        date: formatDateTime(new Date()),
        total: fmtMoney(currencyCode, receiptTotal),
        lines: receiptLines,
      })
      resetOtherForm()
    } catch (error) {
      // Drop only the rows that already succeeded before the failure —
      // whatever's left (the failed row plus anything after it) stays in
      // the table so the cashier can fix and retry just those.
      setOtherLedgerRows(prev => {
        const remaining = prev.filter(r => !succeededIds.includes(r.id))
        return remaining.length > 0 ? remaining : [{ id: nextOtherRowIdRef.current++, ledgerOthersGuid: '', amount: '' }]
      })
      const msg = error instanceof Error ? error.message : 'Failed to save other payment. Please try again.'
      // Grievance amount refused by the server: show it under that row so
      // the cashier can re-enter a multiple of the unit fee.
      if (currentRowId !== null && /grievance fee amount must be a multiple/i.test(msg)) {
        setGrievanceRowError({ rowId: currentRowId, msg })
      } else if (isPayDateError(msg)) {
        // e.g. "Cash payments must be dated today." — goes under the date.
        const e = { payDate: msg }
        setOtherErrors(e)
        scrollToFirstError(e)
      } else {
        setFailure({ title: "Couldn't Save Payment", msg })
      }
    } finally {
      setIsSavingOtherBatch(false)
    }
  }

  // Same jump as the header's Change Student button.
  function focusStudentSearch() {
    searchBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const input = searchBoxRef.current?.querySelector('input')
    input?.focus({ preventScroll: true })
    input?.select()
  }
  // Receipt cards' "Next Student": unload the student — details,
  // receipt card and forms, the same state selectStudent resets — then jump
  // to an empty search box.
  function searchAnotherStudent() {
    setSelectedApplicationGuid(null)
    setSelectedStudentGuidHint(null)
    setSearch('')
    setCommittedSearch('')
    setActivePayTab('tuition')
    setTuitionMode('payment')
    resetPaymentForm()
    resetAdjustmentForm()
    setOtherPayments([])
    resetOtherForm()
    setOtherReceiptCard(null)
    setSuccessModal(null)
    // After the student's sections unmount, so the scroll lands on the box.
    requestAnimationFrame(focusStudentSearch)
  }

  function selectStudent(applicationGuid: string, name: string, studentGuidHint: string | null) {
    setSelectedApplicationGuid(applicationGuid)
    setSelectedStudentGuidHint(studentGuidHint)
    setSearch(name)
    setCommittedSearch('')
    setSearchFocused(false)
    setActivePayTab('tuition')
    setTuitionMode('payment')
    resetPaymentForm()
    resetAdjustmentForm()
    setOtherPayments([])
    resetOtherForm()
    setOtherReceiptCard(null)
    setSuccessModal(null)
    if (name) showToast(`Loaded: ${name}`, 'success')
  }

  // Opened as /finance/payment-console?applicationGuid=…&studentGuid=…&name=…
  // (Student Statement's "Back to Payment Console"): reopen that student.
  // Read from window.location after mount — useSearchParams would need a
  // Suspense boundary in the static build. Runs once, on mount only.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const applicationGuid = params.get('applicationGuid')
    if (applicationGuid) selectStudent(applicationGuid, params.get('name') ?? '', params.get('studentGuid'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Smooth-scrolls the student card into view once it actually renders —
  // can't scroll straight from selectStudent() itself, since that card is
  // gated on `profile &&` and mainAreaRef isn't attached to anything until
  // this state change's own re-render has committed. Double
  // requestAnimationFrame defers the call until the browser has painted a
  // settled layout (one rAF for React's own post-commit paint, a second so
  // a same-tick reflow from the profile query's first data isn't still
  // pending) — a plain call right in the effect body risked measuring
  // against a not-yet-settled box.
  useEffect(() => {
    if (!selectedApplicationGuid) return
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        mainAreaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    })
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2) }
  }, [selectedApplicationGuid])

  const showBankFields = Number(payType) > 1

  // CreatePaymentCommandValidator (post-payment.md › Validation), checked all
  // at once and shown inline under each field.
  function validatePayment(): Record<string, string> {
    const e: Record<string, string> = {}
    // 0 is a legal amount here — unlike every other create in this module,
    // per the flow doc: "tuition create-payment accepts amount: 0 — it
    // books a pure-discount settlement that moves no cash. Do not block it
    // client-side." Only reject a blank field or a genuinely negative
    // number; parseFloat('') || 0 would otherwise silently treat a blank
    // field as an intentional 0, so the emptiness check comes first.
    const amt = parseFloat(amount)
    if (!amount.trim()) e.amount = 'Amount is required.'
    else if (isNaN(amt) || amt < 0) e.amount = 'Amount must be zero or greater.'
    if (!selectedCurrency) e.currencyGuid = 'Please select the currency received.'
    if (!payDate) e.payDate = 'Payment date is required.'
    if (!PAY_TYPE_LABELS[Number(payType)]) e.payType = 'Invalid payment type.'
    if (!receiptBookGuid) e.receiptBookGuid = 'Please select a receipt book.'
    if (showBankFields && !procBankGuid) e.procBankGuid = 'Bank account is required for non-cash payments.'
    return e
  }

  // Field a create-payment rejection belongs to, from its documented message
  // (post-payment.md › Validation and Business rules). null = not a field
  // problem (e.g. a missing exchange rate is a Finance-admin setup issue).
  function payErrorField(code: string | undefined, msg: string): string | null {
    if (code === 'amount_exceeds_program_outstanding') return 'amount'
    // Out-of-range date, or a past-dated Cash payment.
    if (isPayDateError(msg)) return 'payDate'
    if (/receipt book/i.test(msg)) return 'receiptBookGuid'
    if (/^bank|bank account/i.test(msg)) return 'procBankGuid'
    if (/^currency not found/i.test(msg)) return 'currencyGuid'
    if (/payment type/i.test(msg)) return 'payType'
    return null
  }

  function handleSave(confirmOverride = false) {
    if (!profile || !selectedApplicationGuid) { showToast('Please select a student first.', 'warn'); return }
    const errs = validatePayment()
    setPayErrors(errs)
    if (Object.keys(errs).length || !selectedCurrency) { scrollToFirstError(errs); return }
    const amt = parseFloat(amount)
    const payTypeNum = Number(payType)

    createPayment.mutate(
      {
        applicationGuid: selectedApplicationGuid,
        studentGuid,
        amount: amt,
        currencyGuid: selectedCurrency.currencyGuid,
        receiptBookGuid,
        payDate,
        payType: payTypeNum,
        procBankGuid: showBankFields ? procBankGuid : null,
        remarks: remarks.trim() || null,
        confirmOverride,
      },
      {
        onSuccess: result => {
          const now = new Date()
          setReceipt({
            paymentGuid: result.paymentGuid,
            ref: result.receipt,
            code: result.paymentCode,
            name: applicantName(profile),
            refNo: profile.appRefNo,
            prog: programName ?? '—',
            method: PAY_TYPE_LABELS[payTypeNum] ?? `Type ${payTypeNum}`,
            date: formatDateTime(now),
            amount: fmtMoney(selectedCurrency.currencyCode, amt),
            allocated: fmtMoney(selectedCurrency.currencyCode, Math.max(0, amt - result.balance)),
            balance: fmtMoney(selectedCurrency.currencyCode, result.balance),
            hasLeftover: result.balance > 0,
            advanceMessage: result.advanceMessage,
            reRegistrationWarning: result.reRegistrationWarning,
          })
          // Step 3/7 (outstanding-ledgers, payment-history) already refetch
          // via useCreatePayment's onSuccess invalidation — clear Step 5's
          // own allocation preview here, per the flow doc, so it doesn't
          // keep showing the just-spent amount's stale allocation next to
          // the fresh receipt.
          setAmount('')
          setCurrencyGuid('')
          currencyTouchedRef.current = false
          // No success popup or toast for tuition — the receipt card below
          // already shows the same figures and notices (see the receiptRef
          // effect, which scrolls to it).
        },
        onError: (error: Error) => {
          // 409 reregistration_required — the student is behind on results.
          // Per the flow doc: show the explanation in a confirm dialog, and
          // on confirm resubmit the identical body with confirmOverride: true.
          if (error instanceof AuthError && error.code === 'reregistration_required') {
            if (window.confirm(`${error.message}\n\nProceed with this payment anyway?`)) handleSave(true)
            return
          }
          const code = error instanceof AuthError ? error.code : undefined
          // 400 exchange_rate_missing — a missing rate for the pay date, not
          // an overpayment. Nothing was saved: show the message and run the
          // rate check again, which offers Add exchange rate.
          if (code === 'exchange_rate_missing') {
            setFailure({ title: "Couldn't Save Payment", msg: error.message })
            recheckExchangeRates()
            return
          }
          // 400 base_currency_not_configured — a system setup problem.
          if (code === 'base_currency_not_configured') {
            setFailure({ title: "Couldn't Save Payment", msg: `${error.message} Please contact an administrator.` })
            return
          }
          // A rejection about one field (receipt book exhausted / wrong
          // category, bank, currency, amount over the programme's maximum)
          // goes under that field, so the cashier can fix it and resubmit.
          const field = payErrorField(code, error.message || '')
          if (field) {
            const e = { [field]: error.message }
            setPayErrors(prev => ({ ...prev, ...e }))
            scrollToFirstError(e)
            return
          }
          // concurrent_update: useCreatePayment has already refetched the
          // outstanding grid and the preview — the message tells the cashier.
          setFailure({ title: "Couldn't Save Payment", msg: error.message || 'Failed to save payment. Please try again.' })
        },
      },
    )
  }

  // Submit handler for Apply Advance (tuitionMode === 'adjustment') — ported
  // as-is from the standalone Payment Console Adjustments page's own
  // handleSubmit.
  function handleSubmitAdjustment() {
    if (!profile || !selectedApplicationGuid) return
    const amt = parseFloat(adjAmount)
    // Currency and date are view-only (they follow the deposit / today), so
    // those two checks are backstops shown above the buttons.
    const e: Record<string, string> = {}
    if (!selectedDeposit) e.general = 'Please select an advance deposit to draw from.'
    else if (!adjCurrencyGuid) e.general = 'Please select a currency.'
    else if (!adjustmentDate) e.general = 'Please select an adjustment date.'
    if (!adjAmount.trim() || isNaN(amt) || amt <= 0) e.amount = 'Amount must be greater than 0.'
    setAdjErrors(e)
    if (Object.keys(e).length || !selectedDeposit) { scrollToFirstError(e); return }

    createAdjustment.mutate(
      {
        paymentAdvanceGuid: selectedDeposit.paymentAdvanceGuid,
        applicationGuid: selectedApplicationGuid,
        input: { amount: amt, currencyGuid: adjCurrencyGuid, adjustmentDate, remarks: adjRemarks.trim() || null },
      },
      {
        onSuccess: result => {
          setSuccessModal({
            title: 'Adjustment Recorded',
            rows: [
              ['Adjustment Code', result.adjustmentCode ?? '—'],
              ['Applied', `${currencies.find(c => c.currencyGuid === adjCurrencyGuid)?.currencyName ?? ''} ${fmtAmt(result.adjustedAmount)}`.trim()],
              ['Receipt', result.receipt],
              ['Remaining Deposit Balance', `${selectedDeposit.currencyCode} ${fmtAmt(result.remainingAdvanceBalance)}`],
            ],
            notices: result.newAdvanceMessage ? [result.newAdvanceMessage] : undefined,
          })
          resetAdjustmentForm()
        },
        onError: (error: Error) => {
          // Business-rule rejections (exhausted balance, missing exchange
          // rate, nothing outstanding, concurrent settlement, …) all come
          // back as a plain message on the generic-failure branch — surface
          // it as-is rather than a generic "failed" toast.
          setFailure({ title: "Couldn't Apply Advance", msg: error.message || 'Failed to record adjustment. Please try again.' })
        },
      },
    )
  }

  return (
    <>
      {/* id scopes the .g2 override in globals.css to just this page's outer
          Left-form/Right-preview split — same "direct-child combinator, not
          a plain descendant selector" reasoning as #page-payment's own .g2
          override, so Step 3's inner 2-column field grids (Amount/Currency,
          Payment Date/Method) don't get caught by it too. */}
      <div className="page active" id="page-payment-console">

        <div className="pg-hdr">
          <div>
            <div className="pg-title">Payment Collection Console</div>
            <div className="pg-sub">Search student → view outstanding balance → record payment → server-computed allocation</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {/* Student-level actions sit in the page header once a student
                is loaded (Main.dc.html) — Payment History was a button on
                the old blue student card. Change Student jumps back to the
                search box with it focused. */}
            {profile && selectedApplicationGuid && (
              <>
                <button className="btn btn-neu btn-sm" onClick={openPaymentHistory}>
                  <i className="lni lni-folder"></i> Payment History
                </button>
                <button
                  className="btn btn-neu btn-sm"
                  onClick={focusStudentSearch}
                >
                  <i className="lni lni-search-alt"></i> Change Student
                </button>
              </>
            )}
            {/* Toggles the Exchange Rate bar below — per the redesign, rates
                move behind this button instead of always showing, so the
                page opens straight to Student Search. */}
            <button className={`btn btn-sm ${showExchangeRates ? 'btn-primary' : 'btn-neu'}`} onClick={() => setShowExchangeRates(v => !v)}>
              <i className="lni lni-money-protection"></i> Exchange Rates
            </button>          </div>
        </div>

        {showExchangeRates && (
          <div className="card flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-[7px] font-bold text-g700" style={{ fontSize: 'var(--fs-sm)' }}>
              <i className="lni lni-money-protection"></i> Today&apos;s Exchange Rates
              <span className="badge badge-blue text-[10px]">Daily Rate</span>
            </div>
            {/* Read-only — a missing rate is entered via the popup, an
                already-set one is corrected on Exchange Rate Management. */}
            {[
              { code: 'USD', currency: usdCurrency },
              { code: 'KSH', currency: kesCurrency },
            ].map(({ code, currency }) => {
              const rate = currency ? todayRateByCurrency.get(currency.currencyGuid)?.exRate : undefined
              return (
                <div key={code} className="flex items-center gap-[6px] flex-wrap text-[var(--fs-sm)]">
                  <span className="text-muted">1 {code} =</span>
                  {!currency ? (
                    <span className="text-g400" style={{ fontSize: 12 }}>not in Currency Master</span>
                  ) : todayRatesQuery.isLoading ? (
                    <span className="text-g400" style={{ fontSize: 12 }}>Loading…</span>
                  ) : todayRatesQuery.isError ? (
                    <span className="text-clr-red" style={{ fontSize: 12 }}><i className="lni lni-warning" /> Couldn&apos;t load</span>
                  ) : rate != null ? (
                    <span className="font-bold" style={{ fontSize: 13, color: 'var(--b800)' }}>{rate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  ) : (
                    <button
                      className="btn btn-sm"
                      style={{ background: 'var(--amber-bg)', border: '1px solid var(--amber-bd)', color: 'var(--amber)', padding: '2px 8px', gap: 4 }}
                      onClick={() => openRateModal(currency.currencyGuid)}
                      title={`No ${code} rate for today — click to enter it`}
                    >
                      <i className="lni lni-pencil" style={{ fontSize: 11 }} /> Set {code} rate
                    </button>
                  )}
                  <span className="badge badge-gold">{baseCurrency?.currencyCode ?? 'UGX'}</span>
                </div>
              )
            })}
            <div className="flex items-center gap-[7px] flex-wrap" style={{ marginLeft: 'auto' }}>
              <button
                className="btn btn-primary btn-sm"
                style={{ gap: 5 }}
                onClick={() => {
                  // Both of today's rates already set — nothing to enter here.
                  const usdSet = !!usdCurrency && todayRateByCurrency.has(usdCurrency.currencyGuid)
                  const kesSet = !!kesCurrency && todayRateByCurrency.has(kesCurrency.currencyGuid)
                  if (usdSet && kesSet) { setRatesSetNote(true); return }
                  openRateModal((usdRateMissing ? usdCurrency : kesRateMissing ? kesCurrency : undefined)?.currencyGuid)
                }}
                disabled={rateCurrencies.length === 0}
              >
                <i className="lni lni-plus" style={{ fontSize: 12 }} /> Set Exchange Rate
              </button>
            </div>
            {ratesSetNote && <RatesAlreadySetNote codes={['USD', 'KSH']} onDismiss={() => setRatesSetNote(false)} />}
          </div>
        )}

        {/* Student Search — its own full-width bar (sketch: "Student Search"),
            split out from the profile card below it so a cashier can search
            without the profile summary's extra height in the way. */}
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-search-alt"></i></span> Student Search</div>
          </div>
          <div className="fg" style={{ marginBottom: 0, position: 'relative' }} ref={searchBoxRef}>
            <div className="lbl">Search by Applicant Name, Ref No, Phone, or Email <span className="req">*</span></div>
            <div className="flex gap-2 flex-wrap">
              <div className="inp-wrap" style={{ flex: 1, minWidth: 180 }}>
                <span className="inp-icon"><i className="lni lni-search-alt"></i></span>
                <input
                  className="ctrl"
                  type="text"
                  placeholder="e.g. APP20222/667 or Tumukunde Alice"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  onFocus={() => setSearchFocused(true)}
                  onKeyDown={e => { if (e.key === 'Enter') handleSearchClick() }}
                />
              </div>
              <button
                type="button"
                className="btn btn-neu shrink-0"
                disabled={!search && !committedSearch}
                onClick={() => {
                  setSearch('')
                  setCommittedSearch('')
                  setSearchFocused(false)
                }}
              >
                <i className="lni lni-close"></i> Clear
              </button>
              {/* Search button commented out per request — the dropdown
                  already opens live on focus/typing (browse-all when empty,
                  narrowed as you type) and Enter still commits the search
                  via the input's own onKeyDown above, so the button was
                  redundant. handleSearchClick kept as-is for that Enter path. */}
              {/* <button className="btn btn-primary" onClick={handleSearchClick}><i className="lni lni-search-alt"></i> Search</button> */}
            </div>

            {/* Dropdown: opens on focus (empty box lists every application,
                per PaymentConsoleStudentSearch.bru's "omit searchTerm to browse all"),
                closes on outside click via the searchBoxRef effect above
                or on picking a result. Floats over the page below the
                input row rather than pushing content down, since "list
                all" can return many rows. */}
            {searchFocused && (
              <div
                className="mt-1"
                style={{
                  position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20,
                  background: 'var(--white)', border: '1.5px solid var(--b200)', borderRadius: 'var(--rsm)',
                  boxShadow: 'var(--neu-out)', maxHeight: 260, overflowY: 'auto',
                }}
                onScroll={handleSearchResultsScroll}
              >
                {/* matches.length === 0 gates the loading/error/empty states
                    below — isSearching (useInfiniteQuery's isFetching) also
                    goes true for a load-more fetch, which must not blank out
                    an already-loaded list; isFetchingNextPage's own row
                    further down covers that case instead. */}
                {searchTooShort ? (
                  <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>
                    Type at least {MIN_SEARCH_CHARS} characters to search.
                  </div>
                ) : <>
                {isSearching && matches.length === 0 && <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>Searching…</div>}
                {!isSearching && isSearchError && matches.length === 0 && (
                  <div className="text-clr-red px-3 py-2" style={{ fontSize: 12.5 }}>
                    <i className="lni lni-warning"></i> {studentLookupErrorMessage(searchError, 'search', 'Search failed. Please try again.')}
                  </div>
                )}
                {!isSearching && !isSearchError && matches.length === 0 && (
                  <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>
                    {committedSearch ? 'No matching applications found.' : 'No applications found.'}
                  </div>
                )}
                {matches.map(a => (
                  <div
                    key={a.applicationGuid}
                    className="cursor-pointer px-3 py-2 hover:bg-b50 border-b border-g100 last:border-b-0"
                    onClick={() => selectStudent(a.applicationGuid, searchResultName(a), a.studentGuid)}
                  >
                    <div className="font-bold">{searchResultName(a)}</div>
                    <div className="text-g500" style={{ fontSize: 11 }}>{a.appRefNo} · {a.phone ?? '—'} · {a.emailId ?? '—'}</div>
                  </div>
                ))}
                {isFetchingNextPage && (
                  <div className="text-g400 px-3 py-2 text-center" style={{ fontSize: 11.5 }}>
                    <i className="lni lni-reload"></i> Loading more…
                  </div>
                )}
                </>}
              </div>
            )}
          </div>

          {isProfileLoading && selectedApplicationGuid && (
            <div className="mt-4 text-g400" style={{ fontSize: 12.5 }}>Loading applicant profile…</div>
          )}

          {isProfileError && selectedApplicationGuid && (
            <div className="mt-4 text-clr-red" style={{ fontSize: 12.5 }}>
              <i className="lni lni-warning"></i> {studentLookupErrorMessage(profileError, 'profile', "Couldn't load this applicant's profile.")}
            </div>
          )}
        </div>

        {/* Redesigned body (sketch): a top-level Semester Payment / Other
            Payment switcher, then a narrow left column (Profile Details +
            Payment History, both inline now — not a full-width bar / modal
            any more) beside a wide right column holding whichever
            category's outstanding balance + form (+ receipt, for Tuition)
            is active. Replaces the old vertical "Payment Category" menu
            and the g2/g3 three-column split. */}
        {selectedApplicationGuid && (
        <>
          <div className="pc-tabs">
            <button
              className={`pc-tab-btn${activePayTab === 'tuition' ? ' active' : ''}`}
              onClick={() => setActivePayTab('tuition')}
            >
              <i className="lni lni-graduation"></i> Semester Payment
            </button>
            {/* NCHE and Guild are dropped from this page — they'll get
                their own pages later — so "Other Payment" is just the
                Other-category form now, no inner sub-tab switcher
                needed. */}
            <button
              className={`pc-tab-btn${activePayTab === 'other' ? ' active' : ''}`}
              onClick={() => setActivePayTab('other')}
            >
              <i className="lni lni-wallet"></i> Other Payment
            </button>
          </div>

          {/* Student card — full-width, single column above the 2-column
              body (2026-09-11, per request; was the left column's own top
              section, sharing one card with Payment History below it).
              Still gradient-on-brand/hero-styled, just promoted out of the
              grid instead of being pinned to one column's width. Also the
              scroll target selectStudent() lands on (see mainAreaRef's own
              comment) — it's the first thing after the tabs, so scrolling
              here brings the rest of the body (Payment History, Outstanding
              Balance/payment form) into view right behind it. */}
          {/* Student header (2026-11-02 redesign, per Main.dc.html): white
              card, identity on the left, programme-level figures on the
              right, every fact in one tinted row below. Same data and the
              same two actions as the old blue .pc-hero (which stays for
              Student Profile/Discount Allocation). */}
          {profile && (() => {
            const fullName = applicantName(profile)
            const intake = profile.intakeCode && profile.intakeCode !== 'null' ? profile.intakeCode : null
            const regStatus = profile.regStatusName?.trim() || null
            const regTone = regStatus && /yet|pending|not|block|hold/i.test(regStatus) ? 'amber' : 'green'
            const email = profile.emailId ?? profile.universityEmail ?? null
            const showProgramme = !isLedgersLoading && !!currentSemesterPayable && currentSemesterPayable.totalProgramAmount > 0
            const facts: { label: string; value: string | null | undefined; mono?: boolean }[] = [
              // Often the same number — shown once when they match.
              ...(profile.studentNum && profile.studentNum === profile.studentRegNo
                ? [{ label: 'Student / Reg. no.', value: profile.studentNum, mono: true }]
                : [
                    { label: 'Student no.', value: profile.studentNum, mono: true },
                    { label: 'Reg. no.', value: profile.studentRegNo, mono: true },
                  ]),
              { label: 'Semester', value: semesterLabel(semName) },
              { label: 'Intake', value: intake },
              { label: 'Batch · Year', value: [batchCode, profile.yearCode].filter(Boolean).join(' · ') || null },
              { label: 'Fee Structure', value: feeStructureName ?? profile.feeCode },
              { label: 'Phone', value: profile.phone },
              { label: 'Email', value: email },
              { label: 'Refugee', value: refugeeLabel(profile.refugee) },
              { label: 'Category', value: sponsorCategoryLabel(profile) },
            ]
            return (
            <section className="card pcx-student" aria-label="Student" ref={mainAreaRef}>
              <div className="pcx-student-top">
                <div className="pcx-student-id">
                  <StudentAvatar className="pcx-avatar" photoUrl={profile.photoUrl} initials={initialsFor(fullName)} name={fullName} />
                  <div className="min-w-0">
                    <div className="pcx-name-row">
                      <h2 className="pcx-name">{fullName}</h2>
                      {regStatus && <span className={`pcx-pill pcx-pill-${regTone}`}><span className="pcx-dot" aria-hidden="true"></span>{regStatus}</span>}
                      {isSponsored && <span className="pcx-pill pcx-pill-blue" title={profile.sponsorCategoryName ? `Sponsor category: ${profile.sponsorCategoryName}` : undefined}>Sponsored</span>}
                    </div>
                    <p className="pcx-sub">{programName ?? '—'}</p>
                    <div className="pcx-meta">
                      {intake && <span className="pcx-meta-chip">Intake <b>{intake}</b></span>}
                      <span className="pcx-meta-chip">Application <b className="tabular-nums">{profile.appRefNo}</b></span>
                    </div>
                  </div>
                </div>
                {showProgramme && (
                  <div className="pcx-figures">
                    <button type="button" className="pcx-figure pcx-figure-btn pcx-figure-due" onClick={() => setShowUpcomingSemesters(true)} title="See every semester's ledgers">
                      <span className="pcx-figure-lbl">Total outstanding <i className="lni lni-chevron-right" aria-hidden="true"></i></span>
                      {/* Always in the default currency, whatever the fee structure's is. */}
                      <span className="pcx-figure-val text-amber">{baseCurrency ? `${baseCurrency.currencyCode} ` : ''}{fmtAmt(totalProgramOutstanding)}</span>
                    </button>
                    {(payingNextSemester || semesterAmount > 0) && (() => {
                      const title = payingNextSemester ? nextSemester.semesterName : billedLabel ? 'Every semester billed so far, earlier arrears and paid lines included' : undefined
                      const body = <>
                        <span className="pcx-figure-lbl">
                          {payingNextSemester ? 'Selected semester paid' : billedLabel ? 'Billed to date paid' : 'Semester paid'}
                          {semesterPayments && <> <i className="lni lni-chevron-right" aria-hidden="true"></i></>}
                        </span>
                        {payingNextSemester && !selectedSemesterPayment ? (
                          <span className="pcx-figure-val">—</span>
                        ) : tileAmount == null || tileOutstanding == null ? (
                          <>
                            <span className="pcx-figure-val">—</span>
                            <span className="pcx-figure-note">No exchange rate for the payment date</span>
                          </>
                        ) : (
                          <>
                            <span className="pcx-figure-val">{tilePaidPct}%</span>
                            <span className="pcx-mini-bar" role="img" aria-label={`${tilePaidPct} percent of ${payingNextSemester ? nextSemester.semesterName : billedLabel ? 'the fees billed so far' : 'the current semester'} paid${payingNextSemester ? '' : `, ${semesterRemainingPercentage} percent remaining`}`}>
                              <span style={{ width: `${Math.min(100, Math.max(0, tilePaidPct))}%` }}></span>
                            </span>
                            <span className={`pcx-figure-note${tileComplete ? ' is-done' : ''}`}>
                              {tileComplete
                                ? <><i className="lni lni-checkmark-circle" aria-hidden="true"></i> {billedLabel ? 'All billed fees paid' : 'Semester complete'}</>
                                : <>{payingNextSemester && semesterPaymentsCurrencyCode ? `${semesterPaymentsCurrencyCode} ` : ''}{fmtAmt(tileOutstanding)} left of {fmtAmt(tileAmount)}{billedLabel && ' billed'}</>}
                            </span>
                          </>
                        )}
                        {laterSemestersPaidAmount > 0 && (
                          <span className="pcx-figure-note">Paid on later semesters: {semesterPaymentsCurrencyCode} {fmtAmt(laterSemestersPaidAmount)}</span>
                        )}
                      </>
                      return semesterPayments
                        ? <button type="button" className="pcx-figure pcx-figure-btn" onClick={() => setShowSemesterPayments(true)} title={title}>{body}</button>
                        : <div className="pcx-figure" title={title}>{body}</div>
                    })()}
                    <div className="pcx-figure">
                      <span className="pcx-figure-lbl">Programme paid</span>
                      <span className="pcx-figure-val">{paidPercentage.toFixed(1).replace(/\.0$/, '')}%</span>
                      <span className="pcx-mini-bar" role="img" aria-label={`${paidPercentage.toFixed(1)} percent of the programme paid, ${remainingPercentage.toFixed(1)} percent remaining`}>
                        <span style={{ width: `${Math.min(100, Math.max(0, paidPercentage))}%` }}></span>
                      </span>
                    </div>
                  </div>
                )}
              </div>
              {/* Column counts for one row / three balanced rows — the CSS
                  picks by the card's own width (container query). */}
              <dl
                className="pcx-facts"
                style={{ '--n': facts.length } as React.CSSProperties}
              >
                {facts.map(f => (
                  <div key={f.label}>
                    <dt>{f.label}</dt>
                    <dd className={f.mono ? 'tabular-nums' : undefined} title={f.value || '—'}>{f.value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </section>
            )
          })()}

          {/* Payment History — a popup now (2026-09-11, per request),
              opened from the button on the student card above, instead of
              its own permanent card in the body below. Same
              modal-overlay/modal-lg shell as PaymentHistoryModal.tsx/
              UpcomingSemestersModal.tsx elsewhere in this app, just kept
              inline here rather than split into its own component — see
              showPaymentHistory's own comment for why. */}
          {showPaymentHistory && profile && (
            <div className="modal-overlay open">
              <div className="modal modal-lg" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '85vh' }} onClick={e => e.stopPropagation()}>
                <div className="modal-hdr modal-hdr-blue" style={{ flexShrink: 0 }}>
                  <div className="modal-title"><i className="lni lni-folder"></i> Payment History</div>
                  <button className="modal-close" onClick={() => setShowPaymentHistory(false)}><i className="lni lni-close"></i></button>
                </div>
                {/* Both kinds of payment, whichever pay tab is active: one
                    tab each, with its count once loaded. */}
                <div className="tab-bar" role="tablist" aria-label="Payment history" style={{ flexShrink: 0, padding: '0 12px', background: 'var(--surface)' }}>
                  {([
                    { id: 'tuition', label: 'Semester Payments', icon: 'lni-graduation', count: isHistoryLoading || isHistoryError ? null : tuitionPaymentHistory.length },
                    { id: 'other', label: 'Other Payments', icon: 'lni-wallet', count: isOtherHistoryLoading || isOtherHistoryError ? null : (otherPaymentHistory?.totalCount ?? null) },
                  ] as const).map(t => {
                    const active = historyTab === t.id
                    return (
                      <button key={t.id} type="button" role="tab" aria-selected={active} className={`tab-btn${active ? ' active' : ''}`} onClick={() => setHistoryTab(t.id)}>
                        <i className={`lni ${t.icon}`} aria-hidden="true"></i> {t.label}
                        {t.count !== null && <span className={`badge ${active ? 'badge-blue' : 'badge-grey'}`}>{t.count}</span>}
                      </button>
                    )
                  })}
                </div>
                <div style={{ padding: 20, overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
                  {/* Semester Payment tab: Tuition-only rows sliced client-side
                      out of the whole-application payment-history fetch (see
                      usePaymentHistory's own comment on why it isn't
                      server-paginated). Other Payment tab: the dedicated
                      get-payment-others.md list instead, genuinely
                      server-paginated — replaces what used to be the same
                      cross-category fetch shown UNFILTERED (every category,
                      not just Other) while this tab was active. */}
                  {historyTab === 'tuition' ? (
                    isHistoryLoading ? (
                      <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading payment history…</div>
                    ) : isHistoryError ? (
                      <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}>
                        <i className="lni lni-warning"></i> Couldn&apos;t load payment history. Please try again.
                      </div>
                    ) : tuitionPaymentHistory.length === 0 ? (
                      <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>No payment history for this application.</div>
                    ) : (
                      <>
                      <ScrollTable className="no-sticky-col">
                        <table>
                          <thead><tr><th style={{ width: 40 }}></th><th>Payment Code</th><th>Receipt No.</th><th>Date</th><th>Category</th><th>Amount</th><th>Cur.</th><th>Method</th></tr></thead>
                          <tbody>
                            {pagedPaymentHistory.map(h => {
                              // put-payment.md rejects editing an advance-funded
                              // payment outright — this is how you can tell
                              // ahead of time instead of finding out from the
                              // rejection toast: the badge below, and Edit
                              // disabled with the same explanation as its title.
                              const isAdvanceFunded = advanceByPayment.get(h.paymentGuid) === true
                              return (
                              // The whole row opens View; the Actions cell stops
                              // its own clicks so the menu doesn't also open it.
                              <tr
                                key={h.paymentGuid}
                                className="pc-hist-row"
                                tabIndex={0}
                                title="View payment details"
                                onClick={() => setViewEntry(h)}
                                onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setViewEntry(h) } }}
                              >
                                <td onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                                  <ActionMenu>
                                    <button className="btn btn-neu btn-sm" onClick={() => setViewEntry(h)}>
                                      <i className="lni lni-eye"></i> View
                                    </button>
                                    {permissions.edit && (
                                      <button
                                        className="btn btn-neu btn-sm"
                                        disabled={isAdvanceFunded || !!h.isCancelled}
                                        title={isAdvanceFunded ? 'Linked to an advance deposit — adjust the deposit instead.' : undefined}
                                        onClick={() => setEditTarget({ paymentGuid: h.paymentGuid, amount: h.amount, payDate: h.payDate, payType: h.payType, label: h.paymentCode })}
                                      >
                                        <i className="lni lni-pencil-alt"></i> Edit
                                      </button>
                                    )}
                                    {/* Receipt PDF exists for tuition only — other categories 404. */}
                                    {h.category === 1 && (
                                      <button className="btn btn-neu btn-sm" disabled={printingGuid === h.paymentGuid} onClick={() => guard('print', () => printReceipt(h.paymentGuid, h.paymentCode), 'receipts')}>
                                        <i className="lni lni-printer"></i> {printingGuid === h.paymentGuid ? 'Loading…' : 'Print / Reprint'}
                                      </button>
                                    )}
                                    {cancelPerms.canCancel(1) && !h.isCancelled && (
                                      <button
                                        className="btn btn-neu btn-sm"
                                        onClick={() => setCancelTarget({ category: 1, guid: h.paymentGuid, label: `Tuition payment ${h.paymentCode} · ${h.receipt ?? 'no receipt'} · ${h.amount.toLocaleString()} ${h.currencyName ?? ''}` })}
                                      >
                                        <i className="lni lni-ban"></i> Cancel
                                      </button>
                                    )}
                                  </ActionMenu>
                                </td>
                                <td className="font-mono whitespace-nowrap">
                                  {h.paymentCode ?? '—'}
                                  {h.isCancelled && <div className="font-sans mt-1" style={{ whiteSpace: 'normal' }}><CancelledBadge row={h} /></div>}
                                </td>
                                <td className="whitespace-nowrap">
                                  <span className="font-mono">{h.receipt ?? '—'}</span>
                                  {h.bookCode && <span className="text-g400" style={{ display: 'block', fontSize: 11 }}>Book {h.bookCode}</span>}
                                </td>
                                <td>{h.payDate.slice(0, 10)}</td>
                                <td>{PAYMENT_CATEGORY_LABELS[h.category] ?? `Category ${h.category}`}</td>
                                <td className="text-green font-bold">{h.amount.toLocaleString()}</td>
                                <td>{h.currencyName ?? '—'}</td>
                                <td>
                                  <span className="pill pill-blue">{h.payType?.name ?? '—'}</span>
                                  {isAdvanceFunded && <span className="badge badge-purple ml-1" title="Funded from an advance deposit">Advance</span>}
                                </td>
                              </tr>
                              )
                            })}
                          </tbody>
                          {tuitionTotalPaid.length > 0 && (
                            <tfoot>
                              {tuitionTotalPaid.map((t, i) => (
                                <tr key={t.key}>
                                  <td colSpan={5} className="tfoot-label">{i === 0 && <>Total paid{historyTotalPages > 1 && <span className="text-g500" style={{ fontWeight: 400 }}> · all pages</span>}</>}</td>
                                  <td className="text-green font-bold tabular-nums">{formatTotalAmount(t.totalAmount)}</td>
                                  <td>{t.currencyName}</td>
                                  <td />
                                </tr>
                              ))}
                            </tfoot>
                          )}
                        </table>
                      </ScrollTable>
                      <Pagination page={historyPage} totalPages={historyTotalPages} totalCount={tuitionPaymentHistory.length} itemLabel="payments" onPageChange={setHistoryPage} />
                      </>
                    )
                  ) : (
                    isOtherHistoryLoading ? (
                      <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading payment history…</div>
                    ) : isOtherHistoryError ? (
                      <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}>
                        <i className="lni lni-warning"></i> Couldn&apos;t load payment history. Please try again.
                      </div>
                    ) : otherHistoryItems.length === 0 ? (
                      <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>No other payments recorded for this application.</div>
                    ) : (
                      <>
                      <ScrollTable className="no-sticky-col">
                        <table>
                          <thead><tr><th style={{ width: 40 }}></th><th>Payment Code</th><th>Receipt No.</th><th>Date</th><th>Ledger</th><th>Amount</th><th>Cur.</th><th>Method</th></tr></thead>
                          <tbody>
                            {otherHistoryItems.map(h => (
                              <tr key={h.paymentOtherGuid}>
                                <td>
                                  <ActionMenu>
                                    <button className="btn btn-neu btn-sm" onClick={() => setOtherReceipt(h)}>
                                      <i className="lni lni-eye"></i> View
                                    </button>
                                    {/* No receipt for advance-funded payments, so no Print or Download (per the receipt doc). */}
                                    {h.receipt && (
                                      <button className="btn btn-neu btn-sm" disabled={printingGuid === h.paymentOtherGuid} onClick={() => printOtherReceipt(h)}>
                                        <i className="lni lni-printer"></i> {printingGuid === h.paymentOtherGuid ? 'Loading…' : 'Print / Reprint'}
                                      </button>
                                    )}
                                    {h.receipt && (
                                      <button className="btn btn-neu btn-sm" disabled={!!downloadingGuid} onClick={() => guard('print', () => downloadOtherReceipt(h), 'receipts')}>
                                        <i className="lni lni-download"></i> {downloadingGuid === h.paymentOtherGuid ? 'Downloading…' : 'Download Receipt'}
                                      </button>
                                    )}
                                    <button
                                      className="btn btn-neu btn-sm"
                                      disabled={h.advance === 1 || !!h.isCancelled}
                                      title={h.advance === 1 ? 'Linked to an advance deposit — adjust the deposit instead.' : undefined}
                                      onClick={() => setEditOtherTarget({ paymentOtherGuid: h.paymentOtherGuid, amount: h.amount, payDate: h.payDate, bankGuid: h.bank?.bankGuid ?? null, bankName: h.bank?.bankName ?? null, label: h.paymentCode })}
                                    >
                                      <i className="lni lni-pencil-alt"></i> Edit
                                    </button>
                                    {cancelPerms.canCancel(2) && !h.isCancelled && (
                                      <button
                                        className="btn btn-neu btn-sm"
                                        onClick={() => setCancelTarget({ category: 2, guid: h.paymentOtherGuid, label: `Other payment ${h.paymentCode} · ${h.receipt ?? 'no receipt'} · ${h.amount.toLocaleString()} ${h.currency.currencyCode}` })}
                                      >
                                        <i className="lni lni-ban"></i> Cancel
                                      </button>
                                    )}
                                  </ActionMenu>
                                </td>
                                <td className="font-mono whitespace-nowrap">
                                  {h.paymentCode ?? '—'}
                                  {h.isCancelled && <div className="font-sans mt-1" style={{ whiteSpace: 'normal' }}><CancelledBadge row={h} /></div>}
                                </td>
                                {/* No receipt when the payment drew down an advance deposit. */}
                                <td className="font-mono whitespace-nowrap" title={h.receipt ? undefined : h.advance === 1 ? 'Paid from an advance deposit — no new receipt' : undefined}>{h.receipt ?? '—'}</td>
                                <td>{h.payDate.slice(0, 10)}</td>
                                <td>
                                  {/* One line per ledger — a payment can cover several
                                      (get-payment-others.md, 2026-09-10); each line's
                                      own amount is shown only when there's more than one. */}
                                  {h.ledgers?.length ? h.ledgers.map((l, i) => (
                                    <div key={l.ledger?.ledgerGuid ?? i} style={{ marginTop: i ? 4 : 0 }}>
                                      {l.ledger?.ledgerName ?? '—'}
                                      <span className="text-g400" style={{ display: 'block', fontSize: 11 }}>
                                        {l.ledger?.ledgerCode}{h.ledgers.length > 1 && ` · ${l.amount.toLocaleString()}`}
                                      </span>
                                    </div>
                                  )) : '—'}
                                </td>
                                <td className="text-green font-bold">{h.amount.toLocaleString()}</td>
                                <td>{h.currency.currencyCode}</td>
                                <td><span className="pill pill-blue">{PAY_TYPE_LABELS[h.payType] ?? `Type ${h.payType}`}</span></td>
                              </tr>
                            ))}
                          </tbody>
                          {/* One row per currency, never added together. Covers every
                              payment, not just this page (server-paged list). */}
                          {otherHistoryTotalPaid.length > 0 && (
                            <tfoot>
                              {otherHistoryTotalPaid.map((t, i) => (
                                <tr key={t.currency?.currencyGuid ?? i}>
                                  <td colSpan={5} className="tfoot-label">{i === 0 && <>Total paid{otherHistoryTotalPages > 1 && <span className="text-g500" style={{ fontWeight: 400 }}> · all pages</span>}</>}</td>
                                  <td className="text-green font-bold tabular-nums">{formatTotalAmount(t.totalAmount)}</td>
                                  <td>{t.currency?.currencyCode ?? '—'}</td>
                                  <td />
                                </tr>
                              ))}
                            </tfoot>
                          )}
                        </table>
                      </ScrollTable>
                      <Pagination page={otherHistoryPage} totalPages={otherHistoryTotalPages} totalCount={otherPaymentHistory?.totalCount ?? 0} itemLabel="payments" onPageChange={setOtherHistoryPage} />
                      </>
                    )
                  )}
                </div>
                <div className="modal-footer" style={{ flexShrink: 0 }}>
                  <button className="btn btn-neu flex-1 justify-center" onClick={() => setShowPaymentHistory(false)}>Close</button>
                </div>
              </div>
            </div>
          )}

          {/* Outstanding balance/payment form (+ receipt, Tuition only) —
              was the body's RIGHT column; now the sole content since
              Payment History moved into the popup above and the hero moved
              to its own full-width card, so the .pc-body 2-column grid no
              longer has a second column to balance against. */}
          <div className="flex flex-col gap-5 min-w-0 pc-split-host">

            {/* Other Payment tab (2026-11-02 redesign, same panels as Semester
                Payment, per Main.dc.html). Left: what's outstanding plus the
                Ledger / Ledger Amount rows (and the deposit picker in Advance
                mode). Right: Record Payment. Same state, validation and
                submit as before (otherSaveEntry → post-payment-other.md, one
                call per row). */}
            {activePayTab === 'other' && (() => {
              const otherCurrencyCode = currencies.find(c => c.currencyGuid === otherCurrencyGuid)?.currencyCode ?? ''
              const otherReceiptBookCode = otherReceiptBooks.find(r => r.receiptBookGuid === otherReceiptBookGuid)?.bookCode
              const otherMethodLabel = otherIsAdvance ? 'Advance draw-down' : (PAY_TYPE_LABELS[Number(otherPayType)] ?? `Type ${otherPayType}`)
              const otherSource = otherIsAdvance
                ? (selectedAdvance ? `From deposit ${selectedAdvance.advPaymentCode}` : 'No deposit picked yet')
                : (otherReceiptBookCode ? `Receipt book ${otherReceiptBookCode}` : 'No receipt book yet')
              return (
              <div className="pc-tuition-split">
                <div className="card pcx-panel min-w-0">
                  <div className="pcx-panel-hdr">
                    <div className="min-w-0">
                      <h3 className="pcx-panel-title">Other Fees</h3>
                      <p className="pcx-panel-sub">Pick each ledger being paid and enter its amount</p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Hidden when there's no deposit to draw from. */}
                      {hasAdvanceDeposits && (
                        <label className="pcx-check">
                          <input type="checkbox" checked={otherIsAdvance} onChange={e => toggleAdvancePayment(e.target.checked)} />
                          Advance Payment
                        </label>
                      )}
                      <button type="button" className="btn btn-neu btn-sm" onClick={addOtherLedgerRow}>
                        <i className="lni lni-plus"></i> Add Row
                      </button>
                    </div>
                  </div>

                  <OutstandingCategoryTable items={otherOutstanding} isLoading={isAllOutstandingLoading} isError={isAllOutstandingError} />

                  {/* Ledger / Ledger Amount rows (get-ledger-others.md). The
                      remove-row control sits inside the amount cell. */}
                  <div className="recgrid pcx-ledgers" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
                    <div className="recgrid-row recgrid-hdr">
                      <span style={{ textAlign: 'left' }}>Ledger</span>
                      <span>Ledger Amount</span>
                    </div>
                    {otherLedgerRows.map(row => {
                      const isResitRow = !!resitLedgerGuid && row.ledgerOthersGuid === resitLedgerGuid
                      // Status under a locked resit amount — only shown when
                      // there's something to say beyond the filled number.
                      const resitNote = !isResitRow ? null
                        : !studentGuid ? { text: 'Resit fee needs a registered student.', color: 'var(--amber)' }
                        : isResitFeeLoading ? { text: 'Fetching resit fee…', color: 'var(--g400)' }
                        : isResitFeeError ? { text: resitFeeErrorMsg, color: 'var(--red)' }
                        : resitFee === 0 ? { text: 'No resit exams to pay.', color: 'var(--amber)' }
                        : null
                      // Grievance row: the per-unit rule (amount stays
                      // editable), or the rejection for this row.
                      const isGrievanceRow = !!grievanceLedgerGuid && row.ledgerOthersGuid === grievanceLedgerGuid
                      const grievanceError = grievanceRowError?.rowId === row.id ? grievanceRowError.msg : null
                      const unitFeeText = grievanceUnitFee.toLocaleString('en-US')
                      const grievanceNote = !isGrievanceRow ? null
                        : grievanceError ? { text: grievanceError, color: 'var(--red)' }
                        : isGrievanceFeeLoading && !grievanceUnitFee ? { text: 'Fetching grievance fee…', color: 'var(--g400)' }
                        : isGrievanceFeeError ? { text: grievanceFeeErrorMsg, color: 'var(--red)' }
                        : grievanceUnitFee ? { text: `Grievance fee is UGX ${unitFeeText} per unit. Enter a multiple of ${unitFeeText} if paying for more than one unit.`, color: 'var(--g500)' }
                        : null
                      // Penalty row (step 3b): the price and what the student
                      // has paid this intake, as returned, or this row's
                      // rejection.
                      const penalty = penaltyFor(row.ledgerOthersGuid)
                      const penaltyError = penaltyRowError?.rowId === row.id ? penaltyRowError.msg : null
                      const pf = penalty?.query.data
                      const n = (v: number) => v.toLocaleString('en-US')
                      // "Could not load the overdue items right now." is
                      // temporary, so it gets a Try again; the other 400s
                      // (ledger / price / intake not configured) are admin
                      // problems and are shown as sent.
                      const penaltyNote: { text: string; color: string; retry?: () => void } | null = !penalty ? null
                        : penaltyError ? { text: penaltyError, color: 'var(--red)' }
                        : penalty.query.error ? {
                            text: penalty.query.error.message,
                            color: 'var(--red)',
                            retry: penalty.query.error.message === OVERDUE_ITEMS_UNAVAILABLE ? () => { penalty.query.refetch() } : undefined,
                          }
                        : pf ? { text: `${penalty.label} penalty is UGX ${n(pf.unitAmount)} per late submission. The student has paid ${n(pf.paidTotal)} in this intake.${studentGuid && pf.totalAmount === 0 ? ' Already covered by the student’s paid credit.' : ''}`, color: 'var(--g500)' }
                        : null
                      // One line per usage[] entry, as returned (class test:
                      // one line, courseworkNumber null; coursework: 1 and 2).
                      const penaltyUsage = penalty && !penaltyError && !penalty.query.error ? pf?.usage ?? [] : []
                      const rowNote: { text: string; color: string; retry?: () => void } | null = resitNote ?? grievanceNote ?? penaltyNote
                      const rowError = grievanceError ?? penaltyError
                      return (
                      <div className="recgrid-row recgrid-body" key={row.id}>
                        <span style={{ textAlign: 'left' }}>
                          <SearchSelect
                            placeholder="— Select Ledger —"
                            // Excludes ledgers already picked in other rows,
                            // so a ledger can't be added twice.
                            options={ledgerOthers
                              .filter(l => l.ledgerOthersGuid === row.ledgerOthersGuid || !otherLedgerRows.some(r => r.id !== row.id && r.ledgerOthersGuid === l.ledgerOthersGuid))
                              .map(l => ({ value: l.ledgerOthersGuid, label: l.ledgerName }))}
                            value={row.ledgerOthersGuid}
                            onChange={v => updateOtherLedgerRow(row.id, 'ledgerOthersGuid', v)}
                          />
                        </span>
                        <span>
                          <div className="flex items-center gap-2 justify-end">
                            <input
                              className="ctrl"
                              type="text"
                              inputMode="decimal"
                              placeholder="0.00"
                              value={row.amount}
                              disabled={isResitRow}
                              title={isResitRow ? 'Resit fee is set automatically and cannot be edited' : undefined}
                              aria-invalid={rowError ? true : undefined}
                              aria-label={`Amount for ${ledgerOthers.find(l => l.ledgerOthersGuid === row.ledgerOthersGuid)?.ledgerName ?? 'this row'}`}
                              style={{ textAlign: 'right', ...(rowError ? { borderColor: 'var(--red)' } : {}) }}
                              onChange={e => updateOtherLedgerRow(row.id, 'amount', stripLeadingZeros(e.target.value))}
                            />
                            {otherLedgerRows.length > 1 && (
                              <button
                                type="button"
                                title="Remove row"
                                aria-label="Remove row"
                                onClick={() => removeOtherLedgerRow(row.id)}
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 3, color: 'var(--g400)', display: 'flex', alignItems: 'center', flexShrink: 0 }}
                              >
                                <i className="lni lni-trash-can"></i>
                              </button>
                            )}
                          </div>
                          {rowNote && (
                            <div role={rowError ? 'alert' : undefined} style={{ fontSize: 'var(--fs-xs)', color: rowNote.color, textAlign: 'right', marginTop: 4 }}>
                              {rowNote.text}
                              {rowNote.retry && (
                                <button type="button" className="btn btn-neu btn-sm ml-2" disabled={penalty?.query.isFetching} onClick={rowNote.retry}>
                                  <i className="lni lni-reload"></i> Try again
                                </button>
                              )}
                            </div>
                          )}
                          {penaltyUsage.map(u => (
                            <div key={u.courseworkNumber ?? 'ct'} style={{ fontSize: 'var(--fs-xs)', color: 'var(--g500)', textAlign: 'right', marginTop: 2 }}>
                              {u.courseworkNumber == null ? 'Class test' : `Coursework ${u.courseworkNumber}`}: {u.unitsUsed} used · {u.unitsRemaining} remaining
                            </div>
                          ))}
                        </span>
                      </div>
                      )
                    })}
                    <div className="recgrid-foot recgrid-total">
                      <span style={{ gridColumn: '1 / 2' }}>Total {otherCurrencyCode && `(${otherCurrencyCode})`}</span>
                      <span style={{ color: 'var(--gold)' }}>{fmtAmt(otherLedgerRowsTotal)}</span>
                    </div>
                  </div>
                  <FieldError msg={otherErrors.ledgers} />

                  {/* What the locked resit amount is for: the units applied to
                      resit, grouped by semester, each semester capped. */}
                  {hasResitRow && !!studentGuid && !isResitFeeError && (
                    <ResitUnitsBreakdown fee={resitFeeData} isLoading={isResitFeeLoading && !resitFeeData} />
                  )}

                  {/* Overdue, unsubmitted class tests / coursework for each
                      penalty ledger picked — listed like the resit units.
                      Needs the student (the list is empty without one); an
                      error shows under the ledger row instead. */}
                  {hasCtRow && !!studentGuid && !ctPenalty.error && (
                    <PenaltyOverdueItems kind="ClassTest" items={ctPenalty.data?.overdueItems} isLoading={ctPenalty.isLoading} />
                  )}
                  {hasCwRow && !!studentGuid && !cwPenalty.error && (
                    <PenaltyOverdueItems kind="Coursework" items={cwPenalty.data?.overdueItems} isLoading={cwPenalty.isLoading} />
                  )}

                  {/* Advance Payment deposit picker — revealed by the
                      checkbox above; a row click selects (or deselects) the
                      deposit to draw from. */}
                  {otherIsAdvance && (
                  <div className="flex flex-col gap-2">
                    <FieldError msg={otherErrors.advance} />
                    {advanceBalances.length > 0 && (
                      <div className="flex gap-4 flex-wrap">
                        {advanceBalances.map(b => (
                          // Blue, not .pc-total-due's amber — this is money
                          // available, not money owed.
                          <div className="pc-total-due" style={{ gap: 14, marginTop: 0, background: 'var(--b50)', border: '1.5px solid var(--b200)' }} key={b.currencyGuid}>
                            <span className="text-muted" style={{ fontSize: 12 }}>Remaining Advance Balance</span>
                            <span className="flex items-baseline gap-1.5">
                              <span className="text-g400 font-semibold" style={{ fontSize: 11 }}>{b.currencyName}</span>
                              <span className="font-bold text-blue" style={{ fontSize: 15 }}>{fmtAmt(b.balance)}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {selectedAdvance && (
                      <div className="flex items-center gap-2 p-2.5 rounded-[var(--rsm)] bg-b50 border border-[1.5px] border-b100">
                        <div style={{ fontSize: 12 }}>
                          Drawing from <span className="font-mono text-blue font-bold">{selectedAdvance.advPaymentCode}</span>
                          <span className="text-g500"> · Balance {selectedAdvance.balance.toLocaleString()} {selectedAdvance.currencyCode}</span>
                        </div>
                      </div>
                    )}
                    <div className="text-g500" style={{ fontSize: 12 }}>
                      {selectedAdvance ? 'Pick a different deposit to draw from instead —' : 'Pick a deposit to draw from —'} every row below still has an undrawn balance.
                    </div>
                    {/* Extra leading radio column, so the shared .recgrid
                        template is overridden inline; Code/Date read left-
                        aligned, the amounts right-aligned. */}
                    <div className="recgrid pcx-ledgers" style={{ gridTemplateColumns: '36px 1.3fr 1fr 1fr 0.8fr 1fr' }}>
                      <div className="recgrid-row recgrid-hdr">
                        <span></span>
                        <span style={{ textAlign: 'left' }}>Deposit Code</span>
                        <span style={{ textAlign: 'left' }}>Deposit Date</span>
                        <span>Deposited</span><span>Cur.</span><span>Remaining</span>
                      </div>
                      {isAdvanceDepositsLoading ? (
                        <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading…</div>
                      ) : isAdvanceDepositsError ? (
                        <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> Couldn&apos;t load advance deposits.</div>
                      ) : deposits.length === 0 ? (
                        <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>No advance deposits.</div>
                      ) : (
                        <>
                          {deposits.map(r => {
                            const isSelected = r.paymentAdvanceGuid === selectedAdvance?.paymentAdvanceGuid
                            const native = advanceNativeByGuid.get(r.paymentAdvanceGuid)
                            // Same fraction-of-original applies in either currency.
                            const nativeRemaining = native && r.originalAmount > 0 ? native.amount * (r.balance / r.originalAmount) : null
                            return (
                              <div
                                className="recgrid-row recgrid-body"
                                key={r.paymentAdvanceGuid}
                                style={{ cursor: 'pointer', background: isSelected ? 'var(--b50)' : undefined }}
                                onClick={() => selectAdvanceDeposit(r)}
                              >
                                <span>
                                  <input
                                    type="radio"
                                    checked={isSelected}
                                    onChange={() => selectAdvanceDeposit(r)}
                                    // A checked→checked click fires no onChange,
                                    // so the deselect toggle runs from onClick.
                                    onClick={e => { e.stopPropagation(); selectAdvanceDeposit(r) }}
                                  />
                                </span>
                                <span className="font-mono text-blue" data-label="Deposit Code" style={{ textAlign: 'left', fontSize: 12 }}>{r.advPaymentCode}</span>
                                <span data-label="Deposit Date" style={{ textAlign: 'left' }}>{formatDate(r.payDate)}</span>
                                <span data-label="Deposited">
                                  <span className="font-bold">{fmtAmt(native ? native.amount : r.originalAmount)}</span>
                                  {native && (
                                    <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>
                                      {fmtAmt(r.originalAmount)} {r.currencyCode}
                                    </span>
                                  )}
                                </span>
                                <span data-label="Cur."><span className="badge badge-gold">{native ? native.currencyName : r.currencyCode}</span></span>
                                <span data-label="Remaining">
                                  <span className="font-bold text-amber">{fmtAmt(nativeRemaining ?? r.balance)}</span>
                                  {native && (
                                    <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>
                                      {fmtAmt(r.balance)} {r.currencyCode}
                                    </span>
                                  )}
                                </span>
                              </div>
                            )
                          })}
                          {advanceBalances.map(b => (
                            // 1/6 so the value lands under Remaining on this
                            // 6-column grid (the shared rule assumes 5).
                            <div className="recgrid-foot recgrid-total" key={b.currencyGuid}>
                              <span style={{ gridColumn: '1 / 6' }}>Total Remaining Deposits ({b.currencyName})</span>
                              <span>{fmtAmt(b.balance)}</span>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                  )}
                </div>

                <div className="card pcx-panel min-w-0">
                  <div className="pcx-panel-hdr">
                    <div>
                      <h3 className="pcx-panel-title">Record Payment</h3>
                      <p className="pcx-panel-sub">Fields marked <span className="req">*</span> are required</p>
                    </div>
                  </div>

                  {/* The amount is the rows' total on the left — there's no
                      separate amount field to drift out of sync with it. */}
                  <div className="pcx-collect" aria-live="polite">
                    <span className="pcx-collect-lbl">Amount to collect</span>
                    <div className="pcx-collect-amt">
                      <span className="pcx-collect-cur">{otherCurrencyCode}</span>
                      <span className="pcx-collect-val">{otherLedgerRowsTotal.toLocaleString()}</span>
                    </div>
                    <span className="pcx-collect-meta">{otherMethodLabel} · {formatDate(otherPayDate)} · {otherSource}</span>
                  </div>

                  <div className="g2">
                    <div className="fg">
                      {/* Locked in Advance mode — it follows the drawn-down
                          deposit's own currency (set by selectAdvanceDeposit). */}
                      <div className="lbl">Currency <span className="req">*</span></div>
                      {otherIsAdvance ? (
                        <input className="ctrl" readOnly value={currencies.find(c => c.currencyGuid === otherCurrencyGuid)?.currencyName ?? ''} placeholder="—" />
                      ) : (
                        <SearchSelect
                          placeholder="— Select Currency —"
                          options={currencies.map(c => ({ value: c.currencyGuid, label: `${c.currencyCode} — ${c.currencyName}` }))}
                          value={otherCurrencyGuid}
                          onChange={v => { setOtherCurrencyGuid(v); clearOtherError('currency') }}
                        />
                      )}
                      <FieldError msg={otherErrors.currency} />
                    </div>
                    <div className="fg">
                      {/* Defaults to today; same allowed range as the tuition payment's date. */}
                      <div className="lbl">Payment Date <span className="req">*</span></div>
                      <DatePicker value={otherPayDate} onChange={v => { setOtherPayDate(v); clearOtherError('payDate') }} hasError={!!otherErrors.payDate} minYmd={EARLIEST_PAYMENT_YMD} maxYmd={todayYmd()} rangeMessage={PAY_DATE_RANGE_MESSAGE} />
                      <FieldError msg={otherErrors.payDate} />
                    </div>
                  </div>

                  {/* Advance mode claims no new receipt or bank — the money
                      was receipted when the advance was deposited — so the
                      method, receipt book and bank are hidden (sent as null). */}
                  {!otherIsAdvance && (
                    <>
                      <fieldset className="pcx-methods">
                        <legend className="lbl">Payment Method <span className="req">*</span></legend>
                        <div className="pcx-methods-grid">
                          {Object.entries(PAY_TYPE_LABELS).map(([value, label]) => (
                            <label key={value} className={`pcx-method${otherPayType === value ? ' active' : ''}`}>
                              <input
                                type="radio"
                                name="pcx-other-pay-type"
                                value={value}
                                checked={otherPayType === value}
                                // Receipt books are filtered by the method's
                                // category, and Cash has no bank — both reset.
                                onChange={() => { setOtherPayType(value); setOtherReceiptBookGuid(''); setOtherProcBankGuid(''); clearOtherError('receiptBook'); clearOtherError('bank'); clearOtherError('payDate') }}
                              />
                              <i className={`lni ${PAY_TYPE_ICONS[Number(value)] ?? 'lni-wallet'}`} aria-hidden="true"></i>
                              {label}
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      <div className="g2">
                        <div className="fg">
                          <div className="lbl">Receipt Book <span className="req">*</span></div>
                          <SearchSelect
                            placeholder="— Select Receipt Book —"
                            options={otherReceiptBooks.map(r => ({ value: r.receiptBookGuid, label: r.bookCode }))}
                            value={otherReceiptBookGuid}
                            onChange={v => { setOtherReceiptBookGuid(v); clearOtherError('receiptBook') }}
                          />
                          <FieldError msg={otherErrors.receiptBook} />
                        </div>
                        {Number(otherPayType) > 1 && (
                          <div className="fg">
                            <div className="lbl">Bank Name <span className="req">*</span></div>
                            <ProcBankSearchSelect
                              placeholder="— Select Bank —"
                              value={otherProcBankGuid}
                              onChange={v => { setOtherProcBankGuid(v); clearOtherError('bank') }}
                            />
                            <FieldError msg={otherErrors.bank} />
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  <div className="fg">
                    <div className="lbl">Remarks <span className="text-g400" style={{ fontWeight: 500 }}>(optional)</span></div>
                    <textarea className="ctrl" rows={2} placeholder="Reference number, payer name or notes" value={otherRemarks} onChange={e => setOtherRemarks(e.target.value)} />
                  </div>

                  <FieldError msg={otherErrors.general} />
                  <div className="pcx-actions">
                    {/* Cancel clears the form back to its defaults — nothing has been sent. */}
                    <button type="button" className="btn btn-neu btn-lg" onClick={resetOtherForm} disabled={isSavingOtherBatch}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-lg pcx-submit"
                      disabled={isSavingOtherBatch}
                      onClick={otherSaveEntry}
                    >
                      <i className="lni lni-save"></i> {isSavingOtherBatch ? 'Saving…' : 'Save Payment'}
                    </button>
                  </div>

                  {SHOW_OTHER_PAID_FEE_DETAILS && (
                    <>
                      <div className="sec-divider" style={{ marginTop: 0 }}>Paid Fee Details</div>
                      {otherPayments.length === 0 ? (
                        <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>No other payments recorded yet.</div>
                      ) : (
                        <ScrollTable className="no-sticky-col">
                          <table>
                            <thead><tr><th>Payment Code</th><th>Payment Date</th><th>Receipt No.</th><th>Ledger Name</th><th>Amount</th><th>Cur.</th></tr></thead>
                            <tbody>
                              {otherPayments.map(p => (
                                <tr key={p.id}>
                                  <td className="font-mono">{p.code}</td>
                                  <td>{p.payDate ? formatDate(`${p.payDate.slice(0, 10)}T00:00:00`) : '—'}</td>
                                  <td className="font-mono text-blue">{p.receiptNo ?? '—'}</td>
                                  <td>{p.ledgerName}</td>
                                  <td className="text-green font-bold">{parseFloat(p.amount).toLocaleString()}</td>
                                  <td>{p.currencyCode}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </ScrollTable>
                      )}
                    </>
                  )}
                </div>
              </div>
              )
            })()}

            {/* Outstanding Balance + Record Payment — a single card, not
                two: the reference "Completing Registration" panel has no
                separate section boundary between the fee/ledger rows and
                the payment fields, just a plain divider ("Payment Detail"
                below), so this merges what used to be Step 2 and Step 3
                into one card (tuition only). */}
            {activePayTab === 'tuition' && (
              <>
                {/* "Outstanding Balance" card-hdr label removed per request
                    (2026-09-04) — the table below already makes clear
                    what's being shown. */}
                {/* Loading / fully-settled — each its own card, only
                    rendered while actually showing something (2026-09-11 —
                    was one always-rendered card wrapping both this and the
                    Apply Advance checkbox; with the checkbox moved into the
                    left card's own top-right corner below, an
                    always-rendered card here would sit empty whenever
                    neither state applies, which is the normal case once
                    ledgers have loaded). */}
                {!receipt && isLedgersLoading && (
                  <div className="card text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Checking outstanding balance…</div>
                )}
                {/* Empty ledgers, all returned as a 200: this semester is paid
                    up while later ones still owe, or (upcomingSemesters empty
                    too) fully paid / nothing to bill. */}
                {!receipt && !isLedgersLoading && ledgers.length === 0 && (
                  <div className="card text-center" style={{ padding: 24 }}>
                    <div className="pc-receipt-check" style={{ fontSize: 22 }}><i className="lni lni-checkmark-circle"></i></div>
                    {totalProgramOutstanding > 0 && (currentSemesterPayable?.upcomingSemesters ?? []).length > 0 ? (
                      <>
                        <div className="font-bold text-g700" style={{ fontSize: 13.5 }}>Current semester fully paid</div>
                        <div className="text-g400 mt-1" style={{ fontSize: 12.5 }}>
                          Nothing to bill this semester. Later semesters still owe {fmtAmt(totalProgramOutstanding)} — see Total outstanding.
                        </div>
                        {nextSemester && (
                          <button type="button" className="btn btn-primary mt-3" onClick={() => setPayNextSemester(true)}>
                            <i className="lni lni-arrow-right" aria-hidden="true"></i> Pay {nextSemester.semesterName}
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="font-bold text-g700" style={{ fontSize: 13.5 }}>
                        {totalProgramOutstanding > 0 ? 'Nothing to bill for the current or later semesters' : 'Fully paid'}
                      </div>
                    )}
                  </div>
                )}

                {/* Two-column split (2026-09-11, per request) — Outstanding
                    Balance (+ the Advance Deposit table, in Apply Advance
                    mode) in its own left card; Payment Detail's own fields
                    in its own right card. Only renders once there's actually
                    something outstanding to act on (mirrors the loading/
                    fully-settled gating above) — a half-empty column pair
                    would be worse than the single full-width states those
                    cover. */}
                {!receipt && !isLedgersLoading && ledgers.length > 0 && (
                  <div className="pc-tuition-split">
                    {/* Fee Breakdown (2026-11-02 redesign, per Main.dc.html) —
                        header + Apply Advance switch, the coverage bar for the
                        amount being typed on the right, then the same
                        converted ledger grid as before. Programme-wide
                        paid/remaining moved up to the student header. */}
                    <div className="card pcx-panel min-w-0">
                      <div className="pcx-panel-hdr">
                        <div className="min-w-0">
                          <h3 className="pcx-panel-title">Fee Breakdown</h3>
                          <p className="pcx-panel-sub">
                            {payingNextSemester && <><b>{nextSemester.semesterName}</b> · </>}
                            {!payingNextSemester && isSponsored && ledgersSpanSemesters && <>Includes earlier-semester arrears · </>}
                            Amounts in {targetCurrencyName || 'the currency received'} — set via <b>Currency Received</b>
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {payingNextSemester && (
                            <button type="button" className="btn btn-neu btn-sm" onClick={() => setPayNextSemester(false)}>
                              <i className="lni lni-arrow-left" aria-hidden="true"></i> Back
                            </button>
                          )}
                          {/* Apply Advance — hidden when there's no deposit to
                              draw from. Both modes settle the same ledgers. */}
                          {hasAdvanceDeposits && (
                            <label className="pcx-check">
                              <input
                                type="checkbox"
                                checked={tuitionMode === 'adjustment'}
                                onChange={e => setTuitionMode(e.target.checked ? 'adjustment' : 'payment')}
                              />
                              Apply Advance
                            </label>
                          )}
                          <span className="pcx-chip">{ledgers.length} {ledgers.length === 1 ? 'ledger' : 'ledgers'}</span>
                        </div>
                      </div>

                      {tuitionMode === 'payment' && (
                        <div className="pcx-coverage">
                          <div className="pcx-coverage-hdr">
                            <span className="pcx-coverage-title">Balance coverage after this payment</span>
                            <span className="pcx-coverage-of">
                              <b>{(paymentCoverage * 100).toFixed(1).replace(/\.0$/, '')}%</b> of {totalPayable != null ? `${payableCurrencyCode} ${fmtAmt(totalPayable)}` : '—'}
                            </span>
                          </div>
                          <div
                            className="pcx-bar"
                            role="img"
                            aria-label={`${(paymentCoverage * 100).toFixed(1)} percent of ${billedLabel ? 'the billed balance' : "this semester's payable"} covered by this payment`}
                          >
                            <span style={{ width: `${paymentCoverage * 100}%` }}></span>
                          </div>
                          <dl className="pcx-coverage-grid">
                            <div><dt>Total payable</dt><dd>{totalPayable != null ? fmtAmt(totalPayable) : '—'}</dd></div>
                            <div><dt><span className="pcx-key" aria-hidden="true"></span>This payment</dt><dd>{fmtAmt(payAmountNum)}</dd></div>
                            {balanceAfterPayment == null ? (
                              <div><dt>Balance after</dt><dd>—</dd></div>
                            ) : balanceAfterPayment >= 0 ? (
                              <div><dt>Balance after</dt><dd className="text-amber">{fmtAmt(balanceAfterPayment)}</dd></div>
                            ) : (
                              <div><dt>{billedLabel ? 'Beyond billed fees' : 'Beyond this semester'}</dt><dd className="text-blue">{fmtAmt(-balanceAfterPayment)}</dd></div>
                            )}
                          </dl>
                        </div>
                      )}

                      {hasUnconvertibleLedger && (
                        <div className="warn-box mb-3">
                          <i className="lni lni-warning" style={{ color: 'var(--amber)', fontSize: 15, flexShrink: 0, marginTop: 1 }}></i>
                          <div>Some ledgers can&apos;t be shown in {targetCurrencyName || 'the selected currency'} — no exchange rate is on file for the payment date. Those rows show their own currency below; Total Payable can&apos;t be shown.</div>
                        </div>
                      )}
                      <div className="recgrid pcx-ledgers">
                        <div className="recgrid-row recgrid-hdr">
                          <span>Ledger</span>
                          <span>Scheduled Amt</span>
                          <span>Scheduled Bill</span>
                          <span>Paid</span>
                          <span>Outstanding</span>
                        </div>
                        {convertedLedgers.map((l, i) => {
                          const isPaid = l.outstanding === 0
                          // A sponsored student's list spans several
                          // semesters (ordered by semCode) — label each run.
                          const semKey = l.semesterGuid ?? l.semesterName ?? null
                          const prevKey = i > 0 ? (convertedLedgers[i - 1].semesterGuid ?? convertedLedgers[i - 1].semesterName ?? null) : undefined
                          const showGroup = ledgersSpanSemesters && semKey !== prevKey
                          return (
                            <Fragment key={`${l.ledgerGuid ?? 'none'}-${i}`}>
                            {showGroup && <div className="recgrid-group">{semesterLabel(l.semesterName) ?? 'Semester not resolved'}</div>}
                            <div className="recgrid-row recgrid-body">
                              <span className="pcx-ledger-cell">
                                <span className="pcx-ledger-name">
                                  {l.ledgerName}
                                  {isPaid && <span className="badge badge-green" style={{ marginLeft: 6 }}>Paid</span>}
                                </span>
                                {l.ledgerNum && <span className="pcx-ledger-sub">Ledger {l.ledgerNum}</span>}
                              </span>
                              {/* Native — the raw fee-line amount, not run
                                  through convertAmount, with the ledger's
                                  own currencyCode (added to the API
                                  2026-09-03) shown right under it. Stays
                                  native rather than the picked target
                                  currency: a student's Admission Fee ledger
                                  can genuinely be billed in USD while their
                                  Semester Fee ledger is billed in UGX, so
                                  pre-converting this figure would misreport
                                  what was actually charged on that ledger. */}
                              {/* Wrapped in its own inner span, rather than
                                  two direct children of the cell, so the
                                  amount and currency code stay paired as
                                  one flex item under the mobile "stack
                                  instead of squeeze" breakpoint below
                                  (640px) — that layout turns each cell
                                  into a flex row of [label, value], and an
                                  unwrapped second child here would become
                                  a third item space-between'd off to the
                                  side instead of sitting under the amount. */}
                              <span data-label="Scheduled Amt">
                                <span>
                                  {fmtAmt(l.ledgerAmount)}
                                  {l.currencyCode && <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>({l.currencyCode})</span>}
                                </span>
                              </span>
                              {/* Converted — same underlying ledgerAmount
                                  as Scheduled Amt, but into the picked
                                  target currency; the two intentionally
                                  diverge now instead of repeating the same
                                  figure twice. */}
                              <span data-label="Scheduled Bill">
                                {l.convScheduled != null ? (
                                  <span>
                                    {fmtAmt(l.convScheduled)}
                                    {payableCurrencyCode && <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>({payableCurrencyCode})</span>}
                                  </span>
                                ) : '—'}
                              </span>
                              {/* Native — actually collected in the
                                  ledger's own currency, with the code
                                  shown underneath same as Scheduled Amt
                                  (per request, 2026-09-04) — wrapped the
                                  same way for the same mobile-stacking
                                  reason. */}
                              <span data-label="Paid" className="font-bold text-green">
                                <span>
                                  {fmtAmt(l.paidAmount)}
                                  {l.currencyCode && <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>({l.currencyCode})</span>}
                                </span>
                              </span>
                              {/* No amount in the selected currency (no rate
                                  for the payment date) → the ledger's own
                                  currency only. */}
                              <span data-label="Outstanding" className={isPaid ? 'font-bold text-green' : 'font-bold text-amber'}>
                                {l.convOutstanding != null ? (
                                  <span>
                                    {fmtAmt(l.convOutstanding)}
                                    {payableCurrencyCode && <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>({payableCurrencyCode})</span>}
                                  </span>
                                ) : (
                                  <span>
                                    {fmtAmt(l.outstanding)}
                                    {l.currencyCode && <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>({l.currencyCode})</span>}
                                  </span>
                                )}
                              </span>
                            </div>
                            </Fragment>
                          )
                        })}
                        {/* Discount/Total as bold footer rows on the same
                            grid, not a separate right-aligned block — no
                            colored bar behind either (removed per request,
                            2026-09-04), just the emphasis typography
                            .recgrid-total gives them. Value colors set
                            inline since .recgrid-total>span:last-child's
                            own color is more specific than a plain text-*
                            class and would otherwise win over it. Discount
                            always shows, even at 0. Until the payment earns it,
                            the available discount shows greyed and without a
                            minus; once earned (allocation preview) it's green
                            with one. Information only: Total Payable is
                            already after discount. */}
                        <div className="recgrid-foot recgrid-total pcx-disc-row">
                          <span>
                            {/* Why no discount is applied yet, and what earns it. */}
                            <span className="pcx-disc-notes">
                              {earnedDiscount === 0 && discountMessages.map(m => <span key={m} className="pcx-disc-msg">{m}</span>)}
                              {discountWarnings.map(w => (
                                <span key={w} className="pcx-disc-warn"><i className="lni lni-warning" aria-hidden="true"></i> {w}</span>
                              ))}
                            </span>
                            <span>Discount</span>
                          </span>
                          <span style={{ whiteSpace: 'nowrap', color: earnedDiscount > 0 ? 'var(--green)' : 'var(--g400)' }} title={previewFailed && previewError instanceof Error ? previewError.message : undefined}>
                            {previewPending ? '…' : previewFailed ? '—' : earnedDiscount > 0 ? `− ${fmtAmt(earnedDiscount)}` : fmtAmt(availableDiscount)}
                          </span>
                        </div>
                        <div className="recgrid-foot recgrid-total">
                          {/* The server's total after discount. Labeled to "Total Payable" so
                              it doesn't read as the same "Outstanding"
                              figure the per-ledger column above already
                              shows pre-discount. */}
                          <span>Total Payable {payableCurrencyCode && `(${payableCurrencyCode})`}</span>
                          <span style={{ color: 'var(--gold)' }}>{totalPayable != null ? fmtAmt(totalPayable) : '—'}</span>
                        </div>
                      </div>

                      {/* Advance Deposit table (Apply Advance mode only) —
                          moved here (2026-09-11, per request) from further
                          down; its own "Payment Detail" fields (Ledger
                          Amount/Currency/Adjustment Date/Remarks) moved to
                          the right column below instead of following
                          directly under this table. */}
                      {tuitionMode === 'adjustment' && (
                        deposits.length === 0 ? (
                          <div className="text-g400 text-center" style={{ padding: '12px 0', fontSize: 12.5 }}>
                            No drawable advance deposits for this application — nothing to apply until one exists.
                          </div>
                        ) : (
                          <div className="fg">
                            <div className="lbl">Advance Deposit <span className="req">*</span></div>
                            {/* Inline selectable table — same move as Other
                                Payment's own AdvanceDepositPickerModal →
                                inline table (2026-09-09), replacing the
                                SearchSelect dropdown + separate read-only
                                "Deposit Balance" panel this used before.
                                get-advance-deposits.md's own
                                balance/currencyCode are base-currency
                                figures for every row — a deposit actually
                                made in USD still comes back here as its UGX
                                equivalent. Cross-referenced against
                                advanceNativeByGuid (paymentHistory's
                                category-5 rows), same as Other Payment's
                                table, so the cashier picks the deposit by
                                what they actually collected, not its
                                base-currency figure. */}
                            {selectedDeposit && (
                              <div className="flex items-center gap-2 mb-2 p-2.5 rounded-[var(--rsm)] bg-b50 border border-[1.5px] border-b100">
                                <div style={{ fontSize: 12 }}>
                                  Applying from <span className="font-mono text-blue font-bold">{selectedDeposit.advPaymentCode}</span>
                                  <span className="text-g500"> · Balance {selectedDeposit.balance.toLocaleString()} {selectedDeposit.currencyCode}</span>
                                </div>
                              </div>
                            )}
                            {/* Same .recgrid treatment as Other Payment's own
                                deposit table (2026-09-09, per request) — see
                                that table's own comment for the full rationale
                                (subgrid column-alignment, the inline
                                gridTemplateColumns override, textAlign
                                overrides on Code/Date, and the Total Remaining
                                Deposits footer sourced from advanceBalances). */}
                            <div className="recgrid" style={{ gridTemplateColumns: '36px 1.3fr 1fr 1fr 0.8fr 1fr' }}>
                              <div className="recgrid-row recgrid-hdr">
                                <span></span>
                                <span style={{ textAlign: 'left' }}>Deposit Code</span>
                                <span style={{ textAlign: 'left' }}>Deposit Date</span>
                                <span>Deposited</span><span>Cur.</span><span>Remaining</span>
                              </div>
                              {isAdvanceDepositsLoading ? (
                                <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading…</div>
                              ) : isAdvanceDepositsError ? (
                                <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> Couldn&apos;t load advance deposits.</div>
                              ) : (
                                <>
                                  {deposits.map(d => {
                                    const isSelected = d.paymentAdvanceGuid === paymentAdvanceGuid
                                    const native = advanceNativeByGuid.get(d.paymentAdvanceGuid)
                                    // Same fraction-of-original applies in either currency —
                                    // no exchange rate needed to carry the remaining balance
                                    // over to the native figure, just the ratio the
                                    // base-currency pair already implies.
                                    const nativeRemaining = native && d.originalAmount > 0 ? native.amount * (d.balance / d.originalAmount) : null
                                    return (
                                      <div
                                        className="recgrid-row recgrid-body"
                                        key={d.paymentAdvanceGuid}
                                        style={{ cursor: 'pointer', background: isSelected ? 'var(--b50)' : undefined }}
                                        onClick={() => selectApplyAdvanceDeposit(d)}
                                      >
                                        <span>
                                          <input
                                            type="radio"
                                            checked={isSelected}
                                            onChange={() => selectApplyAdvanceDeposit(d)}
                                            // See Other Payment's own radio comment — a native
                                            // radio doesn't fire onChange on a checked→checked
                                            // click, so the deselect toggle is driven from
                                            // onClick instead.
                                            onClick={e => { e.stopPropagation(); selectApplyAdvanceDeposit(d) }}
                                          />
                                        </span>
                                        <span className="font-mono text-blue" data-label="Deposit Code" style={{ textAlign: 'left', fontSize: 12 }}>{d.advPaymentCode}</span>
                                        <span data-label="Deposit Date" style={{ textAlign: 'left' }}>{formatDate(d.payDate)}</span>
                                        <span data-label="Deposited">
                                          <span className="font-bold">{fmtAmt(native ? native.amount : d.originalAmount)}</span>
                                          {native && (
                                            <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>
                                              {fmtAmt(d.originalAmount)} {d.currencyCode}
                                            </span>
                                          )}
                                        </span>
                                        <span data-label="Cur."><span className="badge badge-gold">{native ? native.currencyName : d.currencyCode}</span></span>
                                        <span data-label="Remaining">
                                          <span className="font-bold text-amber">{fmtAmt(nativeRemaining ?? d.balance)}</span>
                                          {native && (
                                            <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>
                                              {fmtAmt(d.balance)} {d.currencyCode}
                                            </span>
                                          )}
                                        </span>
                                      </div>
                                    )
                                  })}
                                  {advanceBalances.map(b => (
                                    // See Other Payment's own footer comment — 1/6
                                    // override for the 6-column row, same reasoning.
                                    <div className="recgrid-foot recgrid-total" key={b.currencyGuid}>
                                      <span style={{ gridColumn: '1 / 6' }}>Total Remaining Deposits ({b.currencyName})</span>
                                      <span>{fmtAmt(b.balance)}</span>
                                    </div>
                                  ))}
                                </>
                              )}
                            </div>
                          </div>
                        )
                      )}
                    </div>

                    <div className="card pcx-panel min-w-0">
                      {/* Record Payment (2026-11-02 redesign, per
                          Main.dc.html) — Regular Payment mode. Same fields,
                          state, validation and submit as before; only the
                          layout changed: an always-on Amount to Collect
                          banner, a quick-fill for the semester total,
                          Payment Method as a segmented choice, and a
                          before/after summary above the actions. */}
                      {tuitionMode === 'payment' && (() => {
                        const methodLabel = PAY_TYPE_LABELS[Number(payType)] ?? `Type ${payType}`
                        const receiptBookCode = receiptBooks.find(r => r.receiptBookGuid === receiptBookGuid)?.bookCode
                        return (
                        <>
                          <div className="pcx-panel-hdr">
                            <div>
                              <h3 className="pcx-panel-title">Record Payment</h3>
                              <p className="pcx-panel-sub">Fields marked <span className="req">*</span> are required</p>
                            </div>
                          </div>

                          <div className="pcx-collect" aria-live="polite">
                            <span className="pcx-collect-lbl">Amount to collect</span>
                            <div className="pcx-collect-amt">
                              <span className="pcx-collect-cur">{payCurrencyCode}</span>
                              <span className="pcx-collect-val">{payAmountNum.toLocaleString()}</span>
                            </div>
                            <span className="pcx-collect-meta">
                              {methodLabel} · {payDate ? formatDate(payDate) : 'No date'} · {receiptBookCode ? `Receipt book ${receiptBookCode}` : 'No receipt book yet'}
                            </span>
                          </div>

                          {/* Currency Received also sets the currency the Fee
                              Breakdown on the left converts into. */}
                          <div className="g2">
                            <div className="fg">
                              <div className="lbl">Currency Received <span className="req">*</span></div>
                              <SearchSelect
                                placeholder="— Select Currency —"
                                options={currencies.map(c => ({ value: c.currencyGuid, label: `${c.currencyCode} — ${c.currencyName}` }))}
                                value={currencyGuid}
                                onChange={v => { currencyTouchedRef.current = true; setCurrencyGuid(v); clearPayError('currencyGuid') }}
                              />
                              {payErr('currencyGuid')}
                            </div>
                            <div className="fg">
                              <label className="lbl" htmlFor="pcx-amount">Amount Received <span className="req">*</span></label>
                              <div className={`pcx-amount${payErrors.amount ? ' has-error' : ''}`}>
                                {payCurrencyCode && <span className="pcx-amount-cur">{payCurrencyCode}</span>}
                                <input
                                  id="pcx-amount"
                                  type="number" min={0} step={0.01} placeholder="0.00"
                                  aria-invalid={!!payErrors.amount}
                                  // Number inputs still accept e/E/+/-; none is a valid amount (≥ 0).
                                  onKeyDown={e => { if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault() }}
                                  value={amount} onChange={e => { setAmount(stripLeadingZeros(e.target.value)); clearPayError('amount') }}
                                />
                              </div>
                              {payErr('amount')}
                            </div>
                          </div>

                          {/* Missing exchange rate for the payment date: the
                              server's message, and Add exchange rate for each
                              missing currency when the user may add one. The
                              rate is saved for the Payment Date shown here,
                              which can't be changed in this form. */}
                          {rateMissing && rateCheck.data && (
                            <div className="warn-box mb-3" role="alert">
                              <i className="lni lni-warning" style={{ color: 'var(--amber)', fontSize: 15, flexShrink: 0, marginTop: 1 }}></i>
                              <div className="min-w-0" style={{ flex: 1 }}>
                                <div>{rateCheck.data.message}</div>
                                {rateCheck.data.canAddRate && rateCheck.data.missingCurrencies.map(c => (
                                  <div key={c.currencyGuid} className="mt-2">
                                    <div className="lbl">Add exchange rate · {c.currencyCode} for {formatDate(payDate)}</div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span style={{ fontSize: 12.5 }}>1 {c.currencyCode} =</span>
                                      <input
                                        className="ctrl"
                                        style={{ width: 140 }}
                                        type="number" min={0} step={0.01} inputMode="decimal" placeholder="0.00"
                                        aria-label={`${c.currencyCode} rate in ${baseCurrency?.currencyCode ?? 'the base currency'}`}
                                        onKeyDown={e => { if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault() }}
                                        value={missingRateInputs[c.currencyGuid] ?? ''}
                                        onChange={e => setMissingRateInputs(prev => ({ ...prev, [c.currencyGuid]: e.target.value }))}
                                      />
                                      <span style={{ fontSize: 12.5 }}>{baseCurrency?.currencyCode ?? ''}</span>
                                      <button
                                        type="button"
                                        className="btn btn-neu btn-sm"
                                        disabled={!!savingRateGuid}
                                        onClick={() => addMissingRate(c)}
                                      >
                                        {savingRateGuid === c.currencyGuid ? 'Saving…' : 'Add exchange rate'}
                                      </button>
                                    </div>
                                    {c.lastRate != null && (
                                      <div className="text-g500" style={{ fontSize: 11.5, marginTop: 4 }}>
                                        Last rate {fmtAmt(c.lastRate)}{c.lastRateDate ? ` on ${formatDate(c.lastRateDate)}` : ''} (for reference only)
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Quick fills for the amount, in the Currency
                              Received: what's due after the discount when the
                              student has one, else the full semester
                              balance. */}
                          {hasDiscount ? netPayableInSelected != null && netPayableInSelected > 0 && (
                            <div className="pcx-quick">
                              <button
                                type="button"
                                className={`pcx-quick-btn${payAmountNum === netPayableInSelected ? ' active' : ''}`}
                                disabled={rateMissing}
                                onClick={() => { setAmount(String(netPayableInSelected)); clearPayError('amount') }}
                              >
                                Due after discount · {payableCurrencyCode} {fmtAmt(netPayableInSelected)}
                              </button>
                            </div>
                          ) : fullSemesterBalance != null && fullSemesterBalance > 0 && (
                            <div className="pcx-quick">
                              <button
                                type="button"
                                className={`pcx-quick-btn${payAmountNum === fullSemesterBalance ? ' active' : ''}`}
                                disabled={rateMissing}
                                onClick={() => { setAmount(String(fullSemesterBalance)); clearPayError('amount') }}
                              >
                                Full semester balance · {currentSemesterPayable?.selectedCurrencyCode ?? payCurrencyCode} {fmtAmt(fullSemesterBalance)}
                              </button>
                            </div>
                          )}

                          {/* Method before Receipt Book — the book list is
                              filtered by the method's category, so picking a
                              method resets the book (and the bank). */}
                          <fieldset className="pcx-methods">
                            <legend className="lbl">Payment Method <span className="req">*</span></legend>
                            <div className="pcx-methods-grid">
                              {Object.entries(PAY_TYPE_LABELS).map(([value, label]) => (
                                <label key={value} className={`pcx-method${payType === value ? ' active' : ''}`}>
                                  <input
                                    type="radio"
                                    name="pcx-pay-type"
                                    value={value}
                                    checked={payType === value}
                                    onChange={() => {
                                      setPayType(value); setReceiptBookGuid(''); setProcBankGuid('')
                                      // payDate too: "Cash payments must be dated today" is fixed by another type.
                                      setPayErrors(prev => ({ ...prev, payType: '', receiptBookGuid: '', procBankGuid: '', payDate: '' }))
                                    }}
                                  />
                                  <i className={`lni ${PAY_TYPE_ICONS[Number(value)] ?? 'lni-wallet'}`} aria-hidden="true"></i>
                                  {label}
                                </label>
                              ))}
                            </div>
                            {payErr('payType')}
                          </fieldset>

                          <div className="g2">
                            <div className="fg">
                              <div className="lbl">Payment Date <span className="req">*</span></div>
                              <DatePicker value={payDate} onChange={v => { setPayDate(v); clearPayError('payDate') }} hasError={!!payErrors.payDate} minYmd={EARLIEST_PAYMENT_YMD} maxYmd={todayYmd()} rangeMessage={PAY_DATE_RANGE_MESSAGE} />
                              {payErr('payDate')}
                            </div>
                            <div className="fg">
                              <div className="lbl">Receipt Book <span className="req">*</span></div>
                              <SearchSelect
                                placeholder="— Select Receipt Book —"
                                options={receiptBooks.map(r => ({ value: r.receiptBookGuid, label: r.bookCode }))}
                                value={receiptBookGuid}
                                onChange={v => { setReceiptBookGuid(v); clearPayError('receiptBookGuid') }}
                              />
                              {payErr('receiptBookGuid')}
                            </div>
                          </div>

                          {showBankFields && (
                            <div className="g2">
                              <div className="fg">
                                <div className="lbl">Bank Name <span className="req">*</span></div>
                                <ProcBankSearchSelect
                                  placeholder="— Select Bank —"
                                  value={procBankGuid}
                                  onChange={v => { setProcBankGuid(v); clearPayError('procBankGuid') }}
                                />
                                {payErr('procBankGuid')}
                              </div>
                              <div className="fg">
                                <div className="lbl">Bank Transaction Ref</div>
                                <input className="ctrl" type="text" placeholder="Bank reference number" value={bankRef} onChange={e => setBankRef(e.target.value)} />
                              </div>
                            </div>
                          )}

                          <div className="fg">
                            <div className="lbl">Remarks <span className="text-g400" style={{ fontWeight: 500 }}>(optional)</span></div>
                            <textarea className="ctrl" rows={2} placeholder="Reference number, payer name or sponsor details" value={remarks} onChange={e => setRemarks(e.target.value)} />
                          </div>

                          <dl className="pcx-summary">
                            <div><dt>{billedLabel ? 'Payable (billed to date)' : 'Payable this semester'}</dt><dd>{totalPayable != null ? fmtAmt(totalPayable) : '—'}</dd></div>
                            <div><dt>This payment</dt><dd>− {fmtAmt(payAmountNum)}</dd></div>
                            {balanceAfterPayment == null ? (
                              <div className="pcx-summary-total"><dt>Balance after</dt><dd>—</dd></div>
                            ) : balanceAfterPayment >= 0 ? (
                              <div className="pcx-summary-total"><dt>Balance after</dt><dd className="text-amber">{payCurrencyCode} {fmtAmt(balanceAfterPayment)}</dd></div>
                            ) : (
                              <div className="pcx-summary-total"><dt>{billedLabel ? 'Beyond billed fees' : 'Beyond this semester'}</dt><dd className="text-blue">{payCurrencyCode} {fmtAmt(-balanceAfterPayment)}</dd></div>
                            )}
                          </dl>

                          <div className="pcx-actions">
                            {/* Cancel clears the form back to its defaults
                                (resetPaymentForm) — nothing has been sent. */}
                            <button type="button" className="btn btn-neu btn-lg" onClick={resetPaymentForm} disabled={createPayment.isPending}>
                              Cancel
                            </button>
                            {permissions.add && (
                              <button type="button" className="btn btn-primary btn-lg pcx-submit" disabled={createPayment.isPending || rateMissing} onClick={() => handleSave()}>
                                <i className="lni lni-printer"></i> {createPayment.isPending ? 'Saving…' : 'Save & Generate Receipt'}
                              </button>
                            )}
                          </div>
                        </>
                        )
                      })()}

                      {/* Payment Detail — Apply Advance mode's own fields
                          (moved from the standalone Payment Console
                          Adjustments page, 2026-09-08; same fields/
                          functionality/APIs, ported as-is). Draws down the
                          deposit picked on the left against the outstanding
                          tuition ledgers above it, via the dedicated
                          post-adjustment.md endpoint
                          (handleSubmitAdjustment/useCreateAdjustment). Only
                          rendered once a deposit actually exists to pick
                          from — deposits.length === 0's own message already
                          covers "nothing to apply" on the left; repeating a
                          stack of disabled fields here on the right would
                          just say the same thing twice. */}
                      {tuitionMode === 'adjustment' && deposits.length > 0 && (
                        <>
                          <div className="pcx-panel-hdr">
                            <div>
                              <h3 className="pcx-panel-title">Apply Advance</h3>
                              <p className="pcx-panel-sub">Settle these ledgers from the deposit picked on the left</p>
                            </div>
                          </div>
                          <div className="g2 mb-[14px]">
                            <div className="fg">
                              <div className="lbl">Ledger Amount <span className="req">*</span></div>
                              <input
                                className="ctrl"
                                type="number"
                                placeholder="0.00"
                                value={adjAmount}
                                aria-invalid={!!adjErrors.amount}
                                onChange={e => { setAdjAmount(stripLeadingZeros(e.target.value)); setAdjErrors(p => ({ ...p, amount: '' })) }}
                                disabled={!selectedDeposit}
                              />
                              <FieldError msg={adjErrors.amount} />
                            </div>
                            <div className="fg">
                              {/* View-only per request — Currency always
                                  follows the selected deposit's own currency
                                  (see the effect defaulting adjCurrencyGuid
                                  above), never a separate cashier choice, so
                                  there's nothing here for a picker to actually
                                  let them change. */}
                              <div className="lbl">Currency</div>
                              <input
                                className="ctrl"
                                readOnly
                                value={currencies.find(c => c.currencyGuid === adjCurrencyGuid)?.currencyName ?? ''}
                                placeholder="—"
                              />
                            </div>
                          </div>

                          <div className="g2 mb-[14px]">
                            <div className="fg">
                              {/* View-only per request — always today, same as
                                  every other "Adjustment Date" this endpoint
                                  would otherwise silently backdate/postdate if
                                  it were left editable. */}
                              <div className="lbl">Adjustment Date</div>
                              <input className="ctrl" readOnly value={formatDate(adjustmentDate)} />
                            </div>
                            <div className="fg">
                              <div className="lbl">Remarks <span className="text-g400" style={{ fontWeight: 500 }}>(optional)</span></div>
                              <textarea className="ctrl" rows={1} placeholder="Defaults to “Advance Adjustment”" value={adjRemarks} onChange={e => setAdjRemarks(e.target.value)} disabled={!selectedDeposit} />
                            </div>
                          </div>

                          <FieldError msg={adjErrors.general} />
                          <div className="flex gap-[10px] justify-end flex-wrap">
                            <button className="btn btn-neu" onClick={resetAdjustmentForm}><i className="lni lni-close"></i> Cancel</button>
                            <button className="btn btn-primary btn-lg" disabled={createAdjustment.isPending} onClick={handleSubmitAdjustment}>
                              <i className="lni lni-checkmark"></i> {createAdjustment.isPending ? 'Submitting…' : 'Apply Advance'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Payment Adjustment History for the currently-picked deposit
                (get-adjustments-by-advance.md) — full width, moved from the
                standalone Payment Console Adjustments page. The endpoint
                takes a paymentAdvanceGuid in its path — there's no "all
                adjustments for this application" variant — so this genuinely
                can't render (or fire its API call) before a deposit is
                picked in Apply Advance above; these placeholders say so
                instead of just leaving the space blank with no explanation. */}
            {activePayTab === 'tuition' && tuitionMode === 'adjustment' && !paymentAdvanceGuid && deposits.length > 0 && (
              <div className="card text-g400 text-center" style={{ padding: 24, fontSize: 12.5 }}>
                <i className="lni lni-folder" style={{ fontSize: 20, display: 'block', marginBottom: 6 }}></i>
                Select an Advance Deposit above to see its Payment Adjustment History.
              </div>
            )}
            {activePayTab === 'tuition' && tuitionMode === 'adjustment' && paymentAdvanceGuid && (
              <div className="card">
                <div className="card-hdr">
                  <div className="card-title"><span className="ctitle-icon"><i className="lni lni-folder"></i></span> Payment Adjustment History</div>
                  {selectedDeposit?.advPaymentCode && <span className="badge badge-grey">{selectedDeposit.advPaymentCode}</span>}
                </div>
                {isAdjHistoryLoading ? (
                  <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading adjustment history…</div>
                ) : isAdjHistoryError ? (
                  <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> Couldn&apos;t load adjustment history.</div>
                ) : adjustmentHistory.length === 0 ? (
                  <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>No adjustments recorded against this deposit yet.</div>
                ) : (
                  <ScrollTable className="no-sticky-col">
                    <table>
                      <thead><tr><th style={{ width: 40 }}></th><th>Adjustment Code</th><th>Amount</th><th>Currency</th><th>Date</th><th>Receipt</th></tr></thead>
                      <tbody>
                        {adjustmentHistory.map(a => (
                          <tr key={a.adjustmentGuid}>
                            <td>
                              <ActionMenu>
                                <button className="btn btn-neu btn-sm" onClick={() => setBreakdownGuid(a.adjustmentGuid)}>
                                  <i className="lni lni-eye"></i> View
                                </button>
                                {cancelPerms.advance && !a.isCancelled && (
                                  <button
                                    className="btn btn-neu btn-sm"
                                    onClick={() => setCancelTarget({ category: 'adjustment', guid: a.adjustmentGuid, label: `Advance adjustment ${a.adjustmentCode ?? ''} · ${fmtAmt(a.adjustedAmount)} ${a.currencyName ?? ''}` })}
                                  >
                                    <i className="lni lni-ban"></i> Cancel
                                  </button>
                                )}
                              </ActionMenu>
                            </td>
                            <td className="font-mono text-blue">
                              {a.adjustmentCode ?? '—'}
                              {a.isCancelled && <div className="font-sans mt-1"><CancelledBadge row={a} /></div>}
                            </td>
                            <td className="text-green font-bold">{fmtAmt(a.adjustedAmount)}</td>
                            <td>{a.currencyName ?? '—'}</td>
                            <td>{formatDate(a.adjustmentDate)}</td>
                            <td className="font-mono">{a.receipt}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollTable>
                )}
              </div>
            )}

            {/* Allocation Preview + Receipt — moved here from their own old
                grid column, now stacked below Step 3 in this same right
                column (tuition only).

                Allocation Preview — commented out (not removed) per request.
                Gated on SHOW_ALLOCATION_PREVIEW (see its declaration
                comment above) rather than an ordinary JSX comment block,
                since this section contains its own nested comment (below)
                and JSX comments don't nest. Re-enable by flipping that
                constant to true; nothing else needs to change — the
                usePayableLedgers() query above is still live, so the data
                is ready the moment this is flipped back on. */}
            {activePayTab === 'tuition' && SHOW_ALLOCATION_PREVIEW && (
            <div className="card" style={{ background: 'linear-gradient(135deg,var(--b50),var(--white))' }}>
                <div className="card-hdr">
                  <div className="card-title"><span className="ctitle-icon"><i className="lni lni-layers"></i></span> Allocation Preview</div>
                  <span className="badge badge-blue">Auto-updated</span>
                </div>
                {!payableLedgersParams ? (
                  <div className="text-center text-g400" style={{ padding: 32 }}>
                    <div className="mb-2" style={{ fontSize: 32 }}><i className="lni lni-layers"></i></div>
                    <div style={{ fontSize: 13 }}>Enter a payment amount, currency, and date to see how funds will be allocated across outstanding ledgers.</div>
                  </div>
                ) : isPreviewLoading ? (
                  <div className="text-center text-g400" style={{ padding: 32, fontSize: 13 }}>Calculating allocation…</div>
                ) : isPreviewError ? (
                  <div className="text-center text-clr-red" style={{ padding: 32, fontSize: 13 }}>
                    <i className="lni lni-warning"></i> {previewError instanceof Error ? previewError.message : "Couldn't calculate the allocation."}
                  </div>
                ) : !payableLedgers || payableLedgers.lines.length === 0 ? (
                  <div className="text-center text-g400" style={{ padding: 32, fontSize: 13 }}>No payable ledger lines for this amount.</div>
                ) : (
                  <div>
                    <ScrollTable className="no-sticky-col">
                      <table>
                        <thead><tr><th>Ledger</th><th>Amount</th><th>Type</th></tr></thead>
                        <tbody>
                          {payableLedgers.lines.map((l, i) => (
                            <tr key={`${l.ledgerGuid ?? 'none'}-${i}`}>
                              <td>{l.ledgerName}</td>
                              <td className="text-green font-bold">{l.currencyName} {l.amount.toLocaleString()}</td>
                              <td>
                                {l.isDiscountLine && <span className="badge badge-green">Discount</span>}
                                {l.isRoundingLine && <span className="badge badge-grey">Rounding</span>}
                                {!l.isDiscountLine && !l.isRoundingLine && <span className="badge badge-blue">Ledger</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </ScrollTable>
                    {/* payableLedgers.balance is what's left UNALLOCATED from
                        this payment amount after applying it to the lines
                        above — NOT the student's total outstanding balance
                        (get-payable-ledgers.md). A common misreading: 0 here
                        just means the entered amount was small enough to be
                        fully absorbed by the top of the ledger queue, not
                        that the account is settled. Labeled accordingly so a
                        cashier doesn't read "0" as "fully paid off" — Step 2
                        · Outstanding Balance is the real "what's still owed"
                        view, and it refetches after Save. */}
                    <div className="mt-[10px] p-3 rounded-[var(--rsm)] bg-b50 border border-[1.5px] border-b100 flex justify-between items-center">
                      <span className="text-muted" style={{ fontSize: 12 }}>Unallocated from This Payment{payableLedgers.balance > 0 ? ' (→ advance deposit)' : ''}</span>
                      <span className="font-bold text-blue">{selectedCurrency?.currencyCode ?? ''} {payableLedgers.balance.toLocaleString()}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tuition receipt only — it stays in state after Save, so
                without the tab check it also showed on Other Payment. */}
            {activePayTab === 'tuition' && receipt && (
              <div className="card pcx-receipt" ref={receiptRef}>
                {/* receipt-print-area (globals.css) — window.print() below
                    previously printed the entire page (sidebar, header,
                    Step 1-3 forms, everything), since no print-scoped CSS
                    existed anywhere in this app. Now only this card prints. */}
                <div className="receipt-print-area border border-g200 rounded-xl p-5 bg-g50">
                  <div className="text-center mb-4 pb-3 border-b border-g200">
                    <div className="pc-receipt-check"><i className="lni lni-checkmark-circle"></i></div>
                    <h3 className="font-bold text-g900" style={{ fontSize: 'var(--fs-lg)' }}>ISBAT University</h3>
                    <p className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>Institute of Skill Development And Training</p>
                    <p className="text-g400" style={{ fontSize: 11 }}><i className="lni lni-map-marker"></i> Kampala, Uganda · erp.isbatuniversity.ac.ug</p>
                    <div className="font-mono font-bold text-blue mt-2" style={{ fontSize: 14 }}>{receipt.ref}</div>
                    <div className="text-g400 uppercase font-bold mt-1" style={{ fontSize: 10, letterSpacing: '.06em' }}>Official Fee Payment Receipt</div>
                  </div>
                  {/* Two columns on wide screens (who/how on the left, the
                      money on the right) so the card can stay full width
                      without each label sitting far from its value; stacks
                      to one column below 900px. */}
                  <div className="pcx-receipt-grid">
                    <div>
                      <div className="receipt-row"><span className="text-muted">Student Name</span><span className="font-bold">{receipt.name}</span></div>
                      <div className="receipt-row"><span className="text-muted">App. Ref</span><span className="font-mono text-blue">{receipt.refNo}</span></div>
                      <div className="receipt-row"><span className="text-muted">Programme</span><span>{receipt.prog}</span></div>
                      <div className="receipt-row"><span className="text-muted">Payment Method</span><span>{receipt.method}</span></div>
                      <div className="receipt-row"><span className="text-muted">Date &amp; Time</span><span>{receipt.date}</span></div>
                    </div>
                    <div className="pcx-receipt-money">
                      <div className="pcx-receipt-paid">
                        <span>Amount Paid</span>
                        <strong>{receipt.amount}</strong>
                      </div>
                      <div className="receipt-row"><span className="text-muted">Applied to Outstanding Ledgers</span><span className="font-bold text-green">{receipt.allocated}</span></div>
                      {/* receipt.balance is PaymentResultDto.balance — the part
                          of THIS payment left over after the ledgers, which the
                          backend records as an advance (post-payment.md). It is
                          not the student's total owed; that's Total Outstanding
                          in the student header, which refetches after Save.
                          Hidden at 0 — nothing was left over. */}
                      {receipt.hasLeftover && (
                        <div className="receipt-row"><span className="text-muted">Recorded as Advance</span><span className="font-bold text-blue">{receipt.balance}</span></div>
                      )}
                      <div className="pcx-receipt-note">
                        The student&apos;s remaining balance is under Total outstanding at the top of the page.
                      </div>
                      {receipt.advanceMessage && (
                        <div className="info-box"><i className="lni lni-information"></i> {receipt.advanceMessage}</div>
                      )}
                      {/* Surfaced as a notice, not an error — per the flow doc,
                          this is the same reregistration warning the 409 would
                          have blocked on; it's informational now that the
                          cashier already confirmed past it via confirmOverride. */}
                      {receipt.reRegistrationWarning && (
                        <div className="info-box"><i className="lni lni-warning"></i> {receipt.reRegistrationWarning}</div>
                      )}
                    </div>
                  </div>
                  <div className="text-center text-g400 mt-3 pt-3 border-t border-dashed border-g300" style={{ fontSize: 10 }}>
                    Received by: Finance Office · ISBAT University<br />
                    System-generated receipt. Unique code: <span className="font-mono">{receipt.code}</span>
                  </div>
                </div>
                <div className="flex gap-2 mt-3 flex-wrap no-print">
                  {/* Opens the official server-rendered receipt PDF (step 8)
                      instead of printing this on-screen summary card. */}
                  <button className="btn btn-neu flex-1 justify-center" disabled={printingGuid === receipt.paymentGuid} onClick={() => guard('print', () => printReceipt(receipt.paymentGuid, receipt.ref), 'receipts')}>
                    <i className="lni lni-printer"></i> {printingGuid === receipt.paymentGuid ? 'Loading receipt…' : 'Print Receipt'}
                  </button>
                  {studentGuid && (
                    <button className="btn btn-neu flex-1 justify-center" onClick={openStudentStatement}>
                      <i className="lni lni-files"></i> Student Statement
                    </button>
                  )}
                  <button className="btn btn-neu flex-1 justify-center" onClick={searchAnotherStudent}>
                    <i className="lni lni-search-alt"></i> Next Student
                  </button>
                  {/* Same student, blank form. */}
                  <button className="btn btn-primary flex-1 justify-center" onClick={resetPaymentForm}>← New Payment</button>
                </div>
              </div>
            )}

            {/* Other Payment receipt — same card as the tuition one above. */}
            {activePayTab === 'other' && otherReceiptCard && (() => {
              const printable = otherReceiptCard.lines.filter(l => l.receipt)
              const receiptNos = printable.map(l => l.receipt as string)
              return (
              <div className="card pcx-receipt" ref={otherReceiptRef}>
                <div className="receipt-print-area border border-g200 rounded-xl p-5 bg-g50">
                  <div className="text-center mb-4 pb-3 border-b border-g200">
                    <div className="pc-receipt-check"><i className="lni lni-checkmark-circle"></i></div>
                    <h3 className="font-bold text-g900" style={{ fontSize: 'var(--fs-lg)' }}>ISBAT University</h3>
                    <p className="text-g500" style={{ fontSize: 'var(--fs-xs)' }}>Institute of Skill Development And Training</p>
                    <p className="text-g400" style={{ fontSize: 11 }}><i className="lni lni-map-marker"></i> Kampala, Uganda · erp.isbatuniversity.ac.ug</p>
                    <div className="font-mono font-bold text-blue mt-2" style={{ fontSize: 14 }}>
                      {receiptNos.length > 0 ? receiptNos.join(' · ') : otherReceiptCard.lines.map(l => l.paymentCode).join(' · ')}
                    </div>
                    <div className="text-g400 uppercase font-bold mt-1" style={{ fontSize: 10, letterSpacing: '.06em' }}>Official Other Payment Receipt</div>
                  </div>
                  <div className="pcx-receipt-grid">
                    <div>
                      <div className="receipt-row"><span className="text-muted">Student Name</span><span className="font-bold">{otherReceiptCard.name}</span></div>
                      <div className="receipt-row"><span className="text-muted">App. Ref</span><span className="font-mono text-blue">{otherReceiptCard.refNo}</span></div>
                      <div className="receipt-row"><span className="text-muted">Programme</span><span>{otherReceiptCard.prog}</span></div>
                      <div className="receipt-row"><span className="text-muted">Payment Method</span><span>{otherReceiptCard.method}</span></div>
                      {otherReceiptCard.source && (
                        <div className="receipt-row"><span className="text-muted">Drawn From</span><span>{otherReceiptCard.source}</span></div>
                      )}
                      <div className="receipt-row"><span className="text-muted">Date &amp; Time</span><span>{otherReceiptCard.date}</span></div>
                    </div>
                    <div className="pcx-receipt-money">
                      <div className="pcx-receipt-paid">
                        <span>Amount Paid</span>
                        <strong>{otherReceiptCard.total}</strong>
                      </div>
                      {/* One row per ledger paid — each was its own payment. */}
                      {otherReceiptCard.lines.map(l => (
                        <div key={l.paymentOtherGuid} className="receipt-row">
                          <span className="text-muted">{l.ledgerName}{l.receipt ? <> · Receipt <span className="font-mono">{l.receipt}</span></> : null}</span>
                          <span className="font-bold text-green">{l.amount}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="text-center text-g400 mt-3 pt-3 border-t border-dashed border-g300" style={{ fontSize: 10 }}>
                    Received by: Finance Office · ISBAT University<br />
                    System-generated receipt. Unique code: <span className="font-mono">{otherReceiptCard.lines.map(l => l.paymentCode).join(', ')}</span>
                  </div>
                </div>
                <div className="flex gap-2 mt-3 flex-wrap no-print">
                  {/* Opens the official server-rendered receipt PDF, one per
                      receipt; none when drawn from an advance deposit. */}
                  {printable.map(l => (
                    <button key={l.paymentOtherGuid} className="btn btn-neu flex-1 justify-center" disabled={printingGuid === l.paymentOtherGuid}
                      onClick={() => guard('print', () => printReceipt(l.paymentOtherGuid, l.receipt as string, getPaymentOtherReceiptPdf), 'receipts')}>
                      <i className="lni lni-printer"></i> {printingGuid === l.paymentOtherGuid ? 'Loading receipt…' : printable.length > 1 ? `Print Receipt ${l.receipt}` : 'Print Receipt'}
                    </button>
                  ))}
                  {studentGuid && (
                    <button className="btn btn-neu flex-1 justify-center" onClick={openStudentStatement}>
                      <i className="lni lni-files"></i> Student Statement
                    </button>
                  )}
                  <button className="btn btn-neu flex-1 justify-center" onClick={searchAnotherStudent}>
                    <i className="lni lni-search-alt"></i> Next Student
                  </button>
                  <button className="btn btn-primary flex-1 justify-center" onClick={() => { resetOtherForm(); setOtherReceiptCard(null) }}>← New Payment</button>
                </div>
              </div>
              )
            })()}
          </div>
        </>
        )}
      </div>
      {failure && (
        <div className="modal-overlay open">
          <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <FailurePopup title={failure.title} subtitle={failure.msg} onClose={() => setFailure(null)} />
          </div>
        </div>
      )}
      {successModal && (
        <PaymentSuccessModal
          isOpen
          onClose={() => setSuccessModal(null)}
          showToast={showToast}
          title={successModal.title}
          rows={successModal.rows}
          notices={successModal.notices}
          downloads={successModal.otherReceipts?.map((r, _, all) => ({
            key: r.paymentOtherGuid,
            // The number is only needed to tell several receipts apart.
            label: all.length > 1 ? `Receipt ${r.receipt}` : 'Download Receipt',
            busy: downloadingGuid === r.paymentOtherGuid,
            disabled: !!downloadingGuid,
            onClick: () => guard('print', () => downloadOtherReceipt(r), 'receipts'),
          }))}
          secondaryAction={studentGuid ? { label: 'Student Statement', icon: 'lni-files', onClick: openStudentStatement } : undefined}
        />
      )}
      <ViewPaymentModal isOpen={!!viewEntry} onClose={() => setViewEntry(null)} showToast={showToast} entry={viewEntry} />
      <EditPaymentModal isOpen={!!editTarget} onClose={() => setEditTarget(null)} showToast={showToast} target={editTarget} applicationGuid={selectedApplicationGuid ?? undefined} />
      <EditPaymentOtherModal isOpen={!!editOtherTarget} onClose={() => setEditOtherTarget(null)} showToast={showToast} target={editOtherTarget} />
      <CancelPaymentModal
        target={cancelTarget && { label: cancelTarget.label }}
        onClose={() => setCancelTarget(null)}
        showToast={showToast}
        isPending={cancelPayment.isPending || cancelAdjustment.isPending}
        onConfirm={confirmCancel}
      />
      <ViewOtherPaymentReceiptModal
        isOpen={!!otherReceipt}
        onClose={() => setOtherReceipt(null)}
        showToast={showToast}
        paymentOtherGuid={otherReceipt?.paymentOtherGuid ?? null}
        onPrint={printOtherReceipt}
        printing={!!otherReceipt && printingGuid === otherReceipt.paymentOtherGuid}
        onDownload={p => guard('print', () => downloadOtherReceipt(p), 'receipts')}
        downloading={!!otherReceipt && downloadingGuid === otherReceipt.paymentOtherGuid}
        student={{
          name: profile ? applicantName(profile) : '',
          studentNo: profile?.studentNum ?? profile?.studentRegNo ?? profile?.appRefNo ?? null,
          programName: programName ?? null,
        }}
      />
      <UpcomingSemestersModal
        isOpen={showUpcomingSemesters}
        onClose={() => setShowUpcomingSemesters(false)}
        showToast={showToast}
        upcomingSemesters={currentSemesterPayable?.upcomingSemesters ?? []}
        totalProgramOutstanding={totalProgramOutstanding}
        selectedCurrencyCode={currentSemesterPayable?.selectedCurrencyCode ?? null}
        rateMessage={rateMissing ? rateCheck.data?.message ?? null : null}
      />
      <SemesterPaymentsModal
        isOpen={showSemesterPayments}
        onClose={() => setShowSemesterPayments(false)}
        showToast={showToast}
        semesterPayments={semesterPayments ?? []}
        currencyCode={semesterPaymentsCurrencyCode}
      />

      {/* Ledger breakdown for one Payment Adjustment History row
          (get-adjustment-ledger-breakdown.md) — what the applied money
          actually settled, ledger by ledger. Moved from the standalone
          Payment Console Adjustments page as-is. */}
      {breakdownGuid && (
        <div className="modal-overlay open">
          <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
            <div className="modal-hdr modal-hdr-blue">
              <div className="modal-title"><i className="lni lni-list"></i> Adjustment Ledger Breakdown</div>
              <button className="modal-close" onClick={() => setBreakdownGuid(null)}><i className="lni lni-close"></i></button>
            </div>
            {isAdjBreakdownLoading ? (
              <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading breakdown…</div>
            ) : isAdjBreakdownError ? (
              <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> Couldn&apos;t load this adjustment&apos;s breakdown.</div>
            ) : adjBreakdown.length === 0 ? (
              <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>No ledger lines found for this adjustment.</div>
            ) : (
              <ScrollTable className="no-sticky-col">
                <table>
                  <thead><tr><th>Ledger</th><th>Semester</th><th>Amount</th><th>Currency</th></tr></thead>
                  <tbody>
                    {adjBreakdown.map((l, i) => (
                      <tr key={`${l.ledgerGuid}-${i}`}>
                        <td>
                          {l.isDiscountLine ? `${l.ledgerName} (Discount${l.discountName ? `: ${l.discountName}` : ''})` : l.isRoundingLine ? `${l.ledgerName} (Round-off)` : l.ledgerName}
                        </td>
                        <td>{semesterLabel(l.semName) ?? '—'}</td>
                        <td className={l.isDiscountLine ? 'text-red font-bold' : 'font-bold'}>{fmtAmt(l.amount)}</td>
                        <td>{l.currencyName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            )}
            <div className="modal-footer">
              <button className="btn btn-neu" onClick={() => setBreakdownGuid(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      <TodayExchangeRateModal
        isOpen={rateModal.open}
        onClose={() => setRateModal({ open: false })}
        currencies={rateCurrencies}
        initialCurrencyGuid={rateModal.currencyGuid}
        baseCode={baseCurrency?.currencyCode ?? 'UGX'}
        date={todayYmd()}
        onSaved={() => setRateModal({ open: false })}
      />
      <Toast toast={toast} />
    </>
  )
}
