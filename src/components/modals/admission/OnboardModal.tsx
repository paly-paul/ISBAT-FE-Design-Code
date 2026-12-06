'use client'
import { ModalProps } from '../types'
import { RegisterStudentResponse } from '@/hooks/admission/useRegistrarDesk'
import { useMenuPagePermissions } from '@/hooks/users/usePagePermissions'
import { admissionLetterEntryType } from '@/lib/api/admission/registrarDesk'
import { LetterKind, RegistrarLetters } from './RegistrarLetters'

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
  // (gives the letters' entryType) and whether documents were verified.
  letter: { registrationTypeId: number; documentsVerified: boolean } | null
  // admission.registration.print — covers both preview and send.
  canPrintLetter: boolean
}

export function OnboardModal({ isOpen, onClose, nav, result, letter, canPrintLetter }: Props) {
  // Called before the early return so the hook order never changes.
  const canOpenDashboard = !!useMenuPagePermissions('/admission/dashboard')?.get

  if (!isOpen) return null

  const applicationGuid = result?.applicationGuid ?? null
  // Registered is a given here, so acceptance and provisional are both open.
  // The admission letter also needs verified documents.
  const letters: LetterKind[] = canPrintLetter && applicationGuid
    ? ['acceptance', 'provisional', ...(letter?.documentsVerified ? ['admission' as const] : [])]
    : []
  const entryType = admissionLetterEntryType(letter?.registrationTypeId ?? 1)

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
        </div>

        {/* Keyed so a new registration starts with a clean letter state. */}
        {applicationGuid && letters.length > 0 && (
          <div className="mb-4">
            <RegistrarLetters
              key={applicationGuid}
              applicationGuid={applicationGuid}
              letters={letters}
              entryType={entryType}
              studentNumber={result?.studentNumber}
            />
          </div>
        )}

        <div className="modal-footer">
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
    </div>
  )
}
