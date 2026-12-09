// Finance General: part 4 "Data loading (Custom hooks)" for the
// Finance Dashboard and Student Statement (docs/finance-unit-tests/1-general/).
// The API layer is mocked; these tests check what each hook asks for, when it
// may run and how often it refreshes on its own.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { keepPreviousData, type QueryClient } from '@tanstack/react-query'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/finance/dashboard', async o => ({
  ...(await o<typeof import('@/lib/api/finance/dashboard')>()),
  getDashboardSummary: vi.fn(async () => ({})),
  getDashboardRecentPayments: vi.fn(async () => ({ items: [] })),
  getDashboardOutstanding: vi.fn(async () => ({})),
  getDashboardCollectionByFeeType: vi.fn(async () => ({})),
  getDashboardAttention: vi.fn(async () => ({})),
  getDashboardCollections: vi.fn(async () => ({})),
  getDashboardDiscounts: vi.fn(async () => ({})),
  getDashboardClearedStudents: vi.fn(async () => ({})),
  getDashboardBlockedStudents: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/student/studentStatement', async o => ({
  ...(await o<typeof import('@/lib/api/student/studentStatement')>()),
  searchStudentStatement: vi.fn(async () => ({ items: [], totalCount: 0, page: 1, pageSize: 15 })),
  getStudentStatement: vi.fn(async () => ({})),
  getStudentFeeSummary: vi.fn(async () => ({})),
}))

import * as api from '@/lib/api/finance/dashboard'
import * as stmtApi from '@/lib/api/student/studentStatement'
import {
  useDashboardAttention,
  useDashboardBlockedStudents,
  useDashboardClearedStudents,
  useDashboardCollectionByFeeType,
  useDashboardCollections,
  useDashboardDiscounts,
  useDashboardOutstanding,
  useDashboardRecentPayments,
  useDashboardSummary,
} from '@/hooks/finance/useFinanceDashboard'
import { useStudentFeeSummary, useStudentStatement, useStudentStatementSearch } from '@/hooks/student/useStudentStatement'

function setup() {
  const client = makeQueryClient()
  return { client, wrapper: withQueryClient(client) }
}
const tick = () => new Promise(r => setTimeout(r, 20))
function todayYmd() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
// The one cached query's options, and its refresh interval for a query that
// last succeeded or failed.
function onlyQuery(client: QueryClient) {
  const all = client.getQueryCache().getAll()
  expect(all).toHaveLength(1)
  return all[0]
}
function interval(client: QueryClient, status: 'success' | 'error') {
  const ri = (onlyQuery(client).options as { refetchInterval?: unknown }).refetchInterval
  return typeof ri === 'function' ? ri({ state: { status } }) : ri
}
const placeholder = (client: QueryClient) => (onlyQuery(client).options as { placeholderData?: unknown }).placeholderData

