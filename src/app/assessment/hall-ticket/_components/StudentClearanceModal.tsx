'use client'

import { StudentAvatar } from '@/components/StudentAvatar'
import { codeName } from '@/lib/codeName'
import {
  useHallTicketEligibility,
  HallTicketTerm,
} from '@/hooks/assessment/useHallTicket'
import { studentInitials } from './hallTicketShared'

export interface SelectedHallTicketStudent {
  studentGuid: string
  studentRegNo: string | null
  studentName: string | null
  programCode?: string | null
  programName: string
  semCode: string
  batchCode: string
  blockedByExamOver?: boolean
}

interface StudentClearanceModalProps {
  student: SelectedHallTicketStudent | null
  intakeGuid: string
  termOverride: string
  canView: boolean
  canIssue: boolean
  canPrintOne: boolean
  issuing: boolean
  printing: boolean
  issueErrorMessage: string | null
  onClose: () => void
  onIssue: (student: SelectedHallTicketStudent, termDisplayLabel: string) => void
  onPrint: (studentGuid: string, studentName: string | null) => void
  onOverrideTerm: (term: '1' | '2') => void
}

// ['class test'] → 'Class test'; ['a', 'b', 'c'] → 'A, b and c'
function sentenceList(items: string[]) {
  const s = items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0]
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function ClearanceLine({ label, ok, note }: { label: string; ok: boolean; note: string }) {
  return (
    <li className={`ht-check ${ok ? 'ok' : 'bad'}`}>
      <span className="ht-check-icon" aria-hidden="true"><i className={`lni ${ok ? 'lni-checkmark' : 'lni-close'}`}></i></span>
      <div>
        <div className="ht-check-label">{label}</div>
        <div className="ht-check-note">{note}</div>
      </div>
      <span className="ht-check-status">{ok ? 'Cleared' : 'Not cleared'}</span>
    </li>
  )
}

