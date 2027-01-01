import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/lib/api/client'
import {
  buildIntakeDropdownOptions,
  hasScheduledExamEnded,
  isScheduledExamStarted,
  selectCurrentAndPreviousIntakes,
} from '@/lib/assessment/scheduledUnits'
import { getUeAttendanceScheduledUnits } from '@/lib/api/assessment/ueAttendance'
import { getUeMaterialPrintScheduledUnits } from '@/lib/api/assessment/ueMaterialPrint'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
  }
})

describe('scheduledUnits shared helpers & scheduled-units fetchers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('selects Current first and highest-lower Previous intake, returning [] when none is current', () => {
    const sample = [
      { intakeGuid: 'adm', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
      { intakeGuid: 'cur', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
      { intakeGuid: 'prev', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
      { intakeGuid: 'old', intakeCode: 20252, description: 'Fall 2025', currentIntake: false, currentAdmissionIntake: false },
    ]

    const { currentIntake, intakeOptions } = buildIntakeDropdownOptions(sample)
    expect(currentIntake?.intakeGuid).toBe('cur')
    expect(intakeOptions).toEqual([
      { value: 'cur', label: 'Fall 2026 (Current)' },
      { value: 'prev', label: 'Spring 2026' },
    ])

    // Without currentIntake: true -> completely empty (never falls back to currentAdmissionIntake)
    expect(selectCurrentAndPreviousIntakes(sample.filter(i => !i.currentIntake))).toEqual([])
  })

  it('evaluates start/end times in business timezone (+03:00 EAT) with null defaults', () => {
    // null examDate -> never started and never ended
    expect(isScheduledExamStarted({ examDate: null, startTime: '09:00:00', endTime: '12:00:00' })).toBe(false)
    expect(hasScheduledExamEnded({ examDate: null, startTime: '09:00:00', endTime: '12:00:00' })).toBe(false)

    // null startTime counts as midnight (+03:00), null endTime counts as end of day (+03:00)
    const nullTimes = { examDate: '2026-12-07T00:00:00', startTime: null, endTime: null }
    expect(isScheduledExamStarted(nullTimes, Date.parse('2026-12-06T23:59:59+03:00'))).toBe(false)
    expect(isScheduledExamStarted(nullTimes, Date.parse('2026-12-07T00:00:00+03:00'))).toBe(true)
    expect(hasScheduledExamEnded(nullTimes, Date.parse('2026-12-07T23:59:00+03:00'))).toBe(false)
    expect(hasScheduledExamEnded(nullTimes, Date.parse('2026-12-08T00:00:00+03:00'))).toBe(true)

    // explicit startTime & endTime
    const explicit = { examDate: '2026-12-07T00:00:00', startTime: '10:00:00', endTime: '13:00:00' }
    expect(isScheduledExamStarted(explicit, Date.parse('2026-12-07T09:59:59+03:00'))).toBe(false)
    expect(isScheduledExamStarted(explicit, Date.parse('2026-12-07T10:00:00+03:00'))).toBe(true)
    expect(hasScheduledExamEnded(explicit, Date.parse('2026-12-07T12:59:59+03:00'))).toBe(false)
    expect(hasScheduledExamEnded(explicit, Date.parse('2026-12-07T13:00:01+03:00'))).toBe(true)
  })

  it('calls ue-attendance and ue-material-print scheduled-units endpoints and guards empty intakeGuid', async () => {
    expect(await getUeAttendanceScheduledUnits('')).toEqual([])
    expect(await getUeMaterialPrintScheduledUnits('')).toEqual([])
    expect(vi.mocked(client.apiGet)).not.toHaveBeenCalled()

    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect(await getUeAttendanceScheduledUnits('int-1')).toEqual([])
    expect(vi.mocked(client.apiGet)).toHaveBeenCalledWith(
      '/api/v1/assessment/ue-attendance/scheduled-units?intakeGuid=int-1',
    )

    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect(await getUeMaterialPrintScheduledUnits('int-1')).toEqual([])
    expect(vi.mocked(client.apiGet)).toHaveBeenLastCalledWith(
      '/api/v1/assessment/ue-material-print/scheduled-units?intakeGuid=int-1',
    )
  })
})
