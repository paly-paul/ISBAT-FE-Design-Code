// "Mock mode is on" rows (Dashboard, On-Desk Enquiry and Enquiry Followup Master, part 5).
// The API modules read NEXT_PUBLIC_AUTH_MOCK when they load, so it is switched
// on before the imports run. Every other API test runs with it off.
import { afterAll, describe, expect, it, vi } from 'vitest'

const saved = vi.hoisted(() => {
  const was = process.env.NEXT_PUBLIC_AUTH_MOCK
  process.env.NEXT_PUBLIC_AUTH_MOCK = 'true'
  return was
})
afterAll(() => { process.env.NEXT_PUBLIC_AUTH_MOCK = saved })

vi.mock('@/lib/api/client', async o => ({
  ...(await o<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(),
}))

import { apiGet, apiPost, apiPut } from '@/lib/api/client'
import { createEnquiry, getEnquiryGenders, requestEnquiryEmailOtp, verifyEnquiryEmailOtp } from '@/lib/api/admission/enquiry'
import { getAdmissionDashboard } from '@/lib/api/admission/dashboard'
import { createEnquiryFollowUp } from '@/lib/api/admission/enquiryFollowUp'

function nothingSent() {
  expect(apiGet).not.toHaveBeenCalled()
  expect(apiPost).not.toHaveBeenCalled()
  expect(apiPut).not.toHaveBeenCalled()
}

describe('mock mode', () => {
  it('Dashboard: returns sample figures and sends nothing', async () => {
    const d = await getAdmissionDashboard()
    expect(d.sourceMix.totalApplicants).toBeGreaterThan(0)
    expect(d.conversion.steps).toHaveLength(5)
    nothingSent()
  })

  it('On-Desk: returns fake genders, codes and a saved enquiry, and sends nothing', async () => {
    expect((await getEnquiryGenders()).length).toBeGreaterThan(0)
    const { challengeToken } = await requestEnquiryEmailOtp('brian@x.com')
    const { verificationToken } = await verifyEnquiryEmailOtp('brian@x.com', challengeToken, '123456')
    const saved = await createEnquiry({
      intakeGuid: 'in1', campusGuid: 'c1', enquirySourceGuid: 's1', studentName: 'Brian Kamya', enquiryDate: '2026-12-08T00:00:00',
      mobile: '772123456', mobileCountryGuid: 'ug', email: 'brian@x.com', emailVerificationToken: verificationToken, countryGuid: 'ug',
      dob: '2000-01-01T00:00:00', gender: 0, remarks: null, programGuid: 'p1', isbatSourceGuid: null, sourceName: null, enquiryTag: null,
    } as Parameters<typeof createEnquiry>[0])
    expect(saved.enquiryCode).toMatch(/^EQ-MOCK-/)
    nothingSent()
  })

  it('On-Desk: a wrong code is still refused', async () => {
    const { challengeToken } = await requestEnquiryEmailOtp('ann@x.com')
    await expect(verifyEnquiryEmailOtp('ann@x.com', challengeToken, '000000')).rejects.toThrow('Invalid or expired OTP.')
    nothingSent()
  })

  it('Followup Master: returns a new fake follow-up and sends nothing', async () => {
    const input = {
      enquiryGuid: 'e1', advisorGuid: 'a1', followUpDate: '2026-12-08', followUpStatusGuid: 'fs1',
      followUpModeGuid: 'fm1', enquiryStatusGuid: 'es1', interestLevelGuid: null, nextFollowDate: null, remarks: 'Called',
    }
    const made = await createEnquiryFollowUp(input, 'enquiry-followup-master') as Record<string, unknown>
    expect(made).toEqual(expect.objectContaining({ ...input, enquiryFollowUpGuid: expect.any(String) }))
    nothingSent()
  })
})
