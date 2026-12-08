// On-Desk Enquiry: part 2 — Email code pop-up
// (docs/admission-unit-tests/1-enquiry/ON_DESK_ENQUIRY_UNIT_TESTS.md).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { fakeMutation, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const requestOtp = fakeMutation<string>()
const verifyOtp = fakeMutation()
vi.mock('@/hooks/admission/useEnquiries', () => ({
  useRequestEnquiryEmailOtp: () => requestOtp,
  useVerifyEnquiryEmailOtp: () => verifyOtp,
}))

import { EnquiryEmailVerifyModal } from '@/components/modals/admission/EnquiryEmailVerifyModal'

const challenge = { challengeToken: 'c1', maskedEmail: 'na***@x.com', expiryMinutes: 10 }

beforeEach(() => {
  for (const m of [requestOtp, verifyOtp]) { m.mutate.mockReset(); m.isPending = false }
  requestOtp.succeedWith(challenge)
  requestOtp.mutate.mockImplementation((_v, o) => o?.onSuccess?.(challenge))
  verifyOtp.mutate.mockImplementation((_v, o) => o?.onSuccess?.({ verificationToken: 'v1', validityMinutes: 30 }))
})
afterEach(() => vi.useRealTimers())

function open() {
  const props = { onClose: vi.fn(), onVerified: vi.fn(), onLimitReached: vi.fn() }
  const r = renderUi(<EnquiryEmailVerifyModal isOpen email="nakato@x.com" studentName="Nakato" {...props} />)
  return { ...r, ...props }
}

async function enterCode(user: ReturnType<typeof open>['user'], code: string) {
  await user.click(document.querySelectorAll('.eq-otp input')[0] as HTMLElement)
  await user.keyboard(code)
}

describe('Email code pop-up (EnquiryEmailVerifyModal)', () => {
  it('sends a code as soon as it opens', () => {
    open()
    expect(requestOtp.mutate).toHaveBeenCalledWith('nakato@x.com', expect.any(Object))
    expect(screen.getByText('na***@x.com')).toBeInTheDocument()
  })

  it('shows "Sending a 6-digit code…" while the first code is on its way', () => {
    requestOtp.mutate.mockImplementation(() => {})
    requestOtp.isPending = true
    open()
    expect(screen.getByText('Sending a 6-digit code…')).toBeInTheDocument()
  })

  it('makes the user wait before asking for a new code', () => {
    open()
    expect(screen.getByRole('button', { name: 'Resend in 30s' })).toBeDisabled()
  })

  it('offers "Send a new code" once the countdown finishes', () => {
    vi.useFakeTimers()
    render(<EnquiryEmailVerifyModal isOpen email="nakato@x.com" onClose={vi.fn()} onVerified={vi.fn()} onLimitReached={vi.fn()} />)
    for (let i = 0; i < 30; i++) act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeEnabled()
  })

  it('keeps Verify disabled until all 6 digits are in', async () => {
    const { user } = open()
    const verify = screen.getByRole('button', { name: /^Verify$/ })
    expect(verify).toBeDisabled()
    await enterCode(user, '12345')
    expect(verify).toBeDisabled()
    await user.keyboard('6')
    expect(verify).toBeEnabled()
  })

  it('verifies the right code and hands the token back', async () => {
    const { user, onVerified } = open()
    await enterCode(user, '123456')
    await user.click(screen.getByRole('button', { name: /^Verify$/ }))
    expect(verifyOtp.mutate).toHaveBeenCalledWith({ email: 'nakato@x.com', challengeToken: 'c1', otp: '123456' }, expect.any(Object))
    expect(onVerified).toHaveBeenCalledWith(expect.objectContaining({ email: 'nakato@x.com', token: 'v1' }))
  })

  it('says the code is wrong or expired, and clears the boxes', async () => {
    verifyOtp.mutate.mockImplementation((_v, o) => o?.onError?.(new AuthError('bad_request', 'Invalid or expired OTP.')))
    const { user } = open()
    await enterCode(user, '000000')
    await user.click(screen.getByRole('button', { name: /^Verify$/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('Wrong or expired code. Check it and try again, or send a new code.')
    expect((document.querySelector('.eq-otp input') as HTMLInputElement).value).toBe('')
  })

  it('reports the daily limit and stops offering a resend', () => {
    requestOtp.mutate.mockImplementation((_v, o) => o?.onError?.(new AuthError('too_many_requests', 'Too many')))
    const { onLimitReached } = open()
    expect(screen.getByRole('alert')).toHaveTextContent('You have reached the OTP limit for this email. Try again tomorrow.')
    expect(onLimitReached).toHaveBeenCalledWith('nakato@x.com')
    expect(screen.queryByText(/Didn.t get it/)).not.toBeInTheDocument()
  })

  it('says the code couldn\'t be sent on any other failure', () => {
    requestOtp.mutate.mockImplementation((_v, o) => o?.onError?.(new Error('')))
    open()
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t send the code. Please try again.')
  })

  it('closes on ✕ / Cancel without verifying', async () => {
    const { user, onClose, onVerified } = open()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(onVerified).not.toHaveBeenCalled()
  })
})
