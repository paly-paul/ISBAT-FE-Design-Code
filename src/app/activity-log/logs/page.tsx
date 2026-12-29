'use client'
import { useState } from 'react'
import { FilterPanel } from '@/components/FilterPanel'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import DatePicker from '@/components/DatePicker'
import { useAuditSources, useAuditLogs } from '@/hooks/audit/useAudit'
import { useEmployeeDropdown } from '@/hooks/employee/useEmployees'
import { extractApiErrorMessage } from '@/lib/errorMessages'

const MAX_CONSOLIDATED_RANGE_DAYS = 90

const DELETE_VERBS = new Set([
  'delete', 'deleted', 'remove', 'removed', 'cancel', 'cancelled', 'canceled',
  'reject', 'rejected', 'revoke', 'revoked', 'terminate', 'terminated',
  'deactivate', 'deactivated', 'withdraw', 'withdrawn', 'void', 'voided',
  'archive', 'archived',
])
const CREATE_VERBS = new Set([
  'create', 'created', 'add', 'added', 'insert', 'inserted', 'register', 'registered',
  'issue', 'issued', 'approve', 'approved', 'activate', 'activated', 'restore', 'restored',
  'rejoin', 'rejoined', 'submit', 'submitted', 'upload', 'uploaded', 'import', 'imported',
  'generate', 'generated', 'publish', 'published', 'admit', 'admitted', 'grant', 'granted',
  'assign', 'assigned', 'record', 'recorded',
])
const UPDATE_VERBS = new Set([
  'update', 'updated', 'edit', 'edited', 'modify', 'modified', 'change', 'changed',
  'patch', 'patched', 'reschedule', 'rescheduled', 'transfer', 'transferred',
  'toggle', 'toggled', 'reset', 'verify', 'verified', 'lock', 'locked',
  'unlock', 'unlocked', 'set', 'rectify', 'rectified', 'moderate', 'moderated',
])

type AuditActionVariant = 'create' | 'update' | 'delete' | 'default'

function getAuditActionVariant(action: string | null | undefined): AuditActionVariant {
  if (!action) return 'default'
  const tokens = action
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

  for (const token of tokens) {
    if (DELETE_VERBS.has(token)) return 'delete'
    if (CREATE_VERBS.has(token)) return 'create'
    if (UPDATE_VERBS.has(token)) return 'update'
  }
  return 'default'
}

// ── Helpers ────────────────────────────────────────────────────────────────────

