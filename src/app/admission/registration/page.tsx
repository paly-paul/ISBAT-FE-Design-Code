'use client'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { ScrollTable } from '@/components/ScrollTable'
import { TableSearch } from '@/components/TableSearch'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { EmptyState, TableErrorState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { OnboardModal } from '@/components/modals/admission/OnboardModal'
import { CompleteRegistrationModal } from '@/components/modals/admission/CompleteRegistrationModal'
import { Pagination } from '@/components/Pagination'
import { useAllRegistrarDeskApplications, useRegistrarDeskApplications, useRegistrarDeskCounts, RegisterStudentResponse } from '@/hooks/admission/useRegistrarDesk'
import { useCurrentAdmissionIntake } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { codeName } from '@/lib/codeName'

const PAGE_SIZE = 10

type ColKey = 'programme' | 'regFee'
type RegFeeFilter = '' | 'paid' | 'not-paid'

const REG_FEE_OPTIONS = [
  { value: 'paid', label: 'Paid' },
  { value: 'not-paid', label: 'Not Paid' },
]

// Not part of registrar-desk-api-docs.html — these earlier pipeline stages
// (App. Payment/Filing/Vetting counts) have no confirmed endpoint of their
// own here, kept as a decorative static strip same as before. Only "Reg.
// Payment"/"Registration" (this desk's own stage) are backed by real data
// below.
const REG_PIPELINE = [
  { label: 'App. Payment',  status: 'done',   note: '' },
  { label: 'App. Filing',   status: 'done',   note: '' },
  { label: 'Vetting',       status: 'done',   note: '' },
  { label: 'Reg. Payment',  status: 'active', note: 'Registrar checks fee' },
  { label: 'Registration',  status: '',       note: "Registrar's Desk" },
]

// "—" for null, blank, or the literal string "null" some admission endpoints send.
function orDash(value: string | null | undefined): string {
  const v = value?.trim()
  return v && v.toLowerCase() !== 'null' ? v : '—'
}

export default function RegistrationPage() {
  const permissions = usePagePermissions()
  const router = useRouter()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [selectedApplicationGuid, setSelectedApplicationGuid] = useState<string | null>(null)
  const [registeredResult, setRegisteredResult] = useState<RegisterStudentResponse | null>(null)
  const [registeredLetter, setRegisteredLetter] = useState<{ registrationTypeId: number; documentsVerified: boolean } | null>(null)
  const [search, setSearch] = useState('')
  // What the list is actually filtered by: the box value once typing pauses
  // for 300 ms, so the desk isn't refetched on every keystroke.
  const [committedSearch, setCommittedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [openColFilter, setOpenColFilter] = useState<ColKey | null>(null)
  const [programGuid, setProgramGuid] = useState('')
  const [regFeeFilter, setRegFeeFilter] = useState<RegFeeFilter>('')

  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  function openModal(id: string) { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }

  function updateSearch(value: string) { setSearch(value) }
  useEffect(() => {
    const t = setTimeout(() => { setCommittedSearch(search.trim()); setPage(1) }, 300)
    return () => clearTimeout(t)
  }, [search])

  // The registrar desk is current-admission-intake only (2026-10 handoff):
  // the list API returns nothing else, and detail/register reject other
  // intakes. So the old intake filter is gone — this just labels which
  // intake the desk is working on.
  const currentIntake = useCurrentAdmissionIntake()
  const noCurrentIntake = currentIntake.isSuccess && !currentIntake.data

  const { data: programs = [], isLoading: programsLoading } = useProgramDropdown(undefined, openColFilter === 'programme' || !!programGuid)
  const programOptions = useMemo(
    () => programs.map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` })),
    [programs],
  )

  const searchTrimmed = committedSearch
  // An App Ref No starts with "APP", "ADM", contains "/", or is digits (e.g. APP20261/7117, ADM-26-0019, 7117).
  const looksLikeAppRefNo = /^app/i.test(searchTrimmed) || /^adm/i.test(searchTrimmed) || searchTrimmed.includes('/') || /^\d+$/.test(searchTrimmed)

  // Route search by shape: a term that looks like an App Ref No goes to
  // appRefNo, everything else to studentName (same convention as /admission/vetting).
  // Sending both would cause the backend to AND them (and fail).
  const serverFilters = {
    appRefNo: looksLikeAppRefNo ? (searchTrimmed || undefined) : undefined,
    studentName: !looksLikeAppRefNo ? (searchTrimmed || undefined) : undefined,
    programGuid: programGuid || undefined,
    // No intakeGuid/intakeName — the server scopes to the current admission
    // intake itself (and returns an empty list for any other).
  }
  const hasRegFeeFilter = !!regFeeFilter
  const pageQ = useRegistrarDeskApplications(page, PAGE_SIZE, serverFilters, !hasRegFeeFilter)
  const { data, isLoading } = pageQ
  const allQ = useAllRegistrarDeskApplications(serverFilters, hasRegFeeFilter)
  const { data: allItems = [], isLoading: allLoading } = allQ
  // Whichever list the table is showing (one page, or all rows for the Reg. Fee filter).
  const listQ = hasRegFeeFilter ? allQ : pageQ
  const { data: counts } = useRegistrarDeskCounts()

  const filteredAllItems = useMemo(
    () => hasRegFeeFilter ? allItems.filter(r => r.regPaid === (regFeeFilter === 'paid')) : [],
    [hasRegFeeFilter, allItems, regFeeFilter],
  )
  const totalCount = hasRegFeeFilter ? filteredAllItems.length : (data?.totalCount ?? 0)
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  // Registering takes the applicant off the desk: when that was the last row
  // of the last page, step back to the new last page instead of an empty table.
  const listReady = hasRegFeeFilter ? !allLoading : !!data
  useEffect(() => {
    if (listReady && page > totalPages) setPage(totalPages)
  }, [listReady, page, totalPages])
  const items = hasRegFeeFilter
    ? filteredAllItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
    : (data?.items ?? [])
  const tableLoading = hasRegFeeFilter ? allLoading : isLoading
  const hasFilters = !!searchTrimmed || !!programGuid || hasRegFeeFilter

  function clearFilters() {
    setSearch('')
    setCommittedSearch('')
    setProgramGuid('')
    setRegFeeFilter('')
    setPage(1)
  }

  function colFilter(key: ColKey, label: string, options: { value: string; label: string }[], value: string, set: (v: string) => void, loading = false) {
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

  const searchMatches = committedSearch ? items.slice(0, 8) : []
  const colSpan = permissions.register ? 5 : 4

  function handleRegister(applicationGuid: string) {
    setSelectedApplicationGuid(applicationGuid)
    openModal('complete-registration-modal')
  }

  return (
    <div id="page-registration">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Registrar&rsquo;s Desk &mdash; Stage 4&ndash;5</h1>
          <p className="text-sm text-g500 mt-0.5">Registration payment verification &amp; final student registration</p>
        </div>
        <PageHelpButton />
      </div>

      <div className="pipeline mb-6">
        {REG_PIPELINE.map((step, i) => (
          <Fragment key={step.label}>
            <div className={`pip-step ${step.status}`}>
              <div className="pip-circle">{step.status === 'done' ? <i className="lni lni-checkmark" /> : i + 1}</div>
              <div className="pip-info">
                <div className="pip-label">{step.label}</div>
                {step.note && <div className="pip-desc">{step.note}</div>}
              </div>
            </div>
            {i < REG_PIPELINE.length - 1 && <div className={`pip-line ${step.status === 'done' ? 'done' : ''}`} />}
          </Fragment>
        ))}
      </div>

      <div className="g3 mb-6">
        <div className="stat-card [--b700:var(--green)] [--b400:#34d399]">
          <div className="stat-lbl">Ready to Register</div>
          <div className="stat-num text-clr-green">{(counts?.regFeePaidCount ?? 0).toLocaleString()}</div>
          <div className="stat-sub up">Reg. fee paid</div>
        </div>
        <div className="stat-card [--b700:var(--amber)] [--b400:#fbbf24]">
          <div className="stat-lbl">Awaiting Reg. Payment</div>
          <div className="stat-num text-clr-amber">{(counts?.regFeeNotPaidCount ?? 0).toLocaleString()}</div>
          <div className="stat-sub warn">Fee outstanding</div>
        </div>
        <div className="stat-card [--b700:var(--gold)] [--b400:#f59e0b]">
          <div className="stat-lbl">Registered This Intake</div>
          <div className="stat-num text-clr-gold">{(counts?.registeredCount ?? 0).toLocaleString()}</div>
        </div>
      </div>

      <div className="card mb-6">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <h2 className="text-base font-semibold text-g800">Provisionally Admitted &mdash; Awaiting Final Registration</h2>
          <div className="flex items-center gap-3 flex-wrap">
            <TableSearch
              className="w-64"
              placeholder="Search App. Ref / Student…"
              value={search}
              onChange={updateSearch}
              results={searchMatches.map(r => ({ id: r.applicationGuid, primary: r.appRefNo, secondary: r.studentName }))}
              // Picking a suggestion opens that registration straight away.
              onSelect={permissions.register ? (r => { updateSearch(r.primary); handleRegister(r.id) }) : undefined}
            />
            {currentIntake.data && (
              <span
                className="badge badge-blue"
                style={{ padding: '6px 10px', gap: 6 }}
                title="The registrar desk only works on the current admission intake"
              >
                <i className="lni lni-lock" aria-hidden="true" /> Intake: {currentIntake.data.intakeCode} — {currentIntake.data.description}
              </span>
            )}
          </div>
        </div>
        {noCurrentIntake && (
          <div className="warn-box mb-4" role="note">
            <i className="lni lni-warning" aria-hidden="true" style={{ marginTop: 2 }} />
            <span>No current admission intake is configured, so there&apos;s nothing to register. Set one in Academic › Intake Master.</span>
          </div>
        )}
        <ScrollTable>
          <table>
            <thead>
              <tr>
                {permissions.register && <th><span className="sr-only">Actions</span></th>}
                <th>App. Ref</th>
                <th>Student Name</th>
                {colFilter('programme', 'Programme', programOptions, programGuid, setProgramGuid, programsLoading)}
                {colFilter('regFee', 'Reg. Fee', REG_FEE_OPTIONS, regFeeFilter, v => setRegFeeFilter(v as RegFeeFilter))}
              </tr>
            </thead>
            <tbody>
              {tableLoading
                ? <TableLoadingState colSpan={colSpan} />
                : listQ.isError
                  ? <TableErrorState colSpan={colSpan} title="Couldn't load applicants" error={listQ.error} onRetry={() => listQ.refetch()} />
                : items.length === 0
                  ? <EmptyState
                      colSpan={colSpan}
                      title={hasFilters ? undefined : 'No one waiting to register'}
                      subtitle={hasFilters ? undefined : 'Applicants approved at vetting for this intake will show here.'}
                      hasFilters={hasFilters}
                      onClearFilters={clearFilters}
                    />
                  : null}
              {!listQ.isError && items.map(r => (
                <tr key={r.applicationGuid}>
                  {/* Register is no longer gated on r.regPaid (per request,
                      2026-09-10) — Reg. Fee is shown as information only.
                      It creates a student and can't be undone, so it needs
                      the page's register permission. A direct button now: the
                      one-item Actions menu cost an extra click per row. */}
                  {permissions.register && (
                    <td>
                      <button type="button" className="btn btn-neu btn-sm" onClick={() => handleRegister(r.applicationGuid)} aria-label={`Register ${orDash(r.studentName)}`}>
                        <i className="lni lni-graduation" aria-hidden="true" /> Register
                      </button>
                    </td>
                  )}
                  <td className="text-sm tabular-nums">{orDash(r.appRefNo)}</td>
                  <td>
                    {permissions.register
                      ? <button type="button" className="vd-name-btn" onClick={() => handleRegister(r.applicationGuid)}>{orDash(r.studentName)}</button>
                      : <span className="font-semibold text-g900">{orDash(r.studentName)}</span>}
                  </td>
                  <td>{orDash(codeName(r.programCode, r.programName))}</td>
                  <td><span className={r.regPaid ? 'badge badge-green' : 'badge badge-red'}>{r.regPaid ? 'Paid' : 'Not Paid'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
        <Pagination page={safePage} totalPages={totalPages} totalCount={totalCount} itemLabel="applicants" onPageChange={setPage} />
      </div>

      <CompleteRegistrationModal
        isOpen={openModals.has('complete-registration-modal')}
        onClose={() => closeModal('complete-registration-modal')}
        showToast={showToast}
        applicationGuid={selectedApplicationGuid}
        canPrintLetter={permissions.print}
        onRegistered={(result, letter) => {
          setRegisteredResult(result)
          setRegisteredLetter(letter)
          closeModal('complete-registration-modal')
          openModal('onboard-modal')
        }}
      />
      <OnboardModal
        isOpen={openModals.has('onboard-modal')}
        onClose={() => closeModal('onboard-modal')}
        showToast={showToast}
        result={registeredResult}
        letter={registeredLetter}
        canPrintLetter={permissions.print}
        nav={id => router.push('/admission/' + id)}
      />
      <Toast toast={toast} />
    </div>
  )
}
