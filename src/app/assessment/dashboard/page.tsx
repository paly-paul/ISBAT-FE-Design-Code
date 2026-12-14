'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  DashboardPageBanner,
  DashboardSchedulesPanel,
  DashboardSectionError,
  DashboardStatCard,
  formatShortDate,
  getWindowCountdownLabel,
  PendingLecturersPanel,
  ScheduleRowModel,
} from '@/components/assessment/DashboardBlocks'
import {
  useAssessmentOverview,
  useDashboardFaculties,
  useHallTicketDashboard,
  usePendingLecturers,
  useResitDashboard,
} from '@/hooks/assessment/useAssessmentDashboard'
import {
  useHasAnyMenuPermission,
  useRawPagePermissions,
  useStrictMenuPermission,
} from '@/hooks/users/usePagePermissions'
import { useMenu } from '@/hooks/users/useMenu'
import {
  DashboardExamType,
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
  const PENDING_LECTURERS_PAGE_SIZE = 10

  const [lpPage, setLpPage] = useState(1)
  const [lpSearchInput, setLpSearchInput] = useState('')
  const [lpSearchDebounced, setLpSearchDebounced] = useState('')
  const [lpType, setLpType] = useState<DashboardExamType | undefined>(undefined)

  useEffect(() => {
    const t = setTimeout(() => {
      const next = lpSearchInput.trim()
      setLpSearchDebounced(prev => {
        if (prev !== next) setLpPage(1)
        return next
      })
    }, 300)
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

  const pendingLecturersQuery = usePendingLecturers(
    {
      page: lpPage,
      pageSize: PENDING_LECTURERS_PAGE_SIZE,
      search: lpSearchDebounced || undefined,
      type: lpType,
    },
    { enabled: canOverviewAll },
  )

  // Detect 403 runtime fallbacks cleanly
  const overviewForbidden = overviewQuery.isError && isDashboardForbiddenError(overviewQuery.error)
  const hallTicketForbidden = hallTicketQuery.isError && isDashboardForbiddenError(hallTicketQuery.error)
  const resitForbidden = resitQuery.isError && isDashboardForbiddenError(resitQuery.error)
  const pendingLecturersForbidden =
    pendingLecturersQuery.isError && isDashboardForbiddenError(pendingLecturersQuery.error)

  // Detect Dean with empty facultyGuids (hide Totals section)
  const hideTotalsEmptyDeanFaculties =
    Boolean(overview) && !overview!.isUniversityWide && (overview!.facultyGuids?.length ?? 0) === 0

  const showTotalsSection = canTotals && !overviewForbidden && !hideTotalsEmptyDeanFaculties
  const showHallTicketSection = canHallTicket && !hallTicketForbidden
  const showResitSection = canResit && !resitForbidden
  const showLecturerSection = canOverviewAll && !overviewForbidden && !pendingLecturersForbidden

  // Detect page-level "No current academic intake is set." 400 banner
  const noIntakeError = [
    overviewQuery.error,
    hallTicketQuery.error,
    resitQuery.error,
    pendingLecturersQuery.error,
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
    pendingLecturersQuery.isFetching

  function handleRefreshAll() {
    if (canTotals) void overviewQuery.refetch()
    if (canHallTicket) void hallTicketQuery.refetch()
    if (canResit) void resitQuery.refetch()
    if (showLecturerSection) void pendingLecturersQuery.refetch()
  }

  function handleClearLecturerSearchImmediate() {
    setLpSearchInput('')
    setLpSearchDebounced('')
    setLpPage(1)
  }

  function handleLecturerTypeChange(nextType: DashboardExamType | undefined) {
    setLpType(nextType)
    setLpPage(1)
  }

  function handleClearAllLecturerFilters() {
    setLpSearchInput('')
    setLpSearchDebounced('')
    setLpType(undefined)
    setLpPage(1)
  }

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
          <h1 className="pg-title mb-0">Assessment Dashboard</h1>
          <div className="pg-sub mt-1">
            Assessment intake overview, pending actions, lecturer workload, and resit schedules
          </div>
        </div>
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
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
          <DashboardStatCard
            variant="left"
            leftAccentClass="bg-amber-400"
            title="Coursework submissions pending"
            value="0"
            hint="Students yet to submit for ended courseworks"
            iconClass="lni-upload"
            iconBgClass="bg-amber-50 text-amber-600"
            isLoading
          />
          <DashboardStatCard
            variant="left"
            leftAccentClass="bg-blue-500"
            title="Class test submissions pending"
            value="0"
            hint="Students yet to submit for ended class tests"
            iconClass="lni-pencil"
            iconBgClass="bg-blue-50 text-blue-600"
            isLoading
          />
          <DashboardStatCard
            variant="left"
            leftAccentClass="bg-purple-500"
            title="Coursework evaluation pending"
            value="0"
            hint="Submitted courseworks not yet evaluated"
            iconClass="lni-clipboard"
            iconBgClass="bg-purple-50 text-purple-600"
            isLoading
          />
          <DashboardStatCard
            variant="left"
            leftAccentClass="bg-emerald-500"
            title="UE papers awaiting vetting"
            value="0"
            hint="University exam papers submitted and awaiting vetting"
            iconClass="lni-timer"
            iconBgClass="bg-emerald-50 text-emerald-600"
            isLoading
          />
        </div>
      ) : !hasAnySectionPermission ? (
        <div className="rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-8 text-center">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3 text-lg">
            <i className="lni lni-lock" aria-hidden="true" />
          </div>
          <div className="text-sm font-semibold text-slate-800">No dashboard sections available</div>
          <div className="text-xs text-slate-500 mt-1">
            Your account does not currently have access to any Assessment Dashboard sections.
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* ---------------------------------------------------------------
              SECTION 1: TOP TOTALS (4 LEFT-ACCENT KPI STAT CARDS)
              --------------------------------------------------------------- */}
          {showTotalsSection && (
            <section aria-labelledby="totals-heading" className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 id="totals-heading" className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {totalsHeading}
                </h2>
                {overviewQuery.isFetching && !overviewQuery.isLoading && (
                  <span className="text-[11px] text-slate-400">Updating…</span>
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
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
                  <DashboardStatCard
                    variant="left"
                    leftAccentClass="bg-amber-400"
                    title="Coursework submissions pending"
                    value={(overview?.cwSubmissionPendingCount ?? 0).toLocaleString()}
                    hint="Students yet to submit for ended courseworks"
                    iconClass="lni-upload"
                    iconBgClass="bg-amber-50 text-amber-600"
                    isLoading={overviewQuery.isLoading}
                    onClick={cwSubTarget ? () => router.push(cwSubTarget) : undefined}
                    actionLabel={canOpenIaReport ? 'IA Report' : 'Evaluate'}
                  />
                  <DashboardStatCard
                    variant="left"
                    leftAccentClass="bg-blue-500"
                    title="Class test submissions pending"
                    value={(overview?.classTestSubmissionPendingCount ?? 0).toLocaleString()}
                    hint="Students yet to submit for ended class tests"
                    iconClass="lni-pencil"
                    iconBgClass="bg-blue-50 text-blue-600"
                    isLoading={overviewQuery.isLoading}
                    onClick={ctSubTarget ? () => router.push(ctSubTarget) : undefined}
                    actionLabel={canOpenIaReport ? 'IA Report' : 'Schedules'}
                  />
                  <DashboardStatCard
                    variant="left"
                    leftAccentClass="bg-purple-500"
                    title="Coursework evaluation pending"
                    value={(overview?.cwEvaluationPendingCount ?? 0).toLocaleString()}
                    hint="Submitted courseworks not yet evaluated"
                    iconClass="lni-clipboard"
                    iconBgClass="bg-purple-50 text-purple-600"
                    isLoading={overviewQuery.isLoading}
                    onClick={cwEvalTarget ? () => router.push(cwEvalTarget) : undefined}
                    actionLabel="Evaluate"
                  />
                  <DashboardStatCard
                    variant="left"
                    leftAccentClass="bg-emerald-500"
                    title="UE papers awaiting vetting"
                    value={(overview?.ueQpAwaitingVettingCount ?? 0).toLocaleString()}
                    hint="University exam papers submitted and awaiting vetting"
                    iconClass="lni-timer"
                    iconBgClass="bg-emerald-50 text-emerald-600"
                    isLoading={overviewQuery.isLoading}
                    onClick={qpVettingTarget ? () => router.push(qpVettingTarget) : undefined}
                    actionLabel="Review"
                  />
                </div>
              )}
            </section>
          )}

          {/* ---------------------------------------------------------------
              SECTION 2: HALL TICKETS + RESIT MANAGEMENT (7 / 5 BENTO GRID)
              --------------------------------------------------------------- */}
          {(showHallTicketSection || showResitSection) && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Hall Tickets Card */}
              {showHallTicketSection && (
                <section
                  className={`rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-5 sm:p-6 flex flex-col ${
                    showResitSection ? 'lg:col-span-7' : 'lg:col-span-12'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap shrink-0">
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-bold text-slate-900 leading-tight">Hall Tickets</h2>
                      <div className="text-xs text-slate-500 mt-1">
                        <strong className="font-semibold text-slate-700 tabular-nums">
                          {hallTicketQuery.isLoading
                            ? '...'
                            : (hallTicket?.registeredStudentCount ?? 0).toLocaleString()}
                        </strong>{' '}
                        registered students
                      </div>
                    </div>
                    {canOpenHallTicket && (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-50 hover:border-slate-300 cursor-pointer shrink-0 transition-colors"
                        onClick={() => router.push('/assessment/hall-ticket')}
                      >
                        <span>Hall Tickets</span>
                        <i className="lni lni-arrow-right text-[11px]" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="mt-4 flex-1 flex flex-col">
                    {hallTicketQuery.isLoading ? (
                      <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-4 text-center">
                        Loading hall ticket summary…
                      </div>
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
                      <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-3 text-center">
                        No hall ticket term data available.
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col gap-3.5">
                        {hallTicket.terms.map(t => {
                          const total = hallTicket.registeredStudentCount
                          const pct = total > 0 ? Math.min(100, Math.round((t.issuedCount / total) * 100)) : 0
                          const termHref = `/assessment/hall-ticket?term=${t.term}${
                            t.pendingCount > 0 ? '&status=not-issued' : ''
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
                              className={`group flex-1 min-h-[92px] rounded-xl bg-slate-50/75 border border-slate-200/70 px-4 py-4 flex flex-col justify-center gap-3 ${
                                canOpenHallTicket
                                  ? 'cursor-pointer hover:border-blue-300/80 hover:bg-blue-50/35 transition-colors'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                                <div className="flex items-center gap-2.5">
                                  <span className="font-bold text-slate-900 text-[13px]">Term {t.term}</span>
                                  {t.requiredFeePercent != null && (
                                    <span className="text-[11px] font-medium text-slate-500">
                                      Required fee: {t.requiredFeePercent}%
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 tabular-nums">
                                  <span className="text-emerald-600 font-semibold">
                                    Issued {t.issuedCount.toLocaleString()}
                                  </span>
                                  <span className="text-amber-600 font-semibold" title="No hall ticket issued yet">
                                    Pending {t.pendingCount.toLocaleString()}
                                  </span>
                                  {canOpenHallTicket && (
                                    <i
                                      className="lni lni-chevron-right text-slate-300 group-hover:text-blue-600 text-[10px] transition-colors"
                                      aria-hidden="true"
                                    />
                                  )}
                                </div>
                              </div>
                              <div className="h-2.5 rounded-full bg-slate-200/70 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    pct >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                                  }`}
                                  style={{
                                    width: `${pct}%`,
                                    minWidth: t.issuedCount > 0 && pct < 2 ? '8px' : undefined,
                                  }}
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

              {/* Resit Management Hero Card */}
              {showResitSection &&
                (resitQuery.isError && !resitNoWindow ? (
                  !isNoCurrentIntakeError(resitQuery.error) ? (
                    <section
                      className={`rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-5 sm:p-6 flex flex-col justify-center ${
                        showHallTicketSection ? 'lg:col-span-5' : 'lg:col-span-12'
                      }`}
                    >
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                        Resit management
                      </div>
                      <DashboardSectionError
                        error={resitQuery.error}
                        fallbackMessage="Student details could not be loaded. Please try again."
                        onRetry={() => void resitQuery.refetch()}
                        isRetrying={resitQuery.isFetching}
                      />
                    </section>
                  ) : null
                ) : (
                  <section
                    className={`rounded-2xl relative overflow-hidden bg-gradient-to-br from-[#0f3d91] via-[#1752c2] to-[#1d64e8] text-white p-5 sm:p-6 shadow-[0_8px_28px_-6px_rgba(23,82,194,0.38)] flex flex-col justify-between min-h-[216px] ${
                      showHallTicketSection ? 'lg:col-span-5' : 'lg:col-span-12'
                    }`}
                  >
                    {resitQuery.isLoading ? (
                      <div className="flex-1 flex flex-col justify-between gap-4">
                        <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-blue-100/85">
                          Resit management
                        </div>
                        <div className="text-sm text-blue-100 py-4 text-center">Loading resit summary…</div>
                      </div>
                    ) : resitNoWindow || !resit ? (
                      <>
                        {/* Subtle clock emblem matching hero card */}
                        <div
                          className="pointer-events-none hidden sm:flex absolute right-5 xl:right-6 top-1/2 -translate-y-1/2 w-28 h-28 lg:w-24 lg:h-24 xl:w-32 xl:h-32 rounded-full bg-white/[0.08] border border-white/10 items-center justify-center"
                          aria-hidden="true"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            className="w-10 h-10 xl:w-12 xl:h-12 text-white/45"
                          >
                            <circle cx="12" cy="12" r="9" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5V12l3 2" />
                          </svg>
                        </div>

                        <div className="relative z-10 max-w-md sm:pr-32 lg:pr-24 xl:pr-36 flex-1 flex flex-col items-start">
                          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-blue-100/85">
                            Resit management
                          </div>

                          <div className="my-auto py-4">
                            <h2 className="text-2xl sm:text-[28px] font-extrabold text-white tracking-tight leading-tight">
                              No active window
                            </h2>
                            <p className="text-[13px] sm:text-sm text-blue-100/90 mt-2 leading-relaxed">
                              There is no active resit window in this intake.
                            </p>

                            {canOpenResitConfigs && (
                              <button
                                type="button"
                                className="mt-5 inline-flex items-center gap-2 rounded-full bg-white text-[#1346ad] hover:bg-blue-50 px-4 py-2 text-xs font-bold shadow-sm transition-colors cursor-pointer"
                                onClick={() => router.push('/assessment/resit-configs')}
                              >
                                <span>Resit Master</span>
                                <i className="lni lni-arrow-right text-[11px]" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex-1 flex flex-col justify-between gap-4">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-blue-100/80">
                              Resit management
                            </div>
                            <h2 className="text-lg sm:text-[19px] font-extrabold text-white tracking-tight leading-snug mt-1">
                              {resit.refCode || 'Resit window'}
                            </h2>
                            {(() => {
                              const hasDates = Boolean(resit.applicationOpenDate || resit.applicationCloseDate)
                              const countdown = getWindowCountdownLabel(resit.applicationCloseDate)
                              if (!hasDates && !countdown) return null
                              return (
                                <div className="text-xs text-blue-100/85 mt-1 flex items-center gap-1.5 flex-wrap">
                                  {hasDates && (
                                    <span>
                                      {formatShortDate(resit.applicationOpenDate)} –{' '}
                                      {formatShortDate(resit.applicationCloseDate)}
                                    </span>
                                  )}
                                  {hasDates && countdown && <span aria-hidden="true">·</span>}
                                  {countdown && <span className="font-semibold text-white">{countdown}</span>}
                                </div>
                              )
                            })()}
                          </div>

                          {canOpenResitApps ? (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#1346ad] hover:bg-blue-50 px-3.5 py-1.5 text-xs font-bold shadow-sm transition-colors cursor-pointer shrink-0"
                              onClick={() => router.push('/assessment/resit-applications')}
                            >
                              <span>Applications</span>
                              <i className="lni lni-arrow-right text-[11px]" aria-hidden="true" />
                            </button>
                          ) : canOpenResitConfigs ? (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#1346ad] hover:bg-blue-50 px-3.5 py-1.5 text-xs font-bold shadow-sm transition-colors cursor-pointer shrink-0"
                              onClick={() => router.push('/assessment/resit-configs')}
                            >
                              <span>Resit Master</span>
                              <i className="lni lni-arrow-right text-[11px]" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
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
                            className={`rounded-xl bg-white/10 border border-white/15 p-3 ${
                              canOpenResitApps ? 'cursor-pointer hover:bg-white/20 transition-colors' : ''
                            }`}
                          >
                            <div className="text-[11px] font-medium text-blue-100/85">Students applied</div>
                            <div className="text-lg font-extrabold text-white tabular-nums mt-0.5">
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
                            className={`rounded-xl bg-white/10 border border-white/15 p-3 ${
                              canOpenResitApps ? 'cursor-pointer hover:bg-white/20 transition-colors' : ''
                            }`}
                          >
                            <div className="text-[11px] font-medium text-blue-100/85">Course units applied</div>
                            <div className="text-lg font-extrabold text-white tabular-nums mt-0.5">
                              {resit.registeredCourseUnitCount.toLocaleString()}
                            </div>
                          </div>
                          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-blue-100/90">
                              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                              <span>Fee cleared students</span>
                            </div>
                            <div className="text-lg font-extrabold text-white tabular-nums mt-0.5">
                              {resit.feeClearedStudentCount.toLocaleString()}
                            </div>
                          </div>
                          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-blue-100/90">
                              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                              <span>Fee cleared course units</span>
                            </div>
                            <div className="text-lg font-extrabold text-white tabular-nums mt-0.5">
                              {resit.feeClearedCourseUnitCount.toLocaleString()}
                            </div>
                          </div>
                        </div>

                        {canOpenResitApps && canOpenResitConfigs && (
                          <div className="pt-2 border-t border-white/15 flex justify-end">
                            <button
                              type="button"
                              className="text-xs font-semibold text-blue-100 hover:text-white hover:underline inline-flex items-center gap-1 cursor-pointer"
                              onClick={() => router.push('/assessment/resit-configs')}
                            >
                              <span>Resit Master</span>
                              <i className="lni lni-arrow-right text-[10px]" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                ))}
            </div>
          )}

          {/* ---------------------------------------------------------------
              SECTION 3 & 4: PENDING ACTIONS + LECTURER PENDING WORK (4 / 8 BENTO GRID)
              --------------------------------------------------------------- */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Pending Actions Card */}
            <section
              className={`rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col ${
                showLecturerSection ? 'lg:col-span-5 xl:col-span-4 lg:h-[450px]' : 'lg:col-span-12'
              }`}
            >
              <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-[15px] font-bold text-slate-900 leading-tight">Pending actions</h2>
                  <div className="text-xs text-slate-500 mt-0.5">Items waiting for review or issuance</div>
                </div>
                {isPendingActionsLoading ? (
                  <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-[11px] font-semibold shrink-0">
                    Checking…
                  </span>
                ) : pendingActionRows.length > 0 ? (
                  <span className="rounded-full bg-amber-50 text-amber-700 border border-amber-200/80 px-2.5 py-0.5 text-[11px] font-bold tabular-nums shrink-0">
                    {pendingActionRows.length} {pendingActionRows.length === 1 ? 'action' : 'actions'}
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold shrink-0">
                    All caught up
                  </span>
                )}
              </div>

              <div className="flex-1 min-h-0 flex flex-col">
                {isPendingActionsLoading ? (
                  <div className="flex-1 py-6 px-5 flex items-center justify-center text-sm text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      <i className="lni lni-spinner-arrow animate-spin" aria-hidden="true" />
                      Loading pending actions…
                    </span>
                  </div>
                ) : pendingActionRows.length === 0 ? (
                  <div className="m-5 mt-2 flex-1 py-6 px-4 rounded-xl bg-emerald-50/40 border border-emerald-200/70 flex items-center justify-center gap-2.5 text-center">
                    <span className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <i className="lni lni-checkmark text-xs" aria-hidden="true" />
                    </span>
                    <span className="text-sm font-semibold text-slate-800">You are all caught up.</span>
                  </div>
                ) : (
                  <ul className="px-5 pb-5 pt-1 flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200">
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
                        className="group flex-1 min-h-[78px] max-h-[120px] flex items-center justify-between gap-3 px-4 py-4 rounded-xl bg-slate-50/75 border border-slate-200/70 cursor-pointer hover:border-blue-300/80 hover:bg-blue-50/35 transition-colors shrink-0"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span
                            className="w-10 h-10 rounded-full bg-white text-slate-500 border border-slate-200/80 group-hover:bg-blue-50 group-hover:text-blue-600 group-hover:border-blue-200 flex items-center justify-center shrink-0 transition-colors"
                            aria-hidden="true"
                          >
                            <i className={`lni ${row.iconClass} text-sm`} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-slate-900 leading-snug">{row.label}</div>
                            <div className="text-[11px] text-slate-500 leading-snug mt-0.5">{row.subtitle}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums bg-amber-50 text-amber-800 border border-amber-200/80">
                            {row.count.toLocaleString()}
                          </span>
                          <i
                            className="lni lni-chevron-right text-slate-400 text-[10px] group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all"
                            aria-hidden="true"
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Lecturer Pending Work Card (wide 8-col card on xl desktop) */}
            {showLecturerSection && (
              <section className="rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col lg:col-span-7 xl:col-span-8 lg:h-[450px]">
                <div className="px-5 sm:px-6 pt-5 pb-2 flex items-start justify-between gap-3 flex-wrap shrink-0">
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-bold text-slate-900 leading-tight">Lecturer pending question uploads</h2>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Lecturers who still need to upload class test, coursework and university exam questions
                    </div>
                    {!pendingLecturersQuery.isLoading && !pendingLecturersQuery.isError && (pendingLecturersQuery.data?.lecturers?.totalCount ?? 0) > 0 && (
                      <div className="text-xs text-slate-500 mt-1 tabular-nums">
                        <span className="font-semibold text-[#9a3412]">
                          {(pendingLecturersQuery.data?.lecturers?.totalCount ?? 0).toLocaleString()}{' '}
                          {(pendingLecturersQuery.data?.lecturers?.totalCount ?? 0) === 1 ? 'lecturer' : 'lecturers'}
                        </span>{' '}
                        still to upload questions · {(pendingLecturersQuery.data?.pendingUnitCount ?? 0).toLocaleString()}{' '}
                        {(pendingLecturersQuery.data?.pendingUnitCount ?? 0) === 1 ? 'course unit' : 'course units'}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {pendingLecturersQuery.isFetching && !pendingLecturersQuery.isLoading && (
                      <span className="text-xs text-slate-400">Updating…</span>
                    )}
                    {canOpenCwQbank && (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-50 hover:border-slate-300 cursor-pointer transition-colors"
                        onClick={() => router.push('/assessment/cw-qbank')}
                      >
                        <span>Question Bank</span>
                        <i className="lni lni-arrow-right text-[11px]" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="px-5 sm:px-6 pb-4 pt-1 flex-1 min-h-0 flex flex-col">
                  <PendingLecturersPanel
                    items={pendingLecturersQuery.data?.lecturers?.items ?? []}
                    totalCount={pendingLecturersQuery.data?.lecturers?.totalCount ?? 0}
                    pendingUnitCount={pendingLecturersQuery.data?.pendingUnitCount ?? 0}
                    page={lpPage}
                    pageSize={pendingLecturersQuery.data?.lecturers?.pageSize ?? PENDING_LECTURERS_PAGE_SIZE}
                    searchInput={lpSearchInput}
                    typeFilter={lpType}
                    hasActiveFilter={Boolean(lpSearchDebounced) || lpType !== undefined}
                    isLoading={pendingLecturersQuery.isLoading && !pendingLecturersQuery.data}
                    isFetching={pendingLecturersQuery.isFetching}
                    isError={pendingLecturersQuery.isError}
                    error={pendingLecturersQuery.error}
                    suppressError={isNoCurrentIntakeError(pendingLecturersQuery.error)}
                    onSearchInputChange={setLpSearchInput}
                    onClearSearchImmediate={handleClearLecturerSearchImmediate}
                    onTypeFilterChange={handleLecturerTypeChange}
                    onClearAllFilters={handleClearAllLecturerFilters}
                    onPageChange={setLpPage}
                    onRetry={() => void pendingLecturersQuery.refetch()}
                  />
                </div>
              </section>
            )}
          </div>

          {/* ---------------------------------------------------------------
              SECTION 5: RESIT SCHEDULES (top 10 preview, zero filters, redirect to Resit Scheduling)
              --------------------------------------------------------------- */}
          {showResitSection && !resitNoWindow && (
            <section className="rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.04)] overflow-hidden">
              <div className="px-5 sm:px-6 pt-5 pb-3 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <h2 className="text-[15px] font-bold text-slate-900 leading-tight">Resit schedules</h2>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Upcoming scheduled resit exams — click any row or open Resit Scheduling for all
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0 flex-wrap">
                  {resit?.scheduledExams && (
                    <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-xs font-semibold tabular-nums">
                      {resit.scheduledExams.totalCount.toLocaleString()}{' '}
                      {resit.scheduledExams.totalCount === 1 ? 'exam' : 'exams'}
                    </span>
                  )}
                  {canOpenResitScheduling && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer transition-colors"
                      onClick={() => router.push('/assessment/resit-scheduling')}
                    >
                      <span>Resit Scheduling</span>
                      <i className="lni lni-arrow-right text-[11px]" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="p-5 flex flex-col gap-3">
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
                      <div className="pt-1 text-xs text-slate-500">
                        Showing {resitScheduleRows.length} of{' '}
                        {(resit?.scheduledExams?.totalCount ?? resitScheduleRows.length).toLocaleString()}{' '}
                        upcoming resit exams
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
