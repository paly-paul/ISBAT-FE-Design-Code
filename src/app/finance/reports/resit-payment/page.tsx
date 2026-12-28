'use client'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { FilterPanel } from '@/components/FilterPanel'
import {
  exportResitPaymentReport, getResitPaymentPreview, getResitPaymentResits, getResitPaymentStudents,
} from '@/lib/api/finance/resitPaymentReport'
import { fmtReportAmount, fmtReportDate, reportErrorMessage } from '@/lib/reportFormat'

// Resit Payment Report (RPT-054) — erp-docs/pages/finance/
// resit-payment-report-page.md. One student's resit fee statement for one
// resit: applied units, payments and total paid. Shown as received; amounts
// are never added up on the page.

const dash = (v: string | null | undefined) => (v?.trim() ? v : '-')
const yesNo = (b: boolean) => (b ? 'Yes' : 'No')

export default function ResitPaymentReportPage() {
  const [resitGuid, setResitGuid] = useState('')
  const [studentGuid, setStudentGuid] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)

  // Resit dropdown on page open; students once a resit is chosen.
  const resitsQuery = useQuery({ queryKey: ['finance', 'resit-payment', 'resits'], queryFn: getResitPaymentResits })
  const studentsQuery = useQuery({
    queryKey: ['finance', 'resit-payment', 'students', resitGuid],
    queryFn: () => getResitPaymentStudents(resitGuid),
    enabled: !!resitGuid,
  })

  const resitOptions = useMemo(() => (resitsQuery.data ?? []).map(r => ({ value: r.resitGuid, label: r.intakeDescription ? `${r.refCode} — ${r.intakeDescription}` : r.refCode })), [resitsQuery.data])
  const studentOptions = useMemo(() => (studentsQuery.data ?? []).map(s => {
    const no = s.studentRegNo?.trim() || s.studentNum?.trim()
    return { value: s.studentGuid, label: no ? `${s.studentName} (${no})` : s.studentName }
  }), [studentsQuery.data])

  // A new resit clears the chosen student.
  function pickResit(v: string) { setResitGuid(v); setStudentGuid('') }

  // ── Process: the saved pair ─────────────────────────────────────────────
  const [saved, setSaved] = useState<{ resitGuid: string; studentGuid: string } | null>(null)
  const [runId, setRunId] = useState(0)

  function handleProcess() {
    if (!resitGuid || !studentGuid) return
    setSaved({ resitGuid, studentGuid })
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }
  // Back to how the page opened: default filters and no report.
  function handleReset() {
    setResitGuid('')
    setStudentGuid('')
    setSaved(null)
  }

  const preview = useQuery({
    queryKey: ['finance', 'resit-payment-report', runId, saved],
    queryFn: () => getResitPaymentPreview(saved!.resitGuid, saved!.studentGuid),
    enabled: !!saved,
    gcTime: 0,
  })
  const d = preview.data
  const processing = preview.isFetching

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Resit Payment Report</div>
          <div className="pg-sub">What one student has paid for one resit: applied units, receipts and total paid</div>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={saved ? 2 : 0}
        leading={d ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Resit</span>{d.refCode}</span>
              <span className="rpt-chip"><span className="rpt-chip-lbl">Student</span>{dash(d.studentName)}</span>
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Choose a resit and a student, then Process</span>
        )}
        footer={<>
          <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>Resit and Student are required.</span>
          <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleProcess} disabled={processing || !resitGuid || !studentGuid} aria-busy={processing}>
            <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Processing…' : 'Process'}
          </button>
        </>}
      >
        <div className="rpt-filter-grid" id="rpt-filters">
          <div className="fg m-0 span2">
            <label className="lbl">Resit <span className="req">*</span></label>
            <SearchSelect placeholder="Select" options={resitOptions} value={resitGuid} onChange={pickResit} isLoading={resitsQuery.isLoading} />
            {resitsQuery.isError && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{reportErrorMessage(resitsQuery.error, 'Couldn’t load the resits.')}</p>}
          </div>
          <div className="fg m-0 span2">
            <label className="lbl">Student <span className="req">*</span></label>
            <SearchSelect
              placeholder={resitGuid ? 'Search name or number' : 'Choose a resit first'}
              options={studentOptions}
              value={studentGuid}
              onChange={setStudentGuid}
              disabled={!resitGuid}
              isLoading={studentsQuery.isFetching}
            />
            {studentsQuery.isError && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{reportErrorMessage(studentsQuery.error, 'Couldn’t load the students.')}</p>}
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose a resit and a student, then Process</div>
          </div>
        ) : preview.isError ? (
          <div className="rpt-empty">
            <i className="lni lni-warning" aria-hidden="true" style={{ color: 'var(--red)' }} />
            <div className="rpt-empty-title">Couldn’t load the report</div>
            <div style={{ fontSize: 13, marginBottom: 14 }}>{reportErrorMessage(preview.error, 'Something went wrong. Please try again.')}</div>
            <button className="btn btn-neu btn-sm" onClick={() => preview.refetch()}><i className="lni lni-reload" aria-hidden="true" /> Try again</button>
          </div>
        ) : !d ? (
          <div className="rpt-empty">
            <i className="lni lni-spinner-arrow spin" aria-hidden="true" />
            <div className="rpt-empty-title">Building the report…</div>
          </div>
        ) : (
          <>
            {/* Header: student name, number, programme, current semester. */}
            <div className="rpt-results-hdr">
              <div className="rpt-count">
                <strong>{dash(d.studentName)}</strong> · {dash(d.studentNumber)} · {dash(d.programName)} · {dash(d.semesterName)}
              </div>
              <ReportExportControls
                resetKey={runId}
                mockFileName="Resit_Payment_Report.xlsx"
                startExport={() => exportResitPaymentReport(saved.resitGuid, saved.studentGuid)}
                hideWithoutPermission
              />
            </div>

            <div className="rpt-count" style={{ margin: '4px 0 8px' }}><strong>Applied Units</strong></div>
            <ScrollTable className="rpt-scroll">
              <table>
                <thead>
                  <tr><th>Code</th><th>Name</th><th>UE Type</th><th>Receipt</th><th>Payment Date</th><th>Paid</th><th>IA</th><th>UE</th></tr>
                </thead>
                <tbody>
                  {d.units.length === 0 ? (
                    <tr><td colSpan={8} className="text-g400">-</td></tr>
                  ) : d.units.map((u, i) => (
                    <tr key={`${u.unitCode ?? ''}-${i}`}>
                      <td className="rpt-mono">{dash(u.unitCode)}</td>
                      <td>{dash(u.unitName)}</td>
                      <td>{dash(u.ueType?.name)}</td>
                      <td className="rpt-mono">{dash(u.receipt)}</td>
                      <td>{u.payDate ? fmtReportDate(u.payDate) : '-'}</td>
                      <td>{yesNo(u.isFeePaid)}</td>
                      <td>{yesNo(u.cw)}</td>
                      <td>{yesNo(u.ue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>

            <div className="rpt-count" style={{ margin: '20px 0 8px' }}><strong>Payments</strong></div>
            <ScrollTable className="rpt-scroll">
              <table>
                <thead>
                  <tr><th>Receipt</th><th>Payment Date</th><th className="num">Amount</th><th>Currency</th></tr>
                </thead>
                <tbody>
                  {d.payments.length === 0 ? (
                    <tr><td colSpan={4} className="text-g400">-</td></tr>
                  ) : d.payments.map((p, i) => (
                    <tr key={`${p.receipt ?? ''}-${i}`}>
                      <td className="rpt-mono">{dash(p.receipt)}</td>
                      <td>{p.payDate ? fmtReportDate(p.payDate) : '-'}</td>
                      <td className="num">{fmtReportAmount(p.amount)}</td>
                      <td>{p.currencyCode}</td>
                    </tr>
                  ))}
                  {/* Total Amount Paid: one line per currency, as returned. */}
                  {d.totals.map(t => (
                    <tr key={`total-${t.currencyCode}`} style={{ fontWeight: 700 }}>
                      <td>Total Amount Paid</td><td />
                      <td className="num">{fmtReportAmount(t.amount)}</td>
                      <td>{t.currencyCode}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          </>
        )}
      </div>
    </div>
  )
}