describe('Finance Dashboard hooks', () => {
  it('every hook saves under keys starting with "finance", "dashboard"', async () => {
    const { client, wrapper } = setup()
    const p = { intakeGuid: 'in1', pageNumber: 1, pageSize: 15 }
    renderHook(() => {
      useDashboardSummary('in1', '')
      useDashboardRecentPayments('in1', 3, '')
      useDashboardOutstanding('in1')
      useDashboardCollectionByFeeType('in1')
      useDashboardAttention()
      useDashboardCollections('in1', '2026-12-01', '2026-12-09', 'Day', true)
      useDashboardDiscounts('in1', '2026-12-01', '2026-12-09', true)
      useDashboardClearedStudents(p, true)
      useDashboardBlockedStudents(p, true)
    }, { wrapper })
    const keys = client.getQueryCache().getAll().map(q => q.queryKey.slice(0, 3))
    expect(keys).toHaveLength(9)
    for (const k of keys) expect(k.slice(0, 2)).toEqual(['finance', 'dashboard'])
    expect(keys.map(k => k[2]).sort()).toEqual([
      'attention', 'blocked-students', 'cleared-students', 'collection-by-fee-type', 'collections',
      'discounts', 'outstanding', 'recent-payments', 'summary',
    ])
  })

  it('summary runs only with an intake, and asks for today when no date is given', async () => {
    const fn = vi.mocked(api.getDashboardSummary)
    fn.mockClear()
    const { wrapper } = setup()
    const { rerender } = renderHook(({ i }) => useDashboardSummary(i, ''), { wrapper, initialProps: { i: '' } })
    await tick()
    expect(fn).not.toHaveBeenCalled()
    rerender({ i: 'in1' })
    const t = todayYmd()
    await waitFor(() => expect(fn).toHaveBeenCalledWith({ fromDate: t, toDate: t, intakeGuid: 'in1' }))
  })
  it('summary for a past day: that day as both dates', async () => {
    const fn = vi.mocked(api.getDashboardSummary)
    fn.mockClear()
    const { wrapper } = setup()
    renderHook(() => useDashboardSummary('in1', '2026-12-01'), { wrapper })
    await waitFor(() => expect(fn).toHaveBeenCalledWith({ fromDate: '2026-12-01', toDate: '2026-12-01', intakeGuid: 'in1' }))
  })
  it('summary for today: refreshes every 60 s, and stops after a failed load', () => {
    const { client, wrapper } = setup()
    renderHook(() => useDashboardSummary('in1', ''), { wrapper })
    expect(interval(client, 'success')).toBe(60_000)
    expect(interval(client, 'error')).toBe(false)
  })
  it('summary for a past day: no refreshing on its own', () => {
    const { client, wrapper } = setup()
    renderHook(() => useDashboardSummary('in1', '2026-12-01'), { wrapper })
    expect(interval(client, 'success')).toBe(false)
  })
  it('recent payments: date only for a past day; 60 s for today, none for a past day', async () => {
    const fn = vi.mocked(api.getDashboardRecentPayments)
    fn.mockClear()
    const a = setup()
    renderHook(() => useDashboardRecentPayments('in1', 3, ''), { wrapper: a.wrapper })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('in1', 3, undefined))
    expect(interval(a.client, 'success')).toBe(60_000)
    expect(interval(a.client, 'error')).toBe(false)
    const b = setup()
    renderHook(() => useDashboardRecentPayments('in1', 3, '2026-12-01'), { wrapper: b.wrapper })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('in1', 3, '2026-12-01'))
    expect(interval(b.client, 'success')).toBe(false)
  })
  it('recent payments run only with an intake', async () => {
    const fn = vi.mocked(api.getDashboardRecentPayments)
    fn.mockClear()
    renderHook(() => useDashboardRecentPayments('', 3, ''), { wrapper: setup().wrapper })
    await tick()
    expect(fn).not.toHaveBeenCalled()
  })
  it('outstanding and fee types: every 5 minutes, stopping after a failure', async () => {
    const a = setup()
    renderHook(() => useDashboardOutstanding('in1'), { wrapper: a.wrapper })
    await waitFor(() => expect(api.getDashboardOutstanding).toHaveBeenCalledWith('in1', 10))
    expect(interval(a.client, 'success')).toBe(300_000)
    expect(interval(a.client, 'error')).toBe(false)
    const b = setup()
    renderHook(() => useDashboardCollectionByFeeType('in1'), { wrapper: b.wrapper })
    await waitFor(() => expect(api.getDashboardCollectionByFeeType).toHaveBeenCalledWith('in1'))
    expect(interval(b.client, 'success')).toBe(300_000)
    expect(interval(b.client, 'error')).toBe(false)
  })
  it('outstanding and fee types run only with an intake', async () => {
    vi.mocked(api.getDashboardOutstanding).mockClear()
    vi.mocked(api.getDashboardCollectionByFeeType).mockClear()
    const { wrapper } = setup()
    renderHook(() => { useDashboardOutstanding(''); useDashboardCollectionByFeeType('') }, { wrapper })
    await tick()
    expect(api.getDashboardOutstanding).not.toHaveBeenCalled()
    expect(api.getDashboardCollectionByFeeType).not.toHaveBeenCalled()
  })
  it('attention runs without an intake', async () => {
    const fn = vi.mocked(api.getDashboardAttention)
    fn.mockClear()
    renderHook(() => useDashboardAttention(), { wrapper: setup().wrapper })
    await waitFor(() => expect(fn).toHaveBeenCalled())
  })
  it('collections: only with an intake, both dates and a valid range; old figures kept while loading', async () => {
    const fn = vi.mocked(api.getDashboardCollections)
    fn.mockClear()
    const { client, wrapper } = setup()
    const { rerender } = renderHook(({ i, f, t, ok }) => useDashboardCollections(i, f, t, 'Month', ok), {
      wrapper, initialProps: { i: 'in1', f: '2026-12-01', t: '2026-12-09', ok: false },
    })
    await tick()
    expect(fn).not.toHaveBeenCalled()
    rerender({ i: '', f: '2026-12-01', t: '2026-12-09', ok: true })
    rerender({ i: 'in1', f: '', t: '2026-12-09', ok: true })
    await tick()
    expect(fn).not.toHaveBeenCalled()
    rerender({ i: 'in1', f: '2026-12-01', t: '2026-12-09', ok: true })
    await waitFor(() => expect(fn).toHaveBeenCalledWith({ intakeGuid: 'in1', fromDate: '2026-12-01', toDate: '2026-12-09', granularity: 'Month' }))
    const q = client.getQueryCache().getAll().find(x => x.queryKey[2] === 'collections' && x.queryKey[3] === 'in1' && x.queryKey[4] === '2026-12-01')!
    expect((q.options as { placeholderData?: unknown }).placeholderData).toBe(keepPreviousData)
  })
  it('discounts: same rules', async () => {
    const fn = vi.mocked(api.getDashboardDiscounts)
    fn.mockClear()
    const { client, wrapper } = setup()
    const { rerender } = renderHook(({ ok }) => useDashboardDiscounts('in1', '2026-12-01', '2026-12-09', ok), { wrapper, initialProps: { ok: false } })
    await tick()
    expect(fn).not.toHaveBeenCalled()
    rerender({ ok: true })
    await waitFor(() => expect(fn).toHaveBeenCalledWith({ intakeGuid: 'in1', fromDate: '2026-12-01', toDate: '2026-12-09' }))
    expect(placeholder(client)).toBe(keepPreviousData)
  })
  it('cleared and blocked students: only while the list is open; old page kept while the next loads', async () => {
    const cleared = vi.mocked(api.getDashboardClearedStudents)
    const blocked = vi.mocked(api.getDashboardBlockedStudents)
    cleared.mockClear(); blocked.mockClear()
    const p = { intakeGuid: 'in1', pageNumber: 1, pageSize: 15 }
    const a = setup()
    const { rerender } = renderHook(({ open }) => useDashboardClearedStudents(p, open), { wrapper: a.wrapper, initialProps: { open: false } })
    await tick()
    expect(cleared).not.toHaveBeenCalled()
    rerender({ open: true })
    await waitFor(() => expect(cleared).toHaveBeenCalledWith(p))
    expect(placeholder(a.client)).toBe(keepPreviousData)
    const b = setup()
    renderHook(() => useDashboardBlockedStudents({ ...p, intakeGuid: '' }, true), { wrapper: b.wrapper })
    await tick()
    expect(blocked).not.toHaveBeenCalled()
    renderHook(() => useDashboardBlockedStudents(p, true), { wrapper: b.wrapper })
    await waitFor(() => expect(blocked).toHaveBeenCalledWith(p))
  })
})

