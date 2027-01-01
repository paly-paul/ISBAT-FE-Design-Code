import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/lib/api/client'
import {
  getCriterionSummary,
  isStudentExamOver,
  matchesMissingFilter,
  resolveHallTicketPermissions,
  rowShowsGuildAndNche,
  studentInitials,
} from '@/app/assessment/hall-ticket/_components/hallTicketShared'
import { resolveUePrintPermissions } from '@/hooks/assessment/useUePrintPermissions'
import { getHallTicketScopeStudents, issueHallTicket } from '@/lib/api/assessment/hallTicketIssue'
import { getScheduledUeUnits, getScheduledUeVerifyUnits, hasTheoryMarks, normalizeUeLayout, ueColumnsFor } from '@/lib/api/assessment/ueMarks'
import { mapSaveErrors } from '@/lib/api/assessment/examMarkImport'
import { getGenerateResultStatus } from '@/lib/api/assessment/generateResult'
import { searchModerationStudents, updateModeration } from '@/lib/api/assessment/moderation'
import { recordGownCollection, searchGownCollection } from '@/lib/api/assessment/gownCollection'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiPost: vi.fn(),
    apiPostWithMessage: vi.fn(),
    apiPut: vi.fn(),
  }
})

describe('Group 4 — University Exam (Utilities, Permissions & APIs)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('computes hall ticket initials, exam-over flag, Guild/NCHE visibility, and criterion pills', () => {
    expect(studentInitials('John Doe')).toBe('JD')
    expect(studentInitials('')).toBe('?')

    const notIssued = {
      studentGuid: 's1',
      studentName: 'Jane Doe',
      studentRegNo: 'REG1',
      programName: 'BSc IT',
      semCode: 'SEM1',
      batchCode: 'B1',
      status: 'NotIssued' as const,
      eligibility: 'NotEligible' as const,
      blockedByExamOver: false,
      criteria: {
        fee: 'NotCleared' as const,
        coursework: 'Cleared' as const,
        classTest: 'Cleared' as const,
        guild: 'NotApplicable' as const,
        nche: 'NotApplicable' as const,
      },
      reasons: [{ code: 'FEE_NOT_CLEARED', message: 'Fee pending' }],
    }

    expect(isStudentExamOver(notIssued)).toBe(false)
    expect(rowShowsGuildAndNche(notIssued)).toBe(false)
    const summary = getCriterionSummary(notIssued)
    expect(summary.isIssued).toBe(false)
    expect(summary.passedCount).toBe(2)
    expect(summary.applicableCount).toBe(3)
    expect(matchesMissingFilter(notIssued, 'FEE')).toBe(true)
    expect(matchesMissingFilter(notIssued, 'COURSEWORK')).toBe(false)
  })

  it('resolves strict Hall Ticket and UE Print permissions without loose fallbacks', () => {
    const ht = resolveHallTicketPermissions({ get: true }, { get: true, print: true })
    expect(ht.canView).toBe(true)
    expect(ht.canPrintOne).toBe(true)
    expect(ht.canIssue).toBe(false)

    const uePrint = resolveUePrintPermissions(
      { get: true },
      { 'assessment.uetheoryqpprint.get': true, 'assessment.uetheoryqpprint.getanswerkey': true },
      'uetheoryqpprint',
    )
    expect(uePrint.canGet).toBe(true)
    expect(uePrint.canGetAnswerKey).toBe(true)
    expect(uePrint.canDelete).toBe(false)
  })

  it('detects alreadyIssued on issueHallTicket and falls back null scope students to []', async () => {
    vi.mocked(client.apiPostWithMessage).mockResolvedValueOnce({
      data: true,
      message: 'Hall ticket already issued for this student.',
    })
    const res = await issueHallTicket({ studentGuid: 's1', intakeGuid: 'in-1', term: 1 })
    expect(res.alreadyIssued).toBe(true)

    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect(await getHallTicketScopeStudents({ intakeGuid: 'in-1' })).toEqual([])
  })

  it('normalizes UE layouts, checks theory section marks, and derives layout columns', () => {
    expect(normalizeUeLayout(0)).toBe('Theory')
    expect(normalizeUeLayout(1)).toBe('Practical')
    expect(normalizeUeLayout(2)).toBe('Project')

    expect(hasTheoryMarks({ sectionAMax: 0, sectionBMax: null, sectionCMax: 0 })).toBe(false)
    expect(hasTheoryMarks({ sectionAMax: 20, sectionBMax: 30, sectionCMax: 20 })).toBe(true)

    const theoryCols = ueColumnsFor('Theory', {
      sectionAMax: 20,
      sectionBMax: null,
      sectionCMax: 40,
      recordMax: null,
      codingMax: null,
      outputMax: null,
      vivaMax: null,
      synopsisMax: null,
      reviewMax: null,
      methodologyMax: null,
      analysisMax: null,
    })
    expect(theoryCols.map(c => c.field)).toEqual(['sectionAMark', 'sectionCMark'])
  })

  it('maps Exam Mark Import 400 row errors cleanly and separates unmatched messages', () => {
    const mapped = mapSaveErrors([
      'Row 3 · IATOTAL: Exceeds IA max',
      'Row 3 · UETOTAL: Must be non-negative',
      'General sheet mismatch',
    ])
    expect(mapped.bySlNo.get('3')).toHaveLength(2)
    expect(mapped.unmatched).toEqual(['General sheet mismatch'])
  })
})

