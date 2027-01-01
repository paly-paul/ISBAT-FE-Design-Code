import { apiGet, apiGetBlob, apiPost, apiPut, AuthError } from '../client'
import type { CancelledFields } from './paymentCancel'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Read-side of the Payment Console spec (Payment-Console/*.bru at repo
// root) — search/profile/ledgers/history only. Create/Update/Refund/
// Advance-Deposit endpoints are documented in that folder too but
// intentionally not wired here yet; /finance/payment-console's "Record
// Payment" step still fabricates its receipt locally.

// Confirmed via PaymentConsoleStudentSearch.bru — FinanceStudentSearchDto.
// Replaces the earlier ApplicationSummary shape (applicationGuid/appRefNo/
// firstName/lastName/phone/emailId/programGuid/action) that matched the
// Finance-side proxy endpoint this used to call: this DTO has no lastName/
// programGuid/action, but carries studentGuid and a pre-combined studentName
// up front — no separate profile fetch needed just to learn the display
// name or (for an already-enrolled applicant) the studentGuid.
export interface ApplicationSummary {
  applicationGuid: string
  studentGuid: string | null
  studentName: string | null
  firstName: string | null
  appRefNo: string
  emailId: string | null
  phone: string | null
}

interface ApplicationSummaryListResponse {
  items: ApplicationSummary[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

// Confirmed via payment-console/get-student-profile.md plus a real live
// response — the live DTO carries more than the spec's own sample shows.
// The docs mention the response also carries "any active discount
// assignments" but give no field name/shape for it — still omitted here
// rather than guessing.
export interface StudentProfile {
  applicationGuid: string
  appRefNo: string
  firstName: string | null
  lastName: string | null
  phone: string | null
  emailId: string | null
  intakeCode: string | null
  yearCode: string | null
  intakeGuid: string | null
  campusGuid: string | null
  // Pre-resolved, seen on a live student-profile response (2026-10-21).
  campusName?: string | null
  programGuid: string | null
  semesterGuid: string | null
  feeHdGuid: string | null
  batchGuid: string | null
  refugee: number | null
  refugeeId: string | null
  // The application's category (1 = self-paid). Can be stale after a sponsor
  // reassignment — use isSelfPaid/sponsorCategoryName below instead.
  studCategory: number | null
  // The student's own sponsor category (2026-11-23, see
  // erp-docs/pages/finance/sponsored-students.md) — the source of truth
  // once a student exists. All three are null when the student has no
  // category (or there's no student yet, or the sponsor-category migration
  // hasn't been run in this environment).
  sponsorCategoryGuid?: string | null
  sponsorCategoryName?: string | null
  isSelfPaid?: boolean | null
  gender: number | null
  action: number | null
  universityEmail: string | null
  // Confirmed via a real live student-profile response — not in the .md
  // spec's own sample. studentGuid is the one that matters functionally:
  // it's the studentGuid outstanding-ledgers/payable-ledgers/createPayment
  // all optionally accept (see get-outstanding-ledgers.md,
  // get-payable-ledgers.md) — null until the application becomes an
  // enrolled student, same lifecycle as studentRegNo/studentNum below.
  studentGuid: string | null
  studentRegNo: string | null
  studentNum: string | null
  studentName: string | null
  // Pre-resolved display names, server-side — prefer these over the
  // client-side GUID lookups (useProgramMasters/useBatches/
  // useSemestersForProgram) the page falls back to when a field here comes
  // back null, which a live sample confirms it can (programName, batchCode
  // and semesterName were all null on an application with a fee structure
  // and program level otherwise fully resolved).
  programCode: string | null
  programName: string | null
  programLevelGuid: string | null
  levelCode: string | null
  levelName: string | null
  semesterName: string | null
  batchCode: string | null
  batchIntakeCode: string | null
  feeCode: string | null
  intType: string | null
  admissionTypeLabel: string | null
  exemptionTypeGuid: string | null
  regStatus: number | null
  regStatusName: string | null
  // Signed, expiring link to the application's photo (added 2026-11-17);
  // null when none was uploaded. Use as returned, don't store it.
  photoUrl?: string | null
  // Type genuinely unconfirmed — null on every live sample seen so far, no
  // spec coverage, and the name isn't self-explanatory enough to guess a
  // shape for. Left as unknown rather than assuming string; narrow it once
  // a non-null sample turns up.
  ucam: unknown
}

// Self-paid or sponsored, per the sponsored-students guide: the student's own
// isSelfPaid wins; when it's null (no category on the student), fall back to
// the application's studCategory, where 1 means self-paid. null = unknown.
export function isSelfPaidStudent(profile: Pick<StudentProfile, 'studCategory' | 'isSelfPaid'>): boolean | null {
  if (profile.isSelfPaid != null) return profile.isSelfPaid
  if (profile.studCategory == null) return null
  return profile.studCategory === 1
}

// What the header's "Category" fact shows: the sponsor category's own name
// (e.g. "HESFB") when the student has one, else Self-paid/Sponsored from the
// fallback above.
export function sponsorCategoryLabel(profile: Pick<StudentProfile, 'studCategory' | 'isSelfPaid' | 'sponsorCategoryName'>): string {
  const name = profile.sponsorCategoryName?.trim()
  if (name) return name
  const selfPaid = isSelfPaidStudent(profile)
  return selfPaid == null ? '—' : selfPaid ? 'Self-paid' : 'Sponsored'
}

// refugee: 1 = refugee, anything else = not a refugee — same 1/0 flag
// convention as the applicant-side `refugee` field elsewhere in this app
// (see ViewApplicantModal).
export function refugeeLabel(refugee: number | null): string {
  return refugee === 1 ? 'Refugee' : 'No'
}

// Confirmed via payment-console/get-outstanding-ledgers.md — tuition-only
// ledger lines for the student's current programme/semester. Unlike the old
// mock's flat Admission/Registration/Tuition/NCHE/Guild list, this endpoint
// has no "priority" or fee-category concept at all — GetAllOutstandingLedgers
// (not wired here) is what covers the other/NCHE/guild categories.
//
// GUID-keyed (ledgerGuid/currencyGuid) per the .md spec, but a real live
// response (an application with no studentGuid yet, billed across its full
// remaining programme — 4 semesters, several repeating ledgerNames like
// "Tuition Fee") carried none of ledgerGuid/semesterGuid/currencyGuid at
// all, only semesterName — so all three GUIDs are kept but marked optional
// rather than assumed always-present, and semesterName is added since it's
// the only thing that disambiguates same-named ledger rows across semesters
// when no studentGuid narrows the billed range (see getOutstandingLedgers'
// own studentGuid comment below).
export interface OutstandingLedger {
  ledgerGuid?: string | null
  semesterGuid?: string | null
  semesterName: string | null
  ledgerName: string
  ledgerNum: number | null
  currencyGuid?: string | null
  currencyName: string
  ledgerAmount: number
  paidAmount: number
  outstanding: number
}

// Confirmed via payment-console/get-payment-history.md — category is
// documented with an explicit int↔label mapping right in the spec (unlike
// most other int-enum fields in this codebase), so PAYMENT_CATEGORY_LABELS
// below is safe, not a guess. payType, however, comes back **pre-resolved**
// as `{ value, name }` (and null for NCHE/guild rows, which have no
// pay-type column) — a correction from an earlier version of this file that
// treated it as a bare number per a since-superseded .bru sample; use
// `payType.name` directly instead of cross-referencing PAY_TYPE_LABELS for
// this endpoint. Likewise currencyGuid, not intCurrency; receiptBookGuid,
// not intReceipt. Cancelled payments stay in the list with CancelledFields
// set and are never counted as paid (2026-11-26).
export interface PaymentHistoryEntry extends CancelledFields {
  paymentGuid: string
  category: number
  paymentCode: string
  payDate: string
  amount: number
  currencyGuid: string | null
  currencyName: string
  receipt: string | null
  receiptBookGuid: string | null
  bookCode: string | null
  payType: { value: number; name: string } | null
}

// Confirmed via payment-console/get-payable-ledgers.md — given a tuition
// amount + currency + date, the backend returns how it would actually be
// allocated (discount and rounding lines included, flagged explicitly
// rather than needing to be inferred). currencyGuid here — same GUID as
// CreatePayment's own currencyGuid below, both sourced from the same
// useFinanceCurrencies() record — not intCurrency, which an earlier version
// of this file used per a since-superseded .bru sample; the query is bound
// straight off currencyGuid and rejects an int.
export interface PayableLedgerLine {
  ledgerGuid: string | null
  semesterGuid: string | null
  ledgerName: string
  ledgerNum: number | null
  amount: number
  currencyGuid: string | null
  currencyName: string
  amtDef: number
  isDiscountLine: boolean
  isRoundingLine: boolean
}

export interface PayableLedgersResult {
  lines: PayableLedgerLine[]
  balance: number
}

export interface PayableLedgersParams {
  applicationGuid: string
  studentGuid?: string | null
  amount: number
  currencyGuid: string
  payDate: string
}

// Confirmed via CreatePayment.bru — records a tuition payment, auto-
// allocated server-side against the outstanding ledgers (same allocation
// GetPayableLedgers previews). procBankGuid references the ProcBank master
// (lib/api/finance/procBank.ts, useProcBanks()) — confirmed by the matching
// field name, NOT the plain Bank master (bank.ts) the old mock UI used.
export interface PaymentInput {
  applicationGuid: string
  studentGuid: string | null
  amount: number
  currencyGuid: string
  receiptBookGuid: string
  payDate: string
  payType: number
  procBankGuid: string | null
  remarks: string | null
  // The student is behind on results — POST .../payments (per the Payment
  // Console flow doc) 409s with code `reregistration_required` the first
  // time, carrying an explanation to show the cashier in a confirm dialog.
  // Resubmitting the identical body with this flipped to true overrides
  // that check. Always sent (false on the first attempt), never omitted.
  confirmOverride: boolean
}

export interface PaymentResult {
  paymentGuid: string
  paymentCode: string
  receipt: string
  balance: number
  advanceMessage: string | null
  // Surfaced alongside advanceMessage as a notice, not an error, per the
  // Payment Console flow doc — the reregistration warning the 409 above
  // would have blocked on, now just informational since confirmOverride
  // already cleared it.
  reRegistrationWarning: string | null
}

export const PAYMENT_CATEGORY_LABELS: Record<number, string> = {
  1: 'Semester Fee',
  2: 'Other',
  3: 'NCHE',
  4: 'Guild',
  5: 'Advance',
  6: 'Application Fee',
}

export const PAY_TYPE_LABELS: Record<number, string> = {
  1: 'Cash',
  2: 'Cheque',
  3: 'Bank',
  4: 'Demand Draft',
  5: 'Online',
}

// Maps payType (1=Cash/2=Cheque/3=Bank/4=DemandDraft/5=Online, per
// CreatePayment.bru) onto ReceiptBook.category (0=Cash/1=Bank, per
// receiptBook.ts's CATEGORY_VALUES) so a Receipt Book dropdown only offers
// books the backend will actually accept for the chosen payment method —
// picking a mismatched pair is otherwise only caught after Save, via a real
// backend validation_error ("Receipt book category does not match the
// selected payment type."). Confirmed via the Payment Console flow doc:
// "category=0 (Cash) for payType: 1, category=1 (Bank) otherwise" — every
// non-cash payType, Online included, takes the Bank category; there is no
// separate Online receipt-book category for this endpoint.
// Shared by both CreatePayment (payment-console/page.tsx) and
// CreateAdvanceDeposit (NewAdvanceDepositModal.tsx) — the same receipt book
// master applies to both.
export const PAY_TYPE_TO_RECEIPT_CATEGORY: Record<number, number> = { 1: 0, 2: 1, 3: 1, 4: 1, 5: 1 }

const mockApplicationSummaries: ApplicationSummary[] = []
const mockStudentProfiles: Record<string, StudentProfile> = {}
const mockOutstandingLedgers: Record<string, OutstandingLedger[]> = {}
const mockPaymentHistory: Record<string, PaymentHistoryEntry[]> = {}
let mockPaymentSeq = 1

// Points straight at the Admissions module's own endpoint per
// PaymentConsoleStudentSearch.bru — the endpoint actually meant for this
// picker, per the backend team. Not the same route as PaymentSearch.bru's
// plain "/payment-search" (get-payment-search.md's ../admission/
// application-filling/payment-search) — that one is a more general
// "applications eligible for payment" search with a different response DTO
// (ApplicationSummary's old firstName/lastName/programGuid/action shape);
// this "/payment-console/search" route is explicitly documented as "for use
// in the Finance Payment Console student picker" and returns
// FinanceStudentSearchDto instead (see ApplicationSummary above).
//
// Terminate Student has its own routes (2026-11-25) for the same search and
// profile, under student.terminatestudent.get.
export type StudentSearchScope = 'payment-console' | 'termination'
const STUDENT_SEARCH_BASE: Record<StudentSearchScope, string> = {
  'payment-console': '/api/v1/admissions/application-filling/payment-console',
  termination: '/api/v1/students/termination',
}

// Search and student details accept any one of finance.paymentconsole.get,
// .discountallocation.get, .advancedpayments.get or .ncheguildpayment.get
// (search: not NCHE/Guild). Without one they return 403 `forbidden` — shown
// as a "no access" message instead of the raw error.
export function studentLookupErrorMessage(error: unknown, kind: 'search' | 'profile', fallback: string): string {
  if (error instanceof AuthError && error.code === 'forbidden') {
    return kind === 'search'
      ? "You don't have access to search students. Please contact an administrator."
      : "You don't have access to view this student's details. Please contact an administrator."
  }
  return error instanceof Error && error.message ? error.message : fallback
}

export function searchStudents(searchTerm: string, pageNumber = 1, pageSize = 20, scope: StudentSearchScope = 'payment-console'): Promise<ApplicationSummaryListResponse> {
  if (MOCK_AUTH) {
    const items = searchTerm.trim()
      ? mockApplicationSummaries.filter(a => `${a.appRefNo} ${a.firstName} ${a.studentName} ${a.emailId} ${a.phone}`.toLowerCase().includes(searchTerm.toLowerCase()))
      : mockApplicationSummaries
    return Promise.resolve({ items, totalCount: items.length, pageNumber, pageSize })
  }
  return apiGet<ApplicationSummaryListResponse | null>(
    `${STUDENT_SEARCH_BASE[scope]}/search?searchTerm=${encodeURIComponent(searchTerm)}&pageNumber=${pageNumber}&pageSize=${pageSize}`,
  ).then(data => data ?? { items: [], totalCount: 0, pageNumber, pageSize })
}

// PaymentConsoleStudentProfile.bru — same path already confirmed last turn,
// now also confirmed to take an optional `studentGuid` query param: "omit
// it for an application that hasn't registered as a student yet (no
// StudentGuid exists until the first semester fee is paid); the response
// then falls back to application-only fields." searchStudents() above now
// returns studentGuid directly on each search hit, so callers can pass it
// straight through here instead of only learning it after the profile
// itself has already loaded.
export function getStudentProfile(applicationGuid: string, studentGuid?: string | null, scope: StudentSearchScope = 'payment-console'): Promise<StudentProfile> {
  if (MOCK_AUTH) {
    const existing = mockStudentProfiles[applicationGuid]
    if (!existing) return Promise.reject(new Error('Application not found'))
    return Promise.resolve(existing)
  }
  const query = studentGuid ? `?studentGuid=${encodeURIComponent(studentGuid)}` : ''
  return apiGet<StudentProfile>(`${STUDENT_SEARCH_BASE[scope]}/student-profile/${applicationGuid}${query}`)
}

// studentGuid is optional per get-outstanding-ledgers.md, but supplying it
// once the applicant has become a student lets the handler resolve the
// student's real current/registration semester instead of falling back to
// the application's own semester, which can widen or narrow the billed
// range.
export function getOutstandingLedgers(applicationGuid: string, studentGuid?: string | null): Promise<OutstandingLedger[]> {
  if (MOCK_AUTH) return Promise.resolve(mockOutstandingLedgers[applicationGuid] ?? [])
  const qs = studentGuid ? `?studentGuid=${encodeURIComponent(studentGuid)}` : ''
  return apiGet<OutstandingLedger[] | null>(`/api/v1/finance/payment-console/outstanding-ledgers/${applicationGuid}${qs}`)
    .then(data => data ?? [])
    // Confirmed live: an application with no fee structure lines wired up
    // yet returns a 404 `not_found` ("No fee structure lines found.")
    // instead of a 200 with an empty array — a real empty-result case, not
    // a genuine error. Without this, react-query treats it as a query
    // error (retries a few times, then leaves the page stuck on an error
    // state) instead of just showing "no outstanding ledgers".
    .catch(err => {
      if (err instanceof AuthError && err.code === 'not_found') return []
      throw err
    })
}

// Confirmed via get-current-semester-payable-ledgers.md — same scoping as
// getOutstandingLedgers above (current semester + carried-forward semester-1
// registration fee), but with each ledger's applicable discount already
// computed and unconditionally applied (no proposed amount to check against,
// unlike getPayableLedgers' simulation) — the "what do I owe this semester,
// discount included" figure Step 2's Outstanding Balance card needs, which
// getOutstandingLedgers alone can't show since it carries no discount
// fields at all.
//
// 2026-09-11 correction: a real live response shows this endpoint never
// actually dropped its wrapper the way the 2026-09-03 note below claimed —
// it's back to (or never stopped being) a
// { ledgers, upcomingSemesters, totalProgramAmount, totalProgramOutstanding,
// paidPercentage, remainingPercentage } object, just reshaped from the old
// { ledgers, totals } pair: upcomingSemesters carries the same per-semester
// breakdown totals used to (now with each semester's own ledgers +
// semesterOutstanding, not a per-currency total), and the four
// totalProgram*/*Percentage fields are new — a whole-programme progress
// figure, not scoped to the current semester the way everything else on
// this DTO is. getCurrentSemesterPayable below normalizes either this
// shape or a bare array (kept for whichever environment's backend is still
// on the flat-list version the 2026-09-03 note described) into one
// CurrentSemesterPayableResult so callers don't need to know which shape
// actually came back.
export interface CurrentSemesterPayableLedger {
  ledgerGuid: string | null
  semesterGuid: string | null
  // Added 2026-11-23, on `ledgers` and upcomingSemesters[].ledgers alike.
  // `ledgers` is ordered by semCode. Optional only for older backends.
  semesterName?: string | null
  semCode?: number | null
  ledgerName: string
  ledgerNum: number | null
  currencyGuid: string | null
  currencyCode: string | null
  currencyName: string
  ledgerAmount: number
  paidAmount: number
  outstanding: number
  discountGuid: string | null
  discountName: string | null
  // DiscountCalcType: 1 Amount, 2 Percentage. null when discountGuid is null.
  discountCalcType: number | null
  // The configured flat amount or percentage (paired with discountCalcType
  // above to interpret it) — null when discountGuid is null.
  discountAmtPer: number | null
  // The ledgerNums sharing this ledger's discount group; [] when no
  // discount. Purely informational: the discount on this DTO is not yet
  // applied (see minimumPaymentForDiscount); payable-ledgers decides that.
  discountGroupLedgerNums: number[]
  // This ledger's apportioned share of its discount group's total discount,
  // rounded to 2dp.
  discountAmount: number
  // The least one payment must cover to earn the discount, in the ledger's
  // currency (2026-11-25). null = no discount; 0 = the next payment earns it.
  // All-or-nothing: a smaller payment gets no discount. A partly paid ledger
  // still carries its full discount, since it hasn't been earned yet.
  minimumPaymentForDiscount?: number | null
  // What the discount is and the payment it needs. Show exactly as returned.
  discountMessage: string | null
  // Portion of discountAmount that exceeds this ledger's own outstanding
  // and couldn't be applied to it.
  discountExcessAmount: number
  // Non-null only when the discount needs the cashier's attention.
  discountWarning: string | null
  // outstanding - discountAmount, floored at 0. Already rounded to the nearest
  // 1,000 for a UGX fee that is the last fee of its semester.
  netPayable: number
  // The same amounts in the currency sent as currencyGuid (2026-12-01). null
  // without a currency, or when the rate for payDate is missing. Never
  // converted on the client.
  inSelectedCurrency?: CurrentSemesterPayableInCurrency | null
}

export interface CurrentSemesterPayableInCurrency {
  ledgerAmount: number
  paidAmount: number
  outstanding: number
  discountAmount: number
  minimumPaymentForDiscount: number | null
  netPayable: number
}

// No longer sent by the backend (see CurrentSemesterPayableLedger's own
// comment) — kept as the shape the page's own client-side per-currency
// aggregation produces from the flat ledger list, so the render code below
// didn't need to change shape.
export interface CurrentSemesterPayableTotal {
  currencyGuid: string | null
  currencyName: string
  totalOutstanding: number
  totalDiscount: number
  totalNetPayable: number
}

// One row of the upcomingSemesters breakdown — shown in UpcomingSemestersModal,
// and in Payment Console's Fee Breakdown once the current semester is paid up.
export interface CurrentSemesterUpcomingSemester {
  semesterGuid: string
  semesterName: string
  semCode: number
  ledgers: CurrentSemesterPayableLedger[]
  semesterOutstanding: number
  // Net payable (after discount) of this semester's ledgers, in the selected
  // currency. null without a currencyGuid or a needed rate.
  semesterNetPayable?: number | null
}

// semesterPayments (2027-01-01): scheduled, paid and owed per semester, fully
// paid ledgers included. Ledger amounts are in the ledger's own currency; the
// semester totals are in semesterPaymentsCurrencyCode and null when a needed
// rate doesn't exist (paidPercentage is then 0).
export interface SemesterPaymentLedger {
  semesterGuid: string | null
  semesterName: string | null
  ledgerGuid: string | null
  ledgerName: string
  ledgerNum: number | null
  currencyGuid: string | null
  currencyCode: string | null
  currencyName: string | null
  scheduledAmount: number
  paidAmount: number
  outstanding: number
}

export interface SemesterPayment {
  semesterGuid: string
  semesterName: string
  semCode: number
  isCurrent: boolean
  scheduledAmount: number | null
  paidAmount: number | null
  outstanding: number | null
  paidPercentage: number
  ledgers: SemesterPaymentLedger[]
}

// The actual live response shape — see the 2026-09-11 note above
// CurrentSemesterPayableLedger. totalProgramAmount/totalProgramOutstanding/
// paidPercentage/remainingPercentage are whole-programme figures (every
// semester, not just the current one) — the Outstanding Balance card's own
// per-semester ledgers/totals stay scoped to just `ledgers` above them.
// currentSemester* (2026-11-03) are the same figures for the current
// semester alone, in the system default currency. currentSemesterAmount
// counts fully paid lines too, so it can exceed the sum of `ledgers` (which
// only lists lines still owing). A paid-up current semester comes back 200
// with ledgers [] and currentSemesterOutstanding 0.
//
// Sponsored students (2026-11-23): `ledgers` also carries earlier-semester
// arrears, and the currentSemester* figures cover every semester in scope
// (paid lines included) — so for them currentSemesterAmount is "billed to
// date", not one semester's fee. Self-paid students are unchanged.
export interface CurrentSemesterPayableResult {
  ledgers: CurrentSemesterPayableLedger[]
  upcomingSemesters: CurrentSemesterUpcomingSemester[]
  totalProgramAmount: number
  totalProgramOutstanding: number
  paidPercentage: number
  remainingPercentage: number
  currentSemesterAmount: number
  currentSemesterOutstanding: number
  currentSemesterPaidPercentage: number
  currentSemesterRemainingPercentage: number
  // The semester's outstanding in the selected currency, before discounts and
  // including the UGX last-fee rounding — the Full semester balance amount.
  // null without a currency or a needed rate.
  currentSemesterOutstandingInSelectedCurrency: number | null
  // Net payable (after discount) of every ledger in `ledgers`, in the selected
  // currency — Total Payable / Due after discount. null without a currencyGuid
  // or a needed rate; never a partial total.
  currentSemesterNetPayable: number | null
  selectedCurrencyCode: string | null
  // The currency of the student's fee structure — the Currency Received
  // default. Used as returned; all three null when there isn't one.
  feeStructureCurrencyGuid: string | null
  feeStructureCurrencyCode: string | null
  feeStructureCurrencyName: string | null
  // All three null when no default currency is configured.
  semesterPayments: SemesterPayment[] | null
  laterSemestersPaidAmount: number | null
  semesterPaymentsCurrencyCode: string | null
}

const EMPTY_CURRENT_SEMESTER_PAYABLE: CurrentSemesterPayableResult = {
  ledgers: [],
  upcomingSemesters: [],
  totalProgramAmount: 0,
  totalProgramOutstanding: 0,
  paidPercentage: 0,
  remainingPercentage: 0,
  currentSemesterAmount: 0,
  currentSemesterOutstanding: 0,
  currentSemesterPaidPercentage: 0,
  currentSemesterRemainingPercentage: 0,
  currentSemesterOutstandingInSelectedCurrency: null,
  currentSemesterNetPayable: null,
  selectedCurrencyCode: null,
  feeStructureCurrencyGuid: null,
  feeStructureCurrencyCode: null,
  feeStructureCurrencyName: null,
  semesterPayments: null,
  laterSemestersPaidAmount: null,
  semesterPaymentsCurrencyCode: null,
}

// studentGuid is optional, same reasoning as getOutstandingLedgers' own —
// without it the handler can't resolve the student's discount assignment or
// academic status and falls back to the application's own semester.
// payDate (today when omitted) and currencyGuid (2026-12-01): the figures
// for that date, plus inSelectedCurrency amounts in that currency.
export function getCurrentSemesterPayable(
  applicationGuid: string,
  studentGuid?: string | null,
  payDate?: string | null,
  currencyGuid?: string | null,
): Promise<CurrentSemesterPayableResult> {
  if (MOCK_AUTH) return Promise.resolve(EMPTY_CURRENT_SEMESTER_PAYABLE)
  const params = new URLSearchParams()
  if (studentGuid) params.set('studentGuid', studentGuid)
  if (payDate) params.set('payDate', payDate)
  if (currencyGuid) params.set('currencyGuid', currencyGuid)
  const qs = params.toString() ? `?${params.toString()}` : ''
  return apiGet<CurrentSemesterPayableResult | CurrentSemesterPayableLedger[] | null>(`/api/v1/finance/payment-console/current-semester-payable/${applicationGuid}${qs}`)
    // Normalizes either the object shape above or a bare ledger array (kept
    // for whichever environment's backend is still on the flat-list version
    // an earlier note here described) into one shape — apiGet does no
    // runtime validation of its own, so a caller reading straight off a
    // mismatched shape would otherwise blow up on the first .map (see
    // effectiveLedgers in the page).
    .then(data => {
      if (!data) return EMPTY_CURRENT_SEMESTER_PAYABLE
      if (Array.isArray(data)) return { ...EMPTY_CURRENT_SEMESTER_PAYABLE, ledgers: data }
      return {
        ledgers: data.ledgers ?? [],
        upcomingSemesters: data.upcomingSemesters ?? [],
        totalProgramAmount: data.totalProgramAmount ?? 0,
        totalProgramOutstanding: data.totalProgramOutstanding ?? 0,
        paidPercentage: data.paidPercentage ?? 0,
        remainingPercentage: data.remainingPercentage ?? 0,
        currentSemesterAmount: data.currentSemesterAmount ?? 0,
        currentSemesterOutstanding: data.currentSemesterOutstanding ?? 0,
        currentSemesterPaidPercentage: data.currentSemesterPaidPercentage ?? 0,
        currentSemesterRemainingPercentage: data.currentSemesterRemainingPercentage ?? 0,
        currentSemesterOutstandingInSelectedCurrency: data.currentSemesterOutstandingInSelectedCurrency ?? null,
        currentSemesterNetPayable: data.currentSemesterNetPayable ?? null,
        selectedCurrencyCode: data.selectedCurrencyCode ?? null,
        feeStructureCurrencyGuid: data.feeStructureCurrencyGuid ?? null,
        feeStructureCurrencyCode: data.feeStructureCurrencyCode ?? null,
        feeStructureCurrencyName: data.feeStructureCurrencyName ?? null,
        semesterPayments: data.semesterPayments ?? null,
        laterSemestersPaidAmount: data.laterSemestersPaidAmount ?? null,
        semesterPaymentsCurrencyCode: data.semesterPaymentsCurrencyCode ?? null,
      }
    })
    // Same "empty result surfaces as a 404" behavior as getOutstandingLedgers
    // — "No outstanding ledgers found" here means fully paid, a normal
    // state, not an error (see the doc's own Errors table).
    .catch(err => {
      if (err instanceof AuthError && err.code === 'not_found') return EMPTY_CURRENT_SEMESTER_PAYABLE
      throw err
    })
}

// Confirmed via get-all-outstanding-ledgers.md — everything the student
// owes across all four fee categories (tuition/other/NCHE/guild) in one
// flat list, each row tagged with `category`. Unlike getOutstandingLedgers
// above (tuition-only, semester-scoped, takes an optional studentGuid),
// this endpoint takes no studentGuid at all and isn't semester-scoped —
// it's the "whole picture" the doc says feeds a not-yet-built unified
// payment screen. Used here just to show a real what's-owed figure on the
// Other/NCHE/Guild tabs, whose own payment-entry forms stay mock (no
// documented single-category submit endpoint for them yet).
//
// 2026-09 backend change (confirmed live, no doc update seen yet): rows now
// also carry ledgerNum, scheduledAmount/paidAmount (outstanding used to be
// the only figure on a row), and the same discount detail block
// current-semester-payable's own DTO gained on 2026-09-03 (discountGuid
// through discountWarning) — null/[] on NCHE/GUILD rows (category 3/4),
// which have no ledgerGuid/currency of their own either. Typed here for
// completeness; OutstandingCategoryTable (this file's only consumer, via
// the Other Payment tab's category-2 rows) still only reads
// description/currencyCode/outstanding — nothing here surfaces the new
// scheduledAmount/paidAmount/discount fields in the UI yet.
export interface AllOutstandingItem {
  category: number
  ledgerGuid: string | null
  ledgerName: string | null
  ledgerNum: number | null
  semesterGuid: string | null
  semesterName: string | null
  semCode: number | null
  description: string
  currencyGuid: string | null
  currencyCode: string | null
  currencyName: string | null
  scheduledAmount: number
  paidAmount: number
  outstanding: number
  discountGuid: string | null
  discountName: string | null
  discountCalcType: number | null
  discountAmtPer: number | null
  discountGroupLedgerNums: number[]
  discountAmount: number
  discountMessage: string | null
  discountExcessAmount: number
  discountWarning: string | null
}

// studentGuid: the endpoint doc still lists no query params, but the
// 2026-11-23 sponsored-students rollout says to pass it here too, so the
// student's own fee structure and sponsor category are used.
export function getAllOutstandingLedgers(applicationGuid: string, studentGuid?: string | null): Promise<AllOutstandingItem[]> {
  if (MOCK_AUTH) return Promise.resolve([])
  const qs = studentGuid ? `?studentGuid=${encodeURIComponent(studentGuid)}` : ''
  return apiGet<AllOutstandingItem[] | null>(`/api/v1/finance/payment-console/outstanding-all/${applicationGuid}${qs}`)
    .then(data => data ?? [])
    // Same "genuinely-empty-result-as-404" behavior as getOutstandingLedgers
    // above — confirmed by the doc's own error table: 404 `not_found`
    // covers both "Application not found." and "No outstanding fees
    // found." (the latter meaning nothing owed at all, not a real error).
    // Distinguishing those two would need reading the error message text,
    // which the doc doesn't give a machine-checkable code for — treating
    // both as "nothing owed" is the safer default (an unknown application
    // would already have failed earlier, at student-profile load).
    .catch(err => {
      if (err instanceof AuthError && err.code === 'not_found') return []
      throw err
    })
}

export function getPaymentHistory(applicationGuid: string): Promise<PaymentHistoryEntry[]> {
  if (MOCK_AUTH) return Promise.resolve(mockPaymentHistory[applicationGuid] ?? [])
  return apiGet<PaymentHistoryEntry[] | null>(`/api/v1/finance/payment-console/payment-history/${applicationGuid}`)
    .then(data => data ?? [])
    // Same "genuinely-empty-result-as-404" behavior confirmed live on
    // GetOutstandingLedgers above — an application with no payments yet
    // returns a 404 `not_found` instead of a 200 with an empty array.
    // Without this, react-query treats a brand-new application (no payment
    // history at all) as a query error instead of just "no history".
    .catch(err => {
      if (err instanceof AuthError && err.code === 'not_found') return []
      throw err
    })
}

// Confirmed via a real GetPaymentHistoryList sample response. **A genuinely
// different resource from `getPaymentHistory`/`PaymentHistoryEntry` above**
// despite sharing the same "payment-history" URL segment — that one is
// scoped to one application (`.../payment-history/{applicationGuid}`, a flat
// per-payment-line list with no student/programme info since it's already
// known from context); this one is the full cross-application ledger
// (`.../payment-history`, no guid), paginated, and each row carries its own
// studentNo/studentName/programName/feeType — same "route look-alike, don't
// conflate" pattern as enquirySource.ts/enquirySourceMaster.ts elsewhere in
// this app. Backs /finance/payment-history (the standalone page, not Payment
// Console's own Step 3 history tab). studentNo/studentName/programName are
// nullable on every row seen so far (real sample data), same "server always
// sends null for this field" shape as enquiry.ts's campusName/programName —
// display a "—" fallback, don't assume it'll ever populate. `rate` is null
// whenever `currencyCode` is already `"UGX"` (no conversion applied — pesky
// only for foreign-currency rows). `payType` is an object with its label
// already resolved server-side (`{value, name}`) — unlike the scoped
// endpoint's bare `payType: number`, there's no need to cross-reference
// PAY_TYPE_LABELS for this one. Confirmed via a real production crash that
// `payType` itself can come back `null` on some rows (not just always an
// object) — treat it as genuinely optional, don't assume every row has one.
// Cancelled receipts stay in the register (and in totalCount) with the
// CancelledFields set (get-payment-receipts.md, 2026-11-26).
//
// One row per ledger line for tuition and other payments, so one receipt can
// span several rows and paymentGuid is not unique per row (2026-11-30).
export interface PaymentHistoryListEntry extends CancelledFields {
  paymentGuid: string
  // 1 Tuition, 2 Other, 3 Nche, 4 Guild, 5 Advance.
  category: number
  categoryName?: string | null
  // Empty (or null) on NCHE/Guild fee rows, as is currencyCode.
  receiptNo: string | null
  payDate: string
  studentNo: string | null
  studentName: string | null
  programCode?: string | null
  programName: string | null
  feeType: string
  amount: number
  currencyCode: string | null
  // null when the payment is in another currency and no rate was on file.
  ugxValue: number | null
  rate: number | null
  payType: { value: number; name: string } | null
}

// Server-side filters on the register (get-payment-receipts.md). All optional,
// combined with AND; values inside one list combine with OR.
export interface PaymentHistoryFilters {
  searchTerm?: string
  receiptNo?: string
  fromDate?: string
  toDate?: string
  programGuids?: string[]
  categories?: number[]
  ledgerGuids?: string[]
  intCurrencies?: number[]
  payTypes?: number[]
  isCancelled?: boolean
  cancelReason?: string
  cancelledFrom?: string
  cancelledTo?: string
  cancelledByUserIds?: number[]
}

// Dropdown values for the column filters, returned only with
// includeFilterOptions=true. Each list ignores its own column's filter.
export interface PaymentHistoryFilterOptions {
  categories: { value: number; name: string }[]
  ledgers: { ledgerGuid: string; ledgerName: string }[]
  currencies: { intCurrency: number; currencyCode: string; currencyName: string }[]
  payTypes: { value: number; name: string }[]
  cancelledBy: { userId: number; userName: string | null }[]
}

export interface PaymentHistoryListResponse {
  items: PaymentHistoryListEntry[]
  totalCount: number
  pageNumber: number
  pageSize: number
  filterOptions: PaymentHistoryFilterOptions | null
}

export function getPaymentHistoryList(
  filters: PaymentHistoryFilters,
  pageNumber = 1,
  pageSize = 20,
  includeFilterOptions = false,
): Promise<PaymentHistoryListResponse> {
  const empty = { items: [], totalCount: 0, pageNumber, pageSize, filterOptions: null }
  if (MOCK_AUTH) return Promise.resolve(empty)
  const qs = new URLSearchParams({ pageNumber: String(pageNumber), pageSize: String(pageSize) })
  for (const [key, value] of Object.entries(filters)) {
    if (value == null || value === '') continue
    if (Array.isArray(value)) value.forEach(v => qs.append(key, String(v)))
    else qs.set(key, String(value))
  }
  if (includeFilterOptions) qs.set('includeFilterOptions', 'true')
  return apiGet<PaymentHistoryListResponse | null>(`/api/v1/finance/payment-console/payment-history?${qs.toString()}`)
    .then(data => data ? { ...data, filterOptions: data.filterOptions ?? null } : empty)
}

// Confirmed via get-paid-ledgers-by-payment.md — the receipt detail view:
// what one TUITION payment's money was actually applied to, ledger by
// ledger/semester. The after-the-fact counterpart of getPayableLedgers'
// pre-submit preview below. Only a category-1 payment ever has allocation
// lines — NCHE/guild/other/advance-deposit GUIDs 404 here, which this
// treats as "nothing to show" rather than an error, same
// genuinely-empty-as-404 pattern used elsewhere in this file.
export interface PaidLedgerDto {
  ledgerGuid: string
  ledgerName: string
  semesterGuid: string | null
  semName: string | null
  amount: number
  currencyGuid: string
  currencyName: string
  amtDef: number
  discountGuid: string | null
  discountName: string | null
}

export function getPaidLedgersByPayment(paymentGuid: string): Promise<PaidLedgerDto[]> {
  if (MOCK_AUTH) return Promise.resolve([])
  return apiGet<PaidLedgerDto[] | null>(`/api/v1/finance/payment-console/paid-ledgers/${paymentGuid}`)
    .then(data => data ?? [])
    .catch(err => {
      if (err instanceof AuthError && err.code === 'not_found') return []
      throw err
    })
}

// get-payment-receipt-document.md (Payment Console step 8) — the printable
// receipt for one TUITION payment as a single-page PDF, filename
// Receipt_{receiptNo}.pdf via Content-Disposition. Read-only, so printing and
// reprinting are both safe. 404s (shown as-is): "Payment not found." (unknown
// guid, or a non-tuition category), "No paid ledgers found for this
// payment.", "Application not found.". Printed rows net discount/rounding
// into the tuition row, so they won't always match the allocation preview.
export function getPaymentReceiptPdf(paymentGuid: string): Promise<{ blob: Blob; filename: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ blob: new Blob(['%PDF-1.4 mock payment receipt'], { type: 'application/pdf' }), filename: `Receipt_${paymentGuid}.pdf` })
  }
  return apiGetBlob(`/api/v1/finance/payment-console/payments/${encodeURIComponent(paymentGuid)}/receipt`)
}

