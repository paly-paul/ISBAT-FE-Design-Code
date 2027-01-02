'use client'
import { useEffect, useMemo, useState, Suspense } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { EmployeeFormModal, normalizeTitle } from '@/components/modals/employee/EmployeeFormModal'
import { ViewEmployeeModal } from '@/components/modals/employee/ViewEmployeeModal'
import { EmployeePermissionsFormModal } from '@/components/modals/employee/EmployeePermissionsFormModal'
import { Toast } from '@/components/Toast'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useBlockEmployee, useEmployeesPaged, usePendingEmployeeGuids, useUnblockEmployee } from '@/hooks/employee/useEmployees'
import { AuthError } from '@/lib/api/client'
import { EMPLOYEE_GENDERS, EMPLOYEE_STATUSES, EmployeeListItem, formatEmployeeGender, getEmployeeStatusInfo } from '@/lib/api/employee/employee'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { sameOriginApiUrl } from '@/lib/apiFileUrl'
import { PhotoZoom } from '@/components/PhotoLightbox'

const PAGE_SIZE = 10
const MIN_SEARCH_CHARS = 2
const STATUS_OPTIONS = EMPLOYEE_STATUSES.map(s => ({ value: s, label: s }))
const SEX_OPTIONS = EMPLOYEE_GENDERS.map((g, code) => ({ value: String(code), label: g }))

// Round photo beside the name; initials when there's no photo or the signed
// link fails to load (it expires after ~1 hour).
function EmployeeAvatar({ photoUrl, name, firstName, surname }: { photoUrl?: string | null; name: string; firstName: string; surname: string }) {
  const [failed, setFailed] = useState(false)
  const initials = `${firstName?.[0] ?? ''}${surname?.[0] ?? ''}`.toUpperCase() || '?'
  const size = 32
  const base: React.CSSProperties = { width: size, height: size, borderRadius: '50%', flexShrink: 0 }
  const src = sameOriginApiUrl(photoUrl)
  if (src && !failed) {
    return (
      <PhotoZoom src={src} name={name || 'Employee'} style={{ ...base, display: 'inline-flex' }}>
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} style={{ ...base, objectFit: 'cover', objectPosition: 'center 20%', border: '1px solid var(--g200)' }} />
      </PhotoZoom>
    )
  }
  return (
    <span aria-hidden="true" style={{ ...base, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--b50)', color: 'var(--b700)', fontSize: 12, fontWeight: 700 }}>
      {initials}
    </span>
  )
}

