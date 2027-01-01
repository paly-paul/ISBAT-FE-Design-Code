'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import PanelA from '@/components/PanelA'
import Icon from '@/components/Icon'
import Stepper from '@/components/Stepper'
import OtpInput from '@/components/OtpInput'
import StrengthBar, { computeStrength } from '@/components/StrengthBar'
import { requestPasswordReset, resetPassword, AuthError } from '@/lib/auth'
import { authErrorMessage } from '@/lib/errorMessages'

// staff-portal-activate-account-page.md: an existing employee activates their
// account at go-live. Same two calls as Forgot Password, with isActivation on
// the first. The page must never say an email is wrong.
// The employee's email is what the API takes as `username`.

const RESEND_COOLDOWN = 30
const STEPS = ['Email', 'Code and password']
const EMPTY_OTP = ['', '', '', '', '', '']
// POST /reset-password: newPassword min 8 characters.
const MIN_PASSWORD = 8

function errorText(err: unknown): string {
  if (!(err instanceof AuthError)) return authErrorMessage('unknown')
  switch (err.code) {
    case 'rate_limit_exceeded': return 'Too many attempts. Please wait a minute and try again.'
    case 'otp_invalid': return 'Invalid or expired code. Press “Resend code” to get a new one.'
    case 'otp_max_attempts': return err.message || 'Too many failed attempts. Please request a new OTP.'
    case 'validation_error': return err.errors?.join(' ') || err.message || 'Please check the details and try again.'
    default: return authErrorMessage(err.code)
  }
}