// get-exchange-rate-check.md (2026-12-01) — whether a payment in this
// currency on this date needs a rate that hasn't been entered. Same rule as
// the preview and submit; called before the preview whenever the date or
// currency changes. When isRateMissing is false the other fields are [],
// false and null.
export interface ExchangeRateCheckParams {
  applicationGuid: string
  studentGuid?: string | null
  currencyGuid: string
  payDate: string
}

export interface MissingExchangeRateCurrency {
  currencyGuid: string
  currencyCode: string
  currencyName: string
  // Latest rate on or before the date, for reference only; null when none.
  lastRate: number | null
  lastRateDate: string | null
}

export interface ExchangeRateCheckResult {
  isRateMissing: boolean
  missingCurrencies: MissingExchangeRateCurrency[]
  // false without finance.exchangerates.add, or for a future date.
  canAddRate: boolean
  // Ready to show as-is.
  message: string | null
}

export function getExchangeRateCheck(params: ExchangeRateCheckParams): Promise<ExchangeRateCheckResult> {
  const none: ExchangeRateCheckResult = { isRateMissing: false, missingCurrencies: [], canAddRate: false, message: null }
  if (MOCK_AUTH) return Promise.resolve(none)
  const qs = new URLSearchParams({ applicationGuid: params.applicationGuid, currencyGuid: params.currencyGuid, payDate: params.payDate })
  if (params.studentGuid) qs.set('studentGuid', params.studentGuid)
  return apiGet<ExchangeRateCheckResult | null>(`/api/v1/finance/payment-console/exchange-rate-check?${qs.toString()}`)
    .then(data => data ? { ...none, ...data, missingCurrencies: data.missingCurrencies ?? [] } : none)
}

