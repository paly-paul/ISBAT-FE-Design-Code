'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { IntakeFormModal } from '@/components/modals/academic/IntakeFormModal'
import { ViewIntakeModal } from '@/components/modals/academic/ViewIntakeModal'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { FilterTh } from '@/components/FilterTh'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useIntakesPaged, useIntakeFinancialYears, useCreateIntake, useUpdateIntake, useDeleteIntake, useCurrentAcademicIntake, useCurrentAdmissionIntake, useIntake, Intake } from '@/hooks/academic/useIntakes'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useRecordPopups } from '@/hooks/useRecordPopups'
import { formatDate } from '@/lib/date'
import { optionsLoadError, readableError } from '@/lib/loadError'

const PAGE_SIZE = 10
// Don't hit the search endpoint (or open the results dropdown) until the
// user's typed at least this many characters.
const MIN_SEARCH_CHARS = 2

// Convert the backend year into the display format used on the page.
function formatFinancialYear(startYear: number): string {
  return `${startYear}–${String(startYear + 1).slice(-2)}`
}

// Read the real intake code from the API instead of deriving it by hand.
// function deriveIntakeCode(intake: Intake): string {
//   return `${intake.financialYear}${intake.intakes}`
// }
function displayIntakeCode(intake: Intake): string {
  return String(intake.intakeCode)
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const canCreate = Boolean(permissions.add || permissions.create)
  const canEdit = Boolean(permissions.edit || permissions.update)
  const canDelete = Boolean(permissions.delete)
  const canView = Boolean(permissions.get || permissions.view)
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [filters, setFilters] = useState<Record<string, string[]>>({})
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [editingIntakeGuid, setEditingIntakeGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Intake | null>(null)
  // Real server-side pagination (2026-09-09) — only PAGE_SIZE rows are ever
  // requested for the page on screen (see useIntakesPaged), not the whole
  // table in one 1000-row shot.
  const [page, setPage] = useState(1)

  function nav(id: string) { router.push('/academic/' + id) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function confirmDeleteIntake() {
    if (!deleteTarget) return
    deleteIntake.mutate(deleteTarget.intakeGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Intake deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete intake', 'error'),
    })
  }

  useEffect(() => {
    function closeFilter(e: MouseEvent) {
      const target = e.target as HTMLElement
      if (!target.closest('th')) setOpenFilter(null)
    }
    document.addEventListener('click', closeFilter)
    return () => document.removeEventListener('click', closeFilter)
  }, [])

  // The old table shape is kept as a reference to the earlier mock version.
  // const rows = [
  //   { code: '20261', desc: 'Spring 2026', finYear: '2025–26', semStart: '01 Feb 2026', term1End: '30 Mar 2026', term2End: '31 May 2026', grievEnd: '10 Jun 2026', reentry: '15 Jun 2026', academic: 'Current', admission: '—', rowClass: 'selected-row', editBtn: true },
  //   { code: '20262', desc: 'Fall 2026',   finYear: '2026–27', semStart: '01 Aug 2026', term1End: '30 Sep 2026', term2End: '30 Nov 2026', grievEnd: '10 Dec 2026', reentry: '15 Dec 2026', academic: '—',       admission: 'Current', rowClass: '', editBtn: true },
  //   { code: '20253', desc: 'Autumn 2025', finYear: '2025–26', semStart: '01 Sep 2025', term1End: '31 Oct 2025', term2End: '31 Dec 2025', grievEnd: '10 Jan 2026', reentry: '15 Jan 2026', academic: 'Closed',  admission: 'Closed',  rowClass: '', editBtn: false },
  // ]

  // The table reads the live intake data directly and only formats a few
  // fields for display. Search (contains-match against Description, Month,
  // and IntakeCode) is real server-side too — only actually queried once the
  // term clears MIN_SEARCH_CHARS, same gate TableSearch's own dropdown uses.
  const searchTrimmed = search.trim()
  // Sent once the typing pauses; clearing the box applies at once.
  const typedSearch = searchTrimmed.length >= MIN_SEARCH_CHARS ? searchTrimmed : ''
  const debouncedSearch = useDebounced(typedSearch, 300)
  const activeSearch = typedSearch ? debouncedSearch : ''
  // Academic / Admission column filters go to the API as ?currentIntake=true /
  // ?currentAdmissionIntake=true (get-intakes.md), so they cover every intake,
  // not just this page. The API only filters for "Current" (there's no
  // "not current" param), and ORs the two flags when both are sent — so with
  // both on, the rows are narrowed to ones that are both, below. That result
  // is at most a couple of rows, all on one page.
  const academicCurrent = (filters.academic ?? []).includes('Current')
  const admissionCurrent = (filters.admission ?? []).includes('Current')
  const bothFlags = academicCurrent && admissionCurrent
  // Fin. Year → ?financialYear= (one start year per request, so the filter is
  // single-choice). Options come from GET /intakes/financial-years.
  const finYear = filters.finYear?.[0] ? Number(filters.finYear[0]) : null
  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch, dataUpdatedAt } = useIntakesPaged(page, PAGE_SIZE, activeSearch, { currentIntake: academicCurrent, currentAdmissionIntake: admissionCurrent, financialYear: finYear })
  // View / Edit fetch the record on every open, and reload this list on close.
  const { openModals, openModal, closeModal, openRecord, switchRecord } = useRecordPopups({ dataUpdatedAt, refetch })
  const intakes = data?.items ?? []
  const baseRows = bothFlags ? intakes.filter(i => i.currentIntake && i.currentAdmissionIntake) : intakes
  const totalCount = bothFlags ? baseRows.length : data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  // Deleting the last row of the last page leaves `page` past the end — step
  // back to the new last page instead of showing an empty table.
  useEffect(() => {
    if (data && !isPlaceholderData && page > totalPages) setPage(totalPages)
  }, [data, isPlaceholderData, page, totalPages])
  // A filter change keeps the old rows as placeholder data until the new
  // page arrives — show the loading row instead of the stale result.
  const searchPending = typedSearch !== activeSearch || (searchTrimmed.length >= MIN_SEARCH_CHARS && isFetching) || (isFetching && isPlaceholderData)
  const finYearQuery = useIntakeFinancialYears(openFilter === 'finYear' || finYear !== null)
  const finYearOptions = (finYearQuery.data ?? []).map(y => ({ value: String(y), label: formatFinancialYear(y) }))

  // Used to build a stand-in row key (financialYear + examYear + intakes +
  // examMonth) back when we thought the backend had no real identifier for
  // an intake. The POST /api/v1/academic/intakes response confirmed there's
  // a proper intakeGuid, so the table now keys rows on that directly instead
  // — see the JSX below.
  // function rowKey(intake: Intake): string {
  //   return `${intake.financialYear}-${intake.examYear}-${intake.intakes}-${intake.examMonth}`
  // }

  const createIntake = useCreateIntake()
  const updateIntake = useUpdateIntake()
  const deleteIntake = useDeleteIntake()

  // Use the first calendar entry for the table view and keep the rest for the detail view.
  function firstCalendarEntry(intake: Intake) {
    return intake.academicCalendar?.[0]
  }

  // Search and the Fin. Year / Academic / Admission filters are all applied
  // by the API (see useIntakesPaged above).
  const filteredRows = baseRows

  // Live preview shown in the search dropdown as the user types — reads the
  // same server-scoped baseRows, ignoring the column filters and capped to a
  // handful of rows. Empty below MIN_SEARCH_CHARS, matching TableSearch's own
  // minChars gate on when the dropdown is even allowed to open.
  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? baseRows.slice(0, 8) : []

  const pageItems = filteredRows

  function fth(label: string, col: string, opts: string[]) {
    return (
      <FilterTh
        label={label}
        opts={opts}
        isOpen={openFilter === col}
        activeFilter={filters[col] ?? []}
        onToggle={(e) => { e.stopPropagation(); setOpenFilter(p => p === col ? null : col) }}
        onSelect={(vals) => { setFilters(f => ({ ...f, [col]: vals })); setOpenFilter(null); setPage(1) }}
        onClear={() => { setFilters(f => ({ ...f, [col]: [] })); setOpenFilter(null); setPage(1) }}
        onClose={() => setOpenFilter(null)}
      />
    )
  }

  function statusBadge(isCurrent: boolean) {
    if (isCurrent) return <span className="badge badge-green"><i className="lni lni-checkmark"></i> Current</span>
    return <>—</>
  }

  // Whichever intake the backend has flagged as the current one for teaching
  // and for admissions — these back the two hero cards below. Fetched via
  // their own GET /api/v1/academic/intakes?...&currentIntake=/&currentAdmissionIntake=
  // filtered calls rather than scanned out of the full (pageSize=1000) table
  // list, so the cards reflect the backend's own filter instead of a client
  // guess. There isn't always a current admission intake (or even a current
  // teaching intake), so both can come back undefined and the cards fall
  // back to a neutral "not set" message instead of crashing.
  // Those two only say WHICH intake is current — they're built from the
  // dropdown, which has no dates (every date null, calendar []). The cards'
  // dates come from each intake's full record (GET /intakes/{guid}); the
  // summary shows until it loads, so the name/code never flash blank.
  const { data: currentAcademicSummary, isLoading: currentLoading, isError: currentFailed, error: currentError } = useCurrentAcademicIntake()
  const { data: currentAdmissionSummary } = useCurrentAdmissionIntake()
  const { data: currentAcademicDetail } = useIntake(currentAcademicSummary?.intakeGuid ?? null, !!currentAcademicSummary)
  const { data: currentAdmissionDetail } = useIntake(currentAdmissionSummary?.intakeGuid ?? null, !!currentAdmissionSummary)
  const currentAcademicIntake = currentAcademicDetail ?? currentAcademicSummary
  const currentAdmissionIntake = currentAdmissionDetail ?? currentAdmissionSummary
  // Both summaries come from the same request, so they load and fail together.
  function noCurrentIntakeText(which: 'academic' | 'admission') {
    if (currentLoading) return 'Loading…'
    return optionsLoadError(`the current ${which} intake`, currentFailed, currentError)
      ?? `No intake is currently flagged as the active ${which} intake.`
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div><div className="pg-title">Intake Master</div><div className="pg-sub">Configure academic sessions · Set all semester and term dates · Manage current intakes</div></div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {canCreate && <button className="btn btn-primary" onClick={() => openModal('new-intake-modal')}><i className="lni lni-plus"></i> New Intake</button>}
          </div>
        </div>
        <div className="g2 mb-[15px]">
          {/* Previous hard-coded hero cards (before GET /api/v1/academic/intakes
              was wired up) — kept for reference. The cards below now pull from
              whichever intake the API marks as currentIntake / currentAdmissionIntake.
          <div className="bg-[linear-gradient(135deg,var(--b800),var(--b600))] rounded-xl p-5 text-white shadow-[var(--neu-out)]">
            <div className="text-[var(--fs-xs)] font-bold uppercase tracking-[.08em] opacity-[.7] mb-1">Current Academic Intake</div>
            <div className="text-[var(--fs-xl)] font-extrabold">Spring 2026</div>
            <div className="text-[var(--fs-sm)] opacity-[.8] mt-[2px]">Code: 20261 · Teaching in progress</div>
            <div className="mt-[14px] flex gap-[10px] flex-wrap">
              <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Sem Start</div><div className="font-bold">01 Feb 2026</div></div>
              <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Term 1 End</div><div className="font-bold">30 Mar 2026</div></div>
              <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Sem End</div><div className="font-bold">31 May 2026</div></div>
            </div>
          </div>
          <div className="bg-[linear-gradient(135deg,#047857,var(--green))] rounded-xl p-5 text-white shadow-[var(--neu-out)]">
            <div className="text-[var(--fs-xs)] font-bold uppercase tracking-[.08em] opacity-[.7] mb-1">Current Admission Intake</div>
            <div className="text-[var(--fs-xl)] font-extrabold">Fall 2026</div>
            <div className="text-[var(--fs-sm)] opacity-[.8] mt-[2px]">Code: 20262 · Admissions open</div>
            <div className="mt-[14px] flex gap-[10px] flex-wrap">
              <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Open Date</div><div className="font-bold">01 Mar 2026</div></div>
              <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Close Date</div><div className="font-bold">15 Jul 2026</div></div>
            </div>
          </div>
          */}
          <div className="bg-[linear-gradient(135deg,var(--b800),var(--b600))] rounded-xl p-5 text-white shadow-[var(--neu-out)]">
            <div className="text-[var(--fs-xs)] font-bold uppercase tracking-[.08em] opacity-[.7] mb-1">Current Academic Intake</div>
            {currentAcademicIntake ? (
              <>
                <div className="text-[var(--fs-xl)] font-extrabold">{currentAcademicIntake.description}</div>
                <div className="text-[var(--fs-sm)] opacity-[.8] mt-[2px]">Code: {displayIntakeCode(currentAcademicIntake)} · Teaching in progress</div>
                <div className="mt-[14px] flex gap-[10px] flex-wrap">
                  <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Sem Start</div><div className="font-bold">{formatDate(firstCalendarEntry(currentAcademicIntake)?.semesterStartDate)}</div></div>
                  <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Term 1 End</div><div className="font-bold">{formatDate(firstCalendarEntry(currentAcademicIntake)?.term1EndDate)}</div></div>
                  <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Sem End</div><div className="font-bold">{formatDate(firstCalendarEntry(currentAcademicIntake)?.semesterEndDate)}</div></div>
                </div>
              </>
            ) : (
              <div className="text-[var(--fs-sm)] opacity-[.8] mt-[6px]">{noCurrentIntakeText('academic')}</div>
            )}
          </div>
          <div className="bg-[linear-gradient(135deg,#047857,var(--green))] rounded-xl p-5 text-white shadow-[var(--neu-out)]">
            <div className="text-[var(--fs-xs)] font-bold uppercase tracking-[.08em] opacity-[.7] mb-1">Current Admission Intake</div>
            {currentAdmissionIntake ? (
              <>
                <div className="text-[var(--fs-xl)] font-extrabold">{currentAdmissionIntake.description}</div>
                <div className="text-[var(--fs-sm)] opacity-[.8] mt-[2px]">Code: {displayIntakeCode(currentAdmissionIntake)} · Admissions open</div>
                {/* The API doesn't give us dedicated admission open/close dates
                    yet, so the two chips here use the closest confirmed fields
                    we do have instead of inventing ones that don't exist. */}
                <div className="mt-[14px] flex gap-[10px] flex-wrap">
                  <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Grievance Window</div><div className="font-bold">{formatDate(currentAdmissionIntake.grievanceStartDate)} – {formatDate(currentAdmissionIntake.grievanceEndDate)}</div></div>
                  <div className="bg-[rgba(255,255,255,.15)] rounded-md p-[6px_10px] text-[var(--fs-xs)]"><div className="opacity-[.7]">Last Re-registration Date</div><div className="font-bold">{formatDate(currentAdmissionIntake.lastDateForReRegistration)}</div></div>
                </div>
              </>
            ) : (
              <div className="text-[var(--fs-sm)] opacity-[.8] mt-[6px]">{noCurrentIntakeText('admission')}</div>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-calendar"></i></span> All Intakes</div>
            <TableSearch
              className="w-56"
              placeholder="Search by code or description…"
              value={search}
              onChange={v => { setSearch(v); setPage(1) }}
              results={searchMatches.map(r => ({ id: r.intakeGuid, primary: displayIntakeCode(r), secondary: r.description }))}
              loading={searchPending}
              minChars={MIN_SEARCH_CHARS}
              onSelect={(r) => { setEditingIntakeGuid(r.id); openRecord('intake-view-modal'); setSearch(''); setPage(1) }}
            />
            {/* <button className="btn btn-neu btn-sm"><i className="lni lni-upload"></i> Export</button> */}
          </div>
          <ScrollTable filters={filters} onResetFilters={() => setFilters({})}>
            <table>
              <thead><tr><th style={{ width: 48 }}></th><th>Code</th><th>Description</th><GuidColumnFilter
                single
                label="Fin. Year"
                options={finYearOptions}
                isLoading={finYearQuery.isLoading}
                isOpen={openFilter === 'finYear'}
                activeFilter={filters.finYear ?? []}
                onToggle={e => { e.stopPropagation(); setOpenFilter(p => p === 'finYear' ? null : 'finYear') }}
                onSelect={vals => { setFilters(f => ({ ...f, finYear: vals })); setOpenFilter(null); setPage(1) }}
                onClear={() => { setFilters(f => ({ ...f, finYear: [] })); setOpenFilter(null); setPage(1) }}
                onClose={() => setOpenFilter(null)}
              />{/* <th>Sem Start</th><th>Term1 End</th><th>Term2 End</th> */}<th>Grievance End</th><th>Last Re-registration</th>{fth('Academic', 'academic', ['Current'])}{fth('Admission', 'admission', ['Current'])}</tr></thead>
              <tbody>
                {(isLoading || searchPending)
                  ? <TableLoadingState colSpan={8} />
                  : canView && isError && !data
                    ? <TableErrorState colSpan={8} title="Couldn't load intakes" error={readableError(error) ? error : undefined} />
                  : filteredRows.length === 0
                    ? <EmptyState colSpan={8} hasFilters={!!search || Object.values(filters).some(v => v.length > 0)} onClearFilters={() => { setSearch(''); setFilters({}); setPage(1) }} />
                    : null}
                {/* Previous row markup (before GET /api/v1/academic/intakes was
                    wired up) — kept for reference; it read from the old `rows`
                    array further up, which is also commented out above.
                {filteredRows.map((r, i) => (
                  <tr key={i} className={r.rowClass}>
                    <td>
                      <ActionMenu>
                        {r.editBtn
                          ? <button className="btn btn-neu btn-sm" onClick={() => openRecord('intake-edit-modal')}><i className="lni lni-pencil"></i> Edit</button>
                          : <button className="btn btn-neu btn-sm"><i className="lni lni-eye"></i> View</button>
                        }
                      </ActionMenu>
                    </td>
                    <td>
                      {r.editBtn
                        ? <span className="font-bold text-blue font-mono">{r.code}</span>
                        : <span className="font-bold font-mono text-g400">{r.code}</span>
                      }
                    </td>
                    <td>{r.editBtn ? <strong>{r.desc}</strong> : r.desc}</td>
                    <td>{r.finYear}</td>
                    <td>{r.semStart}</td>
                    <td>{r.term1End}</td>
                    <td>{r.term2End}</td>
                    <td>{r.grievEnd}</td>
                    <td>{r.reentry}</td>
                    <td>{statusBadge(r.academic)}</td>
                    <td>{statusBadge(r.admission)}</td>
                  </tr>
                ))}
                */}
                {/* Gated on the same loading flag as the TableLoadingState row above it
                    — otherwise, while searchPending is true (debouncing/in flight), these
                    still render the *previous* debouncedSearch's stale pageItems underneath
                    the "Loading records…" row instead of being replaced by it. */}
                {!canView ? (
                  <tr>
                    <td colSpan={10} className="text-center py-10 text-g500">
                      <div className="flex flex-col items-center justify-center gap-1.5 py-4">
                        <i className="lni lni-lock text-2xl text-g400" />
                        <span className="font-semibold text-sm text-g700">No permission to view records</span>
                        <span className="text-xs text-g400">You do not have access to view intake data.</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  !(isLoading || searchPending) && pageItems.map((r) => {
                    // const calendar = firstCalendarEntry(r) // only used by the Sem Start / Term1 End / Term2 End columns, commented out below
                    return (
                      <tr key={r.intakeGuid} className={r.currentIntake ? 'selected-row' : ''}>
                        <td>
                          {(canView || canEdit || canDelete) && (
                            <ActionMenu>
                              {canView && (
                                <button className="btn btn-neu btn-sm" onClick={() => { setEditingIntakeGuid(r.intakeGuid); openRecord('intake-view-modal') }}>
                                  <i className="lni lni-eye"></i> View
                                </button>
                              )}
                              {canEdit && (
                                <button className="btn btn-neu btn-sm" onClick={() => { setEditingIntakeGuid(r.intakeGuid); openRecord('intake-edit-modal') }}>
                                  <i className="lni lni-pencil"></i> Edit
                                </button>
                              )}
                              {canDelete && (
                                <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}>
                                  <i className="lni lni-trash-can"></i> Delete
                                </button>
                              )}
                            </ActionMenu>
                          )}
                        </td>
                        <td><span className="font-bold text-blue font-mono">{displayIntakeCode(r)}</span></td>
                        <td><strong>{r.description}</strong></td>
                        <td>{formatFinancialYear(r.financialYear)}</td>
                        {/* <td>{formatDate(calendar?.semesterStartDate)}</td>
                        <td>{formatDate(calendar?.term1EndDate)}</td>
                        <td>{formatDate(calendar?.term2EndDate)}</td> */}
                        <td>{formatDate(r.grievanceEndDate)}</td>
                        <td>{formatDate(r.lastDateForReRegistration)}</td>
                        <td>{statusBadge(r.currentIntake)}</td>
                        <td>{statusBadge(r.currentAdmissionIntake)}</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </ScrollTable>
          {canView && <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="intakes" onPageChange={setPage} />}
        </div>
      </div>
      <IntakeFormModal
        mode="new"
        isOpen={openModals.has('new-intake-modal')}
        onClose={() => closeModal('new-intake-modal')}
        showToast={showToast}
        intakeGuid={null}
        createIntake={createIntake}
        updateIntake={updateIntake}
      />
      <IntakeFormModal
        mode="edit"
        isOpen={openModals.has('intake-edit-modal')}
        onClose={() => closeModal('intake-edit-modal')}
        showToast={showToast}
        intakeGuid={editingIntakeGuid}
        createIntake={createIntake}
        updateIntake={updateIntake}
      />
      <ViewIntakeModal
        isOpen={openModals.has('intake-view-modal')}
        onClose={() => closeModal('intake-view-modal')}
        showToast={showToast}
        intakeGuid={editingIntakeGuid}
        onEdit={canEdit ? () => switchRecord('intake-view-modal', 'intake-edit-modal') : undefined}
      />
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.description}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this intake. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteIntake.isPending} onClick={confirmDeleteIntake}>
                <i className="lni lni-trash-can"></i> {deleteIntake.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