describe('Student Statement hooks', () => {
  it('search: 15 per page, trimmed text in the key, the filter worked out from the text', async () => {
    const fn = vi.mocked(stmtApi.searchStudentStatement)
    fn.mockClear()
    const { client, wrapper } = setup()
    renderHook(() => useStudentStatementSearch('  027240104 '), { wrapper })
    await waitFor(() => expect(fn).toHaveBeenCalledWith({ studentRegNo: '027240104' }, 1, 15))
    expect(onlyQuery(client).queryKey).toEqual(['student-statement-search', '027240104'])
  })
  it('search runs only while no student is picked', async () => {
    const fn = vi.mocked(stmtApi.searchStudentStatement)
    fn.mockClear()
    renderHook(() => useStudentStatementSearch('ann', false), { wrapper: setup().wrapper })
    await tick()
    expect(fn).not.toHaveBeenCalled()
  })
  it('next page only while fewer rows are loaded than the total', async () => {
    const fn = vi.mocked(stmtApi.searchStudentStatement)
    fn.mockReset()
      .mockResolvedValueOnce({ items: [{}, {}] as never, totalCount: 3, page: 1, pageSize: 15 })
      .mockResolvedValueOnce({ items: [{}] as never, totalCount: 3, page: 2, pageSize: 15 })
    const { result } = renderHook(() => useStudentStatementSearch('ann'), { wrapper: setup().wrapper })
    await waitFor(() => expect(result.current.hasNextPage).toBe(true))
    await act(() => result.current.fetchNextPage())
    expect(fn).toHaveBeenLastCalledWith({ studentName: 'ann' }, 2, 15)
    await waitFor(() => expect(result.current.hasNextPage).toBe(false))
  })
  it('statement and fee summary run only once there is a student', async () => {
    const st = vi.mocked(stmtApi.getStudentStatement)
    const fs = vi.mocked(stmtApi.getStudentFeeSummary)
    st.mockClear(); fs.mockClear()
    const { rerender } = renderHook(({ s }) => { useStudentStatement(s); useStudentFeeSummary(s) }, {
      wrapper: setup().wrapper, initialProps: { s: null as string | null },
    })
    await tick()
    expect(st).not.toHaveBeenCalled()
    expect(fs).not.toHaveBeenCalled()
    rerender({ s: 'stu1' })
    await waitFor(() => expect(st).toHaveBeenCalledWith('stu1', 'statement'))
    expect(fs).toHaveBeenCalledWith('stu1', 'statement')
  })
  it('the Dropout Rejoin scope is kept apart from the normal statement', async () => {
    const { client, wrapper } = setup()
    renderHook(() => { useStudentStatement('stu1'); useStudentStatement('stu1', 'dropout-rejoin') }, { wrapper })
    await waitFor(() => expect(client.getQueryCache().getAll()).toHaveLength(2))
    expect(client.getQueryCache().getAll().map(q => q.queryKey[2]).sort()).toEqual(['dropout-rejoin', 'statement'])
    expect(stmtApi.getStudentStatement).toHaveBeenCalledWith('stu1', 'dropout-rejoin')
  })
})
