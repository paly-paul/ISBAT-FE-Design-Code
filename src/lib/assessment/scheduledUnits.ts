import type { IntakeDropdownItem } from '@/lib/api/academic/intake'

const BUSINESS_TZ_OFFSET = '+03:00'

export interface IntakeSelectOption {
  value: string
  label: string
}

export interface ExamScheduleWindow {
  examDate: string | null
  startTime: string | null
  endTime: string | null
}

/**
 * Picks Current (`currentIntake: true`, listed first) and Previous (highest
 * `intakeCode` strictly lower than Current). Ignores `currentAdmissionIntake`
 * and returns empty when no entry is marked current.
 */
export function selectCurrentAndPreviousIntakes<T extends Pick<IntakeDropdownItem, 'intakeGuid' | 'intakeCode' | 'description' | 'currentIntake'>>(
  intakes: readonly T[],
): T[] {
  const current = intakes.find(i => Boolean(i.currentIntake))
  if (!current) return []
  const previous = intakes
    .filter(i => !i.currentIntake && i.intakeCode < current.intakeCode)
    .sort((a, b) => b.intakeCode - a.intakeCode)[0]
  return previous ? [current, previous] : [current]
}

export function buildIntakeDropdownOptions<T extends Pick<IntakeDropdownItem, 'intakeGuid' | 'intakeCode' | 'description' | 'currentIntake'>>(
  intakes: readonly T[],
): { currentIntake: T | null; previousIntake: T | null; intakeOptions: IntakeSelectOption[] } {
  const selected = selectCurrentAndPreviousIntakes(intakes)
  const currentIntake = selected[0] ?? null
  const previousIntake = selected[1] ?? null
  const intakeOptions = selected.map(i => ({
    value: i.intakeGuid,
    label: `${i.description || `Intake ${i.intakeCode}`}${i.currentIntake ? ' (Current)' : ''}`,
  }))
  return { currentIntake, previousIntake, intakeOptions }
}

function normalizeTimePart(time: string | null | undefined, fallback: string): string {
  const trimmed = time?.trim()
  if (!trimmed) return fallback
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  if (/^\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)) return trimmed
  return fallback
}

function parseBusinessInstantMs(
  examDate: string | null | undefined,
  time: string | null | undefined,
  fallbackTime: string,
): number | null {
  const rawDate = examDate?.trim()
  if (!rawDate) return null
  const ymd = rawDate.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null
  const hms = normalizeTimePart(time, fallbackTime)
  const ms = Date.parse(`${ymd}T${hms}${BUSINESS_TZ_OFFSET}`)
  return Number.isNaN(ms) ? null : ms
}

/**
 * Returns true only when `examDate` is set and the start time in business
 * timezone (EAT, UTC+03:00) has arrived. Null `startTime` counts as midnight.
 */
export function isScheduledExamStarted(
  schedule: Partial<ExamScheduleWindow> | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!schedule?.examDate) return false
  const startMs = parseBusinessInstantMs(schedule.examDate, schedule.startTime, '00:00:00')
  return startMs !== null && nowMs >= startMs
}

/**
 * Returns true when `examDate` is set and the end time in business timezone
 * (EAT, UTC+03:00) has passed. Null `endTime` counts as the end of that day.
 */
export function hasScheduledExamEnded(
  schedule: Partial<ExamScheduleWindow> | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!schedule?.examDate) return false
  const endMs = parseBusinessInstantMs(schedule.examDate, schedule.endTime, '23:59:59.999')
  return endMs !== null && nowMs >= endMs
}