function EmployeeMasterContent() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const permissions = usePagePermissions()
  const canManagePermissions = permissions.assign ?? permissions.edit

  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const urlSearch = searchParams.get('search') ?? searchParams.get('q') ?? ''
  // Sex and Status header filters, run by the server across every page. Kept
  // in the URL with the page number so they change in one step. Anything else
  // in the URL is ignored: the server rejects unknown values.
  const statusFilter = EMPLOYEE_STATUSES.find(s => s === searchParams.get('status')) ?? null
  const sexFilter = SEX_OPTIONS.find(o => o.value === searchParams.get('sex'))?.value ?? null

  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [openFilter, setOpenFilter] = useState<'status' | 'sex' | null>(null)
  const [search, setSearch] = useState(urlSearch)
  const [debouncedSearch, setDebouncedSearch] = useState(urlSearch)

  const [editingEmployeeGuid, setEditingEmployeeGuid] = useState<string | null>(null)
  const [viewingEmployeeGuid, setViewingEmployeeGuid] = useState<string | null>(null)
  const [managingPermissionsEmployee, setManagingPermissionsEmployee] = useState<EmployeeListItem | null>(null)

  // Block / Unblock (both users.employee.edit). The list only has
  // isApproved: an approved row is Active, so it can be blocked; a
  // not-approved row is either Pending or Blocked (the list can't tell),
  // so it offers Unblock and the server 404s if it wasn't actually blocked.
  const block = useBlockEmployee()
  const unblock = useUnblockEmployee()
  const [accessAction, setAccessAction] = useState<{ kind: 'block' | 'unblock'; employee: EmployeeListItem } | null>(null)
  // Block / unblock outcome.
  const [result, setResult] = useState<ActionResult | null>(null)
  const accessBusy = block.isPending || unblock.isPending

  function employeeLabel(e: EmployeeListItem) {
    return `${normalizeTitle(e.title)} ${e.empName}`.trim()
  }

  function confirmAccessAction() {
    if (!accessAction) return
    const { kind, employee } = accessAction
    const name = employeeLabel(employee)
    const mutation = kind === 'block' ? block : unblock
    mutation.mutate(employee.employeeGuid, {
      onSuccess: () => {
        setAccessAction(null)
        setResult(kind === 'block'
          ? { ok: true, title: 'Employee Blocked!', msg: `${name} has been signed out and can't log in until unblocked.` }
          : { ok: true, title: 'Employee Unblocked!', msg: `${name} can log in again with their existing password.` })
      },
      onError: (error: Error) => {
        setAccessAction(null)
        const title = kind === 'block' ? "Couldn't Block Employee" : "Couldn't Unblock Employee"
        let msg: string
        if (error instanceof AuthError && error.code === 'not_found') {
          msg = kind === 'block'
            ? `${name} isn't active (pending or already blocked), so they can't be blocked.`
            : `${name} isn't blocked, so there was nothing to unblock.`
        } else if (error instanceof AuthError && error.code === 'forbidden') {
          msg = `You don’t have permission to ${kind} employees.`
        } else {
          msg = error.message || `Couldn’t ${kind} this employee. Please try again.`
        }
        setResult({ ok: false, title, msg })
      },
    })
  }

  function openModal(id: string) { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openEditModal(employeeGuid: string) {
    setEditingEmployeeGuid(employeeGuid)
    openModal('edit-employee-modal')
  }

  function openViewModal(employeeGuid: string) {
    setViewingEmployeeGuid(employeeGuid)
    openModal('view-employee-modal')
  }

  function openManagePermissionsModal(employee: EmployeeListItem) {
    setManagingPermissionsEmployee(employee)
    openModal('manage-employee-permissions-modal')
  }

  // Sync state if URL search param changes externally
  useEffect(() => {
    setSearch(urlSearch)
    setDebouncedSearch(urlSearch)
  }, [urlSearch])

  // Debounce search input
  useEffect(() => {
    const trimmed = search.trim()
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed)
    }, 400)
    return () => clearTimeout(t)
  }, [search])

  // When debounced search changes, sync to URL and reset to page 1
  useEffect(() => {
    const currentUrlSearch = searchParams.get('search') ?? searchParams.get('q') ?? ''
    if (debouncedSearch !== currentUrlSearch) {
      const params = new URLSearchParams(searchParams.toString())
      if (debouncedSearch) {
        params.set('search', debouncedSearch)
        params.delete('q')
      } else {
        params.delete('search')
        params.delete('q')
      }
      params.set('page', '1')
      router.replace(`${pathname}?${params.toString()}`)
    }
  }, [debouncedSearch, pathname, router, searchParams])

  function handlePageChange(newPage: number) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('page', String(newPage))
    router.push(`${pathname}?${params.toString()}`)
  }

  function applyFilters(next: { status?: string | null; sex?: string | null }) {
    setOpenFilter(null)
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value)
      else params.delete(key)
    }
    params.set('page', '1')
    router.replace(`${pathname}?${params.toString()}`)
  }

  const { data, isLoading, isFetching, isPlaceholderData } = useEmployeesPaged(page, PAGE_SIZE, debouncedSearch, { status: statusFilter, sex: sexFilter === null ? null : Number(sexFilter) })
  const rows = useMemo(() => data?.items ?? [], [data?.items])
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  // Prefer statusName from the list item when present; only fall back to
  // ?isApproved=false when any unapproved row lacks statusName. Not needed
  // when the table is already filtered to Pending.
  const hasUnknownUnapprovedStatus = statusFilter !== 'Pending' && rows.some(r => !r.isApproved && !r.statusName?.trim())
  const {
    data: pendingGuidList,
    isPending: isPendingLookupPending,
    isError: isPendingLookupError,
  } = usePendingEmployeeGuids(debouncedSearch, hasUnknownUnapprovedStatus)
  const pendingLookupReady = !isPendingLookupPending && !isPendingLookupError && Array.isArray(pendingGuidList)
  const pendingGuidSet = useMemo(() => new Set(pendingGuidList ?? []), [pendingGuidList])

  const searchTrimmed = search.trim()
  // Also true while a new page or filter loads, so old rows aren't shown under it.
  const searchPending = (isFetching && isPlaceholderData)
    || (searchTrimmed.length >= MIN_SEARCH_CHARS && (debouncedSearch !== searchTrimmed || isFetching))

  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? rows.slice(0, 8) : []

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Employee Master</div>
          <div className="pg-sub">All employees · Captures qualification details · Linked to Faculty &amp; Course Allocation</div>
        </div>
        <div className="flex items-center gap-3">
          <TableSearch
            className="w-56"
            placeholder="Search by name or code…"
            value={search}
            onChange={setSearch}
            results={searchMatches.map(r => ({ id: r.employeeGuid, primary: r.shortCode, secondary: r.empName }))}
            loading={searchPending}
            minChars={MIN_SEARCH_CHARS}
            onSelect={(r) => openViewModal(r.id)}
          />
          {permissions.add && (
            <button className="btn btn-primary" onClick={() => openModal('new-employee-modal')}>
              <i className="lni lni-plus"></i> Add Employee
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-hdr">
          <div className="card-title">
            <span className="ctitle-icon"><i className="lni lni-user"></i></span> Employees
          </div>
          <span className="badge badge-blue">
            <i className="lni lni-users"></i> {totalCount} total
          </span>
        </div>
        <ScrollTable
          filters={{ sex: sexFilter ? [sexFilter] : [], status: statusFilter ? [statusFilter] : [] }}
          onResetFilters={() => applyFilters({ status: null, sex: null })}
        >
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Short Code</th>
                <th>Name</th>
                <th>Mobile No.</th>
                <th>ESSL No.</th>
                <GuidColumnFilter
                  single
                  label="Sex"
                  options={SEX_OPTIONS}
                  isOpen={openFilter === 'sex'}
                  activeFilter={sexFilter ? [sexFilter] : []}
                  onToggle={e => { e.stopPropagation(); setOpenFilter(f => f === 'sex' ? null : 'sex') }}
                  onSelect={vals => applyFilters({ sex: vals[0] ?? null })}
                  onClear={() => applyFilters({ sex: null })}
                  onClose={() => setOpenFilter(f => f === 'sex' ? null : f)}
                />
                <GuidColumnFilter
                  single
                  label="Status"
                  options={STATUS_OPTIONS}
                  isOpen={openFilter === 'status'}
                  activeFilter={statusFilter ? [statusFilter] : []}
                  onToggle={e => { e.stopPropagation(); setOpenFilter(f => f === 'status' ? null : 'status') }}
                  onSelect={vals => applyFilters({ status: vals[0] ?? null })}
                  onClear={() => applyFilters({ status: null })}
                  onClose={() => setOpenFilter(f => f === 'status' ? null : f)}
                />
              </tr>
            </thead>
            <tbody>
              {(isLoading || searchPending) ? (
                <TableLoadingState colSpan={999} />
              ) : rows.length === 0 ? (
                <EmptyState
                  colSpan={999}
                  hasFilters={!!statusFilter || !!sexFilter || !!search}
                  onClearFilters={() => { setSearch(''); applyFilters({ status: null, sex: null }) }}
                />
              ) : (
                rows.map(r => {
                  const statusLower = r.statusName?.trim().toLowerCase()
                  const isPendingEmployee = statusLower
                    ? statusLower === 'pending'
                    : !r.isApproved && (!pendingLookupReady || pendingGuidSet.has(r.employeeGuid))
                  const canBlockEmployee = statusLower
                    ? (statusLower === 'active' || statusLower === 'approved')
                    : r.isApproved
                  const canUnblockEmployee = statusLower
                    ? statusLower === 'blocked'
                    : !isPendingEmployee && !r.isApproved
                  const statusInfo = getEmployeeStatusInfo(r.isApproved, r.statusName)
                  return (
                    <tr key={r.employeeGuid}>
                      <td>
                        <ActionMenu>
                          <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.employeeGuid)}>
                            <i className="lni lni-eye"></i> View
                          </button>
                          {permissions.edit && (
                            <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r.employeeGuid)}>
                              <i className="lni lni-pencil"></i> Edit
                            </button>
                          )}
                          {!isPendingEmployee && canManagePermissions && (
                            <button className="btn btn-neu btn-sm" onClick={() => openManagePermissionsModal(r)}>
                              <i className="lni lni-lock"></i> Manage Permissions
                            </button>
                          )}
                          {/* Permission gate turned off for now (2026-11-17): Block /
                              Unblock show for active and blocked employees (hidden for
                              pending ones). The API still requires users.employee.edit and
                              a 403 shows a toast. */}
                          {canBlockEmployee && (
                            <button className="btn btn-neu btn-sm" onClick={() => setAccessAction({ kind: 'block', employee: r })}>
                              <i className="lni lni-ban"></i> Block
                            </button>
                          )}
                          {canUnblockEmployee && (
                            <button className="btn btn-neu btn-sm" onClick={() => setAccessAction({ kind: 'unblock', employee: r })}>
                              <i className="lni lni-unlock"></i> Unblock
                            </button>
                          )}
                        </ActionMenu>
                      </td>
                      <td className="font-mono text-b700">{r.shortCode}</td>
                      <td>
                        <span className="inline-flex items-center gap-2.5">
                          <EmployeeAvatar key={r.photoUrl ?? 'none'} photoUrl={r.photoUrl} name={r.empName} firstName={r.firstName} surname={r.surname} />
                          <strong>{normalizeTitle(r.title)} {r.empName}</strong>
                        </span>
                      </td>
                      <td className="whitespace-nowrap">{r.phone || '—'}</td>
                      <td className="whitespace-nowrap">{r.esslNo || '—'}</td>
                      <td>{formatEmployeeGender(r.sex, r.genderLabel) || '—'}</td>
                      <td>
                        <span className={`badge ${statusInfo.badgeClass}`} title={statusInfo.hint}>
                          <span className="bdot"></span>{statusInfo.label}
                        </span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </ScrollTable>
        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          itemLabel="employees"
          onPageChange={handlePageChange}
        />
      </div>

      <EmployeeFormModal
        mode="new"
        isOpen={openModals.has('new-employee-modal')}
        onClose={() => closeModal('new-employee-modal')}
        showToast={showToast}
        employeeGuid={null}
      />
      <EmployeeFormModal
        mode="edit"
        isOpen={openModals.has('edit-employee-modal')}
        onClose={() => closeModal('edit-employee-modal')}
        showToast={showToast}
        employeeGuid={editingEmployeeGuid}
      />
      <ViewEmployeeModal
        isOpen={openModals.has('view-employee-modal')}
        onClose={() => closeModal('view-employee-modal')}
        showToast={showToast}
        employeeGuid={viewingEmployeeGuid}
        canEdit={permissions.edit}
        onEdit={() => { closeModal('view-employee-modal'); if (viewingEmployeeGuid) openEditModal(viewingEmployeeGuid) }}
      />
      <EmployeePermissionsFormModal
        isOpen={openModals.has('manage-employee-permissions-modal')}
        onClose={() => { closeModal('manage-employee-permissions-modal'); setManagingPermissionsEmployee(null) }}
        showToast={showToast}
        employee={managingPermissionsEmployee}
      />

      {accessAction && (
        <div className="modal-overlay open confirm-modal-overlay">
          <div className="modal modal-sm confirm-modal-pop" onClick={e => e.stopPropagation()}>
            <div className="modal-hdr modal-hdr-blue">
              <div className="modal-title">{accessAction.kind === 'block' ? 'Block Employee' : 'Unblock Employee'}</div>
              <button className="modal-close" onClick={() => setAccessAction(null)} disabled={accessBusy}>
                <i className="lni lni-close"></i>
              </button>
            </div>
            <div style={{ padding: '18px 20px', fontSize: 13.5, color: 'var(--g700)', lineHeight: 1.6 }}>
              {accessAction.kind === 'block' ? 'Block' : 'Unblock'}{' '}
              <strong>{employeeLabel(accessAction.employee)}</strong> ({accessAction.employee.shortCode})?{' '}
              {accessAction.kind === 'block'
                ? 'They’ll be signed out everywhere and won’t be able to log in or reset their password until they’re unblocked.'
                : 'They’ll be able to log in again straight away with their existing password.'}
            </div>
            <div className="modal-footer">
              <button className="btn btn-neu" onClick={() => setAccessAction(null)} disabled={accessBusy}>Cancel</button>
              <button
                className={`btn ${accessAction.kind === 'block' ? 'btn-danger' : 'btn-primary'}`}
                disabled={accessBusy}
                onClick={confirmAccessAction}
              >
                {accessAction.kind === 'block'
                  ? <><i className="lni lni-ban"></i> {block.isPending ? 'Blocking…' : 'Block'}</>
                  : <><i className="lni lni-unlock"></i> {unblock.isPending ? 'Unblocking…' : 'Unblock'}</>}
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} />
      <ResultPopup result={result} onClose={() => setResult(null)} />
    </div>
  )
}

export default function Page() {
  return (
    <Suspense fallback={<TableLoadingState colSpan={999} />}>
      <EmployeeMasterContent />
    </Suspense>
  )
}
