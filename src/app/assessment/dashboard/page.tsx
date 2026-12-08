'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { SearchSelect } from '@/components/SearchSelect'
import {
  buildUniqueCourseUnitOptions,
  CourseUnitOption,
  DashboardPageBanner,
  DashboardSchedulesPanel,
  DashboardSectionError,
  DashboardStatCard,
  DashboardTabBar,
  DashboardTabItem,
  formatShortDate,
  getWindowCountdownLabel,
  PendingQuestionsBreakdown,
  ScheduleRowModel,
  useIntakeDisplayName,
} from '@/components/assessment/DashboardBlocks'
import { useCourseUnitDropdown } from '@/hooks/academic/useCourseUnits'
import {
  DashboardExamType,
  DashboardPublishStatus,
  DashboardScheduleFilters,
  DashboardTermFilter,
  useAssessmentLecturers,
  useAssessmentOverview,
  useDashboardCampuses,
  useDashboardFaculties,
  useHallTicketDashboard,
  useLecturerPendingQuestions,
  useResitDashboard,
} from '@/hooks/assessment/useAssessmentDashboard'
import { useRawPagePermissions, useStrictMenuPermission } from '@/hooks/users/usePagePermissions'
import {
  isDashboardForbiddenError,
  isNoActiveResitWindowError,
  isNoCurrentIntakeError,
} from '@/lib/api/assessment/dashboard'
import { MenuPermissions } from '@/lib/api/users/menu'

type DashboardTab = 'overview' | 'pending' | 'lecturer' | 'schedules'

function hasDashboardPerm(raw: MenuPermissions | null, key: string): boolean {
  if (!raw) return false
  const shortKey = key.toLowerCase()
  const fullKey = `assessment.dashboard.${shortKey}`
  return Object.entries(raw).some(
    ([k, v]) => v === true && (k.toLowerCase() === shortKey || k.toLowerCase() === fullKey),
  )
}

const TERM_OPTIONS = [
  { value: '', label: 'All' },
  { value: '1', label: 'Term 1' },
  { value: '2', label: 'Term 2' },
]

const TYPE_OPTIONS = [
  { value: '', label: 'All' },
  { value: '1', label: 'Class test' },
  { value: '2', label: 'Coursework' },
  { value: '5', label: 'University exam' },
]

