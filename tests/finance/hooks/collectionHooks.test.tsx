// Finance: part 4 "Data loading (Custom hooks)"
// for NCHE & Guild Payment, Discount Allocation, Refugee Status and Advanced
// Payments (docs/finance-unit-tests/2-payment-collection/ and
// 5-outside-finance-menu/). The API layer is
// mocked; these tests check what each hook asks for, when it may run, and
// what it refreshes after a save.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/finance/ncheGuildPayment', async o => ({
  ...(await o<typeof import('@/lib/api/finance/ncheGuildPayment')>()),
  createRegulatoryPayment: vi.fn(async () => ({ paymentGuid: 'p1', amount: 1, remainingBalance: 0 })),
  updateRegulatoryPayment: vi.fn(async () => ({ paymentGuid: 'p1', amount: 1, remainingBalance: 0 })),
  getRegulatoryPaymentHistory: vi.fn(async () => ({ items: [], totalPaid: [] })),
  getRegulatorySemesterStatus: vi.fn(async () => []),
  searchNcheStudents: vi.fn(),
}))
vi.mock('@/lib/api/student/studentDiscount', async o => ({
  ...(await o<typeof import('@/lib/api/student/studentDiscount')>()),
  getStudentDiscount: vi.fn(async () => null),
  assignStudentDiscount: vi.fn(async () => ({})),
  updateStudentDiscount: vi.fn(async () => ({})),
  cancelStudentDiscount: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/student/refugee', async o => ({
  ...(await o<typeof import('@/lib/api/student/refugee')>()),
  getStudentRefugeeDetails: vi.fn(async () => null),
  assignRefugeeStatus: vi.fn(async () => ({})),
  updateRefugeeStatus: vi.fn(async () => ({})),
  removeRefugeeStatus: vi.fn(async () => undefined),
}))
vi.mock('@/lib/api/finance/payments', async o => ({
  ...(await o<typeof import('@/lib/api/finance/payments')>()),
  getPaymentAdvances: vi.fn(async () => ({ items: [], totalCount: 0 })),
}))
vi.mock('@/lib/api/finance/advancePayment', async o => ({
  ...(await o<typeof import('@/lib/api/finance/advancePayment')>()),
  updateAdvanceDeposit: vi.fn(async () => ({})),
}))

import * as ncheApi from '@/lib/api/finance/ncheGuildPayment'
import * as discountApi from '@/lib/api/student/studentDiscount'
import * as refugeeApi from '@/lib/api/student/refugee'
import * as paymentsApi from '@/lib/api/finance/payments'
import * as advanceApi from '@/lib/api/finance/advancePayment'
import {
  useCreateRegulatoryPayment,
  useNcheStudentSearchInfinite,
  useRegulatoryPaymentHistory,
  useRegulatorySemesterStatus,
  useUpdateRegulatoryPayment,
} from '@/hooks/finance/useNcheGuildPayment'
import { useAssignStudentDiscount, useCancelStudentDiscount, useStudentDiscount, useUpdateStudentDiscount } from '@/hooks/student/useStudentDiscount'
import { useAssignRefugeeStatus, useRemoveRefugeeStatus, useStudentRefugeeDetails, useUpdateRefugeeStatus } from '@/hooks/student/useRefugee'
import { usePaymentAdvances } from '@/hooks/finance/usePayments'
import { useUpdateAdvanceDeposit } from '@/hooks/finance/useAdvancePayment'

function setup() {
  const client = makeQueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const keys = () => invalidate.mock.calls.map(c => JSON.stringify(c[0]?.queryKey))
  return { client, wrapper: withQueryClient(client), keys }
}
const k = (...parts: unknown[]) => JSON.stringify(parts)
const tick = () => new Promise(r => setTimeout(r, 20))

// ── NCHE & Guild ────────────────────────────────────────────────────────────