export function getPayableLedgers(params: PayableLedgersParams): Promise<PayableLedgersResult> {
  if (MOCK_AUTH) return Promise.resolve({ lines: [], balance: 0 })
  const qs = new URLSearchParams({
    applicationGuid: params.applicationGuid,
    amount: String(params.amount),
    currencyGuid: params.currencyGuid,
    payDate: params.payDate,
  })
  if (params.studentGuid) qs.set('studentGuid', params.studentGuid)
  return apiGet<PayableLedgersResult | null>(`/api/v1/finance/payment-console/payable-ledgers?${qs.toString()}`)
    .then(data => data ?? { lines: [], balance: 0 })
}

export function createPayment(input: PaymentInput): Promise<PaymentResult> {
  if (MOCK_AUTH) {
    const result: PaymentResult = {
      paymentGuid: `mock-payment-${mockPaymentSeq}`,
      paymentCode: `PAY-MOCK-${mockPaymentSeq++}`,
      receipt: `RCP-MOCK-${Date.now()}`,
      balance: 0,
      advanceMessage: null,
      reRegistrationWarning: null,
    }
    return Promise.resolve(result)
  }
  return apiPost<PaymentResult>('/api/v1/finance/payment-console/payments', input)
}

// Confirmed via put-payment.md — corrects a TUITION payment (amount, date,
// bank, remarks, and optionally its currency/receipt book/pay type).
// Changing amount/currency/date re-runs the allocation engine, so the
// payment's ledger lines get rewritten. Two things make a payment
// permanently uneditable — advance-funded, or one of its ledger lines has
// an associated refund — both enforced server-side; this client doesn't
// pre-check either (the row this is called from, PaymentHistoryListEntry,
// carries neither `advance` nor refund status), so a rejection surfaces as
// the server's own message rather than being pre-empted here.
//
// currencyGuid/receiptBookGuid/payType are genuinely optional here (per the
// doc: "nullable; omit to leave unchanged") — send null for any of them the
// cashier isn't deliberately changing. bankGuid and remarks carry no such
// "omit to leave unchanged" note in the doc, so — unlike the three fields
// above — treat them as always-set-to-this-value: leaving Remarks blank
// clears it, and Bank is only meaningful (and only sent) alongside a
// deliberate payType change.
export interface UpdatePaymentInput {
  amount: number
  payDate: string
  bankGuid: string | null
  remarks: string | null
  currencyGuid: string | null
  receiptBookGuid: string | null
  payType: number | null
  changeAllSemesters: boolean
}

