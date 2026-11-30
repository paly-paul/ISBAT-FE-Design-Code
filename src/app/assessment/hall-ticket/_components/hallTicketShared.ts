import type { MenuPermissions } from '@/lib/api/users/menu'
import type {
  HallTicketEligibilityReasonDto,
  HallTicketScopeStudentDto,
  HallTicketTerm,
} from '@/hooks/assessment/useHallTicket'

export const HALL_TICKET_TERM_OPTIONS = [
  { value: '', label: 'Auto' },
  { value: '1', label: 'Term 1' },
  { value: '2', label: 'Term 2' },
]

export const MISSING_CRITERION_OPTIONS = [
  { value: '', label: 'Any criterion' },
  { value: 'FEE_NOT_CLEARED', label: 'Fee' },
  { value: 'COURSEWORK_INCOMPLETE', label: 'Coursework' },
  { value: 'CLASS_TEST_INCOMPLETE', label: 'Class test' },
  { value: 'GUILD_UNPAID', label: 'Guild' },
  { value: 'NCHE_UNPAID', label: 'NCHE' },
  { value: 'EXAM_OVER', label: 'Exam over' },
  { value: 'UNAVAILABLE', label: 'Could not verify' },
]

export interface PrintOneHandoff {
  term?: string
  semCode?: string
  program?: string
  q?: string
  nonce: number
}

export function formatIntakeLabel(
  intake?: { description?: string | null; intakeCode?: string | number | null } | null,
): string {
  if (!intake) return ''
  return intake.description ? `${intake.description} (${intake.intakeCode})` : String(intake.intakeCode ?? '')
}

export function studentInitials(name?: string | null): string {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/).filter(w => /\p{L}/u.test(w))
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

export function getReasonIcon(code: string): string {
  switch (code) {
    case 'FEE_NOT_CLEARED':
      return 'lni lni-coin'
    case 'COURSEWORK_INCOMPLETE':
      return 'lni lni-book'
    case 'CLASS_TEST_INCOMPLETE':
      return 'lni lni-pencil'
    case 'GUILD_UNPAID':
      return 'lni lni-wallet'
    case 'NCHE_UNPAID':
      return 'lni lni-certificate'
    case 'EXAM_OVER':
      return 'lni lni-timer'
    case 'PROFILE_UNAVAILABLE':
    case 'UNITS_UNAVAILABLE':
    case 'FEE_CHECK_UNAVAILABLE':
    case 'GUILD_CHECK_UNAVAILABLE':
    case 'NCHE_CHECK_UNAVAILABLE':
      return 'lni lni-unlink'
    default:
      return 'lni lni-warning'
  }
}

export type CriterionState = 'ok' | 'bad' | 'unknown'

export interface CriterionPill {
  key: 'fee' | 'cw' | 'ct' | 'guild' | 'nche'
  label: string
  state: CriterionState
  message?: string
}

export interface CriterionSummary {
  pills: CriterionPill[]
  passedCount: number
  failedCount: number
  totalCount: number
  isExamOver: boolean
  hasUnavailable: boolean
  extraReasons: HallTicketEligibilityReasonDto[]
}

const KNOWN_REASON_CODES = new Set([
  'FEE_NOT_CLEARED',
  'COURSEWORK_INCOMPLETE',
  'CLASS_TEST_INCOMPLETE',
  'GUILD_UNPAID',
  'NCHE_UNPAID',
  'EXAM_OVER',
  'PROFILE_UNAVAILABLE',
  'UNITS_UNAVAILABLE',
  'FEE_CHECK_UNAVAILABLE',
  'GUILD_CHECK_UNAVAILABLE',
  'NCHE_CHECK_UNAVAILABLE',
])

export function scopeHasGuildOrNche(rows: HallTicketScopeStudentDto[]): boolean {
  return rows.some(r =>
    r.reasons?.some(rs =>
      rs.code === 'GUILD_UNPAID'
      || rs.code === 'NCHE_UNPAID'
      || rs.code === 'GUILD_CHECK_UNAVAILABLE'
      || rs.code === 'NCHE_CHECK_UNAVAILABLE',
    ),
  )
}

export function rowIncludesGuildAndNche(
  student: HallTicketScopeStudentDto,
  termParam: HallTicketTerm | undefined,
  knownAutoTerm: HallTicketTerm | null,
  hasGuildOrNcheInScope: boolean,
): boolean {
  if (termParam === 1) return false
  const hasExplicitReason = student.reasons?.some(
    rs => rs.code.startsWith('GUILD_') || rs.code.startsWith('NCHE_'),
  )
  if (hasExplicitReason) return true
  const semNum = parseInt(student.semCode ?? '', 10)
  const isEvenSem = Number.isFinite(semNum) && semNum > 0 && semNum % 2 === 0
  if (!isEvenSem) return false
  return termParam === 2 || (termParam === undefined && (knownAutoTerm === 2 || hasGuildOrNcheInScope))
}

