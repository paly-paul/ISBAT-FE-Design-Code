import { AuthError } from '../client'

// Public QR verification (graduate-transcript/get-verify.md,
// transcript-print/get-qr-scan.md, hall-ticket-issue/get-qr-scan.md,
// legacy-qr/*.md). These endpoints are anonymous and rate-limited to 60
// requests a minute per IP, so they're called with a plain fetch: no auth
// token or cookie is sent, and a 401 never starts a session refresh or a
// login redirect.

export const RATE_LIMITED_MESSAGE = 'Too many attempts, try again in a minute'

async function publicGet<T>(path: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { credentials: 'omit', headers: { Accept: 'application/json' } })
  } catch {
    throw new AuthError('network_error', 'Network error', undefined, 0)
  }
  if (res.status === 429) throw new AuthError('rate_limited', RATE_LIMITED_MESSAGE, undefined, 429)
  const body = await res.json().catch(() => null) as { success?: boolean; data?: T; code?: string | null; message?: string | null; errors?: unknown } | null
  if (res.ok && body?.success !== false && body?.data != null) return body.data
  const errors = Array.isArray(body?.errors) ? body.errors.filter((e): e is string => typeof e === 'string' && !!e.trim()) : []
  throw new AuthError(body?.code || (res.status === 404 ? 'not_found' : 'unknown'), errors[0] || body?.message || `HTTP ${res.status}`, errors, res.status)
}

// ── Graduate / HEC graduate certificate ──
export interface GraduateTranscriptUnit {
  unitCode: string | null
  unitName: string | null
  credit: number | null
  marksScored: number | null
  maxMarks: number | null
}

export interface GraduateTranscriptSemester {
  semesterCode: number | null
  semesterName: string | null
  gpa: number | null
  units: GraduateTranscriptUnit[] | null
}

export interface GraduateTranscriptVerifyResult {
  uuid: string | null
  consoleNumber: string | null
  studentName: string | null
  studentNumber: string | null
  programName: string | null
  classification: string | null
  issueDate: string | null
  nationality: string | null
  dateOfBirth: string | null
  registeredSession: string | null
  graduationYear: number | null
  cgpa: number | null
  photoBytes: string | null
  semesters: GraduateTranscriptSemester[] | null
}

export function verifyGraduateTranscript(uuid: string): Promise<GraduateTranscriptVerifyResult> {
  return publicGet(`/api/v1/assessment/graduate-transcript/verify/${encodeURIComponent(uuid)}`)
}

// ── Semester transcript ──
export interface SemesterTranscriptCourse {
  courseCode: string | null
  courseName: string | null
  creditUnits: number | null
  maxMark: number | null
  scoredMark: number | null
  result: string | null // PASS, FAIL or RL
  grade: string | null
  isAbsent: boolean | null
}

export interface SemesterTranscriptVerifyResult {
  studentName: string | null
  studentRegNo: string | null
  programName: string | null
  termLabel: string | null
  printedDate: string | null
  courses: SemesterTranscriptCourse[] | null
  totalCreditUnits: number | null
  totalMaxMarks: number | null
  totalScoredMarks: number | null
  gpa: number | null
  photoBytes: string | null
  semesterCode: number | null
  semesterName: string | null
}

export function scanTranscriptPrintQr(transcriptPrintGuid: string): Promise<SemesterTranscriptVerifyResult> {
  return publicGet(`/api/v1/assessment/transcript-print/qr-scan/${encodeURIComponent(transcriptPrintGuid)}`)
}

// ── Hall ticket ──
export interface HallTicketVerifyResult {
  studentGuid: string | null
  studentName: string | null
  programmeName: string | null
  semesterName: string | null
  term: number | null
  isIssued: boolean | null
  issueDate: string | null
  programCode: string | null
  studentNumber: string | null
  nationality: string | null
  batchCode: string | null
  batchTime: string | null
  photoBytes: string | null
}

export function verifyHallTicket(uuid: string): Promise<HallTicketVerifyResult> {
  return publicGet(`/api/v1/assessment/hall-ticket-issue/verify/${encodeURIComponent(uuid)}`)
}

// ── QR codes printed by the previous system ──
// `token` is the old QR's query value; it is URL-encoded here.
export function legacyGraduateTranscript(token: string): Promise<GraduateTranscriptVerifyResult> {
  return publicGet(`/api/v1/assessment/legacy-qr/graduate-transcript?token=${encodeURIComponent(token)}`)
}

export function legacyHecGraduateTranscript(token: string): Promise<GraduateTranscriptVerifyResult> {
  return publicGet(`/api/v1/assessment/legacy-qr/hec-graduate-transcript?token=${encodeURIComponent(token)}`)
}

export function legacyTranscript(token: string): Promise<SemesterTranscriptVerifyResult> {
  return publicGet(`/api/v1/assessment/legacy-qr/transcript?token=${encodeURIComponent(token)}`)
}