export function updatePayment(paymentGuid: string, input: UpdatePaymentInput): Promise<PaymentResult> {
  if (MOCK_AUTH) {
    const result: PaymentResult = {
      paymentGuid,
      paymentCode: 'PAY-MOCK-EDITED',
      receipt: 'RCP-MOCK-EDITED',
      balance: 0,
      advanceMessage: null,
      reRegistrationWarning: null,
    }
    return Promise.resolve(result)
  }
  return apiPut<PaymentResult>(`/api/v1/finance/payment-console/payments/${paymentGuid}`, input)
}

// Tuition payment date range (post-payment.md / put-payment.md, MR !170):
// from the earliest payment on record up to today. Used as the date picker's
// min/max — the server stays the source of truth and still returns a 400.
export const EARLIEST_PAYMENT_YMD = '2016-10-20'
export const PAY_DATE_RANGE_MESSAGE = 'Payment date must be between 20-Oct-2016 and today.'

// A payment rejection about the Payment Date, shown beside that field:
// "Payment date cannot be in the future." / "… before 20-Oct-2016.",
// "'Request Pay Date' must not be empty." and "Cash payments must be dated
// today." (payment console, other payment and advance deposit).
export function isPayDateError(message: string): boolean {
  return /payment date|pay date|must be dated today/i.test(message)
}

