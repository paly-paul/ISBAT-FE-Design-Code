'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { StudentAvatar } from '@/components/StudentAvatar'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { Pagination } from '@/components/Pagination'
import { PaymentSuccessModal } from '@/components/modals/finance/PaymentSuccessModal'
import { useRecordPopups } from '@/hooks/useRecordPopups'
import { ViewRegulatoryPaymentModal } from '@/components/modals/finance/ViewRegulatoryPaymentModal'
import { EditRegulatoryPaymentModal } from '@/components/modals/finance/EditRegulatoryPaymentModal'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { CancelPaymentModal } from '@/components/modals/finance/CancelPaymentModal'
import { CancelledBadge } from '@/components/finance/CancelledBadge'
import { useCancelPayment, useCancelPermissions } from '@/hooks/finance/usePaymentCancel'
import DatePicker from '@/components/DatePicker'
import {
  useSearchStudentsInfinite,
  useStudentProfile,
} from '@/hooks/finance/usePaymentConsole'
import {
  useCreateRegulatoryPayment,
  useRegulatoryPaymentHistory,
  useRegulatorySemesterStatus,
  useNcheStudentSearchInfinite,
  PaymentCategory,
  RegulatoryPaymentHistoryEntry,
  RegulatorySemesterStatus,
} from '@/hooks/finance/useNcheGuildPayment'
import { refugeeLabel, sponsorCategoryLabel, studentLookupErrorMessage } from '@/lib/api/finance/paymentConsole'
import { formatTotalAmount } from '@/lib/api/finance/totalPaid'
import { digitsOnly, REFERENCE_FIELD, REFERENCE_MAX, regulatoryErrorField, validateReference } from '@/lib/api/finance/ncheGuildPayment'
import { useCurrenciesDropdown } from '@/hooks/finance/useCurrencies'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { stripLeadingZeros } from '@/lib/errorMessages'

// Merged NCHE + Guild Payment page — combines the two previously separate
// nche-payment/guild-payment pages behind a single tab switcher, per
// request (2026-09-01). Both categories share the exact same student
// search/profile flow (Payment Console's own search/profile endpoints) and
// the same CRUD + status shape against erp-finance-compliance-service —
// only the URL segment (nche/ vs. guild/) and a couple of payload fields
// differ (pnrNumber+remarks for NCHE vs. bankDeposit+receipt for Guild),
// which useNcheGuildPayment's `category` param and this page's own
// field-toggle handle. Switching tabs keeps the selected student
// (search/profile are category-agnostic) and only resets the payment form
// + outstanding/history/status queries to the newly active category.
//
// Outstanding Balance now comes straight off get-semester-status
// (nche/get-semester-status.md, guild/get-semester-status.md) instead of
// Payment Console's get-all-outstanding-ledgers — per request (2026-09-01),
// same endpoint the card-header due/paid badge already used. One Paid/Due/""
// row per semester, each with `amount` (the per-semester fee, added
// 2026-11-11), so the table shows the fee and a status badge per semester
// and the summary adds up the amount due.
const CATEGORY_LABEL: Record<PaymentCategory, string> = { nche: 'NCHE', guild: 'Guild' }
const HISTORY_PAGE_SIZE = 10

function applicantName(a: { firstName: string | null; lastName: string | null }) {
  return `${a.firstName ?? ''}${a.lastName ? ` ${a.lastName}` : ''}`.trim() || '—'
}
function searchResultName(a: { studentName: string | null; firstName: string | null }) {
  return a.studentName || a.firstName || '—'
}

// The NCHE tab's dedicated picker (get-nche-search.md) returns a
// differently-shaped item (studentName/studentNum/programName/semesterName,
// no appRefNo/phone/email) than the Guild tab's generic Payment Console
// search (appRefNo/firstName/phone/emailId) — both are normalized into this
// one shape so the dropdown/select-handler below don't need to branch on
// category. `applicationGuid` is nullable coming off the NCHE picker (a hit
// with no active application) — those rows render but aren't selectable,
// since everything downstream (profile/outstanding/history) keys off it.
interface SearchHit {
  key: string
  applicationGuid: string | null
  studentGuid: string | null
  name: string
  subtitle: string
}

function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '—'
}
function todayYmd() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
// status is exactly "Paid" | "Due" | "" per nche/get-semester-status.md —
// matched precisely rather than by substring, with the same grey fallback
// an earlier, wrong-shape version of this function used for "anything
// unrecognized" (Guild's status values are inferred identical, not
// independently confirmed).
function statusBadgeClass(status: string | null | undefined) {
  if (status === 'Paid') return 'badge-green'
  if (status === 'Due') return 'badge-red'
  return 'badge-grey'
}

