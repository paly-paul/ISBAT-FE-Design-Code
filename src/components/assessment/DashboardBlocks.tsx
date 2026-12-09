'use client'

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Pagination } from '@/components/Pagination'
import { SearchSelect } from '@/components/SearchSelect'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import {
  DashboardExamType,
  DashboardPublishStatus,
  PendingLecturerItemDto,
  QuestionPendingItemDto,
  UeQuestionPendingItemDto,
} from '@/lib/api/assessment/dashboard'
import { extractApiErrorMessage } from '@/lib/errorMessages'

// ---------------------------------------------------------------------------
// Date, time, exam-type, and option helpers
// ---------------------------------------------------------------------------
interface IsoParts {
  year: number
  month: number // 1-12
  day: number
  hour: number
  minute: number
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const UPPER_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

export function parseIsoParts(isoString?: string | null): IsoParts | null {
  if (!isoString) return null
  const m = String(isoString).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/)
  if (!m) return null
  return {
    year: parseInt(m[1], 10),
    month: parseInt(m[2], 10),
    day: parseInt(m[3], 10),
    hour: m[4] ? parseInt(m[4], 10) : 0,
    minute: m[5] ? parseInt(m[5], 10) : 0,
  }
}

export function formatShortDate(isoString?: string | null): string {
  const p = parseIsoParts(isoString)
  if (!p || p.month < 1 || p.month > 12) return '—'
  return `${p.day} ${SHORT_MONTHS[p.month - 1]} ${p.year}`
}

export function getMonthTile(isoString?: string | null): { month: string; day: string } {
  const p = parseIsoParts(isoString)
  if (!p || p.month < 1 || p.month > 12) return { month: 'DATE', day: '—' }
  return { month: UPPER_MONTHS[p.month - 1], day: String(p.day) }
}

function fmt24(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function formatScheduleTimeRange(start?: string | null, end?: string | null): string {
  const p1 = parseIsoParts(start)
  if (!p1) return '—'
  const t1 = fmt24(p1.hour, p1.minute)
  const p2 = parseIsoParts(end)
  if (!p2) return t1
  const t2 = fmt24(p2.hour, p2.minute)
  const sameDay = p1.year === p2.year && p1.month === p2.month && p1.day === p2.day
  if (sameDay) return `${t1}–${t2}`
  const m1 = SHORT_MONTHS[p1.month - 1] ?? ''
  const m2 = SHORT_MONTHS[p2.month - 1] ?? ''
  return `${p1.day} ${m1} ${t1} – ${p2.day} ${m2} ${t2}`
}

/** Computes days remaining until closeDate without returning negative numbers. */
export function getWindowCountdownLabel(closeIso?: string | null): string | null {
  const p = parseIsoParts(closeIso)
  if (!p) return null
  const closeUtc = Date.UTC(p.year, p.month - 1, p.day)
  const now = new Date()
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const diffDays = Math.round((closeUtc - todayUtc) / 86_400_000)
  if (diffDays < 0) return 'Window closed'
  if (diffDays === 0) return 'Closes today'
  if (diffDays === 1) return '1 day left'
  return `${diffDays} days left`
}

export function getDashboardExamTypeBadge(
  examType: number,
  number?: number | null,
): { label: string; badgeClass: string } {
  switch (examType) {
    case 1:
      return {
        label: number != null ? `Class test ${number}` : 'Class test',
        badgeClass: 'badge-amber',
      }
    case 2:
      return {
        label: number != null ? `Coursework ${number}` : 'Coursework',
        badgeClass: 'badge-blue',
      }
    case 5:
      return {
        label: 'University exam',
        badgeClass: 'bg-purple-50 text-purple-700 border border-purple-200',
      }
    default:
      return { label: 'Exam', badgeClass: 'badge-grey' }
  }
}

export const SCHEDULE_TYPE_SELECT_OPTIONS = [
  { value: '', label: 'All Types' },
  { value: '1', label: 'Class test' },
  { value: '2', label: 'Coursework' },
  { value: '5', label: 'University exam' },
]

export const PUBLISH_STATUS_SELECT_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: '1', label: 'Published' },
  { value: '0', label: 'Not published' },
]

export interface CourseUnitOption {
  value: string
  label: string
}

