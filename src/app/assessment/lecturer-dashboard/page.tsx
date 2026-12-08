'use client'

import React, { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  DashboardPageBanner,
  DashboardSchedulesPanel,
  DashboardSectionError,
  DashboardStatCard,
  ScheduleRowModel,
  useIntakeDisplayName,
} from '@/components/assessment/DashboardBlocks'
import { useLecturerDashboard } from '@/hooks/assessment/useAssessmentDashboard'
import {
  useHasAnyMenuPermission,
  useRawPagePermissions,
  useStrictMenuPermission,
} from '@/hooks/users/usePagePermissions'
import { useMenu } from '@/hooks/users/useMenu'
import { isDashboardForbiddenError } from '@/lib/api/assessment/dashboard'
import { MenuPermissions } from '@/lib/api/users/menu'

function hasLecturerGetPerm(raw: MenuPermissions | null): boolean {
  if (!raw) return false
  return Object.entries(raw).some(
    ([k, v]) =>
      v === true &&
      (k.toLowerCase() === 'get' || k.toLowerCase() === 'assessment.lecturerdashboard.get'),
  )
}

export default function LecturerDashboardPage() {
  const router = useRouter()

  const { isLoading: menuLoading } = useMenu()
  const rawPerms = useRawPagePermissions(undefined, { fallbackToFullAccess: false })
  const canViewDashboard = hasLecturerGetPerm(rawPerms)

  // Target-page permissions for redirects ("redirect to its own pages")
  const canOpenIaEvaluation = useStrictMenuPermission('/assessment/ia-evaluation', 'get')
  const canOpenCwQbank = useHasAnyMenuPermission('/assessment/cw-qbank')
  const canOpenIaReport = useStrictMenuPermission('/assessment/reports/ia-evaluation', 'get')
  const canOpenExamScheduleReport = useStrictMenuPermission('/assessment/reports/exam-schedule', 'get')
  const canOpenIaCreation = useStrictMenuPermission('/assessment/ia-creation', 'get')

  // Single filterless query showing all course-unit metrics and schedules
  const dashboardQuery = useLecturerDashboard({ enabled: canViewDashboard })
  const data = dashboardQuery.data

  const intakeName = useIntakeDisplayName(data?.academicIntakeGuid)
  const isForbidden = dashboardQuery.isError && isDashboardForbiddenError(dashboardQuery.error)

  const cwEvalPendingCount = data?.cwEvaluationPendingCount ?? 0
  const ctQuestions = data?.classTestQuestionsPending
  const cwQuestions = data?.courseworkQuestionsPending
  const ueQuestions = data?.universityExamQuestionsPending

  const nullQuestionAlerts = useMemo(() => {
    if (!data) return []
    const alerts: Array<{ key: string; message: string }> = []
    if (ctQuestions === null) {
      alerts.push({ key: 'ct-null', message: 'Could not check class test questions.' })
    }
    if (cwQuestions === null) {
      alerts.push({ key: 'cw-null', message: 'Could not check coursework questions.' })
    }
    if (ueQuestions === null) {
      alerts.push({ key: 'ue-null', message: 'Could not check university exam questions.' })
    }
    return alerts
  }, [data, ctQuestions, cwQuestions, ueQuestions])

  const hasNullList = nullQuestionAlerts.length > 0

  const pendingRowCount = useMemo(() => {
    if (!data) return undefined
    return (
      (cwEvalPendingCount > 0 ? 1 : 0) +
      (ctQuestions?.length ?? 0) +
      (cwQuestions?.length ?? 0) +
      (ueQuestions?.length ?? 0)
    )
  }, [data, cwEvalPendingCount, ctQuestions, cwQuestions, ueQuestions])

  const allZeroNothingToShow = Boolean(
    data &&
      data.cwSubmissionPendingCount === 0 &&
      data.classTestSubmissionPendingCount === 0 &&
      data.cwEvaluationPendingCount === 0 &&
      data.ueQpAwaitingVettingCount === 0 &&
      data.schedules.length === 0 &&
      Array.isArray(data.classTestQuestionsPending) &&
      Array.isArray(data.courseworkQuestionsPending) &&
      Array.isArray(data.universityExamQuestionsPending) &&
      data.classTestQuestionsPending.length === 0 &&
      data.courseworkQuestionsPending.length === 0 &&
      data.universityExamQuestionsPending.length === 0,
  )

  const SCHEDULE_PREVIEW_LIMIT = 10
  const allSchedules = useMemo(() => data?.schedules ?? [], [data?.schedules])
  const scheduleRows: ScheduleRowModel[] = useMemo(
    () =>
      allSchedules.slice(0, SCHEDULE_PREVIEW_LIMIT).map(s => ({
        scheduleGuid: s.scheduleGuid,
        examType: s.scheduleType,
        number: s.number,
        courseUnitCode: s.courseUnitCode,
        courseUnitName: s.courseUnitName,
        startDateTime: s.startDateTime,
        endDateTime: s.endDateTime,
        publishStatus: s.publishStatus,
      })),
    [allSchedules],
  )

  const isRefreshing = dashboardQuery.isFetching
  const isInitialLoading = menuLoading || (dashboardQuery.isLoading && !data)
  const isCardsLoading = isInitialLoading || isRefreshing

  function handleRefresh() {
    void dashboardQuery.refetch()
  }

  // Card 1–3 targets (Card 4 MUST stay non-clickable: lecturers do not vet)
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
  const scheduleTarget = canOpenExamScheduleReport
    ? '/assessment/reports/exam-schedule'
    : canOpenIaCreation
      ? '/assessment/ia-creation'
      : null

  return (
    <div id="page-lecturer-dashboard" className="flex flex-col gap-5">
      {/* Page Header */}
      <div className="pg-hdr !mb-0">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="pg-title mb-0">Lecturer Dashboard</h1>
            {intakeName && <span className="badge badge-blue">{intakeName}</span>}
          </div>
          <div className="pg-sub mt-1">
            My course units, pending question uploads, evaluations, and upcoming schedules
          </div>
        </div>
        {!menuLoading && canViewDashboard && !isForbidden && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-neu btn-sm"
              onClick={handleRefresh}
              disabled={isRefreshing}
            >
              <i
                className={`lni lni-reload ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isRefreshing ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>
        )}
      </div>

      {/* No Permission / 403 State (never flash while menu permissions are still loading) */}
      {!menuLoading && (!canViewDashboard || isForbidden) ? (
        <div className="card p-8 text-center !mb-0">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3 text-lg">
            <i className="lni lni-lock" aria-hidden="true" />
          </div>
          <div className="text-sm font-semibold text-g800">Access Restricted</div>
          <div className="text-xs text-g500 mt-1">
            You do not have permission to view the Lecturer Dashboard.
          </div>
        </div>
      ) : dashboardQuery.isError && !data ? (
        <DashboardPageBanner
          message={
            dashboardQuery.error instanceof Error && dashboardQuery.error.message
              ? dashboardQuery.error.message
              : "Could not load the lecturer's course units. Please try again."
          }
          onRetry={handleRefresh}
          isRetrying={isRefreshing}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {allZeroNothingToShow && (
            <div className="info-box items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-b900">
                <i className="lni lni-information text-b600 shrink-0" aria-hidden="true" />
                <span>Nothing to show for this intake.</span>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------------
              SECTION 1: OVERVIEW STAT CARDS (Card 1-3 redirect, Card 4 static)
              --------------------------------------------------------------- */}
          <section aria-labelledby="lecturer-overview-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="lecturer-overview-heading" className="text-xs font-bold uppercase tracking-wider text-g500">
                My Course Units
              </h2>
              {isRefreshing && !isInitialLoading && (
                <span className="text-[11px] text-g400">Updating…</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
              <DashboardStatCard
                title="Coursework submissions pending"
                value={(data?.cwSubmissionPendingCount ?? 0).toLocaleString()}
                hint="Students yet to submit, for courseworks that have ended"
                iconClass="lni-upload"
                accentClass="[--b700:var(--amber)] [--b400:#fbbf24]"
                iconBgClass="bg-amber-50 text-amber-700 border border-amber-100"
                isLoading={isCardsLoading}
                onClick={cwSubTarget ? () => router.push(cwSubTarget) : undefined}
                actionLabel={canOpenIaReport ? 'IA Report' : 'Evaluate'}
              />
              <DashboardStatCard
                title="Class test submissions pending"
                value={(data?.classTestSubmissionPendingCount ?? 0).toLocaleString()}
                hint="Students yet to submit, for class tests that have ended"
                iconClass="lni-pencil"
                iconBgClass="bg-blue-50 text-blue-700 border border-blue-100"
                isLoading={isCardsLoading}
                onClick={ctSubTarget ? () => router.push(ctSubTarget) : undefined}
                actionLabel={canOpenIaReport ? 'IA Report' : 'Schedules'}
              />
              <DashboardStatCard
                title="Coursework evaluation pending"
                value={(data?.cwEvaluationPendingCount ?? 0).toLocaleString()}
                hint="Submitted, not yet evaluated"
                iconClass="lni-clipboard"
                accentClass="[--b700:var(--purple)] [--b400:#a78bfa]"
                iconBgClass="bg-purple-50 text-purple-700 border border-purple-100"
                isLoading={isCardsLoading}
                onClick={cwEvalTarget ? () => router.push(cwEvalTarget) : undefined}
                actionLabel="Evaluate"
              />
              <DashboardStatCard
                title="My papers awaiting vetting"
                value={(data?.ueQpAwaitingVettingCount ?? 0).toLocaleString()}
                hint="Status only — papers awaiting vetting"
                iconClass="lni-timer"
                accentClass="[--b700:var(--green)] [--b400:#34d399]"
                iconBgClass="bg-emerald-50 text-emerald-700 border border-emerald-100"
                isLoading={isCardsLoading}
              />
            </div>
          </section>

          {/* ---------------------------------------------------------------
              SECTION 2: PENDING ACTIONS
              --------------------------------------------------------------- */}
          <section className="card !p-0 !mb-0 overflow-hidden">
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
                  <div className="text-[11px] text-g500">Coursework evaluations and pending question paper uploads</div>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {isInitialLoading ? (
                  <span className="badge badge-grey">Checking…</span>
                ) : (pendingRowCount ?? 0) > 0 ? (
                  <span className="badge badge-amber font-bold tabular-nums">
                    {pendingRowCount} pending
                  </span>
                ) : !hasNullList ? (
                  <span className="badge badge-green">All caught up</span>
                ) : null}
                {canOpenIaEvaluation && (
                  <button
                    type="button"
                    className="btn btn-neu btn-sm bg-white"
                    onClick={() => router.push('/assessment/ia-evaluation')}
                  >
                    <span>IA Evaluation</span>
                    <i className="lni lni-arrow-right" aria-hidden="true" />
                  </button>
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

            <div className="p-4 flex flex-col gap-3">
              {/* Surface any null question-pending checks with Retry; never treat null as empty */}
              {nullQuestionAlerts.map(alert => (
                <DashboardSectionError
                  key={alert.key}
                  error={null}
                  fallbackMessage={alert.message}
                  onRetry={handleRefresh}
                  isRetrying={isRefreshing}
                />
              ))}

              {isInitialLoading ? (
                <div className="py-6 text-center text-sm text-g500">
                  <span className="inline-flex items-center gap-2">
                    <i className="lni lni-spinner-arrow animate-spin" aria-hidden="true" />
                    Loading pending actions…
                  </span>
                </div>
              ) : (pendingRowCount ?? 0) === 0 && !hasNullList ? (
                <div className="py-5 px-4 rounded-xl bg-emerald-50/40 border border-emerald-200/70 flex items-center justify-center gap-2.5 text-center">
                  <span className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <i className="lni lni-checkmark text-xs" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-semibold text-g800">
                    You are all caught up. Nothing needs your action right now.
                  </span>
                </div>
              ) : (pendingRowCount ?? 0) > 0 ? (
              <ul className="divide-y divide-g100 border border-g200 rounded-xl overflow-hidden bg-white">
                {/* Coursework evaluation row */}
                {cwEvalPendingCount > 0 && (
                  <li
                    role={canOpenIaEvaluation ? 'link' : undefined}
                    tabIndex={canOpenIaEvaluation ? 0 : undefined}
                    onClick={
                      canOpenIaEvaluation
                        ? () => router.push('/assessment/ia-evaluation')
                        : undefined
                    }
                    onKeyDown={
                      canOpenIaEvaluation
                        ? e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              router.push('/assessment/ia-evaluation')
                            }
                          }
                        : undefined
                    }
                    className={`flex items-center justify-between gap-4 px-4 py-3.5 ${
                      canOpenIaEvaluation
                        ? 'cursor-pointer hover:bg-b50/50 transition-colors'
                        : ''
                    }`}
                  >
                    <span className="text-sm font-semibold text-g900">
                      Coursework evaluation
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="badge bg-purple-50 text-purple-700 border border-purple-200 font-bold tabular-nums">
                        {cwEvalPendingCount.toLocaleString()} pending
                      </span>
                      {canOpenIaEvaluation && (
                        <i className="lni lni-chevron-right text-g400 text-xs" aria-hidden="true" />
                      )}
                    </div>
                  </li>
                )}

                {/* Class test & Coursework question rows */}
                {[
                  { keyPrefix: 'ct', title: 'Class test questions', items: ctQuestions },
                  { keyPrefix: 'cw', title: 'Coursework questions', items: cwQuestions },
                ].flatMap(group =>
                  (group.items ?? []).map(item => (
                    <li
                      key={`${group.keyPrefix}-${item.courseUnitGuid}`}
                      role={canOpenCwQbank ? 'link' : undefined}
                      tabIndex={canOpenCwQbank ? 0 : undefined}
                      onClick={
                        canOpenCwQbank ? () => router.push('/assessment/cw-qbank') : undefined
                      }
                      onKeyDown={
                        canOpenCwQbank
                          ? e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                router.push('/assessment/cw-qbank')
                              }
                            }
                          : undefined
                      }
                      className={`flex items-center justify-between gap-4 px-4 py-3.5 flex-wrap ${
                        canOpenCwQbank ? 'cursor-pointer hover:bg-b50/50 transition-colors' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 flex-wrap min-w-0">
                        <span className="text-sm font-semibold text-g900">
                          {group.title}
                        </span>
                        <span className="text-sm text-g700">
                          {[item.courseUnitCode, item.courseUnitName].filter(Boolean).join(' ') || '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="badge badge-amber font-bold tabular-nums">
                          {item.uploadedCount} / {item.requiredCount}
                        </span>
                        {canOpenCwQbank && (
                          <i className="lni lni-chevron-right text-g400 text-xs" aria-hidden="true" />
                        )}
                      </div>
                    </li>
                  )),
                )}

                {/* University exam questions rows (Theory links to /assessment/cw-qbank; Practical unlinked until backend confirms upload route) */}
                {(ueQuestions ?? []).map(item => {
                  const isPractical = item.part === 1
                  const canClickRow = !isPractical && canOpenCwQbank
                  return (
                    <li
                      key={`ue-${item.courseUnitGuid}-${item.part}`}
                      role={canClickRow ? 'link' : undefined}
                      tabIndex={canClickRow ? 0 : undefined}
                      onClick={
                        canClickRow ? () => router.push('/assessment/cw-qbank') : undefined
                      }
                      onKeyDown={
                        canClickRow
                          ? e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                router.push('/assessment/cw-qbank')
                              }
                            }
                          : undefined
                      }
                      className={`flex items-center justify-between gap-4 px-4 py-3.5 flex-wrap ${
                        canClickRow ? 'cursor-pointer hover:bg-b50/50 transition-colors' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 flex-wrap min-w-0">
                        <span className="text-sm font-semibold text-g900">
                          University exam ({isPractical ? 'Practical' : 'Theory'})
                        </span>
                        <span className="text-sm text-g700">
                          {[item.courseUnitCode, item.courseUnitName].filter(Boolean).join(' ') || '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        {(item.levels ?? []).map(lvl => {
                          const met = lvl.uploadedCount >= lvl.requiredCount
                          return (
                            <span
                              key={lvl.level}
                              className={`badge ${met ? 'badge-green' : 'badge-amber'} font-bold tabular-nums`}
                            >
                              L{lvl.level} {lvl.uploadedCount}/{lvl.requiredCount}
                            </span>
                          )
                        })}
                        {canClickRow && (
                          <i className="lni lni-chevron-right text-g400 text-xs ml-1" aria-hidden="true" />
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : null}
            </div>
          </section>

          {/* ---------------------------------------------------------------
              SECTION 3: UPCOMING SCHEDULES (up to 10 items, zero filters, redirect to own page)
              --------------------------------------------------------------- */}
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
                  <h2 className="font-bold text-sm text-g900 leading-tight">Upcoming schedules</h2>
                  <div className="text-[11px] text-g500">
                    Upcoming class tests, courseworks, and university exams — click to open full schedule
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {!isInitialLoading && (
                  <span className="badge badge-grey tabular-nums">
                    {allSchedules.length.toLocaleString()}{' '}
                    {allSchedules.length === 1 ? 'schedule' : 'schedules'}
                  </span>
                )}
                {scheduleTarget && (
                  <button
                    type="button"
                    className="btn btn-neu btn-sm bg-white"
                    onClick={() => router.push(scheduleTarget)}
                  >
                    <span>{canOpenExamScheduleReport ? 'Schedule Report' : 'Assessment Scheduler'}</span>
                    <i className="lni lni-arrow-right" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 flex flex-col gap-3">
              {dashboardQuery.isError && data && (
                <DashboardSectionError
                  error={dashboardQuery.error}
                  fallbackMessage="Could not load schedules. Please try again."
                  onRetry={handleRefresh}
                  isRetrying={isRefreshing}
                />
              )}

              <DashboardSchedulesPanel
                rows={scheduleRows}
                showFilters={false}
                onRowClick={scheduleTarget ? () => router.push(scheduleTarget) : undefined}
                isLoading={isInitialLoading || dashboardQuery.isLoading}
                isFetching={dashboardQuery.isFetching}
                emptyTitle="No upcoming schedules"
                emptySubtitle="Upcoming class tests, courseworks, and university exams will appear here."
              />

              {allSchedules.length > 0 && (
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1 text-xs text-g500">
                  <span>
                    Showing {scheduleRows.length} of {allSchedules.length.toLocaleString()} upcoming schedules
                  </span>
                  {scheduleTarget && (
                    <button
                      type="button"
                      className="font-semibold text-b600 hover:underline inline-flex items-center gap-1"
                      onClick={() => router.push(scheduleTarget)}
                    >
                      <span>View all schedules</span>
                      <i className="lni lni-arrow-right text-[10px]" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
