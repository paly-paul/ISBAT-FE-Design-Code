'use client'
import { useState } from 'react'
import OtpInput from '@/components/OtpInput'
import { useRequestStudentEmailOtp, useVerifyStudentEmailOtp } from '@/hooks/student/useStudents'
import { AuthError } from '@/lib/api/client'
import { extractApiErrorMessage } from '@/lib/errorMessages'

// Personal email change (student-detail-page.md, "Personal email change flow"):
// request-otp sends a 6-digit code to the NEW address, verify-otp checks it.
// The server then saves it as the personal email. The university email is
// separate: see UniversityEmailModal.
const EMPTY = ['', '', '', '', '', '']
// EmailChangeOtpMaxAttempts: after this many wrong codes the OTP is locked.
const MAX_ATTEMPTS = 3

interface Props {
  studentGuid: string
  currentEmail?: string | null
  onClose: () => void
  onChanged: (email: string) => void
}

// Mount only while open, so each opening starts from step 1.
export function ChangeStudentEmailModal({ studentGuid, currentEmail, onClose, onChanged }: Props) {
  const requestOtp = useRequestStudentEmailOtp(studentGuid)
  const verifyOtp = useVerifyStudentEmailOtp(studentGuid)
  const [email, setEmail] = useState('')
  // The address the code went to; verify-otp must be sent the same one.
  const [sent, setSent] = useState<{ email: string; masked: string; expiryMinutes: number } | null>(null)
  const [digits, setDigits] = useState<string[]>(EMPTY)
  const [failedAttempts, setFailedAttempts] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const code = digits.join('')
  const locked = failedAttempts >= MAX_ATTEMPTS
  const busy = requestOtp.isPending || verifyOtp.isPending

  function sendOtp(newEmail: string) {
    setError(null)
    requestOtp.mutate(newEmail, {
      onSuccess: res => {
        setSent({ email: newEmail, masked: res.maskedEmail, expiryMinutes: res.expiryMinutes })
        setDigits(EMPTY)
        setFailedAttempts(0)
      },
      onError: e => setError(extractApiErrorMessage(e, 'Could not send the OTP. Please try again.')),
    })
  }

  function handleVerify() {
    if (!sent || locked || code.length !== 6) return
    setError(null)
    verifyOtp.mutate({ newEmail: sent.email, otp: code }, {
      onSuccess: () => onChanged(sent.email),
      onError: e => {
        if (e instanceof AuthError && e.code === 'invalid_otp') {
          const failed = failedAttempts + 1
          setFailedAttempts(failed)
          setDigits(EMPTY)
          setError(failed >= MAX_ATTEMPTS
            ? 'Too many wrong attempts. Request a new OTP to continue.'
            : extractApiErrorMessage(e, 'The OTP is wrong or has expired.'))
        } else if (e instanceof AuthError && e.code === 'bad_request') {
          // The save failed after the OTP was accepted, so that OTP is used up.
          setDigits(EMPTY)
          setError(`${extractApiErrorMessage(e, 'Could not save the new email.')} Request a new OTP to try again.`)
        } else {
          setError(extractApiErrorMessage(e, 'Could not verify the OTP. Please try again.'))
        }
      },
    })
  }

  return (
    <div className="modal-overlay open">
      <div className="modal" style={{ maxWidth: 440 }} role="dialog" aria-modal="true" aria-labelledby="chg-email-title">
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title" id="chg-email-title"><i className="lni lni-envelope" aria-hidden="true"></i> Change Email</div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close"><i className="lni lni-close" aria-hidden="true"></i></button>
        </div>

        {!sent ? (
          <form id="chg-email-form" style={{ padding: 20 }} noValidate onSubmit={e => { e.preventDefault(); if (!busy) sendOtp(email.trim()) }}>
            <div className="fg">
              <div className="lbl">Current Email</div>
              <div className="text-g700" style={{ fontSize: 13.5, overflowWrap: 'anywhere' }}>{currentEmail || '—'}</div>
            </div>
            <div className="fg m-0">
              <label className="lbl" htmlFor="chg-email-new">New Email <span className="req">*</span></label>
              <input id="chg-email-new" className="ctrl" type="email" maxLength={255} autoComplete="off" value={email} onChange={e => { setEmail(e.target.value); setError(null) }} />
              {error && <p className="field-err" role="alert" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{error}</p>}
            </div>
          </form>
        ) : (
          <div className="eq-verify">
            <div className="eq-verify-icon"><i className="lni lni-envelope" aria-hidden="true"></i></div>
            <div className="eq-verify-title">Enter the OTP</div>
            <div className="eq-verify-sub" aria-live="polite">
              We sent a 6-digit OTP to <strong>{sent.masked}</strong>. It expires in {sent.expiryMinutes} minutes.
            </div>
            <div className={`eq-otp${locked ? ' locked' : ''}`}>
              <OtpInput value={digits} onChange={d => { if (locked) return; setDigits(d); setError(null) }} />
            </div>
            {error && <div className="eq-verify-error" role="alert"><i className="lni lni-warning" aria-hidden="true"></i> {error}</div>}
            <div className="eq-verify-resend">
              <button type="button" className="pm-link" style={{ marginLeft: 0 }} disabled={busy} onClick={() => sendOtp(sent.email)}>
                {requestOtp.isPending ? 'Sending…' : 'Request a new OTP'}
              </button>
            </div>
          </div>
        )}

        <div className="modal-footer">
          <button type="button" className="btn btn-neu" onClick={onClose}>Cancel</button>
          {!sent ? (
            <button type="submit" form="chg-email-form" className="btn btn-primary" disabled={busy}>
              {requestOtp.isPending ? 'Sending…' : 'Send OTP'}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy || locked || code.length !== 6} onClick={handleVerify}>
              {verifyOtp.isPending ? 'Verifying…' : 'Verify & Save'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
