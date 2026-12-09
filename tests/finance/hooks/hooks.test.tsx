// Finance: part 4 "Data loading (Custom hooks)" for Payment Console,
// Payment History and Payment Refund (docs/finance-unit-tests/2-payment-collection/
// and 3-analytics-finance/).
// The API layer is mocked; these tests check what each hook asks for, when it
// is allowed to run, and what it refreshes after a save.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/finance/paymentConsole', async o => ({
  ...(await o<typeof import('@/lib/api/finance/paymentConsole')>()),
  searchStudents: vi.fn(),
  getStudentProfile: vi.fn(async () => ({})),
  getCurrentSemesterPayable: vi.fn(),
  getExchangeRateCheck: vi.fn(async () => ({ isRateMissing: false })),
  getPayableLedgers: vi.fn(async () => ({ lines: [], balance: 0 })),
  getPaymentHistory: vi.fn(async () => []),
  getPaymentHistoryList: vi.fn(),
  getLedgerOthers: vi.fn(async () => []),
  createPayment: vi.fn(),
  createPaymentOther: vi.fn(async () => ({})),
  updatePayment: vi.fn(async () => ({})),
  createAdvanceDeposit: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/finance/paymentCancel', async o => ({
  ...(await o<typeof import('@/lib/api/finance/paymentCancel')>()),
  cancelPayment: vi.fn(async () => undefined),
  cancelAdvanceAdjustment: vi.fn(async () => undefined),
}))
vi.mock('@/lib/api/finance/paymentRefund', async o => ({
  ...(await o<typeof import('@/lib/api/finance/paymentRefund')>()),
  getLedgerDetailsBatch: vi.fn(async () => ({})),
  getTotalPaid: vi.fn(async () => null),
  getRefundsByApplication: vi.fn(async () => []),
  createRefund: vi.fn(async () => ({ refundGuid: 'r1' })),
  bulkRefundPassoutLibraryDeposit: vi.fn(async () => []),
}))
vi.mock('@/hooks/admission/useRegistrarDesk', () => ({ invalidateRegistrarDesk: vi.fn() }))
const strict: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({
  useStrictMenuPermission: (page: string) => !!strict[page],
}))

import * as consoleApi from '@/lib/api/finance/paymentConsole'
import * as cancelApi from '@/lib/api/finance/paymentCancel'
import * as refundApi from '@/lib/api/finance/paymentRefund'
import { AuthError } from '@/lib/api/client'
import { invalidateRegistrarDesk } from '@/hooks/admission/useRegistrarDesk'
import { REFUND_SEARCH_KEY } from '@/hooks/academic/useRefundSearch'
import { PAYMENT_OTHERS_KEY } from '@/hooks/finance/usePaymentOthers'
import {
  useCreateAdvanceDeposit,
  useCreatePayment,
  useCreatePaymentOther,
  useCurrentSemesterPayable,
  useExchangeRateCheck,
  useLedgerOthers,
  usePayableLedgers,
  usePaymentHistory,
  usePaymentHistoryList,
  useSearchStudentsInfinite,
  useStudentProfile,
  useUpdatePayment,
} from '@/hooks/finance/usePaymentConsole'
import { useCancelPayment, useCancelPermissions } from '@/hooks/finance/usePaymentCancel'
import {
  useBulkRefundPassoutLibraryDeposit,
  useCreateRefund,
  useLedgerDetailsBatch,
  useRefundsByApplication,
  useTotalPaid,
} from '@/hooks/finance/usePaymentRefund'

const api = vi.mocked(consoleApi)
const capi = vi.mocked(cancelApi)
const rapi = vi.mocked(refundApi)

function setup() {
  const client = makeQueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const keys = () => invalidate.mock.calls.map(c => JSON.stringify(c[0]?.queryKey))
  return { client, wrapper: withQueryClient(client), invalidate, keys }
}
const k = (...parts: unknown[]) => JSON.stringify(parts)

beforeEach(() => {
  vi.mocked(invalidateRegistrarDesk).mockClear()
  for (const key of Object.keys(strict)) delete strict[key]
})

// ── Payment Console ──────────────────────────────────────────────────────

describe('useSearchStudentsInfinite', () => {
  it('loads page 1, then the next page while more remain', async () => {
    api.searchStudents.mockReset()
      .mockResolvedValueOnce({ items: [{}, {}] as never, totalCount: 3, pageNumber: 1, pageSize: 2 })
      .mockResolvedValueOnce({ items: [{}] as never, totalCount: 3, pageNumber: 2, pageSize: 2 })
    const { wrapper } = setup()
    const { result } = renderHook(() => useSearchStudentsInfinite('ali', 2, true), { wrapper })
    await waitFor(() => expect(result.current.hasNextPage).toBe(true))
    expect(api.searchStudents).toHaveBeenLastCalledWith('ali', 1, 2, 'payment-console')
    await act(() => result.current.fetchNextPage())
    expect(api.searchStudents).toHaveBeenLastCalledWith('ali', 2, 2, 'payment-console')
    await waitFor(() => expect(result.current.hasNextPage).toBe(false))
  })
  it("doesn't search while turned off", () => {
    api.searchStudents.mockReset()
    const { wrapper } = setup()
    renderHook(() => useSearchStudentsInfinite('ali', 20, false), { wrapper })
    expect(api.searchStudents).not.toHaveBeenCalled()
  })
})