describe('NCHE & Guild loading', () => {
  it('payment history runs only once there is a student', async () => {
    const { wrapper } = setup()
    const fn = vi.mocked(ncheApi.getRegulatoryPaymentHistory)
    fn.mockClear()
    const { rerender } = renderHook(({ s }) => useRegulatoryPaymentHistory('nche', s, true), { wrapper, initialProps: { s: null as string | null } })
    await tick()
    expect(fn).not.toHaveBeenCalled()
    rerender({ s: 's1' })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('nche', 's1'))
  })
  it('semester status runs only once there is an application', async () => {
    const { wrapper } = setup()
    const fn = vi.mocked(ncheApi.getRegulatorySemesterStatus)
    fn.mockClear()
    const { rerender } = renderHook(({ a }) => useRegulatorySemesterStatus('guild', a, true, 's1'), { wrapper, initialProps: { a: null as string | null } })
    await tick()
    expect(fn).not.toHaveBeenCalled()
    rerender({ a: 'a1' })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('guild', 'a1', 's1'))
  })
  it('NCHE search asks for the next page only while fewer have loaded than the total', async () => {
    const fn = vi.mocked(ncheApi.searchNcheStudents)
    fn.mockReset()
      .mockResolvedValueOnce({ items: [{}, {}] as never, totalCount: 3, pageNumber: 1, pageSize: 2 })
      .mockResolvedValueOnce({ items: [{}] as never, totalCount: 3, pageNumber: 2, pageSize: 2 })
    const { wrapper } = setup()
    const { result } = renderHook(() => useNcheStudentSearchInfinite('ali', 2, true), { wrapper })
    await waitFor(() => expect(result.current.hasNextPage).toBe(true))
    expect(fn).toHaveBeenLastCalledWith('ali', 1, 2)
    await act(() => result.current.fetchNextPage())
    expect(fn).toHaveBeenLastCalledWith('ali', 2, 2)
    await waitFor(() => expect(result.current.hasNextPage).toBe(false))
  })
  it('NCHE and Guild data are kept apart', async () => {
    const { client, wrapper } = setup()
    renderHook(() => useRegulatoryPaymentHistory('nche', 's1', true), { wrapper })
    renderHook(() => useRegulatoryPaymentHistory('guild', 's1', true), { wrapper })
    await waitFor(() => expect(client.getQueryCache().getAll().length).toBe(2))
    const cached = client.getQueryCache().getAll().map(q => q.queryKey[0])
    expect(cached.sort()).toEqual(['guild-payment', 'nche-payment'])
  })
  it('recording a payment refreshes the Payment Console balance and history, and this tab\'s history and status', async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useCreateRegulatoryPayment('nche'), { wrapper })
    await act(() => result.current.mutateAsync({ applicationGuid: 'a1', studentGuid: 's1', amount: 1, currencyGuid: 'c', payDate: '2026-12-01' }))
    expect(vi.mocked(ncheApi.createRegulatoryPayment)).toHaveBeenCalledWith('nche', expect.objectContaining({ applicationGuid: 'a1' }))
    expect(keys()).toEqual(expect.arrayContaining([
      k('payment-console', 'outstanding-all', 'a1'),
      k('payment-console', 'payment-history', 'a1'),
      k('nche-payment', 'history', 's1'),
      k('nche-payment', 'semester-status', 'a1'),
    ]))
  })
  it('editing a payment refreshes the same lists', async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useUpdateRegulatoryPayment('guild'), { wrapper })
    await act(() => result.current.mutateAsync({ paymentGuid: 'p1', input: { amount: 1, payDate: '2026-12-01' }, applicationGuid: 'a1', studentGuid: 's1' }))
    expect(vi.mocked(ncheApi.updateRegulatoryPayment)).toHaveBeenCalledWith('guild', 'p1', { amount: 1, payDate: '2026-12-01' })
    expect(keys()).toEqual(expect.arrayContaining([
      k('payment-console', 'outstanding-all', 'a1'),
      k('payment-console', 'payment-history', 'a1'),
      k('guild-payment', 'history', 's1'),
      k('guild-payment', 'semester-status', 'a1'),
    ]))
  })
})

// ── Discount Allocation ─────────────────────────────────────────────────────

