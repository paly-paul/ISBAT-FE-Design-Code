import { apiGet, apiGetBlob, apiPost, apiPostBlob, apiPostWithMessage } from '../client'

// Hall Ticket Issue endpoints (assessment-attendance-service/assessment/
// hall-ticket-issue/*.md), consumed by the unified /assessment/hall-ticket
// screen (gated by assessment.hallticket.{get,issue,print,printall}).
// `term` is always 1 or 2 — there's no API for it, the page supplies it.

export type HallTicketTerm = 1 | 2

// A failed Finance or Academic lookup is a 400 (one of "Could not load fee
// clearance from Finance.", "Could not load guild fee status from
// Finance.", "Could not load NCHE fee status from Finance.", "Could not
// load course unit assessment flags.") — never a false flag below, so a
// red "Not cleared" always means the check really came back not cleared.
export interface HallTicketEligibilityDto {
  // null only on the already-issued short-circuit.
  studentName: string | null
  // When true every other field is false/null — no further checks ran.
  alreadyIssued: boolean
  isFeeExcepted: boolean
  isExempted: boolean
  cwOk: boolean
  ctOk: boolean
  feeOk: boolean
  // Checked only for Term 2 of an even semester (code 2, 4, 6, 8); null
  // (not applicable) for Term 1 and for Term 2 of an odd semester. canIssue
  // ignores them when null.
  guildOk: boolean | null
  ncheOk: boolean | null
  // true when the latest exam date of the term's units is before today; blocks
  // issuing. false on alreadyIssued or when no exam dates exist.
  examOver?: boolean
  // The only gate the UI should use; POST / re-checks it server-side.
  canIssue: boolean
  // Fee-clearance percentage required by the term (decimal: e.g. 50 for
  // Term 1, 100 for Term 2). Always returned including on alreadyIssued.
  requiredFeePercent?: number
  // The term the checks ran for (get-eligibility.md 2026-11-13) — the term
  // sent by caller, or the one the server automatically picked when omitted.
  term?: HallTicketTerm
}

// The query param must be `academicIntakeGuid` (get-eligibility.md,
// 2026-10-30) — the API rejects `intakeGuid` with a 400. It must also be the
// current intake; any other returns 400 "only available for the current intake".
// `term` is optional — when omitted the server picks the term of next exam / calendar.
export function getHallTicketEligibility(studentGuid: string, intakeGuid: string, term?: HallTicketTerm | null): Promise<HallTicketEligibilityDto> {
  const params = new URLSearchParams({ studentGuid, academicIntakeGuid: intakeGuid })
  if (term) params.set('term', String(term))
  return apiGet<HallTicketEligibilityDto>(`/api/v1/assessment/hall-ticket-issue/eligibility?${params.toString()}`)
}

// Idempotent — re-issuing an already-issued student succeeds without a
// duplicate and without re-running eligibility; the existing ticket's issue
// date is refreshed to today and `message` is "Hall ticket already issued."
// instead of "Hall ticket issued successfully." (post-issue.md). Treat both
// as success.
// Every hall-ticket-issue endpoint names the intake `academicIntakeGuid`
// (query or body, 2026-10-30 docs); `intakeGuid` is a 400. Only the academic
// service's student search still takes `intakeGuid`.
// `term` is optional — when omitted the server picks it (post-issue.md 2026-11-13).
export async function issueHallTicket(payload: { studentGuid: string; intakeGuid: string; term?: HallTicketTerm | null }): Promise<{ alreadyIssued: boolean; message: string | null }> {
  const body: Record<string, any> = {
    studentGuid: payload.studentGuid,
    academicIntakeGuid: payload.intakeGuid,
  }
  if (payload.term) body.term = payload.term

  const { message } = await apiPostWithMessage<boolean>('/api/v1/assessment/hall-ticket-issue', body)
  // `message` is the backend's own wording ("Hall ticket issued successfully."
  // / "Hall ticket already issued.") — passed through so the page can show it.
  return { alreadyIssued: /already issued/i.test(message ?? ''), message: message?.trim() || null }
}

// alreadyIssued students are skipped and their issue date is NOT refreshed
// (unlike single issue). ineligible = a clearance came back not cleared;
// examOver = the term's exams are already over (counted separately from ineligible);
// failed = the check itself couldn't run, including a Finance fee status
// that couldn't be loaded (post-bulk-issue.md).
export interface BulkIssueResponseDto {
  totalConsidered: number
  issued: number
  alreadyIssued: number
  ineligible: number
  examOver: number
  failed: number
}

// Program + semester together scope it to one class; omit both for the
// whole intake (post-bulk-issue.md).
// `term` is optional — when omitted the server uses intake calendar term.
export interface HallTicketScope {
  intakeGuid: string
  term?: HallTicketTerm | null
  programGuid?: string | null
  semesterGuid?: string | null
}

export function issueBulkHallTickets(scope: HallTicketScope): Promise<BulkIssueResponseDto> {
  const body: Record<string, any> = {
    academicIntakeGuid: scope.intakeGuid,
    programGuid: scope.programGuid || null,
    semesterGuid: scope.semesterGuid || null,
  }
  if (scope.term) body.term = scope.term

  return apiPost<BulkIssueResponseDto>('/api/v1/assessment/hall-ticket-issue/bulk', body)
}

// Exact casing — the backend binds it as an enum and 400s/500s anything else (get-bulk-issued.md).
export type HallTicketIssueStatus = 'Issued' | 'NotIssued'

