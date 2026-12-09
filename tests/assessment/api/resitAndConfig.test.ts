import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/lib/api/client'
import { appendGuidParam, isNonEmptyGuid } from '@/lib/api/assessment/queryParams'
import {
  applyServerErrors,
  countMarkRows,
  getResitUeExams,
  parseSheet,
  validateRows,
} from '@/lib/api/assessment/resitUeMarkImport'
import { getResitMarkUpdateCourseUnits, pushResitMarkUpdate } from '@/lib/api/assessment/resitMarkUpdates'
import { getResitConfigs, getResitConfigsDropdown } from '@/lib/api/assessment/resitConfig'
import { deleteResitTheory } from '@/lib/api/assessment/resitQuestionPrint'
import { getExamScheduleReportPreview } from '@/lib/api/assessment/examScheduleReport'
import { getIaEvaluationReportPreview } from '@/lib/api/assessment/iaEvaluationReport'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiPost: vi.fn(),
    apiDeleteWithMessage: vi.fn(),
  }
})

describe('Group 6, 7 & 8 — Resit, Query Params & Assessment Reports', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('filters blank and all-zero GUIDs in appendGuidParam', () => {
    expect(isNonEmptyGuid('00000000-0000-0000-0000-000000000000')).toBe(false)
    expect(isNonEmptyGuid('11111111-1111-1111-1111-111111111111')).toBe(true)

    const p = new URLSearchParams()
    appendGuidParam(p, 'a', '')
    appendGuidParam(p, 'b', '00000000-0000-0000-0000-000000000000')
    appendGuidParam(p, 'c', '11111111-1111-1111-1111-111111111111')
    expect(p.toString()).toBe('c=11111111-1111-1111-1111-111111111111')
  })

  it('counts Resit UE mark row statuses accurately', () => {
    const summary = countMarkRows([
      { status: 1 } as never,
      { status: 2 } as never,
      { status: 2 } as never,
      { status: 3 } as never,
    ])
    expect(summary).toEqual({
      studentCount: 4,
      pendingCount: 1,
      enteredCount: 2,
      pushedCount: 1,
    })
  })

  it('parses, validates, and maps server errors for Resit UE Mark Import sheets', () => {
    const cols = [{ key: 'sectionAMark', header: 'SECTION A', label: 'Section A', maxMark: 20 }]
    const parsed = parseSheet(
      {
        name: 'Sheet1',
        rows: [
          ['SL.NO', 'STUDENT NUM', 'SECTION A'],
          ['1', 'ST001', '18'],
          ['2', 'ST002', '25'],
          ['3', 'ST001', '10'],
        ],
      },
      cols,
    )
    expect(parsed.fileErrors).toEqual([])
    expect(parsed.rows).toHaveLength(3)

    const validated = validateRows(parsed.rows, cols, [
      { studentNum: 'ST001', studentName: 'Alice', matchingCode: 'M1', imported: false },
      { studentNum: 'ST002', studentName: 'Bob', matchingCode: 'M2', imported: false },
    ])
    expect(validated[0].errors['SECTION A']).toBeUndefined()
    expect(validated[0].errors.STUDENTNUM?.[0]).toContain('Appears more than once')
    expect(validated[1].errors['SECTION A']).toContain('Cannot be more than 20.')
    expect(validated[2].errors.STUDENTNUM?.[0]).toContain('Appears more than once')

    const applied = applyServerErrors(validated, ['Row 1 · SECTIONA: Locked', 'General error'])
    expect(applied.unmatched).toEqual(['General error'])
  })

  it('handles Resit null fallbacks, confirm-before-delete, and mark update guards', async () => {
    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    const exams = await getResitUeExams({ page: 1, pageSize: 10 })
    expect(exams.resit).toBeNull()
    expect(exams.exams.items).toEqual([])

    expect(await getResitMarkUpdateCourseUnits('', 'rc-1')).toEqual([])

    vi.mocked(client.apiPost).mockResolvedValueOnce({ message: 'Pushed' })
    await pushResitMarkUpdate('app-1')
    expect(vi.mocked(client.apiPost)).toHaveBeenCalledWith(
      '/api/v1/assessment/resit-mark-updates/app-1/push',
      {},
    )

    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect(await getResitConfigsDropdown()).toEqual([])

    vi.mocked(client.apiGet).mockResolvedValueOnce(null)
    expect((await getResitConfigs(1, 10)).items).toEqual([])

    vi.mocked(client.apiDeleteWithMessage).mockResolvedValueOnce({
      data: false,
      message: 'You are about to delete the resit QP set. Do you want to continue?',
    })
    const confirmStep = await deleteResitTheory({
      programGuid: 'p-1',
      semesterGuid: 's-1',
      courseUnitGuid: 'c-1',
      academicIntakeGuid: 'i-1',
      confirm: false,
    })
    expect(confirmStep.data).toBe(false)
    expect(vi.mocked(client.apiDeleteWithMessage).mock.calls[0][0]).toContain('confirm=false')
  })

  it('sends includeSummary=false on pages > 1 for Exam Schedule and IA Evaluation reports', async () => {
    vi.mocked(client.apiGet).mockResolvedValue({ items: [], totalCount: 0, pageNumber: 2, pageSize: 15 })
    await getExamScheduleReportPreview({}, 2, 15)
    expect(vi.mocked(client.apiGet).mock.calls[0][0]).toContain('includeSummary=false')

    await getIaEvaluationReportPreview({ intakeGuid: 'in-1' }, 2, 15)
    expect(vi.mocked(client.apiGet).mock.calls[1][0]).toContain('includeSummary=false')
  })
})
