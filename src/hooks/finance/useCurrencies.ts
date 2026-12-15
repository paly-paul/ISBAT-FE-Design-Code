import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Currency, CurrencyInput, createCurrency, deleteCurrency, getCurrencies, getCurrenciesPaged, getCurrencyById, updateCurrency, getCurrenciesDropdown, CurrencyDropdownItem } from '@/lib/api/finance/currencyMaster'
import { getNextPageParam } from '@/lib/pagination'

export const CURRENCIES_KEY = ['currencies']

// Load enough rows to cover the full currency list in one request.
const CURRENCIES_PAGE_SIZE = 1000

// enabled defaults to true so every existing call site keeps eagerly
// fetching exactly as before — only a caller that shouldn't hit the network
// until it's actually open (e.g. a modal) needs to pass enabled={isOpen}.
export function useCurrencies(enabled = true) {
  return useQuery({
    queryKey: CURRENCIES_KEY,
    queryFn: () => getCurrencies(1, CURRENCIES_PAGE_SIZE),
    // Keep the list cached until a mutation invalidates it.
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

export function useSearchCurrenciesInfinite(search: string, pageSize: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...CURRENCIES_KEY, 'search-infinite', search, pageSize],
    queryFn: ({ pageParam }) => getCurrenciesPaged(pageParam, pageSize, search),
    initialPageParam: 1,
    getNextPageParam,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Fetch-by-guid convention, same as every other real master's Edit modal —
// only enabled while the Edit modal is actually open with a guid.
export function useCurrency(guid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...CURRENCIES_KEY, guid],
    queryFn: () => getCurrencyById(guid as string),
    staleTime: 5 * 60 * 1000,
    enabled: enabled && !!guid,
  })
}

export function useCreateCurrency() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CurrencyInput) => createCurrency(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CURRENCIES_KEY }),
  })
}

export function useUpdateCurrency() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ guid, input }: { guid: string; input: CurrencyInput }) => updateCurrency(guid, input),
    onSuccess: (_data, { guid }) => {
      queryClient.invalidateQueries({ queryKey: CURRENCIES_KEY })
      queryClient.invalidateQueries({ queryKey: [...CURRENCIES_KEY, guid] })
    },
  })
}

export function useDeleteCurrency() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (guid: string) => deleteCurrency(guid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CURRENCIES_KEY }),
  })
}

export type { Currency, CurrencyInput }

export function useCurrenciesDropdown(enabled = true) {
  return useQuery<CurrencyDropdownItem[]>({
    queryKey: [...CURRENCIES_KEY, 'dropdown'],
    queryFn: () => getCurrenciesDropdown(),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

// The same GET /finance/currencies/dropdown call (shares the cache above),
// reshaped for forms that expect { currencyGuid, currencyCode, currencyName,
// isDefault: 0|1 }: rows without a currencyGuid are dropped, and the boolean
// isDefault becomes 1/0. Same mapping Payment Console does inline.
export function useCurrencyDropdownOptions(enabled = true) {
  return useQuery({
    queryKey: [...CURRENCIES_KEY, 'dropdown'],
    queryFn: () => getCurrenciesDropdown(),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
    select: (items: CurrencyDropdownItem[]) => items.flatMap(c => c.currencyGuid
      ? [{ currencyGuid: c.currencyGuid, currencyCode: c.currencyCode, currencyName: c.currencyName, isDefault: c.isDefault ? 1 : 0 }]
      : []),
  })
}
