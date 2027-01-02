'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { SearchSelect } from '@/components/SearchSelect'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { CourseUnitFormModal } from '@/components/modals/academic/CourseUnitFormModal'
import { ViewCourseUnitModal } from '@/components/modals/academic/ViewCourseUnitModal'
import { ElectiveSelectModal } from '@/components/modals/academic/ElectiveSelectModal'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { FieldError } from '@/components/FieldError'
import { optionsLoadError, readableError } from '@/lib/loadError'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useCourseUnits, useCreateCourseUnit, useUpdateCourseUnit, useDeleteCourseUnit, CourseUnit } from '@/hooks/academic/useCourseUnits'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { getCourseUnitById, type CourseUnitListFilters } from '@/lib/api/academic/courseUnit'
import { downloadDocument } from '@/lib/documentViewer'
import { DocumentPreviewModal } from '@/components/modals/shared/DocumentPreviewModal'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useRecordPopups } from '@/hooks/useRecordPopups'

const PAGE_SIZE = 10
// Don't hit the search endpoint (or open the results dropdown) until the
// user's typed at least this many characters — same convention as
// Intake/Skill/Repetition Tag's search boxes.
const MIN_SEARCH_CHARS = 2

type FlagCol = 'mid' | 'cw' | 'ca'
const FLAG_OPTIONS = [{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }]

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  // Mid / CW / CA header filters and the All Programmes picker go to the API
  // as ?mid= / ?cw= / ?ca= / ?programGuid= (get-courseunits.md), so they cover
  // every course unit. Each flag param takes one value, so its filter is
  // single-choice: '1' (Yes) or '0' (No).
  const [flagFilters, setFlagFilters] = useState<Record<FlagCol, string>>({ mid: '', cw: '', ca: '' })
  const [openFilter, setOpenFilter] = useState<FlagCol | null>(null)
  const [programFilter, setProgramFilter] = useState('')
  const [programPickerOpen, setProgramPickerOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [editingCourseUnitGuid, setEditingCourseUnitGuid] = useState<string | null>(null)
  const [viewingCourseUnitGuid, setViewingCourseUnitGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CourseUnit | null>(null)

  function nav(id: string) { router.push('/academic/' + id) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openEditModal(guid: string) {
    setEditingCourseUnitGuid(guid)
    openRecord('cu-edit-modal')
  }

  function openViewModal(guid: string) {
    setViewingCourseUnitGuid(guid)
    openRecord('view-course-unit-modal')
    setSearch('')
  }

  const [syllabusLoadingGuid, setSyllabusLoadingGuid] = useState<string | null>(null)
  // View opens the syllabus in an in-page preview (PDF/image inline, with a
  // Download button) rather than a bare new tab.
  const [syllabusPreview, setSyllabusPreview] = useState<{ url: string; title: string } | null>(null)

  // `syllabus` is a presigned S3 URL good for only 5 minutes (X-Amz-Expires=300
  // on a real response) — the table row's own copy comes from useCourseUnits,
  // which is cached with staleTime: Infinity for the rest of the session, so
  // it goes stale (S3 "Request has expired") within minutes of the page
  // loading. Fetch a genuinely fresh copy of just this one record — bypassing
  // the cached hook entirely — right at click time instead of trusting
  // whatever's already loaded, so the URL used is always brand new.
  async function handleSyllabus(guid: string, mode: 'view' | 'download') {
    setSyllabusLoadingGuid(guid)
    try {
      const fresh = await getCourseUnitById(guid)
      if (!fresh.syllabus) { showToast('Syllabus is no longer attached to this unit', 'error'); return }
      if (mode === 'view') setSyllabusPreview({ url: fresh.syllabus, title: `Syllabus — ${fresh.courseUnitCode}` })
      else await downloadDocument(fresh.syllabus)
    } catch {
      showToast('Failed to load the syllabus document. Please try again.', 'error')
    } finally {
      setSyllabusLoadingGuid(null)
    }
  }

  function confirmDeleteCourseUnit() {
    if (!deleteTarget) return
    deleteCourseUnit.mutate(deleteTarget.courseUnitGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Course unit deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete course unit', 'error'),
    })
  }

  // Debounced so the server-side search below isn't hit on every keystroke,
  // and held at '' (falling back to the unfiltered/paginated list) until
  // MIN_SEARCH_CHARS is met — same convention as Intake/Skill/Repetition
  // Tag's search boxes.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const trimmed = search.trim()
    if (trimmed.length < MIN_SEARCH_CHARS) { setDebouncedSearch(''); return }
    const t = setTimeout(() => setDebouncedSearch(trimmed), 400)
    return () => clearTimeout(t)
  }, [search])

  // Real server-side pagination AND search — fetches PAGE_SIZE (10) rows at
  // a time instead of the whole table up front, refetching the next 10 only
  // when the user actually pages forward, and `debouncedSearch` is a real
  // server-side filter (get-courseunits.md), not a client-side one. Was
  // previously a single pageSize=1000 useCourseUnits() call backing a
  // client-side usePagination() slice, which made the initial load wait on
  // the entire table before showing anything — and, once the real table grew
  // past 1000 rows, silently missed anything past that cap when searching too
  // (confirmed live: a freshly created unit past row 1000 of 1500 never
  // showed up in search results until this switched to server-side search).
  const listFilters: CourseUnitListFilters = {}
  for (const col of ['mid', 'cw', 'ca'] as const) {
    if (flagFilters[col]) listFilters[col] = flagFilters[col] === '1' ? 1 : 0
  }
  if (programFilter) listFilters.programGuid = programFilter
  const hasListFilters = Object.keys(listFilters).length > 0
  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch, dataUpdatedAt } = useCourseUnits(page, PAGE_SIZE, debouncedSearch, listFilters)
  // View / Edit fetch the record on every open, and reload this list on close.
  const { openModals, openModal, closeModal, openRecord, switchRecord } = useRecordPopups({ dataUpdatedAt, refetch })
  const searchTrimmed = search.trim()
  const searchPending = searchTrimmed.length >= MIN_SEARCH_CHARS && (debouncedSearch !== searchTrimmed || isFetching)

  // All Programmes options (GET /program-master/dropdown), loaded on first open.
  const programQuery = useProgramDropdown(undefined, programPickerOpen || !!programFilter)
  const programOptions = (programQuery.data ?? []).map(p => ({ value: p.programGuid, label: `${p.programCode} — ${p.programName}` }))

  function setFlagFilter(col: FlagCol, value: string) {
    setFlagFilters(f => ({ ...f, [col]: value }))
    setOpenFilter(null)
  }
  function clearListFilters() {
    setFlagFilters({ mid: '', cw: '', ca: '' })
    setProgramFilter('')
    setOpenFilter(null)
  }
  function flagTh(label: string, col: FlagCol) {
    return (
      <GuidColumnFilter
        single
        label={label}
        options={FLAG_OPTIONS}
        isOpen={openFilter === col}
        activeFilter={flagFilters[col] ? [flagFilters[col]] : []}
        onToggle={e => { e.stopPropagation(); setOpenFilter(p => p === col ? null : col) }}
        onSelect={vals => setFlagFilter(col, vals[0] ?? '')}
        onClear={() => setFlagFilter(col, '')}
        onClose={() => setOpenFilter(null)}
      />
    )
  }

  // One server page at a time; search is the API's own ?search=.
  const rows = data?.items ?? []
  const createCourseUnit = useCreateCourseUnit()
  const updateCourseUnit = useUpdateCourseUnit()
  const deleteCourseUnit = useDeleteCourseUnit()
  // A filter change keeps the old rows as placeholder data until the new
  // page arrives — show the loading row instead of the stale result.
  const loading = isLoading || searchPending || (isFetching && isPlaceholderData)

  // Reset back to page 1 whenever the (debounced) search term or a filter
  // changes — the previous page offset almost never lands on a valid page of
  // the new result set.
  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, flagFilters, programFilter])

  const pageItems = rows
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  // Deleting the last row of the last page leaves `page` past the end — step
  // back to the new last page instead of showing an empty table.
  useEffect(() => {
    if (data && !isPlaceholderData && page > totalPages) setPage(totalPages)
  }, [data, isPlaceholderData, page, totalPages])

  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? rows.slice(0, 8) : []

  function flagBadge(val: number) {
    return val
      ? <span className="badge badge-green"><i className="lni lni-checkmark"></i></span>
      : <span className="badge badge-red"><i className="lni lni-close"></i></span>
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div><div className="pg-title">Course Units Master (Curriculum)</div><div className="pg-sub">Define subjects per semester · Set Unit Type and Category · Attach approved syllabus · Configure assessment components</div></div>
          <div className="flex items-center gap-3 flex-wrap ml-auto mt-2 sm:mt-0">
            <PageHelpButton />
            <TableSearch
              className="w-56"
              placeholder="Search by code or name…"
              value={search}
              onChange={setSearch}
              results={searchMatches.map(r => ({ id: r.courseUnitGuid, primary: r.courseUnitCode, secondary: r.courseUnitName }))}
              loading={searchPending}
              minChars={MIN_SEARCH_CHARS}
              onSelect={(r) => openViewModal(r.id)}
            />
            {permissions.add && <button className="btn btn-primary" onClick={() => openModal('cu-new-modal')}><i className="lni lni-plus"></i> Add Course Unit</button>}
          </div>
        </div>
        {/* <div className="card mb-[14px]">
          <div className="card-hdr"><div className="card-title"><span className="ctitle-icon"><i className="lni lni-key"></i></span> Unit Type → Assessment Component Rules</div></div>
          <div className="g4">
            <div className="p-3 bg-b50 border-b100 rounded-[var(--rsm)]" style={{ border: '1.5px solid' }}><div className="font-bold text-b700 mb-[6px]" style={{ fontSize: 'var(--fs-xs)' }}><i className="lni lni-book"></i> THEORY</div><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>Internal Assessment: <strong>CW + CBT</strong></div><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>University Assessment: <strong>UE Paper</strong></div></div>
            <div className="p-3 bg-[var(--green-bg)] rounded-[var(--rsm)]" style={{ border: '1.5px solid var(--green-bd)' }}><div className="font-bold text-clr-green mb-[6px]" style={{ fontSize: 'var(--fs-xs)' }}><i className="lni lni-microscope"></i> PRACTICAL</div><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>Internal Assessment: <strong>CW only</strong> (no CBT)</div><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>University Assessment: <strong>Practical Exam</strong></div></div>
            <div className="p-3 bg-[var(--amber-bg)] rounded-[var(--rsm)]" style={{ border: '1.5px solid var(--amber-bd)' }}><div className="font-bold text-clr-amber mb-[6px]" style={{ fontSize: 'var(--fs-xs)' }}><i className="lni lni-bulb"></i> COMBINED</div><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>Theory IA: <strong>CW + CBT</strong></div><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>Practical: <strong>No IA</strong>, separate exam only</div></div>
            <div className="p-3 bg-[var(--purple-bg)] rounded-[var(--rsm)]" style={{ border: '1.5px solid var(--purple-bd)' }}><div className="font-bold mb-[6px]" style={{ fontSize: 'var(--fs-xs)', color: 'var(--purple)' }}><i className="lni lni-rocket"></i> PROJECT</div><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>Student-led work (internship / project)</div><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--g700)' }}>Evaluated after set timeframe (e.g. 2 months)</div></div>
          </div>
        </div> */}
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-book"></i></span> Course Unit Master</div>
            <div>
              <SearchSelect
                className="w-64 text-[var(--fs-sm)]"
                placeholder="All Programmes"
                options={programOptions}
                value={programFilter}
                onOpenChange={setProgramPickerOpen}
                isLoading={programQuery.isLoading}
                onChange={setProgramFilter}
              />
              <FieldError msg={optionsLoadError('programmes', programQuery.isError, programQuery.error)} />
            </div>
            {/* Semester / Type filters and Export hidden per request (2026-10-15).
            <div className="flex gap-2">
              <SearchSelect
                className="w-auto text-[var(--fs-sm)]"
                placeholder="All Semesters"
                options={['Semester 1', 'Semester 2', 'Semester 3']}
              />
              <SearchSelect
                className="w-auto text-[var(--fs-sm)]"
                placeholder="All Types"
                options={['Theory', 'Practical', 'Combined', 'Project']}
              />
              {permissions.export && <button className="btn btn-neu btn-sm"><i className="lni lni-upload"></i> Export</button>}
            </div> */}
          </div>
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th>Code</th>
                  <th>Unit Name</th>
                  <th>Credits</th>
                  <th>Chapters</th>
                  {flagTh('Mid', 'mid')}
                  {flagTh('CW', 'cw')}
                  {flagTh('CA', 'ca')}
                  <th>Syllabus</th>
                </tr>
              </thead>
              <tbody>
                {loading
                  ? <TableLoadingState colSpan={999} />
                  : isError && !data
                  ? <TableErrorState colSpan={999} title="Couldn't load course units" error={readableError(error) ? error : undefined} onRetry={() => { void refetch() }} />
                  : pageItems.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!debouncedSearch || hasListFilters} onClearFilters={() => { setSearch(''); clearListFilters() }} />
                    : null}
                {!loading && pageItems.map((r) => (
                  <tr key={r.courseUnitGuid}>
                    <td>
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.courseUnitGuid)}><i className="lni lni-eye"></i> View</button>
                        {r.syllabus && (
                          <>
                            <button className="btn btn-neu btn-sm" disabled={syllabusLoadingGuid === r.courseUnitGuid} onClick={() => handleSyllabus(r.courseUnitGuid, 'view')}><i className="lni lni-files"></i> View Syllabus</button>
                            <button className="btn btn-neu btn-sm" disabled={syllabusLoadingGuid === r.courseUnitGuid} onClick={() => handleSyllabus(r.courseUnitGuid, 'download')}><i className="lni lni-download"></i> Download Syllabus</button>
                          </>
                        )}
                        {permissions.edit && <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r.courseUnitGuid)}><i className="lni lni-pencil"></i> Edit</button>}
                        {permissions.delete && <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}><i className="lni lni-trash-can"></i> Delete</button>}
                      </ActionMenu>
                    </td>
                    <td className="font-mono text-b700" style={{ fontSize: 'var(--fs-xs)' }}>{r.courseUnitCode}</td>
                    <td><strong>{r.courseUnitName}</strong></td>
                    <td>{r.maxCredits}</td>
                    <td>{r.chapterCount ?? '—'}</td>
                    <td>{flagBadge(r.mid)}</td>
                    <td>{flagBadge(r.cw)}</td>
                    <td>{flagBadge(r.ca)}</td>
                    <td>
                      {/* Status only — View / Download Syllabus live in the row's action menu. */}
                      {syllabusLoadingGuid === r.courseUnitGuid
                        ? <span className="badge badge-blue"><i className="lni lni-reload spin"></i> Loading…</span>
                        : r.syllabus
                          ? <span className="badge badge-green"><i className="lni lni-checkmark"></i> Attached</span>
                          : <span className="badge badge-red"><i className="lni lni-warning"></i> Missing</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="course units" onPageChange={setPage} />
        </div>
      </div>
      <CourseUnitFormModal
        mode="new"
        isOpen={openModals.has('cu-new-modal')}
        onClose={() => closeModal('cu-new-modal')}
        showToast={showToast}
        courseUnitGuid={null}
        createCourseUnit={createCourseUnit}
        updateCourseUnit={updateCourseUnit}
      />
      <CourseUnitFormModal
        mode="edit"
        isOpen={openModals.has('cu-edit-modal')}
        onClose={() => closeModal('cu-edit-modal')}
        showToast={showToast}
        courseUnitGuid={editingCourseUnitGuid}
        createCourseUnit={createCourseUnit}
        updateCourseUnit={updateCourseUnit}
      />
      <ViewCourseUnitModal
        canEdit={permissions.edit}
        onEdit={() => { setEditingCourseUnitGuid(viewingCourseUnitGuid); switchRecord('view-course-unit-modal', 'cu-edit-modal') }}
        isOpen={openModals.has('view-course-unit-modal')}
        onClose={() => closeModal('view-course-unit-modal')}
        showToast={showToast}
        courseUnitGuid={viewingCourseUnitGuid}
      />
      <ElectiveSelectModal isOpen={openModals.has('elective-select-modal')} onClose={() => closeModal('elective-select-modal')} showToast={showToast} />
      <DocumentPreviewModal
        isOpen={!!syllabusPreview}
        onClose={() => setSyllabusPreview(null)}
        url={syllabusPreview?.url ?? null}
        title={syllabusPreview?.title}
      />
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.courseUnitCode}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this course unit. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteCourseUnit.isPending} onClick={confirmDeleteCourseUnit}>
                <i className="lni lni-trash-can"></i> {deleteCourseUnit.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
