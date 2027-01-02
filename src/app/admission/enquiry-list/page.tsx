'use client'
import { useState } from 'react'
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
import { EnquiryFormModal } from '@/components/modals/admission/EnquiryFormModal'
import { EnquiryAssignModal } from '@/components/modals/admission/EnquiryAssignModal'
import type { Enquiry } from '@/hooks/admission/useEnquiries'
import { useEnquiries, useEnquiryCounts, useUpdateEnquiry } from '@/hooks/admission/useEnquiries'
import { useEnquirySourceMastersDropdown } from '@/hooks/admission/useEnquirySourceMasters'
import { useRecordPopups } from '@/hooks/useRecordPopups'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useEnquiryStatusesDropdown } from '@/hooks/config/useEnquiryStatuses'
import { useMenuPagePermissions, usePagePermissions } from '@/hooks/users/usePagePermissions'
import { formatEnquiryPhone } from '@/lib/api/admission/enquiry'

// Real server-side pagination — only DISPLAY_PAGE_SIZE rows are ever
// requested for the page currently on screen (see useEnquiries), not the
// whole ~11k-row table in one shot. Every filter goes to the server
// (get-enquiries.md): search, Intake, Status and Campus above the table, and
// the Programme Interest / Channel column filters (programGuid /
// enquirySourceName, 2026-11-30) — so totalCount and paging cover them all.
const DISPLAY_PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// master pages' search boxes.
const MIN_SEARCH_CHARS = 2

// The status name comes from the row's own enquiryStatusName (the list
// response carries it); resolving enquiryStatusGuid against the Enquiry
// Status master is only a fallback when it's missing. That master is still
// loaded either way — it supplies the Status filter's options.
function statusBadge(statusName: string | undefined) {
  if (!statusName) return <span className="badge badge-grey">—</span>
  return <span className="badge badge-blue">{statusName}</span>
}

// Channel shows enquirySourceName (the Enquiry Source master, e.g.
// "Instagram"). The list response no longer carries sourceName at all
// (confirmed live 2026-10-16), so it's only a fallback now.
function sourceBadge(r: Enquiry) {
  return <span className="badge badge-grey">{r.enquirySourceName || r.sourceName || '—'}</span>
}

