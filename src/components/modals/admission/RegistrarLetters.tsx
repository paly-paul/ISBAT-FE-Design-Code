'use client'
import { useState } from 'react'
import { FailurePopup } from '../shared/FailurePopup'
import { SuccessPopupModal } from '../shared/SuccessPopup'
import { useSendAcceptanceLetter, useSendAdmissionLetter, useSendProvisionalLetter } from '@/hooks/admission/useRegistrarDesk'
import { getAcceptanceLetterPdf, getAdmissionLetterPdf, getProvisionalLetterPdf } from '@/lib/api/admission/registrarDesk'
import { openPdfInNewTab } from '@/lib/openPdf'
import { formatDateTime } from '@/lib/date'

// The Registrar Desk letters (AdmissionLetterFrontendNote.md,
// Provisional_and_Acceptance_Letters_Frontend_Note.md). All three need
// admission.registration.print — the caller decides which to list:
//   acceptance  — approved (Registrar Vetted) onwards; not gated on regPaid
//   provisional — registered only
//   admission   — registered and documents verified
export type LetterKind = 'acceptance' | 'provisional' | 'admission'

const LETTER_LABEL: Record<LetterKind, string> = {
  acceptance: 'Acceptance Letter',
  provisional: 'Provisional Letter',
  admission: 'Admission Letter',
}

const NO_SENDS: Record<LetterKind, string | null> = { acceptance: null, provisional: null, admission: null }

interface Props {
  applicationGuid: string
  letters: LetterKind[]
  // The student's registration type as entryType (1–3). Leave it out before
  // registration: the acceptance letter then omits the Entry Type row. The
  // same value goes to preview and send, so the mail matches what was viewed.
  entryType?: number
  // Only for the admission letter's fallback file name.
  studentNumber?: string | null
  // false when the caller already draws a panel around the rows.
  framed?: boolean
}

