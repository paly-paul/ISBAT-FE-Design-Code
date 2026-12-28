import { apiGet } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Backs the Student module's Student Statement page (see
// student/statement/page.tsx). Confirmed against students/student-statement/
// *.md (2026-08-21) — the real resource is header + paymentHistory[] +
// outstandingItems[], not a single flat "ledger row" list with an
// actual/paid/balance triple per row like the old mock LEDGER_ROWS had.
// Payments already made and items still outstanding are two separate lists
// server-side, same split the Finance Payment Console already renders.

export interface PagedResult<T> {
  items: T[]
  totalCount: number
  page: number
  pageSize: number
}

export interface StudentStatementSearchResultDto {
  studentGuid: string
  applicationGuid: string | null
  studentRegNo: string | null
  studentName: string | null
  email?: string | null
  phone?: string | null
  programName: string | null
  semesterName: string | null
  batchCode: string | null
}

export interface StudentStatementHeaderDto {
  applicationGuid: string
  appRefNo: string | null
  studentName: string | null
  studentNum: string | null
  studentRegNo: string | null
  studentGuid: string | null
  programGuid: string | null
  programName: string | null
  semesterGuid: string | null
  semesterName: string | null
  batchGuid: string | null
  batchCode: string | null
  admissionTypeLabel: string | null
  // Signed, expiring link to the application's photo (added 2026-11-17);
  // null when none was uploaded. Use as returned, don't store it.
  photoUrl?: string | null
}

// The ledgers one payment was allocated to. NCHE / Guild / Advance rows send
// an empty list. The same ledger can appear more than once.
export interface StudentStatementPaymentLedgerDto {
  ledgerGuid: string
  ledgerCode: string | null
  ledgerName: string | null
  amount: number
}

// category: PaymentHistoryCategory — 1=Tuition, 2=Other, 3=Nche, 4=Guild, 5=Advance,
// 6=ApplicationFee (the Admission application payment; not yet in erp-docs)
export interface StudentStatementPaymentDto {
  slNo: number
  paymentGuid: string
  category: number
  paymentCode: string | null
  payDate: string
  amount: number
  currencyGuid: string | null
  currencyName: string | null
  receipt: string | null
  payType: string | null
  semesterName?: string | null
  ledgers?: StudentStatementPaymentLedgerDto[] | null
}

// category: PaymentGroupCategory — 1=Tuition, 2=Other, 3=Nche, 4=Guild.
// The live response (2026-11-03) omits it; getStudentStatement fills it in.
export interface StudentStatementOutstandingDto {
  slNo: number
  category: number
  ledgerGuid: string | null
  semesterGuid: string | null
  semesterName?: string | null
  ledgerName?: string | null
  description: string | null
  currencyGuid: string | null
  currencyCode?: string | null
  currencyName: string | null
  outstanding: number
}

// The live response sends the amount as `outstanding`; getStudentStatement
// copies it into `amountDue`, which the pages read.
export interface StudentStatementFuturePaymentDto {
  slNo: number
  description: string | null
  semesterName?: string | null
  amountDue: number
  currencyName: string | null
}

// Application payment (2026-11-03 response) — sent on its own, no longer as a
// category-6 row inside paymentHistory.
export interface StudentStatementApplicationFeeDto {
  paymentGuid: string
  appRefNo: string | null
  paymentCode: string | null
  payDate: string
  amount: number
  currencyGuid: string | null
  currencyName?: string | null
  receipt: string | null
  payTypeName: string | null
  iStatus: number | null
}

export interface StudentStatementDto {
  header: StudentStatementHeaderDto
  paymentHistory: StudentStatementPaymentDto[]
  outstandingItems: StudentStatementOutstandingDto[]
  futurePayments?: StudentStatementFuturePaymentDto[]
  applicationFee?: StudentStatementApplicationFeeDto | null
}

// Raw shapes where the live response differs from the DTOs above.
type RawOutstanding = Omit<StudentStatementOutstandingDto, 'category'> & { category?: number | null }
type RawFuture = Omit<StudentStatementFuturePaymentDto, 'amountDue'> & { amountDue?: number | null; outstanding?: number | null }
type RawStatement = Omit<StudentStatementDto, 'outstandingItems' | 'futurePayments'> & {
  outstandingItems?: RawOutstanding[] | null
  futurePayments?: RawFuture[] | null
}