export function StudentClearanceModal({
  student,
  intakeGuid,
  termOverride,
  canView,
  canIssue,
  canPrintOne,
  issuing,
  printing,
  issueErrorMessage,
  onClose,
  onIssue,
  onPrint,
  onOverrideTerm,
}: StudentClearanceModalProps) {
  const termParam = termOverride ? (Number(termOverride) as HallTicketTerm) : null

  const { data: elig, isFetching: checking, isError: eligError, error: eligErr } = useHallTicketEligibility(
    canView && student ? student.studentGuid : null,
    canView && student ? intakeGuid || null : null,
    termParam,
  )

  if (!student) return null

  const name = elig?.studentName ?? student.studentName ?? '—'
  const effectiveTerm = termOverride ? (Number(termOverride) as HallTicketTerm) : elig?.term
  const isAutoTerm = !termOverride && !!elig?.term
  const termDisplayLabel = effectiveTerm ? `Term ${effectiveTerm}${isAutoTerm ? ' (auto)' : ''}` : 'Term (auto)'
  const effectiveExamOver = Boolean(elig?.examOver || student.blockedByExamOver)

  // Guild and NCHE are checked only for Term 2 of an even semester
  // (2, 4, 6, 8); otherwise both are null (not applicable) and omitted.
  const feePct = elig?.requiredFeePercent != null ? Number(elig.requiredFeePercent) : (effectiveTerm === 1 ? 50 : 100)
  const checks = elig ? [
    { label: 'Fee clearance', ok: elig.feeOk, note: elig.isFeeExcepted ? 'No fee clearance needed' : elig.isExempted ? 'Exemption student' : `Needs ${feePct}% of fees paid` },
    { label: 'Coursework', ok: elig.cwOk, note: 'First coursework submitted on every unit with coursework' },
    { label: 'Class test', ok: elig.ctOk, note: 'First class test submitted on every unit with a mid-semester test' },
    ...(elig.guildOk !== null ? [{ label: 'Guild fee', ok: elig.guildOk, note: 'Current-semester Guild fee paid' }] : []),
    ...(elig.ncheOk !== null ? [{ label: 'NCHE', ok: elig.ncheOk, note: 'NCHE status for the semester is Paid' }] : []),
    ...(effectiveExamOver ? [{ label: 'Exam schedule', ok: false, note: 'Exam is over — hall ticket cannot be issued' }] : []),
  ] : []
  const failing = checks.filter(c => !c.ok).map(c => c.label.toLowerCase())
  const showChecks = !checking && !eligError && !!elig && !elig.alreadyIssued

  return (
    <div className="modal-overlay open" onClick={onClose}>
      {/* .ht-panel sets overflow: hidden — keep the modal's scroll on short screens. */}
      <section
        className="modal modal-lg ht-panel"
        style={{ overflowY: 'auto' }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ht-student-name"
        onClick={e => e.stopPropagation()}
      >
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-ticket"></i> Hall Ticket · {termDisplayLabel}</div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close"><i className="lni lni-close"></i></button>
        </div>

        <header className="ht-id">
          <StudentAvatar className="ht-avatar" photoUrl={null} initials={studentInitials(name)} />
          <div className="ht-id-main">
            <div className="ht-name-row">
              <h2 className="ht-name" id="ht-student-name">{name}</h2>
              {student.studentRegNo && <span className="ht-reg" title="Reg No.">{student.studentRegNo}</span>}
            </div>
            <dl className="ht-meta">
              <div><dt>Programme</dt><dd>{codeName(student.programCode, student.programName) || '—'}</dd></div>
              <div><dt>Semester</dt><dd>{student.semCode || '—'}</dd></div>
              <div><dt>Batch</dt><dd>{student.batchCode || '—'}</dd></div>
            </dl>
          </div>
        </header>

        {!(elig?.alreadyIssued && !checking && !eligError) && (
          <div className="ht-body">
            <div className="ht-checks-hdr">
              <h3 className="ht-checks-title">Exam clearance · {termDisplayLabel}</h3>
              {showChecks && (
                <div className="ht-tally">
                  <span className="ht-meter" aria-hidden="true">
                    {checks.map(c => <span key={c.label} className={c.ok ? 'ok' : 'bad'} />)}
                  </span>
                  {checks.length - failing.length} of {checks.length} cleared
                </div>
              )}
            </div>

            {checking ? (
              <div className="ht-state" role="status"><span className="ht-spin" aria-hidden="true"></span> Checking clearances…</div>
            ) : eligError || !elig ? (
              <div className="ht-state err" role="alert" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
                <div className="flex items-center gap-2">
                  <i className="lni lni-warning" aria-hidden="true"></i>
                  {eligErr instanceof Error && eligErr.message ? eligErr.message : 'Couldn’t check eligibility. Please try again.'}
                </div>
                {eligErr instanceof Error && /Could not determine the hall ticket term/i.test(eligErr.message || '') && (
                  <div className="mt-1 text-xs bg-amber-50 p-2.5 rounded border border-amber-200 text-amber-900 w-full text-left font-normal">
                    <p className="font-semibold mb-1">Server could not auto-detect the term for this student.</p>
                    <p className="mb-2">Select a term override below to continue:</p>
                    <div className="flex gap-2">
                      <button type="button" className="btn btn-sm btn-primary py-0.5 px-2 text-xs" onClick={() => onOverrideTerm('1')}>Override to Term 1</button>
                      <button type="button" className="btn btn-sm btn-primary py-0.5 px-2 text-xs" onClick={() => onOverrideTerm('2')}>Override to Term 2</button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                {effectiveExamOver && (
                  <div className="info-box mb-3" style={{ borderColor: 'var(--red-bd)', background: 'var(--red-bg)', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <i className="lni lni-ban" style={{ fontSize: 18, flexShrink: 0, color: 'var(--red)' }}></i>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                      Exam is over — hall ticket cannot be issued
                    </div>
                  </div>
                )}
                <ul className="ht-checks">
                  {checks.map(c => <ClearanceLine key={c.label} {...c} />)}
                </ul>
                {issueErrorMessage && (
                  <div className="ht-state err" role="alert" style={{ marginTop: 12 }}>
                    <i className="lni lni-warning" aria-hidden="true"></i> {issueErrorMessage}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {elig && !checking && !eligError && (
          elig.alreadyIssued ? (
            <footer className="ht-verdict ok">
              <div className="ht-verdict-msg">
                <i className="lni lni-checkmark-circle" aria-hidden="true"></i>
                <div>
                  <div className="ht-verdict-title">{termDisplayLabel} hall ticket already issued</div>
                  <div className="ht-verdict-sub">
                    {effectiveExamOver
                      ? 'Exam is over — printing and re-issuing are disabled.'
                      : canPrintOne
                        ? 'Ready to print a single hall ticket PDF.'
                        : 'Hall ticket is active for this term.'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {canIssue && (
                  <button type="button" className="btn btn-neu" onClick={() => onIssue(student, termDisplayLabel)} disabled={issuing || effectiveExamOver}>
                    <i className="lni lni-reload"></i> {issuing ? 'Updating…' : 'Refresh Issue Date'}
                  </button>
                )}
                {canPrintOne && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onPrint(student.studentGuid, student.studentName)}
                    disabled={printing || effectiveExamOver}
                  >
                    <i className={`lni ${printing ? 'lni-spinner-solid animate-spin' : 'lni-printer'}`}></i>{' '}
                    {printing ? 'Generating…' : 'Print Ticket'}
                  </button>
                )}
              </div>
            </footer>
          ) : effectiveExamOver ? (
            <footer className="ht-verdict bad">
              <div className="ht-verdict-msg">
                <i className="lni lni-ban" aria-hidden="true"></i>
                <div>
                  <div className="ht-verdict-title">Exam is over</div>
                  <div className="ht-verdict-sub">Exam is over — hall ticket cannot be issued</div>
                </div>
              </div>
            </footer>
          ) : elig.canIssue ? (
            <footer className="ht-verdict ok">
              <div className="ht-verdict-msg">
                <i className="lni lni-checkmark-circle" aria-hidden="true"></i>
                <div>
                  <div className="ht-verdict-title">Eligible for a {termDisplayLabel} hall ticket</div>
                  <div className="ht-verdict-sub">Every clearance is in place.</div>
                </div>
              </div>
              {canIssue && (
                <button type="button" className="btn btn-primary" onClick={() => onIssue(student, termDisplayLabel)} disabled={issuing}>
                  <i className="lni lni-ticket"></i> {issuing ? 'Issuing…' : 'Issue Hall Ticket'}
                </button>
              )}
            </footer>
          ) : (
            <footer className="ht-verdict bad">
              <div className="ht-verdict-msg">
                <i className="lni lni-ban" aria-hidden="true"></i>
                <div>
                  <div className="ht-verdict-title">Not eligible yet</div>
                  <div className="ht-verdict-sub">
                    {failing.length ? `${sentenceList(failing)} ${failing.length === 1 ? 'isn’t' : 'aren’t'} cleared. The ticket can be issued once ${failing.length === 1 ? 'it is' : 'they are'}.` : 'A clearance isn’t in place yet.'}
                  </div>
                </div>
              </div>
            </footer>
          )
        )}
      </section>
    </div>
  )
}
