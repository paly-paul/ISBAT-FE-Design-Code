import { apiGet } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// GET /admissions/application-status-lookup
// (erp-docs api/academic-service/admission/application-status-lookup/get-application-status-lookup.md)

export const APP_STATUS_LOOKUP_MIN_SEARCH = 3
export const APP_STATUS_LOOKUP_PAGE_SIZE = 10

export interface ApplicationStatusLookupItem {
  appRefNo: string
  studentName: string | null
  programName: string | null
  // Yet to Submit, Waiting, Submitted, Vetted, Rejected or Registered — shown as received.
  status: string | null
}

export interface ApplicationStatusLookupPage {
  items: ApplicationStatusLookupItem[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const MOCK_STATUSES = ['Yet to Submit', 'Waiting', 'Submitted', 'Vetted', 'Rejected', 'Registered']
const MOCK_NAMES = ['John Doe', 'Grace Nakato', 'Peter Okello', 'Sarah Namubiru', 'David Mugisha', 'Ruth Achieng']
const MOCK_ITEMS: ApplicationStatusLookupItem[] = Array.from({ length: 24 }, (_, i) => ({
  appRefNo: `APP20262/${8500 + i}`,
  studentName: MOCK_NAMES[i % MOCK_NAMES.length],
  programName: i % 5 === 4 ? null : 'Bachelor of Information Technology',
  status: MOCK_STATUSES[i % MOCK_STATUSES.length],
}))

export function lookupApplicationStatus(searchTerm: string, pageNumber: number, pageSize = APP_STATUS_LOOKUP_PAGE_SIZE): Promise<ApplicationStatusLookupPage> {
  if (MOCK_AUTH) {
    const words = searchTerm.toLowerCase().split(/\s+/).filter(Boolean)
    const rows = MOCK_ITEMS.filter(r =>
      r.appRefNo.toLowerCase().includes(searchTerm.toLowerCase())
      || words.every(w => (r.studentName ?? '').toLowerCase().includes(w)))
    const start = (pageNumber - 1) * pageSize
    return new Promise(resolve => setTimeout(() => resolve({ items: rows.slice(start, start + pageSize), totalCount: rows.length, pageNumber, pageSize }), 300))
  }
  const params = new URLSearchParams({ searchTerm, pageNumber: String(pageNumber), pageSize: String(pageSize) })
  return apiGet<ApplicationStatusLookupPage>(`/api/v1/admissions/application-status-lookup?${params.toString()}`)
}