describe('loading once a student is picked', () => {
  it('profile and history wait for an application', async () => {
    api.getStudentProfile.mockClear()
    api.getPaymentHistory.mockClear()
    const { wrapper } = setup()
    renderHook(() => { useStudentProfile(null, true); usePaymentHistory(null, true) }, { wrapper })
    expect(api.getStudentProfile).not.toHaveBeenCalled()
    expect(api.getPaymentHistory).not.toHaveBeenCalled()
    renderHook(() => useStudentProfile('a1', true, 's1'), { wrapper })
    await waitFor(() => expect(api.getStudentProfile).toHaveBeenCalledWith('a1', 's1', 'payment-console'))
  })
})

describe('useCurrentSemesterPayable', () => {
  it('keeps the old figures while a new date loads', async () => {
    let resolveSecond: (v: unknown) => void = () => {}
    api.getCurrentSemesterPayable.mockReset()
      .mockResolvedValueOnce({ ledgers: [], currentSemesterOutstanding: 100 } as never)
      .mockImplementationOnce(() => new Promise(r => { resolveSecond = r }) as never)
    const { wrapper } = setup()
    const { result, rerender } = renderHook(({ d }) => useCurrentSemesterPayable('a1', true, null, d), { wrapper, initialProps: { d: '2026-12-01' } })
    await waitFor(() => expect(result.current.data?.currentSemesterOutstanding).toBe(100))
    rerender({ d: '2026-12-02' })
    await waitFor(() => expect(api.getCurrentSemesterPayable).toHaveBeenCalledTimes(2))
    expect(result.current.data?.currentSemesterOutstanding).toBe(100)
    expect(result.current.isPlaceholderData).toBe(true)
    resolveSecond({ ledgers: [], currentSemesterOutstanding: 50 })
    await waitFor(() => expect(result.current.data?.currentSemesterOutstanding).toBe(50))
  })
})

describe('useExchangeRateCheck / usePayableLedgers', () => {
  it('run only with all their details, and are never reused', async () => {
    api.getExchangeRateCheck.mockClear()
    const { wrapper } = setup()
    renderHook(() => useExchangeRateCheck(null), { wrapper })
    expect(api.getExchangeRateCheck).not.toHaveBeenCalled()
    const p = { applicationGuid: 'a1', currencyGuid: 'usd', payDate: '2026-12-09' }
    const { result } = renderHook(() => useExchangeRateCheck(p), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.isStale).toBe(true)

    const lp = { applicationGuid: 'a1', amount: 5, currencyGuid: 'ugx', payDate: '2026-12-09' }
    const prev = renderHook(() => usePayableLedgers(lp, true), { wrapper })
    await waitFor(() => expect(prev.result.current.isSuccess).toBe(true))
    expect(prev.result.current.isStale).toBe(true)
  })
})

describe('useLedgerOthers', () => {
  it('is loaded once and kept', async () => {
    api.getLedgerOthers.mockClear()
    const { wrapper } = setup()
    const a = renderHook(() => useLedgerOthers(), { wrapper })
    await waitFor(() => expect(a.result.current.isSuccess).toBe(true))
    renderHook(() => useLedgerOthers(), { wrapper })
    expect(api.getLedgerOthers).toHaveBeenCalledTimes(1)
    expect(a.result.current.isStale).toBe(false)
  })
})

describe('useCreatePayment', () => {
  it("refreshes this student's balance, history and the Registrar's Desk", async () => {
    api.createPayment.mockReset().mockResolvedValue({} as never)
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useCreatePayment(), { wrapper })
    await act(() => result.current.mutateAsync({ applicationGuid: 'a1' } as never))
    expect(keys()).toEqual(expect.arrayContaining([
      k('payment-console', 'outstanding-ledgers', 'a1'),
      k('payment-console', 'current-semester-payable', 'a1'),
      k('payment-console', 'payment-history', 'a1'),
    ]))
    expect(invalidateRegistrarDesk).toHaveBeenCalled()
  })
  it('another cashier paid first: refreshes the balance and the preview', async () => {
    api.createPayment.mockReset().mockRejectedValue(new AuthError('concurrent_update', 'Settled meanwhile'))
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useCreatePayment(), { wrapper })
    await act(async () => { await result.current.mutateAsync({ applicationGuid: 'a1' } as never).catch(() => {}) })
    expect(keys()).toEqual([
      k('payment-console', 'outstanding-ledgers', 'a1'),
      k('payment-console', 'current-semester-payable', 'a1'),
      k('payment-console', 'payable-ledgers'),
    ])
  })
  it('any other error refreshes nothing', async () => {
    api.createPayment.mockReset().mockRejectedValue(new Error('Nope'))
    const { wrapper, invalidate } = setup()
    const { result } = renderHook(() => useCreatePayment(), { wrapper })
    await act(async () => { await result.current.mutateAsync({ applicationGuid: 'a1' } as never).catch(() => {}) })
    expect(invalidate).not.toHaveBeenCalled()
  })
})