// Confirmed via CreateAdvanceDeposit.bru / payment-console/post-advance-
// deposit.md — takes money ahead of any specific fee and holds it as a
// credit, later drawn down by an "other" payment referencing this
// deposit's paymentAdvanceGuid. Same shape as PaymentInput above; the only
// real difference is `amount` must be strictly > 0 here (CreatePayment
// allows 0, to book a pure-discount settlement that moves no cash).
export interface AdvanceDepositInput {
  applicationGuid: string
  studentGuid: string | null
  amount: number
  currencyGuid: string
  receiptBookGuid: string
  payDate: string
  payType: number
  procBankGuid: string | null
  remarks: string | null
}

export interface AdvanceDepositResult {
  paymentAdvanceGuid: string
  advPaymentCode: string
  receipt: string
  balance: number
}

export function createAdvanceDeposit(input: AdvanceDepositInput): Promise<AdvanceDepositResult> {
  if (MOCK_AUTH) {
    const result: AdvanceDepositResult = {
      paymentAdvanceGuid: `mock-advance-${mockPaymentSeq}`,
      advPaymentCode: `ADV-MOCK-${mockPaymentSeq++}`,
      receipt: `RCP-MOCK-${Date.now()}`,
      balance: input.amount,
    }
    return Promise.resolve(result)
  }
  // Route moved from /payment-console/advance-deposit to /advance-payment
  // on 2026-09-05 (post-advance-deposit.md's changelog) — advance-payment
  // (deposits + adjustments) is now a standalone feature folder.
  return apiPost<AdvanceDepositResult>('/api/v1/finance/advance-payment', input)
}

