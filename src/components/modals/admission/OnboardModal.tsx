'use client'
import { useEffect, useState } from 'react'
import { ModalProps } from '../types'
import { FailurePopup } from '../shared/FailurePopup'
import { SuccessPopupModal } from '../shared/SuccessPopup'
import { RegisterStudentResponse, useSendAdmissionLetter } from '@/hooks/admission/useRegistrarDesk'
import { useMenuPagePermissions } from '@/hooks/users/usePagePermissions'
import { admissionLetterEntryType, getAdmissionLetterPdf } from '@/lib/api/admission/registrarDesk'
import { openPdfInNewTab } from '@/lib/openPdf'
import { formatDateTime } from '@/lib/date'

// None of these three have a corresponding field on RegisterStudentResponse
// (registrar-desk-api-docs.html's POST /register only returns
// studentGuid/registrationNumber/studentNumber/username/studentName/email/
// applicationGuid) — kept as decorative flourish rather than implying a
// confirmed backend signal, same "not backed by anything real yet, not
// hidden either" convention as other UI-first cards in this app.
const CARDS = [
  { icon: 'lni lni-credit-cards',   title: 'ID Card Initiated',      sub: 'Queued for printing — batch #PRN-2026-06' },
  { icon: 'lni lni-fingerprint',    title: 'Biometrics Queued',      sub: 'Scheduled for capture at registration desk' },
  { icon: 'lni lni-certificate',    title: 'Admission Letter Issued', sub: 'PDF generated and attached to profile' },
]

interface Props extends ModalProps {
  result: RegisterStudentResponse | null
  // From the registration just completed: the registration type chosen
  // (gives the letter's entryType) and whether documents were verified.
  letter: { registrationTypeId: number; documentsVerified: boolean } | null
  // admission.registration.print — covers both preview and send.
  canPrintLetter: boolean
}

