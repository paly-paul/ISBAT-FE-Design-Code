// Admission Dashboard: part 5 "Server requests"
// (docs/admission-unit-tests/0-general/ADMISSION_DASHBOARD_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async o => ({
  ...(await o<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
}))

import { apiGet, AuthError } from '@/lib/api/client'
import { getAdmissionDashboard } from '@/lib/api/admission/dashboard'

const get = vi.mocked(apiGet)
beforeEach(() => { get.mockReset() })

describe('getAdmissionDashboard', () => {
  it('GETs the current admission intake when none is given', async () => {
    get.mockResolvedValue({ intakeCode: 20271 })
    await expect(getAdmissionDashboard()).resolves.toEqual({ intakeCode: 20271 })
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/dashboard')
  })
  it('adds the intake when one is given', async () => {
    get.mockResolvedValue({})
    await getAdmissionDashboard('in 1')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/dashboard?intakeGuid=in%201')
  })
  it('passes the server’s error on', async () => {
    get.mockRejectedValue(new AuthError('validation_error', 'No active admission intake found.'))
    await expect(getAdmissionDashboard()).rejects.toThrow('No active admission intake found.')
  })
})
