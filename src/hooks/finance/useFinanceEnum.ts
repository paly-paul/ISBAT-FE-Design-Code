import { useQuery } from '@tanstack/react-query'
import { getFinanceEnum, type FinanceEnumName } from '@/lib/api/finance/enums'

// Options of a finance enum, loaded once (they're fixed backend values).
export function useFinanceEnum(name: FinanceEnumName, enabled = true) {
  return useQuery({
    queryKey: ['finance', 'enums', name],
    queryFn: () => getFinanceEnum(name),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}
