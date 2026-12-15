import { apiDelete, apiGet, apiPost, apiPut } from '../client'
import { mockPage, pageQuery, type PaginatedItems } from '@/lib/pagination'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// UI-facing label for the backend's calcType enum (see CALC_TYPE_VALUES below
// for the wire values — the DTO rejects a string here, it must be an int).
export type DiscountCalcType = 'Amount' | 'Percentage'

export const CALC_TYPE_VALUES: Record<DiscountCalcType, number> = { Amount: 1, Percentage: 2 }
export const CALC_TYPE_LABELS: Record<number, DiscountCalcType> = { 1: 'Amount', 2: 'Percentage' }

export interface Discount {
  discountGuid: string
  discountCode: string
  discountName: string
  calcType: number | null
  amtPer: number | null
  // Legacy field, still returned so other services keep working. The page
  // reads isCorporate instead; cop is no longer accepted on POST/PUT.
  cop: string | null
  // true = a company must be chosen when this discount is given to a student
  // (enforced by the backend, not this page).
  isCorporate: boolean
  // true = once assigned, applies to later semesters until cancelled; false =
  // the one semester it's assigned in (the backend ends it). Required on
  // POST/PUT — omitting it is a 400 "CarryForward is required."
  carryForward: boolean
}

// POST/PUT body. calcType (1 Amount, 2 Percentage) and amtPer are required on
// create; on update they're sent together or both null.
export type DiscountInput = Omit<Discount, 'discountGuid' | 'cop'>

interface DiscountListResponse {
  items: Discount[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

// Backing store used only when NEXT_PUBLIC_AUTH_MOCK is on — GET, POST, PUT,
// and DELETE are all wired to the real endpoints otherwise.
const mockDiscounts: Discount[] = [
  { discountGuid: 'd49f90ee-38cc-4291-9279-9404fd9a179b', discountCode: 'DIS-001', discountName: 'Discount code 1', calcType: null, amtPer: null, cop: null, isCorporate: false, carryForward: true },
]

// GET /discounts is paged (backend caps pageSize at 100). Fetch pages of 100
// until all items are loaded so client search/pagination sees the full list.
const ALL_DISCOUNTS_PAGE_SIZE = 100

export async function getDiscounts(): Promise<Discount[]> {
  if (MOCK_AUTH) return mockDiscounts
  const first = await apiGet<DiscountListResponse | null>(`/api/v1/finance/discounts?page=1&pageSize=${ALL_DISCOUNTS_PAGE_SIZE}`)
  const items = [...(first?.items ?? [])]
  const totalCount = first?.totalCount ?? items.length
  let page = 2
  while (items.length < totalCount && (first?.items?.length ?? 0) > 0) {
    const next = await apiGet<DiscountListResponse | null>(`/api/v1/finance/discounts?page=${page}&pageSize=${ALL_DISCOUNTS_PAGE_SIZE}`)
    const batch = next?.items ?? []
    if (batch.length === 0) break
    items.push(...batch)
    page++
  }
  return items
}

// One page of the master list for its table (?page=&pageSize=&search=),
// newest first. The table pages on the server, 10 rows a call.
export function getDiscountsPaged(page: number, pageSize: number, search = ''): Promise<PaginatedItems<Discount>> {
  if (MOCK_AUTH) return Promise.resolve(mockPage(mockDiscounts, page, pageSize, search, d => `${d.discountCode} ${d.discountName}`))
  return apiGet<PaginatedItems<Discount> | null>(`/api/v1/finance/discounts?${pageQuery(page, pageSize, search)}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

// GET /discounts/dropdown (get-discount-dropdown.md): unpaged, same fields as a
// list row.
export function getDiscountsDropdown(): Promise<Discount[]> {
  if (MOCK_AUTH) return Promise.resolve(mockDiscounts)
  return apiGet<Discount[] | null>('/api/v1/finance/discounts/dropdown').then(data => data ?? [])
}

export function createDiscount(input: DiscountInput): Promise<Discount> {
  if (MOCK_AUTH) {
    const discount: Discount = { discountGuid: crypto.randomUUID(), cop: input.isCorporate ? '1' : null, ...input }
    mockDiscounts.push(discount)
    return Promise.resolve(discount)
  }
  return apiPost<Discount>('/api/v1/finance/discounts', input)
}

export function getDiscountById(guid: string): Promise<Discount> {
  if (MOCK_AUTH) {
    const existing = mockDiscounts.find(d => d.discountGuid === guid)
    if (!existing) return Promise.reject(new Error('Discount not found'))
    return Promise.resolve(existing)
  }
  return apiGet<Discount>(`/api/v1/finance/discounts/${guid}`)
}

// Same payload shape as create (see DiscountInput above).
export function updateDiscount(guid: string, input: DiscountInput): Promise<Discount> {
  if (MOCK_AUTH) {
    const existing = mockDiscounts.find(d => d.discountGuid === guid)
    if (!existing) return Promise.reject(new Error('Discount not found'))
    Object.assign(existing, input, { cop: input.isCorporate ? '1' : null })
    return Promise.resolve(existing)
  }
  return apiPut<Discount>(`/api/v1/finance/discounts/${guid}`, input)
}

// DELETE /api/v1/finance/discounts/{guid} — soft-delete (data: true on success).
export function deleteDiscount(guid: string): Promise<boolean> {
  if (MOCK_AUTH) {
    const index = mockDiscounts.findIndex(d => d.discountGuid === guid)
    if (index === -1) return Promise.reject(new Error('Discount not found'))
    mockDiscounts.splice(index, 1)
    return Promise.resolve(true)
  }
  return apiDelete<boolean>(`/api/v1/finance/discounts/${guid}`)
}
