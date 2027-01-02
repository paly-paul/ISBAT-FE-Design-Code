// Enquiry Followup Master / Enquiry Followup: part 5 "Server requests"
// (docs/admission-unit-tests/1-enquiry).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
}))

import { apiGet, apiPost } from '@/lib/api/client'
import {
  createEnquiryFollowUp,
  getAllEnquiryFollowUps,
  getEnquiryFollowUps,
  getEnquiryFollowUpsByAdvisor,
} from '@/lib/api/admission/enquiryFollowUp'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)

beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

describe('getEnquiryFollowUps (Followup Master)', () => {
  it('sends page and page size, leaving out an empty search and programme', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
    await getEnquiryFollowUps(1, 10, '  ', '')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiry-followup-master?page=1&pageSize=10')
  })
  it('both lists send the campus', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
    await getEnquiryFollowUps(1, 10, '', 'p1', 'c1')
    expect(get).toHaveBeenLastCalledWith('/api/v1/admissions/enquiry-followup-master?page=1&pageSize=10&programGuid=p1&campusGuid=c1')
    await getEnquiryFollowUpsByAdvisor(1, 10, '', 'p1', 'c1')
    expect(get).toHaveBeenLastCalledWith('/api/v1/admissions/enquiry-followups/getbyadvisor?page=1&pageSize=10&programGuid=p1&campusGuid=c1')
  })
  it('sends the trimmed search and programme', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
    await getEnquiryFollowUps(1, 10, ' Atim ', 'p1')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiry-followup-master?page=1&pageSize=10&search=Atim&programGuid=p1')
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getEnquiryFollowUps(2, 10)).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 10 })
  })
})

describe('getAllEnquiryFollowUps (multi-value column filters)', () => {
  it('walks every page until the total is reached', async () => {
    // Serves 2 full pages plus 3 rows, whatever page size the helper asks for.
    let total = 0
    get.mockImplementation(async (url: string) => {
      const qs = new URL(url, 'http://x').searchParams
      const page = Number(qs.get('page'))
      const pageSize = Number(qs.get('pageSize'))
      total = 2 * pageSize + 3
      const start = (page - 1) * pageSize
      const count = Math.max(0, Math.min(pageSize, total - start))
      const items = Array.from({ length: count }, (_, i) => ({ enquiryGuid: `g${start + i}` }))
      return { items, totalCount: total, pageNumber: page, pageSize }
    })
    const all = await getAllEnquiryFollowUps('x', 'p1')
    expect(get).toHaveBeenCalledTimes(3)
    expect(all).toHaveLength(total)
    expect(new Set(all.map(r => r.enquiryGuid)).size).toBe(total)
    expect(get.mock.calls[0][0]).toContain('search=x&programGuid=p1')
  })
})

describe('getEnquiryFollowUpsByAdvisor (Enquiry Followup)', () => {
  it('GETs the signed-in advisor’s list', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
    await getEnquiryFollowUpsByAdvisor(1, 10, 'ENQ', 'p1')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiry-followups/getbyadvisor?page=1&pageSize=10&search=ENQ&programGuid=p1')
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getEnquiryFollowUpsByAdvisor()).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
  })
})

describe('createEnquiryFollowUp', () => {
  const input = {
    enquiryGuid: 'e1', advisorGuid: 'a1', followUpDate: '2026-12-08', followUpStatusGuid: 'fs1',
    followUpModeGuid: 'fm1', enquiryStatusGuid: 'es1', interestLevelGuid: null, nextFollowDate: null, remarks: 'Called',
  }
  it('POSTs to the Followup Master address', async () => {
    post.mockResolvedValue({})
    await createEnquiryFollowUp(input, 'enquiry-followup-master')
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/enquiry-followup-master', input)
  })
  it('POSTs to the Enquiry Followup address', async () => {
    post.mockResolvedValue({})
    await createEnquiryFollowUp(input, 'enquiry-followups')
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/enquiry-followups', input)
  })
  it('passes a server error back', async () => {
    post.mockRejectedValue(new Error('Remarks too long'))
    await expect(createEnquiryFollowUp(input, 'enquiry-followups')).rejects.toThrow('Remarks too long')
  })
})
