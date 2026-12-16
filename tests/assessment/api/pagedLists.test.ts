import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/lib/api/client'
import { getAllUeAttendanceStudents, getUeAttendanceStudents } from '@/lib/api/assessment/ueAttendance'
import { getGraduateTranscriptPending } from '@/lib/api/assessment/graduateTranscript'
import { getEvaluatedList, getPendingEvaluations } from '@/lib/api/assessment/iaEvaluation'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
  }
})

describe('Assessment Paged Lists (4 Endpoints)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getAllUeAttendanceStudents loads all pages (pageSize=100) and preserves summary counts', async () => {
    const apiGet = vi.mocked(client.apiGet)
    const page1Items = Array.from({ length: 100 }, (_, i) => ({
      studentGuid: `s-${i + 1}`,
      studentRegNo: `REG-${i + 1}`,
      studentName: `Student ${i + 1}`,
      isPresent: i % 2 === 0,
    }))
    const page2Items = [
      { studentGuid: 's-101', studentRegNo: 'REG-101', studentName: 'Student 101', isPresent: true },
      { studentGuid: 's-102', studentRegNo: 'REG-102', studentName: 'Student 102', isPresent: false },
    ]

    apiGet
      .mockResolvedValueOnce({
        items: page1Items,
        totalCount: 102,
        pageNumber: 1,
        pageSize: 100,
        presentCount: 51,
        absentCount: 51,
      })
      .mockResolvedValueOnce({
        items: page2Items,
        totalCount: 102,
        pageNumber: 2,
        pageSize: 100,
        presentCount: 51,
        absentCount: 51,
      })

    const res = await getAllUeAttendanceStudents('p-1', 'sem-1', 'u-1', 'in-1', 0, 1)

    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(apiGet.mock.calls[0][0]).toContain('page=1')
    expect(apiGet.mock.calls[0][0]).toContain('pageSize=100')
    expect(apiGet.mock.calls[1][0]).toContain('page=2')
    expect(apiGet.mock.calls[1][0]).toContain('pageSize=100')
    expect(res.items).toHaveLength(102)
    expect(res.totalCount).toBe(102)
    expect(res.presentCount).toBe(51)
    expect(res.absentCount).toBe(51)
  })

  it('getUeAttendanceStudents clamps pageSize to 100', async () => {
    const apiGet = vi.mocked(client.apiGet)
    apiGet.mockResolvedValueOnce({
      items: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 100,
      presentCount: 0,
      absentCount: 0,
    })

    await getUeAttendanceStudents('p-1', 'sem-1', 'u-1', 'in-1', 0, 1, undefined, 2, 250)
    expect(apiGet.mock.calls[0][0]).toContain('page=2')
    expect(apiGet.mock.calls[0][0]).toContain('pageSize=100')
  })

  it('getGraduateTranscriptPending sends page and pageSize and returns paged result', async () => {
    const apiGet = vi.mocked(client.apiGet)
    apiGet.mockResolvedValueOnce({
      items: [
        {
          studentGuid: 'sg-1',
          studentNumber: '012221001',
          studentName: 'Alice Smith',
          programGuid: 'p-1',
          programCode: 'BCS',
          programName: 'BSc CS',
        },
      ],
      totalCount: 25,
      pageNumber: 2,
      pageSize: 10,
    })

    const res = await getGraduateTranscriptPending('in-1', 'p-1', 2, 10)
    expect(apiGet.mock.calls[0][0]).toContain('/api/v1/assessment/graduate-transcript/pending?')
    expect(apiGet.mock.calls[0][0]).toContain('academicIntakeGuid=in-1')
    expect(apiGet.mock.calls[0][0]).toContain('programGuid=p-1')
    expect(apiGet.mock.calls[0][0]).toContain('page=2')
    expect(apiGet.mock.calls[0][0]).toContain('pageSize=10')
    expect(res.totalCount).toBe(25)
    expect(res.items).toHaveLength(1)
    expect(res.items[0].studentGuid).toBe('sg-1')
  })

  it('getPendingEvaluations and getEvaluatedList clamp pageSize to max 10 and normalize items', async () => {
    const apiGet = vi.mocked(client.apiGet)
    apiGet
      .mockResolvedValueOnce({
        items: [
          {
            courseworkOrTestGuid: 'cw-1',
            category: 2,
            categoryLabel: 'Course Work 1 (CW1)',
            unitGuid: 'u-1',
            unitCode: 'BCS101',
            unitName: 'Algorithms',
            studyingCount: 40,
            attendedCount: 38,
            evaluatedCount: 10,
            pendingCount: 28,
          },
        ],
        totalCount: 14,
        pageNumber: 2,
        pageSize: 10,
      })
      .mockResolvedValueOnce({
        items: [
          {
            courseworkOrTestGuid: 'cw-2',
            category: 1,
            categoryLabel: 'Test',
            unitGuid: 'u-2',
            unitCode: 'BCS102',
            unitName: 'Databases',
            studyingCount: 30,
            attendedCount: 30,
            evaluatedCount: 30,
            pendingCount: 0,
          },
        ],
        totalCount: 12,
        pageNumber: 1,
        pageSize: 10,
      })

    const pendingRes = await getPendingEvaluations('in-1', 2, 50)
    expect(apiGet.mock.calls[0][0]).toContain('/api/v1/assessment/internal-assessment-evaluations/pending?')
    expect(apiGet.mock.calls[0][0]).toContain('page=2')
    expect(apiGet.mock.calls[0][0]).toContain('pageSize=10')
    expect(pendingRes.totalCount).toBe(14)
    expect(pendingRes.items[0].courseworkOrTestGuid).toBe('cw-1')

    const evalRes = await getEvaluatedList('in-1', 1, 25)
    expect(apiGet.mock.calls[1][0]).toContain('/api/v1/assessment/internal-assessment-evaluations/evaluated?')
    expect(apiGet.mock.calls[1][0]).toContain('page=1')
    expect(apiGet.mock.calls[1][0]).toContain('pageSize=10')
    expect(evalRes.totalCount).toBe(12)
    expect(evalRes.items[0].courseworkOrTestGuid).toBe('cw-2')
  })
})