export function getCriterionSummary(
  student: HallTicketScopeStudentDto,
  includeGuildAndNche: boolean,
): CriterionSummary {
  const reasons = student.reasons ?? []
  const byCode = new Map(reasons.map(r => [r.code, r.message]))
  const isIssued = student.status === 'Issued'
  const profileUnavailable = byCode.has('PROFILE_UNAVAILABLE')
  const unitsUnavailable = byCode.has('UNITS_UNAVAILABLE')
  const isExamOver = byCode.has('EXAM_OVER')

  function resolveState(
    failCode: string,
    unavailableCodes: string[],
  ): { state: CriterionState; message?: string } {
    if (isIssued) return { state: 'ok' }
    if (byCode.has(failCode)) return { state: 'bad', message: byCode.get(failCode) }
    for (const u of unavailableCodes) {
      if (byCode.has(u)) return { state: 'unknown', message: byCode.get(u) }
    }
    return { state: 'ok' }
  }

  const pills: CriterionPill[] = [
    { key: 'fee', label: 'Fee', ...resolveState('FEE_NOT_CLEARED', ['FEE_CHECK_UNAVAILABLE', 'PROFILE_UNAVAILABLE']) },
    { key: 'cw', label: 'Coursework', ...resolveState('COURSEWORK_INCOMPLETE', ['UNITS_UNAVAILABLE', 'PROFILE_UNAVAILABLE']) },
    { key: 'ct', label: 'Class test', ...resolveState('CLASS_TEST_INCOMPLETE', ['UNITS_UNAVAILABLE', 'PROFILE_UNAVAILABLE']) },
  ]

  if (includeGuildAndNche) {
    pills.push(
      { key: 'guild', label: 'Guild', ...resolveState('GUILD_UNPAID', ['GUILD_CHECK_UNAVAILABLE', 'PROFILE_UNAVAILABLE']) },
      { key: 'nche', label: 'NCHE', ...resolveState('NCHE_UNPAID', ['NCHE_CHECK_UNAVAILABLE', 'PROFILE_UNAVAILABLE']) },
    )
  }

  const passedCount = pills.filter(p => p.state === 'ok').length
  const failedCount = pills.filter(p => p.state === 'bad').length
  const hasUnavailable = student.eligibility === 'Unknown' || profileUnavailable || unitsUnavailable || reasons.some(r => r.code.endsWith('_UNAVAILABLE'))
  const extraReasons = reasons.filter(r => !KNOWN_REASON_CODES.has(r.code))

  return {
    pills,
    passedCount,
    failedCount,
    totalCount: pills.length,
    isExamOver,
    hasUnavailable,
    extraReasons,
  }
}

export function matchesMissingFilter(student: HallTicketScopeStudentDto, missingFilter: string): boolean {
  if (!missingFilter) return true
  if (student.status === 'Issued') return false
  const reasons = student.reasons ?? []
  if (missingFilter === 'UNAVAILABLE') {
    return student.eligibility === 'Unknown' || reasons.some(r => r.code.endsWith('_UNAVAILABLE'))
  }
  return reasons.some(r => r.code === missingFilter)
}

function hasGrantedAction(raw: MenuPermissions, patterns: RegExp[]): boolean {
  return Object.entries(raw).some(([k, v]) => v === true && patterns.some(re => re.test(k)))
}

// Unified /assessment/hall-ticket permission codes from /me/menu:
//   - View:      assessment.hallticket.get       → get
//   - Issue:     assessment.hallticket.issue     → issue
//   - Print:     assessment.hallticket.print     → print
//   - Print All: assessment.hallticket.printall  → printall
// Issue, Print, and Print All all require View (`get`) because the page and
// backing read endpoints (`GET /eligibility`, `GET /bulk`) enforce `get`.
const VIEW_ACTION_PATTERNS = [/^get$/i, /^assessment\.hallticket\.get$/i]
const ISSUE_ACTION_PATTERNS = [/^issue$/i, /^assessment\.hallticket\.issue$/i]
const PRINT_ONE_ACTION_PATTERNS = [/^print$/i, /^assessment\.hallticket\.print$/i]
const PRINT_ALL_ACTION_PATTERNS = [/^print[._-]?all$/i, /^assessment\.hallticket\.printall$/i]

export interface HallTicketPermissions {
  canView: boolean
  canViewIssue: boolean
  canViewPrintOne: boolean
  canViewPrintAll: boolean
  canIssue: boolean
  canPrintOne: boolean
  canPrintAll: boolean
}

// Resolves fine-grained capabilities for the unified Hall Ticket page directly
// from the single `/assessment/hall-ticket` menu entry (`get`, `issue`,
// `print`, `printall`). Uses raw permissions so normalizePermissions' fallbacks
// (`print` ← `get`, etc.) never expose Print or Issue actions to View-only users.
export function resolveHallTicketPermissions(
  permissions: MenuPermissions,
  rawPermissions: MenuPermissions | null,
): HallTicketPermissions {
  const raw = rawPermissions ?? {}
  const canView = permissions.get !== false && hasGrantedAction(raw, VIEW_ACTION_PATTERNS)
  const canIssue = canView && hasGrantedAction(raw, ISSUE_ACTION_PATTERNS)
  const canPrintOne = canView && hasGrantedAction(raw, PRINT_ONE_ACTION_PATTERNS)
  const canPrintAll = canView && hasGrantedAction(raw, PRINT_ALL_ACTION_PATTERNS)

  return {
    canView,
    canViewIssue: canView,
    canViewPrintOne: canPrintOne,
    canViewPrintAll: canPrintAll,
    canIssue,
    canPrintOne,
    canPrintAll,
  }
}
