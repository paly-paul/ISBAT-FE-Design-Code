'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { SearchSelect } from '@/components/SearchSelect'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { EnquiryAssignModal } from '@/components/modals/admission/EnquiryAssignModal'
import { NewFollowUpLogModal, InitialFollowUpData } from '@/components/modals/admission/NewFollowUpLogModal'
import { useEnquiryFollowUps, useAllEnquiryFollowUps, useCreateEnquiryFollowUp, EnquiryFollowUpListItem } from '@/hooks/admission/useEnquiryFollowUps'
import { useUpdateEnquiry } from '@/hooks/admission/useEnquiries'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useEnquiryStatusesDropdown } from '@/hooks/config/useEnquiryStatuses'
import { useFollowUpStatusesDropdown } from '@/hooks/config/useFollowUpStatuses'
import { useEnquirySourceMastersDropdown } from '@/hooks/admission/useEnquirySourceMasters'
import { useMenuPagePermissions, usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// master pages' search boxes.
const MIN_SEARCH_CHARS = 2

type ColKey = 'programme' | 'enquiryStatus' | 'followUpStatus' | 'source'

interface FilterOptionEntry {
  value: string
  label: string
  aliases: string[]
}

function buildFilterEntries(
  masters: { name: string; code?: string | null }[],
  rowValues: (string | null | undefined)[],
): FilterOptionEntry[] {
  const entries: FilterOptionEntry[] = []
  const seenAlias = new Set<string>()
  const addEntry = (name: string, code?: string | null) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const lower = trimmed.toLowerCase()
    if (seenAlias.has(lower)) return
    const aliases = [lower]
    const c = code?.trim().toLowerCase()
    if (c) aliases.push(`${lower} (${c})`)
    aliases.forEach(a => seenAlias.add(a))
    entries.push({ value: trimmed, label: trimmed, aliases })
  }
  masters.forEach(m => addEntry(m.name, m.code))
  rowValues.forEach(v => { if (v) addEntry(v) })
  return entries.sort((a, b) => a.label.localeCompare(b.label))
}

function matchesFilterEntries(rowVal: string | null | undefined, selected: string[], entries: FilterOptionEntry[]): boolean {
  if (selected.length === 0) return true
  if (!rowVal) return false
  const lower = rowVal.trim().toLowerCase()
  return selected.some(sel => {
    if (sel.toLowerCase() === lower) return true
    const entry = entries.find(e => e.value === sel)
    return entry ? entry.aliases.includes(lower) : false
  })
}

function nameBadge(name: string | null, cls: string) {
  if (!name) return <span className="badge badge-grey">—</span>
  return <span className={`badge ${cls}`}>{name}</span>
}

