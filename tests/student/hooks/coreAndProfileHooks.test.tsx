// Student Core & Profile Hooks: useStudents, useStudentSearch,
// useAcademicRecord, useStudentStatement, useIdCards.
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/student/student', async o => ({
  ...(await o<typeof import('@/lib/api/student/student')>()),
  getStudents: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })),
  getStudentsFilter: vi.fn(async () => ({ students: { items: [], totalCount: 0, pageNumber: 1, pageSize: 10 }, programs: [], semesters: [], semCodes: [], batches: [], joinedIntakes: [] })),
  getStudentByGuid: vi.fn(async () => ({ studentGuid: 's1' })),
  getStudentTimeline: vi.fn(async () => ({ joinedDate: null, joinedIntake: null, events: [] })),
  updateStudentPhoto: vi.fn(async () => null),
}))
vi.mock('@/lib/api/student/studentSearch', async o => ({
  ...(await o<typeof import('@/lib/api/student/studentSearch')>()),
  searchStudentsAdvanced: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 8 })),
}))
vi.mock('@/lib/api/student/academicRecord', async o => ({
  ...(await o<typeof import('@/lib/api/student/academicRecord')>()),
  getCreditAccumulation: vi.fn(async () => ({ totalCredit: 120, earnedCredit: 60, creditPercentage: 50 })),
  getProgramUnits: vi.fn(async () => ({ studentName: 'A', studentRegNo: '1', programGroupName: 'BIT', totalProgramCredit: 120, autoExpandSemesterIndex: -1, semesters: [] })),
}))
vi.mock('@/lib/api/student/studentStatement', async o => ({
  ...(await o<typeof import('@/lib/api/student/studentStatement')>()),
  searchStudentStatement: vi.fn(async () => ({ items: [], totalCount: 0, page: 1, pageSize: 15 })),
  getStudentStatement: vi.fn(async () => ({ header: {}, paymentHistory: [], outstandingItems: [] })),
  getStudentFeeSummary: vi.fn(async () => ({ totalAmountPaidUgx: 0, totalAmountPaidUsd: 0, toBePaidUgx: 0, toBePaidUsd: 0 })),
}))
vi.mock('@/lib/api/student/idCards', async o => ({
  ...(await o<typeof import('@/lib/api/student/idCards')>()),
  getIdCardDetails: vi.fn(async () => null),
  issueOrRenewIdCard: vi.fn(async () => ({})),
  updateIdCardDates: vi.fn(async () => ({})),
  scanIdCardQr: vi.fn(async () => null),
}))

import * as academicApi from '@/lib/api/student/academicRecord'
import * as idCardApi from '@/lib/api/student/idCards'
import * as studentApi from '@/lib/api/student/student'
import * as searchApi from '@/lib/api/student/studentSearch'
import * as statementApi from '@/lib/api/student/studentStatement'
import { useCreditAccumulation, useProgramUnits } from '@/hooks/student/useAcademicRecord'
import { useIdCard, useIssueOrRenewIdCard, useScanIdCardQr, useUpdateIdCardDates } from '@/hooks/student/useIdCards'
import { useStudent, useStudents, useStudentsByGuids, useStudentsFilter, useStudentsFilterMulti, useStudentsInfinite, useStudentTimeline, useUpdateStudentPhoto } from '@/hooks/student/useStudents'
import { useStudentSearchAdvanced, useStudentSearchAdvancedInfinite } from '@/hooks/student/useStudentSearch'
import { useStudentFeeSummary, useStudentStatement, useStudentStatementSearch } from '@/hooks/student/useStudentStatement'

let client: ReturnType<typeof makeQueryClient>
let invalidated: unknown[][]

beforeEach(() => {
  vi.clearAllMocks()
  client = makeQueryClient()
  invalidated = []
  vi.spyOn(client, 'invalidateQueries').mockImplementation(async (f?: { queryKey?: readonly unknown[] }) => {
    invalidated.push([...(f?.queryKey ?? [])])
  })
})