describe('useCreatePaymentOther', () => {
  it("refreshes the student's balances, history, Other Payments and the Registrar's Desk", async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useCreatePaymentOther(), { wrapper })
    await act(() => result.current.mutateAsync({ applicationGuid: 'a1' } as never))
    expect(keys()).toEqual(expect.arrayContaining([
      k('payment-console', 'outstanding-all', 'a1'),
      k('payment-console', 'payment-history', 'a1'),
      JSON.stringify(PAYMENT_OTHERS_KEY),
    ]))
    expect(invalidateRegistrarDesk).toHaveBeenCalled()
  })
})

describe('useCreateAdvanceDeposit', () => {
  it('refreshes the Advanced Payments list', async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useCreateAdvanceDeposit(), { wrapper })
    await act(() => result.current.mutateAsync({} as never))
    expect(keys()).toEqual([k('payments', 'advances')])
  })
})

// ── Payment History ──────────────────────────────────────────────────────

describe('usePaymentHistoryList', () => {
  const opts = (n: string) => ({ categories: [{ value: 1, name: n }], ledgers: [], currencies: [], payTypes: [], cancelledBy: [] })
  it('asks for the filter lists only on the first load of each set of filters', async () => {
    api.getPaymentHistoryList.mockReset().mockImplementation(async (_f, p, s, include) =>
      ({ items: [], totalCount: 0, pageNumber: p ?? 1, pageSize: s ?? 20, filterOptions: include ? opts('Tuition') : null }))
    const { wrapper } = setup()
    const { result, rerender } = renderHook(({ page }) => usePaymentHistoryList({}, page, 20), { wrapper, initialProps: { page: 1 } })
    await waitFor(() => expect(result.current.filterOptions?.categories[0].name).toBe('Tuition'))
    expect(api.getPaymentHistoryList.mock.calls[0][3]).toBe(true)
    rerender({ page: 2 })
    await waitFor(() => expect(api.getPaymentHistoryList).toHaveBeenCalledTimes(2))
    expect(api.getPaymentHistoryList.mock.calls[1][3]).toBe(false)
    expect(result.current.filterOptions?.categories[0].name).toBe('Tuition')
  })
  it('keeps the old filter lists on screen while new filters load', async () => {
    let release: () => void = () => {}
    api.getPaymentHistoryList.mockReset()
      .mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 1, pageSize: 20, filterOptions: opts('Old') })
      .mockImplementationOnce(() => new Promise(r => { release = () => r({ items: [], totalCount: 0, pageNumber: 1, pageSize: 20, filterOptions: opts('New') }) }))
    const { wrapper } = setup()
    const { result, rerender } = renderHook(({ f }) => usePaymentHistoryList(f, 1, 20), { wrapper, initialProps: { f: {} as object } })
    await waitFor(() => expect(result.current.filterOptions?.categories[0].name).toBe('Old'))
    rerender({ f: { receiptNo: '9' } })
    await waitFor(() => expect(api.getPaymentHistoryList).toHaveBeenCalledTimes(2))
    expect(api.getPaymentHistoryList.mock.calls[1][3]).toBe(true)
    expect(result.current.filterOptions?.categories[0].name).toBe('Old')
    act(() => release())
    await waitFor(() => expect(result.current.filterOptions?.categories[0].name).toBe('New'))
  })
})

describe('useUpdatePayment', () => {
  it("refreshes the Payment History list and the Registrar's Desk", async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useUpdatePayment(), { wrapper })
    await act(() => result.current.mutateAsync({ paymentGuid: 'p1', input: {} as never }))
    expect(keys()).toEqual([k('payment-console', 'payment-history-list')])
    expect(invalidateRegistrarDesk).toHaveBeenCalled()
  })
  it("from the console, also that student's history and balance", async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useUpdatePayment(), { wrapper })
    await act(() => result.current.mutateAsync({ paymentGuid: 'p1', input: {} as never, applicationGuid: 'a1' }))
    expect(keys()).toEqual([
      k('payment-console', 'payment-history-list'),
      k('payment-console', 'payment-history', 'a1'),
      k('payment-console', 'current-semester-payable', 'a1'),
    ])
  })
})

