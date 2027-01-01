// On-Desk Enquiry / Enquiry List: part 5 "Server requests" and part 1
// helpers (docs/admission-unit-tests/1-enquiry).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
}))

import { apiGet, apiPost, apiPut } from '@/lib/api/client'
import {
  createEnquiry,
  formatEnquiryPhone,
  getEnquiries,
  getEnquiryById,
  getEnquiryCounts,
  getEnquiryDropdown,
  getEnquiryGenders,
  requestEnquiryEmailOtp,
  updateEnquiry,
  verifyEnquiryEmailOtp,
} from '@/lib/api/admission/enquiry'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)
const put = vi.mocked(apiPut)

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  put.mockReset()
})

describe('formatEnquiryPhone', () => {
  it('joins the dial code and number', () => {
    expect(formatEnquiryPhone({ mobile: '772456789', mobileDialCode: '+256' })).toBe('+256 772456789')
  })
  it('adds the + to a bare dial code', () => {
    expect(formatEnquiryPhone({ mobile: '772456789', mobileDialCode: '256' })).toBe('+256 772456789')
  })
  it('shows just the number when there is no dial code', () => {
    expect(formatEnquiryPhone({ mobile: '772456789', mobileDialCode: null })).toBe('772456789')
  })
  it('ignores a dial code that is not a number', () => {
    expect(formatEnquiryPhone({ mobile: '772456789', mobileDialCode: 'UG' })).toBe('772456789')
  })
})

describe('createEnquiry', () => {
  it('POSTs the form to /api/v1/admissions/enquiries', async () => {
    post.mockResolvedValue({ enquiryGuid: 'g1', enquiryCode: 'EQ20261/1' })
    const input = { studentName: 'Nakato Sarah', email: 'a@b.com' } as never
    await expect(createEnquiry(input)).resolves.toMatchObject({ enquiryCode: 'EQ20261/1' })
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/enquiries', input)
  })
  it('passes a server error back to the page', async () => {
    post.mockRejectedValue(new Error('Phone already exists'))
    await expect(createEnquiry({} as never)).rejects.toThrow('Phone already exists')
  })
})

describe('getEnquiryGenders', () => {
  it('GETs the gender list', async () => {
    get.mockResolvedValue([{ value: 0, name: 'Male' }])
    await expect(getEnquiryGenders()).resolves.toEqual([{ value: 0, name: 'Male' }])
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enums/genders')
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getEnquiryGenders()).resolves.toEqual([])
  })
})

describe('email OTP', () => {
  it('requests a code for the trimmed email', async () => {
    post.mockResolvedValue({ challengeToken: 'c1', maskedEmail: 'na***@x.com', expiryMinutes: 10 })
    await requestEnquiryEmailOtp('  nakato@x.com ')
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/enquiries/email-otp/request', { email: 'nakato@x.com' })
  })
  it('verifies the code with the email and challenge', async () => {
    post.mockResolvedValue({ verificationToken: 'v1', validityMinutes: 30 })
    await expect(verifyEnquiryEmailOtp(' nakato@x.com', 'c1', '123456')).resolves.toEqual({ verificationToken: 'v1', validityMinutes: 30 })
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/enquiries/email-otp/verify', { email: 'nakato@x.com', challengeToken: 'c1', otp: '123456' })
  })
  it('uses the payment page’s own OTP endpoints when asked', async () => {
    post.mockResolvedValue({})
    await requestEnquiryEmailOtp('a@x.com', 'application-payments')
    await verifyEnquiryEmailOtp('a@x.com', 'c1', '123456', 'application-payments')
    expect(post.mock.calls.map(c => c[0])).toEqual([
      '/api/v1/admissions/application-payments/email-otp/request',
      '/api/v1/admissions/application-payments/email-otp/verify',
    ])
  })
  it('passes a wrong-code error back', async () => {
    post.mockRejectedValue(new Error('Invalid or expired OTP.'))
    await expect(verifyEnquiryEmailOtp('a@b.com', 'c1', '000000')).rejects.toThrow('Invalid or expired OTP.')
  })
})

describe('getEnquiries', () => {
  it('sends page and page size, and leaves out empty filters', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
    await getEnquiries(1, 10, '   ', '', '')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiries?page=1&pageSize=10')
  })
  it('sends the search, status, intake and extra filters', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 2, pageSize: 20 })
    await getEnquiries(2, 20, ' Nakato ', 'st1', 'in1', { programGuid: 'p1', campusGuid: 'c1', enquirySourceName: 'Walk' })
    const url = new URL(get.mock.calls[0][0] as string, 'http://x')
    expect(url.pathname).toBe('/api/v1/admissions/enquiries')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: '2', pageSize: '20', search: 'Nakato', enquiryStatusGuid: 'st1', intakeGuid: 'in1',
      programGuid: 'p1', campusGuid: 'c1', enquirySourceName: 'Walk',
    })
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getEnquiries(3, 10)).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 3, pageSize: 10 })
  })
})

describe('getEnquiryCounts', () => {
  it('GETs the counts with no query string when there are no filters', async () => {
    get.mockResolvedValue({ totalCount: 5 })
    await getEnquiryCounts()
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiries/counts')
  })
  it('sends the list filters', async () => {
    get.mockResolvedValue({ totalCount: 5 })
    await getEnquiryCounts({ intakeGuid: 'in1', search: ' ab ', campusGuid: 'c1' })
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiries/counts?intakeGuid=in1&search=ab&campusGuid=c1')
  })
  it('returns zero counts when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getEnquiryCounts()).resolves.toEqual({ totalCount: 0, convertedCount: 0, closedCount: 0, pendingFollowUpCount: 0 })
  })
})

describe('getEnquiryDropdown', () => {
  it('GETs the enquiry picker options for the trimmed search', async () => {
    const items = [{ enquiryGuid: 'g1', enquiryCode: 'EQ20261/7', studentName: 'Atim Connie' }]
    get.mockResolvedValue(items)
    await expect(getEnquiryDropdown(' Atim C ')).resolves.toEqual(items)
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiries/dropdown?search=Atim+C')
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getEnquiryDropdown('abc')).resolves.toEqual([])
  })
})

describe('getEnquiryById / updateEnquiry', () => {
  it('uses the enquiry-list address by default', async () => {
    get.mockResolvedValue({ enquiryGuid: 'g1' })
    await getEnquiryById('g1')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiries/g1')
  })
  it('uses the follow-up page address for that scope', async () => {
    get.mockResolvedValue({ enquiryGuid: 'g1' })
    await getEnquiryById('g1', 'enquiry-followups')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/enquiry-followups/enquiries/g1')
  })
  it('PUTs the editable fields to the scope address', async () => {
    put.mockResolvedValue({ enquiryGuid: 'g1' })
    const input = { advisorGuid: 'a1', programGuid: 'p1', campusGuid: 'c1', gender: 1 }
    await updateEnquiry('g1', input, 'enquiry-followup-master')
    expect(put).toHaveBeenCalledWith('/api/v1/admissions/enquiry-followup-master/enquiries/g1', input)
  })
})