// NCHE/Guild payment creation moved out to their own dedicated pages/files
// (finance/nchePayment.ts, finance/guildPayment.ts) — confirmed via
// post-payment-nche.md/post-payment-guild.md (2026-08-31) that both now
// live on their own erp-finance-compliance-service routes
// (/finance/nche/payment-nche, /finance/guild/payment-guild), not nested
// under payment-console/ the way this file's old scaffolding assumed.
// Search/profile/outstanding-all below are still shared with those two
// pages — only the create call itself moved.

// Confirmed via get-ledger-others.md — the "other fees" catalogue
// (ID replacement, transcript, lateral-entry fee, …), a separate table from
// tuition ledgers; ledgerOthersGuid is not interchangeable with a
// ledgerGuid. Unpaged/unfiltered, matching what a dropdown wants.
export interface LedgerOthersDto {
  ledgerOthersGuid: string
  ledgerCode: string
  ledgerName: string
}

const mockLedgerOthers: LedgerOthersDto[] = [
  { ledgerOthersGuid: 'ldo-mock-1', ledgerCode: 'LFN', ledgerName: 'Library Fine' },
  { ledgerOthersGuid: 'ldo-mock-2', ledgerCode: 'IDCF', ledgerName: 'ID Card Fee' },
  { ledgerOthersGuid: 'ldo-mock-3', ledgerCode: 'TRSF', ledgerName: 'Transcript Fee' },
  { ledgerOthersGuid: 'ldo-mock-4', ledgerCode: 'CTM', ledgerName: 'Caution Money' },
  { ledgerOthersGuid: 'ldo-mock-5', ledgerCode: 'UNF', ledgerName: 'Uniform Fee' },
  { ledgerOthersGuid: 'ldo-mock-6', ledgerCode: 'OTH', ledgerName: 'Other Fee' },
  { ledgerOthersGuid: 'ldo-mock-7', ledgerCode: 'RSF', ledgerName: 'Resit Exam Fee' },
  { ledgerOthersGuid: 'ldo-mock-8', ledgerCode: 'EGF', ledgerName: 'Exam Grievance Fee' },
]

