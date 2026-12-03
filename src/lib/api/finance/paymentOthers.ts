import { apiGet, apiGetBlob } from '../client'
import type { TotalPaid } from './totalPaid'
import type { CancelledFields } from './paymentCancel'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Confirmed via get-payment-others.md (repo root) — the dedicated "other fee"
// payment ledger (GET /api/v1/finance/other-payment, paged, filterable by
// studentGuid/applicationGuid — moved here from /payment-others on
// 2026-09-05, per the doc's changelog). Distinct from paymentConsole.ts's own PaymentOtherResult
// (the POST .../payment-other create response) and PaymentHistoryEntry (the
// cross-category .../payment-history/{applicationGuid} list Payment
// Console's own left-column history card used to show unfiltered — every
// category, not just Other — whenever the Other Payment tab was active).
// This is what that card now calls instead once that tab is active, so it
// only ever lists this application's Other-category payments.
// Cancelled payments stay in the list with CancelledFields set; totalPaid
// leaves them out (2026-11-26).
export interface PaymentOtherDto extends CancelledFields {
  paymentOtherGuid: string
  paymentCode: string
  applicationGuid: string
  studentGuid: string | null
  amount: number
  currency: { currencyGuid: string; currencyCode: string; currencyName: string }
  // Null when funded from an advance deposit (see `advance` below) — no new
  // receipt is issued in that case, per the doc.
  receipt: string | null
  remarks: string | null
  payDate: string
  payType: number
  // The CURRENT academic intake at the time of payment (server-decided), not
  // the intake the applicant was admitted to; older rows may still hold the
  // application's own intake. Don't display it as the admitted intake.
  intakeGuid: string | null
  bank: { bankGuid: string; shortCode: string; bankName: string } | null
  // PaymentAdvanceType: 1 means this payment drew down an advance deposit
  // (get-payment-advances.md) rather than fresh cash — such rows can't be
  // edited directly (PUT /api/v1/finance/other-payment/{guid} rejects them).
  advance: number
  // One entry per ledger the payment covers (2026-09-10: the single `ledger`
  // ref was replaced by this array). Always at least one; `amount` above is
  // the sum of these lines.
  ledgers: { ledger: { ledgerGuid: string; ledgerCode: string; ledgerName: string } | null; amount: number }[]
  // Raw PaymentGroupCategory byte (1 Tuition/2 Other/3 Nche/4 Guild) — only
  // set when this row was created as part of a unified payment. Nullable;
  // every row from THIS endpoint is Other regardless of whether it's set.
  paymentCategory: number | null
}

// What fetching and naming a receipt needs; a history row and the create
// response both carry it.
export type OtherReceiptRef = Pick<PaymentOtherDto, 'paymentOtherGuid' | 'paymentCode' | 'receipt'>

export interface PaymentOtherListResponse {
  items: PaymentOtherDto[]
  totalCount: number
  pageNumber: number
  pageSize: number
  // Every payment matching the filters, not just this page (MR !137), so it
  // stays the same across pages.
  totalPaid: TotalPaid[]
}

export interface PaymentOtherListParams {
  page?: number
  pageSize?: number
  studentGuid?: string | null
  applicationGuid?: string | null
}

export function getPaymentOthers(params: PaymentOtherListParams): Promise<PaymentOtherListResponse> {
  const page = params.page ?? 1
  const pageSize = params.pageSize ?? 10
  if (MOCK_AUTH) return Promise.resolve({ items: [], totalCount: 0, pageNumber: page, pageSize, totalPaid: [] })
  const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (params.studentGuid) qs.set('studentGuid', params.studentGuid)
  if (params.applicationGuid) qs.set('applicationGuid', params.applicationGuid)
  return apiGet<PaymentOtherListResponse | null>(`/api/v1/finance/other-payment?${qs.toString()}`)
    .then(data => data ? { ...data, totalPaid: data.totalPaid ?? [] } : { items: [], totalCount: 0, pageNumber: page, pageSize, totalPaid: [] })
}

// get-payment-other-by-guid.md — one other payment, same shape as a row of
// GET /other-payment. Needs finance.paymentconsole.get (403 otherwise); 404
// "Other payment not found." for an unknown or deleted payment.
export function getPaymentOther(paymentOtherGuid: string): Promise<PaymentOtherDto> {
  if (MOCK_AUTH) return Promise.reject(new Error('Other payment not found.'))
  return apiGet<PaymentOtherDto>(`/api/v1/finance/other-payment/${encodeURIComponent(paymentOtherGuid)}`)
}

