'use client'
import { useEffect, useState } from 'react'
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
import { useEnquiryFollowUpsByAdvisor, useCreateEnquiryFollowUp } from '@/hooks/admission/useEnquiryFollowUps'
import { useUpdateEnquiry } from '@/hooks/admission/useEnquiries'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useMenuPagePermissions, usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// master pages' search boxes.
const MIN_SEARCH_CHARS = 2

function nameBadge(name: string | null, cls: string) {
  if (!name) return <span className="badge badge-grey">—</span>
  return <span className={`badge ${cls}`}>{name}</span>
}

export default function EnquiryFollowupPage() {
  const router = useRouter()
  const permissions = usePagePermissions()
  // Convert → Application Payment: only when the user can add a payment there
  // (docs/CROSS_PAGE_ACTION_PERMISSIONS.md).
  const canConvert = !!useMenuPagePermissions('/admission/payment')?.add
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)
  const [selectedFollowUp, setSelectedFollowUp] = useState<InitialFollowUpData | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [debouncedSearch, setDebouncedSearch] = useState('')

  useEffect(() => {
    const trimmed = search.trim()
    if (trimmed.length < MIN_SEARCH_CHARS) { setDebouncedSearch(''); return }
    const t = setTimeout(() => setDebouncedSearch(trimmed), 400)
    return () => clearTimeout(t)
  }, [search])

  // Programme Interest column filter → ?programGuid= (exact match, server-side).
  // Options from GET /program-master/dropdown, fetched once the filter opens.
  const [programGuid, setProgramGuid] = useState('')
  const [programFilterOpen, setProgramFilterOpen] = useState(false)
  // Campus filter → ?campusGuid=. It also narrows the Programme options, and
  // picking another campus clears the Programme.
  const [campusGuid, setCampusGuid] = useState('')
  const { data: campuses = [], isLoading: campusesLoading } = useCampusDropdown()
  const campusOptions = [{ value: '', label: 'All Campuses' }, ...campuses.map(c => ({ value: c.campusGuid, label: c.campusName }))]
  function pickCampus(v: string) { if (v && v !== campusGuid) setProgramGuid(''); setCampusGuid(v); setPage(1) }
  const { data: programs = [], isLoading: programsLoading } = useProgramDropdown(undefined, programFilterOpen || !!programGuid, campusGuid)
  const programOptions = programs.map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` }))

  const { data, isLoading, isFetching, isError, error, refetch } = useEnquiryFollowUpsByAdvisor(page, PAGE_SIZE, debouncedSearch, programGuid, campusGuid)
  const rows = data?.items ?? []
  const updateEnquiry = useUpdateEnquiry('enquiry-followups')
  const createFollowUp = useCreateEnquiryFollowUp('enquiry-followups')

  function resolveProgramName(row: { programName: string | null; programCode: string | null }) {
    return row.programName ?? row.programCode ?? '—'
  }

  const searchTrimmed = search.trim()
  const searchPending = searchTrimmed.length >= MIN_SEARCH_CHARS && (debouncedSearch !== searchTrimmed || isFetching)
  // The server does the matching, so the dropdown just shows its first results.
  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? rows.slice(0, 8) : []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch])

  // Logging a follow-up can take the only row on the last page off this list.
  useEffect(() => {
    if (data && page > totalPages) setPage(totalPages)
  }, [data, page, totalPages])

  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  function openModal(id: string) { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }

  function openViewModal(guid: string) {
    setViewingGuid(guid)
    openModal('enquiry-assign-modal')
    setSearch('')
  }

  function handleCreateFollowUp(r: typeof rows[number]) {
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
    <div id="page-enquiry-followup">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Enquiry Followup</h1>
          <p className="text-sm text-g500 mt-0.5">Track &amp; log follow-ups allocated to staff</p>
        </div>
        <PageHelpButton />
      </div>


      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <h2 className="text-base font-semibold text-g800">Allocated Follow-ups</h2>
          <div className="flex gap-2 flex-wrap">
            <TableSearch
              className="w-56"
              placeholder="Search by name, ref, mobile, email…"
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
            <thead><tr><th style={{ width: 48 }}></th><th>Enq. Ref</th><th>Student Name</th><GuidColumnFilter
              single
              label="Programme Interest"
              options={programOptions}
              isLoading={programsLoading}
              isOpen={programFilterOpen}
              activeFilter={programGuid ? [programGuid] : []}
              onToggle={e => { e.stopPropagation(); setProgramFilterOpen(o => !o) }}
              onSelect={vals => { setProgramGuid(vals[0] ?? ''); setPage(1); setProgramFilterOpen(false) }}
              onClear={() => { setProgramGuid(''); setPage(1); setProgramFilterOpen(false) }}
              onClose={() => setProgramFilterOpen(false)}
            /><th>Enquiry Status</th><th>Follow-up Status</th><th>Source</th><th>Next Follow-up</th></tr></thead>
            <tbody>
              {(isLoading || searchPending)
                ? <TableLoadingState colSpan={999} />
                : isError
                  ? <TableErrorState colSpan={999} title="Couldn't load your follow-ups" error={error} onRetry={() => refetch()} />
                : rows.length === 0
                  ? <EmptyState colSpan={999} hasFilters={!!search.trim() || !!programGuid || !!campusGuid} onClearFilters={() => { setSearch(''); setProgramGuid(''); setCampusGuid(''); setPage(1) }} />
                  : null}
              {!(isLoading || searchPending) && !isError && rows.map(r => (
                <tr key={r.enquiryGuid}>
                  <td>
                    <ActionMenu>
                      {canConvert && <button className="btn btn-neu btn-sm" onClick={() => router.push(`/admission/payment?enquiryGuid=${r.enquiryGuid}`)}><i className="lni lni-arrow-right" /> Convert</button>}
                      {permissions.edit && (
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
            <span>Page {page} of {totalPages} · {totalCount.toLocaleString()} follow-ups</span>
            <div className="flex gap-2">
              <button className="btn btn-neu btn-sm" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                <i className="lni lni-chevron-left" /> Previous
              </button>
              <button className="btn btn-neu btn-sm" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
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
        scope="enquiry-followups"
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