// The ledger-others catalogue carries no "is resit" flag, so the resit
// ledger is recognised by its name. Picking it on the Other Payment tab
// auto-fills and locks the row's amount from get-resit-fee.md. Backend
// confirmed the RESIT general setting (post-payment-other.md) points to
// "Resit Exam Fee" — matched exactly, because a loose /re-?sit/ also hits
// "RE-SIT UE & IA" and "Re-Sit Exam Fees - IA", and .find() would lock onto
// whichever came first. Swap for a real flag once ledger-others exposes one.
const RESIT_LEDGER_NAME = 'resit exam fee'
export function isResitLedger(l: Pick<LedgerOthersDto, 'ledgerCode' | 'ledgerName'>): boolean {
  return (l.ledgerName ?? '').trim().toLowerCase() === RESIT_LEDGER_NAME
}

// The grievance ledger (server: the GRIEV general setting) has no flag in the
// ledger-others list either, so it's recognised by name/code containing
// "grievance". findGrievanceLedger only returns a match when exactly one
// ledger matches — two lookalikes mean we can't tell which the server checks,
// so neither gets the grievance default/hint (the server still validates).
// TODO: confirm the real ledger name with the backend, or swap for a flag.
const GRIEVANCE_RE = /griev/i
export function findGrievanceLedger<T extends Pick<LedgerOthersDto, 'ledgerCode' | 'ledgerName'>>(ledgers: T[]): T | null {
  const matches = ledgers.filter(l => GRIEVANCE_RE.test(l.ledgerName ?? '') || GRIEVANCE_RE.test(l.ledgerCode ?? ''))
  return matches.length === 1 ? matches[0] : null
}