export default function EnquiryListPage() {
  const router = useRouter()
  const permissions = usePagePermissions()
  // Convert hands the enquiry to Application Payment to record its payment,
  // so it's offered only when that page is in the user's menu AND they can
  // add a payment there — otherwise it would land on a page they can't open,
  // or one with no form to submit.
  const paymentPermissions = useMenuPagePermissions('/admission/payment')
  const canConvert = !!paymentPermissions?.add
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  // Server-side filters on GET /enquiries — each narrows the whole dataset
  // and totalCount, so the page count and Next/Previous follow the filtered
  // set. '' = All (param left out). `channel` holds the enquirySourceGuid;
  // the list and the counts both get that source's name as
  // ?enquirySourceName=.
  const [channel, setChannel] = useState('')
  const [intakeGuid, setIntakeGuid] = useState('')
  const [statusGuid, setStatusGuid] = useState('')
  const [campusGuid, setCampusGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [openColFilter, setOpenColFilter] = useState<'programme' | 'channel' | 'status' | null>(null)
  const [page, setPage] = useState(1)

  const searchTrimmed = search.trim()
  // Server-side search (see getEnquiries) — only actually queried once the
  // term clears MIN_SEARCH_CHARS, same gate TableSearch's own dropdown uses,
  // so a 1-character keystroke doesn't fire a request against the full ~11k
  // row table.
  const activeSearch = searchTrimmed.length >= MIN_SEARCH_CHARS ? searchTrimmed : ''
  // Channel options come from the Enquiry Source master (not the rows), so
  // they cover every source, not just the ones on this page.
  const { data: enquirySources = [], isLoading: sourcesLoading } = useEnquirySourceMastersDropdown()
  const channelName = enquirySources.find(s => s.enquirySourceGuid === channel)?.enquirySourceName ?? ''
  const { data, isLoading: loading, isError, error, refetch, dataUpdatedAt } = useEnquiries(page, DISPLAY_PAGE_SIZE, activeSearch, statusGuid, intakeGuid, {
    programGuid: programGuid || undefined,
    campusGuid: campusGuid || undefined,
    enquirySourceName: channelName || undefined,
  })
  const updateEnquiry = useUpdateEnquiry()
  const rows = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / DISPLAY_PAGE_SIZE))
  const hasActiveFilters = !!search.trim() || !!channel || !!intakeGuid || !!statusGuid || !!campusGuid || !!programGuid

  // Stats-row summary — GET /api/v1/admissions/enquiries/counts, sent the
  // same filter values as the list above (get-enquiry-counts.md, 2026-12-03)
  // so the cards and the table agree. Status is deliberately left out: the
  // cards are statuses themselves, so with a status picked the Total card is
  // larger than the table's total. That's expected.
  const { data: counts, refetch: refetchCounts } = useEnquiryCounts({
    intakeGuid: intakeGuid || undefined,
    search: activeSearch || undefined,
    programGuid: programGuid || undefined,
    campusGuid: campusGuid || undefined,
    enquirySourceName: channelName || undefined,
  })

  // Closing View reloads the cards with the table, so the two still agree.
  const { openModals, closeModal, openRecord } = useRecordPopups({
    dataUpdatedAt,
    refetch: options => { void refetch(options); void refetchCounts(options) },
  })

  // Programme dropdown: resolves programName when a row lacks it. Fetched
  // only when a row needs it.
  const needsProgramLookup = rows.some(r => !r.programName && !!r.programGuid)
  const { data: programs = [] } = useProgramDropdown(undefined, needsProgramLookup)
  // Programme Interest filter options: the picked Campus's programmes, or all.
  const { data: filterPrograms = [], isLoading: programsLoading } = useProgramDropdown(undefined, openColFilter === 'programme' || !!programGuid, campusGuid)
  const programOptions = filterPrograms.map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` }))

  const { data: campuses = [], isLoading: campusesLoading } = useCampusDropdown()
  const campusOptions = [
    { value: '', label: 'All Campuses' },
    ...campuses.map(c => ({ value: c.campusGuid, label: c.campusName })),
  ]
  function resolveProgramName(row: { programGuid: string | null; programName: string | null }) {
    if (row.programName) return row.programName
    if (!row.programGuid) return '—'
    return programs.find(p => p.programGuid === row.programGuid)?.programName ?? '—'
  }

  // GET /intakes/dropdown — one cached call, filtered in the browser.
  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const intakeOptions = [
    { value: '', label: 'All Intakes' },
    ...intakes.map(i => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}` })),
  ]

  const { data: enquiryStatuses = [], isLoading: statusesLoading } = useEnquiryStatusesDropdown()
  function resolveStatusName(enquiryStatusGuid: string | null) {
    if (!enquiryStatusGuid) return undefined
    return enquiryStatuses.find(s => s.enquiryStatusGuid === enquiryStatusGuid)?.enquiryStatusName
  }
  const statusColOptions = enquiryStatuses.map(s => ({ value: s.enquiryStatusGuid, label: s.enquiryStatusName }))
  const statusOptions = [
    { value: '', label: 'All Statuses' },
    ...statusColOptions,
  ]

  const channelOptions = enquirySources.map(s => ({ value: s.enquirySourceGuid, label: s.enquirySourceName }))
  // Every filter is applied server-side (see useEnquiries above), so the
  // rows are already exactly this page of the filtered set.
  const pageItems = rows
  // Empty below MIN_SEARCH_CHARS, matching TableSearch's own minChars gate on
  // when the dropdown is even allowed to open.
  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? rows.slice(0, 8) : []
  // Another campus has other programmes, so picking one clears the Programme.
  function pickCampus(v: string) { if (v && v !== campusGuid) setProgramGuid(''); setCampusGuid(v); setPage(1) }
  function clearFilters() { setSearch(''); setChannel(''); setIntakeGuid(''); setStatusGuid(''); setCampusGuid(''); setProgramGuid(''); setPage(1) }

  // Single-select header filter — the API takes one value per param.
  function colFilter(key: 'programme' | 'channel' | 'status', label: string, options: { value: string; label: string }[], value: string, set: (v: string) => void, loading: boolean) {
    return (
      <GuidColumnFilter
        single
        label={label}
        options={options}
        isLoading={loading}
        isOpen={openColFilter === key}
        activeFilter={value ? [value] : []}
        onToggle={e => { e.stopPropagation(); setOpenColFilter(v => v === key ? null : key) }}
        onSelect={vals => { set(vals[0] ?? ''); setPage(1); setOpenColFilter(null) }}
        onClear={() => { set(''); setPage(1); setOpenColFilter(null) }}
        onClose={() => setOpenColFilter(null)}
      />
    )
  }

  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openViewModal(guid: string) {
    setViewingGuid(guid)
    openRecord('enquiry-assign-modal')
    setSearch('')
  }

  return (
    <div id="page-enquiry-list">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Enquiry List</h1>
          <p className="text-sm text-g500 mt-0.5">All enquiries across channels — walk-in, phone, online &amp; kiosk</p>
        </div>
        <div className="flex items-center gap-[10px] flex-wrap">
          <PageHelpButton />
          {/* <button className="btn btn-ghost" onClick={() => router.push('/admission/dashboard')}><i className="lni lni-arrow-left" /> Back</button> */}
          {/* {permissions.add && <button className="btn btn-primary" onClick={() => openModal('enquiry-form-modal')}><i className="lni lni-plus" /> New Enquiry</button>} */}
        </div>
      </div>

      {/* Backed by GET /api/v1/admissions/enquiries/counts — a dedicated
          summary endpoint, independent of the paginated list query, and
          scoped live to the same filters as the table (everything but
          status). */}
      <div className="stats-row">
        <div className="stat-card">
          <div className="flex items-center gap-2 mb-1"><i className="lni lni-users text-b500" /><span className="text-sm text-g500">Total Enquiries</span></div>
          <p className="text-2xl font-semibold text-g900">{counts ? counts.totalCount.toLocaleString() : '—'}</p>
        </div>
        <div className="stat-card">
          <div className="flex items-center gap-2 mb-1"><i className="lni lni-checkmark text-clr-green" /><span className="text-sm text-g500">Converted</span></div>
          <p className="text-2xl font-semibold text-g900">{counts ? counts.convertedCount.toLocaleString() : '—'}</p>
        </div>
        <div className="stat-card">
          <div className="flex items-center gap-2 mb-1"><i className="lni lni-timer text-clr-amber" /><span className="text-sm text-g500">Pending Follow-up</span></div>
          <p className="text-2xl font-semibold text-g900">{counts ? counts.pendingFollowUpCount.toLocaleString() : '—'}</p>
        </div>
        <div className="stat-card">
          <div className="flex items-center gap-2 mb-1"><i className="lni lni-close text-clr-red" /><span className="text-sm text-g500">Closed</span></div>
          <p className="text-2xl font-semibold text-g900">{counts ? counts.closedCount.toLocaleString() : '—'}</p>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <h2 className="text-base font-semibold text-g800">Enquiry Register</h2>
            <p className="text-xs text-g400 mt-0.5">{totalCount.toLocaleString()} total</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <TableSearch
              className="w-56"
              placeholder="Search enquiries…"
              value={search}
              onChange={v => { setSearch(v); setPage(1) }}
              results={searchMatches.map(r => ({ id: r.enquiryGuid, primary: r.enquiryCode, secondary: r.studentName }))}
              minChars={MIN_SEARCH_CHARS}
              // View is edit-gated below (same as the row action) — a picker
              // without edit rights just fills the search box instead, same
              // as TableSearch's own default behavior.
              onSelect={(r) => openViewModal(r.id)}
            />
            <SearchSelect
              className="w-44"
              options={campusOptions}
              value={campusGuid}
              onChange={pickCampus}
              isLoading={campusesLoading}
            />
            <SearchSelect
              className="w-40"
              options={intakeOptions}
              value={intakeGuid}
              onChange={v => { setIntakeGuid(v); setPage(1) }}
              isLoading={intakesLoading}
            />
            <SearchSelect className="w-40" options={statusOptions} value={statusGuid} onChange={v => { setStatusGuid(v); setPage(1) }} isLoading={statusesLoading} />
          </div>
        </div>
        <ScrollTable>
          <table>
            <thead><tr><th style={{ width: 48 }}></th><th>Enq. Ref</th><th>Name</th><th>Phone</th><th>Email</th>{colFilter('programme', 'Programme Interest', programOptions, programGuid, setProgramGuid, programsLoading)}{colFilter('channel', 'Channel', channelOptions, channel, setChannel, sourcesLoading)}<th>Date</th>{colFilter('status', 'Status', statusColOptions, statusGuid, setStatusGuid, statusesLoading)}</tr></thead>
            <tbody>
              {loading
                ? <TableLoadingState colSpan={999} />
                : isError
                  ? <TableErrorState colSpan={999} title="Couldn't load enquiries" error={error} onRetry={() => refetch()} />
                : pageItems.length === 0
                  ? <EmptyState colSpan={999} hasFilters={hasActiveFilters} onClearFilters={clearFilters} />
                  : null}
              {!isError && pageItems.map(r => (
                <tr key={r.enquiryGuid}>
                  <td>
                    <ActionMenu>
                      {canConvert && <button className="btn btn-neu btn-sm" onClick={() => router.push(`/admission/payment?enquiryGuid=${r.enquiryGuid}`)}><i className="lni lni-arrow-right" /> Convert</button>}
                      <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.enquiryGuid)}><i className="lni lni-eye" /> View</button>
                      {/* No "Verify Email" here any more: email is verified before
                          an enquiry can be created (2026-10), and the per-enquiry
                          verify endpoints were removed. Older unverified rows keep
                          their warning flag in the Email column. */}
                    </ActionMenu>
                  </td>
                  <td className="font-mono text-sm">{r.enquiryCode}</td>
                  <td>{r.studentName}</td>
                  <td className="text-sm text-g600">{formatEnquiryPhone(r)}</td>
                  <td className="text-sm text-g600">
                    {r.email}
                    {r.email && r.emailVerified === true && <span className="eq-email-flag ok" title="Email verified" aria-label="Email verified"><i className="lni lni-checkmark-circle" /></span>}
                    {r.email && r.emailVerified === false && <span className="eq-email-flag no" title="Email not verified" aria-label="Email not verified"><i className="lni lni-warning" /></span>}
                  </td>
                  <td>{resolveProgramName(r)}</td>
                  <td>{sourceBadge(r)}</td>
                  <td className="text-sm text-g600">{r.enquiryDate.slice(0, 10)}</td>
                  <td>{statusBadge(r.enquiryStatusName?.trim() || resolveStatusName(r.enquiryStatusGuid))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>

        {totalCount > 0 && (
          <div className="flex items-center justify-between mt-3" style={{ fontSize: 12.5, color: 'var(--g500)' }}>
            <span>
              Page {page} of {totalPages} · {totalCount.toLocaleString()} enquiries
            </span>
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

      {openModals.has('enquiry-form-modal') && (
        <EnquiryFormModal isOpen onClose={() => closeModal('enquiry-form-modal')} showToast={showToast} />
      )}
      {openModals.has('enquiry-assign-modal') && (
        <EnquiryAssignModal
          isOpen
          onClose={() => closeModal('enquiry-assign-modal')}
          // Support both `assign` (Permission Master's Enquiry List toggle) and `edit`.
          canAssign={!!(permissions.assign || permissions.edit)}
          showToast={showToast}
          enquiryGuid={viewingGuid}
          updateEnquiry={updateEnquiry}
        />
      )}
      <Toast toast={toast} />
    </div>
  )
}