export default function ActivatePage() {
  const router = useRouter()

  const [step, setStep] = useState(0)
  const [username, setUsername] = useState('')
  const [usernameError, setUsernameError] = useState<string | null>(null)
  const [maskedEmail, setMaskedEmail] = useState('')
  const [digits, setDigits] = useState(EMPTY_OTP)
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // otp_max_attempts locks the OTP until a new one is requested.
  const [locked, setLocked] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(0)

  // The emailed link carries ?email=, which prefills the field (still editable).
  // No code is requested until Activate is clicked.
  useEffect(() => {
    const email = new URLSearchParams(window.location.search).get('email')
    if (email) setUsername(email)
  }, [])

  useEffect(() => {
    if (secondsLeft <= 0) return
    const t = setInterval(() => setSecondsLeft(s => s - 1), 1000)
    return () => clearInterval(t)
  }, [secondsLeft])

  const otp = digits.join('')
  const pwError = newPw && newPw.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : null
  const matchError = confirmPw && newPw !== confirmPw ? 'Passwords do not match.' : null
  const canSubmit = !loading && !locked && otp.length === 6 && !!newPw && !!confirmPw && !pwError && !matchError

  async function sendCode() {
    setError(null)
    setNotice(null)
    setLoading(true)
    try {
      const result = await requestPasswordReset(username.trim(), true)
      setMaskedEmail(result.maskedEmail)
      setDigits(EMPTY_OTP)
      setLocked(false)
      setSecondsLeft(RESEND_COOLDOWN)
      return true
    } catch (err) {
      if (step === 0 && err instanceof AuthError && err.code === 'validation_error') setUsernameError(errorText(err))
      else setError(errorText(err))
      return false
    } finally {
      setLoading(false)
    }
  }

  // Step 1. Always 200, whether or not the email is valid, so it always
  // moves on.
  async function handleActivate(e: React.FormEvent) {
    e.preventDefault()
    if (loading || !username.trim()) return
    setUsernameError(null)
    if (await sendCode()) setStep(1)
  }

  // Resending issues a new OTP and resets the attempt counter.
  async function handleResend() {
    if (secondsLeft > 0 || loading) return
    if (await sendCode()) setNotice('Earlier codes no longer work.')
  }

  // Step 2: OTP + new password together.
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    setError(null)
    setNotice(null)
    setLoading(true)
    try {
      await resetPassword(username.trim(), otp, newPw)
      // ?activated=1 shows the "account is activated" note on login.
      router.push(`/login/staff?activated=1&username=${encodeURIComponent(username.trim())}`)
    } catch (err) {
      setError(errorText(err))
      if (err instanceof AuthError && err.code === 'otp_max_attempts') setLocked(true)
      // Wrong code: clear only the OTP, keep the passwords.
      if (err instanceof AuthError && (err.code === 'otp_invalid' || err.code === 'otp_max_attempts')) setDigits(EMPTY_OTP)
    } finally {
      setLoading(false)
    }
  }

  return (
    <PanelA eyebrow="Staff & Faculty" headline="Activate your account.">
      <div style={{ marginBottom: 22 }}>
        <Stepper steps={STEPS} current={step} />
      </div>

      {error && (
        <div className="isb-error-banner" role="alert">
          <Icon name="alert" size={16} color="var(--isb-red)" />
          {error}
        </div>
      )}

      {step === 0 && (
        <form onSubmit={handleActivate}>
          <p style={{ color: 'var(--isb-muted)', fontSize: 13.5, margin: '0 0 18px', lineHeight: 1.55 }}>
            Enter your email as registered with the university. We&apos;ll send a 6-digit code to it.
          </p>

          <div className="isb-field">
            <label className="isb-label" htmlFor="activate-email">Email</label>
            <input
              id="activate-email"
              type="email"
              className="isb-input"
              value={username}
              onChange={e => { setUsername(e.target.value); setUsernameError(null); setError(null) }}
              placeholder="Enter your email"
              autoComplete="username"
              autoFocus
              aria-invalid={!!usernameError}
              aria-describedby={usernameError ? 'activate-email-err' : undefined}
            />
            {usernameError && <div className="err" id="activate-email-err" role="alert">{usernameError}</div>}
          </div>

          <button type="submit" className="isb-btn primary full" disabled={loading || !username.trim()}>
            {loading ? 'Sending code…' : <>Activate <Icon name="arrow" size={15} color="#fff" /></>}
          </button>
        </form>
      )}

      {step === 1 && (
        <form onSubmit={handleSubmit}>
          <p style={{ color: 'var(--isb-muted)', fontSize: 13.5, margin: '0 0 14px', lineHeight: 1.55 }}>
            {maskedEmail
              ? <>We&apos;ve sent a 6-digit code to <b style={{ color: 'var(--isb-ink)' }}>{maskedEmail}</b>. It expires in 10 minutes.</>
              // Empty maskedEmail = nothing was sent (unknown email or inactive
              // employee). Same wording for all, so it doesn't say which.
              : <>If this email is registered, a code has been sent to it. If you don&apos;t receive it, check your email address or contact the administrator.</>}
          </p>

          <div className="isb-field">
            <span className="isb-label">Email</span>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 14 }}>
              <b style={{ color: 'var(--isb-ink)', overflowWrap: 'anywhere' }}>{username.trim()}</b>
              <button
                type="button"
                className="isb-btn link"
                style={{ fontSize: 12, flexShrink: 0 }}
                disabled={loading}
                onClick={() => { setStep(0); setError(null); setNotice(null); setDigits(EMPTY_OTP) }}
              >
                Change email
              </button>
            </div>
          </div>

          <div className="isb-field" role="group" aria-labelledby="activate-otp-label">
            <span className="isb-label" id="activate-otp-label">Code from the email</span>
            <OtpInput value={digits} onChange={d => { setDigits(d); if (error && !locked) setError(null) }} />
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
              marginTop: 10, fontSize: 12, color: 'var(--isb-muted)',
            }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Icon name="clock" size={12} />
                <span>
                  {notice && <span role="status">{notice} </span>}
                  {secondsLeft > 0
                    ? <>Resend available in <span className="nums">{secondsLeft}s</span></>
                    : !notice && 'Didn’t get it? Check spam, or resend.'}
                </span>
              </span>
              <button
                type="button"
                className="isb-btn link"
                style={{ fontSize: 12, flexShrink: 0 }}
                onClick={handleResend}
                disabled={secondsLeft > 0 || loading}
              >
                Resend code
              </button>
            </div>
          </div>

          <div className="isb-field">
            <label className="isb-label" htmlFor="new-pw">New password</label>
            <div className="isb-pw-wrap">
              <input
                id="new-pw"
                className="isb-input"
                type={showNew ? 'text' : 'password'}
                value={newPw}
                onChange={e => setNewPw(e.target.value)}
                placeholder={`At least ${MIN_PASSWORD} characters`}
                style={{ paddingRight: 62 }}
                autoComplete="new-password"
                aria-invalid={!!pwError}
                aria-describedby={pwError ? 'new-pw-err' : undefined}
              />
              <button type="button" className="toggle" onClick={() => setShowNew(s => !s)}>
                {showNew ? 'Hide' : 'Show'}
              </button>
            </div>
            {newPw && <StrengthBar level={computeStrength(newPw)} />}
            {pwError && <div className="err" id="new-pw-err">{pwError}</div>}
          </div>

          <div className="isb-field">
            <label className="isb-label" htmlFor="confirm-pw">Confirm password</label>
            <div className="isb-pw-wrap">
              <input
                id="confirm-pw"
                className="isb-input"
                type={showConfirm ? 'text' : 'password'}
                value={confirmPw}
                onChange={e => setConfirmPw(e.target.value)}
                placeholder="Repeat your password"
                style={{ paddingRight: 62 }}
                autoComplete="new-password"
                aria-invalid={!!matchError}
                aria-describedby={matchError ? 'confirm-pw-err' : undefined}
              />
              <button type="button" className="toggle" onClick={() => setShowConfirm(s => !s)}>
                {showConfirm ? 'Hide' : 'Show'}
              </button>
            </div>
            {matchError && <div className="err" id="confirm-pw-err">{matchError}</div>}
          </div>

          <button type="submit" className="isb-btn primary full" disabled={!canSubmit}>
            {loading ? 'Please wait…' : <>Set password and activate <Icon name="check" size={15} color="#fff" /></>}
          </button>
          {locked && (
            <p style={{ marginTop: 10, fontSize: 12, color: 'var(--isb-muted)', textAlign: 'center' }}>
              Press &ldquo;Resend code&rdquo; to get a new code and try again.
            </p>
          )}
        </form>
      )}

      <div style={{ marginTop: 22, textAlign: 'center' }}>
        <button
          type="button"
          className="isb-btn link"
          onClick={() => router.push('/login/staff')}
          style={{ fontSize: 12.5 }}
        >
          <Icon name="back" size={12} /> Back to sign in
        </button>
      </div>
    </PanelA>
  )
}