// get-payment-other-receipt-document.md — the printable receipt for one other
// payment as a single-page PDF (same layout as the tuition receipt), filename
// Receipt_{receiptNo}.pdf via Content-Disposition. Needs
// finance.paymentconsole.print (403 otherwise). 404s: "Payment not found.",
// "No paid ledgers found for this payment.", "Application not found.".
// Advance-funded payments (receipt null) print a blank Receipt field, so the
// doc says not to offer Print for them.
export function getPaymentOtherReceiptPdf(paymentOtherGuid: string): Promise<{ blob: Blob; filename: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ blob: new Blob(['%PDF-1.4 mock other payment receipt'], { type: 'application/pdf' }), filename: `Receipt_${paymentOtherGuid}.pdf` })
  }
  return apiGetBlob(`/api/v1/finance/other-payment/${encodeURIComponent(paymentOtherGuid)}/receipt`)
}

// Confirmed via get-resit-fee.md (repo root) — previews the resit fee the
// student owes so the Other Payment tab can auto-fill and lock the amount
// once the resit ledger is picked (legacy txtAmount.Enabled = false). Always
// in UGX; 0 when nothing is unpaid or there's no active resit config. The
// POST re-verifies the amount server-side, so this is a preview only.
// Calculated for the current academic intake. 404 (application not found) /
// 400 ("No current academic intake is configured.", or Assessment's fee call
// failed) surface as thrown errors with the backend message.
//
// Besides amount it lists the unpaid units the student applied to resit and a
// per-semester breakdown. Each semester's fee is capped (250,000), so unit
// amounts can add up to more than amount: group units under their semester
// and show semesters[].amount; never sum unit amounts. amount always equals
// the sum of semesters[].amount. "Applied to resit", not "has an exam date".
export interface ResitFeeUnit {
  courseUnitGuid: string
  unitName: string
  unitCode: string
  semesterGuid: string | null   // null when the semester couldn't be resolved
  feeType: 'UE' | 'IA' | string // UE = resit exam, IA = coursework only; a unit applied for both is charged as UE
  amount: number                // before the per-semester cap
}

export interface ResitFeeSemester {
  semesterGuid: string | null
  semesterName: string
  subtotal: number              // the semester's units added up
  amount: number                // subtotal capped at 250,000
}

export interface ResitFee {
  amount: number                // total owed, UGX: the locked amount field
  units: ResitFeeUnit[]
  semesters: ResitFeeSemester[]
}

const MOCK_RESIT_FEE: ResitFee = {
  amount: 400000,
  units: [
    { courseUnitGuid: 'cu-1', unitName: 'Artificial Intelligence an Overview', unitCode: 'BNCS2117', semesterGuid: 'sem-1', feeType: 'UE', amount: 150000 },
    { courseUnitGuid: 'cu-2', unitName: 'Database Systems', unitCode: 'BNCS2118', semesterGuid: 'sem-1', feeType: 'UE', amount: 150000 },
    { courseUnitGuid: 'cu-3', unitName: 'Web Programming', unitCode: 'BNCS2201', semesterGuid: 'sem-2', feeType: 'IA', amount: 150000 },
  ],
  semesters: [
    { semesterGuid: 'sem-1', semesterName: 'Year Two - Semester One', subtotal: 300000, amount: 250000 },
    { semesterGuid: 'sem-2', semesterName: 'Year Two - Semester Two', subtotal: 150000, amount: 150000 },
  ],
}

export function getResitFee(studentGuid: string, applicationGuid: string): Promise<ResitFee> {
  if (MOCK_AUTH) return Promise.resolve(MOCK_RESIT_FEE)
  const qs = new URLSearchParams({ studentGuid, applicationGuid })
  return apiGet<Partial<ResitFee> | null>(`/api/v1/finance/other-payment/resit-fee?${qs.toString()}`)
    .then(data => ({ amount: data?.amount ?? 0, units: data?.units ?? [], semesters: data?.semesters ?? [] }))
}

