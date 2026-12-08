'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { SearchSelect } from '@/components/SearchSelect'
import {
  DashboardPageBanner,
  DashboardSchedulesPanel,
  DashboardSectionError,
  DashboardStatCard,
  formatShortDate,
  getWindowCountdownLabel,
  PendingQuestionsBreakdown,
  ScheduleRowModel,
  useIntakeDisplayName,
} from '@/components/assessment/DashboardBlocks'
import {
  useAssessmentLecturers,
  useAssessmentOverview,
  useDashboardFaculties,
  useHallTicketDashboard,
  useLecturerPendingQuestions,
  useResitDashboard,
} from '@/hooks/assessment/useAssessmentDashboard'
import {
  useHasAnyMenuPermission,
  useRawPagePermissions,
  useStrictMenuPermission,
} from '@/hooks/users/usePagePermissions'
import { useMenu } from '@/hooks/users/useMenu'
import {
  isDashboardForbiddenError,
  isNoActiveResitWindowError,
  isNoCurrentIntakeError,
} from '@/lib/api/assessment/dashboard'
import { MenuPermissions } from '@/lib/api/users/menu'

function hasDashboardPerm(raw: MenuPermissions | null, key: string): boolean {
  if (!raw) return false
  const shortKey = key.toLowerCase()
  const fullKey = `assessment.dashboard.${shortKey}`
  return Object.entries(raw).some(
    ([k, v]) => v === true && (k.toLowerCase() === shortKey || k.toLowerCase() === fullKey),
  )
}

