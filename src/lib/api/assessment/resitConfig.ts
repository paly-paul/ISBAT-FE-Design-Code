import { apiGet, apiPost, apiPut, apiDelete } from '../client'
import { appendGuidParam, isNonEmptyGuid } from './queryParams'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface ResitConfigDto {
  resitConfigGuid: string
  refCode: string | null
  startDate: string | null
  endDate: string | null
  isActive: boolean | null
  academicIntakeGuid: string | null
}

export interface PagedResitConfigResult {
  items: ResitConfigDto[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export interface SaveResitConfigRequest {
  refCode: string
  startDate: string
  endDate: string
  academicIntakeGuid: string
  isActive: boolean
}

let mockSeq = 1
let mockData: ResitConfigDto[] = [
  {
    resitConfigGuid: '281240df-0e06-46dd-9cdb-119745e65f03',
    refCode: 'Resit Spring 2026',
    startDate: '2026-01-06T00:00:00',
    endDate: '2026-03-13T00:00:00',
    isActive: true,
    // Mock current intake (intake.ts's mockIntakes, currentIntake: true) —
    // pages that filter resits by the selected intake (Resit IA Evaluation,
    // Resit Mark Update) otherwise find no resit in mock mode.
    academicIntakeGuid: 'a1b2c3d4-0000-4000-8000-000000000001'
  }
]

export interface ResitConfigsFilterParams {
  isActive?: boolean
  search?: string
  academicIntakeGuids?: string[]
}

export interface ResitConfigDropdownItem {
  resitConfigGuid: string
  refCode: string | null
  academicIntakeGuid: string | null
  isActive: boolean
}

export interface ResitConfigsDropdownParams {
  academicIntakeGuid?: string
  isActive?: boolean
}

/** Lightweight unpaged resit dropdown sorted by refCode (auth-only, no master permission required). */
export function getResitConfigsDropdown(
  params?: ResitConfigsDropdownParams,
): Promise<ResitConfigDropdownItem[]> {
  if (MOCK_AUTH) {
    let filtered = [...mockData]
    if (isNonEmptyGuid(params?.academicIntakeGuid)) {
      const intake = params.academicIntakeGuid.trim()
      filtered = filtered.filter(d => d.academicIntakeGuid === intake)
    }
    if (params?.isActive !== undefined) {
      filtered = filtered.filter(d => Boolean(d.isActive) === params.isActive)
    }
    filtered.sort((a, b) => (a.refCode ?? '').localeCompare(b.refCode ?? '', undefined, { sensitivity: 'base' }))
    return Promise.resolve(
      filtered.map(d => ({
        resitConfigGuid: d.resitConfigGuid,
        refCode: d.refCode,
        academicIntakeGuid: d.academicIntakeGuid,
        isActive: Boolean(d.isActive),
      })),
    )
  }
  const qs = new URLSearchParams()
  appendGuidParam(qs, 'academicIntakeGuid', params?.academicIntakeGuid)
  if (params?.isActive !== undefined) qs.append('isActive', String(params.isActive))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return apiGet<ResitConfigDropdownItem[] | null>(`/api/v1/assessment/resit-configs/dropdown${suffix}`)
    .then(data => data ?? [])
}

export function getResitConfigs(
  page = 1,
  pageSize = 10,
  academicIntakeGuid?: string,
  filters?: ResitConfigsFilterParams,
): Promise<PagedResitConfigResult> {
  const intakeGuids = filters?.academicIntakeGuids?.filter(isNonEmptyGuid) ?? []
  const search = filters?.search?.trim() ?? ''
  if (MOCK_AUTH) {
    let filtered = [...mockData]
    if (intakeGuids.length > 0) {
      filtered = filtered.filter(d => d.academicIntakeGuid && intakeGuids.includes(d.academicIntakeGuid))
    }
    if (academicIntakeGuid) {
      filtered = filtered.filter(d => d.academicIntakeGuid === academicIntakeGuid)
    }
    if (filters?.isActive !== undefined) {
      filtered = filtered.filter(d => Boolean(d.isActive) === filters.isActive)
    }
    if (search) {
      const q = search.toLowerCase()
      filtered = filtered.filter(d => d.refCode?.toLowerCase().includes(q))
    }
    // Sort descending by creation
    filtered.reverse()
    const start = (page - 1) * pageSize
    return Promise.resolve({
      items: filtered.slice(start, start + pageSize),
      totalCount: filtered.length,
      pageNumber: page,
      pageSize,
    })
  }
  const query = new URLSearchParams({ page: page.toString(), pageSize: pageSize.toString() })
  appendGuidParam(query, 'academicIntakeGuid', academicIntakeGuid)
  for (const guid of intakeGuids) appendGuidParam(query, 'academicIntakeGuids', guid)
  if (filters?.isActive !== undefined) query.append('isActive', String(filters.isActive))
  if (search) query.append('search', search)
  return apiGet<PagedResitConfigResult | null>(`/api/v1/assessment/resit-configs?${query.toString()}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

export function getResitConfigById(guid: string): Promise<ResitConfigDto> {
  if (MOCK_AUTH) {
    const found = mockData.find(d => d.resitConfigGuid === guid)
    if (!found) return Promise.reject(new Error('Not found'))
    return Promise.resolve(found)
  }
  return apiGet<ResitConfigDto>(`/api/v1/assessment/resit-configs/${guid}`)
}

export function createResitConfig(input: SaveResitConfigRequest): Promise<ResitConfigDto> {
  if (MOCK_AUTH) {
    const exists = mockData.find(d => d.refCode?.toLowerCase() === input.refCode.toLowerCase())
    if (exists) return Promise.reject(new Error('refCode already in use by a non-deleted resit config'))

    if (input.isActive) {
      mockData.forEach(d => { d.isActive = false })
    }

    const newItem: ResitConfigDto = {
      resitConfigGuid: `mock-resit-${mockSeq++}`,
      refCode: input.refCode,
      startDate: input.startDate,
      endDate: input.endDate,
      isActive: input.isActive,
      academicIntakeGuid: input.academicIntakeGuid
    }
    mockData.push(newItem)
    return Promise.resolve(newItem)
  }
  return apiPost<ResitConfigDto>('/api/v1/assessment/resit-configs', input)
}

export function updateResitConfig(guid: string, input: SaveResitConfigRequest): Promise<ResitConfigDto> {
  if (MOCK_AUTH) {
    const exists = mockData.find(d => d.resitConfigGuid !== guid && d.refCode?.toLowerCase() === input.refCode.toLowerCase())
    if (exists) return Promise.reject(new Error('refCode already in use by a different resit config'))

    const found = mockData.find(d => d.resitConfigGuid === guid)
    if (!found) return Promise.reject(new Error('Not found'))

    if (input.isActive) {
      mockData.forEach(d => { if (d.resitConfigGuid !== guid) d.isActive = false })
    }

    found.refCode = input.refCode
    found.startDate = input.startDate
    found.endDate = input.endDate
    found.isActive = input.isActive
    found.academicIntakeGuid = input.academicIntakeGuid
    return Promise.resolve(found)
  }
  return apiPut<ResitConfigDto>(`/api/v1/assessment/resit-configs/${guid}`, input)
}

export function deleteResitConfig(guid: string): Promise<boolean> {
  if (MOCK_AUTH) {
    mockData = mockData.filter(d => d.resitConfigGuid !== guid)
    return Promise.resolve(true)
  }
  return apiDelete<boolean>(`/api/v1/assessment/resit-configs/${guid}`)
}
