import { apiGet, apiPost } from '../client'
import { fetchAllPages } from '@/lib/pagination'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Enquiry Followup Master has its own list/create routes (2026-11-24) with the
// same parameters, body and response as /enquiry-followups, under its own
// permission. Enquiry Followup keeps /enquiry-followups.
export type FollowUpScope = 'enquiry-followups' | 'enquiry-followup-master'

// Confirmed via a real GET /api/v1/admissions/enquiry-followups response.
// Notably different from Enquiry's own list shape: this one resolves
// enquiryStatus/followUpStatus/enquirySource into name strings server-side
// rather than leaving raw ints — so unlike enquiry.ts, there's nothing to
// resolve client-side here. There is no numeric id on this DTO at all
// (no intEnquiry).
export interface EnquiryFollowUpListItem {
  enquiryGuid: string
  enquiryCode: string
  enquiryDate: string
  studentName: string
  nextFollowDate: string | null
  enquiryStatusName: string | null
  followUpStatusName: string | null
  enquirySourceName: string | null
  programGuid: string | null
  programName: string | null
  programCode: string | null
}

interface EnquiryFollowUpListResult {
  items: EnquiryFollowUpListItem[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const mockEnquiryFollowUps: EnquiryFollowUpListItem[] = [
  {
    enquiryGuid: '351de06e-11db-4a01-9634-11d647348b7d', enquiryCode: 'EQ20212/1', enquiryDate: '2026-07-12T00:00:00',
    studentName: 'Mock Student', nextFollowDate: null, enquiryStatusName: 'Required Next Follow Up (RNF)',
    followUpStatusName: 'Call Back', enquirySourceName: 'Facebook', programGuid: null, programName: null, programCode: null,
  },
]

// search is forwarded to the endpoint's own ?search= param — confirmed live
// against the real backend (search=<name substring> narrows totalCount from
// 826 down to an exact match; a nonsense query returns totalCount: 0), same
// convention as getEmployees/getSkills/getBatches.
// programGuid and campusGuid (get-enquiry-followup-master.md) narrow to one
// programme / campus server-side, exact match.
export function getEnquiryFollowUps(page = 1, pageSize = 10, search = '', programGuid = '', campusGuid = ''): Promise<EnquiryFollowUpListResult> {
  if (MOCK_AUTH) {
    const q = search.trim().toLowerCase()
    const filtered = mockEnquiryFollowUps.filter(r =>
      (!q || `${r.enquiryCode} ${r.studentName}`.toLowerCase().includes(q)) &&
      (!programGuid || r.programGuid === programGuid))
    const start = (page - 1) * pageSize
    return Promise.resolve({
      items: filtered.slice(start, start + pageSize),
      totalCount: filtered.length,
      pageNumber: page,
      pageSize,
    })
  }
  const q = search.trim()
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (q) params.set('search', q)
  if (programGuid) params.set('programGuid', programGuid)
  if (campusGuid) params.set('campusGuid', campusGuid)
  return apiGet<EnquiryFollowUpListResult | null>(`/api/v1/admissions/enquiry-followup-master?${params}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

// Fetches across pages when column filters without backend query params
// (Enquiry Status, Follow-up Status, Source) are active so matching rows on
// later pages are never missed.
export function getAllEnquiryFollowUps(search = '', programGuid = '', campusGuid = ''): Promise<EnquiryFollowUpListItem[]> {
  return fetchAllPages((page, pageSize) => getEnquiryFollowUps(page, pageSize, search, programGuid, campusGuid))
}

// Confirmed via GetByAdvisor.bru: same PagedResult<EnquiryFollowUpListDto>
// shape as getEnquiryFollowUps, just scoped server-side to the
// currently-authenticated advisor (no advisorGuid param to pass).
// programGuid and campusGuid (get-enquiry-followups-by-advisor.md) narrow to
// one programme / campus server-side, exact match.
export function getEnquiryFollowUpsByAdvisor(page = 1, pageSize = 10, search = '', programGuid = '', campusGuid = ''): Promise<EnquiryFollowUpListResult> {
  if (MOCK_AUTH) {
    const q = search.toLowerCase()
    const items = mockEnquiryFollowUps.filter(f =>
      (!q || `${f.enquiryCode} ${f.studentName}`.toLowerCase().includes(q)) &&
      (!programGuid || f.programGuid === programGuid))
    const start = (page - 1) * pageSize
    return Promise.resolve({ items: items.slice(start, start + pageSize), totalCount: items.length, pageNumber: page, pageSize })
  }
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (search) params.set('search', search)
  if (programGuid) params.set('programGuid', programGuid)
  if (campusGuid) params.set('campusGuid', campusGuid)
  return apiGet<EnquiryFollowUpListResult | null>(`/api/v1/admissions/enquiry-followups/getbyadvisor?${params}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

// CreateEnquiryFollowUpRequest (post-enquiry-followup.md): every reference is
// the master's guid. followUpDate must be today's UTC date; nextFollowDate,
// when sent, today or later; remarks at most 300 chars.
export interface EnquiryFollowUpInput {
  enquiryGuid: string
  advisorGuid: string
  followUpDate: string
  followUpStatusGuid: string
  followUpModeGuid: string
  enquiryStatusGuid: string
  interestLevelGuid: string | null
  nextFollowDate: string | null
  remarks: string | null
}

export function createEnquiryFollowUp(input: EnquiryFollowUpInput, scope: FollowUpScope): Promise<unknown> {
  if (MOCK_AUTH) {
    return Promise.resolve({ enquiryFollowUpGuid: crypto.randomUUID(), ...input })
  }
  return apiPost<unknown>(`/api/v1/admissions/${scope}`, input)
}