/** Collects sorted unique course unit dropdown options from schedule or question items. */
export function buildUniqueCourseUnitOptions(
  items: Array<{
    courseUnitGuid?: string | null
    courseUnitCode?: string | null
    courseUnitName?: string | null
  }>,
): CourseUnitOption[] {
  const seen = new Map<string, CourseUnitOption>()
  for (const item of items) {
    const guid = item.courseUnitGuid?.trim()
    if (!guid || seen.has(guid)) continue
    const code = item.courseUnitCode?.trim() || ''
    const name = item.courseUnitName?.trim() || ''
    const label = code && name ? `${code} · ${name}` : code || name || guid
    seen.set(guid, { value: guid, label })
  }
  return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label))
}

/** Looks up the Academic Intake display name for the header badge without failing if unavailable. */
export function useIntakeDisplayName(intakeGuid?: string | null): string | null {
  const { data: intakes } = useIntakesDropdown(Boolean(intakeGuid))
  return useMemo(() => {
    if (!intakes || intakes.length === 0) return null
    const match = intakeGuid ? intakes.find(i => i.intakeGuid === intakeGuid) : undefined
    const target = match ?? intakes.find(i => i.currentIntake)
    if (!target) return null
    return target.description?.trim() || (target.intakeCode ? String(target.intakeCode) : null)
  }, [intakes, intakeGuid])
}

// ---------------------------------------------------------------------------
// Sliding tab bar matching existing ISBAT ERP `.tab-bar` tabs
// ---------------------------------------------------------------------------
export interface DashboardTabItem<T extends string> {
  id: T
  label: string
  icon: string
  count?: number
}

export function DashboardTabBar<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel,
}: {
  tabs: DashboardTabItem<T>[]
  activeTab: T
  onChange: (id: T) => void
  ariaLabel: string
}) {
  const tabRefs = useRef<Partial<Record<T, HTMLButtonElement>>>({})
  const [indicator, setIndicator] = useState({ left: 0, width: 0 })

  useLayoutEffect(() => {
    const update = () => {
      const el = tabRefs.current[activeTab]
      if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [activeTab, tabs])

  return (
    <div className="tab-bar" role="tablist" aria-label={ariaLabel}>
      {tabs.map(t => {
        const active = activeTab === t.id
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            ref={el => {
              if (el) tabRefs.current[t.id] = el
            }}
            className={`tab-btn${active ? ' active' : ''}`}
            onClick={() => onChange(t.id)}
          >
            <i className={`lni ${t.icon}`} aria-hidden="true" />
            <span>{t.label}</span>
            {t.count !== undefined && (
              <span className={`badge ${active ? 'badge-blue' : 'badge-grey'}`}>
                {t.count}
              </span>
            )}
          </button>
        )
      })}
      <span className="tab-indicator" style={{ left: indicator.left, width: indicator.width }} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Overview Stat Card & Error / Banner Feedback Blocks
// ---------------------------------------------------------------------------
export function DashboardStatCard({
  title,
  value,
  hint,
  iconClass,
  accentClass,
  iconBgClass,
  isLoading,
  onClick,
  actionLabel,
}: {
  title: string
  value: number | string
  hint: string
  iconClass: string
  accentClass?: string
  iconBgClass: string
  isLoading?: boolean
  onClick?: () => void
  actionLabel?: string
}) {
  const interactive = Boolean(onClick && !isLoading)

  return (
    <div
      role={interactive ? 'link' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={interactive ? onClick : undefined}
      onKeyDown={
        interactive
          ? e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onClick?.()
            }
          }
          : undefined
      }
      className={`stat-card ${accentClass ?? ''} h-full flex flex-col justify-between !p-5 min-h-[144px] ${interactive
        ? 'cursor-pointer hover:border-blue-300/90 hover:shadow-sm hover:-translate-y-0.5 transition-all group'
        : ''
        }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3 min-h-[40px]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-g500 leading-snug pt-0.5">
            {title}
          </div>
          <span
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconBgClass}`}
            aria-hidden="true"
          >
            <i className={`lni ${iconClass} text-base`} />
          </span>
        </div>
        <div className="text-3xl font-extrabold text-g900 mt-2 leading-none tabular-nums">
          {isLoading ? <span className="text-g300">...</span> : value}
        </div>
      </div>
      <div className="flex items-end justify-between gap-2 mt-4">
        <div className="text-[12px] text-g500 leading-snug">{hint}</div>
        {interactive && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-b600 opacity-85 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0">
            {actionLabel ?? 'Open'}
            <i className="lni lni-arrow-right text-[10px]" aria-hidden="true" />
          </span>
        )}
      </div>
    </div>
  )
}

export function DashboardPageBanner({
  message,
  onRetry,
  isRetrying,
}: {
  message: string
  onRetry?: () => void
  isRetrying?: boolean
}) {
  return (
    <div className="danger-box mb-4 items-center justify-between gap-3 flex-wrap" role="alert">
      <div className="flex items-center gap-2.5 text-sm font-medium text-red-900">
        <i className="lni lni-warning text-red-600 text-base shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          className="btn btn-neu btn-sm bg-white shrink-0"
          onClick={onRetry}
          disabled={isRetrying}
        >
          <i className="lni lni-reload" aria-hidden="true" />
          <span>{isRetrying ? 'Retrying…' : 'Retry'}</span>
        </button>
      )}
    </div>
  )
}