// Exact casing — Eligible, NotEligible, Unknown.
export type HallTicketEligibilityState = 'Eligible' | 'NotEligible' | 'Unknown'

export interface HallTicketEligibilityReasonDto {
  code: string
  message: string
}

// 3 criterion chip states on the wire — unavailable checks are reported as
// `NotCleared` alongside an explanation entry in `reasons` (e.g. FEE_CHECK_UNAVAILABLE).
export type HallTicketCriterionState = 'Cleared' | 'NotCleared' | 'NotApplicable'

export interface HallTicketCriteriaDto {
  fee: HallTicketCriterionState
  coursework: HallTicketCriterionState
  classTest: HallTicketCriterionState
  guild: HallTicketCriterionState
  nche: HallTicketCriterionState
}

export interface HallTicketScopeStudentDto {
  studentGuid: string
  studentRegNo: string | null
  studentName: string | null
  programCode?: string | null
  programName: string
  semCode: string
  batchCode: string
  status: HallTicketIssueStatus
  eligibility?: HallTicketEligibilityState | null
  reasons?: HallTicketEligibilityReasonDto[] | null
  criteria?: HallTicketCriteriaDto | null
  blockedByExamOver?: boolean
}

export interface BulkSelectedPdfPayload extends HallTicketScope {
  studentGuids: string[]
}

export interface HallTicketScopeFilterOptions {
  includeEligibility?: boolean
  eligibility?: HallTicketEligibilityState | null
}

function scopeParams(scope: HallTicketScope) {
  const params = new URLSearchParams({ academicIntakeGuid: scope.intakeGuid })
  if (scope.term) params.set('term', String(scope.term))
  if (scope.programGuid) params.set('programGuid', scope.programGuid)
  if (scope.semesterGuid) params.set('semesterGuid', scope.semesterGuid)
  return params
}

// GET /bulk (get-bulk-issued.md) — every registered student in the scope
// with an Issued/NotIssued status; `status` narrows to one group.
// includeEligibility adds eligibility and blocker reasons to NotIssued students.
// eligibility filter narrows to students with that exact eligibility state. Unpaged.
// `term` is optional — when omitted the server uses intake calendar term.
export function getHallTicketScopeStudents(
  scope: HallTicketScope,
  status?: HallTicketIssueStatus | null,
  options?: HallTicketScopeFilterOptions
): Promise<HallTicketScopeStudentDto[]> {
  const params = scopeParams(scope)
  if (status) params.set('status', status)
  if (options?.eligibility) {
    // Exact PascalCase is required. Setting eligibility switches includeEligibility on server-side.
    params.set('eligibility', options.eligibility)
  } else if (options?.includeEligibility) {
    params.set('includeEligibility', 'true')
  }
  return apiGet<HallTicketScopeStudentDto[] | null>(`/api/v1/assessment/hall-ticket-issue/bulk?${params.toString()}`)
    .then(data => data ?? [])
}

// Raw PDF downloads (no JSON envelope on success; errors still come back as
// the envelope, which apiGetBlob surfaces as a thrown AuthError). Fetched
// rather than window.open'd so a 404 "not issued" shows as a toast instead
// of a JSON page in a new tab. Both record the print audit server-side as a
// side effect — the pages never call POST /print themselves.
// `term` is optional — when omitted the server picks the term of next exam / calendar.
// Returns 400 "Hall ticket cannot be printed after the exam." once exams are over.
export async function downloadHallTicketPdf(studentGuid: string, intakeGuid: string, term?: HallTicketTerm | null) {
  const params = new URLSearchParams({ academicIntakeGuid: intakeGuid })
  if (term) params.set('term', String(term))
  const { blob, filename } = await apiGetBlob(`/api/v1/assessment/hall-ticket-issue/${studentGuid}/pdf?${params.toString()}`)
  return { blob, filename: filename ?? `hallticket_${studentGuid}.pdf` }
}

export async function downloadBulkHallTicketPdf(scope: HallTicketScope) {
  const { blob, filename } = await apiGetBlob(`/api/v1/assessment/hall-ticket-issue/bulk/pdf?${scopeParams(scope).toString()}`)
  return { blob, filename: filename ?? 'hallticket_batch.pdf' }
}

// POST /bulk/pdf (print selected) — reuses `assessment.hallticket.print`, not `printall`.
export async function downloadSelectedHallTicketsPdf(payload: BulkSelectedPdfPayload) {
  const body = {
    academicIntakeGuid: payload.intakeGuid,
    term: payload.term ?? null,
    programGuid: payload.programGuid || null,
    semesterGuid: payload.semesterGuid || null,
    studentGuids: payload.studentGuids,
  }
  const { blob, filename } = await apiPostBlob('/api/v1/assessment/hall-ticket-issue/bulk/pdf', body)
  return { blob, filename: filename ?? 'hallticket_selected.pdf' }
}

// image/png. intakeGuid is required (get-qr-image.md) — a student can hold
// tickets in several intakes.
// `term` is optional — when omitted the server picks the term of next exam / calendar.
export function getHallTicketQrImageUrl(studentGuid: string, intakeGuid: string, term?: HallTicketTerm | null): string {
  const params = new URLSearchParams({ academicIntakeGuid: intakeGuid })
  if (term) params.set('term', String(term))
  return `/api/v1/assessment/hall-ticket-issue/${studentGuid}/qr-image?${params.toString()}`
}
