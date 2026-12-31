'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { rememberNextFromUrl, resolvePostLoginTarget } from '@/lib/postLoginRedirect'
import PanelA from '@/components/PanelA'
import Icon from '@/components/Icon'
import { staffLogin, AuthError, MOCK_CREDENTIALS } from '@/lib/auth'
import { setFlowState, setSessionIdentity } from '@/lib/session'
import { authErrorMessage, validateStaffId, validatePassword } from '@/lib/errorMessages'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export default function StaffLoginPage() {
  const router = useRouter()
  const [staffId, setStaffId] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [caps, setCaps] = useState(false)
  const [trust, setTrust] = useState(true)
  const [loading, setLoading] = useState(false)
  const [idError, setIdError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  // A ?next= link (the page the user was trying to open) is where login
  // lands afterwards — see lib/postLoginRedirect.ts.
  const queryClient = useQueryClient()
  useEffect(() => { rememberNextFromUrl() }, [])

  // Set-password and forgot-password send people back here with
  // ?username= (prefilled) and, after a reset, ?reset=1 for a confirmation.
  // Account activation sends ?activated=1 the same way.
  const [resetDone, setResetDone] = useState(false)
  const [activated, setActivated] = useState(false)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const u = params.get('username')
    if (u) setStaffId(u)
    if (params.get('reset') === '1') setResetDone(true)
    if (params.get('activated') === '1') setActivated(true)
  }, [])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // Read the inputs directly: browser/password-manager autofill can fill the
    // fields without firing an input event, leaving React state empty. The
    // button stays enabled for that reason, and emptiness is checked here.
    const idInput = e.currentTarget.elements.namedItem('staff-id') as HTMLInputElement
    const passwordInput = e.currentTarget.elements.namedItem('password') as HTMLInputElement
    const id = idInput.value
    const pw = passwordInput.value
    setStaffId(id)
    setPassword(pw)
    if (!id.trim()) { setIdError('Enter your Staff ID.'); idInput.focus(); return }
    if (!pw) { setPasswordError('Enter your password.'); passwordInput.focus(); return }
    // const idErr = validateStaffId(id)
    // if (idErr) { setIdError(idErr); return }
    const pwErr = validatePassword(pw)
    if (pwErr) { setPasswordError(pwErr); return }
    setIdError(null)
    setPasswordError(null)
    setLoading(true)

    try {
      const result = await staffLogin(id, pw, trust)
      if ('challengeId' in result) {
        setFlowState({
          challengeId: result.challengeId,
          otpChannel: result.otpChannel,
          maskedTarget: result.maskedTarget,
          returnTo: '/login/staff',
        })
        router.push('/login/otp')
      } else {
        setSessionIdentity({
          displayName: result.displayName || result.employeeName || '',
          employeeName: result.employeeName,
          department: result.department,
          designation: result.designation,
          employeeGuid: result.employeeGuid,
          userGuid: result.userGuid,
        })
        // Straight in, no success screen; replace keeps the login pages out
        // of history (Back must not return here while signed in).
        window.location.replace(await resolvePostLoginTarget(queryClient, result.redirect))
      }
      // Every success path leaves the page, so loading stays on until it does.
    } catch (err) {
      if (err instanceof AuthError && (err.code === 'password_expired' || /password.*expired/i.test(err.code || err.message))) {
        setFlowState({
          username: id.trim(),
          returnTo: '/login/staff',
        })
        router.push(`/login/reset-expired-password?username=${encodeURIComponent(id.trim())}`)
        return
      }
      setPasswordError(err instanceof AuthError ? authErrorMessage(err.code) : authErrorMessage('unknown'))
      setLoading(false)
    }
  }

  return (
    <PanelA eyebrow="Staff & Faculty" headline="Sign in to ERP.">

      {/* {MOCK_AUTH && (
        <div className="isb-error-banner" style={{ background: 'var(--isb-paper-2)', borderColor: 'var(--isb-line-2)', color: 'var(--isb-muted)', marginBottom: 16 }}>
          <Icon name="shield" size={16} color="var(--isb-muted)" />
          <span>
            Mock mode &mdash; ID: <b style={{ color: 'var(--isb-ink)', fontFamily: 'monospace' }}>{MOCK_CREDENTIALS.staff.id}</b>
            {' '}· Password: <b style={{ color: 'var(--isb-ink)', fontFamily: 'monospace' }}>{MOCK_CREDENTIALS.staff.password}</b>
          </span>
        </div>
      )} */}

      {resetDone && (
        <div className="isb-error-banner" role="status" style={{ background: 'var(--isb-paper-2)', borderColor: 'var(--isb-line-2)', color: 'var(--isb-ink)', marginBottom: 16 }}>
          <Icon name="check" size={16} color="var(--isb-green)" />
          <span>Password updated. Sign in with your new password — you&apos;ve been signed out on other devices.</span>
        </div>
      )}

      {activated && (
        <div className="isb-error-banner" role="status" style={{ background: 'var(--isb-paper-2)', borderColor: 'var(--isb-line-2)', color: 'var(--isb-ink)', marginBottom: 16 }}>
          <Icon name="check" size={16} color="var(--isb-green)" />
          <span>Your account is activated. You can now log in.</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="isb-field">
          <label className="isb-label" htmlFor="staff-id">Staff ID</label>
          <input
            id="staff-id"
            name="staff-id"
            className="isb-input"
            value={staffId}
            onChange={e => { setStaffId(e.target.value); setIdError(null) }}
            placeholder="Enter your Staff ID"
            autoComplete="username"
            autoFocus
          />
          {idError && <div className="err">{idError}</div>}
        </div>

        <div className="isb-field">
          <label
            className="isb-label"
            htmlFor="password"
            style={{ display: 'flex', justifyContent: 'space-between' }}
          >
            <span>Password</span>
            <button
              type="button"
              onClick={() => router.push(staffId.trim() ? `/login/forgot?username=${encodeURIComponent(staffId.trim())}` : '/login/forgot')}
              className="isb-btn link"
              style={{ fontSize: 11 }}
            >
              Forgot password?
            </button>
          </label>
          <div className="isb-pw-wrap">
            <input
              id="password"
              name="password"
              className="isb-input"
              type={show ? 'text' : 'password'}
              value={password}
              onChange={e => { setPassword(e.target.value); setPasswordError(null) }}
              onKeyUp={e => setCaps(e.getModifierState('CapsLock'))}
              style={{ paddingRight: 62 }}
              autoComplete="current-password"
            />
            <button type="button" className="toggle" onClick={() => setShow(s => !s)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
          {passwordError && <div className="err">{passwordError}</div>}
          {caps && (
            <div className="err">
              <Icon name="caps" size={12} color="var(--isb-red)" /> Caps Lock is on
            </div>
          )}
        </div>

        {/* <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '18px 0 22px' }}>
          <label className="isb-check">
            <input
              type="checkbox"
              checked={trust}
              onChange={e => setTrust(e.target.checked)}
            />
            Trust this device for 30 days
          </label>
        </div> */}

        <button
          type="submit"
          className="isb-btn primary full"
          disabled={loading}
          style={{ marginTop: 8 }}
        >
          {loading
            ? <>
                <span
                  className="spin"
                  style={{
                    width: 14, height: 14,
                    border: '2px solid rgba(255,255,255,.4)',
                    borderTopColor: '#fff', borderRadius: 99,
                  }}
                />
                Verifying credentials…
              </>
            : <>Continue <Icon name="arrow" size={15} color="#fff" /></>
          }
        </button>

        {/* <div className="isb-divider">Single sign-on</div>

        <button type="button" className="isb-btn ghost full">
          <svg width="14" height="14" viewBox="0 0 23 23">
            <path fill="#F25022" d="M1 1h10v10H1z"/>
            <path fill="#7FBA00" d="M12 1h10v10H12z"/>
            <path fill="#00A4EF" d="M1 12h10v10H1z"/>
            <path fill="#FFB900" d="M12 12h10v10H12z"/>
          </svg>
          Continue with ISBAT Microsoft 365
        </button> */}
      </form>

      {/* Consent notice commented out per request (2026-12-01) — its
          Data Processing Consent / Privacy Policy links had no pages yet.
      <div style={{
        marginTop: 28, padding: 14,
        background: 'var(--isb-paper-2)', border: '1px solid var(--isb-line-2)',
        borderRadius: 8, fontSize: 11.5, color: 'var(--isb-muted)', lineHeight: 1.55,
      }}>
        By signing in you consent to ISBAT&apos;s processing of your data for ERP operations.
        See our{' '}
        <a href="#" className="isb-link">Data Processing Consent</a>
        {' '}and{' '}
        <a href="#" className="isb-link">Privacy Policy</a>.
      </div>
      */}
    </PanelA>
  )
}
