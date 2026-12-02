import { useState } from 'react'
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PaymentHistoryFilterOptions, PaymentHistoryFilters, StudentSearchScope } from '@/lib/api/finance/paymentConsole'
import { AuthError } from '@/lib/api/client'
import {
  createAdvanceDeposit,
  createPayment,
  createPaymentOther,
  getAllOutstandingLedgers,
  getCurrentSemesterPayable,
  getExchangeRateCheck,
  getLedgerOthers,
  getOutstandingLedgers,
  getPayableLedgers,
  getPaidLedgersByPayment,
  getPaymentHistory,
  getPaymentHistoryList,
  getStudentProfile,
  searchStudents,
  updatePayment,
  updatePaymentOther,
  AdvanceDepositInput,
  ExchangeRateCheckParams,
  PaymentInput,
  PaymentOtherInput,
  PayableLedgersParams,
  UpdatePaymentInput,
  UpdatePaymentOtherInput,
} from '@/lib/api/finance/paymentConsole'
import { PAYMENT_OTHERS_KEY } from './usePaymentOthers'
import { invalidateRegistrarDesk } from '@/hooks/admission/useRegistrarDesk'

const PAYMENT_CONSOLE_KEY = ['payment-console']

export function useSearchStudents(searchTerm: string, pageNumber: number, pageSize: number, enabled: boolean) {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'search', searchTerm, pageNumber, pageSize],
    queryFn: () => searchStudents(searchTerm, pageNumber, pageSize),
    enabled,
  })
}

// Infinite-scroll variant of useSearchStudents, same shape as the student
// module's own useStudentSearchAdvancedInfinite (useStudentSearch.ts) — the
// picker dropdowns here (Payment Console, and NCHE/Guild's Guild tab) load
// more results as the list is scrolled instead of a fixed single page.
// staleTime/gcTime: Infinity, same reasoning as that hook — once a page of
// search results is fetched for a given term it doesn't go stale from
// under the user mid-scroll, and there's no case where refetching an
// already-loaded page makes sense here.
export function useSearchStudentsInfinite(searchTerm: string, pageSize: number, enabled: boolean, scope: StudentSearchScope = 'payment-console') {
  return useInfiniteQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'search-infinite', searchTerm, pageSize, scope],
    queryFn: ({ pageParam }) => searchStudents(searchTerm, pageParam, pageSize, scope),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => {
      const fetched = allPages.reduce((sum, p) => sum + p.items.length, 0)
      return fetched < lastPage.totalCount ? allPages.length + 1 : undefined
    },
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// studentGuid is optional (see getStudentProfile) — pass it when the caller
// already has one (e.g. straight off a searchStudents() hit) so the backend
// can resolve full student fields instead of falling back to
// application-only ones.
export function useStudentProfile(applicationGuid: string | null, enabled: boolean, studentGuid?: string | null, scope: StudentSearchScope = 'payment-console') {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'profile', applicationGuid, studentGuid, scope],
    queryFn: () => getStudentProfile(applicationGuid as string, studentGuid, scope),
    enabled: enabled && !!applicationGuid,
  })
}

// studentGuid is optional (see getOutstandingLedgers) — pass it once the
// caller has one; most callers today don't (the payment console only ever
// resolves an applicationGuid via search, never a separate studentGuid).
export function useOutstandingLedgers(applicationGuid: string | null, enabled: boolean, studentGuid?: string | null) {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'outstanding-ledgers', applicationGuid, studentGuid],
    queryFn: () => getOutstandingLedgers(applicationGuid as string, studentGuid),
    enabled: enabled && !!applicationGuid,
  })
}

// Discount-aware replacement for useOutstandingLedgers on Step 2's
// Outstanding Balance display — see getCurrentSemesterPayable's own comment.
// Same optional-studentGuid convention as useOutstandingLedgers. Refetched
// whenever the Payment Date or Currency Received changes (both in the key).
export function useCurrentSemesterPayable(
  applicationGuid: string | null,
  enabled: boolean,
  studentGuid?: string | null,
  payDate?: string | null,
  currencyGuid?: string | null,
) {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'current-semester-payable', applicationGuid, studentGuid, payDate ?? null, currencyGuid ?? null],
    queryFn: () => getCurrentSemesterPayable(applicationGuid as string, studentGuid, payDate, currencyGuid),
    enabled: enabled && !!applicationGuid,
    // Keeps the figures on screen while a new date or currency loads.
    placeholderData: keepPreviousData,
  })
}

// get-exchange-rate-check.md — run on a date or currency change, before the
// preview. Not cached: a rate can be added by someone else at any time.
export function useExchangeRateCheck(params: ExchangeRateCheckParams | null) {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'exchange-rate-check', params],
    queryFn: () => getExchangeRateCheck(params as ExchangeRateCheckParams),
    enabled: !!params,
    staleTime: 0,
  })
}

