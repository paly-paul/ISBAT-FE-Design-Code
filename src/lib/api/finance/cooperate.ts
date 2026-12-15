import { apiDelete, apiGet, apiPost, apiPut } from '../client'
import { mockPage, pageQuery, type PaginatedItems } from '@/lib/pagination'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface Cooperate {
  cooperateGuid: string
  cooperateCode: string
  cooperateName: string
}

export type CooperateInput = Omit<Cooperate, 'cooperateGuid'>

interface CooperateListResponse {
  items: Cooperate[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

// Backing store used only when NEXT_PUBLIC_AUTH_MOCK is on — GET, POST, PUT,
// and DELETE are all wired to the real endpoints otherwise.
const mockCooperates: Cooperate[] = [
  { cooperateGuid: '73153235-907c-4ec9-a35a-2a167d86bfb5', cooperateCode: 'CO-001', cooperateName: 'SYBYL' },
]

// GET /cooperates is paged (get-cooperates.md: ?page default 1, ?pageSize
// default 10, no upper bound) and has no search param. Callers want the
// whole list — the Cooperates page pages and searches it client-side, and
// Discount Allocation's Corporate dropdown lists every one — so ask for it
// in one page; without an explicit pageSize only the first 10 come back.
const ALL_COOPERATES_PAGE_SIZE = 1000

export function getCooperates(): Promise<Cooperate[]> {
  if (MOCK_AUTH) return Promise.resolve(mockCooperates)
  return apiGet<CooperateListResponse | null>(`/api/v1/finance/cooperates?page=1&pageSize=${ALL_COOPERATES_PAGE_SIZE}`).then(data => data?.items ?? [])
}

// One page of the master list for its table (?page=&pageSize=&search=),
// newest first. The table pages on the server, 10 rows a call.
export function getCooperatesPaged(page: number, pageSize: number, search = ''): Promise<PaginatedItems<Cooperate>> {
  if (MOCK_AUTH) return Promise.resolve(mockPage(mockCooperates, page, pageSize, search, c => `${c.cooperateCode} ${c.cooperateName}`))
  return apiGet<PaginatedItems<Cooperate> | null>(`/api/v1/finance/cooperates?${pageQuery(page, pageSize, search)}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

// GET /cooperates/dropdown?search= — login only, for pickers outside the
// Cooperates master (the paged list above needs that page's permission and
// 403'd on Discount Allocation). Requested from the backend 2026-12-03, not
// in erp-docs yet, so fields are read under either naming the other
// dropdowns use: the entity's own names, or guid / code / name.
export function getCooperatesDropdown(search = ''): Promise<Cooperate[]> {
  const q = search.trim()
  if (MOCK_AUTH) return Promise.resolve(mockCooperates.filter(c => `${c.cooperateCode} ${c.cooperateName}`.toLowerCase().includes(q.toLowerCase())))
  type Raw = { cooperateGuid?: string; guid?: string; cooperateCode?: string | null; code?: string | null; cooperateName?: string | null; name?: string | null }
  return apiGet<Raw[] | null>(`/api/v1/finance/cooperates/dropdown${q ? `?search=${encodeURIComponent(q)}` : ''}`)
    .then(rows => (rows ?? []).map(r => ({
      cooperateGuid: r.cooperateGuid ?? r.guid ?? '',
      cooperateCode: r.cooperateCode ?? r.code ?? '',
      cooperateName: r.cooperateName ?? r.name ?? '',
    })).filter(r => r.cooperateGuid))
}

export function createCooperate(input: CooperateInput): Promise<Cooperate> {
  if (MOCK_AUTH) {
    const cooperate: Cooperate = { cooperateGuid: crypto.randomUUID(), ...input }
    mockCooperates.push(cooperate)
    return Promise.resolve(cooperate)
  }
  return apiPost<Cooperate>('/api/v1/finance/cooperates', input)
}

export function getCooperateById(guid: string): Promise<Cooperate> {
  if (MOCK_AUTH) {
    const existing = mockCooperates.find(c => c.cooperateGuid === guid)
    if (!existing) return Promise.reject(new Error('Cooperate not found'))
    return Promise.resolve(existing)
  }
  return apiGet<Cooperate>(`/api/v1/finance/cooperates/${guid}`)
}

// Same payload shape as create (see CooperateInput above).
export function updateCooperate(guid: string, input: CooperateInput): Promise<Cooperate> {
  if (MOCK_AUTH) {
    const existing = mockCooperates.find(c => c.cooperateGuid === guid)
    if (!existing) return Promise.reject(new Error('Cooperate not found'))
    Object.assign(existing, input)
    return Promise.resolve(existing)
  }
  return apiPut<Cooperate>(`/api/v1/finance/cooperates/${guid}`, input)
}

// DELETE /api/v1/finance/cooperates/{guid} — soft-delete (data: true on success).
export function deleteCooperate(guid: string): Promise<boolean> {
  if (MOCK_AUTH) {
    const index = mockCooperates.findIndex(c => c.cooperateGuid === guid)
    if (index === -1) return Promise.reject(new Error('Cooperate not found'))
    mockCooperates.splice(index, 1)
    return Promise.resolve(true)
  }
  return apiDelete<boolean>(`/api/v1/finance/cooperates/${guid}`)
}
