import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../helpers/ui'

const m = vi.hoisted(() => ({ post: vi.fn(), postMsg: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push }) }))
vi.mock('@/lib/api/client', async () => ({
  ...(await vi.importActual<object>('@/lib/api/client')),
  apiPost: m.post,
  apiPostWithMessage: m.postMsg,
}))
import ActivatePage from '@/app/login/activate/employee-user/page'
import ForgotPage from '@/app/login/forgot/page'
import StaffLoginPage from '@/app/login/staff/page'
import { AuthError } from '@/lib/api/client'

const FORGOT = '/api/v1/users/auth/forgot-password'
const RESET = '/api/v1/users/auth/reset-password'
const activation = { username: 'jane.doe@isbat.ac.ug', isActivation: true }

beforeEach(() => {
  vi.clearAllMocks()
  m.post.mockReset().mockResolvedValue({ maskedEmail: 'th***@isbat.ac.ug' })
  m.postMsg.mockReset().mockResolvedValue({ data: true, message: 'Password reset successfully.' })
  window.history.replaceState(null, '', '/login/activate/employee-user')
})

type User = ReturnType<typeof renderUi>['user']
const otpBoxes = () => [...document.querySelectorAll<HTMLInputElement>('.isb-otp input')]
const submitBtn = () => screen.getByRole('button', { name: /Set password and activate/ })
async function toStep2() {
  const { user } = renderUi(<ActivatePage />)
  await user.type(screen.getByLabelText('Email'), ' jane.doe@isbat.ac.ug ')
  await user.click(screen.getByRole('button', { name: /Activate/ }))
  await screen.findByLabelText('New password')
  return user
}
async function typeCode(user: User, code = '123456') {
  await user.click(otpBoxes()[0])
  await user.paste(code)
}
async function fill(user: User) {
  await typeCode(user)
  await user.type(screen.getByLabelText('New password'), 'N3wP@ssw0rd!')
  await user.type(screen.getByLabelText('Confirm password'), 'N3wP@ssw0rd!')
}

describe('ActivatePage', () => {
  it('sends isActivation, then the code with the password, and goes to login', async () => {
    const user = await toStep2()
    expect(m.post).toHaveBeenCalledWith(FORGOT, activation)
    expect(screen.getByText('th***@isbat.ac.ug')).toBeInTheDocument()
    expect(submitBtn()).toBeDisabled()
    await fill(user)
    await user.click(submitBtn())
    expect(m.postMsg).toHaveBeenCalledWith(RESET, { username: 'jane.doe@isbat.ac.ug', otp: '123456', newPassword: 'N3wP@ssw0rd!' })
    expect(m.push).toHaveBeenCalledWith('/login/staff?activated=1&username=jane.doe%40isbat.ac.ug')
  })

  it('prefills the email from the link without requesting a code', async () => {
    window.history.replaceState(null, '', '/login/activate/employee-user?email=jane.doe%40isbat.ac.ug')
    renderUi(<ActivatePage />)
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveValue('jane.doe@isbat.ac.ug'))
    expect(m.post).not.toHaveBeenCalled()
  })

  it('moves on with a neutral message when no code was sent', async () => {
    m.post.mockResolvedValue({ maskedEmail: '' })
    await toStep2()
    expect(screen.getByText(/If this email is registered, a code has been sent to it/)).toBeInTheDocument()
  })

  it('shows a validation error under the email, and the rate limit message', async () => {
    m.post.mockRejectedValueOnce(new AuthError('validation_error', 'Username is required.', ['Username is required.']))
    const { user } = renderUi(<ActivatePage />)
    await user.type(screen.getByLabelText('Email'), 'x@y.z')
    await user.click(screen.getByRole('button', { name: /Activate/ }))
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Username is required.'))
    m.post.mockRejectedValueOnce(new AuthError('rate_limit_exceeded'))
    await user.click(screen.getByRole('button', { name: /Activate/ }))
    expect(await screen.findByText('Too many attempts. Please wait a minute and try again.')).toBeInTheDocument()
  })

  it('needs matching passwords of 8+ characters', async () => {
    const user = await toStep2()
    await typeCode(user)
    await user.type(screen.getByLabelText('New password'), 'short')
    await user.type(screen.getByLabelText('Confirm password'), 'other')
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument()
    expect(submitBtn()).toBeDisabled()
  })

  it('wrong code clears only the code', async () => {
    m.postMsg.mockRejectedValueOnce(new AuthError('otp_invalid', 'Invalid or expired OTP.'))
    const user = await toStep2()
    await fill(user)
    await user.click(submitBtn())
    expect(await screen.findByText(/Invalid or expired code\./)).toBeInTheDocument()
    expect(otpBoxes().map(b => b.value).join('')).toBe('')
    expect(screen.getByLabelText('New password')).toHaveValue('N3wP@ssw0rd!')
  })

  it('too many attempts locks submit until a new code is requested', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const text = 'Too many failed attempts. Please request a new OTP.'
      m.postMsg.mockRejectedValueOnce(new AuthError('otp_max_attempts', text))
      const user = await toStep2()
      await fill(user)
      await user.click(submitBtn())
      expect(await screen.findByText(text)).toBeInTheDocument()
      await typeCode(user)
      expect(submitBtn()).toBeDisabled()
      const resend = screen.getByRole('button', { name: 'Resend code' })
      expect(resend).toBeDisabled()
      for (let i = 0; i < 31; i++) await vi.advanceTimersByTimeAsync(1000)
      await waitFor(() => expect(resend).toBeEnabled())
      await user.click(resend)
      await waitFor(() => expect(m.post).toHaveBeenCalledTimes(2))
      expect(m.post).toHaveBeenLastCalledWith(FORGOT, activation)
      await typeCode(user)
      expect(submitBtn()).toBeEnabled()
    } finally { vi.useRealTimers() }
  })
})

describe('around it', () => {
  it('login shows the activated note with the email filled in', async () => {
    window.history.replaceState(null, '', '/login/staff?activated=1&username=jane.doe%40isbat.ac.ug')
    renderUi(<StaffLoginPage />)
    expect(await screen.findByText('Your account is activated. You can now log in.')).toBeInTheDocument()
    expect(screen.getByLabelText('Staff ID')).toHaveValue('jane.doe@isbat.ac.ug')
    expect(screen.queryByText(/Password updated/)).not.toBeInTheDocument()
  })
  it('Forgot Password still sends only the email as username', async () => {
    const { user } = renderUi(<ForgotPage />)
    await user.type(screen.getByLabelText('Email'), 'jane.doe@isbat.ac.ug')
    await user.click(screen.getByRole('button', { name: /Send code/ }))
    await waitFor(() => expect(m.post).toHaveBeenCalledWith(FORGOT, { username: 'jane.doe@isbat.ac.ug' }))
  })
})
