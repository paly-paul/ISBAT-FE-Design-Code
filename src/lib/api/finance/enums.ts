import { apiGet } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// GET /finance/enums/{enum-name} (enums/get-enum-values.md) — login only.
// `name` is the raw enum member, so callers map `value` to their own label.
export interface FinanceEnumOption { value: number; name: string }

export type FinanceEnumName =
  | 'payment-types'
  | 'advance-draw-statuses'
  | 'transaction-report-sources'
  | 'discount-report-sources'
  | 'discount-report-statuses'

const mockNames: Record<FinanceEnumName, string[]> = {
  'payment-types': ['Cash', 'Cheque', 'Bank', 'DemandDraft', 'Online'],
  'advance-draw-statuses': ['Available', 'PartiallyDrawn', 'FullyDrawn'],
  'transaction-report-sources': ['DirectPayment', 'AdvanceAdjustment', 'AdvanceDeposit', 'OtherPayment', 'Refund', 'ApplicationFee'],
  'discount-report-sources': ['DirectPayment', 'AdvanceAdjustment'],
  'discount-report-statuses': ['Applied', 'NotApplied', 'Cancelled'],
}

export function getFinanceEnum(name: FinanceEnumName): Promise<FinanceEnumOption[]> {
  if (MOCK_AUTH) return Promise.resolve(mockNames[name].map((n, i) => ({ value: i + 1, name: n })))
  return apiGet<FinanceEnumOption[] | null>(`/api/v1/finance/enums/${name}`).then(data => data ?? [])
}