export default function EnquiryFollowupMasterPage() {
  const router = useRouter()
  const permissions = usePagePermissions()
  // Convert → Application Payment: only when the user can add a payment there
  // (docs/CROSS_PAGE_ACTION_PERMISSIONS.md).
  const canConvert = !!useMenuPagePermissions('/admission/payment')?.add
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)
  const [selectedFollowUp, setSelectedFollowUp] = useState<InitialFollowUpData | null>(null)
  const [openColFilter, setOpenColFilter] = useState<ColKey | null>(null)
  const [programGuid, setProgramGuid] = useState('')
  const [enquiryStatusesSel, setEnquiryStatusesSel] = useState<string[]>([])
  const [followUpStatusesSel, setFollowUpStatusesSel] = useState<string[]>([])
  const [sourcesSel, setSourcesSel] = useState<string[]>([])
  // Campus filter → ?campusGuid=. It also narrows the Programme options, and
  // picking another campus clears the Programme.
  const [campusGuid, setCampusGuid] = useState('')
  const { data: campuses = [], isLoading: campusesLoading } = useCampusDropdown()
  const campusOptions = [{ value: '', label: 'All Campuses' }, ...campuses.map(c => ({ value: c.campusGuid, label: c.campusName }))]
  function pickCampus(v: string) { if (v && v !== campusGuid) setProgramGuid(''); setCampusGuid(v); setPage(1) }

  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  function openModal(id: string) { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }

  // Debounced so the backend's ?search= isn't hit on every keystroke, and
  // held at '' (falling back to the unfiltered/paginated list) until
  // MIN_SEARCH_CHARS is met — same convention as Skill/Batch/Employee
  // Master's search boxes.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const trimmed = search.trim()
    if (trimmed.length < MIN_SEARCH_CHARS) { setDebouncedSearch(''); return }
    const t = setTimeout(() => setDebouncedSearch(trimmed), 400)
    return () => clearTimeout(t)
  }, [search])

  // Programme Interest narrows server-side (?programGuid=); Enquiry Status,
  // Follow-up Status, and Source aren't filter params on
  // GET /enquiry-followup-master yet, so when any of those three is opened or
  // active we load the matching follow-up set across pages and slice cleanly.
  const hasClientFilters = enquiryStatusesSel.length > 0 || followUpStatusesSel.length > 0 || sourcesSel.length > 0
  const needAllRows = hasClientFilters || openColFilter === 'enquiryStatus' || openColFilter === 'followUpStatus' || openColFilter === 'source'

  const { data: programs = [], isLoading: programsLoading } = useProgramDropdown(undefined, openColFilter === 'programme' || !!programGuid, campusGuid)
  const { data: enquiryStatuses = [], isLoading: enquiryStatusesLoading } = useEnquiryStatusesDropdown(openColFilter === 'enquiryStatus' || enquiryStatusesSel.length > 0)
  const { data: followUpStatuses = [], isLoading: followUpStatusesLoading } = useFollowUpStatusesDropdown(openColFilter === 'followUpStatus' || followUpStatusesSel.length > 0)
  const { data: enquirySources = [], isLoading: sourcesLoading } = useEnquirySourceMastersDropdown(openColFilter === 'source' || sourcesSel.length > 0)

  const programOptions = useMemo(
    () => programs.map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })),
    [programs],
  )

  const pageQ = useEnquiryFollowUps(page, PAGE_SIZE, debouncedSearch, programGuid, !hasClientFilters, campusGuid)
  const { data, isLoading, isFetching } = pageQ
  const allQ = useAllEnquiryFollowUps(debouncedSearch, programGuid, needAllRows, campusGuid)
  const { data: allRows = [], isLoading: allRowsLoading } = allQ

  const enquiryStatusEntries = useMemo(
    () => buildFilterEntries(
      enquiryStatuses.map(s => ({ name: s.enquiryStatusName, code: s.enquiryStatusCode })),
      allRows.map(r => r.enquiryStatusName),
    ),
    [enquiryStatuses, allRows],
  )
  const followUpStatusEntries = useMemo(
    () => buildFilterEntries(
      followUpStatuses.map(s => ({ name: s.followUpStatusName, code: s.followUpStatusCode })),
      allRows.map(r => r.followUpStatusName),
    ),
    [followUpStatuses, allRows],
  )
  const sourceEntries = useMemo(
    () => buildFilterEntries(
      enquirySources.map(s => ({ name: s.enquirySourceName })),
      allRows.map(r => r.enquirySourceName),
    ),
    [enquirySources, allRows],
  )

  const filteredAllRows = useMemo(() => {
    if (!hasClientFilters) return []
    return allRows.filter(r =>
      matchesFilterEntries(r.enquiryStatusName, enquiryStatusesSel, enquiryStatusEntries) &&
      matchesFilterEntries(r.followUpStatusName, followUpStatusesSel, followUpStatusEntries) &&
      matchesFilterEntries(r.enquirySourceName, sourcesSel, sourceEntries))
  }, [hasClientFilters, allRows, enquiryStatusesSel, followUpStatusesSel, sourcesSel, enquiryStatusEntries, followUpStatusEntries, sourceEntries])

  const totalCount = hasClientFilters ? filteredAllRows.length : (data?.totalCount ?? 0)
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const rows = hasClientFilters
    ? filteredAllRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
    : (data?.items ?? [])

  const searchTrimmed = search.trim()
  const searchPending = searchTrimmed.length >= MIN_SEARCH_CHARS && (debouncedSearch !== searchTrimmed || (hasClientFilters ? allRowsLoading : isFetching))
  const tableLoading = (hasClientFilters ? allRowsLoading : isLoading) || searchPending
  // Whichever list the table is showing failed to load.
  const listQ = hasClientFilters ? allQ : pageQ

  // Reset back to page 1 whenever the (debounced) search term changes — the
  // previous page offset almost never lands on a valid page of the newly-
  // filtered result set.
  useEffect(() => {
    setPage(1)
  }, [debouncedSearch])

  const updateEnquiry = useUpdateEnquiry('enquiry-followup-master')
  const createFollowUp = useCreateEnquiryFollowUp('enquiry-followup-master')

  function resolveProgramName(row: { programGuid: string | null; programName: string | null }) {
    return row.programName ?? '—'
  }

  const pageItems = rows
  const hasFilters = !!search.trim() || !!programGuid || !!campusGuid || hasClientFilters

  function clearAllFilters() {
    setSearch('')
    setProgramGuid('')
    setCampusGuid('')
    setEnquiryStatusesSel([])
    setFollowUpStatusesSel([])
    setSourcesSel([])
    setPage(1)
  }

  function multiColFilter(key: Exclude<ColKey, 'programme'>, label: string, entries: FilterOptionEntry[], value: string[], set: (vals: string[]) => void, loading: boolean) {
    return (
      <GuidColumnFilter
        label={label}
        options={entries}
        isLoading={loading && entries.length === 0}
        isOpen={openColFilter === key}
        activeFilter={value}
        onToggle={e => { e.stopPropagation(); setOpenColFilter(v => v === key ? null : key) }}
        onSelect={vals => { set(vals); setPage(1); setOpenColFilter(null) }}
        onClear={() => { set([]); setPage(1); setOpenColFilter(null) }}
        onClose={() => setOpenColFilter(null)}
      />
    )
  }

  // Live preview shown in the search dropdown as the user types — reads the
  // same server-scoped rows, capped to a handful. Empty below
  // MIN_SEARCH_CHARS, matching TableSearch's own minChars gate on when the
  // dropdown is even allowed to open.
  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? rows.slice(0, 8) : []

  // "Add Follow-up" needs a full enquiry picker to search across — the main
  // table above is now paginated 10-at-a-time and can't supply that.
  // NewFollowUpLogModal fetches its own picker list now (scroll-to-load-more,
  // no cap) via useEnquiryFollowUpsInfinite, only while it's actually open —
  // see that hook's own comment for why it deliberately doesn't do a live
  // server-side search the way the main table's search box above does.
  function openViewModal(guid: string) {
    setViewingGuid(guid)
    openModal('enquiry-assign-modal')
    setSearch('')
  }

  function handleCreateFollowUp(r: EnquiryFollowUpListItem) {
    setSelectedFollowUp({
      enquiryGuid: r.enquiryGuid,
      enquiryCode: r.enquiryCode,
      studentName: r.studentName,
      enquiryStatusName: r.enquiryStatusName,
      followUpStatusName: r.followUpStatusName,
      nextFollowDate: r.nextFollowDate,
    })
    openModal('new-followup-log-modal')
  }

  return (
    <div id="page-enquiry-followup-master">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Enquiry Followup Master</h1>
          <p className="text-sm text-g500 mt-0.5">Follow-up status &amp; next contact date across all enquiries</p>
        </div>
        <div className="flex items-center gap-[10px] flex-wrap">
          <PageHelpButton />
          {permissions.add && (
            <div className="flex gap-2">
              <button
                className="btn btn-primary"
                onClick={() => {
                  setSelectedFollowUp(null)
                  openModal('new-followup-log-modal')
                }}
              >
                <i className="lni lni-plus" /> Add Follow-up
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Only Total Enquiries is wired to real data (totalCount) — the old
          Unallocated/Due Today/High Priority tiles depended on assignedTo
          and priority fields that don't exist on the real
          EnquiryFollowUpListDto, so they're dropped rather than faked. */}
      <div className="stats-row">
        <div className="stat-card">
          {/* Counts enquiries still in follow-up (one row per enquiry), not
              follow-up logs — it drops when a follow-up closes an enquiry. */}
          <div className="flex items-center gap-2 mb-1"><i className="lni lni-users text-b500" /><span className="text-sm text-g500">Enquiries in Follow-up</span></div>
          <p className="text-2xl font-semibold text-g900">{totalCount.toLocaleString()}</p>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <h2 className="text-base font-semibold text-g800">Follow-up Register</h2>
          <div className="flex gap-2 flex-wrap">
            <TableSearch
              className="w-56"
              placeholder="Search by name, ref, mobile or email…"
              value={search}
              onChange={setSearch}
              results={searchMatches.map(r => ({ id: r.enquiryGuid, primary: r.enquiryCode, secondary: r.studentName }))}
              loading={searchPending}
              minChars={MIN_SEARCH_CHARS}
              onSelect={(r) => openViewModal(r.id)}
            />
            <SearchSelect className="w-44" options={campusOptions} value={campusGuid} onChange={pickCampus} isLoading={campusesLoading} />
          </div>
        </div>
        <ScrollTable>
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Enq. Ref</th>
                <th>Student Name</th>
                <GuidColumnFilter
                  single
                  label="Programme Interest"
                  options={programOptions}
                  isLoading={programsLoading}
                  isOpen={openColFilter === 'programme'}
                  activeFilter={programGuid ? [programGuid] : []}
                  onToggle={e => { e.stopPropagation(); setOpenColFilter(v => v === 'programme' ? null : 'programme') }}
                  onSelect={vals => { setProgramGuid(vals[0] ?? ''); setPage(1); setOpenColFilter(null) }}
                  onClear={() => { setProgramGuid(''); setPage(1); setOpenColFilter(null) }}
                  onClose={() => setOpenColFilter(null)}
                />
                {multiColFilter('enquiryStatus', 'Enquiry Status', enquiryStatusEntries, enquiryStatusesSel, setEnquiryStatusesSel, enquiryStatusesLoading)}
                {multiColFilter('followUpStatus', 'Follow-up Status', followUpStatusEntries, followUpStatusesSel, setFollowUpStatusesSel, followUpStatusesLoading)}
                {multiColFilter('source', 'Source', sourceEntries, sourcesSel, setSourcesSel, sourcesLoading)}
                <th>Next Follow-up</th>
              </tr>
            </thead>
            <tbody>
              {tableLoading
                ? <TableLoadingState colSpan={999} />
                : listQ.isError
                  ? <TableErrorState colSpan={999} title="Couldn't load follow-ups" error={listQ.error} onRetry={() => listQ.refetch()} />
                : pageItems.length === 0
                  ? <EmptyState colSpan={999} hasFilters={hasFilters} onClearFilters={clearAllFilters} />
                  : null}
              {!tableLoading && !listQ.isError && pageItems.map(r => (
                <tr key={r.enquiryGuid}>
                  <td>
                    <ActionMenu>
                      {canConvert && <button className="btn btn-neu btn-sm" onClick={() => router.push(`/admission/payment?enquiryGuid=${r.enquiryGuid}`)}><i className="lni lni-arrow-right" /> Convert</button>}
                      {permissions.add && (
                        <button className="btn btn-neu btn-sm" onClick={() => handleCreateFollowUp(r)}>
                          <i className="lni lni-phone" /> Create Follow-up Status
                        </button>
                      )}
                      <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.enquiryGuid)}><i className="lni lni-eye" /> View</button>
                    </ActionMenu>
                  </td>
                  <td className="font-mono text-sm">{r.enquiryCode}</td>
                  <td>{r.studentName}</td>
                  <td>{resolveProgramName(r)}</td>
                  <td>{nameBadge(r.enquiryStatusName, 'badge-amber')}</td>
                  <td>{nameBadge(r.followUpStatusName, 'badge-blue')}</td>
                  <td>{nameBadge(r.enquirySourceName, 'badge-grey')}</td>
                  <td className="text-sm text-g600">{r.nextFollowDate ? r.nextFollowDate.slice(0, 10) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>

        {totalCount > 0 && (
          <div className="flex items-center justify-between mt-3" style={{ fontSize: 12.5, color: 'var(--g500)' }}>
            <span>Page {safePage} of {totalPages} · {totalCount.toLocaleString()} follow-ups</span>
            <div className="flex gap-2">
              <button className="btn btn-neu btn-sm" disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                <i className="lni lni-chevron-left" /> Previous
              </button>
              <button className="btn btn-neu btn-sm" disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
                Next <i className="lni lni-chevron-right" />
              </button>
            </div>
          </div>
        )}
      </div>

      <EnquiryAssignModal
        isOpen={openModals.has('enquiry-assign-modal')}
        onClose={() => closeModal('enquiry-assign-modal')}
          canAssign={!!permissions.assign}
        showToast={showToast}
        enquiryGuid={viewingGuid}
        updateEnquiry={updateEnquiry}
        scope="enquiry-followup-master"
      />
      <NewFollowUpLogModal
        isOpen={openModals.has('new-followup-log-modal')}
        onClose={() => {
          closeModal('new-followup-log-modal')
          setSelectedFollowUp(null)
        }}
        showToast={showToast}
        createFollowUp={createFollowUp}
        initialData={selectedFollowUp}
      />
      <Toast toast={toast} />
    </div>
  )
}