export default function AssessmentDashboardPage() {
  const router = useRouter()

  // Strict per-section permission flags from /me/menu
  const rawDashPerms = useRawPagePermissions(undefined, { fallbackToFullAccess: false })
  const canOverviewAll = hasDashboardPerm(rawDashPerms, 'overviewall')
  const canOverviewFaculty = hasDashboardPerm(rawDashPerms, 'overviewfaculty')
  const canTotals = canOverviewAll || canOverviewFaculty
  const canHallTicket = hasDashboardPerm(rawDashPerms, 'hallticket')
  const canResit = hasDashboardPerm(rawDashPerms, 'resit')
  const hasAnySectionPermission = canTotals || canHallTicket || canResit

  // Target-page permissions for Pending Actions links
  const canOpenHallTicket = useStrictMenuPermission('/assessment/hall-ticket', 'get')
  const canVerifyQp = useStrictMenuPermission('/assessment/qp-vetting', 'verify')

  // Active tab state
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview')

  // Schedules tab (Resit) filter & pagination state
  const [examPage, setExamPage] = useState(1)
  const [resitUnitGuid, setResitUnitGuid] = useState('')
  const [resitExamType, setResitExamType] = useState<DashboardExamType | undefined>(undefined)
  const [resitPublishStatus, setResitPublishStatus] = useState<DashboardPublishStatus | undefined>(undefined)

  const resitScheduleFilters: DashboardScheduleFilters = useMemo(
    () => ({
      courseUnitGuid: resitUnitGuid || undefined,
      examType: resitExamType,
      publishStatus: resitPublishStatus,
    }),
    [resitUnitGuid, resitExamType, resitPublishStatus],
  )

  // Lecturer pending work tab state (assessment.dashboard.overviewall only)
  const [lpCampusGuid, setLpCampusGuid] = useState('')
  const [lpFacultyGuid, setLpFacultyGuid] = useState('')
  const [lpTerm, setLpTerm] = useState<DashboardTermFilter | undefined>(undefined)
  const [lpLecturerGuid, setLpLecturerGuid] = useState('')
  const [lpLecturerNameFallback, setLpLecturerNameFallback] = useState('')
  const [lpSearchInput, setLpSearchInput] = useState('')
  const [lpSearchDebounced, setLpSearchDebounced] = useState('')
  const [lpCourseUnitGuid, setLpCourseUnitGuid] = useState('')
  const [lpType, setLpType] = useState<DashboardExamType | undefined>(undefined)

  useEffect(() => {
    const t = setTimeout(() => setLpSearchDebounced(lpSearchInput.trim()), 250)
    return () => clearTimeout(t)
  }, [lpSearchInput])

  // ---------------------------------------------------------------------------
  // Parallel Dashboard Queries (only fire when user holds section permission)
  // ---------------------------------------------------------------------------
  const overviewQuery = useAssessmentOverview({ enabled: canTotals })
  const hallTicketQuery = useHallTicketDashboard({ enabled: canHallTicket })
  const resitSummaryQuery = useResitDashboard(1, 10, { enabled: canResit })
  const resitScheduleQuery = useResitDashboard(examPage, 10, {
    enabled: canResit && activeTab === 'schedules',
    filters: resitScheduleFilters,
  })

  const overview = overviewQuery.data
  const hallTicket = hallTicketQuery.data
  const resitSummary = resitSummaryQuery.data
  const resitSchedules = resitScheduleQuery.data

  const totalsHasFacultyGuids =
    Boolean(overview) && !overview!.isUniversityWide && (overview!.facultyGuids?.length ?? 0) > 0

  const overviewFacultiesQuery = useDashboardFaculties(undefined, Boolean(canTotals && totalsHasFacultyGuids))

  // Lecturer Pending Work dropdowns & queries
  const campusesQuery = useDashboardCampuses(canOverviewAll && activeTab === 'lecturer')
  const lpFacultiesQuery = useDashboardFaculties(
    lpCampusGuid || undefined,
    canOverviewAll && activeTab === 'lecturer',
  )
  const lecturersQuery = useAssessmentLecturers(
    {
      search: lpSearchDebounced || undefined,
      campusGuid: lpCampusGuid || undefined,
      facultyGuid: lpFacultyGuid || undefined,
      term: lpTerm,
    },
    { enabled: canOverviewAll && activeTab === 'lecturer' },
  )
  const hasPendingUnitOrTypeFilter = Boolean(lpCourseUnitGuid || lpType !== undefined)
  const unfilteredPendingQuestionsQuery = useLecturerPendingQuestions(
    {
      lecturerGuid: lpLecturerGuid,
      campusGuid: lpCampusGuid || undefined,
      facultyGuid: lpFacultyGuid || undefined,
      term: lpTerm,
    },
    { enabled: canOverviewAll && activeTab === 'lecturer' && Boolean(lpLecturerGuid) },
  )
  const pendingQuestionsQuery = useLecturerPendingQuestions(
    {
      lecturerGuid: lpLecturerGuid,
      campusGuid: lpCampusGuid || undefined,
      facultyGuid: lpFacultyGuid || undefined,
      courseUnitGuid: lpCourseUnitGuid || undefined,
      term: lpTerm,
      type: lpType,
    },
    { enabled: canOverviewAll && activeTab === 'lecturer' && Boolean(lpLecturerGuid) },
  )

  // Resit schedule course-unit options (supports paged schedules cleanly)
  const { data: allCourseUnits = [] } = useCourseUnitDropdown(undefined, canResit && activeTab === 'schedules')

  // Build Course unit dropdown options from the lecturer's unfiltered pending lists
  const lecturerUnitOptions: CourseUnitOption[] = useMemo(() => {
    const pq = unfilteredPendingQuestionsQuery.data
    if (!pq) return []
    return buildUniqueCourseUnitOptions([
      ...(pq.classTestQuestionsPending ?? []),
      ...(pq.courseworkQuestionsPending ?? []),
      ...(pq.universityExamQuestionsPending ?? []),
    ])
  }, [unfilteredPendingQuestionsQuery.data])

  // Header intake name from Academic intake dropdown
  const firstIntakeGuid =
    overview?.academicIntakeGuid ??
    hallTicket?.academicIntakeGuid ??
    resitSummary?.academicIntakeGuid ??
    null
  const intakeName = useIntakeDisplayName(firstIntakeGuid)

  // Detect 403 runtime fallbacks cleanly
  const overviewForbidden = overviewQuery.isError && isDashboardForbiddenError(overviewQuery.error)
  const hallTicketForbidden = hallTicketQuery.isError && isDashboardForbiddenError(hallTicketQuery.error)
  const resitForbidden = resitSummaryQuery.isError && isDashboardForbiddenError(resitSummaryQuery.error)

  // Detect Dean with empty facultyGuids (hide Totals section)
  const hideTotalsEmptyDeanFaculties =
    Boolean(overview) && !overview!.isUniversityWide && (overview!.facultyGuids?.length ?? 0) === 0

  const showTotalsSection = canTotals && !overviewForbidden && !hideTotalsEmptyDeanFaculties
  const showHallTicketSection = canHallTicket && !hallTicketForbidden
  const showResitSection = canResit && !resitForbidden

  // Detect page-level "No current academic intake is set." 400 banner
  const noIntakeError = [
    overviewQuery.error,
    hallTicketQuery.error,
    resitSummaryQuery.error,
    resitScheduleQuery.error,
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
      count: number
      onClick: () => void
    }> = []

    if (canHallTicket && !hallTicketForbidden && canOpenHallTicket && hallTicket?.terms) {
      for (const t of hallTicket.terms) {
        if (t.pendingCount > 0) {
          rows.push({
            id: `ht-term-${t.term}`,
            label: `Term ${t.term} hall tickets not issued`,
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

  // Available tabs based on permissions
  const visibleTabs: DashboardTabItem<DashboardTab>[] = useMemo(() => {
    const list: DashboardTabItem<DashboardTab>[] = []
    if (hasAnySectionPermission) {
      list.push({ id: 'overview', label: 'Overview', icon: 'lni-dashboard' })
      list.push({
        id: 'pending',
        label: 'Pending actions',
        icon: 'lni-alarm-clock',
        count: pendingActionRows.length > 0 ? pendingActionRows.length : undefined,
      })
    }
    if (canOverviewAll && !overviewForbidden) {
      list.push({ id: 'lecturer', label: 'Lecturer pending work', icon: 'lni-user' })
    }
    if (canResit && !resitForbidden) {
      list.push({ id: 'schedules', label: 'Schedules', icon: 'lni-calendar' })
    }
    return list
  }, [hasAnySectionPermission, pendingActionRows.length, canOverviewAll, overviewForbidden, canResit, resitForbidden])

  const effectiveTab: DashboardTab = visibleTabs.some(t => t.id === activeTab)
    ? activeTab
    : (visibleTabs[0]?.id ?? 'overview')

  // Resit schedule options & rows
  const resitCourseUnitOptions: CourseUnitOption[] = useMemo(() => {
    const merged = [
      ...allCourseUnits,
      ...(resitSchedules?.scheduledExams?.items ?? []).map(i => ({
        courseUnitGuid: i.courseUnitGuid ?? '',
        courseUnitCode: i.courseUnitCode,
        courseUnitName: i.courseUnitName,
      })),
    ]
    return buildUniqueCourseUnitOptions(merged)
  }, [allCourseUnits, resitSchedules])

  const resitScheduleRows: ScheduleRowModel[] = useMemo(
    () =>
      (resitSchedules?.scheduledExams?.items ?? []).map(item => ({
        scheduleGuid: item.scheduleGuid,
        examType: item.examType,
        number: null,
        courseUnitCode: item.courseUnitCode,
        courseUnitName: item.courseUnitName,
        startDateTime: item.startDateTime,
        endDateTime: item.endDateTime,
        publishStatus: item.publishStatus,
      })),
    [resitSchedules],
  )

  const resitSummaryNoWindow = resitSummaryQuery.isError && isNoActiveResitWindowError(resitSummaryQuery.error)
  const resitScheduleNoWindow = resitScheduleQuery.isError && isNoActiveResitWindowError(resitScheduleQuery.error)

  const isRefreshingAny =
    overviewQuery.isFetching ||
    hallTicketQuery.isFetching ||
    resitSummaryQuery.isFetching ||
    resitScheduleQuery.isFetching ||
    lecturersQuery.isFetching ||
    pendingQuestionsQuery.isFetching

  function handleRefreshAll() {
    if (canTotals) void overviewQuery.refetch()
    if (canHallTicket) void hallTicketQuery.refetch()
    if (canResit) {
      void resitSummaryQuery.refetch()
      if (effectiveTab === 'schedules') void resitScheduleQuery.refetch()
    }
    if (canOverviewAll && effectiveTab === 'lecturer') {
      void lecturersQuery.refetch()
      if (lpLecturerGuid) {
        void pendingQuestionsQuery.refetch()
        if (hasPendingUnitOrTypeFilter) void unfilteredPendingQuestionsQuery.refetch()
      }
    }
  }

  // Lecturer pending work filter cascade handlers
  function handleCampusChange(val: string) {
    setLpCampusGuid(val)
    setLpFacultyGuid('')
    setLpLecturerGuid('')
    setLpLecturerNameFallback('')
    setLpCourseUnitGuid('')
  }

  function handleFacultyChange(val: string) {
    setLpFacultyGuid(val)
    setLpLecturerGuid('')
    setLpLecturerNameFallback('')
    setLpCourseUnitGuid('')
  }

  function handleTermChange(val: string) {
    setLpTerm(val ? (Number(val) as DashboardTermFilter) : undefined)
    setLpLecturerGuid('')
    setLpLecturerNameFallback('')
    setLpCourseUnitGuid('')
  }

  function handleLecturerChange(guid: string) {
    setLpLecturerGuid(guid)
    const picked = (lecturersQuery.data ?? []).find(l => l.lecturerGuid === guid)
    setLpLecturerNameFallback(picked?.lecturerName || '')
    setLpCourseUnitGuid('')
    setLpType(undefined)
  }

  const campusOptions = useMemo(
    () => [{ value: '', label: 'All' }, ...(campusesQuery.data ?? []).map(c => ({ value: c.campusGuid, label: c.campusName }))],
    [campusesQuery.data],
  )
  const facultyOptions = useMemo(
    () => [{ value: '', label: 'All' }, ...(lpFacultiesQuery.data ?? []).map(f => ({ value: f.facultyGuid, label: f.facultyName }))],
    [lpFacultiesQuery.data],
  )
  const lecturerOptions = useMemo(
    () =>
      (lecturersQuery.data ?? []).map(l => ({
        value: l.lecturerGuid,
        label: l.lecturerName?.trim() || 'Unnamed Lecturer',
      })),
    [lecturersQuery.data],
  )

  return (
    <div id="page-assessment-dashboard" className="flex flex-col gap-4">
      {/* Page Header */}
      <div className="pg-hdr">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="pg-title mb-0">Assessment Dashboard</h1>
            {intakeName && <span className="badge badge-blue">{intakeName}</span>}
          </div>
          <div className="pg-sub mt-1">
            Assessment intake overview, pending actions, and resit schedules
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

      {/* User has assessment.dashboard.get only without any section permission */}
      {!hasAnySectionPermission ? (
        <div className="card p-8 text-center">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3 text-lg">
            <i className="lni lni-lock" aria-hidden="true" />
          </div>
          <div className="text-sm font-semibold text-g800">No dashboard sections available</div>
          <div className="text-xs text-g500 mt-1">
            Your account does not currently have access to any Assessment Dashboard sections.
          </div>
        </div>
      ) : (
        <div className="card !p-0 !mb-0 overflow-hidden">
          <DashboardTabBar
            tabs={visibleTabs}
            activeTab={effectiveTab}
            onChange={setActiveTab}
            ariaLabel="Assessment dashboard sections"
          />

          {/* ---------------------------------------------------------------
              TAB 1: OVERVIEW
              --------------------------------------------------------------- */}
          {effectiveTab === 'overview' && (
            <div key="overview" className="p-5 flex flex-col gap-5 tab-panel-in">
              {/* Totals Section (Admin / Registrar / Dean) */}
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
                      />
                      <DashboardStatCard
                        title="Class test submissions pending"
                        value={(overview?.classTestSubmissionPendingCount ?? 0).toLocaleString()}
                        hint="Students yet to submit for ended class tests"
                        iconClass="lni-pencil"
                        iconBgClass="bg-blue-50 text-blue-700 border border-blue-100"
                        isLoading={overviewQuery.isLoading}
                      />
                      <DashboardStatCard
                        title="Coursework evaluation pending"
                        value={(overview?.cwEvaluationPendingCount ?? 0).toLocaleString()}
                        hint="Submitted courseworks not yet evaluated"
                        iconClass="lni-clipboard"
                        accentClass="[--b700:var(--purple)] [--b400:#a78bfa]"
                        iconBgClass="bg-purple-50 text-purple-700 border border-purple-100"
                        isLoading={overviewQuery.isLoading}
                      />
                      <DashboardStatCard
                        title="UE papers awaiting vetting"
                        value={(overview?.ueQpAwaitingVettingCount ?? 0).toLocaleString()}
                        hint="University exam papers submitted and awaiting vetting"
                        iconClass="lni-timer"
                        accentClass="[--b700:var(--green)] [--b400:#34d399]"
                        iconBgClass="bg-emerald-50 text-emerald-700 border border-emerald-100"
                        isLoading={overviewQuery.isLoading}
                      />
                    </div>
                  )}
                </section>
              )}

              {/* Hall Tickets + Resit Section */}
              {(showHallTicketSection || showResitSection) && (
                <div
                  className={`grid grid-cols-1 ${showHallTicketSection && showResitSection ? 'lg:grid-cols-2' : ''
                    } gap-5 items-stretch`}
                >
                  {/* Hall Tickets Card */}
                  {showHallTicketSection && (
                    <section className="rounded-xl border border-g200 bg-white overflow-hidden flex flex-col">
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 font-bold text-sm text-g800">
                          <i className="lni lni-ticket text-blue-600" aria-hidden="true" />
                          <span>Hall Tickets</span>
                        </div>
                        <span className="text-xs font-medium text-g600">
                          Registered students:{' '}
                          <strong className="text-g900 tabular-nums">
                            {hallTicketQuery.isLoading
                              ? '...'
                              : (hallTicket?.registeredStudentCount ?? 0).toLocaleString()}
                          </strong>
                        </span>
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-center">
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
                              return (
                                <div
                                  key={t.term}
                                  className="p-3 rounded-lg bg-slate-50/70 border border-slate-200/80 flex flex-col gap-2"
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
                    <section className="rounded-xl border border-g200 bg-white overflow-hidden flex flex-col">
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 font-bold text-sm text-g800">
                          <i className="lni lni-reload text-emerald-600" aria-hidden="true" />
                          <span>Resit</span>
                          {!resitSummaryNoWindow && resitSummary?.refCode && (
                            <span className="badge badge-blue">{resitSummary.refCode}</span>
                          )}
                        </div>
                        {!resitSummaryNoWindow && resitSummary && (
                          <div className="text-xs text-g600 flex items-center gap-2 flex-wrap">
                            {(resitSummary.applicationOpenDate || resitSummary.applicationCloseDate) && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-blue-50/70 border border-blue-200/70 text-g700">
                                <i className="lni lni-calendar text-blue-600 text-[11px]" aria-hidden="true" />
                                <span>
                                  Window{' '}
                                  <strong className="font-semibold text-g900">
                                    {formatShortDate(resitSummary.applicationOpenDate)}
                                  </strong>{' '}
                                  to{' '}
                                  <strong className="font-semibold text-g900">
                                    {formatShortDate(resitSummary.applicationCloseDate)}
                                  </strong>
                                </span>
                              </span>
                            )}
                            {(() => {
                              const countdown = getWindowCountdownLabel(resitSummary.applicationCloseDate)
                              return countdown ? (
                                <span className="badge badge-grey">{countdown}</span>
                              ) : null
                            })()}
                          </div>
                        )}
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-center">
                        {resitSummaryQuery.isLoading ? (
                          <div className="text-sm text-g500 py-4 text-center">Loading resit summary…</div>
                        ) : resitSummaryNoWindow ? (
                          <div className="py-3 text-center flex flex-col gap-1 items-center">
                            <span className="text-sm font-semibold text-g800">No active window</span>
                            <span className="text-xs text-g500">
                              There is no active resit window in this intake.
                            </span>
                          </div>
                        ) : resitSummaryQuery.isError ? (
                          !isNoCurrentIntakeError(resitSummaryQuery.error) && (
                            <DashboardSectionError
                              error={resitSummaryQuery.error}
                              fallbackMessage="Student details could not be loaded. Please try again."
                              onRetry={() => void resitSummaryQuery.refetch()}
                              isRetrying={resitSummaryQuery.isFetching}
                            />
                          )
                        ) : !resitSummary ? (
                          <div className="text-sm text-g500 py-3 text-center">No active window</div>
                        ) : (
                          <div className="grid grid-cols-2 gap-3">
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                              <div className="text-[11px] font-medium text-g500">Students applied</div>
                              <div className="text-lg font-extrabold text-g900 tabular-nums mt-0.5">
                                {resitSummary.registeredStudentCount.toLocaleString()}
                              </div>
                            </div>
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                              <div className="text-[11px] font-medium text-g500">Course units applied</div>
                              <div className="text-lg font-extrabold text-g900 tabular-nums mt-0.5">
                                {resitSummary.registeredCourseUnitCount.toLocaleString()}
                              </div>
                            </div>
                            <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                              <div className="text-[11px] font-medium text-emerald-800">Fee cleared students</div>
                              <div className="text-lg font-extrabold text-emerald-900 tabular-nums mt-0.5">
                                {resitSummary.feeClearedStudentCount.toLocaleString()}
                              </div>
                            </div>
                            <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                              <div className="text-[11px] font-medium text-emerald-800">Fee cleared course units</div>
                              <div className="text-lg font-extrabold text-emerald-900 tabular-nums mt-0.5">
                                {resitSummary.feeClearedCourseUnitCount.toLocaleString()}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ---------------------------------------------------------------
              TAB 2: PENDING ACTIONS
              --------------------------------------------------------------- */}
          {effectiveTab === 'pending' && (
            <div key="pending" className="p-6 tab-panel-in">
              {pendingActionRows.length === 0 ? (
                <div className="py-10 text-center flex flex-col gap-2 items-center">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                    <i className="lni lni-checkmark-circle text-lg" aria-hidden="true" />
                  </div>
                  <div className="text-sm font-semibold text-g800">You are all caught up.</div>
                </div>
              ) : (
                <ul className="divide-y divide-g100 border border-g200 rounded-xl overflow-hidden bg-white">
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
                      className="flex items-center justify-between gap-4 px-4 py-3.5 cursor-pointer hover:bg-b50/50 transition-colors"
                    >
                      <span className="text-sm font-semibold text-g900">{row.label}</span>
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
          )}

          {/* ---------------------------------------------------------------
              TAB 3: LECTURER PENDING WORK (assessment.dashboard.overviewall only)
              --------------------------------------------------------------- */}
          {effectiveTab === 'lecturer' && canOverviewAll && !overviewForbidden && (
            <div key="lecturer" className="p-6 flex flex-col gap-5 tab-panel-in">
              {/* Row 1: Campus · Faculty · Term */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="fg mb-0">
                  <label className="lbl">Campus</label>
                  <SearchSelect
                    placeholder="All"
                    options={campusOptions}
                    value={lpCampusGuid}
                    onChange={handleCampusChange}
                    isLoading={campusesQuery.isLoading}
                  />
                </div>
                <div className="fg mb-0">
                  <label className="lbl">Faculty</label>
                  <SearchSelect
                    placeholder="All"
                    options={facultyOptions}
                    value={lpFacultyGuid}
                    onChange={handleFacultyChange}
                    isLoading={lpFacultiesQuery.isLoading}
                  />
                </div>
                <div className="fg mb-0">
                  <label className="lbl">Term</label>
                  <SearchSelect
                    placeholder="All"
                    options={TERM_OPTIONS}
                    value={lpTerm !== undefined ? String(lpTerm) : ''}
                    onChange={handleTermChange}
                  />
                </div>
              </div>

              {/* Row 2: Lecturer · Course unit · Type */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="fg mb-0">
                  <label className="lbl">Lecturer</label>
                  <SearchSelect
                    placeholder="Select a lecturer…"
                    options={lecturerOptions}
                    value={lpLecturerGuid}
                    onChange={handleLecturerChange}
                    onSearch={setLpSearchInput}
                    isLoading={lecturersQuery.isLoading || lecturersQuery.isFetching}
                  />
                </div>
                <div className="fg mb-0">
                  <label className="lbl">Course unit</label>
                  <SearchSelect
                    placeholder="All"
                    options={[{ value: '', label: 'All' }, ...lecturerUnitOptions]}
                    value={lpCourseUnitGuid}
                    onChange={setLpCourseUnitGuid}
                    disabled={!lpLecturerGuid}
                  />
                </div>
                <div className="fg mb-0">
                  <label className="lbl">Type</label>
                  <SearchSelect
                    placeholder="All"
                    options={TYPE_OPTIONS}
                    value={lpType !== undefined ? String(lpType) : ''}
                    onChange={val => setLpType(val ? (Number(val) as DashboardExamType) : undefined)}
                    disabled={!lpLecturerGuid}
                  />
                </div>
              </div>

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
                <div className="py-10 text-center text-sm text-g500 border border-dashed border-g200 rounded-xl bg-slate-50/50">
                  Select a lecturer to see their pending work.
                </div>
              ) : pendingQuestionsQuery.isLoading ? (
                <div className="py-10 text-center text-sm text-g500">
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
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-sm font-bold text-g900">
                      {pendingQuestionsQuery.data?.lecturerName || lpLecturerNameFallback || 'Selected Lecturer'}
                    </div>
                    {pendingQuestionsQuery.isFetching && (
                      <span className="text-xs text-g400">Updating…</span>
                    )}
                  </div>

                  {/* Read-only pending question rows (no links on Assessment Dashboard) */}
                  <PendingQuestionsBreakdown
                    classTestQuestionsPending={pendingQuestionsQuery.data?.classTestQuestionsPending}
                    courseworkQuestionsPending={pendingQuestionsQuery.data?.courseworkQuestionsPending}
                    universityExamQuestionsPending={pendingQuestionsQuery.data?.universityExamQuestionsPending}
                    visibleType={lpType}
                    onRetry={() => void pendingQuestionsQuery.refetch()}
                    isRetrying={pendingQuestionsQuery.isFetching}
                  />
                </div>
              )}
            </div>
          )}

          {/* ---------------------------------------------------------------
              TAB 4: SCHEDULES (Resit scheduled exams — assessment.dashboard.resit)
              --------------------------------------------------------------- */}
          {effectiveTab === 'schedules' && canResit && !resitForbidden && (
            <div key="schedules" className="p-6 tab-panel-in">
              {resitScheduleNoWindow ? (
                <div className="py-10 text-center flex flex-col gap-1 items-center">
                  <div className="text-sm font-semibold text-g800">No active window</div>
                  <div className="text-xs text-g500">
                    There is no active resit window in this intake.
                  </div>
                </div>
              ) : resitScheduleQuery.isError ? (
                !isNoCurrentIntakeError(resitScheduleQuery.error) && (
                  <DashboardSectionError
                    error={resitScheduleQuery.error}
                    fallbackMessage="Student details could not be loaded. Please try again."
                    onRetry={() => void resitScheduleQuery.refetch()}
                    isRetrying={resitScheduleQuery.isFetching}
                  />
                )
              ) : (
                <DashboardSchedulesPanel
                  rows={resitScheduleRows}
                  courseUnitOptions={resitCourseUnitOptions}
                  courseUnitGuid={resitUnitGuid}
                  examType={resitExamType}
                  publishStatus={resitPublishStatus}
                  onCourseUnitChange={val => {
                    setResitUnitGuid(val)
                    setExamPage(1)
                  }}
                  onExamTypeChange={val => {
                    setResitExamType(val)
                    setExamPage(1)
                  }}
                  onPublishStatusChange={val => {
                    setResitPublishStatus(val)
                    setExamPage(1)
                  }}
                  onClearFilters={() => {
                    setResitUnitGuid('')
                    setResitExamType(undefined)
                    setResitPublishStatus(undefined)
                    setExamPage(1)
                  }}
                  isLoading={resitScheduleQuery.isLoading}
                  isFetching={resitScheduleQuery.isFetching}
                  emptyTitle="No resit exams scheduled"
                  emptySubtitle="Upcoming resit exams will appear here once scheduled."
                  pagination={{
                    page: resitSchedules?.scheduledExams?.pageNumber ?? examPage,
                    pageSize: resitSchedules?.scheduledExams?.pageSize ?? 10,
                    totalCount: resitSchedules?.scheduledExams?.totalCount ?? 0,
                    onPageChange: setExamPage,
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