const wrapper = () => withQueryClient(client)
const hook = <T,>(fn: () => T) => renderHook(fn, { wrapper: wrapper() })
const settle = () => act(() => new Promise(r => setTimeout(r, 0)))

describe('useStudents.ts', () => {
  it('gates useStudent, useStudentTimeline, useStudentsFilter, and useStudentsInfinite properly', async () => {
    hook(() => useStudent(null, true))
    hook(() => useStudent('s1', false))
    hook(() => useStudentTimeline(null))
    hook(() => useStudentsFilter(1, 10, {}, false))
    hook(() => useStudentsInfinite('   ', 15, true))
    await settle()
    expect(studentApi.getStudentByGuid).not.toHaveBeenCalled()
    expect(studentApi.getStudentTimeline).not.toHaveBeenCalled()
    expect(studentApi.getStudentsFilter).not.toHaveBeenCalled()
    expect(studentApi.getStudents).not.toHaveBeenCalled()

    hook(() => useStudents(1, 10, { searchTerm: 'Aisha' }))
    hook(() => useStudent('s1', true))
    hook(() => useStudentTimeline('s1'))
    hook(() => useStudentsFilter(2, 10, { programGuid: 'p1' }, true))
    hook(() => useStudentsInfinite('011', 15, true))

    await waitFor(() => {
      expect(studentApi.getStudents).toHaveBeenCalledWith(1, 10, { searchTerm: 'Aisha' })
      expect(studentApi.getStudentByGuid).toHaveBeenCalledWith('s1')
      expect(studentApi.getStudentTimeline).toHaveBeenCalledWith('s1')
      expect(studentApi.getStudentsFilter).toHaveBeenCalledWith(2, 10, { programGuid: 'p1' })
      expect(studentApi.getStudents).toHaveBeenCalledWith(1, 15, { searchTerm: '011' })
    })
  })

  it('merges multi-combination queries sorted by name and stops loading on sub-query errors', async () => {
    const emptyOpts = { programs: [], semesters: [], semCodes: [], batches: [], joinedIntakes: [] }
    vi.mocked(studentApi.getStudentsFilter)
      .mockResolvedValueOnce({
        ...emptyOpts,
        students: { items: [{ studentGuid: 's2', studentName: 'Zara', studentNum: '2', studentRegNo: '02', programName: 'P', semesterName: 'S1', batchCode: 'B1' }], totalCount: 1, pageNumber: 1, pageSize: 50 },
      })
      .mockResolvedValueOnce({
        ...emptyOpts,
        students: { items: [{ studentGuid: 's1', studentName: 'Aisha', studentNum: '1', studentRegNo: '01', programName: 'P', semesterName: 'S1', batchCode: 'B1' }], totalCount: 1, pageNumber: 1, pageSize: 50 },
      })

    const { result } = hook(() => useStudentsFilterMulti([{ programGuid: 'p1' }, { programGuid: 'p2' }], 1, 10, true))
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.totalCount).toBe(2)
    expect(result.current.items.map(s => s.studentName)).toEqual(['Aisha', 'Zara'])
    expect(studentApi.getStudentsFilter).toHaveBeenNthCalledWith(1, 1, 50, { programGuid: 'p1' })

    vi.mocked(studentApi.getStudentsFilter).mockRejectedValueOnce(new Error('403'))
    const errHook = hook(() => useStudentsFilterMulti([{ programGuid: 'p3' }], 1, 10, true))
    await waitFor(() => expect(errHook.result.current.isError).toBe(true))
    expect(errHook.result.current.isLoading).toBe(false)
  })

  it('useUpdateStudentPhoto invalidates both student-detail and id-card caches, and useStudentsByGuids deduplicates', async () => {
    const { result } = hook(() => useUpdateStudentPhoto('s1'))
    await act(async () => { await result.current.mutateAsync(new File(['img'], 'a.png')) })
    expect(invalidated).toEqual(expect.arrayContaining([['student-detail', 's1'], ['id-card', 's1']]))

    vi.mocked(studentApi.getStudentByGuid).mockResolvedValue({ studentGuid: 'g1' } as never)
    const byGuids = hook(() => useStudentsByGuids(['g1', '', 'g1'], true))
    await waitFor(() => expect(byGuids.result.current.byGuid.size).toBe(1))
    expect(studentApi.getStudentByGuid).toHaveBeenCalledTimes(1)
  })
})