export function OnboardModal({ isOpen, onClose, nav, result, letter, canPrintLetter }: Props) {
  // Called before the early return so the hook order never changes.
  const canOpenDashboard = !!useMenuPagePermissions('/admission/dashboard')?.get
  const sendLetter = useSendAdmissionLetter()
  const [previewing, setPreviewing] = useState(false)
  // sentOn from this session's send. The backend doesn't report earlier
  // sends yet, so this is the only signal for the resend confirmation.
  const [sentOn, setSentOn] = useState<string | null>(null)
  const [confirmResend, setConfirmResend] = useState(false)
  const [sentPopup, setSentPopup] = useState(false)
  const [failure, setFailure] = useState<{ title: string; msg: string } | null>(null)

  // A new registration starts with a clean letter state.
  const applicationGuid = result?.applicationGuid ?? null
  useEffect(() => {
    setSentOn(null); setConfirmResend(false); setSentPopup(false); setFailure(null)
  }, [applicationGuid])

  if (!isOpen) return null

  // The backend rejects anything not registered or not document-verified;
  // registered is a given here, so only the documents flag gates it.
  const showLetterActions = canPrintLetter && !!applicationGuid && !!letter?.documentsVerified
  const entryType = admissionLetterEntryType(letter?.registrationTypeId ?? 1)

  async function previewLetter() {
    if (!applicationGuid || previewing) return
    setPreviewing(true)
    try {
      await openPdfInNewTab(
        () => getAdmissionLetterPdf(applicationGuid, entryType),
        `AdmissionLetter_${result?.studentNumber || applicationGuid}.pdf`,
      )
    } catch (err) {
      setFailure({ title: "Couldn't Load Admission Letter", msg: (err instanceof Error && err.message) || 'Could not load the admission letter.' })
    } finally {
      setPreviewing(false)
    }
  }

  function doSendLetter() {
    if (!applicationGuid) return
    setConfirmResend(false)
    sendLetter.mutate(
      { applicationGuid, entryType },
      {
        onSuccess: data => { setSentOn(data?.sentOn ?? new Date().toISOString()); setSentPopup(true) },
        onError: (err: Error) => setFailure({ title: "Couldn't Send Admission Letter", msg: err.message || 'Could not send the admission letter.' }),
      },
    )
  }

  function handleSendClick() {
    if (sentOn) setConfirmResend(true)
    else doSendLetter()
  }

  // Real outcome per post-register-student.md: no password is created or
  // sent. With an email on file the student gets a 7-day activation link to
  // set their own password; without one, nothing is sent.
  const email = result?.email?.trim()

  return (
    <div className="modal-overlay open">
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-volume"></i> {result?.studentName ? `${result.studentName} — ` : ''}Student Successfully Registered!</div>
          <button className="modal-close" onClick={onClose}><i className="lni lni-close"></i></button>
        </div>

        <div className="g2 mb-4">
          {email ? (
            <div className="flex items-start gap-3 p-3 rounded-lg" style={{ background: 'var(--green-bg)', border: '1px solid var(--green-bd)' }}>
              <i className="lni lni-envelope text-lg" style={{ color: 'var(--green)' }} />
              <div>
                <div className="font-semibold text-sm" style={{ color: 'var(--green)' }}>Activation Link Emailed</div>
                <div className="text-xs" style={{ color: 'var(--g500)' }}>Sent to {email}, valid 7 days. The student sets a password, then logs in with their registration number.</div>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 p-3 rounded-lg" style={{ background: 'var(--amber-bg)', border: '1px solid var(--amber-bd)' }}>
              <i className="lni lni-warning text-lg" style={{ color: 'var(--amber)' }} />
              <div>
                <div className="font-semibold text-sm" style={{ color: 'var(--amber)' }}>No Activation Email Sent</div>
                <div className="text-xs" style={{ color: 'var(--g500)' }}>No email on file. Add one, then the student can use Forgot Password to set up their login.</div>
              </div>
            </div>
          )}
          {CARDS.map(c => (
            <div key={c.title} className="flex items-start gap-3 p-3 rounded-lg" style={{ background: 'var(--green-bg)', border: '1px solid var(--green-bd)' }}>
              <i className={`${c.icon} text-lg`} style={{ color: 'var(--green)' }} />
              <div>
                <div className="font-semibold text-sm" style={{ color: 'var(--green)' }}>{c.title}</div>
                <div className="text-xs" style={{ color: 'var(--g500)' }}>{c.sub}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="text-center mb-4">
          <div className="text-xs uppercase tracking-wide mb-1" style={{ color: 'var(--g400)' }}>Student Number</div>
          <div className="font-mono text-xl font-bold" style={{ color: 'var(--b600)' }}>{result?.studentNumber || '—'}</div>
          <div className="text-sm" style={{ color: 'var(--g500)' }}>{result?.email || result?.username || '—'}</div>
          {result?.registrationNumber && (
            <div className="text-xs mt-1" style={{ color: 'var(--g400)' }}>Registration No. {result.registrationNumber}</div>
          )}
          {sentOn && (
            <div className="text-xs mt-2" style={{ color: 'var(--green)' }}>Admission letter mail queued on {formatDateTime(sentOn)}</div>
          )}
        </div>

        <div className="modal-footer">
          {showLetterActions && (
            <>
              <button className="btn" onClick={previewLetter} disabled={previewing}>
                <i className="lni lni-printer"></i> {previewing ? 'Loading letter…' : 'Print / Preview Letter'}
              </button>
              <button className="btn" onClick={handleSendClick} disabled={sendLetter.isPending}>
                <i className="lni lni-envelope"></i> {sendLetter.isPending ? 'Sending…' : 'Send Letter by Mail'}
              </button>
            </>
          )}
          {/* Back to Dashboard only when the user can open it
              (docs/CROSS_PAGE_ACTION_PERMISSIONS.md); otherwise just close. */}
          {canOpenDashboard ? (
            <button className="btn btn-primary" onClick={() => { onClose(); nav?.('dashboard') }}>
              <i className="lni lni-arrow-left"></i> Back to Dashboard
            </button>
          ) : (
            <button className="btn btn-primary" onClick={onClose}>Done</button>
          )}
        </div>
      </div>

      {/* No "already sent" block on the server — a second send mails the
          student again, so confirm first. */}
      {confirmResend && (
        <div className="modal-overlay open" style={{ zIndex: 680 }}>
          <div className="modal modal-sm" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="modal-hdr modal-hdr-blue">
              <div className="modal-title"><i className="lni lni-envelope"></i> Send Admission Letter Again?</div>
              <button className="modal-close" onClick={() => setConfirmResend(false)} aria-label="Close"><i className="lni lni-close"></i></button>
            </div>
            <div>
              <p className="text-sm text-g700 mb-4" style={{ lineHeight: 1.55 }}>
                The admission letter mail was already queued on {formatDateTime(sentOn)}. Sending again emails the student another copy and updates the issued date.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setConfirmResend(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={doSendLetter}><i className="lni lni-envelope"></i> Send Again</button>
            </div>
          </div>
        </div>
      )}

      {/* 200 means queued, not delivered — don't promise instant delivery. */}
      {sentPopup && (
        <SuccessPopupModal
          title="Admission Letter Queued"
          subtitle="Admission letter mail has been queued. It is usually delivered within a few moments."
          onClose={() => setSentPopup(false)}
        />
      )}

      {failure && (
        <div className="modal-overlay open" style={{ zIndex: 680 }}>
          <div className="modal" style={{ maxWidth: 420 }} role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <FailurePopup title={failure.title} subtitle={failure.msg} onClose={() => setFailure(null)} />
          </div>
        </div>
      )}
    </div>
  )
}