// The class test (CTL) and coursework (CW1L) late-submission penalty ledgers,
// as named in post-payment-other.md (Penalty fees, 2026-11-27): CTL points to
// "PENALTY-CBT" (code CBT) and CW1L to "Penalty for Coursework" (code CW1P —
// only a label, not the CW1P price setting). Only a single match counts.
const PENALTY_LEDGER: Record<'ClassTest' | 'Coursework', { name: string; code: string }> = {
  ClassTest: { name: 'penalty-cbt', code: 'cbt' },
  Coursework: { name: 'penalty for coursework', code: 'cw1p' },
}
export function findPenaltyLedger<T extends Pick<LedgerOthersDto, 'ledgerCode' | 'ledgerName'>>(ledgers: T[], kind: 'ClassTest' | 'Coursework'): T | null {
  const { name, code } = PENALTY_LEDGER[kind]
  const matches = ledgers.filter(l => (l.ledgerName ?? '').trim().toLowerCase() === name || (l.ledgerCode ?? '').trim().toLowerCase() === code)
  return matches.length === 1 ? matches[0] : null
}

export function getLedgerOthers(): Promise<LedgerOthersDto[]> {
  if (MOCK_AUTH) return Promise.resolve(mockLedgerOthers)
  return apiGet<LedgerOthersDto[] | null>('/api/v1/finance/payment-console/ledger-others').then(data => data ?? [])
}

// Confirmed via post-payment-other.md — now wired to the Other Payment tab's
// real submit, ledgerOthersGuid sourced from getLedgerOthers() above. Two
// funding modes: cash/bank (paymentAdvanceGuid omitted — receiptBookGuid
// required, procBankGuid required too unless payType is Cash) or from an
// existing advance deposit (paymentAdvanceGuid supplied — no receipt/book/
// bank needed). Both modes are wired on the form now — the Advance Payment
// checkbox reveals an inline deposit-picker table (get-payment-advances.md)
// instead of flipping a local-only flag (2026-09-01); a real
// paymentAdvanceGuid is only ever set once a deposit row is actually picked
// there, so this field is never fabricated.
//
// 2026-09-10 backend change: the flat ledgerOthersGuid/amount pair on this
// request was replaced by `lines: [{ ledgerOthersGuid, amount }]` (one or
// more) — a single payment/receipt can now cover several ledgers at once.
// The page's own otherSaveEntry still calls this once per table row (see
// its own comment) rather than batching every valid row into one `lines`
// array/one receipt — that's a real behavior choice the multi-line support
// now makes possible but wasn't asked for, so it's left as-is pending
// confirmation. Each call here sends exactly one line either way, which is
// still valid per the doc's own "one or more" wording.
export interface PaymentOtherInput {
  applicationGuid: string
  studentGuid: string | null
  lines: { ledgerOthersGuid: string; amount: number }[]
  currencyGuid: string
  payDate: string
  payType: number
  remarks: string | null
  // Cash/bank mode (paymentAdvanceGuid null): receiptBookGuid required,
  // procBankGuid required too unless payType is Cash. Advance mode
  // (paymentAdvanceGuid set): both left null — no receipt is claimed, the
  // money was already receipted when the advance was deposited.
  receiptBookGuid: string | null
  procBankGuid: string | null
  paymentAdvanceGuid: string | null
}

export interface PaymentOtherResult {
  paymentOtherGuid: string
  paymentCode: string
  // null in advance mode — no receipt is claimed there.
  receipt: string | null
  // Sum of all `lines` sent, not any single line's own amount (see the doc's
  // Response 201 note) — for a single-line call (this page's own usage
  // today) that's the same number either way.
  amount: number
}

export function createPaymentOther(input: PaymentOtherInput): Promise<PaymentOtherResult> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      paymentOtherGuid: `mock-other-${mockPaymentSeq}`,
      paymentCode: `OTH-MOCK-${mockPaymentSeq++}`,
      receipt: input.paymentAdvanceGuid ? null : `RCP-MOCK-${Date.now()}`,
      amount: input.lines.reduce((sum, l) => sum + l.amount, 0),
    })
  }
  // Was '/api/v1/finance/payment-console/payment-other' — stale per
  // post-payment-other.md's own changelog (2026-09-05): the route moved to
  // POST /api/v1/finance/other-payment when the doc/endpoint moved out of
  // the payment-console folder into its own "other-payment" feature
  // (API ID unchanged). This file's own GET counterpart (paymentOthers.ts)
  // already calls the new /other-payment path — this POST was simply never
  // updated to match when the move happened.
  return apiPost<PaymentOtherResult>('/api/v1/finance/other-payment', input)
}

// Confirmed via put-payment-other.md — corrects amount/date/bank/remarks on
// an already-recorded Other payment. Narrower than tuition's own
// UpdatePaymentInput: no currencyGuid/receiptBookGuid/payType/
// changeAllSemesters here — the fee type (ledgerOthersGuid) and currency
// aren't on this request at all and can't be changed (reverse + re-enter
// instead, per the doc). A payment funded from an advance deposit
// (PaymentOtherDto.advance === 1) can't be edited here either — the handler
// rejects it with a real 400 message, surfaced as-is by the caller.
export interface UpdatePaymentOtherInput {
  amount: number
  payDate: string
  bankGuid: string | null
  remarks: string | null
}

export function updatePaymentOther(paymentOtherGuid: string, input: UpdatePaymentOtherInput): Promise<PaymentOtherResult> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      paymentOtherGuid,
      paymentCode: 'OTH-MOCK-EDITED',
      receipt: 'RCP-MOCK-EDITED',
      amount: input.amount,
    })
  }
  // Same folder move as the create endpoint above — was never
  // '/api/v1/finance/payment-console/payment-other/{guid}' here at all
  // (this is a brand-new integration), so wired straight to the current
  // route per put-payment-other.md's changelog.
  return apiPut<PaymentOtherResult>(`/api/v1/finance/other-payment/${paymentOtherGuid}`, input)
}