describe('useStudentSearch, useAcademicRecord, useStudentStatement & useIdCards', () => {
  it('routes advanced search, infinite pagination, academic record sources, and statement scope keys', async () => {
    hook(() => useStudentSearchAdvanced({ studentName: 'Okello' }, false))
    hook(() => useCreditAccumulation(null, 'profile'))
    hook(() => useProgramUnits(null, 'dropout-rejoin'))
    hook(() => useStudentStatement(null, 'statement'))
    await settle()
    expect(searchApi.searchStudentsAdvanced).not.toHaveBeenCalled()
    expect(academicApi.getCreditAccumulation).not.toHaveBeenCalled()
    expect(statementApi.getStudentStatement).not.toHaveBeenCalled()

    vi.mocked(searchApi.searchStudentsAdvanced).mockResolvedValueOnce({ items: [{ studentGuid: 's1' }] as never, totalCount: 3, pageNumber: 1, pageSize: 1 })
    const inf = hook(() => useStudentSearchAdvancedInfinite({ campusGuid: 'c1' }, 1))
    await waitFor(() => expect(inf.result.current.hasNextPage).toBe(true))

    hook(() => useCreditAccumulation('s1', 'profile'))
    hook(() => useProgramUnits('s1', 'dropout-rejoin'))
    hook(() => useStudentStatement('s1', 'dropout-rejoin'))
    hook(() => useStudentFeeSummary('s1', 'dropout-rejoin'))
    hook(() => useStudentStatementSearch('  aisha@x.com ', true))

    await waitFor(() => {
      expect(academicApi.getCreditAccumulation).toHaveBeenCalledWith('s1', 'profile')
      expect(academicApi.getProgramUnits).toHaveBeenCalledWith('s1', 'dropout-rejoin')
      expect(statementApi.getStudentStatement).toHaveBeenCalledWith('s1', 'dropout-rejoin')
      expect(statementApi.getStudentFeeSummary).toHaveBeenCalledWith('s1', 'dropout-rejoin')
      expect(statementApi.searchStudentStatement).toHaveBeenCalledWith({ email: 'aisha@x.com' }, 1, 15)
    })
  })

  it('useScanIdCardQr asks the server only when called', async () => {
    const { result } = hook(() => useScanIdCardQr())
    await settle()
    expect(idCardApi.scanIdCardQr).not.toHaveBeenCalled()
    await act(async () => { await result.current.mutateAsync('s1') })
    expect(idCardApi.scanIdCardQr).toHaveBeenCalledWith('s1')
  })

  it('useIdCard gates on enabled + guid and invalidates matching student id-card on issue or date update', async () => {
    hook(() => useIdCard('s1', false))
    await settle()
    expect(idCardApi.getIdCardDetails).not.toHaveBeenCalled()

    hook(() => useIdCard('s1', true))
    await waitFor(() => expect(idCardApi.getIdCardDetails).toHaveBeenCalledWith('s1'))

    const issue = hook(() => useIssueOrRenewIdCard())
    await act(async () => { await issue.result.current.mutateAsync({ studentGuid: 's1', isRenewal: false }) })
    expect(invalidated).toContainEqual(['id-card', 's1'])

    invalidated.length = 0
    const dates = hook(() => useUpdateIdCardDates('s1'))
    await act(async () => { await dates.result.current.mutateAsync({ cardIssueId: 'c1', payload: { joiningDate: '2026-01-01', expiryDate: '2027-01-01' } }) })
    expect(invalidated).toContainEqual(['id-card', 's1'])
  })
})