export function DashboardSectionError({
  error,
  fallbackMessage,
  onRetry,
  isRetrying,
  retryLabel = 'Retry',
}: {
  error: unknown
  fallbackMessage: string
  onRetry: () => void
  isRetrying?: boolean
  retryLabel?: string
}) {
  const message = extractApiErrorMessage(error, fallbackMessage)
  return (
    <div className="danger-box items-center justify-between gap-3 flex-wrap" role="alert">
      <div className="flex items-center gap-2 text-sm text-red-900">
        <i className="lni lni-warning text-red-600 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      <button
        type="button"
        className="btn btn-neu btn-sm bg-white shrink-0"
        onClick={onRetry}
        disabled={isRetrying}
      >
        <i className="lni lni-reload" aria-hidden="true" />
        <span>{isRetrying ? 'Retrying…' : retryLabel}</span>
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Shared Schedules Filter Bar & 5-Column Schedule Table
// ---------------------------------------------------------------------------
export interface ScheduleRowModel {
  scheduleGuid: string
  examType: number
  number?: number | null
  courseUnitCode: string | null
  courseUnitName: string | null
  startDateTime: string | null
  endDateTime: string | null
  publishStatus: number
}

export function DashboardSchedulesPanel({
  rows,
  courseUnitOptions = [],
  courseUnitGuid = '',
  examType,
  publishStatus,
  onCourseUnitChange,
  onExamTypeChange,
  onPublishStatusChange,
  onClearFilters,
  showFilters = true,
  onRowClick,
  isLoading,
  isFetching,
  emptyTitle,
  emptySubtitle,
  pagination,
}: {
  rows: ScheduleRowModel[]
  courseUnitOptions?: CourseUnitOption[]
  courseUnitGuid?: string
  examType?: DashboardExamType
  publishStatus?: DashboardPublishStatus
  onCourseUnitChange?: (val: string) => void
  onExamTypeChange?: (val: DashboardExamType | undefined) => void
  onPublishStatusChange?: (val: DashboardPublishStatus | undefined) => void
  onClearFilters?: () => void
  showFilters?: boolean
  onRowClick?: (row: ScheduleRowModel) => void
  isLoading: boolean
  isFetching: boolean
  emptyTitle: string
  emptySubtitle: string
  pagination?: {
    page: number
    pageSize: number
    totalCount: number
    onPageChange: (nextPage: number) => void
  }
}) {
  const hasFilters = showFilters && Boolean(courseUnitGuid || examType !== undefined || publishStatus !== undefined)
  const totalPages = pagination ? Math.max(1, Math.ceil(pagination.totalCount / pagination.pageSize)) : 1

  return (
    <div className="flex flex-col gap-4">
      {/* Filter Bar: Course unit · Type · Status */}
      {showFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div className="fg mb-0">
            <label className="lbl">Course unit</label>
            <SearchSelect
              placeholder="All"
              options={[{ value: '', label: 'All' }, ...courseUnitOptions]}
              value={courseUnitGuid}
              onChange={val => onCourseUnitChange?.(val)}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Type</label>
            <SearchSelect
              placeholder="All"
              options={SCHEDULE_TYPE_SELECT_OPTIONS}
              value={examType !== undefined ? String(examType) : ''}
              onChange={val => onExamTypeChange?.(val ? (Number(val) as DashboardExamType) : undefined)}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Status</label>
            <SearchSelect
              placeholder="All"
              options={PUBLISH_STATUS_SELECT_OPTIONS}
              value={publishStatus !== undefined ? String(publishStatus) : ''}
              onChange={val => onPublishStatusChange?.(val !== '' ? (Number(val) as DashboardPublishStatus) : undefined)}
            />
          </div>
          <div className="flex items-center gap-2">
            {hasFilters && onClearFilters && (
              <button type="button" className="btn btn-neu btn-sm" onClick={onClearFilters}>
                <i className="lni lni-close" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            )}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="py-10 text-center text-sm text-g500">
          <span className="inline-flex items-center gap-2">
            <i className="lni lni-spinner-arrow animate-spin" aria-hidden="true" />
            Loading schedules…
          </span>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-8 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center gap-1.5">
          <div className="w-10 h-10 rounded-full bg-slate-100 text-g400 flex items-center justify-center mb-1">
            <i className="lni lni-calendar text-base" aria-hidden="true" />
          </div>
          <div className="text-sm font-semibold text-g800">
            {hasFilters ? 'No schedules match your filters' : emptyTitle}
          </div>
          <div className="text-xs text-g500">
            {hasFilters ? 'Clear filters to view all upcoming schedules.' : emptySubtitle}
          </div>
          {hasFilters && onClearFilters && (
            <button type="button" className="btn btn-neu btn-sm mt-2" onClick={onClearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <ul
          className={`grid grid-cols-1 ${rows.length > 1 ? 'md:grid-cols-2' : ''} gap-3`}
          style={{ opacity: isFetching ? 0.6 : 1 }}
        >
          {rows.map((row, idx) => {
            const tile = getMonthTile(row.startDateTime)
            const typeBadge = getDashboardExamTypeBadge(row.examType, row.number)
            const isPublished = row.publishStatus === 1
            const hasUnit = Boolean(row.courseUnitCode || row.courseUnitName)
            const clickable = Boolean(onRowClick)

            return (
              <li
                key={row.scheduleGuid || idx}
                role={clickable ? 'link' : undefined}
                tabIndex={clickable ? 0 : undefined}
                onClick={clickable ? () => onRowClick?.(row) : undefined}
                onKeyDown={
                  clickable
                    ? e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onRowClick?.(row)
                      }
                    }
                    : undefined
                }
                className={`group flex items-center justify-between gap-3.5 p-3.5 rounded-xl border border-slate-200/80 bg-white transition-all ${clickable
                  ? 'cursor-pointer hover:border-blue-300 hover:bg-blue-50/20'
                  : ''
                  }`}
              >
                <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-200/80 flex flex-col items-center justify-center shrink-0">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-b700 leading-none">
                    {tile.month}
                  </span>
                  <span className="text-sm font-extrabold text-g900 leading-none mt-0.5 tabular-nums">
                    {tile.day}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-g900 truncate">
                    {hasUnit ? (
                      <>
                        {row.courseUnitCode && (
                          <span className="mr-1.5">{row.courseUnitCode}</span>
                        )}
                        {row.courseUnitName && (
                          <span className="font-normal text-g600">{row.courseUnitName}</span>
                        )}
                      </>
                    ) : (
                      <span className="text-g600">{typeBadge.label}</span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-2 flex-wrap text-[11px] text-g500">
                    <span className={`badge ${typeBadge.badgeClass} text-[10.5px]`}>
                      {typeBadge.label}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <i className="lni lni-timer text-[10px]" aria-hidden="true" />
                      {formatShortDate(row.startDateTime)} ·{' '}
                      {formatScheduleTimeRange(row.startDateTime, row.endDateTime)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${isPublished
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : 'bg-amber-50 text-amber-800 border-amber-200/80'
                      }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${isPublished ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      aria-hidden="true"
                    />
                    {isPublished ? 'Published' : 'Not published'}
                  </span>
                  {clickable && (
                    <i
                      className="lni lni-chevron-right text-g400 text-[11px] group-hover:text-b600 group-hover:translate-x-0.5 transition-transform"
                      aria-hidden="true"
                    />
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {pagination && pagination.totalCount > pagination.pageSize && (
        <div className="pt-2">
          <Pagination
            page={pagination.page}
            totalPages={totalPages}
            totalCount={pagination.totalCount}
            itemLabel="exams"
            onPageChange={pagination.onPageChange}
          />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Shared Question-Pending List Breakdown (Lecturer Dashboard & Admin Inspector)
// ---------------------------------------------------------------------------
export type PendingQuestionKind = 'classTest' | 'coursework' | 'universityExam'

interface SimpleQuestionSectionProps {
  title: string
  emptyLabel: string
  nullErrorLabel: string
  items: QuestionPendingItemDto[] | null | undefined
  onRetry: () => void
  isRetrying?: boolean
  clickable?: boolean
  onRowClick?: (item: QuestionPendingItemDto) => void
}

function SimpleQuestionPendingSection({
  title,
  emptyLabel,
  nullErrorLabel,
  items,
  onRetry,
  isRetrying,
  clickable,
  onRowClick,
}: SimpleQuestionSectionProps) {
  const isEmptyList = Array.isArray(items) && items.length === 0
  const showBody = items === null || (Array.isArray(items) && items.length > 0)

  return (
    <div className="rounded-xl border border-g200 bg-white overflow-hidden">
      <div
        className={`px-4 py-2.5 bg-slate-50 flex items-center justify-between gap-2 ${showBody ? 'border-b border-slate-200/80' : ''
          }`}
      >
        <span className="text-xs font-bold uppercase tracking-wider text-g700">{title}</span>
        {isEmptyList ? (
          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
            {emptyLabel}
          </span>
        ) : Array.isArray(items) ? (
          <span className="badge badge-grey">{items.length}</span>
        ) : null}
      </div>
      {showBody && (
        <div className="p-3">
          {items === null ? (
            <div className="warn-box items-center justify-between gap-2" role="alert">
              <span className="text-xs font-medium text-amber-900">{nullErrorLabel}</span>
              <button
                type="button"
                className="btn btn-neu btn-xs bg-white shrink-0"
                onClick={onRetry}
                disabled={isRetrying}
              >
                {isRetrying ? 'Retrying…' : 'Retry'}
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-g100">
              {(items ?? []).map(item => {
                const interactive = Boolean(clickable && onRowClick)
                return (
                  <li
                    key={item.courseUnitGuid}
                    role={interactive ? 'link' : undefined}
                    tabIndex={interactive ? 0 : undefined}
                    onClick={interactive ? () => onRowClick?.(item) : undefined}
                    onKeyDown={interactive ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRowClick?.(item) } } : undefined}
                    className={`flex items-center justify-between gap-3 px-2 py-2.5 rounded-lg ${interactive ? 'cursor-pointer hover:bg-b50/60 transition-colors' : ''
                      }`}
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-g900 mr-2">
                        {item.courseUnitCode || '—'}
                      </span>
                      <span className="text-sm text-g600">
                        {item.courseUnitName || 'Untitled Unit'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="badge badge-amber tabular-nums font-semibold">
                        {item.uploadedCount} / {item.requiredCount}
                      </span>
                      {interactive && <i className="lni lni-chevron-right text-g400 text-xs" aria-hidden="true" />}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

const UE_SECTION_LABELS: Record<number, string> = {
  1: 'Section A',
  2: 'Section B',
  3: 'Section C',
}

/** Maps a UE question section level (1/2/3) to its display label (Section A/B/C). */
export function formatUeSectionLabel(level: number): string {
  return UE_SECTION_LABELS[level] ?? `Section ${level}`
}

export function PendingQuestionsBreakdown({
  classTestQuestionsPending,
  courseworkQuestionsPending,
  universityExamQuestionsPending,
  visibleType,
  onRetry,
  isRetrying,
  canOpenClassTest,
  canOpenCoursework,
  canOpenUeRow,
  onOpenClassTest,
  onOpenCoursework,
  onOpenUeRow,
}: {
  classTestQuestionsPending: QuestionPendingItemDto[] | null | undefined
  courseworkQuestionsPending: QuestionPendingItemDto[] | null | undefined
  universityExamQuestionsPending: UeQuestionPendingItemDto[] | null | undefined
  visibleType?: DashboardExamType
  onRetry: () => void
  isRetrying?: boolean
  canOpenClassTest?: boolean
  canOpenCoursework?: boolean
  canOpenUeRow?: (item: UeQuestionPendingItemDto) => boolean
  onOpenClassTest?: (item: QuestionPendingItemDto) => void
  onOpenCoursework?: (item: QuestionPendingItemDto) => void
  onOpenUeRow?: (item: UeQuestionPendingItemDto) => void
}) {
  const showCt = visibleType === undefined || visibleType === 1
  const showCw = visibleType === undefined || visibleType === 2
  const showUe = visibleType === undefined || visibleType === 5

  return (
    <div className="flex flex-col gap-4">
      {showCt && (
        <SimpleQuestionPendingSection
          title="Class test questions pending"
          emptyLabel="Nothing pending"
          nullErrorLabel="Could not check class test questions"
          items={classTestQuestionsPending}
          onRetry={onRetry}
          isRetrying={isRetrying}
          clickable={canOpenClassTest}
          onRowClick={onOpenClassTest}
        />
      )}

      {showCw && (
        <SimpleQuestionPendingSection
          title="Coursework questions pending"
          emptyLabel="Nothing pending"
          nullErrorLabel="Could not check coursework questions"
          items={courseworkQuestionsPending}
          onRetry={onRetry}
          isRetrying={isRetrying}
          clickable={canOpenCoursework}
          onRowClick={onOpenCoursework}
        />
      )}

      {showUe && (() => {
        const isUeEmpty = Array.isArray(universityExamQuestionsPending) && universityExamQuestionsPending.length === 0
        const showUeBody =
          universityExamQuestionsPending === null ||
          (Array.isArray(universityExamQuestionsPending) && universityExamQuestionsPending.length > 0)
        return (
          <div className="rounded-xl border border-g200 bg-white overflow-hidden">
            <div
              className={`px-4 py-2.5 bg-slate-50 flex items-center justify-between gap-2 ${showUeBody ? 'border-b border-slate-200/80' : ''
                }`}
            >
              <span className="text-xs font-bold uppercase tracking-wider text-g700">
                University exam questions pending
              </span>
              {isUeEmpty ? (
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
                  Nothing pending
                </span>
              ) : Array.isArray(universityExamQuestionsPending) ? (
                <span className="badge badge-grey">{universityExamQuestionsPending.length}</span>
              ) : null}
            </div>
            {showUeBody && (
              <div className="p-3">
                {universityExamQuestionsPending === null ? (
                  <div className="warn-box items-center justify-between gap-2" role="alert">
                    <span className="text-xs font-medium text-amber-900">
                      Could not check university exam questions
                    </span>
                    <button
                      type="button"
                      className="btn btn-neu btn-xs bg-white shrink-0"
                      onClick={onRetry}
                      disabled={isRetrying}
                    >
                      {isRetrying ? 'Retrying…' : 'Retry'}
                    </button>
                  </div>
                ) : (
                  <ul className="divide-y divide-g100">
                    {(universityExamQuestionsPending ?? []).map(item => {
                      const partLabel = item.part === 1 ? 'Practical' : 'Theory'
                      const interactive = Boolean(canOpenUeRow?.(item) && onOpenUeRow)
                      return (
                        <li
                          key={`${item.courseUnitGuid}-${item.part}`}
                          role={interactive ? 'link' : undefined}
                          tabIndex={interactive ? 0 : undefined}
                          onClick={interactive ? () => onOpenUeRow?.(item) : undefined}
                          onKeyDown={interactive ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenUeRow?.(item) } } : undefined}
                          className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-2 py-2.5 rounded-lg ${interactive ? 'cursor-pointer hover:bg-b50/60 transition-colors' : ''
                            }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="font-semibold text-sm text-g900 shrink-0">
                              {item.courseUnitCode || '—'}
                            </span>
                            <span
                              className="text-sm text-g600 truncate"
                              title={item.courseUnitName || 'Untitled Unit'}
                            >
                              {item.courseUnitName || 'Untitled Unit'}
                            </span>
                            <span className={`badge ${item.part === 1 ? 'badge-cyan' : 'badge-blue'} !px-2 !py-0.5 text-[11px] shrink-0`}>
                              {partLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 flex-nowrap shrink-0">
                            {(item.levels ?? []).map(lvl => {
                              const met = lvl.uploadedCount >= lvl.requiredCount
                              return (
                                <span
                                  key={lvl.level}
                                  className={`badge ${met ? 'badge-green' : 'badge-amber'} !px-2 !py-0.5 text-[11px] whitespace-nowrap tabular-nums font-semibold`}
                                >
                                  {formatUeSectionLabel(lvl.level)} {lvl.uploadedCount}/{lvl.requiredCount}
                                </span>
                              )
                            })}
                            {interactive && <i className="lni lni-chevron-right text-g400 text-xs ml-1" aria-hidden="true" />}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        )
      })()}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Combined Paginated Pending Lecturers Panel (Assessment Dashboard)
// ---------------------------------------------------------------------------
function getQuotaBadgeClass(uploadedCount: number, requiredCount: number): string {
  return uploadedCount >= requiredCount ? 'badge-green' : 'badge-amber'
}

function getLecturerInitials(name?: string | null): string {
  const cleaned = (name ?? '')
    .trim()
    .replace(/^(DR\.?|PROF\.?|MR\.?|MRS\.?|MS\.?)\s+/i, '')
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export interface PendingLecturersPanelProps {
  items: PendingLecturerItemDto[]
  totalCount: number
  pendingUnitCount: number
  page: number
  pageSize: number
  isLoading: boolean
  isFetching: boolean
  isError: boolean
  error: unknown
  suppressError?: boolean
  onPageChange: (page: number) => void
  onRetry: () => void
}

/** Renders the paginated, expandable lecturer pending work panel. */
export function PendingLecturersPanel({
  items,
  totalCount,
  pendingUnitCount,
  page,
  pageSize,
  isLoading,
  isFetching,
  isError,
  error,
  suppressError = false,
  onPageChange,
  onRetry,
}: PendingLecturersPanelProps) {
  // Open/closed accordion state stays purely client-side per lecturerGuid.
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({})

  function toggleLecturer(lecturerGuid: string) {
    setExpandedMap(prev => ({ ...prev, [lecturerGuid]: !prev[lecturerGuid] }))
  }

  const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(totalCount / pageSize)) : 1

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2">
      {/* Content Body */}
      {isError ? (
        !suppressError && (
          <DashboardSectionError
            error={error}
            fallbackMessage="Could not check the questions. Please try again."
            retryLabel="Try again"
            onRetry={onRetry}
            isRetrying={isFetching}
          />
        )
      ) : isLoading ? (
        <div className="flex-1 py-7 flex items-center justify-center text-center text-sm text-g500">
          <span className="inline-flex items-center gap-2">
            <i className="lni lni-spinner-arrow animate-spin" aria-hidden="true" />
            Loading pending lecturers…
          </span>
        </div>
      ) : items.length === 0 ? (
        <div className="py-3.5 px-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2 flex-wrap">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900">
            <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <i className="lni lni-checkmark text-xs" aria-hidden="true" />
            </span>
            All lecturers: Nothing pending
          </span>
          <span className="badge badge-green">Nothing pending</span>
        </div>
      ) : (
        <>
          <div className="shrink-0 flex items-center gap-2 px-0.5 text-xs font-medium text-g600 tabular-nums">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
            <span>
              {totalCount.toLocaleString()} {totalCount === 1 ? 'lecturer' : 'lecturers'} still to upload questions ·{' '}
              {pendingUnitCount.toLocaleString()} {pendingUnitCount === 1 ? 'course unit' : 'course units'}
            </span>
          </div>

          <div className="flex-1 min-h-0 max-h-[300px] lg:max-h-none rounded-xl border border-slate-200/90 bg-white overflow-y-auto divide-y divide-slate-100 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/80 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400 [&::-webkit-scrollbar-track]:bg-transparent">
            {items.map(lec => {
              const isOpen = Boolean(expandedMap[lec.lecturerGuid])
              const units = lec.units ?? []
              return (
                <div key={lec.lecturerGuid} className="bg-white">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleLecturer(lec.lecturerGuid)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                      isOpen
                        ? 'bg-b50/50 border-l-2 border-l-b600'
                        : 'bg-white hover:bg-slate-50/90'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 border transition-colors ${
                          isOpen
                            ? 'bg-b600 text-white border-b600'
                            : 'bg-purple-50 text-purple-700 border-purple-200/80'
                        }`}
                      >
                        {getLecturerInitials(lec.lecturerName)}
                      </span>
                      <span className="text-[13px] font-semibold text-g900 truncate leading-snug">
                        {lec.lecturerName?.trim() || 'Unnamed Lecturer'}
                      </span>
                    </span>

                    <span className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${
                          isOpen
                            ? 'bg-white text-b700 border-b200'
                            : 'bg-slate-100/90 text-g700 border-slate-200/80'
                        }`}
                      >
                        {units.length} {units.length === 1 ? 'unit' : 'units'}
                      </span>
                      <i
                        className={`lni lni-chevron-right text-[11px] transition-transform duration-150 ${
                          isOpen ? 'rotate-90 text-b600' : 'text-g400'
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {isOpen && units.length > 0 && (
                    <ol className="border-t border-slate-100 bg-slate-50/45 divide-y divide-slate-100">
                      {units.map((unit, unitIndex) => {
                        const simpleChips = [
                          unit.classTest ? { key: 'ct', label: 'Class test', data: unit.classTest } : null,
                          unit.coursework ? { key: 'cw', label: 'Coursework', data: unit.coursework } : null,
                        ].filter((x): x is { key: string; label: string; data: { uploadedCount: number; requiredCount: number } } => Boolean(x))

                        const ueParts = unit.universityExam ?? []

                        return (
                          <li
                            key={`${lec.lecturerGuid}-${unit.courseUnitGuid}-${unitIndex}`}
                            className="flex items-start gap-2.5 px-3.5 py-2.5 hover:bg-white/80 transition-colors"
                          >
                            <span className="w-7 flex justify-center pt-0.5 shrink-0" aria-hidden="true">
                              <span className="w-5 h-5 rounded-full bg-white border border-slate-200/90 text-[10px] font-bold text-g600 flex items-center justify-center tabular-nums">
                                {unitIndex + 1}
                              </span>
                            </span>

                            <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-[11px] text-g800 bg-white border border-slate-200/90 px-1.5 py-0.5 rounded shrink-0 tabular-nums">
                                  {unit.courseUnitCode || '—'}
                                </span>
                                <span
                                  className="text-xs font-medium text-g700 truncate"
                                  title={unit.courseUnitName || 'Untitled Unit'}
                                >
                                  {unit.courseUnitName || 'Untitled Unit'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-start gap-1.5">
                                {simpleChips.map(chip => (
                                  <span
                                    key={chip.key}
                                    className={`badge ${getQuotaBadgeClass(chip.data.uploadedCount, chip.data.requiredCount)} !px-2 !py-0.5 text-[11px] leading-tight whitespace-nowrap tabular-nums font-semibold`}
                                  >
                                    {chip.label} {chip.data.uploadedCount}/{chip.data.requiredCount}
                                  </span>
                                ))}

                                {ueParts.map(ue => {
                                  const partLabel = ue.part === 1 ? 'Practical' : 'Theory'
                                  return (
                                    <span
                                      key={`${unit.courseUnitGuid}-part-${ue.part}`}
                                      className="inline-flex flex-wrap items-center gap-1"
                                    >
                                      <span
                                        className={`badge ${ue.part === 1 ? 'badge-cyan' : 'badge-blue'} !px-2 !py-0.5 text-[11px] leading-tight shrink-0`}
                                      >
                                        {partLabel}
                                      </span>
                                      {(ue.levels ?? []).map(lvl => (
                                        <span
                                          key={lvl.level}
                                          className={`badge ${getQuotaBadgeClass(lvl.uploadedCount, lvl.requiredCount)} !px-2 !py-0.5 text-[11px] leading-tight whitespace-nowrap tabular-nums font-semibold`}
                                        >
                                          {formatUeSectionLabel(lvl.level)} {lvl.uploadedCount}/{lvl.requiredCount}
                                        </span>
                                      ))}
                                    </span>
                                  )
                                })}
                              </div>
                            </div>
                          </li>
                        )
                      })}
                    </ol>
                  )}
                </div>
              )
            })}
          </div>

          {totalCount > pageSize && (
            <div className="shrink-0 pt-2 border-t border-slate-100 [&>*]:!mt-0 [&>*]:flex-wrap [&>*]:gap-2">
              <Pagination
                page={page}
                totalPages={totalPages}
                totalCount={totalCount}
                itemLabel="lecturers"
                onPageChange={onPageChange}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}