// One row per semester from get-semester-status (nche/get-semester-status.md,
// guild/get-semester-status.md), in Payment Console's Fee Breakdown grid:
// the semester, its fee (`amount`, the full per-semester rate, not what's
// been paid) and its status. The summary's amount due adds up the Due rows.
function RegulatoryOutstandingTable({ items, isLoading, isError, category }: { items: RegulatorySemesterStatus[] | null | undefined; isLoading: boolean; isError: boolean; category: PaymentCategory }) {
  if (isLoading) return <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading outstanding balance…</div>
  if (isError) return <div className="text-clr-red text-center" style={{ padding: 16, fontSize: 12.5 }}><i className="lni lni-warning"></i> Couldn&apos;t load the outstanding balance.</div>
  const semesters = items ?? []
  if (semesters.length === 0) return <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>No {CATEGORY_LABEL[category]} semester schedule found for this application.</div>
  const due = semesters.filter(s => s.status === 'Due')
  const paidCount = semesters.filter(s => s.status === 'Paid').length
  // Older responses had no amount; show "—" rather than 0 for those.
  const hasAmounts = semesters.some(s => typeof s.amount === 'number')
  const amountDue = due.reduce((sum, s) => sum + (s.amount ?? 0), 0)
  const fmt = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (
    <>
      <div className="recgrid recgrid-2col pcx-ledgers" style={{ gridTemplateColumns: 'minmax(0, 1fr) auto auto' }}>
        <div className="recgrid-row recgrid-hdr">
          <span>Semester</span>
          <span style={{ textAlign: 'right' }}>Fee</span>
          <span>Status</span>
        </div>
        {semesters.map(s => (
          <div className="recgrid-row recgrid-body" key={s.semesterGuid}>
            <span className="pcx-ledger-cell"><span className="pcx-ledger-name">{s.semName}</span></span>
            <span data-label="Fee" className="tabular-nums" style={{ textAlign: 'right' }}>{typeof s.amount === 'number' ? fmt(s.amount) : '—'}</span>
            <span data-label="Status"><span className={`badge ${statusBadgeClass(s.status)}`}>{s.status || 'Not Yet Due'}</span></span>
          </div>
        ))}
      </div>
      <dl className="pcx-summary">
        <div><dt>Semesters paid</dt><dd>{paidCount} of {semesters.length}</dd></div>
        <div><dt>Semesters due</dt><dd className={due.length > 0 ? 'text-amber' : undefined}>{due.length}</dd></div>
        {hasAmounts && (
          <div className="pcx-summary-total"><dt>Amount due</dt><dd className={amountDue > 0 ? 'text-amber' : undefined}>{fmt(amountDue)}</dd></div>
        )}
      </dl>
    </>
  )
}