// Other Payment tab's Ledger dropdown — unpaged catalogue, fetched once and
// cached like every other master-data list in this app.
export function useLedgerOthers() {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'ledger-others'],
    queryFn: getLedgerOthers,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// All four categories (tuition/other/NCHE/guild) in one flat list — see
// getAllOutstandingLedgers' own comment. Same optional-studentGuid convention
// as useOutstandingLedgers above.
export function useAllOutstandingLedgers(applicationGuid: string | null, enabled: boolean, studentGuid?: string | null) {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'outstanding-all', applicationGuid, studentGuid],
    queryFn: () => getAllOutstandingLedgers(applicationGuid as string, studentGuid),
    enabled: enabled && !!applicationGuid,
  })
}

export function usePaymentHistory(applicationGuid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'payment-history', applicationGuid],
    queryFn: () => getPaymentHistory(applicationGuid as string),
    enabled: enabled && !!applicationGuid,
  })
}

// Cross-application ledger (GET .../payment-history, no guid) — genuinely
// distinct from usePaymentHistory(applicationGuid, enabled) above, see the
// getPaymentHistoryList() comment in lib/api/finance/paymentConsole.ts.
// Backs the standalone /finance/payment-history page's server-side search,
// filters and pagination (the real totalCount runs into six figures).
//
// Filter dropdown values come back in the same response, but only when asked
// with includeFilterOptions=true (get-payment-receipts.md): ask on the first
// load of each set of filters, and leave it out when only the page or page
// size changes, keeping the lists already loaded for those filters.
export function usePaymentHistoryList(filters: PaymentHistoryFilters, pageNumber: number, pageSize: number) {
  const filterKey = JSON.stringify(filters)
  const [options, setOptions] = useState<{ byKey: Record<string, PaymentHistoryFilterOptions>; latest: PaymentHistoryFilterOptions | null }>({ byKey: {}, latest: null })
  const hasOptions = filterKey in options.byKey
  const query = useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'payment-history-list', filters, pageNumber, pageSize],
    queryFn: async () => {
      const result = await getPaymentHistoryList(filters, pageNumber, pageSize, !hasOptions)
      const loaded = result.filterOptions
      if (loaded) setOptions(prev => ({ byKey: { ...prev.byKey, [filterKey]: loaded }, latest: loaded }))
      return result
    },
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
    gcTime: Infinity,
  })
  // While a new set of filters loads, the previous lists stay on screen.
  const filterOptions = options.byKey[filterKey] ?? options.latest
  return { ...query, filterOptions }
}

// params is expected to already be debounced by the caller (Step 3's Amount/
// Currency/Date fields change on every keystroke — this hook itself doesn't
// debounce, it just fetches whatever params it's given).
export function usePayableLedgers(params: PayableLedgersParams | null, enabled: boolean) {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'payable-ledgers', params],
    queryFn: () => getPayableLedgers(params as PayableLedgersParams),
    enabled: enabled && !!params,
    // Never reused: the same amount allocates differently after a payment.
    staleTime: 0,
    gcTime: 0,
  })
}

// Backs the paid-ledger breakdown shown in the payment View modal
// (get-paid-ledgers-by-payment.md) — fetched on demand while that modal is
// open, not eagerly for every row in the history table.
export function usePaidLedgersByPayment(paymentGuid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...PAYMENT_CONSOLE_KEY, 'paid-ledgers', paymentGuid],
    queryFn: () => getPaidLedgersByPayment(paymentGuid as string),
    enabled: enabled && !!paymentGuid,
  })
}

export function useCreatePayment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: PaymentInput) => createPayment(input),
    // Step 2's outstanding-ledgers/payment-history for this application are
    // now stale the moment the payment lands — refetch both.
    onSuccess: (_result, input) => {
      queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'outstanding-ledgers', input.applicationGuid] })
      queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'current-semester-payable', input.applicationGuid] })
      queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'payment-history', input.applicationGuid] })
      // A registration-fee payment flips the applicant to "paid" at the desk.
      invalidateRegistrarDesk(queryClient)
    },
    // 400 concurrent_update — another cashier's payment settled the structure
    // while this one was being entered. Per the flow doc: refetch the
    // outstanding grid and re-preview, never retry the POST blind.
    onError: (error, input) => {
      if (!(error instanceof AuthError) || error.code !== 'concurrent_update') return
      queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'outstanding-ledgers', input.applicationGuid] })
      queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'current-semester-payable', input.applicationGuid] })
      queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'payable-ledgers'] })
    },
  })
}