// NCHE / Guild rows carry no ledger, so the description is all there is to
// tell them apart; anything else ledger-based is Tuition.
function outstandingCategory(o: RawOutstanding): number {
  if (o.category != null) return o.category
  const d = (o.description ?? '').trim().toUpperCase()
  if (d === 'NCHE') return 3
  if (d === 'GUILD') return 4
  return 1
}

function normalizeStatement(raw: RawStatement): StudentStatementDto {
  const fee = raw.applicationFee
  // Shown as a payment row only once something was actually received — the
  // response returns a 0.00 placeholder with no receipt for an unpaid fee.
  const feeRow: StudentStatementPaymentDto[] = fee && (fee.amount > 0 || fee.receipt)
    ? [{
        slNo: 0, paymentGuid: fee.paymentGuid, category: 6, paymentCode: fee.paymentCode, payDate: fee.payDate,
        amount: fee.amount, currencyGuid: fee.currencyGuid, currencyName: fee.currencyName ?? null, receipt: fee.receipt, payType: fee.payTypeName,
      }]
    : []
  const history = raw.paymentHistory ?? []
  return {
    ...raw,
    // Skip if the backend already lists it in paymentHistory (older shape).
    paymentHistory: history.some(p => p.category === 6) ? history : [...feeRow, ...history],
    outstandingItems: (raw.outstandingItems ?? []).map(o => ({ ...o, category: outstandingCategory(o) })),
    futurePayments: (raw.futurePayments ?? []).map(f => ({ ...f, amountDue: f.amountDue ?? f.outstanding ?? 0 })),
  }
}

// Paid and to-be-paid are kept per currency — the backend doesn't convert
// between them, so there's no single total.
export interface GetStudentFeeSummaryDto {
  totalAmountPaidUgx: number
  totalAmountPaidUsd: number
  toBePaidUgx: number
  toBePaidUsd: number
}

export interface StudentStatementSearchFilters {
  studentGuid?: string
  studentRegNo?: string
  studentName?: string
  email?: string
  phone?: string
}

// The page has one search box; this sends what was typed as the one filter
// it looks like, since each filter narrows the search on its own:
// - contains "@" → email
// - a Ugandan phone number (+256 / 256…, 07…, or 7… as stored, e.g.
//   778643270) → phone
// - other digits (a reg no, e.g. 027240104) → studentRegNo
// - anything else → studentName
export function statementSearchFilters(term: string): StudentStatementSearchFilters {
  const t = term.trim()
  if (!t) return {}
  if (t.includes('@')) return { email: t }
  const digits = t.replace(/[\s\-()]/g, '')
  if (/^\+?\d+$/.test(digits)) {
    const isPhone = digits.startsWith('+') || digits.startsWith('256') || digits.startsWith('07') || digits.startsWith('7')
    return isPhone ? { phone: digits } : { studentRegNo: digits }
  }
  return { studentName: t }
}

const mockSearchResults: StudentStatementSearchResultDto[] = [
  { studentGuid: 'stu-mock-1', applicationGuid: 'app-mock-1', studentRegNo: '011240104', studentName: 'Aisha Nakamya', programName: 'BSc. Computer Science', semesterName: 'Semester 1', batchCode: 'BSC-IT-S26-DA' },
  { studentGuid: 'stu-mock-2', applicationGuid: 'app-mock-2', studentRegNo: '012221279', studentName: 'Okello James', programName: 'BBA Business Administration', semesterName: 'Semester 2', batchCode: 'BBA-2024-JAN-A' },
]