describe('student discount', () => {
  it('loads only once there is a student', async () => {
    const fn = vi.mocked(discountApi.getStudentDiscount)
    fn.mockClear()
    const { wrapper } = setup()
    const { rerender } = renderHook(({ s }) => useStudentDiscount(s, true), { wrapper, initialProps: { s: null as string | null } })
    await tick()
    expect(fn).not.toHaveBeenCalled()
    rerender({ s: 's1' })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('s1'))
  })
  it('assign, edit and cancel each refresh that student\'s discount', async () => {
    const { wrapper, keys } = setup()
    const assign = renderHook(() => useAssignStudentDiscount(), { wrapper }).result
    const update = renderHook(() => useUpdateStudentDiscount(), { wrapper }).result
    const cancel = renderHook(() => useCancelStudentDiscount(), { wrapper }).result
    await act(() => assign.current.mutateAsync({ studentGuid: 's1', payload: { discountGuid: 'd1', effectiveFromSemesterGuid: null } }))
    await act(() => update.current.mutateAsync({ studentGuid: 's2', payload: {} }))
    await act(() => cancel.current.mutateAsync({ studentGuid: 's3', includeCurrentSemester: true }))
    expect(vi.mocked(discountApi.cancelStudentDiscount)).toHaveBeenCalledWith('s3', true)
    expect(keys()).toEqual([k('student-discount', 's1'), k('student-discount', 's2'), k('student-discount', 's3')])
  })
})

// ── Refugee Status ──────────────────────────────────────────────────────────

describe('refugee status', () => {
  const payload = { studentGuid: 's1', countryGuid: 'c1', refugeeId: 'R', remarks: 'r', document: new File(['x'], 'a.pdf') }
  it('the record loads only once there is a student', async () => {
    const fn = vi.mocked(refugeeApi.getStudentRefugeeDetails)
    fn.mockClear()
    const { wrapper } = setup()
    const { rerender } = renderHook(({ s }) => useStudentRefugeeDetails(s, !!s), { wrapper, initialProps: { s: null as string | null } })
    await tick()
    expect(fn).not.toHaveBeenCalled()
    rerender({ s: 's1' })
    await waitFor(() => expect(fn).toHaveBeenCalledWith('s1'))
  })
  it('a request refreshes the record, the eligible list, the refugee list and the approvals list', async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useAssignRefugeeStatus(), { wrapper })
    await act(() => result.current.mutateAsync(payload))
    expect(keys()).toEqual([k('refugee-details', 's1'), k('refugee-eligible-students'), k('refugee-students'), k('refugee-pending-approvals')])
  })
  it('an edit refreshes the record, the refugee list and the approvals list', async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useUpdateRefugeeStatus(), { wrapper })
    await act(() => result.current.mutateAsync(payload))
    expect(keys()).toEqual([k('refugee-details', 's1'), k('refugee-students'), k('refugee-pending-approvals')])
  })
  it('a removal refreshes the record, the eligible list, the refugee list and the approvals list', async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useRemoveRefugeeStatus(), { wrapper })
    await act(() => result.current.mutateAsync('s1'))
    expect(vi.mocked(refugeeApi.removeRefugeeStatus)).toHaveBeenCalledWith('s1')
    expect(keys()).toEqual([k('refugee-details', 's1'), k('refugee-eligible-students'), k('refugee-students'), k('refugee-pending-approvals')])
  })
})

// ── Advanced Payments ───────────────────────────────────────────────────────

describe('advance deposits', () => {
  it('the list loads the page asked for, with the currency filter', async () => {
    const fn = vi.mocked(paymentsApi.getPaymentAdvances)
    fn.mockClear()
    const { wrapper } = setup()
    renderHook(() => usePaymentAdvances(3, 10, true, null, { currencyGuids: ['c1'] }), { wrapper })
    await waitFor(() => expect(fn).toHaveBeenCalledWith(3, 10, null, { currencyGuids: ['c1'] }))
  })
  it('an edit refreshes the deposit list, the student\'s deposits and their balance', async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useUpdateAdvanceDeposit(), { wrapper })
    const input = { amount: 5, payDate: '2026-12-01', bankGuid: null, remarks: null }
    await act(() => result.current.mutateAsync({ paymentAdvanceGuid: 'g1', input }))
    expect(vi.mocked(advanceApi.updateAdvanceDeposit)).toHaveBeenCalledWith('g1', input)
    expect(keys()).toEqual([k('payments', 'advances'), k('advance-deposits'), k('advance-balance')])
  })
})