// GET /other-payment/grievance-fee (get-grievance-fee.md) — the fixed exam
// grievance fee per unit, in UGX (the UEGR setting). Unlike resit it isn't
// per student and the amount isn't locked: the cashier may pay for several
// units, so any positive multiple of unitFeeAmount is accepted on submit.
// 400 bad_request when UEGR is missing or invalid.
export interface GrievanceFee { unitFeeAmount: number }

export function getGrievanceFee(): Promise<GrievanceFee> {
  if (MOCK_AUTH) return Promise.resolve({ unitFeeAmount: 10000 })
  return apiGet<GrievanceFee | null>('/api/v1/finance/other-payment/grievance-fee')
    .then(data => ({ unitFeeAmount: data?.unitFeeAmount ?? 0 }))
}

// GET /other-payment/penalty-fee (get-penalty-fee.md) — the late-submission
// penalty price for the class test (CTL ledger) or coursework (CW1L ledger)
// penalty, and what this student has already paid towards it. Penalty
// payments are no longer capped (2026-12-01): cap and maxPayableNow were
// removed. Since 2026-12-02 it also returns `usage` (penalties used / left)
// and `overdueItems` (the student's overdue, unsubmitted class tests or
// coursework in the current semester, in the server's order) — both shown
// exactly as returned, never counted or recalculated here, and both empty
// without studentGuid. 400s: OVERDUE_ITEMS_UNAVAILABLE is temporary (shown
// with a retry); the ledger / price / intake ones are admin problems.
export type PenaltyKind = 'ClassTest' | 'Coursework'

export const OVERDUE_ITEMS_UNAVAILABLE = 'Could not load the overdue items right now.'

export interface PenaltyUsage {
  courseworkNumber: number | null // 1 or 2 for coursework; null for class tests
  unitsUsed: number
  unitsRemaining: number
}

export interface PenaltyOverdueItem {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  semesterGuid: string
  semesterName: string
  courseworkNumber: number | null // null for a class test
  scheduledStartDateTime: string
  scheduledEndDateTime: string
  isExempt: boolean
}

export interface PenaltyFee {
  unitAmount: number     // price of one late submission (CTP / CW1P)
  paidTotal: number      // already paid in the current academic intake; 0 without studentGuid
  // Suggested amount (2026-12-02): what the student still owes for overdue,
  // non-exempt items after unused paid credit — worked out by the server, a
  // multiple of unitAmount, never below 0; 0 without studentGuid. Prefills
  // the row's amount; only a suggestion, never checked on submit.
  totalAmount: number
  usage: PenaltyUsage[]  // one line for class tests, two (Coursework 1, 2) for coursework
  overdueItems: PenaltyOverdueItem[]
}

export function getPenaltyFee(kind: PenaltyKind, studentGuid: string | null): Promise<PenaltyFee> {
  if (MOCK_AUTH) {
    if (!studentGuid) return Promise.resolve({ unitAmount: 10000, paidTotal: 0, totalAmount: 0, usage: [], overdueItems: [] })
    return Promise.resolve({
      unitAmount: 10000,
      paidTotal: 30000,
      totalAmount: 10000,
      usage: kind === 'ClassTest'
        ? [{ courseworkNumber: null, unitsUsed: 1, unitsRemaining: 2 }]
        : [{ courseworkNumber: 1, unitsUsed: 1, unitsRemaining: 2 }, { courseworkNumber: 2, unitsUsed: 0, unitsRemaining: 3 }],
      overdueItems: [{
        courseUnitGuid: 'mock-cu-1', unitCode: 'BNCS1211', unitName: 'Data and Storage Security',
        semesterGuid: 'mock-sem-1', semesterName: 'Year One - Semester Two',
        courseworkNumber: kind === 'ClassTest' ? null : 1,
        scheduledStartDateTime: '2026-09-14T09:00:00', scheduledEndDateTime: '2026-09-21T23:00:00', isExempt: false,
      }],
    })
  }
  const params = new URLSearchParams({ kind })
  if (studentGuid) params.set('studentGuid', studentGuid)
  return apiGet<PenaltyFee>(`/api/v1/finance/other-payment/penalty-fee?${params.toString()}`)
    .then(data => ({ ...data, totalAmount: data?.totalAmount ?? 0, usage: data?.usage ?? [], overdueItems: data?.overdueItems ?? [] }))
}