describe('useCancelPayment', () => {
  it("refreshes every finance list that shows the student's money", async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useCancelPayment(), { wrapper })
    await act(() => result.current.mutateAsync({ category: 3, guid: 'g1', reason: 'r' }))
    expect(capi.cancelPayment).toHaveBeenCalledWith(3, 'g1', 'r')
    expect(keys()).toEqual([
      k('payment-console'), k('payments'), JSON.stringify(PAYMENT_OTHERS_KEY), k('nche-payment'), k('guild-payment'),
      k('advance-deposits'), k('advance-balance'), k('adjustments-by-advance'), k('adjustment-ledger-breakdown'),
    ])
  })
})

describe('useCancelPermissions', () => {
  it('each category needs the cancel right of the page that owns it', () => {
    strict['/finance/payment-console'] = true
    const { wrapper } = setup()
    const { result } = renderHook(() => useCancelPermissions(), { wrapper })
    expect(result.current.canCancel(1)).toBe(true)
    expect(result.current.canCancel(2)).toBe(true)
    expect(result.current.canCancel(3)).toBe(false)
    expect(result.current.canCancel(5)).toBe(false)
    expect(result.current.canCancel(6)).toBe(false)
  })
  it('NCHE/Guild and Advance', () => {
    strict['/finance/nche-guild-payment'] = true
    strict['/finance/advanced-payments'] = true
    const { wrapper } = setup()
    const { result } = renderHook(() => useCancelPermissions(), { wrapper })
    expect(result.current.canCancel(1)).toBe(false)
    expect(result.current.canCancel(4)).toBe(true)
    expect(result.current.canCancel(5)).toBe(true)
    expect(result.current.advance).toBe(true)
  })
})

// ── Payment Refund ───────────────────────────────────────────────────────

describe('refund loading', () => {
  it('ledger lines load once and are kept for a minute', async () => {
    rapi.getLedgerDetailsBatch.mockClear()
    const { wrapper } = setup()
    const a = renderHook(() => useLedgerDetailsBatch(['a1'], undefined, true), { wrapper })
    await waitFor(() => expect(a.result.current.isSuccess).toBe(true))
    renderHook(() => useLedgerDetailsBatch(['a1'], undefined, true), { wrapper })
    expect(rapi.getLedgerDetailsBatch).toHaveBeenCalledTimes(1)
  })
  it('no applications loads nothing', () => {
    rapi.getLedgerDetailsBatch.mockClear()
    const { wrapper } = setup()
    renderHook(() => useLedgerDetailsBatch([], undefined, true), { wrapper })
    expect(rapi.getLedgerDetailsBatch).not.toHaveBeenCalled()
  })
  it('total paid only once a ledger is picked', async () => {
    rapi.getTotalPaid.mockClear()
    const { wrapper } = setup()
    renderHook(() => useTotalPaid('a1', null, true), { wrapper })
    expect(rapi.getTotalPaid).not.toHaveBeenCalled()
    renderHook(() => useTotalPaid('a1', 'l1', true), { wrapper })
    await waitFor(() => expect(rapi.getTotalPaid).toHaveBeenCalledWith('a1', 'l1'))
  })
  it('refund history for the picked application', async () => {
    rapi.getRefundsByApplication.mockClear()
    const { wrapper } = setup()
    renderHook(() => useRefundsByApplication('a1', true), { wrapper })
    await waitFor(() => expect(rapi.getRefundsByApplication).toHaveBeenCalledWith('a1'))
  })
})

describe('useCreateRefund', () => {
  it('refreshes the history, ledger options, refund list and searches', async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useCreateRefund(), { wrapper })
    await act(() => result.current.mutateAsync({ applicationGuid: 'a1', input: {} as never }))
    expect(keys()).toEqual([
      k('refunds-by-application', 'a1'),
      k('refund-ledger-options', 'a1'),
      k('payment-refunds'),
      JSON.stringify(REFUND_SEARCH_KEY),
    ])
  })
})

describe('useBulkRefundPassoutLibraryDeposit', () => {
  it("refreshes each application's history once, the list, other-ledger lines and searches", async () => {
    const { wrapper, keys } = setup()
    const { result } = renderHook(() => useBulkRefundPassoutLibraryDeposit(), { wrapper })
    await act(() => result.current.mutateAsync([{ applicationGuid: 'a1' }, { applicationGuid: 'a1' }, { applicationGuid: 'a2' }] as never))
    expect(keys()).toEqual([
      k('refunds-by-application', 'a1'),
      k('refunds-by-application', 'a2'),
      k('payment-refunds'),
      k('refund-other-ledger-details-batch'),
      JSON.stringify(REFUND_SEARCH_KEY),
    ])
  })
})
