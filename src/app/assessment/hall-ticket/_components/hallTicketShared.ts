import type { MenuPermissions } from '@/lib/api/users/menu'
import type {
  HallTicketCriteriaDto,
  HallTicketCriterionState,
  HallTicketEligibilityReasonDto,
  HallTicketScopeStudentDto,
} from '@/hooks/assessment/useHallTicket'

export const HALL_TICKET_TERM_OPTIONS = [
  { value: '', label: 'Auto' },
  { value: '1', label: 'Term 1' },
  { value: '2', label: 'Term 2' },
]

export const MISSING_CRITERION_OPTIONS = [
  { value: '', label: 'Any criterion' },
  { value: 'FEE', label: 'Fee' },
  { value: 'COURSEWORK', label: 'Coursework' },
  { value: 'CLASS_TEST', label: 'Class test' },
  { value: 'GUILD', label: 'Guild' },
  { value: 'NCHE', label: 'NCHE' },
  { value: 'EXAM_OVER', label: 'Exam over' },
  { value: 'UNAVAILABLE', label: 'Check unavailable' },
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

export interface CriterionPill {
  key: 'fee' | 'cw' | 'ct' | 'guild' | 'nche'
  label: string
  state: HallTicketCriterionState
  reasonText?: string
}

export interface CriterionSummary {
  isIssued: boolean
  isExamOver: boolean
  pills: CriterionPill[]
  passedCount: number
  applicableCount: number
  blockerReasons: HallTicketEligibilityReasonDto[]
}

interface CriterionSpec {
  key: CriterionPill['key']
  field: keyof HallTicketCriteriaDto
  label: string
  reasonCodes: string[]
}

const CRITERION_SPECS: CriterionSpec[] = [
  { key: 'fee', field: 'fee', label: 'Fee', reasonCodes: ['FEE_NOT_CLEARED', 'FEE_CHECK_UNAVAILABLE', 'PROFILE_UNAVAILABLE'] },
  { key: 'cw', field: 'coursework', label: 'Coursework', reasonCodes: ['COURSEWORK_INCOMPLETE', 'UNITS_UNAVAILABLE', 'PROFILE_UNAVAILABLE'] },
  { key: 'ct', field: 'classTest', label: 'Class test', reasonCodes: ['CLASS_TEST_INCOMPLETE', 'UNITS_UNAVAILABLE', 'PROFILE_UNAVAILABLE'] },
  { key: 'guild', field: 'guild', label: 'Guild', reasonCodes: ['GUILD_UNPAID', 'GUILD_CHECK_UNAVAILABLE', 'PROFILE_UNAVAILABLE'] },
  { key: 'nche', field: 'nche', label: 'NCHE', reasonCodes: ['NCHE_UNPAID', 'NCHE_CHECK_UNAVAILABLE', 'PROFILE_UNAVAILABLE'] },
]

export function isStudentExamOver(student: HallTicketScopeStudentDto): boolean {
  return Boolean(student.blockedByExamOver) || Boolean(student.reasons?.some(r => r.code === 'EXAM_OVER'))
}

export function rowShowsGuildAndNche(student: HallTicketScopeStudentDto): boolean {
  if (student.status === 'Issued' || !student.criteria) return false
  return student.criteria.guild !== 'NotApplicable' || student.criteria.nche !== 'NotApplicable'
}

function findReasonText(byCode: Map<string, string>, codes: string[]): string | undefined {
  for (const code of codes) {
    const msg = byCode.get(code)
    if (msg) return msg
  }
  return undefined
}

// Summarizes GET /bulk row state directly from `status`, `criteria`, `blockedByExamOver`,
// and `reasons`:
// - Issued rows (criteria === null) never infer chips client-side ("Cleared at issue").
// - Guild/NCHE chips are shown only when at least one isn't NotApplicable.
// - Failed external checks (e.g. FEE_CHECK_UNAVAILABLE) arrive as NotCleared and are
//   distinguished by their `reasons` text rather than a separate "unknown" chip.
export function getCriterionSummary(student: HallTicketScopeStudentDto): CriterionSummary {
  const reasons = student.reasons ?? []
  const byCode = new Map(reasons.map(r => [r.code, r.message]))
  const isIssued = student.status === 'Issued'
  const isExamOver = isStudentExamOver(student)

  if (isIssued) {
    return {
      isIssued: true,
      isExamOver,
      pills: [],
      passedCount: 0,
      applicableCount: 0,
      blockerReasons: [],
    }
  }

  const criteria = student.criteria
  // Exam-over rows need only the "Exam over" badge — no extra reason text.
  const blockerReasons = isExamOver ? [] : reasons.filter(r => r.code !== 'EXAM_OVER')

  // Never infer green "Cleared" chips client-side if criteria wasn't returned.
  if (!criteria) {
    return {
      isIssued: false,
      isExamOver,
      pills: [],
      passedCount: 0,
      applicableCount: 0,
      blockerReasons,
    }
  }

  const includeGuildAndNche =
    criteria.guild !== 'NotApplicable' || criteria.nche !== 'NotApplicable'

  const visibleSpecs = includeGuildAndNche
    ? CRITERION_SPECS
    : CRITERION_SPECS.filter(s => s.key !== 'guild' && s.key !== 'nche')

  const pills: CriterionPill[] = visibleSpecs.map(spec => {
    const state = criteria[spec.field]
    return {
      key: spec.key,
      label: spec.label,
      state,
      reasonText: state === 'NotCleared' ? findReasonText(byCode, spec.reasonCodes) : undefined,
    }
  })

  const applicablePills = pills.filter(p => p.state !== 'NotApplicable')
  const passedCount = applicablePills.filter(p => p.state === 'Cleared').length

  return {
    isIssued: false,
    isExamOver,
    pills,
    passedCount,
    applicableCount: applicablePills.length,
    blockerReasons,
  }
}

const FILTER_MATCHERS: Record<string, { field?: keyof HallTicketCriteriaDto; reasonCodes: string[] }> = {
  FEE: { field: 'fee', reasonCodes: ['FEE_NOT_CLEARED', 'FEE_CHECK_UNAVAILABLE'] },
  COURSEWORK: { field: 'coursework', reasonCodes: ['COURSEWORK_INCOMPLETE'] },
  CLASS_TEST: { field: 'classTest', reasonCodes: ['CLASS_TEST_INCOMPLETE'] },
  GUILD: { field: 'guild', reasonCodes: ['GUILD_UNPAID', 'GUILD_CHECK_UNAVAILABLE'] },
  NCHE: { field: 'nche', reasonCodes: ['NCHE_UNPAID', 'NCHE_CHECK_UNAVAILABLE'] },
}

export function matchesMissingFilter(student: HallTicketScopeStudentDto, missingFilter: string): boolean {
  if (!missingFilter) return true
  if (missingFilter === 'EXAM_OVER') return isStudentExamOver(student)
  if (student.status === 'Issued') return false

  const reasons = student.reasons ?? []
  if (missingFilter === 'UNAVAILABLE') {
    return student.eligibility === 'Unknown' || reasons.some(r => r.code.endsWith('_UNAVAILABLE'))
  }

  const matcher = FILTER_MATCHERS[missingFilter]
  if (!matcher) return reasons.some(r => r.code === missingFilter)
  if (matcher.field && student.criteria?.[matcher.field] === 'NotCleared') return true
  return reasons.some(r => matcher.reasonCodes.includes(r.code))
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