export default function NcheGuildPaymentPage() {
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  const [result, setResult] = useState<ActionResult | null>(null)
  const [successModal, setSuccessModal] = useState<{ title: string; rows: [string, string][] } | null>(null)

  // Cancel (post-payment-{nche,guild}-cancel.md) replaced Delete on
  // 2026-11-26: the DELETE routes are gone, and a cancelled payment stays in
  // the history marked Cancelled. Needs finance.ncheguildpayment.cancel.
  const cancelPerms = useCancelPermissions()
  const cancelPayment = useCancelPayment()
  const [cancelEntry, setCancelEntry] = useState<RegulatoryPaymentHistoryEntry | null>(null)

  // View/Edit modals (get-payment-nches.md's category-agnostic pair,
  // put-payment-nche.md/put-payment-guild.md) — same convention as Payment
  // Console's own View/Edit actions on its Tuition history table.
  const [viewEntry, setViewEntry] = useState<RegulatoryPaymentHistoryEntry | null>(null)
  const [editTarget, setEditTarget] = useState<RegulatoryPaymentHistoryEntry | null>(null)

  const [category, setCategory] = useState<PaymentCategory>('nche')

  // Payment History as a popup (2026-09-15) — same move Payment Console's
  // own Semester/Other Payment tabs made: off a permanent card merged into
  // the hero, onto a pc-hero-action button that opens it instead.
  const [showHistory, setShowHistory] = useState(false)

  const [search, setSearch] = useState('')
  const [committedSearch, setCommittedSearch] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const searchBoxRef = useRef<HTMLDivElement>(null)
  const [selectedApplicationGuid, setSelectedApplicationGuid] = useState<string | null>(null)
  const [selectedStudentGuidHint, setSelectedStudentGuidHint] = useState<string | null>(null)

  const searchTermLen = search.trim().length
  const searchEnabled = searchFocused && (searchTermLen === 0 || searchTermLen >= 2)
  const searchTooShort = searchTermLen === 1
  const searchTerm = committedSearch || search.trim()

  // NCHE has its own dedicated picker (get-nche-search.md); Guild has no
  // documented equivalent yet and still goes through Payment Console's
  // generic search — only one of these two hooks is actually enabled at a
  // time, gated on the active tab. Both are the infinite-scroll variant
  // (same mechanism as the student module's own student-master search
  // dropdown) — scrolling the results list near its bottom fetches the
  // next page instead of this dropdown being capped at a fixed 15 rows.
  const {
    data: nchePages, fetchNextPage: fetchNextNchePage, hasNextPage: hasNextNchePage, isFetchingNextPage: isFetchingNextNchePage,
    isFetching: isNcheSearching, isError: isNcheSearchError, error: ncheSearchError,
  } = useNcheStudentSearchInfinite(searchTerm, 15, category === 'nche' && searchEnabled)
  const {
    data: guildPages, fetchNextPage: fetchNextGuildPage, hasNextPage: hasNextGuildPage, isFetchingNextPage: isFetchingNextGuildPage,
    isFetching: isGuildSearching, isError: isGuildSearchError, error: guildSearchError,
  } = useSearchStudentsInfinite(searchTerm, 15, category === 'guild' && searchEnabled)

  const isSearching = category === 'nche' ? isNcheSearching : isGuildSearching
  const isSearchError = category === 'nche' ? isNcheSearchError : isGuildSearchError
  const searchError = category === 'nche' ? ncheSearchError : guildSearchError
  const isFetchingNextSearchPage = category === 'nche' ? isFetchingNextNchePage : isFetchingNextGuildPage
  const hasNextSearchPage = category === 'nche' ? hasNextNchePage : hasNextGuildPage
  const fetchNextSearchPage = category === 'nche' ? fetchNextNchePage : fetchNextGuildPage
  const matches: SearchHit[] = category === 'nche'
    ? (nchePages?.pages.flatMap(p => p.items) ?? []).map((a, i) => ({
      key: `${a.applicationGuid ?? a.studentGuid}-${i}`,
      applicationGuid: a.applicationGuid,
      studentGuid: a.studentGuid,
      name: a.studentName || a.studentNum || '—',
      // studentNum is the registration number (get-nche-search.md) — labelled,
      // so it reads as the reg. no rather than an unexplained code.
      subtitle: [a.studentNum ? `Reg. No ${a.studentNum}` : null, a.programName, a.semesterName].filter(Boolean).join(' · ') || '—',
    }))
    : (guildPages?.pages.flatMap(p => p.items) ?? []).map(a => ({
      key: a.applicationGuid,
      applicationGuid: a.applicationGuid,
      studentGuid: a.studentGuid,
      name: searchResultName(a) as string,
      subtitle: [a.appRefNo, a.phone ?? '—', a.emailId ?? '—'].join(' · '),
    }))

  // Same scrollTop > 0 guard TableSearch's own handleResultsScroll uses —
  // see that component's comment: a plain distance-to-bottom check alone
  // fires spuriously on a short list right after a new page loads, even
  // with no user interaction.
  function handleSearchResultsScroll(e: React.UIEvent<HTMLDivElement>) {
    if (!hasNextSearchPage || isFetchingNextSearchPage) return
    const el = e.currentTarget
    if (el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 48) fetchNextSearchPage()
  }

  useEffect(() => {
    if (!searchFocused) return
    function handle(e: MouseEvent) {
      if (!searchBoxRef.current?.contains(e.target as Node)) setSearchFocused(false)
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [searchFocused])

  const { data: profile, isLoading: isProfileLoading, isError: isProfileError, error: profileError } = useStudentProfile(selectedApplicationGuid, !!selectedApplicationGuid, selectedStudentGuidHint)
  const studentGuid = profile?.studentGuid ?? selectedStudentGuidHint ?? null

  // get-semester-status returns one row per semester in the program, not a
  // single current-status object — the card-header badge shows whichever
  // semester is currently Due (the one the cashier should be collecting
  // for), falling back to "fully paid" once nothing is left Due, while the
  // Outstanding Balance card below lists every row. Also now the sole
  // source for that card (see this page's own top-of-file comment) —
  // Payment Console's get-all-outstanding-ledgers is no longer fetched here.
  const { data: semesterStatusList, isLoading: isOutstandingLoading, isError: isOutstandingError } = useRegulatorySemesterStatus(category, selectedApplicationGuid, !!selectedApplicationGuid, studentGuid)
  const dueSemester = semesterStatusList?.find(s => s.status === 'Due') ?? null
  const allSemestersPaid = !!semesterStatusList?.length && semesterStatusList.every(s => s.status === 'Paid')
  const historyQuery = useRegulatoryPaymentHistory(category, studentGuid, !!studentGuid)
  const { data: historyData, isLoading: isHistoryLoading } = historyQuery
  const { openRecord, closeModal } = useRecordPopups(historyQuery)

  // View and Edit show one row of the history, and there is no API for a single
  // payment: each opening reloads the history and takes the payment from that.
  const [loadingPopup, setLoadingPopup] = useState<'view' | 'edit' | null>(null)
  const popupLoadRef = useRef(0)
  async function openPayment(row: RegulatoryPaymentHistoryEntry, popup: 'view' | 'edit') {
    if (loadingPopup) return
    const load = ++popupLoadRef.current
    setLoadingPopup(popup)
    const fresh = await historyQuery.refetch()
    if (load !== popupLoadRef.current) return // closed while loading
    setLoadingPopup(null)
    if (fresh.isError) { showToast(fresh.error.message || 'Could not load this payment.', 'error'); return }
    const entry = fresh.data?.items.find(h => h.paymentGuid === row.paymentGuid)
    if (!entry) { showToast('This payment is no longer in the history.', 'error'); return }
    if (popup === 'edit' && entry.isCancelled) { showToast('This payment has been cancelled, so it can’t be edited.', 'error'); return }
    openRecord(popup)
    if (popup === 'view') setViewEntry(entry)
    else setEditTarget(entry)
  }
  const history = useMemo(() => historyData?.items ?? [], [historyData])
  const historyTotalPaid = historyData?.totalPaid ?? []
  // Payment History is fetched whole per student — not server-paginated —
  // so it's paged client-side, same as Payment Console's own left-column
  // Payment History card.
  const [historyPage, setHistoryPage] = useState(1)
  useEffect(() => setHistoryPage(1), [studentGuid, category])
  const historyTotalPages = Math.max(1, Math.ceil(history.length / HISTORY_PAGE_SIZE))
  // A delete can shrink the list enough that the page the user was on no
  // longer exists (e.g. deleting the only row on the last page) — clamp
  // back rather than stranding the view on an empty page.
  useEffect(() => { if (historyPage > historyTotalPages) setHistoryPage(historyTotalPages) }, [historyTotalPages, historyPage])
  const pagedHistory = history.slice((historyPage - 1) * HISTORY_PAGE_SIZE, historyPage * HISTORY_PAGE_SIZE)

  const [amount, setAmount] = useState('')
  const [payDate, setPayDate] = useState(todayYmd)
  const [pnrNumber, setPnrNumber] = useState('')
  const [remarks, setRemarks] = useState('')
  const [bankDeposit, setBankDeposit] = useState('')
  // Payments are in the default currency (Uganda Shillings) only: the rate and
  // balance are in it and nothing is converted, so the server rejects any
  // other. Shown read-only; its guid is still sent on create.
  const { data: currencyDropdownItems = [], isLoading: isCurrencyLoading } = useCurrenciesDropdown()
  const currency = currencyDropdownItems.find(c => c.isDefault && c.currencyGuid)
  const currencyGuid = currency?.currencyGuid ?? ''
  // Inline field errors: amount, currencyGuid, payDate, reference.
  const [errors, setErrors] = useState<Record<string, string>>({})
  function clearError(field: string) {
    setErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev))
  }
  function fieldErr(field: string) {
    return errors[field] ? <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors[field]}</p> : null
  }

  const createPayment = useCreateRegulatoryPayment(category)

  function resetForm() {
    setAmount('')
    setPayDate(todayYmd())
    setPnrNumber('')
    setRemarks('')
    setBankDeposit('')
    setErrors({})
  }

  // "Discard changes?" for the payment form: New Search, the browser Back
  // button and the app's links.
  const guard = useUnsavedChangesGuard({
    isOpen: !!selectedApplicationGuid,
    resetKey: `${selectedApplicationGuid ?? ''}|${category}`,
    snapshot: JSON.stringify({ amount, payDate, pnrNumber, remarks, bankDeposit }),
  })

  function switchCategory(next: PaymentCategory) {
    if (next === category) return
    setCategory(next)
    resetForm()
  }

  function selectStudent(applicationGuid: string, name: string, studentGuidHintVal: string | null) {
    setSelectedApplicationGuid(applicationGuid)
    setSelectedStudentGuidHint(studentGuidHintVal)
    setSearch(name)
    setCommittedSearch('')
    setSearchFocused(false)
    resetForm()
  }

  function handleClear() {
    setSelectedApplicationGuid(null)
    setSelectedStudentGuidHint(null)
    setSearch('')
    setCommittedSearch('')
    resetForm()
    setSuccessModal(null)
    setCancelEntry(null)
    showToast('Form cleared.', 'warn')
  }

  // The create validator (post-payment-nche.md / post-payment-guild.md ›
  // Validation), checked all at once and shown inline. "Multiple of the
  // configured rate" and "not more than the outstanding balance" stay with
  // the server (semester-status now shows the rate, but the server owns the
  // rule) and land under Amount (see onError below).
  function validate(): Record<string, string> {
    const e: Record<string, string> = {}
    const amt = parseFloat(amount)
    if (!amount.trim()) e.amount = 'Amount is required.'
    else if (isNaN(amt) || amt <= 0) e.amount = 'Amount must be greater than 0.'
    if (!currencyGuid) e.currencyGuid = isCurrencyLoading ? 'The currency is still loading.' : 'No default currency is available. Ask an administrator to check Currency Master.'
    if (!payDate) e.payDate = 'Payment date is required.'
    const refError = validateReference(category, category === 'nche' ? pnrNumber : bankDeposit)
    if (refError) e.reference = refError
    return e
  }

  function handleSave() {
    if (!profile || !selectedApplicationGuid) { showToast('Please select a student first.', 'warn'); return }
    const errs = validate()
    setErrors(errs)
    if (Object.keys(errs).length) { scrollToFirstError(errs); return }
    const amt = parseFloat(amount)

    const categoryFields = category === 'nche'
      ? { pnrNumber: pnrNumber.trim(), remarks: remarks.trim() || null }
      : { bankDeposit: bankDeposit.trim() }

    createPayment.mutate(
      { applicationGuid: selectedApplicationGuid, studentGuid, amount: amt, currencyGuid, payDate, ...categoryFields },
      {
        onSuccess: result => {
          setSuccessModal({
            title: `${CATEGORY_LABEL[category]} Payment Recorded`,
            rows: [
              ['Amount', amt.toLocaleString()],
              ['Remaining Balance', result.remainingBalance.toLocaleString()],
            ],
          })
          resetForm()
        },
        onError: (error: Error) => {
          // The 400 "not a multiple of the configured rate" / "exceeds
          // outstanding balance" business errors, a bad reference number and a
          // rejected currency go under their field, in the server's own words; any
          // other failure (application not found, etc.) goes to the failure popup.
          const msg = error.message || ''
          const field = regulatoryErrorField(msg)
          if (field) {
            const e = { [field]: msg }
            setErrors(prev => ({ ...prev, ...e }))
            scrollToFirstError(e)
            return
          }
          setResult({ ok: false, title: `Couldn't Record ${CATEGORY_LABEL[category]} Payment`, msg: msg || `Failed to save ${CATEGORY_LABEL[category]} payment. Please try again.` })
        },
      },
    )
  }

  const isSaving = createPayment.isPending

  const fullName = profile ? applicantName(profile) : ''
  const intake = profile?.intakeCode && profile.intakeCode !== 'null' ? profile.intakeCode : null
  const regStatus = profile?.regStatusName?.trim() || null
  const regTone = regStatus && /yet|pending|not|block|hold/i.test(regStatus) ? 'amber' : 'green'
  const semesterCount = semesterStatusList?.length ?? 0
  const dueCount = semesterStatusList?.filter(s => s.status === 'Due').length ?? 0
  const paidCount = semesterStatusList?.filter(s => s.status === 'Paid').length ?? 0
  const paidPct = semesterCount > 0 ? (paidCount / semesterCount) * 100 : 0
  const facts: { label: string; value: string | null | undefined; mono?: boolean }[] = profile ? [
    // Often the same number — shown once when they match.
    ...(profile.studentNum && profile.studentNum === profile.studentRegNo
      ? [{ label: 'Student / Reg. no.', value: profile.studentNum, mono: true }]
      : [
          { label: 'Student no.', value: profile.studentNum, mono: true },
          { label: 'Reg. no.', value: profile.studentRegNo, mono: true },
        ]),
    { label: 'Campus', value: profile.campusName },
    { label: 'Semester', value: profile.semesterName },
    { label: 'Intake', value: intake },
    { label: 'Batch · Year', value: [profile.batchCode, profile.yearCode].filter(Boolean).join(' · ') || null },
    { label: 'Phone', value: profile.phone },
    { label: 'Email', value: profile.emailId ?? profile.universityEmail },
    { label: 'Refugee', value: refugeeLabel(profile.refugee) },
    { label: 'Category', value: sponsorCategoryLabel(profile) },
  ] : []
  const payAmountNum = parseFloat(amount) || 0
  const payCurrencyCode = currency?.currencyCode ?? ''
  const reference = category === 'nche' ? pnrNumber.trim() : bankDeposit.trim()

  return (
    <>
      <div className="page active" id="page-nche-guild-payment">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">NCHE &amp; Guild Payment</div>
            <div className="pg-sub">Search student → view outstanding balance → record payment</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {profile && (
              <button className="btn btn-neu btn-sm" onClick={() => setShowHistory(true)}>
                <i className="lni lni-folder"></i> Payment History
              </button>
            )}
            {selectedApplicationGuid && <button className="btn btn-neu btn-sm" onClick={() => guard.confirmThen(handleClear, 'clear')}><i className="lni lni-reload"></i> New Search</button>}
          </div>
        </div>

        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-search-alt"></i></span> Student Search</div>
          </div>
          <div className="fg" style={{ marginBottom: 0, position: 'relative' }} ref={searchBoxRef}>
            {/* Same label on both tabs per request (2026-09-01) — Guild's
                placeholder below stays tab-specific since its search really
                does still match on ref no/phone/email too (Payment
                Console's generic search), unlike NCHE's dedicated picker. */}
            <div className="lbl">Search by Student Name or Registration No <span className="req">*</span></div>
            <div className="inp-wrap">
              <span className="inp-icon"><i className="lni lni-search-alt"></i></span>
              <input
                className="ctrl"
                type="text"
                // Both endpoints match the registration number (get-nche-search.md,
                // get-payment-console-search.md) — say so; the old NCHE example
                // was a made-up "STU/2024/001" format.
                placeholder={category === 'nche' ? 'Reg. no or name, e.g. 027240104' : 'Reg. no, App ref, name, phone or email'}
                value={search}
                onChange={e => setSearch(e.target.value)}
                onFocus={() => setSearchFocused(true)}
              />
            </div>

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
                    an already-loaded list; isFetchingNextSearchPage's own row
                    further down covers that case instead. */}
                {searchTooShort ? (
                  <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>Type at least 2 characters to search.</div>
                ) : <>
                {isSearching && matches.length === 0 && <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>Searching…</div>}
                {!isSearching && isSearchError && matches.length === 0 && (
                  <div className="text-clr-red px-3 py-2" style={{ fontSize: 12.5 }}>
                    <i className="lni lni-warning"></i> {studentLookupErrorMessage(searchError, 'search', 'Search failed. Please try again.')}
                  </div>
                )}
                {!isSearching && !isSearchError && matches.length === 0 && (
                  <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>No applications found.</div>
                )}
                {matches.map(a => {
                  const selectable = !!a.applicationGuid
                  return (
                    <div
                      key={a.key}
                      className={selectable ? 'cursor-pointer px-3 py-2 hover:bg-b50 border-b border-g100 last:border-b-0' : 'px-3 py-2 border-b border-g100 last:border-b-0 opacity-50'}
                      title={selectable ? undefined : 'No active application on file — cannot be selected here.'}
                      onClick={() => selectable && selectStudent(a.applicationGuid as string, a.name, a.studentGuid)}
                    >
                      <div className="font-bold">{a.name}</div>
                      <div className="text-g500" style={{ fontSize: 11 }}>{a.subtitle}</div>
                    </div>
                  )
                })}
                {isFetchingNextSearchPage && (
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

        {profile && (
          <>
            <div className="pc-tabs">
              <button className={`pc-tab-btn${category === 'nche' ? ' active' : ''}`} onClick={() => switchCategory('nche')}>
                <i className="lni lni-graduation"></i> NCHE
              </button>
              <button className={`pc-tab-btn${category === 'guild' ? ' active' : ''}`} onClick={() => switchCategory('guild')}>
                <i className="lni lni-users"></i> Guild
              </button>
            </div>

            {/* Same .pcx-student card as Payment Console: identity on the left,
                this category's figures on the right, facts in a row below. */}
            <section className="card pcx-student" aria-label="Student">
              <div className="pcx-student-top">
                <div className="pcx-student-id">
                  <StudentAvatar className="pcx-avatar" photoUrl={profile?.photoUrl} initials={initialsFor(fullName)} name={fullName} />
                  <div className="min-w-0">
                    <div className="pcx-name-row">
                      <h2 className="pcx-name">{fullName}</h2>
                      {regStatus && <span className={`pcx-pill pcx-pill-${regTone}`}><span className="pcx-dot" aria-hidden="true"></span>{regStatus}</span>}
                    </div>
                    <p className="pcx-sub">{profile.programName ?? '—'}</p>
                    <div className="pcx-meta">
                      {intake && <span className="pcx-meta-chip">Intake <b>{intake}</b></span>}
                      <span className="pcx-meta-chip">Application <b className="tabular-nums">{profile.appRefNo}</b></span>
                    </div>
                  </div>
                </div>
                {semesterCount > 0 && (
                  <div className="pcx-figures">
                    <div className={`pcx-figure${dueCount > 0 ? ' pcx-figure-due' : ''}`}>
                      <span className="pcx-figure-lbl">{CATEGORY_LABEL[category]} semesters due</span>
                      <span className={`pcx-figure-val${dueCount > 0 ? ' text-amber' : ''}`}>{dueCount}</span>
                      {dueSemester && <span className="pcx-figure-note">{dueSemester.semName}</span>}
                    </div>
                    <div className="pcx-figure">
                      <span className="pcx-figure-lbl">{CATEGORY_LABEL[category]} paid</span>
                      <span className="pcx-figure-val">{paidPct.toFixed(1).replace(/\.0$/, '')}%</span>
                      <span className="pcx-mini-bar" role="img" aria-label={`${paidCount} of ${semesterCount} semesters paid`}>
                        <span style={{ width: `${paidPct}%` }}></span>
                      </span>
                      <span className={`pcx-figure-note${allSemestersPaid ? ' is-done' : ''}`}>
                        {allSemestersPaid
                          ? <><i className="lni lni-checkmark-circle" aria-hidden="true"></i> Fully settled</>
                          : <>{paidCount} of {semesterCount} semesters</>}
                      </span>
                    </div>
                  </div>
                )}
              </div>
              <dl className="pcx-facts" style={{ '--n': facts.length } as React.CSSProperties}>
                {facts.map(f => (
                  <div key={f.label}>
                    <dt>{f.label}</dt>
                    <dd className={f.mono ? 'tabular-nums' : undefined} title={f.value || '—'}>{f.value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Payment History — popup (2026-09-15), same modal-overlay/
                modal-lg shell as Payment Console's own showPaymentHistory. */}
            {showHistory && (
              <div className="modal-overlay open">
                <div className="modal modal-lg" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '85vh' }} onClick={e => e.stopPropagation()}>
                  <div className="modal-hdr modal-hdr-blue" style={{ flexShrink: 0 }}>
                    <div className="modal-title"><i className="lni lni-folder"></i> Payment History</div>
                    <button className="modal-close" onClick={() => setShowHistory(false)}><i className="lni lni-close"></i></button>
                  </div>
                  <div style={{ padding: 20, overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
                    {isHistoryLoading ? (
                      <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Loading payment history…</div>
                    ) : history.length === 0 ? (
                      <div className="text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>No {CATEGORY_LABEL[category]} payments recorded yet.</div>
                    ) : (
                      <>
                      <ScrollTable className="no-sticky-col">
                        <table>
                          <thead>
                            <tr>
                              <th style={{ width: 40 }}></th>
                              <th>Payment Date</th>
                              <th>{REFERENCE_FIELD[category].label}</th>
                              <th>Amount</th>
                              {category === 'nche' && <th>Remarks</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {pagedHistory.map(h => (
                              <tr key={h.paymentGuid}>
                                <td>
                                  <ActionMenu>
                                    <button className="btn btn-neu btn-sm" onClick={() => openPayment(h, 'view')}>
                                      <i className="lni lni-eye"></i> View
                                    </button>
                                    {permissions.edit && (
                                      <button className="btn btn-neu btn-sm" disabled={!!h.isCancelled} onClick={() => openPayment(h, 'edit')}>
                                        <i className="lni lni-pencil-alt"></i> Edit
                                      </button>
                                    )}
                                    {cancelPerms.canCancel(category === 'nche' ? 3 : 4) && !h.isCancelled && (
                                      <button className="btn btn-neu btn-sm" onClick={() => setCancelEntry(h)}>
                                        <i className="lni lni-ban"></i> Cancel
                                      </button>
                                    )}
                                  </ActionMenu>
                                </td>
                                <td>
                                  {h.payDate.slice(0, 10)}
                                  {h.isCancelled && <div className="mt-1"><CancelledBadge row={h} /></div>}
                                </td>
                                {category === 'nche' ? (
                                  <td className="font-mono text-blue">{h.pnrNumber ?? '—'}</td>
                                ) : (
                                  <td className="text-muted">{h.bankDeposit ?? '—'}</td>
                                )}
                                <td className="text-green font-bold">{h.amount.toLocaleString()}</td>
                                {category === 'nche' && <td className="text-muted">{h.remarks ?? '—'}</td>}
                              </tr>
                            ))}
                          </tbody>
                          {/* One row per currency, never added together. Covers every
                              payment, not just this page. */}
                          {historyTotalPaid.length > 0 && (
                            <tfoot>
                              {historyTotalPaid.map((t, i) => (
                                <tr key={t.currency?.currencyGuid ?? i}>
                                  <td colSpan={3} className="tfoot-label">{i === 0 && <>Total paid{historyTotalPages > 1 && <span className="text-g500" style={{ fontWeight: 400 }}> · all pages</span>}</>}</td>
                                  <td className="text-green font-bold tabular-nums">{t.currency?.currencyCode} {formatTotalAmount(t.totalAmount)}</td>
                                  {category === 'nche' && <td />}
                                </tr>
                              ))}
                            </tfoot>
                          )}
                        </table>
                      </ScrollTable>
                      <Pagination page={historyPage} totalPages={historyTotalPages} totalCount={history.length} itemLabel="payments" onPageChange={setHistoryPage} />
                      </>
                    )}
                  </div>
                  <div className="modal-footer" style={{ flexShrink: 0 }}>
                    <button className="btn btn-neu flex-1 justify-center" onClick={() => setShowHistory(false)}>Close</button>
                  </div>
                </div>
              </div>
            )}

            {/* Loading / no schedule / fully paid — one full-width card each,
                with no payment form, same as Payment Console's tuition tab:
                with nothing to bill, any amount would only be rejected. */}
            {isOutstandingLoading && (
              <div className="card text-g400 text-center" style={{ padding: 16, fontSize: 12.5 }}>Checking outstanding balance…</div>
            )}
            {!isOutstandingLoading && !isOutstandingError && !semesterStatusList?.length && (
              <div className="card text-center" style={{ padding: 24 }}>
                <div className="text-g400" style={{ fontSize: 22 }}><i className="lni lni-calendar"></i></div>
                <div className="font-bold text-g700" style={{ fontSize: 13.5 }}>No {CATEGORY_LABEL[category]} schedule</div>
                <div className="text-g400 mt-1" style={{ fontSize: 12.5 }}>This application has no {CATEGORY_LABEL[category]} semester schedule — there is nothing to bill right now.</div>
              </div>
            )}
            {!isOutstandingLoading && !isOutstandingError && allSemestersPaid && (
              <div className="card text-center" style={{ padding: 24 }}>
                <div className="pc-receipt-check" style={{ fontSize: 22 }}><i className="lni lni-checkmark-circle"></i></div>
                <div className="font-bold text-g700" style={{ fontSize: 13.5 }}>Fully settled</div>
                <div className="text-g400 mt-1" style={{ fontSize: 12.5 }}>Every semester&apos;s {CATEGORY_LABEL[category]} fee is paid — there is nothing to bill right now.</div>
              </div>
            )}

            {/* Outstanding Balance (left) / Record Payment (right), same split
                as Payment Console. Only once there's something to bill, or the
                status failed to load — the grid shows that error and the
                cashier can still record a payment. */}
            {!isOutstandingLoading && (isOutstandingError || (!!semesterStatusList?.length && !allSemestersPaid)) && (
            <div className="pc-tuition-split">
              <div className="card pcx-panel min-w-0">
                <div className="pcx-panel-hdr">
                  <div className="min-w-0">
                    <h3 className="pcx-panel-title">Outstanding Balance</h3>
                    <p className="pcx-panel-sub">{CATEGORY_LABEL[category]} status for each semester</p>
                  </div>
                  {dueSemester && <span className={`badge ${statusBadgeClass(dueSemester.status)}`}>{dueSemester.semName} — Due</span>}
                </div>
                <RegulatoryOutstandingTable items={semesterStatusList} isLoading={isOutstandingLoading} isError={isOutstandingError} category={category} />
              </div>

              <div className="card pcx-panel min-w-0">
                <div className="pcx-panel-hdr">
                  <div>
                    <h3 className="pcx-panel-title">Record Payment</h3>
                    <p className="pcx-panel-sub">Fields marked <span className="req">*</span> are required</p>
                  </div>
                  <button type="button" className="btn btn-neu btn-sm" onClick={() => setShowHistory(true)}>
                    <i className="lni lni-folder"></i> Payment History
                  </button>
                </div>

                <div className="pcx-collect" aria-live="polite">
                  <span className="pcx-collect-lbl">Amount to collect</span>
                  <div className="pcx-collect-amt">
                    <span className="pcx-collect-cur">{payCurrencyCode}</span>
                    <span className="pcx-collect-val">{payAmountNum.toLocaleString()}</span>
                  </div>
                  <span className="pcx-collect-meta">
                    {CATEGORY_LABEL[category]} · {payDate || 'No date'} · {reference || (category === 'nche' ? 'No PNR number yet' : 'No bank deposit yet')}
                  </span>
                </div>

                <div className="g2">
                  <div className="fg">
                    <label className="lbl" htmlFor="reg-currency">Currency Received <span className="req">*</span></label>
                    <input
                      id="reg-currency" className="ctrl" type="text" readOnly
                      style={{ background: 'var(--g100)', cursor: 'default' }}
                      value={currency ? `${currency.currencyCode} — ${currency.currencyName}` : isCurrencyLoading ? 'Loading…' : 'Not available'}
                    />
                    {fieldErr('currencyGuid')}
                  </div>
                  <div className="fg">
                    <label className="lbl" htmlFor="pcx-amount">Amount Received <span className="req">*</span></label>
                    <div className={`pcx-amount${errors.amount ? ' has-error' : ''}`}>
                      {payCurrencyCode && <span className="pcx-amount-cur">{payCurrencyCode}</span>}
                      <input
                        id="pcx-amount"
                        type="number" min={0} step={0.01} placeholder="0.00"
                        aria-invalid={!!errors.amount}
                        // Number inputs still accept e/E/+/-; none is a valid amount (> 0).
                        onKeyDown={e => { if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault() }}
                        value={amount} onChange={e => { setAmount(stripLeadingZeros(e.target.value)); clearError('amount') }}
                      />
                    </div>
                    {errors.amount
                      ? fieldErr('amount')
                      : <div style={{ fontSize: 11, color: 'var(--g500)', marginTop: 4 }}>Must be a multiple of the configured {CATEGORY_LABEL[category]} rate, and not more than the outstanding balance.</div>}
                  </div>
                </div>

                <div className="g2">
                  <div className="fg">
                    <div className="lbl">Payment Date <span className="req">*</span></div>
                    <DatePicker value={payDate} onChange={v => { setPayDate(v); clearError('payDate') }} hasError={!!errors.payDate} />
                    {fieldErr('payDate')}
                  </div>
                  <div className="fg">
                    <label className="lbl" htmlFor="reg-reference">{REFERENCE_FIELD[category].label} <span className="req">*</span></label>
                    <input
                      id="reg-reference" className="ctrl" type="text" maxLength={REFERENCE_MAX}
                      inputMode={category === 'nche' ? 'numeric' : undefined}
                      placeholder={REFERENCE_FIELD[category].placeholder}
                      aria-invalid={!!errors.reference}
                      style={errors.reference ? { borderColor: 'var(--red)' } : undefined}
                      value={category === 'nche' ? pnrNumber : bankDeposit}
                      // PNR: digits only, anything else is dropped as it's typed or pasted.
                      onChange={e => { if (category === 'nche') setPnrNumber(digitsOnly(e.target.value)); else setBankDeposit(e.target.value); clearError('reference') }}
                    />
                    {fieldErr('reference')}
                  </div>
                </div>

                {category === 'nche' && (
                  <div className="fg">
                    <div className="lbl">Remarks <span className="text-g400" style={{ fontWeight: 500 }}>(optional)</span></div>
                    <textarea className="ctrl" rows={2} placeholder="Notes" value={remarks} onChange={e => setRemarks(e.target.value)} />
                  </div>
                )}

                <div className="pcx-actions">
                  {/* Cancel clears the form back to its defaults — nothing has been sent. */}
                  <button type="button" className="btn btn-neu btn-lg" onClick={resetForm} disabled={isSaving}>
                    Cancel
                  </button>
                  {permissions.add && (
                    <button type="button" className="btn btn-primary btn-lg pcx-submit" disabled={isSaving} onClick={handleSave}>
                      <i className="lni lni-save"></i> {isSaving ? 'Saving…' : 'Save Payment'}
                    </button>
                  )}
                </div>
              </div>
            </div>
            )}
          </>
        )}
      </div>

      {successModal && (
        <PaymentSuccessModal
          isOpen={!!successModal}
          onClose={() => setSuccessModal(null)}
          showToast={showToast}
          title={successModal.title}
          rows={successModal.rows}
        />
      )}

      {loadingPopup && (
        <div className="modal-overlay open">
          <div className={`modal ${loadingPopup === 'view' ? 'modal-sm' : 'modal-md'}`} role="dialog" aria-modal="true" aria-labelledby="reg-payment-loading-title">
            <div className="modal-hdr modal-hdr-blue">
              <div className="modal-title" id="reg-payment-loading-title"><i className={`lni ${loadingPopup === 'view' ? 'lni-eye' : 'lni-pencil-alt'}`} aria-hidden="true"></i> {loadingPopup === 'edit' && 'Edit '}{CATEGORY_LABEL[category]} Payment</div>
              <button type="button" className="modal-close" onClick={() => { popupLoadRef.current++; setLoadingPopup(null) }} aria-label="Close"><i className="lni lni-close"></i></button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 200 }} role="status">
              <i className="lni lni-spinner-arrow spin text-b500" aria-hidden="true" />
              <span style={{ color: 'var(--g500)' }}>Loading payment details…</span>
            </div>
          </div>
        </div>
      )}
      <ViewRegulatoryPaymentModal isOpen={!!viewEntry} onClose={() => { setViewEntry(null); closeModal('view') }} showToast={showToast} entry={viewEntry} category={category} />
      <EditRegulatoryPaymentModal
        isOpen={!!editTarget}
        onClose={() => { setEditTarget(null); closeModal('edit') }}
        showToast={showToast}
        target={editTarget}
        category={category}
        applicationGuid={selectedApplicationGuid}
        studentGuid={studentGuid}
      />

      <CancelPaymentModal
        target={cancelEntry && {
          label: `${CATEGORY_LABEL[category]} payment of ${cancelEntry.amount.toLocaleString()} dated ${cancelEntry.payDate.slice(0, 10)}`,
        }}
        onClose={() => setCancelEntry(null)}
        showToast={showToast}
        isPending={cancelPayment.isPending}
        onConfirm={reason => cancelPayment.mutateAsync({ category: category === 'nche' ? 3 : 4, guid: cancelEntry!.paymentGuid, reason })}
      />

      <Toast toast={toast} />
      <ResultPopup result={result} onClose={() => setResult(null)} />
      {guard.dialog}
    </>
  )
}
