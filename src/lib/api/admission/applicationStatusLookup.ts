import { apiGet } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export const MIN_APPLICATION_STATUS_SEARCH_LENGTH = 3
export const DEFAULT_APPLICATION_STATUS_PAGE_SIZE = 10
export const MAX_APPLICATION_STATUS_PAGE_SIZE = 50

export type ApplicationLookupStatus =
  | 'Yet to Submit'
  | 'Waiting'
  | 'Submitted'
  | 'Vetted'
  | 'Rejected'
  | 'Registered'

export interface ApplicationStatusLookupItem {
  appRefNo: string
  studentName: string | null
  programName: string | null
  status: ApplicationLookupStatus | null
}

export interface ApplicationStatusLookupResponse {
  items: ApplicationStatusLookupItem[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export interface ApplicationStatusLookupParams {
  searchTerm: string
  pageNumber?: number
  pageSize?: number
}

/**
 * Queries GET /api/v1/admissions/application-status-lookup for admission advisors.
 * Requires searchTerm to have at least 3 non-whitespace characters.
 */
export function getApplicationStatusLookup({
  searchTerm,
  pageNumber = 1,
  pageSize = DEFAULT_APPLICATION_STATUS_PAGE_SIZE,
}: ApplicationStatusLookupParams): Promise<ApplicationStatusLookupResponse> {
  const trimmed = searchTerm.trim()
  if (trimmed.length < MIN_APPLICATION_STATUS_SEARCH_LENGTH) {
    return Promise.reject(new Error(`Enter at least ${MIN_APPLICATION_STATUS_SEARCH_LENGTH} characters to search.`))
  }

  const safePage = Math.max(1, Math.trunc(pageNumber) || 1)
  const safePageSize = Math.min(Math.max(1, Math.trunc(pageSize) || DEFAULT_APPLICATION_STATUS_PAGE_SIZE), MAX_APPLICATION_STATUS_PAGE_SIZE)

  if (MOCK_AUTH) {
    return Promise.resolve({
      items: [],
      totalCount: 0,
      pageNumber: safePage,
      pageSize: safePageSize,
    })
  }

  const qs = new URLSearchParams({
    searchTerm: trimmed,
    pageNumber: String(safePage),
    pageSize: String(safePageSize),
  })

  return apiGet<ApplicationStatusLookupResponse | null>(`/api/v1/admissions/application-status-lookup?${qs.toString()}`)
    .then(data => ({
      items: data?.items ?? [],
      totalCount: data?.totalCount ?? 0,
      pageNumber: data?.pageNumber ?? safePage,
      pageSize: data?.pageSize ?? safePageSize,
    }))
}
