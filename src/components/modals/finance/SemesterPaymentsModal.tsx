'use client'
import { ModalProps } from '../types'
import type { SemesterPayment } from '@/lib/api/finance/paymentConsole'

interface SemesterPaymentsModalProps extends ModalProps {
  semesterPayments: SemesterPayment[]
  // semesterPaymentsCurrencyCode: the currency of the semester totals only.
  currencyCode: string | null
}

function fmtAmt(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// A ledger amount with its own currency under it, as in UpcomingSemestersModal.
function LedgerAmount({ amount, code }: { amount: number; code: string | null }) {
  return (
    <span>
      {fmtAmt(amount)}
      {code && <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>({code})</span>}
    </span>
  )
}

// Opened from Payment Console's "Semester paid" card: what was scheduled, paid
// and is still owed per semester, fully paid ledgers included. Everything is
// shown as returned, in the order returned; a null total shows no amount.
export function SemesterPaymentsModal({ isOpen, onClose, semesterPayments, currencyCode }: SemesterPaymentsModalProps) {
  if (!isOpen) return null

  const total = (n: number | null) => (n == null ? '—' : `${fmtAmt(n)}${currencyCode ? ` ${currencyCode}` : ''}`)

  return (
    <div className="modal-overlay open">
      <div className="modal modal-lg" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '85vh' }}>
        <div className="modal-hdr modal-hdr-blue" style={{ flexShrink: 0 }}>
          <div className="modal-title"><i className="lni lni-calendar"></i> Semester Payments</div>
          <button className="modal-close" onClick={onClose} aria-label="Close"><i className="lni lni-close"></i></button>
        </div>

        <div style={{ padding: 20, overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          {semesterPayments.length === 0 ? (
            <div className="text-g400 text-center" style={{ padding: 24, fontSize: 12.5 }}>No semester payments to show.</div>
          ) : semesterPayments.map(sem => {
            // The backend sends 0% when a total is missing, which isn't a real figure.
            const totalMissing = sem.scheduledAmount == null || sem.paidAmount == null || sem.outstanding == null
            return (
              <div key={sem.semesterGuid} className="mb-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-bold text-g700" style={{ fontSize: 13 }}>
                    {sem.semesterName}
                    {sem.isCurrent && <span className="badge badge-blue" style={{ marginLeft: 8 }}>Current</span>}
                  </span>
                  <span className="font-bold text-g700" style={{ fontSize: 13 }}>{totalMissing ? '—' : `${sem.paidPercentage}% paid`}</span>
                </div>
                <div className="recgrid recgrid-4col">
                  <div className="recgrid-row recgrid-hdr">
                    <span>Ledger</span>
                    <span>Scheduled</span>
                    <span>Paid</span>
                    <span>Outstanding</span>
                  </div>
                  {sem.ledgers.map((l, i) => (
                    <div className="recgrid-row recgrid-body" key={`${l.ledgerGuid ?? 'none'}-${i}`}>
                      <span>
                        <span>
                          {l.ledgerName}{l.ledgerNum ? ` (${l.ledgerNum})` : ''}
                          {l.semesterName && l.semesterName !== sem.semesterName && (
                            <span className="text-g400" style={{ display: 'block', fontSize: 11, fontWeight: 600 }}>{l.semesterName}</span>
                          )}
                        </span>
                      </span>
                      <span data-label="Scheduled"><LedgerAmount amount={l.scheduledAmount} code={l.currencyCode} /></span>
                      <span data-label="Paid" className="font-bold text-green"><LedgerAmount amount={l.paidAmount} code={l.currencyCode} /></span>
                      <span data-label="Outstanding" className={l.outstanding === 0 ? 'font-bold text-green' : 'font-bold text-amber'}><LedgerAmount amount={l.outstanding} code={l.currencyCode} /></span>
                    </div>
                  ))}
                  {([['Total scheduled', sem.scheduledAmount], ['Total paid', sem.paidAmount], ['Total outstanding', sem.outstanding]] as const).map(([label, amount]) => (
                    <div className="recgrid-foot recgrid-total" key={label}>
                      <span>{label}</span>
                      <span>{total(amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        <div className="modal-footer" style={{ flexShrink: 0 }}>
          <button className="btn btn-neu flex-1 justify-center" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
