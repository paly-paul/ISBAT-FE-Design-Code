'use client'

import React, { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  buildUniqueCourseUnitOptions,
  CourseUnitOption,
  DashboardPageBanner,
  DashboardSchedulesPanel,
  DashboardSectionError,
  DashboardStatCard,
  DashboardTabBar,
  DashboardTabItem,
  ScheduleRowModel,
  useIntakeDisplayName,
} from '@/components/assessment/DashboardBlocks'
import {
  DashboardExamType,
  DashboardPublishStatus,
  DashboardScheduleFilters,
  useLecturerDashboard,
} from '@/hooks/assessment/useAssessmentDashboard'
import {
  useHasAnyMenuPermission,
  useRawPagePermissions,
  useStrictMenuPermission,
} from '@/hooks/users/usePagePermissions'
import { useMenu } from '@/hooks/users/useMenu'
import { isDashboardForbiddenError } from '@/lib/api/assessment/dashboard'
import { MenuPermissions } from '@/lib/api/users/menu'

type LecturerTab = 'overview' | 'pending' | 'schedules'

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
  const canOpenIaEvaluation = useStrictMenuPermission('/assessment/ia-evaluation', 'get')
  const canOpenCwQbank = useHasAnyMenuPermission('/assessment/cw-qbank')

  const [activeTab, setActiveTab] = useState<LecturerTab>('overview')

  // Schedules tab filters (only filter `schedules`, never counts or pending questions)
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [examType, setExamType] = useState<DashboardExamType | undefined>(undefined)
  const [publishStatus, setPublishStatus] = useState<DashboardPublishStatus | undefined>(undefined)
  const hasScheduleFilters = Boolean(courseUnitGuid || examType !== undefined || publishStatus !== undefined)

  const scheduleFilters: DashboardScheduleFilters = useMemo(
    () => ({
      courseUnitGuid: courseUnitGuid || undefined,
      examType,
      publishStatus,
    }),
    [courseUnitGuid, examType, publishStatus],
  )

  // Unfiltered query shares cache key with dashboardQuery when no schedule filters are set
  const unfilteredQuery = useLecturerDashboard({ enabled: canViewDashboard })
  const dashboardQuery = useLecturerDashboard({
    enabled: canViewDashboard,
    filters: scheduleFilters,
  })
  const data = dashboardQuery.data ?? unfilteredQuery.data

  // Build schedule Course unit dropdown options from unfiltered `schedules`
  const unfilteredUnitOptions: CourseUnitOption[] = useMemo(
    () => buildUniqueCourseUnitOptions(unfilteredQuery.data?.schedules ?? []),
    [unfilteredQuery.data?.schedules],
  )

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

  const baseData = unfilteredQuery.data ?? data
  const allZeroNothingToShow = Boolean(
    baseData &&
      baseData.cwSubmissionPendingCount === 0 &&
      baseData.classTestSubmissionPendingCount === 0 &&
      baseData.cwEvaluationPendingCount === 0 &&
      baseData.ueQpAwaitingVettingCount === 0 &&
      baseData.schedules.length === 0 &&
      Array.isArray(baseData.classTestQuestionsPending) &&
      Array.isArray(baseData.courseworkQuestionsPending) &&
      Array.isArray(baseData.universityExamQuestionsPending) &&
      baseData.classTestQuestionsPending.length === 0 &&
      baseData.courseworkQuestionsPending.length === 0 &&
      baseData.universityExamQuestionsPending.length === 0,
  )

  const scheduleRows: ScheduleRowModel[] = useMemo(
    () =>
      (dashboardQuery.data?.schedules ?? []).map(s => ({
        scheduleGuid: s.scheduleGuid,
        examType: s.scheduleType,
        number: s.number,
        courseUnitCode: s.courseUnitCode,
        courseUnitName: s.courseUnitName,
        startDateTime: s.startDateTime,
        endDateTime: s.endDateTime,
        publishStatus: s.publishStatus,
      })),
    [dashboardQuery.data?.schedules],
  )

  const tabs: DashboardTabItem<LecturerTab>[] = useMemo(
    () => [
      { id: 'overview', label: 'Overview', icon: 'lni-dashboard' },
      { id: 'pending', label: 'Pending actions', icon: 'lni-alarm-clock', count: pendingRowCount },
      { id: 'schedules', label: 'Schedules', icon: 'lni-calendar' },
    ],
    [pendingRowCount],
  )

  const isRefreshing = dashboardQuery.isFetching || (hasScheduleFilters && unfilteredQuery.isFetching)
  const isInitialLoading = menuLoading || (dashboardQuery.isLoading && !data)
  const isCardsLoading = isInitialLoading || isRefreshing

  function handleRefresh() {
    void dashboardQuery.refetch()
    if (hasScheduleFilters) void unfilteredQuery.refetch()
  }

  return (
    <div id="page-lecturer-dashboard" className="flex flex-col gap-4">
      {/* Page Header */}
      <div className="pg-hdr">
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
        <div className="card p-8 text-center">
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
        <div className="card !p-0 !mb-0 overflow-hidden">
          <DashboardTabBar
            tabs={tabs}
            activeTab={activeTab}
            onChange={setActiveTab}
            ariaLabel="Lecturer dashboard sections"
          />

          {/* ---------------------------------------------------------------
              TAB 1: OVERVIEW (4 Count Cards)
              --------------------------------------------------------------- */}
          {activeTab === 'overview' && (
            <div key="overview" className="p-6 flex flex-col gap-5 tab-panel-in">
              {allZeroNothingToShow && (
                <div className="info-box items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm text-b900">
                    <i className="lni lni-information text-b600 shrink-0" aria-hidden="true" />
                    <span>Nothing to show for this intake.</span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-g500">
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
                />
                <DashboardStatCard
                  title="Class test submissions pending"
                  value={(data?.classTestSubmissionPendingCount ?? 0).toLocaleString()}
                  hint="Students yet to submit, for class tests that have ended"
                  iconClass="lni-pencil"
                  iconBgClass="bg-blue-50 text-blue-700 border border-blue-100"
                  isLoading={isCardsLoading}
                />
                <DashboardStatCard
                  title="Coursework evaluation pending"
                  value={(data?.cwEvaluationPendingCount ?? 0).toLocaleString()}
                  hint="Submitted, not yet evaluated"
                  iconClass="lni-clipboard"
                  accentClass="[--b700:var(--purple)] [--b400:#a78bfa]"
                  iconBgClass="bg-purple-50 text-purple-700 border border-purple-100"
                  isLoading={isCardsLoading}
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
            </div>
          )}

          {/* ---------------------------------------------------------------
              TAB 2: PENDING ACTIONS
              --------------------------------------------------------------- */}
          {activeTab === 'pending' && (
            <div key="pending" className="p-6 flex flex-col gap-5 tab-panel-in">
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
                <div className="py-10 text-center text-sm text-g500">
                  <span className="inline-flex items-center gap-2">
                    <i className="lni lni-spinner-arrow animate-spin" aria-hidden="true" />
                    Loading pending actions…
                  </span>
                </div>
              ) : (pendingRowCount ?? 0) === 0 && !hasNullList ? (
                <div className="py-10 text-center flex flex-col gap-2 items-center">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                    <i className="lni lni-checkmark-circle text-lg" aria-hidden="true" />
                  </div>
                  <div className="text-sm font-semibold text-g800">
                    You are all caught up. Nothing needs your action right now.
                  </div>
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
          )}

          {/* ---------------------------------------------------------------
              TAB 3: SCHEDULES
              --------------------------------------------------------------- */}
          {activeTab === 'schedules' && (
            <div key="schedules" className="p-6 flex flex-col gap-4 tab-panel-in">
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
                courseUnitOptions={unfilteredUnitOptions}
                courseUnitGuid={courseUnitGuid}
                examType={examType}
                publishStatus={publishStatus}
                onCourseUnitChange={setCourseUnitGuid}
                onExamTypeChange={setExamType}
                onPublishStatusChange={setPublishStatus}
                onClearFilters={() => {
                  setCourseUnitGuid('')
                  setExamType(undefined)
                  setPublishStatus(undefined)
                }}
                isLoading={isInitialLoading || dashboardQuery.isLoading}
                isFetching={dashboardQuery.isFetching}
                emptyTitle="No upcoming schedules"
                emptySubtitle="Upcoming class tests, courseworks, and university exams will appear here."
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