// Key this by applicationGuid so a new student starts with a clean state.
export function RegistrarLetters({ applicationGuid, letters, entryType, studentNumber, framed = true }: Props) {
  const sendAcceptance = useSendAcceptanceLetter()
  const sendProvisional = useSendProvisionalLetter()
  const sendAdmission = useSendAdmissionLetter()
  const [previewing, setPreviewing] = useState<LetterKind | null>(null)
  // When each letter's mail was queued in this session. The backend doesn't
  // report earlier sends yet, so this is the only signal for the resend
  // confirmation.
  const [sentOn, setSentOn] = useState<Record<LetterKind, string | null>>(NO_SENDS)
  const [confirmResend, setConfirmResend] = useState<LetterKind | null>(null)
  const [sentPopup, setSentPopup] = useState<LetterKind | null>(null)
  const [failure, setFailure] = useState<{ title: string; msg: string } | null>(null)

  if (letters.length === 0) return null

  // The admission and provisional letters always take an entryType
  // (registered students); the backend defaults to 1 as well.
  const registeredEntryType = entryType ?? 1

  function isSending(kind: LetterKind) {
    if (kind === 'acceptance') return sendAcceptance.isPending
    if (kind === 'provisional') return sendProvisional.isPending
    return sendAdmission.isPending
  }

  function loadPdf(kind: LetterKind) {
    if (kind === 'acceptance') return getAcceptanceLetterPdf(applicationGuid, entryType)
    if (kind === 'provisional') return getProvisionalLetterPdf(applicationGuid, registeredEntryType)
    return getAdmissionLetterPdf(applicationGuid, registeredEntryType)
  }

  function fallbackFileName(kind: LetterKind) {
    if (kind === 'admission') return `AdmissionLetter_${studentNumber || applicationGuid}.pdf`
    return `${kind === 'acceptance' ? 'AcceptanceLetter' : 'ProvisionalLetter'}_${applicationGuid}.pdf`
  }

  async function previewLetter(kind: LetterKind) {
    if (previewing) return
    setPreviewing(kind)
    try {
      await openPdfInNewTab(() => loadPdf(kind), fallbackFileName(kind))
    } catch (err) {
      const label = LETTER_LABEL[kind]
      setFailure({ title: `Couldn't Load ${label}`, msg: (err instanceof Error && err.message) || `Could not load the ${label.toLowerCase()}.` })
    } finally {
      setPreviewing(null)
    }
  }

  function doSendLetter(kind: LetterKind) {
    setConfirmResend(null)
    const label = LETTER_LABEL[kind]
    // Only the admission letter returns a date; for the others record when
    // the mail was queued here.
    const onSent = (at?: string | null) => { setSentOn(prev => ({ ...prev, [kind]: at || new Date().toISOString() })); setSentPopup(kind) }
    const onError = (err: Error) => setFailure({ title: `Couldn't Send ${label}`, msg: err.message || `Could not send the ${label.toLowerCase()}.` })
    if (kind === 'acceptance') {
      sendAcceptance.mutate({ applicationGuid, entryType }, { onSuccess: () => onSent(), onError })
    } else if (kind === 'provisional') {
      sendProvisional.mutate({ applicationGuid, entryType: registeredEntryType }, { onSuccess: () => onSent(), onError })
    } else {
      sendAdmission.mutate({ applicationGuid, entryType: registeredEntryType }, { onSuccess: data => onSent(data?.sentOn), onError })
    }
  }

  function handleSendClick(kind: LetterKind) {
    if (sentOn[kind]) setConfirmResend(kind)
    else doSendLetter(kind)
  }

  return (
    <>
      <div style={framed ? { border: '1px solid var(--g200)', borderRadius: 'var(--rsm)' } : undefined}>
        {letters.map((kind, i) => (
          <div
            key={kind}
            className={`flex items-center justify-between gap-3 flex-wrap ${framed ? 'p-3' : 'py-2.5'}`}
            style={i > 0 ? { borderTop: '1px solid var(--g200)' } : undefined}
          >
            <div>
              <div className="font-semibold text-sm text-g800">{LETTER_LABEL[kind]}</div>
              {sentOn[kind] && (
                <div className="text-xs" style={{ color: 'var(--green)' }}>Mail queued on {formatDateTime(sentOn[kind])}</div>
              )}
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn btn-sm" onClick={() => previewLetter(kind)} disabled={!!previewing}>
                <i className="lni lni-printer" aria-hidden="true"></i> {previewing === kind ? 'Loading…' : 'Print / Preview'}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => handleSendClick(kind)} disabled={isSending(kind)}>
                <i className="lni lni-envelope" aria-hidden="true"></i> {isSending(kind) ? 'Sending…' : 'Email'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* No "already sent" block on the server — a second send mails the
          student again, so confirm first. */}
      {confirmResend && (
        <div className="modal-overlay open" style={{ zIndex: 680 }}>
          <div className="modal modal-sm" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="modal-hdr modal-hdr-blue">
              <div className="modal-title"><i className="lni lni-envelope"></i> Send {LETTER_LABEL[confirmResend]} Again?</div>
              <button className="modal-close" onClick={() => setConfirmResend(null)} aria-label="Close"><i className="lni lni-close"></i></button>
            </div>
            <div>
              <p className="text-sm text-g700 mb-4" style={{ lineHeight: 1.55 }}>
                The {LETTER_LABEL[confirmResend].toLowerCase()} mail was already queued on {formatDateTime(sentOn[confirmResend])}. Sending again emails the student another copy and updates the issued date.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setConfirmResend(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={() => doSendLetter(confirmResend)}><i className="lni lni-envelope"></i> Send Again</button>
            </div>
          </div>
        </div>
      )}

      {/* 200 means queued, not delivered — don't promise instant delivery. */}
      {sentPopup && (
        <SuccessPopupModal
          title={`${LETTER_LABEL[sentPopup]} Queued`}
          subtitle={`${LETTER_LABEL[sentPopup]} mail has been queued. It is usually delivered within a few moments.`}
          onClose={() => setSentPopup(null)}
        />
      )}

      {failure && (
        <div className="modal-overlay open" style={{ zIndex: 680 }}>
          <div className="modal" style={{ maxWidth: 420 }} role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <FailurePopup title={failure.title} subtitle={failure.msg} onClose={() => setFailure(null)} />
          </div>
        </div>
      )}
    </>
  )
}
