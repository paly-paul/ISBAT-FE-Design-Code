'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Breadcrumb } from '@/components/Breadcrumb'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { ProgrammeModal } from '@/components/modals/academic/ProgrammeModal'
import { ViewProgrammeModal } from '@/components/modals/academic/ViewProgrammeModal'
import { SpecializationModal } from '@/components/modals/academic/SpecializationModal'
import { CurriculumModal } from '@/components/modals/academic/CurriculumModal'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { readableError } from '@/lib/loadError'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useCreateProgramMaster, useDeleteProgramMasterComplete, useProgramMastersPaged, useUpdateProgramMasterComplete } from '@/hooks/academic/useProgramMaster'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useRecordPopups } from '@/hooks/useRecordPopups'
import { useProgramLevelsDropdown } from '@/hooks/academic/useProgramLevels'
import { useProgramGroupsDropdown } from '@/hooks/academic/useProgramGroups'
import { useFacultyDropdown } from '@/hooks/config/useFaculties'
import { formatDate } from '@/lib/date'

// Header column filters, one value each — the list endpoint's exact-match
// params (get-programs.md, 2026-11-27) each take a single value.
type ColKey = 'level' | 'group' | 'faculty' | 'status'
const NO_COL_FILTERS: Record<ColKey, string> = { level: '', group: '', faculty: '', status: '' }
const STATUS_OPTIONS = [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// academic master pages' search boxes.
const MIN_SEARCH_CHARS = 2

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  // '' means that column isn't filtered.
  const [colFilters, setColFilters] = useState<Record<ColKey, string>>(NO_COL_FILTERS)
  const [openColFilter, setOpenColFilter] = useState<ColKey | null>(null)
  const [search, setSearch] = useState('')
  const [progMode, setProgMode] = useState<'add' | 'edit'>('add')
  const [editingProgramGuid, setEditingProgramGuid] = useState<string | null>(null)
  const [viewingProgramGuid, setViewingProgramGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ programGuid: string; progName: string } | null>(null)
  // Which programme the Home Page "Specialization"/"Curriculum" three-dot
  // actions are scoped to — see Program_Master_Change_Requests_Final.md.
  const [selectedProgram, setSelectedProgram] = useState<{ programGuid: string; progName: string } | null>(null)
  const createProgramMaster = useCreateProgramMaster()
  const updateProgramMasterComplete = useUpdateProgramMasterComplete()
  const deleteProgramMasterComplete = useDeleteProgramMasterComplete()

  function nav(id: string) { router.push('/academic/' + id) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  // Viewing a programme keeps the search and level filter as they are, so
  // closing the view returns to the same filtered list (QA, 2026-11-10).
  function openViewModal(guid: string) {
    setViewingProgramGuid(guid)
    openRecord('view-prog-modal')
  }

  function confirmDeleteProgram() {
    if (!deleteTarget) return
    deleteProgramMasterComplete.mutate(deleteTarget.programGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Programme deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete programme', 'error'),
    })
  }


  // Previous hardcoded rows (pre GET /api/v1/academic/program-master
  // integration) — kept for reference. The real response has no accreditation
  // expiry date at all, and no per-row "variant" concept (edit/view/renew/
  // editspec) — those were simulated purely for the mock UI, so the table
  // below always shows the same action set instead.
  // const rows = [
  //   { progCode: 'BCA-2026',    progName: 'Bachelor of Computer Appl. 2026',       group: 'BCA', level: "Bachelor's · 3yr / 6sem", faculty: 'FCT → Main Campus', accredDate: 'Jan 2026', expires: 'Jan 2031',         expiresBadge: 'badge-green', expiresIcon: '',                        noIA: 'No',  specializations: '—',                    admissionStatus: 'Active',   admissionBadge: 'badge-green', rowClass: '', variant: 'edit' },
  //   { progCode: 'BCA-2021',    progName: 'Bachelor of Computer Appl. 2021',       group: 'BCA', level: "Bachelor's · 3yr / 6sem", faculty: 'FCT → Main Campus', accredDate: 'Jan 2021', expires: 'Jan 2026 — Retired', expiresBadge: 'badge-grey',  expiresIcon: '',                        noIA: 'No',  specializations: '—',                    admissionStatus: 'Inactive',  admissionBadge: 'badge-grey',  rowClass: '', variant: 'view' },
  //   { progCode: 'BBA-2021',    progName: 'BBA Business Administration 2021',      group: 'BBA', level: "Bachelor's · 3yr / 6sem", faculty: 'FBM → Main Campus', accredDate: 'Oct 2021', expires: 'Oct 2026 — Expiring Soon', expiresBadge: 'badge-red', expiresIcon: 'lni lni-warning',  noIA: 'No',  specializations: '—',                    admissionStatus: 'Active',   admissionBadge: 'badge-green', rowClass: 'flagged', variant: 'renew' },
  //   { progCode: 'MBA-2024',    progName: 'MBA Business Administration 2024',      group: 'MBA', level: "Master's · 2yr / 4sem",  faculty: 'FBM → Main Campus', accredDate: 'Mar 2024', expires: 'Mar 2029',         expiresBadge: 'badge-green', expiresIcon: '',                        noIA: 'No',  specializations: '3 Specializations',   admissionStatus: 'Active',   admissionBadge: 'badge-green', rowClass: '', variant: 'editspec' },
  //   { progCode: 'PHD-CS-2023', progName: 'Doctor of Philosophy — CS 2023',       group: '—',   level: 'PhD · 3yr / 6sem',       faculty: 'FCT → Main Campus', accredDate: 'Jun 2023', expires: 'Jun 2028',         expiresBadge: 'badge-green', expiresIcon: '',                        noIA: 'Yes', specializations: '—',                    admissionStatus: 'Active',   admissionBadge: 'badge-green', rowClass: '', variant: 'edit' },
  // ]

  // Server-side paging: one GET /program-master request per page
  // (pageNumber/pageSize), with search and the header column filters sent as
  // the endpoint's own params (get-programs.md): ?search=, ?programLevelGuid=,
  // ?programGroupGuid=, ?facultyGuid= and ?pgmStatus= (Admission Status).
  // Each takes one value, so the column filters are single-select. There's
  // still no sort param, so rows come back in server order.
  const [page, setPage] = useState(1)
  // programGroups backs the table's own Group column (the list endpoint only
  // echoes back a guid, no name) — gated on the Add/Edit modal being open
  // (2026-09-10, per request) rather than fetched on every page load,
  // accepting that column shows blank until the modal has been opened at
  // least once. Once it has, the fetch lands in react-query's cache
  // (staleTime: Infinity) and stays there — the table keeps showing resolved
  // names after the modal closes, it just isn't the modal's own fetch's job
  // to feed the table, both happen to read the same cached query.
  // ProgrammeModal's own call to this same hook is gated on its own isOpen
  // prop for the same reason — see that component. Not confirmed to support
  // real server-side pagination (see the same note there), so stays a
  // full-list fetch rather than a batched-by-guid lookup.
  const searchTrimmed = search.trim()
  // It waits for the typing to stop, then goes to page 1.
  const [activeSearch, setActiveSearch] = useState('')
  useEffect(() => {
    const next = searchTrimmed.length >= MIN_SEARCH_CHARS ? searchTrimmed : ''
    const apply = () => { setActiveSearch(next); setPage(1) }
    if (!next) { apply(); return }
    const t = setTimeout(apply, 400)
    return () => clearTimeout(t)
  }, [searchTrimmed])
  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch, dataUpdatedAt } = useProgramMastersPaged(page, PAGE_SIZE, activeSearch, {
    programLevelGuid: colFilters.level || undefined,
    programGroupGuid: colFilters.group || undefined,
    facultyGuid: colFilters.faculty || undefined,
    pgmStatus: colFilters.status ? colFilters.status === 'true' : undefined,
  })
  // View / Edit fetch the record on every open, and reload this list on close.
  const { openModals, openModal, closeModal, openRecord, switchRecord } = useRecordPopups({ dataUpdatedAt, refetch })
  const programs = data?.items ?? []
  // keepPreviousData holds the old page on screen while the next one loads;
  // show the loader then instead of stale rows.
  const pagePending = isFetching && isPlaceholderData
  const searchPending = searchTrimmed.length >= MIN_SEARCH_CHARS && (activeSearch !== searchTrimmed || isFetching)

  const rows = programs.map(p => {
    const specializationNames = (p.streams ?? []).map(stream => stream.streamName).filter(Boolean)
    return {
      programGuid: p.programGuid,
      programLevelGuid: p.programLevelGuid,
      progCode: p.programCode,
      progName: p.programName,
      group: p.programGroupName ?? '—',
      level: p.programLevelName ? `${p.programLevelName} · ${p.yearCount}yr / ${p.semCount}sem` : `${p.yearCount}yr / ${p.semCount}sem`,
      faculty: p.facultyName ?? '—',
      accredDate: formatDate(p.dateAcc),
      noIA: p.noIa ? 'Yes' : 'No',
      specializations: specializationNames.length > 0 ? specializationNames.join(', ') : '—',
      admissionStatus: p.pgmStatus ? 'Active' : 'Inactive',
    }
  })

  // Column filter options from the dropdown endpoints, not the rows, so they
  // cover every programme: /program-levels/dropdown, /program-groups/dropdown
  // and /faculties/dropdown. Each is fetched once its filter is first opened
  // (or holds a value), not on every page load. A picked Programme Level
  // narrows Group to that level's groups.
  const wants = (k: ColKey) => openColFilter === k || !!colFilters[k]
  const { data: programLevels = [], isLoading: programLevelsLoading } = useProgramLevelsDropdown(wants('level'))
  const { data: programGroups = [], isLoading: programGroupsLoading } = useProgramGroupsDropdown(wants('group'), colFilters.level)
  const { data: faculties = [], isLoading: facultiesLoading } = useFacultyDropdown(null, wants('faculty'))
  const levelOptions = programLevels.map(l => ({ value: l.guid, label: l.name }))
  const groupOptions = programGroups.map(g => ({ value: g.guid, label: g.name }))
  const facultyOptions = faculties.map(f => ({ value: f.facultyGuid, label: f.facultyCode ? `${f.facultyCode} — ${f.facultyName}` : f.facultyName }))
  const hasColFilters = Object.values(colFilters).some(Boolean)

  function setColFilter(key: ColKey, value: string) {
    // Groups belong to one level, so picking another level clears the Group.
    setColFilters(f => ({ ...f, [key]: value, ...(key === 'level' && value && value !== f.level ? { group: '' } : {}) }))
    setOpenColFilter(null)
    setPage(1)
  }

  function colFilter(key: ColKey, label: string, options: { value: string; label: string }[], loading = false) {
    return (
      <GuidColumnFilter
        single
        label={label}
        options={options}
        isLoading={loading}
        isOpen={openColFilter === key}
        activeFilter={colFilters[key] ? [colFilters[key]] : []}
        onToggle={e => { e.stopPropagation(); setOpenColFilter(v => v === key ? null : key) }}
        onSelect={vals => setColFilter(key, vals[0] ?? '')}
        onClear={() => setColFilter(key, '')}
        onClose={() => setOpenColFilter(null)}
      />
    )
  }

  // Search dropdown preview — the first few rows of the server's own search
  // results (already filtered by ?search=). Empty below MIN_SEARCH_CHARS,
  // matching TableSearch's own minChars gate on when it may open.
  const searchMatches = activeSearch ? rows.slice(0, 8) : []

  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  // Deleting the last row on the last page leaves `page` past the end —
  // step back to the new last page instead of showing an empty one.
  useEffect(() => {
    if (data && page > totalPages) setPage(totalPages)
  }, [data, page, totalPages])

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div><div className="pg-title">Programme Master</div><div className="pg-sub">Define programme versions · Manage active/inactive status · Accreditation tracking · Specializations</div></div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.add && <button className="btn btn-primary" onClick={() => { setProgMode('add'); setEditingProgramGuid(null); openModal('new-prog-modal') }}><i className="lni lni-plus"></i> Add Programme</button>}
          </div>
        </div>

        <Breadcrumb items={[
          { label: 'Programme Level', icon: 'lni lni-graduation', id: 'programme-level' },
          { label: 'Programme Group', icon: 'lni lni-folder', id: 'programme-group' },
          { label: 'Programme Master', icon: 'lni lni-graduation' },
          { label: 'Programme Approval', icon: 'lni lni-check-box', id: 'programme-approval' },
          { label: 'Course Units', icon: 'lni lni-book', id: 'course-units' },
        ]} />

        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-graduation"></i></span> All Programme Versions</div>
            <div className="flex gap-2">
              <TableSearch
                className="w-56"
                placeholder="Search by code or name…"
                value={search}
                onChange={setSearch}
                results={searchMatches.map(r => ({ id: r.programGuid, primary: r.progCode, secondary: r.progName }))}
                loading={searchPending}
                minChars={MIN_SEARCH_CHARS}
                onSelect={(r) => openViewModal(r.id)}
              />
              {/* Export hidden until the backend provides a Programme Master export API (none in erp-docs yet). */}
              {/* {permissions.export && <button className="btn btn-neu btn-sm"><i className="lni lni-upload"></i> Export</button>} */}
            </div>
          </div>
          <ScrollTable>
            <table>
              {/* Previous header (pre GET integration) — kept for reference; the Expires column
                  has no backing field in the real response, so it's dropped rather than left blank.
              <thead><tr><th style={{ width: 48 }}></th><th>Prog. Code</th><th>Programme Name</th>{fth('Group', 'group', ['BCA', 'BBA', 'MBA', '—'])}{fth('Programme Level', 'level', ["Bachelor's · 3yr / 6sem", "Master's · 2yr / 4sem", 'PhD · 3yr / 6sem'])}<th>Faculty → Campus</th><th>Accreditation Date</th><th>Expires</th><th>No IA</th><th>Specializations</th>{fth('Admission Status', 'admissionStatus', ['Active', 'Inactive'])}</tr></thead>
              */}
              <thead><tr><th style={{ width: 48 }}></th><th>Prog. Code</th><th>Programme Name</th>{colFilter('group', 'Group', groupOptions, programGroupsLoading)}{colFilter('level', 'Programme Level', levelOptions, programLevelsLoading)}{colFilter('faculty', 'Faculty → Campus', facultyOptions, facultiesLoading)}<th>Accreditation Date</th><th>No IA</th>{colFilter('status', 'Admission Status', STATUS_OPTIONS)}</tr></thead>
              <tbody>
                {(isLoading || pagePending)
                  ? <TableLoadingState colSpan={999} />
                  : isError && !data
                  ? <TableErrorState colSpan={999} title="Couldn't load programmes" error={readableError(error) ? error : undefined} onRetry={() => { void refetch() }} />
                  : rows.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!activeSearch || hasColFilters} onClearFilters={() => { setSearch(''); setColFilters(NO_COL_FILTERS); setPage(1) }} />
                    : null}
                {!(isLoading || pagePending) && rows.map(r => (
                  <tr key={r.programGuid}>
                    <td>
                      {/* Previous per-row action variants (edit/view/renew/editspec) — simulated
                          for the mock UI; the real list has no signal to pick between them, so
                          every row gets the same action set now.
                      {r.variant === 'edit' && (
                        <ActionMenu>
                          <button className="btn btn-neu btn-sm" onClick={() => { setProgMode('edit'); openModal('new-prog-modal') }}><i className="lni lni-pencil"></i> Edit</button>
                          <button className="btn btn-neu btn-sm" onClick={() => nav('course-units')}><i className="lni lni-book"></i> Curriculum</button>
                        </ActionMenu>
                      )}
                      {r.variant === 'view' && (
                        <ActionMenu>
                          <button className="btn btn-neu btn-sm"><i className="lni lni-eye"></i> View</button>
                        </ActionMenu>
                      )}
                      {r.variant === 'renew' && (
                        <ActionMenu>
                          <button className="btn btn-amber btn-sm" onClick={() => { setProgMode('edit'); openModal('new-prog-modal') }}><i className="lni lni-warning"></i> Renew</button>
                          <button className="btn btn-primary btn-sm" onClick={() => { setProgMode('add'); openModal('new-prog-modal') }}><i className="lni lni-plus"></i> New Version</button>
                        </ActionMenu>
                      )}
                      {r.variant === 'editspec' && (
                        <ActionMenu>
                          <button className="btn btn-neu btn-sm" onClick={() => { setProgMode('edit'); openModal('new-prog-modal') }}><i className="lni lni-pencil"></i> Edit</button>
                          <button className="btn btn-neu btn-sm" onClick={() => openModal('specialization-modal')}><i className="lni lni-target"></i> Specializations</button>
                        </ActionMenu>
                      )}
                      */}
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.programGuid)}><i className="lni lni-eye"></i> View</button>
                        {permissions.edit && <button className="btn btn-neu btn-sm" onClick={() => { setProgMode('edit'); setEditingProgramGuid(r.programGuid); openRecord('new-prog-modal') }}><i className="lni lni-pencil"></i> Edit</button>}
                        <button className="btn btn-neu btn-sm" onClick={() => { setSelectedProgram({ programGuid: r.programGuid, progName: r.progName }); openRecord('curriculum-modal') }}><i className="lni lni-book"></i> Curriculum</button>
                        {permissions.edit && <button className="btn btn-neu btn-sm" onClick={() => { setSelectedProgram({ programGuid: r.programGuid, progName: r.progName }); openRecord('specialization-modal') }}><i className="lni lni-target"></i> Specializations</button>}
                        {/* ACA-048: No Need For Delete option inside program master */}
                        {/* {permissions.delete && <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget({ programGuid: r.programGuid, progName: r.progName })}><i className="lni lni-trash-can"></i> Delete</button>} */}
                      </ActionMenu>
                    </td>
                    <td className={`font-mono text-[var(--fs-xs)] ${r.admissionStatus === 'Inactive' ? 'text-g400' : 'text-b700'}`}>{r.progCode}</td>
                    <td>{r.admissionStatus === 'Active' ? <strong>{r.progName}</strong> : r.progName}</td>
                    <td>{r.group}</td>
                    <td>{r.level}</td>
                    <td>{r.faculty}</td>
                    <td>{r.accredDate}</td>
                    {/* Expires column — no accreditation expiry field exists in the real
                        response, so there's nothing to compute this badge from.
                    <td>
                      <span className={`badge ${r.expiresBadge}`}>
                        {r.expiresIcon && <i className={r.expiresIcon}></i>} {r.expires}
                      </span>
                    </td>
                    */}
                    <td>
                      {r.noIA === 'Yes'
                        ? <span className="badge badge-amber"><i className="lni lni-checkmark"></i> No Internal Assessment</span>
                        : <span className="badge badge-grey">No</span>
                      }
                    </td>
                    <td>
                      {/* Label text is just "Active"/"Inactive" — no "(New Admissions)"/
                          "(Existing Students Only)" qualifier, per the Program Master
                          requirements doc (req. 3). */}
                      {r.admissionStatus === 'Active'
                        ? <span className="badge badge-green"><span className="bdot"></span>Active</span>
                        : <span className="badge badge-grey">Inactive</span>
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={Math.min(page, totalPages)} totalPages={totalPages} totalCount={totalCount} itemLabel="programmes" onPageChange={setPage} />
        </div>
      </div>
      <ProgrammeModal
        isOpen={openModals.has('new-prog-modal')}
        onClose={() => closeModal('new-prog-modal')}
        showToast={showToast}
        mode={progMode === 'edit' ? 'edit' : undefined}
        programGuid={editingProgramGuid}
        initialCurrencyGuid={programs.find(p => p.programGuid === editingProgramGuid)?.currencyGuid ?? null}
        createProgramMaster={createProgramMaster}
        updateProgramMasterComplete={updateProgramMasterComplete}
      />
      <ViewProgrammeModal
        isOpen={openModals.has('view-prog-modal')}
        onClose={() => closeModal('view-prog-modal')}
        showToast={showToast}
        programGuid={viewingProgramGuid}
        onEdit={permissions.edit ? (guid) => {
          setProgMode('edit')
          setEditingProgramGuid(guid)
          switchRecord('view-prog-modal', 'new-prog-modal')
        } : undefined}
      />
      <SpecializationModal
        isOpen={openModals.has('specialization-modal')}
        onClose={() => closeModal('specialization-modal')}
        showToast={showToast}
        programGuid={selectedProgram?.programGuid ?? null}
        programName={selectedProgram?.progName}
      />
      <CurriculumModal
        isOpen={openModals.has('curriculum-modal')}
        onClose={() => closeModal('curriculum-modal')}
        showToast={showToast}
        programGuid={selectedProgram?.programGuid ?? null}
        programName={selectedProgram?.progName}
      />
      <Toast toast={toast} />

      {/* ACA-048: Delete option commented out
      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.progName}?</div>
            <div className="perm-delete-sub">
              This will delete this programme version and all its course units and fee structures. Enrolled students and timetable entries are not checked first, so make sure nothing still uses it.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteProgramMasterComplete.isPending} onClick={confirmDeleteProgram}>
                <i className="lni lni-trash-can"></i> {deleteProgramMasterComplete.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
      */}
    </>
  )
}
