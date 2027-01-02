import { apiDelete, apiGet, apiPost, apiPut } from '../client'
import { mockPage, type PaginatedItems } from '@/lib/pagination'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// The kind of payment a student chooses when paying online (Tuition, Hostel).
// Only a name: there is no code, status or ordering (service-types-page.md).
export interface ServiceType {
  serviceTypeGuid: string
  serviceName: string
}

export type ServiceTypeInput = Omit<ServiceType, 'serviceTypeGuid'>

const BASE = '/api/v1/finance/service-types'

const mockServiceTypes: ServiceType[] = [
  { serviceTypeGuid: '3e6d0c58-6c0a-4a43-9a58-0f3b2f6d1a11', serviceName: 'Hostel' },
  { serviceTypeGuid: '3e6d0c58-6c0a-4a43-9a58-0f3b2f6d1a12', serviceName: 'Tuition' },
]

function mockFind(guid: string): ServiceType | undefined {
  return mockServiceTypes.find(s => s.serviceTypeGuid === guid)
}

// GET /service-types (get-service-types.md): paged, ordered by name. It takes
// page and pageSize only, so the page has no search box.
export function getServiceTypesPaged(page: number, pageSize: number): Promise<PaginatedItems<ServiceType>> {
  if (MOCK_AUTH) {
    const sorted = [...mockServiceTypes].sort((a, b) => a.serviceName.localeCompare(b.serviceName))
    return Promise.resolve(mockPage(sorted, page, pageSize, '', s => s.serviceName))
  }
  return apiGet<PaginatedItems<ServiceType> | null>(`${BASE}?page=${page}&pageSize=${pageSize}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

export function createServiceType(input: ServiceTypeInput): Promise<ServiceType> {
  if (MOCK_AUTH) {
    const created: ServiceType = { serviceTypeGuid: crypto.randomUUID(), ...input }
    mockServiceTypes.push(created)
    return Promise.resolve(created)
  }
  return apiPost<ServiceType>(BASE, input)
}

export function updateServiceType(guid: string, input: ServiceTypeInput): Promise<ServiceType> {
  if (MOCK_AUTH) {
    const existing = mockFind(guid)
    if (!existing) return Promise.reject(new Error('Service type not found.'))
    Object.assign(existing, input)
    return Promise.resolve(existing)
  }
  return apiPut<ServiceType>(`${BASE}/${guid}`, input)
}

// Soft delete; refused (400) while an online payment uses the service type.
export function deleteServiceType(guid: string): Promise<boolean> {
  if (MOCK_AUTH) {
    const existing = mockFind(guid)
    if (!existing) return Promise.reject(new Error('Service type not found.'))
    mockServiceTypes.splice(mockServiceTypes.indexOf(existing), 1)
    return Promise.resolve(true)
  }
  return apiDelete<boolean>(`${BASE}/${guid}`)
}
