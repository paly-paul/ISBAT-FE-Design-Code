// Payment History: cancelling a payment, part 5 "Server requests" and the
// part 1 helpers (docs/finance-unit-tests/3-analytics-finance/PAYMENT_HISTORY_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiPost: vi.fn(),
  post: vi.fn(),
}))

import { apiPost, post } from '@/lib/api/client'
import {
  CANCEL_REASON_MAX,
  cancelAdvanceAdjustment,
  cancelPayment,
  isCancellableCategory,
  isRetryableVerifyError,
} from '@/lib/api/finance/paymentCancel'

const apiPostMock = vi.mocked(apiPost)
const postMock = vi.mocked(post)

beforeEach(() => {
  apiPostMock.mockReset().mockResolvedValue(true)
  postMock.mockReset().mockResolvedValue(true)
})

describe('isCancellableCategory', () => {
  it('categories 1 to 5 can be cancelled', () => {
    for (const c of [1, 2, 3, 4, 5]) expect(isCancellableCategory(c)).toBe(true)
  })
  it('0, 6 and others cannot', () => {
    for (const c of [0, 6, -1, 99]) expect(isCancellableCategory(c)).toBe(false)
  })
})

describe('isRetryableVerifyError', () => {
  it('"… could not be verified. Please try again." is retryable', () => {
    expect(isRetryableVerifyError('The usage of this payment could not be verified. Please try again.')).toBe(true)
    expect(isRetryableVerifyError("The student's semesters could not be verified. Please try again")).toBe(true)
  })
  it('anything else, or nothing, is not', () => {
    expect(isRetryableVerifyError('The resit exam has already started.')).toBe(false)
    expect(isRetryableVerifyError('')).toBe(false)
    expect(isRetryableVerifyError(null)).toBe(false)
  })
})

describe('cancelPayment', () => {
  it('reason limit is 200', () => {
    expect(CANCEL_REASON_MAX).toBe(200)
  })
  it.each([
    [1, '/api/v1/finance/payment-console/payments/g1/cancel'],
    [2, '/api/v1/finance/other-payment/g1/cancel'],
    [5, '/api/v1/finance/advance-payment/g1/cancel'],
  ] as const)('category %i POSTs to %s with the trimmed reason', async (category, path) => {
    await cancelPayment(category, 'g1', '  Wrong student  ')
    expect(apiPostMock).toHaveBeenCalledWith(path, { reason: 'Wrong student' })
    expect(postMock).not.toHaveBeenCalled()
  })
  it.each([
    [3, '/api/v1/finance/nche/payment-nche/g1/cancel'],
    [4, '/api/v1/finance/guild/payment-guild/g1/cancel'],
  ] as const)('category %i (bare true answer) POSTs to %s', async (category, path) => {
    await expect(cancelPayment(category, 'g1', 'Dup')).resolves.toBeUndefined()
    expect(postMock).toHaveBeenCalledWith(path, { reason: 'Dup' })
    expect(apiPostMock).not.toHaveBeenCalled()
  })
  it('encodes the guid', async () => {
    await cancelPayment(1, 'a/b', 'x')
    expect(apiPostMock.mock.calls[0][0]).toBe('/api/v1/finance/payment-console/payments/a%2Fb/cancel')
  })
  it("passes the server's refusal back", async () => {
    apiPostMock.mockRejectedValue(new Error('Payment is already cancelled.'))
    await expect(cancelPayment(1, 'g1', 'x')).rejects.toThrow('Payment is already cancelled.')
  })
})

describe('cancelAdvanceAdjustment', () => {
  it('POSTs to the adjustment cancel route', async () => {
    await cancelAdvanceAdjustment('adj1', ' r ')
    expect(apiPostMock).toHaveBeenCalledWith('/api/v1/finance/advance-payment/adjustments/adj1/cancel', { reason: 'r' })
  })
})