export default function AssessmentDashboardPage() {
  const router = useRouter()

  // Strict per-section permission flags from /me/menu
  const { isLoading: menuLoading } = useMenu()
  const rawDashPerms = useRawPagePermissions(undefined, { fallbackToFullAccess: false })
  const canOverviewAll = hasDashboardPerm(rawDashPerms, 'overviewall')
  const canOverviewFaculty = hasDashboardPerm(rawDashPerms, 'overviewfaculty')
  const canTotals = canOverviewAll || canOverviewFaculty
  const canHallTicket = hasDashboardPerm(rawDashPerms, 'hallticket')
  const canResit = hasDashboardPerm(rawDashPerms, 'resit')
  const hasAnySectionPermission = canTotals || canHallTicket || canResit

  // Target-page permissions for redirects ("redirect to its own pages")
  const canOpenHallTicket = useStrictMenuPermission('/assessment/hall-ticket', 'get')
  const canVerifyQp = useStrictMenuPermission('/assessment/qp-vetting', 'verify')
  const canGetQpVetting = useStrictMenuPermission('/assessment/qp-vetting', 'get')
  const canOpenQpVetting = canVerifyQp || canGetQpVetting
  const canOpenIaEvaluation = useStrictMenuPermission('/assessment/ia-evaluation', 'get')
  const canOpenIaReport = useStrictMenuPermission('/assessment/reports/ia-evaluation', 'get')
  const canOpenCwQbank = useHasAnyMenuPermission('/assessment/cw-qbank')
  const canOpenResitApps = useStrictMenuPermission('/assessment/resit-applications', 'get')
  const canOpenResitConfigs = useStrictMenuPermission('/assessment/resit-configs', 'get')
  const canOpenResitScheduling = useStrictMenuPermission('/assessment/resit-scheduling', 'get')
  const canOpenExamScheduleReport = useStrictMenuPermission('/assessment/reports/exam-schedule', 'get')

  const SCHEDULE_PREVIEW_LIMIT = 10

  // Lecturer pending work selector (minimum filter — only required lecturer picker)
  const [lpLecturerGuid, setLpLecturerGuid] = useState('')
  const [lpSearchInput, setLpSearchInput] = useState('')
  const [lpSearchDebounced, setLpSearchDebounced] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setLpSearchDebounced(lpSearchInput.trim()), 250)
    return () => clearTimeout(t)
  }, [lpSearchInput])

  // ---------------------------------------------------------------------------
  // Parallel Dashboard Queries (filterless single-page overview + redirects)
  // ---------------------------------------------------------------------------
  const overviewQuery = useAssessmentOverview({ enabled: canTotals })
  const hallTicketQuery = useHallTicketDashboard({ enabled: canHallTicket })
  const resitQuery = useResitDashboard(1, SCHEDULE_PREVIEW_LIMIT, { enabled: canResit })

  const overview = overviewQuery.data
  const hallTicket = hallTicketQuery.data
  const resit = resitQuery.data

  const totalsHasFacultyGuids =
    Boolean(overview) && !overview!.isUniversityWide && (overview!.facultyGuids?.length ?? 0) > 0

  const overviewFacultiesQuery = useDashboardFaculties(undefined, Boolean(canTotals && totalsHasFacultyGuids))

  const lecturersQuery = useAssessmentLecturers(
    { search: lpSearchDebounced || undefined },
    { enabled: canOverviewAll },
  )
  const pendingQuestionsQuery = useLecturerPendingQuestions(
    { lecturerGuid: lpLecturerGuid },
    { enabled: canOverviewAll && Boolean(lpLecturerGuid) },
  )

  // Header intake name from Academic intake dropdown
  const firstIntakeGuid =
    overview?.academicIntakeGuid ??
    hallTicket?.academicIntakeGuid ??
    resit?.academicIntakeGuid ??
    null
  const intakeName = useIntakeDisplayName(firstIntakeGuid)

  // Detect 403 runtime fallbacks cleanly
  const overviewForbidden = overviewQuery.isError && isDashboardForbiddenError(overviewQuery.error)
  const hallTicketForbidden = hallTicketQuery.isError && isDashboardForbiddenError(hallTicketQuery.error)
  const resitForbidden = resitQuery.isError && isDashboardForbiddenError(resitQuery.error)

  // Detect Dean with empty facultyGuids (hide Totals section)
  const hideTotalsEmptyDeanFaculties =
    Boolean(overview) && !overview!.isUniversityWide && (overview!.facultyGuids?.length ?? 0) === 0

  const showTotalsSection = canTotals && !overviewForbidden && !hideTotalsEmptyDeanFaculties
  const showHallTicketSection = canHallTicket && !hallTicketForbidden
  const showResitSection = canResit && !resitForbidden
  const showLecturerSection = canOverviewAll && !overviewForbidden

  // Detect page-level "No current academic intake is set." 400 banner
  const noIntakeError = [
    overviewQuery.error,
    hallTicketQuery.error,
    resitQuery.error,
    lecturersQuery.error,
    pendingQuestionsQuery.error,
  ].find(err => err && isNoCurrentIntakeError(err))

  // Resolve Totals heading for University-wide vs Faculty Dean
  const totalsHeading = useMemo(() => {
    if (!overview) return canOverviewAll ? 'University totals' : 'Faculty totals'
    if (overview.isUniversityWide) return 'University totals'
    const map = new Map((overviewFacultiesQuery.data ?? []).map(f => [f.facultyGuid, f.facultyName]))
    const names = (overview.facultyGuids ?? []).map(id => map.get(id)).filter(Boolean)
    return names.length > 0 ? names.join(', ') : 'Faculty totals'
  }, [overview, overviewFacultiesQuery.data, canOverviewAll])

  // Pending actions rows (strictly count > 0 and permission-gated)
  const pendingActionRows = useMemo(() => {
    const rows: Array<{
      id: string
      label: string
      subtitle: string
      iconClass: string
      count: number
      onClick: () => void
    }> = []

    if (canHallTicket && !hallTicketForbidden && canOpenHallTicket && hallTicket?.terms) {
      for (const t of hallTicket.terms) {
        if (t.pendingCount > 0) {
          rows.push({
            id: `ht-term-${t.term}`,
            label: `Term ${t.term} hall tickets not issued`,
            subtitle: `View Term ${t.term} students awaiting hall ticket issuance`,
            iconClass: 'lni-ticket',
            count: t.pendingCount,
            onClick: () => router.push(`/assessment/hall-ticket?term=${t.term}&status=not-issued`),
          })
        }
      }
    }

    if (canVerifyQp && (overview?.ueQpAwaitingVettingCount ?? 0) > 0 && !overviewForbidden) {
      rows.push({
        id: 'qp-vetting',
        label: 'University exam papers waiting for vetting',
        subtitle: 'Review and verify submitted university exam papers',
        iconClass: 'lni-checkmark-circle',
        count: overview!.ueQpAwaitingVettingCount,
        onClick: () => router.push('/assessment/qp-vetting?tab=vetting'),
      })
    }

    return rows
  }, [
    canHallTicket,
    hallTicketForbidden,
    canOpenHallTicket,
    hallTicket,
    canVerifyQp,
    overview,
    overviewForbidden,
    router,
  ])

  const resitScheduleRows: ScheduleRowModel[] = useMemo(
    () =>
      (resit?.scheduledExams?.items ?? []).map(item => ({
        scheduleGuid: item.scheduleGuid,
        examType: item.examType,
        number: null,
        courseUnitCode: item.courseUnitCode,
        courseUnitName: item.courseUnitName,
        startDateTime: item.startDateTime,
        endDateTime: item.endDateTime,
        publishStatus: item.publishStatus,
      })),
    [resit],
  )

  const resitNoWindow = resitQuery.isError && isNoActiveResitWindowError(resitQuery.error)

  const isPendingActionsLoading =
    (showTotalsSection && overviewQuery.isLoading && !overview) ||
    (showHallTicketSection && hallTicketQuery.isLoading && !hallTicket)

  const isRefreshingAny =
    overviewQuery.isFetching ||
    hallTicketQuery.isFetching ||
    resitQuery.isFetching ||
    lecturersQuery.isFetching ||
    pendingQuestionsQuery.isFetching

  function handleRefreshAll() {
    if (canTotals) void overviewQuery.refetch()
    if (canHallTicket) void hallTicketQuery.refetch()
    if (canResit) void resitQuery.refetch()
    if (showLecturerSection) {
      void lecturersQuery.refetch()
      if (lpLecturerGuid) void pendingQuestionsQuery.refetch()
    }
  }

  function handleLecturerChange(guid: string) {
    setLpLecturerGuid(guid)
  }

  const lecturerOptions = useMemo(
    () =>
      (lecturersQuery.data ?? []).map(l => ({
        value: l.lecturerGuid,
        label: l.lecturerName?.trim() || 'Unnamed Lecturer',
      })),
    [lecturersQuery.data],
  )

  // KPI Card target redirects (strictly gated to permitted routes)
  const cwSubTarget = canOpenIaReport
    ? '/assessment/reports/ia-evaluation'
    : canOpenIaEvaluation
      ? '/assessment/ia-evaluation'
      : null
  const ctSubTarget = canOpenIaReport
    ? '/assessment/reports/ia-evaluation'
    : canOpenExamScheduleReport
      ? '/assessment/reports/exam-schedule'
      : null
  const cwEvalTarget = canOpenIaEvaluation ? '/assessment/ia-evaluation' : null
  const qpVettingTarget = canOpenQpVetting ? '/assessment/qp-vetting?tab=vetting' : null

  return (
    <div id="page-assessment-dashboard" className="flex flex-col gap-5">
      {/* Page Header */}
      <div className="pg-hdr !mb-0">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="pg-title mb-0">Assessment Dashboard</h1>
            {intakeName && <span className="badge badge-blue">{intakeName}</span>}
          </div>
          <div className="pg-sub mt-1">
            Assessment intake overview, pending actions, lecturer workload, and resit schedules
          </div>
        </div>
        {hasAnySectionPermission && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-neu btn-sm"
              onClick={handleRefreshAll}
              disabled={isRefreshingAny}
            >
              <i className={`lni lni-reload ${isRefreshingAny ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isRefreshingAny ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Intake missing 400 page banner */}
      {noIntakeError && (
        <DashboardPageBanner
          message="No current academic intake is set."
          onRetry={handleRefreshAll}
          isRetrying={isRefreshingAny}
        />
      )}

      {/* Loading skeleton while menu permissions load (prevents permission flash on F5 refresh) */}
      {menuLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
          <DashboardStatCard
            title="Coursework submissions pending"
            value="0"
            hint="Students yet to submit for ended courseworks"
            iconClass="lni-upload"
            accentClass="[--b700:var(--amber)] [--b400:#fbbf24]"
            iconBgClass="bg-amber-50 text-amber-700 border border-amber-100"
            isLoading
          />
          <DashboardStatCard
            title="Class test submissions pending"
            value="0"
            hint="Students yet to submit for ended class tests"
            iconClass="lni-pencil"
            iconBgClass="bg-blue-50 text-blue-700 border border-blue-100"
            isLoading
          />
          <DashboardStatCard
            title="Coursework evaluation pending"
            value="0"
            hint="Submitted courseworks not yet evaluated"
            iconClass="lni-clipboard"
            accentClass="[--b700:var(--purple)] [--b400:#a78bfa]"
            iconBgClass="bg-purple-50 text-purple-700 border border-purple-100"
            isLoading
          />
          <DashboardStatCard
            title="UE papers awaiting vetting"
            value="0"
            hint="University exam papers submitted and awaiting vetting"
            iconClass="lni-timer"
            accentClass="[--b700:var(--green)] [--b400:#34d399]"
            iconBgClass="bg-emerald-50 text-emerald-700 border border-emerald-100"
            isLoading
          />
        </div>
      ) : !hasAnySectionPermission ? (
        <div className="card p-8 text-center !mb-0">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3 text-lg">
            <i className="lni lni-lock" aria-hidden="true" />
          </div>
          <div className="text-sm font-semibold text-g800">No dashboard sections available</div>
          <div className="text-xs text-g500 mt-1">
            Your account does not currently have access to any Assessment Dashboard sections.
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* ---------------------------------------------------------------
              SECTION 1: TOP TOTALS (4 CLICKABLE KPI STAT CARDS)
              --------------------------------------------------------------- */}
          {showTotalsSection && (
            <section aria-labelledby="totals-heading" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 id="totals-heading" className="text-xs font-bold uppercase tracking-wider text-g500">
                  {totalsHeading}
                </h2>
                {overviewQuery.isFetching && !overviewQuery.isLoading && (
                  <span className="text-[11px] text-g400">Updating…</span>
                )}
              </div>

              {overviewQuery.isError ? (
                !isNoCurrentIntakeError(overviewQuery.error) && (
                  <DashboardSectionError
                    error={overviewQuery.error}
                    fallbackMessage="Could not load the course units. Please try again."
                    onRetry={() => void overviewQuery.refetch()}
                    isRetrying={overviewQuery.isFetching}
                  />
                )
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
                  <DashboardStatCard
                    title="Coursework submissions pending"
                    value={(overview?.cwSubmissionPendingCount ?? 0).toLocaleString()}
                    hint="Students yet to submit for ended courseworks"
                    iconClass="lni-upload"
                    accentClass="[--b700:var(--amber)] [--b400:#fbbf24]"
                    iconBgClass="bg-amber-50 text-amber-700 border border-amber-100"
                    isLoading={overviewQuery.isLoading}
                    onClick={cwSubTarget ? () => router.push(cwSubTarget) : undefined}
                    actionLabel={canOpenIaReport ? 'IA Report' : 'Evaluate'}
                  />
                  <DashboardStatCard
                    title="Class test submissions pending"
                    value={(overview?.classTestSubmissionPendingCount ?? 0).toLocaleString()}
                    hint="Students yet to submit for ended class tests"
                    iconClass="lni-pencil"
                    iconBgClass="bg-blue-50 text-blue-700 border border-blue-100"
                    isLoading={overviewQuery.isLoading}
                    onClick={ctSubTarget ? () => router.push(ctSubTarget) : undefined}
                    actionLabel={canOpenIaReport ? 'IA Report' : 'Schedules'}
                  />
                  <DashboardStatCard
                    title="Coursework evaluation pending"
                    value={(overview?.cwEvaluationPendingCount ?? 0).toLocaleString()}
                    hint="Submitted courseworks not yet evaluated"
                    iconClass="lni-clipboard"
                    accentClass="[--b700:var(--purple)] [--b400:#a78bfa]"
                    iconBgClass="bg-purple-50 text-purple-700 border border-purple-100"
                    isLoading={overviewQuery.isLoading}
                    onClick={cwEvalTarget ? () => router.push(cwEvalTarget) : undefined}
                    actionLabel="Evaluate"
                  />
                  <DashboardStatCard
                    title="UE papers awaiting vetting"
                    value={(overview?.ueQpAwaitingVettingCount ?? 0).toLocaleString()}
                    hint="University exam papers submitted and awaiting vetting"
                    iconClass="lni-timer"
                    accentClass="[--b700:var(--green)] [--b400:#34d399]"
                    iconBgClass="bg-emerald-50 text-emerald-700 border border-emerald-100"
                    isLoading={overviewQuery.isLoading}
                    onClick={qpVettingTarget ? () => router.push(qpVettingTarget) : undefined}
                    actionLabel="Review"
                  />
                </div>
              )}
            </section>
          )}

          {/* ---------------------------------------------------------------
              SECTION 2: HALL TICKETS + RESIT SUMMARY (2-COLUMN GRID)
              --------------------------------------------------------------- */}
          {(showHallTicketSection || showResitSection) && (
            <div
              className={`grid grid-cols-1 ${showHallTicketSection && showResitSection ? 'lg:grid-cols-2' : ''
                } gap-5 items-stretch`}
            >
              {/* Hall Tickets Card */}
              {showHallTicketSection && (
                <section className="card !p-0 !mb-0 overflow-hidden flex flex-col">
                  <div className="px-5 py-3.5 min-h-[68px] bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <i className="lni lni-ticket text-sm" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="font-bold text-sm text-g900 leading-tight">Hall Tickets</h2>
                        <div className="text-[11px] text-g500">
                          Registered students:{' '}
                          <strong className="text-g800 tabular-nums">
                            {hallTicketQuery.isLoading
                              ? '...'
                              : (hallTicket?.registeredStudentCount ?? 0).toLocaleString()}
                          </strong>
                        </div>
                      </div>
                    </div>
                    {canOpenHallTicket && (
                      <button
                        type="button"
                        className="btn btn-neu btn-sm bg-white shrink-0"
                        onClick={() => router.push('/assessment/hall-ticket')}
                      >
                        <span>Hall Tickets</span>
                        <i className="lni lni-arrow-right" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-center">
                    {hallTicketQuery.isLoading ? (
                      <div className="text-sm text-g500 py-4 text-center">Loading hall ticket summary…</div>
                    ) : hallTicketQuery.isError ? (
                      !isNoCurrentIntakeError(hallTicketQuery.error) && (
                        <DashboardSectionError
                          error={hallTicketQuery.error}
                          fallbackMessage="Could not load the registered students. Please try again."
                          onRetry={() => void hallTicketQuery.refetch()}
                          isRetrying={hallTicketQuery.isFetching}
                        />
                      )
                    ) : !hallTicket || (hallTicket.terms?.length ?? 0) === 0 ? (
                      <div className="text-sm text-g500 py-3 text-center">No hall ticket term data available.</div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {hallTicket.terms.map(t => {
                          const total = hallTicket.registeredStudentCount
                          const pct = total > 0 ? Math.min(100, Math.round((t.issuedCount / total) * 100)) : 0
                          const termHref = `/assessment/hall-ticket?term=${t.term}${t.pendingCount > 0 ? '&status=not-issued' : ''
                            }`
                          return (
                            <div
                              key={t.term}
                              role={canOpenHallTicket ? 'link' : undefined}
                              tabIndex={canOpenHallTicket ? 0 : undefined}
                              onClick={canOpenHallTicket ? () => router.push(termHref) : undefined}
                              onKeyDown={
                                canOpenHallTicket
                                  ? e => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault()
                                      router.push(termHref)
                                    }
                                  }
                                  : undefined
                              }
                              className={`p-3 rounded-lg bg-slate-50/70 border border-slate-200/80 flex flex-col gap-2 ${canOpenHallTicket
                                ? 'cursor-pointer hover:border-blue-300 hover:bg-blue-50/30 transition-colors'
                                : ''
                                }`}
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-g900">Term {t.term}</span>
                                  {t.requiredFeePercent != null && (
                                    <span className="badge badge-grey text-[11px]">
                                      Required fee: {t.requiredFeePercent}%
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 tabular-nums">
                                  <span className="text-emerald-700 font-semibold">
                                    Issued {t.issuedCount.toLocaleString()}
                                  </span>
                                  <span className="text-amber-700 font-semibold" title="No hall ticket issued yet">
                                    Pending {t.pendingCount.toLocaleString()}
                                  </span>
                                  {canOpenHallTicket && (
                                    <i className="lni lni-chevron-right text-g400 text-[10px]" aria-hidden="true" />
                                  )}
                                </div>
                              </div>
                              <div className="h-2 rounded-full bg-g100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-blue-600 transition-all duration-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Resit Summary Card */}
              {showResitSection && (
                <section className="card !p-0 !mb-0 overflow-hidden flex flex-col">
                  <div className="px-5 py-3.5 min-h-[68px] bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <i className="lni lni-reload text-sm" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="font-bold text-sm text-g900 leading-tight">Resit</h2>
                          {!resitNoWindow && resit?.refCode && (
                            <span className="badge badge-blue text-[11px]">{resit.refCode}</span>
                          )}
                        </div>
                        {!resitNoWindow && resit && (() => {
                          const hasDates = Boolean(resit.applicationOpenDate || resit.applicationCloseDate)
                          const countdown = getWindowCountdownLabel(resit.applicationCloseDate)
                          if (!hasDates && !countdown) return null
                          return (
                            <div className="text-[11px] text-g500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                              {hasDates && (
                                <span className="inline-flex items-center gap-1">
                                  <i className="lni lni-calendar text-blue-600 shrink-0" aria-hidden="true" />
                                  <span>
                                    Window{' '}
                                    <strong className="font-semibold text-g800">
                                      {formatShortDate(resit.applicationOpenDate)}
                                    </strong>{' '}
                                    to{' '}
                                    <strong className="font-semibold text-g800">
                                      {formatShortDate(resit.applicationCloseDate)}
                                    </strong>
                                  </span>
                                </span>
                              )}
                              {hasDates && countdown && <span aria-hidden="true">·</span>}
                              {countdown && (
                                <span className="font-semibold text-blue-700">{countdown}</span>
                              )}
                            </div>
                          )
                        })()}
                      </div>
                    </div>
                    {!resitNoWindow && canOpenResitApps ? (
                      <button
                        type="button"
                        className="btn btn-neu btn-sm bg-white shrink-0"
                        onClick={() => router.push('/assessment/resit-applications')}
                      >
                        <span>Applications</span>
                        <i className="lni lni-arrow-right" aria-hidden="true" />
                      </button>
                    ) : canOpenResitConfigs ? (
                      <button
                        type="button"
                        className="btn btn-neu btn-sm bg-white shrink-0"
                        onClick={() => router.push('/assessment/resit-configs')}
                      >
                        <span>Resit Master</span>
                        <i className="lni lni-arrow-right" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-center">
                    {resitQuery.isLoading ? (
                      <div className="text-sm text-g500 py-4 text-center">Loading resit summary…</div>
                    ) : resitNoWindow ? (
                      <div className="py-3 text-center flex flex-col gap-1 items-center">
                        <span className="text-sm font-semibold text-g800">No active window</span>
                        <span className="text-xs text-g500">
                          There is no active resit window in this intake.
                        </span>
                      </div>
                    ) : resitQuery.isError ? (
                      !isNoCurrentIntakeError(resitQuery.error) && (
                        <DashboardSectionError
                          error={resitQuery.error}
                          fallbackMessage="Student details could not be loaded. Please try again."
                          onRetry={() => void resitQuery.refetch()}
                          isRetrying={resitQuery.isFetching}
                        />
                      )
                    ) : !resit ? (
                      <div className="text-sm text-g500 py-3 text-center">No active window</div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        <div
                          role={canOpenResitApps ? 'link' : undefined}
                          tabIndex={canOpenResitApps ? 0 : undefined}
                          onClick={
                            canOpenResitApps ? () => router.push('/assessment/resit-applications') : undefined
                          }
                          onKeyDown={
                            canOpenResitApps
                              ? e => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault()
                                  router.push('/assessment/resit-applications')
                                }
                              }
                              : undefined
                          }
                          className={`p-3 rounded-lg bg-slate-50 border border-slate-200/80 ${canOpenResitApps
                            ? 'cursor-pointer hover:border-blue-300 transition-colors'
                            : ''
                            }`}
                        >
                          <div className="text-[11px] font-medium text-g500">Students applied</div>
                          <div className="text-lg font-extrabold text-g900 tabular-nums mt-0.5">
                            {resit.registeredStudentCount.toLocaleString()}
                          </div>
                        </div>
                        <div
                          role={canOpenResitApps ? 'link' : undefined}
                          tabIndex={canOpenResitApps ? 0 : undefined}
                          onClick={
                            canOpenResitApps ? () => router.push('/assessment/resit-applications') : undefined
                          }
                          onKeyDown={
                            canOpenResitApps
                              ? e => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault()
                                  router.push('/assessment/resit-applications')
                                }
                              }
                              : undefined
                          }
                          className={`p-3 rounded-lg bg-slate-50 border border-slate-200/80 ${canOpenResitApps
                            ? 'cursor-pointer hover:border-blue-300 transition-colors'
                            : ''
                            }`}
                        >
                          <div className="text-[11px] font-medium text-g500">Course units applied</div>
                          <div className="text-lg font-extrabold text-g900 tabular-nums mt-0.5">
                            {resit.registeredCourseUnitCount.toLocaleString()}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                          <div className="text-[11px] font-medium text-emerald-800">Fee cleared students</div>
                          <div className="text-lg font-extrabold text-emerald-900 tabular-nums mt-0.5">
                            {resit.feeClearedStudentCount.toLocaleString()}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                          <div className="text-[11px] font-medium text-emerald-800">Fee cleared course units</div>
                          <div className="text-lg font-extrabold text-emerald-900 tabular-nums mt-0.5">
                            {resit.feeClearedCourseUnitCount.toLocaleString()}
                          </div>
                        </div>
                      </div>
                    )}
                    {!resitQuery.isLoading && !resitNoWindow && canOpenResitApps && canOpenResitConfigs && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-end">
                        <button
                          type="button"
                          className="text-xs font-semibold text-b600 hover:underline inline-flex items-center gap-1"
                          onClick={() => router.push('/assessment/resit-configs')}
                        >
                          <span>Resit Master</span>
                          <i className="lni lni-arrow-right text-[10px]" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ---------------------------------------------------------------
              SECTION 3 & 4: PENDING ACTIONS + LECTURER PENDING WORK (2-COLUMN EQUAL HEIGHT)
              --------------------------------------------------------------- */}
          <div
            className={`grid grid-cols-1 ${showLecturerSection ? 'lg:grid-cols-2' : ''
              } gap-5 items-stretch`}
          >
            {/* Pending Actions Card */}
            <section className="card !p-0 !mb-0 overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <i className="lni lni-alarm-clock text-sm" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-bold text-sm text-g900 leading-tight">Pending actions</h2>
                    <div className="text-[11px] text-g500">Items waiting for review or issuance</div>
                  </div>
                </div>
                {isPendingActionsLoading ? (
                  <span className="badge badge-grey shrink-0">Checking…</span>
                ) : pendingActionRows.length > 0 ? (
                  <span className="badge badge-amber font-bold tabular-nums shrink-0">
                    {pendingActionRows.length} {pendingActionRows.length === 1 ? 'action' : 'actions'}
                  </span>
                ) : (
                  <span className="badge badge-green shrink-0">All caught up</span>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col">
                {isPendingActionsLoading ? (
                  <div className="flex-1 flex items-center justify-center py-6 text-sm text-g500">
                    <span className="inline-flex items-center gap-2">
                      <i className="lni lni-spinner-arrow animate-spin" aria-hidden="true" />
                      Loading pending actions…
                    </span>
                  </div>
                ) : pendingActionRows.length === 0 ? (
                  <div className="flex-1 py-6 px-4 rounded-xl bg-emerald-50/40 border border-emerald-200/70 flex items-center justify-center gap-2.5 text-center">
                    <span className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <i className="lni lni-checkmark text-xs" aria-hidden="true" />
                    </span>
                    <span className="text-sm font-semibold text-g800">You are all caught up.</span>
                  </div>
                ) : (
                  <ul className="flex-1 flex flex-col divide-y divide-g100 border border-g200 rounded-xl overflow-hidden bg-white">
                    {pendingActionRows.map(row => (
                      <li
                        key={row.id}
                        role="link"
                        tabIndex={0}
                        onClick={row.onClick}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            row.onClick()
                          }
                        }}
                        className="flex-1 flex items-center justify-between gap-4 px-4 py-3.5 cursor-pointer hover:bg-b50/50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0"
                            aria-hidden="true"
                          >
                            <i className={`lni ${row.iconClass} text-sm`} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-g900 leading-snug">{row.label}</div>
                            <div className="text-[11px] text-g500 leading-snug mt-0.5">{row.subtitle}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="badge badge-amber font-bold tabular-nums">
                            {row.count.toLocaleString()}
                          </span>
                          <i className="lni lni-chevron-right text-g400 text-xs" aria-hidden="true" />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Lecturer Pending Work Card (no filters — pick lecturer from all) */}
            {showLecturerSection && (
              <section className="card !p-0 !mb-0 overflow-hidden flex flex-col">
                <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className="w-8 h-8 rounded-lg bg-purple-50 text-purple-700 border border-purple-100 flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <i className="lni lni-user text-sm" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-bold text-sm text-g900 leading-tight">Lecturer pending work</h2>
                      <div className="text-[11px] text-g500">
                        Pending class test, coursework &amp; UE questions by lecturer
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {pendingQuestionsQuery.isFetching && !pendingQuestionsQuery.isLoading && (
                      <span className="text-xs text-g400">Updating…</span>
                    )}
                    {canOpenCwQbank && (
                      <button
                        type="button"
                        className="btn btn-neu btn-sm bg-white"
                        onClick={() => router.push('/assessment/cw-qbank')}
                      >
                        <span>Question Bank</span>
                        <i className="lni lni-arrow-right" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col gap-3.5">
                  <SearchSelect
                    placeholder="Select a lecturer…"
                    options={lecturerOptions}
                    value={lpLecturerGuid}
                    onChange={handleLecturerChange}
                    onSearch={setLpSearchInput}
                    isLoading={lecturersQuery.isLoading || lecturersQuery.isFetching}
                  />

                  {/* Lecturer dropdown 400 error */}
                  {lecturersQuery.isError && !isNoCurrentIntakeError(lecturersQuery.error) && (
                    <DashboardSectionError
                      error={lecturersQuery.error}
                      fallbackMessage="Could not load the lecturers. Please try again."
                      onRetry={() => void lecturersQuery.refetch()}
                      isRetrying={lecturersQuery.isFetching}
                    />
                  )}

                  {/* Lecturer pending questions content */}
                  {!lpLecturerGuid ? (
                    <div className="flex-1 py-6 px-4 flex items-center justify-center text-center text-sm text-g500 border border-dashed border-g200 rounded-xl bg-slate-50/50">
                      Select a lecturer to see their pending work.
                    </div>
                  ) : pendingQuestionsQuery.isLoading ? (
                    <div className="flex-1 py-7 flex items-center justify-center text-center text-sm text-g500">
                      <span className="inline-flex items-center gap-2">
                        <i className="lni lni-spinner-arrow animate-spin" aria-hidden="true" />
                        Loading lecturer pending questions…
                      </span>
                    </div>
                  ) : pendingQuestionsQuery.isError ? (
                    !isNoCurrentIntakeError(pendingQuestionsQuery.error) && (
                      <DashboardSectionError
                        error={pendingQuestionsQuery.error}
                        fallbackMessage="Could not load the lecturer's course units. Please try again."
                        onRetry={() => void pendingQuestionsQuery.refetch()}
                        isRetrying={pendingQuestionsQuery.isFetching}
                      />
                    )
                  ) : (
                    <div className="lg:max-h-[260px] lg:overflow-y-auto lg:pr-1">
                      <PendingQuestionsBreakdown
                        classTestQuestionsPending={pendingQuestionsQuery.data?.classTestQuestionsPending}
                        courseworkQuestionsPending={pendingQuestionsQuery.data?.courseworkQuestionsPending}
                        universityExamQuestionsPending={pendingQuestionsQuery.data?.universityExamQuestionsPending}
                        onRetry={() => void pendingQuestionsQuery.refetch()}
                        isRetrying={pendingQuestionsQuery.isFetching}
                      />
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* ---------------------------------------------------------------
              SECTION 5: RESIT SCHEDULES (top 10 preview, zero filters, redirect to Resit Scheduling)
              --------------------------------------------------------------- */}
          {showResitSection && !resitNoWindow && (
            <section className="card !p-0 !mb-0 overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <i className="lni lni-calendar text-sm" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-bold text-sm text-g900 leading-tight">Resit schedules</h2>
                    <div className="text-[11px] text-g500">
                      Upcoming scheduled resit exams — click any row or open Resit Scheduling for all
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {resit?.scheduledExams && (
                    <span className="badge badge-grey tabular-nums">
                      {resit.scheduledExams.totalCount.toLocaleString()}{' '}
                      {resit.scheduledExams.totalCount === 1 ? 'exam' : 'exams'}
                    </span>
                  )}
                  {canOpenResitScheduling && (
                    <button
                      type="button"
                      className="btn btn-neu btn-sm bg-white"
                      onClick={() => router.push('/assessment/resit-scheduling')}
                    >
                      <span>Resit Scheduling</span>
                      <i className="lni lni-arrow-right" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 flex flex-col gap-3">
                {resitQuery.isError ? (
                  !isNoCurrentIntakeError(resitQuery.error) && (
                    <DashboardSectionError
                      error={resitQuery.error}
                      fallbackMessage="Student details could not be loaded. Please try again."
                      onRetry={() => void resitQuery.refetch()}
                      isRetrying={resitQuery.isFetching}
                    />
                  )
                ) : (
                  <>
                    <DashboardSchedulesPanel
                      rows={resitScheduleRows}
                      showFilters={false}
                      onRowClick={
                        canOpenResitScheduling
                          ? () => router.push('/assessment/resit-scheduling')
                          : undefined
                      }
                      isLoading={resitQuery.isLoading}
                      isFetching={resitQuery.isFetching}
                      emptyTitle="No resit exams scheduled"
                      emptySubtitle="Upcoming resit exams will appear here once scheduled."
                    />
                    {resitScheduleRows.length > 0 && (
                      <div className="flex items-center justify-between gap-2 flex-wrap pt-1 text-xs text-g500">
                        <span>
                          Showing {resitScheduleRows.length} of{' '}
                          {(resit?.scheduledExams?.totalCount ?? resitScheduleRows.length).toLocaleString()}{' '}
                          upcoming resit exams
                        </span>
                        {canOpenResitScheduling && (
                          <button
                            type="button"
                            className="font-semibold text-b600 hover:underline inline-flex items-center gap-1"
                            onClick={() => router.push('/assessment/resit-scheduling')}
                          >
                            <span>View all in Resit Scheduling</span>
                            <i className="lni lni-arrow-right text-[10px]" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