describe('Group 5 — Results & Graduation (APIs & Guards)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns safe empty result tree when getGenerateResultStatus returns null', async () => {
    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    const tree = await getGenerateResultStatus({ intakeGuid: 'in-1' })
    expect(tree.programs).toEqual([])
    expect(tree.summary.totalBatches).toBe(0)
  })

  it('guards empty moderation search and rejects missing GUIDs on updateModeration', async () => {
    expect(await searchModerationStudents('')).toEqual([])
    await expect(updateModeration('', 'er-1', { iaMod: 2, ueMod: 0 })).rejects.toThrow()

    vi.mocked(client.apiPut).mockResolvedValueOnce({ iaMod: 2, ueMod: 3 })
    await updateModeration('st-1', 'er-1', { iaMod: 2, ueMod: 3 })
    expect(vi.mocked(client.apiPut)).toHaveBeenCalledWith(
      '/api/v1/assessment/exam-results/students/st-1/er-1/moderation',
      { iaMod: 2, ueMod: 3 },
    )
  })

  it('handles Gown Collection search null fallback and collect POST', async () => {
    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect(await searchGownCollection('2024')).toEqual([])

    vi.mocked(client.apiPost).mockResolvedValueOnce(true)
    expect(await recordGownCollection('st-1')).toBe(true)
    expect(vi.mocked(client.apiPost)).toHaveBeenCalledWith(
      '/api/v1/assessment/gown-collection/st-1/collect',
      {},
    )
  })

  it('calls ue-mark-verify/scheduled-units for verify and ue-detailed-marks/scheduled-units for entry, guarding empty intakeGuid', async () => {
    expect(await getScheduledUeVerifyUnits('')).toEqual([])
    expect(await getScheduledUeUnits('')).toEqual([])
    expect(vi.mocked(client.apiGet)).not.toHaveBeenCalled()

    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect(await getScheduledUeVerifyUnits('int-20262')).toEqual([])
    expect(vi.mocked(client.apiGet)).toHaveBeenCalledWith(
      '/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20262',
    )

    vi.mocked(client.apiGet).mockResolvedValueOnce([])
    expect(await getScheduledUeUnits('int-20262')).toEqual([])
    expect(vi.mocked(client.apiGet)).toHaveBeenLastCalledWith(
      '/api/v1/assessment/ue-detailed-marks/scheduled-units?intakeGuid=int-20262',
    )
  })
})