// Backend audit timestamps are UTC without a trailing `Z` (get-audit-log.md);
// parse as UTC so local time (EAT = UTC+3) renders accurately.
function formatTimestamp(iso: string) {
  if (!iso) return '—'
  const utcIso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`
  const d = new Date(utcIso)
  if (Number.isNaN(d.getTime())) return iso
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const pad = (n: number) => String(n).padStart(2, '0')
  let h = d.getHours()
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12; h = h ? h : 12
  return `${pad(d.getDate())} ${months[d.getMonth()]} ${d.getFullYear()}, ${h}:${pad(d.getMinutes())}${ampm}`
}

function parseYmdParts(ymd: string): [number, number, number] | null {
  const parts = ymd.split('-').map(Number)
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return null
  return [parts[0], parts[1], parts[2]]
}

function getDayStartISO(dateStr: string): string | undefined {
  const parsed = parseYmdParts(dateStr)
  if (!parsed) return undefined
  const [y, m, d] = parsed
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString()
}

function getNextDayISO(dateStr: string): string | undefined {
  const parsed = parseYmdParts(dateStr)
  if (!parsed) return undefined
  const [y, m, d] = parsed
  return new Date(y, m - 1, d + 1, 0, 0, 0, 0).toISOString()
}

function getRangeDays(fromStr: string, toStr: string): number {
  const a = parseYmdParts(fromStr)
  const b = parseYmdParts(toStr)
  if (!a || !b) return 0
  const start = Date.UTC(a[0], a[1] - 1, a[2])
  const end = Date.UTC(b[0], b[1] - 1, b[2])
  return Math.round((end - start) / 86_400_000) + 1
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function ActivityLogPage() {
  // Master data
  const { data: sources = [], isLoading: sourcesLoading, isError: sourcesError, error: sourcesErrObj } = useAuditSources()
  const { data: employeesData, isLoading: employeesLoading, isError: employeesError, error: employeesErrObj } = useEmployeeDropdown()

  // Build filter options
  const entityOptions = [
    { value: '', label: '— All Entities —' },
    ...sources.flatMap(src => 
      src.pages.map(page => ({
        // We pack auditPath + entityType into the value so we can split it on apply
        value: `${src.auditPath}|${page}`,
        label: `${src.name} — ${page}`
      }))
    ).sort((a, b) => a.label.localeCompare(b.label))
  ]

  const userOptions = [
    { value: '', label: '— All Users —' },
    ...(employeesData?.map(e => ({
      value: e.employeeGuid,
      label: e.displayName
    })) ?? [])
  ]

  // ── Pending filter state (doesn't trigger search yet) ────────
  const [selectedEntityVal, setSelectedEntityVal] = useState('')
  const [selectedUserGuid,  setSelectedUserGuid]  = useState('')
  const [fromDate,          setFromDate]          = useState('')
  const [toDate,            setToDate]            = useState('')
  const [resetKey,          setResetKey]          = useState(0)

  // ── Active filter state (passed to React Query) ──────────────
  const [filtersOpen, setFiltersOpen] = useState(true)
  const [appliedChips, setAppliedChips] = useState<{ label: string; value: string }[]>([])
  const [showValidation, setShowValidation] = useState(false)
  const [activeFilters, setActiveFilters] = useState<{
    userGuid?: string
    from?: string
    to?: string
    entityType?: string
    auditPath?: string
    ready: boolean
  }>({ ready: false })

  const hasAnyPendingFilter = !!(selectedEntityVal || selectedUserGuid || fromDate || toDate)

  // Validation
  const hasUser = !!selectedUserGuid
  const hasEntity = !!selectedEntityVal
  const hasBothDates = !!(fromDate && toDate)
  const isInvertedDates = !!(fromDate && toDate && fromDate > toDate)
  const exceedsMaxRange = hasUser && hasBothDates && !isInvertedDates && getRangeDays(fromDate, toDate) > MAX_CONSOLIDATED_RANGE_DAYS

  // Validation Rules:
  // 1. If User is selected, Dates are always mandatory and max range is 90 days.
  // 2. If NO Entity is selected, it forces an 'All' (consolidated) search.
  //    The backend requires User + Dates for a consolidated search.
  const isDateRangeValid = !isInvertedDates && !exceedsMaxRange
  const isValid = isDateRangeValid && (
    hasEntity
      ? (hasUser ? hasBothDates : true) // Entity selected: Date only mandatory if User is also selected
      : (hasUser && hasBothDates)       // No Entity selected: User AND Date are both mandatory
  )

  function applyFilters() {
    if (!isValid) {
      setShowValidation(true)
      return
    }
    setShowValidation(false)

    let auditPath = ''
    let entityType = ''
    if (selectedEntityVal) {
      const parts = selectedEntityVal.split('|')
      auditPath = parts[0]
      entityType = parts[1]
    }

    setActiveFilters({
      userGuid: selectedUserGuid || undefined,
      from: fromDate ? getDayStartISO(fromDate) : undefined,
      to: toDate ? getNextDayISO(toDate) : undefined,
      entityType: entityType || undefined,
      auditPath: auditPath || undefined,
      ready: true
    })

    const nextChips: { label: string; value: string }[] = []
    if (selectedUserGuid) {
      const emp = userOptions.find(u => u.value === selectedUserGuid)
      nextChips.push({ label: 'Employee', value: emp?.label ?? selectedUserGuid })
    }
    if (selectedEntityVal) {
      const ent = entityOptions.find(e => e.value === selectedEntityVal)
      nextChips.push({ label: 'Module Entity', value: ent?.label ?? selectedEntityVal })
    }
    if (fromDate) nextChips.push({ label: 'From', value: fromDate })
    if (toDate) nextChips.push({ label: 'To', value: toDate })
    setAppliedChips(nextChips)
    setFiltersOpen(false)
  }

  function clearFilters() {
    setShowValidation(false)
    setSelectedEntityVal('')
    setSelectedUserGuid('')
    setFromDate('')
    setToDate('')
    setResetKey(k => k + 1)
    setAppliedChips([])
    setActiveFilters({ ready: false })
  }

  // ── Data Fetching ───────────────────────────────────────────────────────────
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    isLoading,
    isError,
    error,
    refetch,
  } = useAuditLogs(activeFilters, activeFilters.ready)

  const rows = data?.pages.flatMap(p => p.items) ?? []
  const isInitialLoad = isLoading && activeFilters.ready
  const isInitialError = isError && rows.length === 0 && activeFilters.ready

  return (
    <div id="page-activity-log">

      <style>{`
        .al-action {
          display: inline-flex;
          align-items: center;
          padding: 2px 8px;
          border-radius: 4px;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.6px;
          white-space: nowrap;
          border: 1px solid transparent;
        }
        .al-action--create {
          background: var(--green-bg);
          color: #065f46;
          border-color: var(--green-bd);
        }
        .al-action--update {
          background: var(--amber-bg);
          color: #92400e;
          border-color: var(--amber-bd);
        }
        .al-action--delete {
          background: var(--red-bg);
          color: #991b1b;
          border-color: var(--red-bd);
        }
        .al-action--default {
          background: #e0f2fe;
          color: #0369a1;
          border-color: #bae6fd;
        }
      `}</style>

      {/* ── Page Header ── */}
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Audit Log</h1>
          <p className="text-sm text-g500 mt-0.5">
            Track all system events and record changes across modules
          </p>
        </div>
      </div>

      {/* ── Filters (Report-style collapsible overlay) ── */}
      <FilterPanel
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={activeFilters.ready ? appliedChips.length : 0}
        leading={
          activeFilters.ready && appliedChips.length > 0 ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-g500" style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}>Showing</span>
              <div className="rpt-recap" style={{ flex: 1 }}>
                {appliedChips.map(c => (
                  <span key={c.label} className="rpt-chip">
                    <span className="rpt-chip-lbl">{c.label}</span>{c.value}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <span className="text-g400" style={{ fontSize: 'var(--fs-sm)' }}>
              Choose an Employee or Module Entity in Filters, then Apply Filters
            </span>
          )
        }
        footer={
          <>
            {hasAnyPendingFilter && (
              <button type="button" className="btn btn-neu btn-sm" onClick={clearFilters}>
                <i className="lni lni-close" />
                Clear Filters
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={applyFilters}
              disabled={isInitialLoad || (!hasEntity && !hasUser)}
            >
              <i className={`lni ${isInitialLoad ? 'lni-reload lni-spin' : 'lni-search-alt'}`} />
              {isInitialLoad ? 'Searching…' : 'Apply Filters'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

          {/* User */}
          <div className="fg mb-0">
            <label className="lbl">Employee (User)</label>
            <SearchSelect
              placeholder={employeesLoading ? 'Loading employees…' : '— All Users —'}
              value={selectedUserGuid}
              onChange={setSelectedUserGuid}
              options={userOptions}
              isLoading={employeesLoading}
            />
          </div>

          {/* Entity */}
          <div className="fg mb-0">
            <label className="lbl">Module Entity</label>
            <SearchSelect
              placeholder={sourcesLoading ? 'Loading entities…' : '— All Entities —'}
              value={selectedEntityVal}
              onChange={setSelectedEntityVal}
              options={entityOptions}
              isLoading={sourcesLoading}
            />
          </div>

          {/* From Date */}
          <div className="fg mb-0">
            <label className="lbl">From Date {hasUser && <span className="text-red-500">*</span>}</label>
            <DatePicker
              value={fromDate}
              resetKey={resetKey}
              onChange={setFromDate}
              placeholder="dd/mm/yyyy"
              maxYmd={toDate || undefined}
              rangeMessage="From Date cannot be after To Date."
            />
          </div>

          {/* To Date */}
          <div className="fg mb-0">
            <label className="lbl">To Date {hasUser && <span className="text-red-500">*</span>}</label>
            <DatePicker
              value={toDate}
              resetKey={resetKey}
              onChange={setToDate}
              placeholder="dd/mm/yyyy"
              minYmd={fromDate || undefined}
              rangeMessage="To Date cannot be before From Date."
            />
          </div>

        </div>

        {(sourcesError || employeesError) && (
          <div className="mt-3 text-xs text-red-600 flex items-center gap-1.5">
            <i className="lni lni-warning" />
            <span>
              {extractApiErrorMessage(
                sourcesError ? sourcesErrObj : employeesErrObj,
                'Could not load audit filter options.',
              )}
            </span>
          </div>
        )}

        {showValidation && hasUser && !hasBothDates && (
          <div className="mt-3 text-xs text-red-600 flex items-center gap-1.5" role="alert">
            <i className="lni lni-warning" />
            Please select both From Date and To Date when filtering by an Employee.
          </div>
        )}

        {isInvertedDates && (
          <div className="mt-3 text-xs text-red-600 flex items-center gap-1.5">
            <i className="lni lni-warning" />
            To Date cannot be earlier than From Date.
          </div>
        )}

        {exceedsMaxRange && (
          <div className="mt-3 text-xs text-red-600 flex items-center gap-1.5">
            <i className="lni lni-warning" />
            Employee audit log searches cannot exceed {MAX_CONSOLIDATED_RANGE_DAYS} days.
          </div>
        )}
      </FilterPanel>

      {/* ── Table Card ── */}
      {activeFilters.ready && (
        <div className="card">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <div>
              <h2 className="text-base font-semibold text-g800">Audit Results</h2>
              <p className="text-xs text-g400 mt-0.5">
                {isInitialLoad ? 'Fetching audit records…' : 'Showing retrieved records'}
              </p>
            </div>
          </div>

          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ minWidth: 160 }}>Timestamp</th>
                  <th>User</th>
                  <th>Module</th>
                  <th>Entity</th>
                  <th>Action</th>
                  <th style={{ minWidth: 200 }}>Summary</th>
                  <th>Changes</th>
                  <th>IP Address</th>
                </tr>
              </thead>
              <tbody>
                {isInitialLoad
                  ? <TableLoadingState colSpan={8} />
                  : isInitialError
                    ? (
                      <tr>
                        <td colSpan={8} className="text-center py-8 px-4">
                          <div className="inline-flex flex-col items-center gap-2 max-w-lg mx-auto">
                            <div className="text-sm font-medium text-red-600 flex items-center gap-1.5">
                              <i className="lni lni-warning" />
                              <span>{extractApiErrorMessage(error, 'Could not load audit records. Please try again.')}</span>
                            </div>
                            <button type="button" className="btn btn-neu btn-sm" onClick={() => void refetch()}>
                              <i className="lni lni-reload" /> Retry
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                    : rows.length === 0
                      ? <EmptyState
                          colSpan={8}
                          hasFilters={true}
                          onClearFilters={clearFilters}
                          subtitle="No audit records match the selected filters."
                        />
                      : null}
                {rows.map(row => (
                  <tr key={row.cursor}>
                    <td className="font-mono text-xs text-g700 whitespace-nowrap">
                      {formatTimestamp(row.timestamp)}
                    </td>
                    <td>
                      <div className="font-medium text-g900 leading-tight">{row.userName || 'Unknown'}</div>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="text-g800 font-medium">{row.module}</span>
                    </td>
                    <td className="whitespace-nowrap text-g700">{row.entityType}</td>
                    <td>
                      {row.action ? (
                        <span className={`al-action al-action--${getAuditActionVariant(row.action)}`}>
                          {row.action}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="text-g700 text-xs">
                      {row.summary}
                    </td>
                    <td className="text-g600 text-xs font-mono max-w-xs truncate" title={row.changes || ''}>
                      {row.changes || '—'}
                    </td>
                    <td className="font-mono text-xs text-g600 whitespace-nowrap">
                      {row.ipAddress || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>

          {/* Load More Pagination */}
          {!isInitialLoad && isFetchNextPageError && (
            <div className="mt-4 flex items-center justify-center gap-3">
              <span className="text-xs text-red-600">
                {extractApiErrorMessage(error, 'Failed to load more audit records.')}
              </span>
              <button
                className="btn btn-neu btn-sm"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
              >
                <i className="lni lni-reload" /> Retry
              </button>
            </div>
          )}

          {!isInitialLoad && !isFetchNextPageError && hasNextPage && (
            <div className="mt-4 flex justify-center">
              <button 
                className="btn btn-neu btn-sm" 
                onClick={() => fetchNextPage()} 
                disabled={isFetchingNextPage}
              >
                {isFetchingNextPage ? (
                  <><i className="lni lni-reload lni-spin" /> Loading more...</>
                ) : (
                  <><i className="lni lni-chevron-down" /> Load More Records</>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Initial empty state prompt ── */}
      {!activeFilters.ready && (
        <div className="card">
          <div className="flex flex-col items-center justify-center py-14 gap-3 text-center">
            <div style={{
              width: 56, height: 56, borderRadius: 14,
              background: '#eff6ff',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <i className="lni lni-list" style={{ fontSize: 26, color: '#2E6BE6' }} />
            </div>
            <div className="text-sm font-semibold text-g700 mt-1">Select Filters to View Audit Log</div>
            <div className="text-xs text-g400 max-w-sm">
              Use the filters above to search audit logs. Note that filtering by an Employee requires a date range.
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
