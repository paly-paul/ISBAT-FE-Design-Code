import { apiDelete, apiGet, apiPost, apiPut } from '../client'
import { mockPage, pageQuery, type PaginatedItems } from '@/lib/pagination'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// UI-facing labels for the backend's ProcBankStatus enum — confirmed against
// Finance/Enums/ProcBankStatuses.bru (GET /api/v1/finance/enums/proc-bank-statuses).
export type ProcBankStatus = 'Active' | 'Inactive'

export const STATUS_VALUES: Record<ProcBankStatus, number> = { Inactive: 1, Active: 2 }
export const STATUS_LABELS: Record<number, ProcBankStatus> = { 1: 'Inactive', 2: 'Active' }

export interface ProcBank {
  procBankGuid: string
  shortCode: string
  bankName: string
  compCode: number
  branchCode: number
  status: number
  accountCode: string
  blocked: boolean
  // References FinanceCurrency.currencyGuid (see lib/api/finance/currency.ts)
  // — a distinct lookup from the academic currency master, which has no guid.
  currencyGuid: string | null
}

export type ProcBankInput = Omit<ProcBank, 'procBankGuid'>

interface ProcBankListResponse {
  items: ProcBank[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

// Backing store used only when NEXT_PUBLIC_AUTH_MOCK is on — GET, POST, PUT,
// and DELETE are all wired to the real endpoints otherwise.
const mockProcBanks: ProcBank[] = [
  { procBankGuid: 'abb369d6-1d7b-45a8-aa8b-464db438d647', shortCode: 'BNK001', bankName: 'DTB-USH', compCode: 10, branchCode: 1, status: 2, accountCode: '0107927927', blocked: false, currencyGuid: null },
]

const PROC_BANKS_LOAD_SIZE = 1000

export function getProcBanks(): Promise<ProcBank[]> {
  if (MOCK_AUTH) return Promise.resolve(mockProcBanks)
  return apiGet<ProcBankListResponse | null>(`/api/v1/finance/proc-banks?page=1&pageSize=${PROC_BANKS_LOAD_SIZE}`).then(data => data?.items ?? [])
}

// One page of the master list for its table (?page=&pageSize=&search=),
// newest first. The table pages on the server, 10 rows a call.
export function getProcBanksPaged(page: number, pageSize: number, search = ''): Promise<PaginatedItems<ProcBank>> {
  if (MOCK_AUTH) return Promise.resolve(mockPage(mockProcBanks, page, pageSize, search, b => `${b.shortCode} ${b.bankName}`))
  return apiGet<PaginatedItems<ProcBank> | null>(`/api/v1/finance/proc-banks?${pageQuery(page, pageSize, search)}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

export interface ProcBankDropdownItem {
  procBankGuid: string
  bankName: string
  shortCode: string
  accountCode: string
}

// GET /api/v1/finance/proc-banks/dropdown (get-proc-bank-dropdown.md):
// unpaged, sorted by name, any signed-in user. activeOnly=true returns only
// Active banks; without it, inactive and blocked banks come back too.
export function getProcBankDropdown(activeOnly: boolean): Promise<ProcBankDropdownItem[]> {
  if (MOCK_AUTH) return Promise.resolve(activeOnly ? mockProcBanks.filter(b => b.status === STATUS_VALUES.Active) : mockProcBanks)
  return apiGet<ProcBankDropdownItem[] | null>(`/api/v1/finance/proc-banks/dropdown${activeOnly ? '?activeOnly=true' : ''}`).then(data => data ?? [])
}

export function getActiveProcBankDropdown(): Promise<ProcBankDropdownItem[]> {
  return getProcBankDropdown(true)
}

export function createProcBank(input: ProcBankInput): Promise<ProcBank> {
  if (MOCK_AUTH) {
    const bank: ProcBank = { procBankGuid: crypto.randomUUID(), ...input }
    mockProcBanks.push(bank)
    return Promise.resolve(bank)
  }
  return apiPost<ProcBank>('/api/v1/finance/proc-banks', input)
}

export function getProcBankById(guid: string): Promise<ProcBank> {
  if (MOCK_AUTH) {
    const existing = mockProcBanks.find(b => b.procBankGuid === guid)
    if (!existing) return Promise.reject(new Error('Bank not found'))
    return Promise.resolve(existing)
  }
  return apiGet<ProcBank>(`/api/v1/finance/proc-banks/${guid}`)
}

// Same payload shape as create (see ProcBankInput above).
export function updateProcBank(guid: string, input: ProcBankInput): Promise<ProcBank> {
  if (MOCK_AUTH) {
    const existing = mockProcBanks.find(b => b.procBankGuid === guid)
    if (!existing) return Promise.reject(new Error('Bank not found'))
    Object.assign(existing, input)
    return Promise.resolve(existing)
  }
  return apiPut<ProcBank>(`/api/v1/finance/proc-banks/${guid}`, input)
}

// DELETE /api/v1/finance/proc-banks/{guid} — soft-delete (data: true on success).
export function deleteProcBank(guid: string): Promise<boolean> {
  if (MOCK_AUTH) {
    const index = mockProcBanks.findIndex(b => b.procBankGuid === guid)
    if (index === -1) return Promise.reject(new Error('Bank not found'))
    mockProcBanks.splice(index, 1)
    return Promise.resolve(true)
  }
  return apiDelete<boolean>(`/api/v1/finance/proc-banks/${guid}`)
}