const mockStatement: StudentStatementDto = {
  header: {
    applicationGuid: 'app-mock-1', appRefNo: 'APP-2024-0001', studentName: 'Aisha Nakamya', studentNum: '011240104',
    studentRegNo: '011240104', studentGuid: 'stu-mock-1', programGuid: 'prog-mock-1', programName: 'BSc. Computer Science',
    semesterGuid: 'sem-mock-1', semesterName: 'Semester 1', batchGuid: 'batch-mock-1', batchCode: 'BSC-IT-S26-DA',
    admissionTypeLabel: 'Fresh',
  },
  paymentHistory: [
    { slNo: 0, paymentGuid: 'pay-mock-app', category: 6, paymentCode: 'APP-PAY-001', payDate: '2023-12-04T00:00:00', amount: 50000, currencyGuid: 'cur-ugx', currencyName: 'UGX', receipt: 'RCT-2023-00981', payType: 'Cash' },
    { slNo: 1, paymentGuid: 'pay-mock-1', category: 1, paymentCode: 'PAY-001', payDate: '2024-01-15T00:00:00', amount: 750000, currencyGuid: 'cur-ugx', currencyName: 'UGX', receipt: 'RCT-2024-00142', payType: 'Cash' },
    { slNo: 2, paymentGuid: 'pay-mock-2', category: 1, paymentCode: 'PAY-002', payDate: '2024-06-10T00:00:00', amount: 750, currencyGuid: 'cur-usd', currencyName: 'USD', receipt: 'RCT-2024-00289', payType: 'Bank' },
  ],
  outstandingItems: [
    { slNo: 1, category: 1, ledgerGuid: 'ldg-mock-1', semesterGuid: 'sem-mock-1', description: 'Tuition Fee — Semester 1', currencyGuid: 'cur-usd', currencyName: 'USD', outstanding: 450 },
  ],
}

export function searchStudentStatement(filters: StudentStatementSearchFilters, page = 1, pageSize = 10): Promise<PagedResult<StudentStatementSearchResultDto>> {
  if (MOCK_AUTH) {
    const term = (filters.studentName ?? filters.studentRegNo ?? filters.email ?? filters.phone ?? '').trim().toLowerCase()
    const items = filters.studentGuid
      ? mockSearchResults.filter(s => s.studentGuid === filters.studentGuid)
      : term
        ? mockSearchResults.filter(s => `${s.studentName} ${s.studentRegNo}`.toLowerCase().includes(term))
        : mockSearchResults
    return Promise.resolve({ items, totalCount: items.length, page, pageSize })
  }
  const params = new URLSearchParams()
  if (filters.studentGuid) params.set('studentGuid', filters.studentGuid)
  if (filters.studentRegNo?.trim()) params.set('studentRegNo', filters.studentRegNo.trim())
  if (filters.studentName?.trim()) params.set('studentName', filters.studentName.trim())
  if (filters.email?.trim()) params.set('email', filters.email.trim())
  if (filters.phone?.trim()) params.set('phone', filters.phone.trim())
  params.set('pageNumber', String(page))
  params.set('pageSize', String(pageSize))
  return apiGet<PagedResult<StudentStatementSearchResultDto> | null>(`/api/v1/students/studentstatement/search?${params.toString()}`)
    .then(data => data ?? { items: [], totalCount: 0, page, pageSize })
}

// Dropout Rejoin's Financial Record tab has its own routes (2026-11-25) for the
// same statement, fee summary and PDF, under student.dropoutrejoin.get.
export type StatementScope = 'statement' | 'dropout-rejoin'

function statementPath(studentGuid: string, scope: StatementScope) {
  return scope === 'dropout-rejoin'
    ? `/api/v1/students/dropout-rejoin/statement/${studentGuid}`
    : `/api/v1/students/studentstatement/${studentGuid}`
}

export function getStudentStatement(studentGuid: string, scope: StatementScope = 'statement'): Promise<StudentStatementDto> {
  if (MOCK_AUTH) return Promise.resolve(mockStatement)
  return apiGet<RawStatement>(statementPath(studentGuid, scope)).then(normalizeStatement)
}

export function getStudentFeeSummary(studentGuid: string, scope: StatementScope = 'statement'): Promise<GetStudentFeeSummaryDto> {
  if (MOCK_AUTH) return Promise.resolve({ totalAmountPaidUgx: 422042, totalAmountPaidUsd: 1.2, toBePaidUgx: 0, toBePaidUsd: 749.62 })
  return apiGet<GetStudentFeeSummaryDto>(`${statementPath(studentGuid, scope)}/fee-summary`)
}

export function getStudentStatementPdfUrl(studentGuid: string, scope: StatementScope = 'statement'): string {
  // Returning the URL so the frontend can just window.open or window.location.href it
  return `${statementPath(studentGuid, scope)}/pdf`
}
