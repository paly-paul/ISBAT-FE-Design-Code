'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FilterPanel } from '@/components/FilterPanel'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { TableLoadingState } from '@/components/TableLoadingState'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { codeName } from '@/lib/codeName'
import {
  exportFeedbackComments,
  exportFeedbackRatings,
  getFeedbackComments,
  getFeedbackLecturers,
  getFeedbackRatingsPreview,
  getFeedbackUnits,
  type FeedbackReportFilters,
} from '@/lib/api/student/feedbackReport'
import { reportErrorMessage } from '@/lib/reportFormat'

type FeedbackTab = 'ratings' | 'comments'

function hasSubPermission(perms: Record<string, boolean>, ...keys: string[]): boolean {
  const lowered = new Map(Object.entries(perms).map(([k, v]) => [k.toLowerCase(), v]))
  return keys.some(k => lowered.get(k.toLowerCase()) === true)
}

/**
 * RPT-039 — Admin Feedback Report (/student/reports/feedback).
 * Shows per-question average ratings (up to 7) and permission-gated Comments tab.
 */
export default function AdminFeedbackReportPage() {
  const permissions = usePagePermissions()
  const canViewComments = hasSubPermission(
    permissions,
    'comments.get',
    'commentsget',
    'student.feedbackreport.comments.get',
  )
  const canViewCommentsIdentity = hasSubPermission(
    permissions,
    'comments.identity',
    'commentsidentity',
    'student.feedbackreport.comments.identity',
  )

  const intakesQ = useIntakesDropdown()
  const currentIntakeGuid = intakesQ.data?.find(i => i.currentIntake)?.intakeGuid ?? ''

  const [intakeGuidState, setIntakeGuidState] = useState('')
  const [intakeCleared, setIntakeCleared] = useState(false)
  const intakeGuid = intakeGuidState || (intakeCleared ? '' : currentIntakeGuid)

  const [lecturerGuid, setLecturerGuid] = useState('')
  const [unitGuid, setUnitGuid] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [activeTab, setActiveTab] = useState<FeedbackTab>('ratings')

  const [saved, setSaved] = useState<FeedbackReportFilters | null>(null)
  const [savedLabels, setSavedLabels] = useState<{ intake: string; lecturer: string; unit: string } | null>(null)
  const [runId, setRunId] = useState(0)

  const lecturersQ = useQuery({
    queryKey: ['students', 'feedback-report', 'lecturers', intakeGuid],
    queryFn: () => getFeedbackLecturers(intakeGuid),
    enabled: !!intakeGuid,
    staleTime: 60_000,
  })

  const unitsQ = useQuery({
    queryKey: ['students', 'feedback-report', 'units', intakeGuid, lecturerGuid],
    queryFn: () => getFeedbackUnits(intakeGuid, lecturerGuid),
    enabled: !!intakeGuid && !!lecturerGuid,
    staleTime: 60_000,
  })

  const intakeOptions = useMemo(
    () => (intakesQ.data ?? []).map(i => ({
      value: i.intakeGuid,
      label: `${i.intakeCode} — ${i.description}${i.currentIntake ? ' (current)' : ''}`,
    })),
    [intakesQ.data],
  )
  const lecturerOptions = useMemo(
    () => (lecturersQ.data ?? []).map(l => ({
      value: l.lecturerGuid,
      label: l.lecturerName?.trim() || 'Unnamed lecturer',
    })),
    [lecturersQ.data],
  )
  const unitOptions = useMemo(
    () => [
      { value: '', label: 'All Units' },
      ...(unitsQ.data ?? []).map(u => ({
        value: u.courseUnitGuid,
        label: codeName(u.unitCode, u.unitName) || 'Unnamed unit',
      })),
    ],
    [unitsQ.data],
  )

  function onIntakeChange(v: string) {
    setIntakeGuidState(v)
    setIntakeCleared(!v)
    setLecturerGuid('')
    setUnitGuid('')
  }

  function onLecturerChange(v: string) {
    setLecturerGuid(v)
    setUnitGuid('')
  }

  function handleProcess() {
    if (!intakeGuid || !lecturerGuid) return
    setSaved({
      intakeGuid,
      lecturerGuid,
      unitGuid: unitGuid || undefined,
    })
    setSavedLabels({
      intake: intakeOptions.find(o => o.value === intakeGuid)?.label ?? '',
      lecturer: lecturerOptions.find(o => o.value === lecturerGuid)?.label ?? '',
      unit: unitGuid ? (unitOptions.find(o => o.value === unitGuid)?.label ?? 'Selected unit') : 'All Units',
    })
    setRunId(r => r + 1)
    setFiltersOpen(false)
  }

  function handleReset() {
    setIntakeGuidState('')
    setIntakeCleared(false)
    setLecturerGuid('')
    setUnitGuid('')
    setSaved(null)
    setSavedLabels(null)
    setActiveTab('ratings')
  }

  const ratingsQ = useQuery({
    queryKey: ['students', 'feedback-report', 'preview', runId, saved],
    queryFn: () => getFeedbackRatingsPreview(saved as FeedbackReportFilters),
    enabled: !!saved,
    gcTime: 0,
  })

  const commentsQ = useQuery({
    queryKey: ['students', 'feedback-report', 'comments', runId, saved],
    queryFn: () => getFeedbackComments(saved as FeedbackReportFilters),
    enabled: !!saved && canViewComments,
    gcTime: 0,
  })

  const processing = ratingsQ.isFetching || (canViewComments && commentsQ.isFetching)
  const canProcess = !!intakeGuid && !!lecturerGuid && !processing

  const ratingRows = ratingsQ.data?.rows ?? []
  const commentRows = commentsQ.data?.rows ?? []
  const effectiveTab: FeedbackTab = canViewComments ? activeTab : 'ratings'

  const recap = savedLabels ? [
    { label: 'Intake', value: savedLabels.intake },
    { label: 'Lecturer', value: savedLabels.lecturer },
    { label: 'Course Unit', value: savedLabels.unit },
  ] : []

  const commentColSpan = canViewCommentsIdentity ? 9 : 7

  return (
    <div className="page active" id="page-admin-feedback-report">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">Admin Feedback Report</h1>
          <p className="pg-sub">Per-question average feedback ratings and student comments per lecturer and intake</p>
        </div>
      </div>

      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={recap.length}
        leading={savedLabels ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
            <div className="rpt-recap" style={{ flex: 1 }}>
              {recap.map(c => <span key={c.label} className="rpt-chip"><span className="rpt-chip-lbl">{c.label}</span>{c.value}</span>)}
            </div>
          </div>
        ) : (
          <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>Select Academic Intake and Lecturer in Filters, then Process</span>
        )}
        footer={(
          <>
            <span className="text-g400 mr-auto" style={{ fontSize: 'var(--fs-sm)' }}>
              Academic Intake and Lecturer are required. Course Unit is optional.
            </span>
            <button type="button" className="btn btn-neu btn-sm" onClick={handleReset}>Reset</button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleProcess}
              disabled={!canProcess}
              aria-busy={processing}
            >
              <i className={`lni ${processing ? 'lni-spinner-arrow spin' : 'lni-play'}`} aria-hidden="true" /> {processing ? 'Loading…' : 'Process'}
            </button>
          </>
        )}
      >
        <div className="rpt-filter-grid">
          <div className="fg m-0 span2">
            <label className="lbl">Academic Intake <span className="req">*</span></label>
            <SearchSelect
              placeholder="Select intake…"
              options={intakeOptions}
              value={intakeGuid}
              onChange={onIntakeChange}
              isLoading={intakesQ.isLoading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Lecturer <span className="req">*</span></label>
            <SearchSelect
              placeholder={!intakeGuid ? 'Select an intake first' : lecturersQ.isLoading ? 'Loading lecturers…' : 'Select lecturer…'}
              options={lecturerOptions}
              value={lecturerGuid}
              onChange={onLecturerChange}
              disabled={!intakeGuid || lecturersQ.isLoading}
              isLoading={lecturersQ.isLoading}
            />
          </div>
          <div className="fg m-0">
            <label className="lbl">Course Unit</label>
            <SearchSelect
              placeholder={!lecturerGuid ? 'Select a lecturer first' : 'All Units'}
              options={unitOptions}
              value={unitGuid}
              onChange={setUnitGuid}
              disabled={!intakeGuid || !lecturerGuid || unitsQ.isLoading}
              isLoading={unitsQ.isLoading}
            />
          </div>
        </div>
      </FilterPanel>

      <div className="card">
        {!saved ? (
          <div className="rpt-empty">
            <i className="lni lni-bar-chart" aria-hidden="true" />
            <div className="rpt-empty-title">Choose intake and lecturer, then Process</div>
            <div style={{ fontSize: 13 }}>Per-question average ratings and comments appear here.</div>
          </div>
        ) : (
          <>
            {canViewComments && (
              <div className="px-5 pt-4 pb-2 border-b border-g100 flex items-center gap-2">
                <div className="iar-seg" role="tablist" aria-label="Feedback report views">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTab === 'ratings'}
                    className={effectiveTab === 'ratings' ? 'on' : undefined}
                    onClick={() => setActiveTab('ratings')}
                  >
                    Ratings
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTab === 'comments'}
                    className={effectiveTab === 'comments' ? 'on' : undefined}
                    onClick={() => setActiveTab('comments')}
                  >
                    Comments
                  </button>
                </div>
              </div>
            )}

            {effectiveTab === 'ratings' ? (
              <>
                <div className="rpt-results-hdr">
                  <div className="rpt-count" style={{ fontWeight: 600 }}>
                    {ratingsQ.data?.heading ?? 'FeedBack Report'}
                  </div>
                  {ratingRows.length > 0 && (
                    <ReportExportControls
                      hideWithoutPermission
                      resetKey={runId}
                      mockFileName="Feedback_Report.xlsx"
                      startExport={() => exportFeedbackRatings(saved)}
                    />
                  )}
                </div>

                <ScrollTable className="rpt-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: 72 }}>Sl No</th>
                        <th>Question</th>
                        <th className="num" style={{ width: 120 }}>Rating</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ratingsQ.isLoading ? (
                        <TableLoadingState colSpan={3} />
                      ) : ratingsQ.isError ? (
                        <TableErrorState
                          colSpan={3}
                          title={reportErrorMessage(ratingsQ.error, 'Could not load feedback ratings.')}
                          onRetry={() => { void ratingsQ.refetch() }}
                        />
                      ) : ratingRows.length === 0 ? (
                        <EmptyState
                          colSpan={3}
                          title="No feedback data for these filters"
                          subtitle="No student ratings were found for the selected intake, lecturer, and course unit."
                        />
                      ) : (
                        ratingRows.map(r => (
                          <tr key={r.slNo}>
                            <td className="text-g400">{r.slNo}</td>
                            <td>{r.question}</td>
                            <td className="num font-semibold">{r.rating}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ScrollTable>

                {ratingRows.length > 0 && ratingsQ.data?.overallAverage != null && (
                  <div className="px-5 py-3 border-t border-g100 flex justify-end items-center gap-3" style={{ fontSize: 'var(--fs-sm)' }}>
                    <span className="text-g500 font-medium">Overall Average:</span>
                    <strong className="text-g900 text-base tabular-nums">{ratingsQ.data.overallAverage}</strong>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="rpt-results-hdr">
                  <div className="rpt-count" style={{ fontWeight: 600 }}>
                    {commentsQ.data?.heading ?? 'FeedBack Report'}
                  </div>
                  {commentRows.length > 0 && (
                    <ReportExportControls
                      hideWithoutPermission
                      canExportOverride={canViewComments}
                      resetKey={runId}
                      mockFileName="Feedback_Comments_Report.xlsx"
                      startExport={() => exportFeedbackComments(saved)}
                    />
                  )}
                </div>

                <ScrollTable className="rpt-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: 72 }}>Sl No</th>
                        <th>Question</th>
                        <th>Answer</th>
                        {canViewCommentsIdentity && <th>Student Number</th>}
                        {canViewCommentsIdentity && <th>Student Name</th>}
                        <th>Course Unit Code</th>
                        <th>Course Unit Name</th>
                        <th>Programme Code</th>
                        <th>Programme Name</th>
                      </tr>
                    </thead>
                    <tbody>
                      {commentsQ.isLoading ? (
                        <TableLoadingState colSpan={commentColSpan} />
                      ) : commentsQ.isError ? (
                        <TableErrorState
                          colSpan={commentColSpan}
                          title={reportErrorMessage(commentsQ.error, 'Could not load feedback comments.')}
                          onRetry={() => { void commentsQ.refetch() }}
                        />
                      ) : commentRows.length === 0 ? (
                        <EmptyState
                          colSpan={commentColSpan}
                          title="No comments for these filters."
                          subtitle="No open-ended student feedback was submitted for the selected scope."
                        />
                      ) : (
                        commentRows.map(r => (
                          <tr key={r.slNo}>
                            <td className="text-g400">{r.slNo}</td>
                            <td>{r.question}</td>
                            <td>{r.answer}</td>
                            {canViewCommentsIdentity && <td className="rpt-mono">{r.studentNumber || '—'}</td>}
                            {canViewCommentsIdentity && <td style={{ fontWeight: 600 }}>{r.studentName || '—'}</td>}
                            <td className="rpt-mono">{r.courseUnitCode || '—'}</td>
                            <td>{r.courseUnitName || '—'}</td>
                            <td className="rpt-mono">{r.programmeCode || '—'}</td>
                            <td>{r.programmeName || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ScrollTable>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
