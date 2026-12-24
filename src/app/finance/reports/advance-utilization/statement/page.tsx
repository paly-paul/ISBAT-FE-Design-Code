'use client'
import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { codeName } from '@/lib/codeName'
import { AdvanceStatementRow, exportAdvanceStatement, getAdvanceStatement } from '@/lib/api/finance/advanceUtilizationReport'
import { fmtReportAmount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

// Advance Utilization statement (RPT-042) — opened by View on the list; not in
// the menu. The doc's route is .../advance-utilization/{paymentAdvanceGuid};
// the static export can't serve a dynamic segment, so the guid travels as
// ?paymentAdvanceGuid= (as the Applicant Profile does). Rows are shown in the
// order received; nothing is recalculated.

const LIST_ROUTE = '/finance/reports/advance-utilization'

const dash = (v: string | null | undefined) => (v?.trim() ? v : '—')
const amt = (n: number | null) => (n == null ? '—' : fmtReportAmount(n))

function StatementContent() {
  const router = useRouter()
  const paymentAdvanceGuid = useSearchParams().get('paymentAdvanceGuid') ?? ''
  const [showCancelled, setShowCancelled] = useState(true)

  const statementQuery = useQuery({
    queryKey: ['finance', 'advance-utilization', 'statement', paymentAdvanceGuid, showCancelled],
    queryFn: () => getAdvanceStatement(paymentAdvanceGuid, showCancelled),
    enabled: !!paymentAdvanceGuid,
  })
  const s = statementQuery.data
  const cancelledRows = s?.cancelledRows ?? []

  const header = (
    <div className="pg-hdr">
      <div>
        <div className="pg-title">Advance Statement</div>
        <div className="pg-sub">How this advance deposit was used up</div>
      </div>
      <button type="button" className="btn btn-neu btn-sm" onClick={() => router.push(LIST_ROUTE)}>
        <i className="lni lni-arrow-left" aria-hidden="true" /> Back to report
      </button>
    </div>
  )

  if (!paymentAdvanceGuid) {
    return (
      <div className="page active">
        {header}
        <div className="card"><div className="rpt-empty">
          <i className="lni lni-files" aria-hidden="true" />
          <div className="rpt-empty-title">No deposit selected</div>
          <div style={{ fontSize: 13 }}>Open this page from View on the Advance Utilization Report.</div>
        </div></div>
      </div>
    )
  }

  const rowCells = (r: AdvanceStatementRow, withBalance: boolean) => (
    <>
      <td>{fmtReportDate(r.date)}</td>
      <td className="rpt-mono">{dash(r.reference)}</td>
      <td>{dash(r.semesterName)}</td>
      <td>{dash(r.ledgerName)}</td>
      <td className="num">{amt(r.amount)}</td>
      <td className="num">{amt(r.discount)}</td>
      <td className="num">{amt(r.net)}</td>
      <td>{r.currencyCode}</td>
      {withBalance && <td className="num">{amt(r.balance)}</td>}
    </>
  )
  const rowHeaders = (
    <>
      <th>Payment Adjustment Date</th><th>Reference</th><th>Semester</th><th>Ledger Name</th>
      <th className="num">Amount</th><th className="num">Discount</th><th className="num">Net</th><th>Currency</th>
    </>
  )

  return (
    <div className="page active">
      {header}

      <div className="card">
        {statementQuery.isError ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the statement</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>{reportErrorMessage(statementQuery.error, 'Something went wrong. Please try again.')}</div>
            <button className="btn btn-neu btn-sm" onClick={() => statementQuery.refetch()}><i className="lni lni-reload" aria-hidden="true" /> Try again</button>
          </div>
        ) : !s ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Loading the statement…</div>
          </div>
        ) : (
          <>
            {/* Header: student, programme, semester, deposit, currency and balances. */}
            <div className="rpt-results-hdr" style={{ alignItems: 'flex-start' }}>
              <dl className="grid gap-x-8 gap-y-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', flex: 1, fontSize: 'var(--fs-md)' }}>
                {[
                  ['Student Name', dash(s.studentName)],
                  ['Student Number', dash(s.studentNumber)],
                  ['Programme', codeName(s.programCode, s.programName) || '—'],
                  ['Semester', dash(s.semesterName)],
                  ['Deposit', `${s.depositCode}${s.receipt ? ` · Receipt ${s.receipt}` : ''}`],
                  ['Currency', s.currencyCode],
                  ['Advance amount', fmtReportAmount(s.openingAmount)],
                  ['Closing balance', fmtReportAmount(s.closingBalance)],
                  ['Saved balance', fmtReportAmount(s.savedBalance)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-g400" style={{ fontSize: 12 }}>{k}</dt>
                    <dd style={{ fontWeight: 600 }}>{v}</dd>
                  </div>
                ))}
              </dl>
              <ReportExportControls
                resetKey={showCancelled ? 1 : 0}
                mockFileName="Advance_Statement.xlsx"
                startExport={() => exportAdvanceStatement(paymentAdvanceGuid, showCancelled)}
                hideWithoutPermission
                permissionPath={LIST_ROUTE}
              />
            </div>

            <div className="flex items-center gap-2" style={{ margin: '12px 0' }}>
              <label className="flex items-center gap-2 cursor-pointer" style={{ fontSize: 'var(--fs-md)' }}>
                <input type="checkbox" checked={showCancelled} onChange={e => setShowCancelled(e.target.checked)} />
                Show cancelled
              </label>
              {statementQuery.isFetching && <i className="lni lni-spinner-arrow spin text-g400" aria-hidden="true" />}
            </div>

            <ScrollTable className="rpt-scroll">
              <table>
                <thead><tr>{rowHeaders}<th className="num">Balance</th></tr></thead>
                <tbody>
                  {s.rows.length === 0 ? (
                    <tr><td colSpan={9} className="text-g400">No entries.</td></tr>
                  ) : s.rows.map((r, i) => <tr key={i}>{rowCells(r, true)}</tr>)}
                </tbody>
              </table>
            </ScrollTable>

            {showCancelled && cancelledRows.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <div className="rpt-count" style={{ marginBottom: 8 }}><strong>Cancelled entries</strong></div>
                <ScrollTable className="rpt-scroll">
                  <table>
                    <thead><tr>{rowHeaders}</tr></thead>
                    <tbody>
                      {cancelledRows.map((r, i) => <tr key={i}>{rowCells(r, false)}</tr>)}
                    </tbody>
                  </table>
                </ScrollTable>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default function AdvanceStatementPage() {
  return (
    <Suspense>
      <StatementContent />
    </Suspense>
  )
}
