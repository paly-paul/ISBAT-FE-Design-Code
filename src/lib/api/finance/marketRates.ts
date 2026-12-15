// Market reference rates for Exchange Rate Management's "Fetch market rates"
// button — Frankfurter (https://frankfurter.dev), keyless, called straight
// from the browser (it sends access-control-allow-origin: *). Its v2 API
// covers UGX (v1, the ECB-only list, doesn't); rates are reference rates
// blended from central banks and other official sources, updated through
// the day. Replaced fawazahmed0's exchange-api (jsDelivr) on 2026-12-15.
//
// These are market rates — a starting figure for finance to review, never
// saved without someone pressing Save.
const MARKET_RATES_URL = 'https://api.frankfurter.dev/v2/rates?base=USD'

export interface MarketRates {
  // Provider's own date for the figures (YYYY-MM-DD).
  date: string
  // Units of each currency per 1 USD, upper-case codes.
  perUsd: Record<string, number>
}

// One row of GET /v2/rates: 1 {base} = {rate} {quote}.
interface FrankfurterRate {
  date?: string
  base?: string
  quote?: string
  rate?: number
}

export async function getMarketRates(): Promise<MarketRates> {
  // no-store: the response carries a long public max-age, which would
  // otherwise hand back an earlier copy of the day's rates.
  const res = await fetch(MARKET_RATES_URL, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Market rates unavailable (HTTP ${res.status}).`)
  const data = await res.json() as FrankfurterRate[] | unknown
  if (!Array.isArray(data)) throw new Error('Market rates came back in an unexpected format.')
  // The base itself isn't in the list; 1 USD = 1 USD.
  const perUsd: Record<string, number> = { USD: 1 }
  let date = ''
  for (const row of data as FrankfurterRate[]) {
    if (typeof row?.quote !== 'string' || typeof row.rate !== 'number' || row.rate <= 0) continue
    perUsd[row.quote.toUpperCase()] = row.rate
    if (row.date && row.date > date) date = row.date
  }
  if (Object.keys(perUsd).length === 1) throw new Error('Market rates came back in an unexpected format.')
  return { date, perUsd }
}

// The app's currency codes that aren't the ISO 4217 code the provider uses.
// KSH is the app's code for the Kenyan shilling; its ISO code is KES.
const PROVIDER_CODE: Record<string, string> = { KSH: 'KES' }
const providerCode = (code: string) => {
  const c = code.trim().toUpperCase()
  return PROVIDER_CODE[c] ?? c
}

// "1 {code} = ___ {base}" — the app's exRate direction. null when the
// provider has no rate for either side.
export function marketRateFor(rates: MarketRates, code: string, base: string): number | null {
  const c = rates.perUsd[providerCode(code)]
  const b = rates.perUsd[providerCode(base)]
  if (!c || !b) return null
  return b / c
}
