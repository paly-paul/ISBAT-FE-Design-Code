'use client'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { SearchSelect } from '@/components/SearchSelect'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useTimetableIntakes, useTimetableByBatch, useTimetableDownload, useTimeSlots } from '@/hooks/academic/useTimetable'
import { getBatchDropdown } from '@/lib/api/academic/batch'
import type { TimetableEntry } from '@/lib/api/academic/timetable'
import {
  BOTH_TERMS, TERM_OPTIONS_WITH_BOTH, useTeachingDays, intakeOptionLabel, entryUnits, isOverCapacity, allowedDayCodes,
  shiftBadge, shiftHint, TimetableMatrix, TtCard,
} from '@/components/timetable/ttShared'

// Batch View (timetable-page.md §3) — one batch's week, from
// GET /timetables/by-batch. Columns are the time slots of the batch time(s)
// its entries use. Any intake can be viewed. With Both terms the entries are
// split by term into one grid each: the same day and slot can be filled in
// both terms, and that isn't a clash.
function shiftsOf(entries: TimetableEntry[]) {
  return Array.from(new Map(entries.map(e => [e.batchTimeGuid, e.batchTimeName])).entries())
}

export default function BatchViewPage() {
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  const { download, pending } = useTimetableDownload(showToast)
  const { data: ttIntakes } = useTimetableIntakes()
  const { data: intakes = [] } = useIntakesDropdown()
  const [intakeGuid, setIntakeGuid] = useState('')
  const [term, setTerm] = useState('1')
  const [batchGuid, setBatchGuid] = useState('')
  const [myBatches, setMyBatches] = useState(false)
  const [shown, setShown] = useState<{ batchGuid: string; intakeGuid: string; term: number } | null>(null)

  useEffect(() => {
    if (!intakeGuid) {
      const defaultGuid = ttIntakes?.currentIntakeGuid || intakes.find(i => i.currentIntake)?.intakeGuid || intakes[0]?.intakeGuid
      if (defaultGuid) setIntakeGuid(defaultGuid)
    }
  }, [intakeGuid, ttIntakes, intakes])

  // Batches of the chosen intake (batches/dropdown?intakeGuid=) — code only.
  // "My batches" narrows it to those the user heads as programme head.
  const batchQuery = useQuery({
    queryKey: ['batches', 'dropdown', 'intake', intakeGuid, ...(myBatches ? ['mine'] : [])],
    queryFn: () => getBatchDropdown(undefined, undefined, intakeGuid, myBatches),
    enabled: !!intakeGuid,
  })
  const batches = batchQuery.data ?? []

  const { days } = useTeachingDays()
  const { data: allSlots = [] } = useTimeSlots(null)
  const tt = useTimetableByBatch(shown?.batchGuid ?? null, shown?.intakeGuid ?? null, shown?.term ?? 1)
  const data = tt.data

  const entries = data?.entries ?? []
  const shifts = shiftsOf(entries)
  const bothTerms = shown?.term === BOTH_TERMS
  // A term with no entries is left out.
  const grids = bothTerms
    ? [1, 2].map(t => ({ term: t, entries: entries.filter(e => e.term === t) })).filter(g => g.entries.length > 0)
    : [{ term: shown?.term ?? 1, entries }]
  const intakeLabel = intakes.find(i => i.intakeGuid === shown?.intakeGuid)

  function renderGrid(gridEntries: TimetableEntry[]) {
    const gridShifts = shiftsOf(gridEntries)
    return (
      <TimetableMatrix
        days={days}
        slots={allSlots.filter(s => gridShifts.some(([g]) => g === s.batchTimeGuid))}
        entries={gridEntries}
        // Apply the shift's day rule only when the batch keeps to one shift.
        allowedDays={gridShifts.length === 1 ? allowedDayCodes(gridShifts[0][1]) : null}
        offLabel={d => `${d.dayName} — not applicable (${gridShifts[0]?.[1]} programme)`}
        renderEntry={e => {
          const u = entryUnits(e)
          return <TtCard code={u.code} name={u.name} over={isOverCapacity(e)} metaLeft={e.lecturerName ?? '—'} metaRight={e.roomCode} />
        }}
      />
    )
  }

  return (
    <>
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Batch-wise Timetable View</div>
          <div className="pg-sub">Weekly class distribution per cohort — check for gaps and overlaps</div>
        </div>
        <div className="flex items-center gap-[10px] flex-wrap tt-no-print">
          <PageHelpButton />
          {permissions.export && (
            <div className="flex gap-2 tt-no-print">
              <button type="button" className="btn btn-primary btn-sm" disabled={!data || !!pending} onClick={() => shown && download({ view: 'by-batch', params: { ...shown, format: 'Pdf' } })}>
                <i className={`lni ${pending === 'by-batch-Pdf' ? 'lni-spinner-arrow spin' : 'lni-download'}`}></i> Export PDF
              </button>
              <button type="button" className="btn btn-neu btn-sm" disabled={!data || !!pending} onClick={() => shown && download({ view: 'by-batch', params: { ...shown, format: 'Xlsx' } })}>
                <i className={`lni ${pending === 'by-batch-Xlsx' ? 'lni-spinner-arrow spin' : 'lni-download'}`}></i> Export Excel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="tt-filter-bar tt-no-print">
        <div className="fg" style={{ minWidth: 200 }}>
          <label className="lbl">Session <span className="req">*</span></label>
          <SearchSelect placeholder="— Session —" options={intakes.map(i => ({ value: i.intakeGuid, label: intakeOptionLabel(i) }))} value={intakeGuid} onChange={v => { setIntakeGuid(v); setBatchGuid('') }} />
        </div>
        <div className="fg" style={{ minWidth: 110 }}>
          <label className="lbl">Term</label>
          <SearchSelect options={TERM_OPTIONS_WITH_BOTH} value={term} onChange={setTerm} />
        </div>
        <div className="fg" style={{ minWidth: 240 }}>
          <label className="lbl">Batch <span className="req">*</span></label>
          <SearchSelect
            placeholder={!intakeGuid ? 'Pick a session first' : batchQuery.isLoading ? 'Loading…' : batches.length === 0 ? 'No batches for this session' : '— Select batch —'}
            options={batches.map(b => ({ value: b.batchGuid, label: b.batchCode }))}
            value={batchGuid}
            onChange={setBatchGuid}
            disabled={!intakeGuid}
            isLoading={batchQuery.isLoading}
          />
        </div>
        <button type="button" role="switch" aria-checked={myBatches} className="stmt-switch" onClick={() => { setMyBatches(v => !v); setBatchGuid('') }} title="List only the batches you head as programme head">
          <span className="stmt-switch-track"><span className="stmt-switch-thumb" /></span>
          My batches
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!intakeGuid || !batchGuid} onClick={() => setShown({ batchGuid, intakeGuid, term: +term })}>Generate</button>
        <button type="button" className="btn btn-neu btn-sm" disabled={!shown || tt.isFetching} onClick={() => tt.refetch()} aria-label="Reload"><i className={`lni ${tt.isFetching ? 'lni-spinner-arrow spin' : 'lni-reload'}`}></i></button>
        <div className="tt-filter-end">
          <span className="text-g500" style={{ fontSize: 'var(--fs-sm)' }}>Coverage:</span>
          <span className="badge badge-grey" title="Needs a batch coverage API">Not available yet</span>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {!shown ? (
          <div className="tt-cal-placeholder"><i className="lni lni-users" aria-hidden="true"></i>Pick a session and batch, then Generate.</div>
        ) : tt.isLoading ? (
          <div className="tt-cal-placeholder"><i className="lni lni-spinner-arrow spin" aria-hidden="true"></i>Loading the timetable…</div>
        ) : tt.isError ? (
          <div className="tt-cal-placeholder" style={{ color: 'var(--red)' }}><i className="lni lni-warning" aria-hidden="true"></i>{(tt.error as Error)?.message || 'Could not load this timetable.'}</div>
        ) : data && (
          <>
            <div className="tt-matrix-card-hdr">
              <div>
                <div className="card-title">{data.batchCode} — {intakeLabel ? intakeOptionLabel(intakeLabel) : 'Session'} · {bothTerms ? 'Both terms' : `Term ${shown.term}`}</div>
                <div className="text-g500" style={{ fontSize: 'var(--fs-sm)', marginTop: 2 }}>{data.studentCount} students enrolled</div>
              </div>
              <div className="flex gap-2 flex-wrap">
                {shifts.map(([g, name]) => <span key={g} className={`badge ${shiftBadge(name)}`}>{name} Shift</span>)}
                {shifts.length === 1 && <span className="badge badge-grey">{shiftHint(shifts[0][1]).replace(' only', '')}</span>}
              </div>
            </div>
            <div style={{ padding: 14 }}>
              {entries.length === 0 ? (
                <div className="tt-cal-placeholder" style={{ minHeight: 200 }}><i className="lni lni-calendar" aria-hidden="true"></i>No classes scheduled for {data.batchCode} {bothTerms ? 'in either term' : 'this term'}.</div>
              ) : (
                <div className="flex flex-col gap-5">
                  {grids.map(g => (
                    <section key={g.term} aria-label={`Term ${g.term}`}>
                      {bothTerms && <h2 className="card-title" style={{ marginBottom: 8 }}>Term {g.term}</h2>}
                      {renderGrid(g.entries)}
                    </section>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
    <Toast toast={toast} />
    </>
  )
}
