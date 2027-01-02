// Student Master, part 4: the list and filter hooks not covered in
// coreAndProfileHooks.test.tsx, plus the semester lookup's own request.
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/student/student', async o => ({
  ...(await o<typeof import('@/lib/api/student/student')>()),
  getStudents: vi.fn(), getStudentsFilter: vi.fn(),
}))
vi.mock('@/lib/api/academic/semester', async o => ({ ...(await o<typeof import('@/lib/api/academic/semester')>()), getSemestersBySemCode: vi.fn() }))
vi.mock('@/lib/api/academic/batch', async o => ({ ...(await o<typeof import('@/lib/api/academic/batch')>()), getBatchDropdown: vi.fn() }))

import { getStudents, getStudentsFilter } from '@/lib/api/student/student'
import { getSemestersBySemCode } from '@/lib/api/academic/semester'
import { getBatchDropdown } from '@/lib/api/academic/batch'
import { useStudentsFilterMulti, useStudentsInfinite } from '@/hooks/student/useStudents'
import { useSemesterCodeGroups } from '@/hooks/academic/useSemesters'
import { useBatchesForIntakes } from '@/hooks/academic/useBatches'

const filter = vi.mocked(getStudentsFilter)
const bySemCode = vi.mocked(getSemestersBySemCode)
const page = (names: string[], totalCount = names.length) => ({
  students: { items: names.map(n => ({ studentGuid: n, studentName: n })), totalCount, pageNumber: 1, pageSize: 50 },
  programs: [], semesters: [], semCodes: [], batches: [], joinedIntakes: [],
}) as never

beforeEach(() => { for (const m of [filter, bySemCode, vi.mocked(getStudents), vi.mocked(getBatchDropdown)]) m.mockReset() })

describe('useStudentsFilterMulti', () => {
  const combos = [{ programGuid: 'p1' }, { programGuid: 'p2' }]

  it('cuts the joined list to the page, and pages 1 to 5 share the same requests', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `S${String(i).padStart(2, '0')}`)
    filter.mockImplementation(async (_p, _s, f) => page(names.filter((_n, i) => i % 2 === (f.programGuid === 'p1' ? 0 : 1))))
    const { result, rerender } = renderHook(({ n }) => useStudentsFilterMulti(combos, n, 10, true), { wrapper: withQueryClient(), initialProps: { n: 1 } })
    await waitFor(() => expect(result.current.items.map(s => s.studentName)).toEqual(names.slice(0, 10)))
    expect(result.current.totalCount).toBe(12)
    rerender({ n: 2 })
    expect(result.current.items.map(s => s.studentName)).toEqual(names.slice(10))
    rerender({ n: 5 })
    expect(filter).toHaveBeenCalledTimes(2)
    rerender({ n: 6 })
    await waitFor(() => expect(filter).toHaveBeenCalledTimes(4))
    expect(filter).toHaveBeenLastCalledWith(1, 100, { programGuid: 'p2' })
  })

  it('Retry sends only the failed request again', async () => {
    filter.mockResolvedValueOnce(page(['A'])).mockRejectedValueOnce(new Error('Timed out')).mockResolvedValueOnce(page(['B']))
    const { result } = renderHook(() => useStudentsFilterMulti(combos, 1, 10, true), { wrapper: withQueryClient() })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toEqual(new Error('Timed out'))
    act(() => result.current.refetch())
    await waitFor(() => expect(result.current.items.map(s => s.studentName)).toEqual(['A', 'B']))
    expect(filter).toHaveBeenCalledTimes(3)
    expect(filter).toHaveBeenLastCalledWith(1, 50, { programGuid: 'p2' })
  })
})

describe('useStudentsInfinite', () => {
  it('offers the next page until every match is loaded', async () => {
    vi.mocked(getStudents).mockImplementation(async p => ({ items: [{ studentGuid: `s${p}` }], totalCount: 2, pageNumber: p, pageSize: 1 }) as never)
    const { result } = renderHook(() => useStudentsInfinite('ka', 1), { wrapper: withQueryClient() })
    await waitFor(() => expect(result.current.hasNextPage).toBe(true))
    await act(async () => { await result.current.fetchNextPage() })
    await waitFor(() => expect(result.current.hasNextPage).toBe(false))
    expect(getStudents).toHaveBeenLastCalledWith(2, 1, { searchTerm: 'ka' })
  })
})

describe('useSemesterCodeGroups', () => {
  it('gives one option per code, leaves out codes with no semesters, and loads nothing while switched off', async () => {
    renderHook(() => useSemesterCodeGroups(false), { wrapper: withQueryClient() })
    expect(bySemCode).not.toHaveBeenCalled()
    bySemCode.mockImplementation(async c => (c === '1' ? [{ semesterGuid: 'a', semName: ' Year One ' }, { semesterGuid: 'b', semName: 'Other' }] : c === '3' ? [{ semesterGuid: 'c', semName: '' }] : []) as never)
    const { result } = renderHook(() => useSemesterCodeGroups(), { wrapper: withQueryClient() })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.groups.map(g => [g.semCode, g.semName, g.semesters.length])).toEqual([['1', 'Year One', 2], ['3', 'Semester 3', 1]])
    expect(result.current.failedCodes).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('reports the codes that failed, and Retry sends only those again', async () => {
    let down = true
    bySemCode.mockImplementation(async c => { if (c === '2' && down) throw new Error('Service is down'); return [{ semesterGuid: c, semName: c }] as never })
    const { result } = renderHook(() => useSemesterCodeGroups(), { wrapper: withQueryClient() })
    await waitFor(() => expect(result.current.failedCodes).toEqual(['2']))
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.error).toEqual(new Error('Service is down'))
    down = false
    bySemCode.mockClear()
    act(() => result.current.refetch())
    await waitFor(() => expect(result.current.failedCodes).toEqual([]))
    await waitFor(() => expect(result.current.groups).toHaveLength(10))
    expect(bySemCode.mock.calls).toEqual([['2']])
  })
})

describe('useBatchesForIntakes', () => {
  it('sends one request per intake, joined and sorted by code', async () => {
    vi.mocked(getBatchDropdown).mockImplementation(async (_a, _b, intake) => (intake === 'in1' ? [{ batchGuid: 'b2', batchCode: 'Z' }, { batchGuid: 'b1', batchCode: 'A' }] : [{ batchGuid: 'b1', batchCode: 'A' }]) as never)
    const { result } = renderHook(() => useBatchesForIntakes(['in2', 'in1', 'in1']), { wrapper: withQueryClient() })
    await waitFor(() => expect(result.current.batches.map(b => b.batchCode)).toEqual(['A', 'Z']))
    expect(getBatchDropdown).toHaveBeenCalledTimes(2)
  })
  it('with programmes picked, asks per intake and programme', async () => {
    vi.mocked(getBatchDropdown).mockReset().mockResolvedValue([])
    renderHook(() => useBatchesForIntakes(['in1'], true, ['p2', 'p1']), { wrapper: withQueryClient() })
    await waitFor(() => expect(vi.mocked(getBatchDropdown).mock.calls).toEqual([['p1', undefined, 'in1'], ['p2', undefined, 'in1']]))
  })
})
