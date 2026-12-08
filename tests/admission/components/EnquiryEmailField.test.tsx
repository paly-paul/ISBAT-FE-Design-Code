// On-Desk Enquiry: part 2 — Email field and its save hint
// (docs/admission-unit-tests/1-enquiry/ON_DESK_ENQUIRY_UNIT_TESTS.md).
// The code pop-up has its own tests; here it is a stand-in.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

vi.mock('@/components/modals/admission/EnquiryEmailVerifyModal', () => ({
  EnquiryEmailVerifyModal: (p: { isOpen: boolean; email: string; onVerified: (v: unknown) => void; onLimitReached: (e: string) => void; onClose: () => void }) =>
    p.isOpen ? (
      <div role="dialog">code for {p.email}
        <button onClick={() => p.onVerified({ email: p.email, token: 't1', expiresAt: Date.now() + 1000 })}>Code OK</button>
        <button onClick={() => { p.onLimitReached(p.email); p.onClose() }}>Limit</button>
      </div>
    ) : null,
}))

import { EnquiryEmailField, EnquirySaveStatus, isValidEnquiryEmail, isVerifiedFor, VerifiedEmail } from '@/components/EnquiryEmailField'

function Harness({ error }: { error?: string }) {
  const [email, setEmail] = useState('')
  const [verified, setVerified] = useState<VerifiedEmail | null>(null)
  return (
    <>
      <EnquiryEmailField email={email} onEmailChange={setEmail} verified={verified} onVerifiedChange={setVerified} error={error} />
      <EnquirySaveStatus verified={isVerifiedFor(verified, email)} />
    </>
  )
}

const box = () => screen.getByPlaceholderText('candidate@example.com')
afterEach(() => vi.useRealTimers())

describe('isValidEnquiryEmail / isVerifiedFor', () => {
  it('accepts a normal address and rejects blank, malformed or over 50 characters', () => {
    expect(isValidEnquiryEmail(' a@b.co ')).toBe(true)
    expect(isValidEnquiryEmail('')).toBe(false)
    expect(isValidEnquiryEmail('a@b')).toBe(false)
    expect(isValidEnquiryEmail('a'.repeat(45) + '@b.com')).toBe(false)
  })
  it('counts as verified only for the same address (any case) and before it expires', () => {
    const v = { email: 'A@b.com', token: 't', expiresAt: Date.now() + 1000 } as VerifiedEmail
    expect(isVerifiedFor(v, ' a@B.com ')).toBe(true)
    expect(isVerifiedFor(v, 'c@b.com')).toBe(false)
    expect(isVerifiedFor({ ...v, expiresAt: Date.now() - 1 }, 'a@b.com')).toBe(false)
    expect(isVerifiedFor(null, 'a@b.com')).toBe(false)
  })
})

describe('Email field (EnquiryEmailField)', () => {
  it('keeps Verify off until something is typed', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.getByRole('button', { name: /Verify/ })).toBeDisabled()
    await user.type(box(), 'a')
    expect(screen.getByRole('button', { name: /Verify/ })).toBeEnabled()
  })

  it('says "Enter a valid email." instead of sending a code to a bad address', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(box(), 'brian@')
    await user.click(screen.getByRole('button', { name: /Verify/ }))
    expect(screen.getByText('Enter a valid email.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Enter opens the code pop-up, like Verify', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(box(), ' brian@x.com {Enter}')
    expect(screen.getByRole('dialog')).toHaveTextContent('code for brian@x.com')
  })

  it('once verified, locks the email, shows "Verified" and enables saving', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.getByRole('status')).toHaveTextContent('Verify the candidate’s email to enable saving.')
    await user.type(box(), 'brian@x.com')
    await user.click(screen.getByRole('button', { name: /Verify/ }))
    await user.click(screen.getByRole('button', { name: 'Code OK' }))
    expect(box()).toHaveAttribute('readonly')
    expect(screen.getByText('Verified')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Email verified. You can save the enquiry now.')
  })

  it('drops the verification when it expires, and says so', async () => {
    const user = userEvent.setup({ advanceTimers: ms => vi.advanceTimersByTime(ms) })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<Harness />)
    await user.type(box(), 'brian@x.com')
    await user.click(screen.getByRole('button', { name: /Verify/ }))
    await user.click(screen.getByRole('button', { name: 'Code OK' }))
    act(() => { vi.advanceTimersByTime(1500) })
    expect(screen.getByText('Verification expired. Verify the email again to save.')).toBeInTheDocument()
    expect(box()).not.toHaveAttribute('readonly')
  })

  it('after the daily limit, blocks Verify for that email only', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(box(), 'brian@x.com')
    await user.click(screen.getByRole('button', { name: /Verify/ }))
    await user.click(screen.getByRole('button', { name: 'Limit' }))
    expect(screen.getByText('You have reached the OTP limit for this email. Try again tomorrow.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Verify/ })).toBeDisabled()
    await user.type(box(), 'x')
    expect(screen.getByRole('button', { name: /Verify/ })).toBeEnabled()
  })

  it('shows the page’s error for the field', () => {
    render(<Harness error="Verify the email before saving" />)
    expect(screen.getByText('Verify the email before saving')).toBeInTheDocument()
  })
})
