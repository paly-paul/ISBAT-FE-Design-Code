import { apiGet } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Finance's own currency lookup — distinct from src/lib/api/academic/currency.ts
// (the /config/currency-master list), which has no real guid. This one carries
// a genuine currencyGuid, which is what ProcBank.currencyGuid actually expects.
export interface FinanceCurrency {
  currencyGuid: string
  currencyCode: string
  currencyName: string
  // 1 = the base currency, 0 otherwise.
  isDefault: number
}

// Backing store used only when NEXT_PUBLIC_AUTH_MOCK is on — GET is wired to
// the real endpoint otherwise.
const mockFinanceCurrencies: FinanceCurrency[] = [
  { currencyGuid: 'cc6cfbae-d66a-46d3-8f31-95eacd0cdbf6', currencyCode: 'IND', currencyName: 'IND', isDefault: 1 },
]

// GET /currencies/dropdown (get-currency-dropdown.md) — unpaged, login only.
// Not the paged GET /currencies: that one needs the Currency Master's
// permission and 403'd on Exchange Rates and the other pickers built on
// this list. The dropdown sends isDefault as a boolean; it's normalised to
// 1/0 here so callers comparing `isDefault === 1` keep working.
export function getFinanceCurrencies(): Promise<FinanceCurrency[]> {
  if (MOCK_AUTH) return Promise.resolve(mockFinanceCurrencies)
  type Raw = { currencyGuid?: string | null; currencyCode?: string | null; currencyName?: string | null; isDefault?: boolean | number | null }
  return apiGet<Raw[] | null>('/api/v1/finance/currencies/dropdown')
    .then(rows => (rows ?? [])
      .filter(r => r.currencyGuid)
      .map(r => ({
        currencyGuid: r.currencyGuid as string,
        currencyCode: r.currencyCode ?? '',
        currencyName: r.currencyName ?? '',
        isDefault: r.isDefault === true || r.isDefault === 1 ? 1 : 0,
      })))
}

// Shared "what should a blank currency picker start on" default across
// Finance's transactional forms (Payment Console's Other Payment tab,
// Payment Refund, Payment Console Adjustments, New Advance Deposit) —
// ISBAT is a Uganda-based institution, so UGX is the overwhelmingly common
// case; per request, default to it rather than leaving the picker empty.
// Prefers the backend's own `isDefault` flag first (so this stays correct
// if that ever gets configured to something else) and only falls back to
// matching the `UGX` code directly when no row is flagged, then to the
// first currency in the list as a last resort so the picker is never left
// on a value that isn't actually one of the options.
// Finds a currencyGuid that some other API returned (ledger lines, totals,
// payments) in the currency dropdown API's own list. Case-insensitive: the
// same GUID can come back in a different case from different endpoints, and
// an exact match then finds nothing.
export function findFinanceCurrency<T extends { currencyGuid: string }>(currencies: T[], guid: string | null | undefined): T | undefined {
  if (!guid) return undefined
  const g = guid.toLowerCase()
  return currencies.find(c => c.currencyGuid?.toLowerCase() === g)
}

export function getDefaultFinanceCurrencyGuid(currencies: Pick<FinanceCurrency, 'currencyGuid' | 'currencyCode' | 'isDefault'>[]): string {
  const preferred = currencies.find(c => c.isDefault === 1) ?? currencies.find(c => c.currencyCode === 'UGX')
  return preferred?.currencyGuid ?? currencies[0]?.currencyGuid ?? ''
}