// Shared invalidation for category payment mutations — each lands money
// against a category outstanding-all (get-all-outstanding-ledgers.md)
// covers, and payment-history spans all categories too (per the flow doc),
// so both need refetching regardless of which category the payment was in.
// Unlike useCreatePayment (Tuition) above, none of these touch
// outstanding-ledgers — that endpoint is tuition-only. Exported for the
// merged NCHE/Guild payment page's own hooks (useNcheGuildPayment.ts),
// which need the identical invalidation but create against their own
// dedicated endpoints, not this file's.
export function invalidateAfterCategoryPayment(queryClient: ReturnType<typeof useQueryClient>, applicationGuid: string) {
  queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'outstanding-all', applicationGuid] })
  queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'payment-history', applicationGuid] })
}

export function useCreatePaymentOther() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: PaymentOtherInput) => createPaymentOther(input),
    onSuccess: (_result, input) => {
      invalidateAfterCategoryPayment(queryClient, input.applicationGuid)
      // This page's own Payment History card now sources the Other Payment
      // tab from the dedicated payment-others list (usePaymentOthers.ts), a
      // separate key family from PAYMENT_CONSOLE_KEY above — a newly-added
      // Other payment needs that refetched too, or it only shows up via the
      // local otherPayments append rather than reflecting the real list.
      queryClient.invalidateQueries({ queryKey: PAYMENT_OTHERS_KEY })
      invalidateRegistrarDesk(queryClient)
    },
  })
}

// Backs the Edit action on either payments table's ActionMenu
// (put-payment.md): the standalone Payment History page's register
// (usePaymentHistoryList) and Payment Console's own Tuition history
// (usePaymentHistory). The former is always invalidated broadly (no page
// number — cheap to refetch, and the mutation has no way to know which
// page is open). The latter needs an applicationGuid to target, which the
// Payment History page's own row doesn't carry — Payment Console's does
// (it already knows which student is loaded), so it's an optional variable
// here rather than a required one.
export function useUpdatePayment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ paymentGuid, input }: { paymentGuid: string; input: UpdatePaymentInput; applicationGuid?: string }) => updatePayment(paymentGuid, input),
    onSuccess: (_result, { applicationGuid }) => {
      queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'payment-history-list'] })
      if (applicationGuid) {
        queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'payment-history', applicationGuid] })
        // Payment Console's own Outstanding Balance card reads from the
        // discount-aware current-semester-payable, not outstanding-ledgers
        // (see that hook's own comment) — an edited amount/date changes
        // this too, since it re-runs the allocation engine.
        queryClient.invalidateQueries({ queryKey: [...PAYMENT_CONSOLE_KEY, 'current-semester-payable', applicationGuid] })
      }
      // An edited amount can move an applicant between paid and unpaid.
      invalidateRegistrarDesk(queryClient)
    },
  })
}

// Corrects an already-recorded Other payment (put-payment-other.md) — the
// Other Payment tab's own history table, same "one shared list, invalidate
// on any write" convention useCreatePaymentOther above uses for
// PAYMENT_OTHERS_KEY.
export function useUpdatePaymentOther() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ paymentOtherGuid, input }: { paymentOtherGuid: string; input: UpdatePaymentOtherInput }) =>
      updatePaymentOther(paymentOtherGuid, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PAYMENT_OTHERS_KEY }),
  })
}

// Invalidates advanced-payments' own list (usePaymentAdvances, in
// usePayments.ts) — a separate query-key family (['payments','advances'])
// from this file's own ['payment-console', …] keys, but a new deposit here
// is exactly the data that list shows, so it needs to refetch too. Broad
// invalidation (no page number) matches useCreatePayment's own
// outstanding-ledgers/payment-history invalidation above — cheap to
// refetch, and the mutation has no way to know which page the caller has
// open.
export function useCreateAdvanceDeposit() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: AdvanceDepositInput) => createAdvanceDeposit(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['payments', 'advances'] }),
  })
}

export type { AdvanceDepositInput, AdvanceDepositResult, AllOutstandingItem, ApplicationSummary, CurrentSemesterPayableLedger, CurrentSemesterPayableResult, CurrentSemesterPayableTotal, CurrentSemesterUpcomingSemester, ExchangeRateCheckResult, LedgerOthersDto, MissingExchangeRateCurrency, OutstandingLedger, PaidLedgerDto, PayableLedgerLine, PayableLedgersParams, PaymentHistoryEntry, PaymentHistoryFilterOptions, PaymentHistoryFilters, PaymentHistoryListEntry, PaymentInput, PaymentOtherInput, PaymentOtherResult, PaymentResult, StudentProfile, UpdatePaymentInput } from '@/lib/api/finance/paymentConsole'
export { PAYMENT_CATEGORY_LABELS, PAY_TYPE_LABELS, PAY_TYPE_TO_RECEIPT_CATEGORY } from '@/lib/api/finance/paymentConsole'
