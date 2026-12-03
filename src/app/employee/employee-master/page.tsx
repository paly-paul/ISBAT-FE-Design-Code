'use client'
import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { EmployeeFormModal, normalizeTitle } from '@/components/modals/employee/EmployeeFormModal'
import { ViewEmployeeModal } from '@/components/modals/employee/ViewEmployeeModal'
import { EmployeePermissionsFormModal } from '@/components/modals/employee/EmployeePermissionsFormModal'
import { Toast } from '@/components/Toast'
import { FilterTh } from '@/components/FilterTh'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useBlockEmployee, useEmployeesPaged, useUnblockEmployee } from '@/hooks/employee/useEmployees'
import { AuthError } from '@/lib/api/client'
import { EMPLOYEE_GENDERS, EmployeeListItem, formatEmployeeGender, getEmployeeStatusInfo } from '@/lib/api/employee/employee'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { sameOriginApiUrl } from '@/lib/apiFileUrl'
import { PhotoZoom } from '@/components/PhotoLightbox'

const PAGE_SIZE = 10
const MIN_SEARCH_CHARS = 2

// Round photo beside the name; initials when there's no photo or the signed
// link fails to load (it expires after ~1 hour).
function EmployeeAvatar({ photoUrl, firstName, surname }: { photoUrl?: string | null; firstName: string; surname: string }) {
  const [failed, setFailed] = useState(false)
  const initials = `${firstName?.[0] ?? ''}${surname?.[0] ?? ''}`.toUpperCase() || '?'
  const size = 32
  const base: React.CSSProperties = { width: size, height: size, borderRadius: '50%', flexShrink: 0 }
  const src = sameOriginApiUrl(photoUrl)
  if (src && !failed) {
    const name = [firstName, surname].filter(Boolean).join(' ')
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
  const canAssignPermissions = permissions.assign ?? permissions.edit

  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const urlSearch = searchParams.get('search') ?? searchParams.get('q') ?? ''

  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [filters, setFilters] = useState<Record<string, string[]>>({})
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [search, setSearch] = useState(urlSearch)
  const [debouncedSearch, setDebouncedSearch] = useState(urlSearch)

  const [editingEmployeeGuid, setEditingEmployeeGuid] = useState<string | null>(null)
  const [viewingEmployeeGuid, setViewingEmployeeGuid] = useState<string | null>(null)
  const [assigningPermissionsEmployee, setAssigningPermissionsEmployee] = useState<EmployeeListItem | null>(null)
  const [editingPermissionsEmployee, setEditingPermissionsEmployee] = useState<EmployeeListItem | null>(null)

  // Block / Unblock (both users.employee.edit). The list only has
  // isApproved: an approved row is Active, so it can be blocked; a
  // not-approved row is either Pending or Blocked (the list can't tell),
  // so it offers Unblock and the server 404s if it wasn't actually blocked.
  const block = useBlockEmployee()
  const unblock = useUnblockEmployee()
  const [accessAction, setAccessAction] = useState<{ kind: 'block' | 'unblock'; employee: EmployeeListItem } | null>(null)
  const accessBusy = block.isPending || unblock.isPending

  function employeeLabel(e: EmployeeListItem) {
    return `${normalizeTitle(e.title)} ${e.firstName} ${e.surname}`.trim()
  }

  function confirmAccessAction() {
    if (!accessAction) return
    const { kind, employee } = accessAction
    const name = employeeLabel(employee)
    const mutation = kind === 'block' ? block : unblock
    mutation.mutate(employee.employeeGuid, {
      onSuccess: () => {
        setAccessAction(null)
        showToast(
          kind === 'block'
            ? `${name} blocked. They've been signed out and can't log in until unblocked.`
            : `${name} unblocked. They can log in again with their existing password.`,
          'success'
        )
      },
      onError: (error: Error) => {
        setAccessAction(null)
        if (error instanceof AuthError && error.code === 'not_found') {
          showToast(
            kind === 'block'
              ? `${name} isn't active (pending or already blocked), so they can't be blocked.`
              : `${name} isn't blocked, so there was nothing to unblock.`,
            'info'
          )
        } else if (error instanceof AuthError && error.code === 'forbidden') {
          showToast(`You don’t have permission to ${kind} employees.`, 'error')
        } else {
          showToast(error.message || `Couldn’t ${kind} this employee. Please try again.`, 'error')
        }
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

  function openAssignPermissionsModal(employee: EmployeeListItem) {
    setAssigningPermissionsEmployee(employee)
    openModal('assign-employee-permissions-modal')
  }

  function openEditPermissionsModal(employee: EmployeeListItem) {
    setEditingPermissionsEmployee(employee)
    openModal('edit-employee-permissions-modal')
  }

  useEffect(() => {
    function closeFilter(e: MouseEvent) {
      const target = e.target as HTMLElement
      if (!target.closest('th')) setOpenFilter(null)
    }
    document.addEventListener('click', closeFilter)
    return () => document.removeEventListener('click', closeFilter)
  }, [])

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

  const { data, isLoading, isFetching } = useEmployeesPaged(page, PAGE_SIZE, debouncedSearch)
  const rows = data?.items ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  const searchTrimmed = search.trim()
  const searchPending = searchTrimmed.length >= MIN_SEARCH_CHARS && (debouncedSearch !== searchTrimmed || isFetching)

  const filteredRows = rows.filter(r => Object.entries(filters).every(([k, v]) => {
    if (!v.length) return true
    const cell = k === 'sex' ? (formatEmployeeGender(r.sex, r.genderLabel) || '—')
      : k === 'status' ? getEmployeeStatusInfo(r.isApproved).label
      : String((r as unknown as Record<string, unknown>)[k])
    return v.includes(cell)
  }))

  const searchMatches = searchTrimmed.length >= MIN_SEARCH_CHARS ? rows.slice(0, 8) : []

  function fth(label: string, col: string, opts: string[]) {
    return (
      <FilterTh
        label={label}
        opts={opts}
        isOpen={openFilter === col}
        activeFilter={filters[col] ?? []}
        onToggle={(e) => { e.stopPropagation(); setOpenFilter(p => p === col ? null : col) }}
        onSelect={(vals) => { setFilters(f => ({ ...f, [col]: vals })); setOpenFilter(null) }}
        onClear={() => { setFilters(f => ({ ...f, [col]: [] })); setOpenFilter(null) }}
        onClose={() => setOpenFilter(null)}
      />
    )
  }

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
        <ScrollTable filters={filters} onResetFilters={() => setFilters({})}>
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Short Code</th>
                <th>Name</th>
                <th>Mobile No.</th>
                <th>ESSL No.</th>
                {fth('Sex', 'sex', [...EMPLOYEE_GENDERS])}
                {fth('Status', 'status', ['Approved', 'Pending'])}
              </tr>
            </thead>
            <tbody>
              {(isLoading || searchPending) ? (
                <TableLoadingState colSpan={999} />
              ) : filteredRows.length === 0 ? (
                <EmptyState
                  colSpan={999}
                  hasFilters={Object.values(filters).some(v => v.length > 0) || !!search}
                  onClearFilters={() => { setFilters({}); setSearch('') }}
                />
              ) : (
                filteredRows.map(r => (
                  <tr key={r.employeeGuid}>
                    <td>
                      {(permissions.edit || canAssignPermissions || true) && (
                        <ActionMenu>
                          <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r.employeeGuid)}>
                            <i className="lni lni-eye"></i> View
                          </button>
                          {permissions.edit && (
                            <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r.employeeGuid)}>
                              <i className="lni lni-pencil"></i> Edit
                            </button>
                          )}
                          {canAssignPermissions && (
                            <button className="btn btn-neu btn-sm" onClick={() => openAssignPermissionsModal(r)}>
                              <i className="lni lni-lock"></i> Assign Permissions
                            </button>
                          )}
                          {canAssignPermissions && (
                            <button className="btn btn-neu btn-sm" onClick={() => openEditPermissionsModal(r)}>
                              <i className="lni lni-pencil-alt"></i> Edit Permissions
                            </button>
                          )}
                          {/* Permission gate turned off for now (2026-11-17): Block /
                              Unblock show for everyone. The API still requires
                              users.employee.edit and a 403 shows a toast. Restore:
                              {permissions.edit && (r.isApproved ? ( … ))} */}
                          {(r.isApproved ? (
                            <button className="btn btn-neu btn-sm" onClick={() => setAccessAction({ kind: 'block', employee: r })}>
                              <i className="lni lni-ban"></i> Block
                            </button>
                          ) : (
                            <button className="btn btn-neu btn-sm" onClick={() => setAccessAction({ kind: 'unblock', employee: r })}>
                              <i className="lni lni-unlock"></i> Unblock
                            </button>
                          ))}
                        </ActionMenu>
                      )}
                    </td>
                    <td className="font-mono text-b700">{r.shortCode}</td>
                    <td>
                      <span className="inline-flex items-center gap-2.5">
                        <EmployeeAvatar key={r.photoUrl ?? 'none'} photoUrl={r.photoUrl} firstName={r.firstName} surname={r.surname} />
                        <strong>{normalizeTitle(r.title)} {r.firstName} {r.surname}</strong>
                      </span>
                    </td>
                    <td className="whitespace-nowrap">{r.phone || '—'}</td>
                    <td className="whitespace-nowrap">{r.esslNo || '—'}</td>
                    <td>{formatEmployeeGender(r.sex, r.genderLabel) || '—'}</td>
                    <td>{(() => {
                      const statusInfo = getEmployeeStatusInfo(r.isApproved)
                      return (
                        <span className={`badge ${statusInfo.badgeClass}`} title={statusInfo.hint}>
                          <span className="bdot"></span>{statusInfo.label}
                        </span>
                      )
                    })()}</td>
                  </tr>
                ))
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
        mode="new"
        isOpen={openModals.has('assign-employee-permissions-modal')}
        onClose={() => closeModal('assign-employee-permissions-modal')}
        showToast={showToast}
        employee={assigningPermissionsEmployee}
      />
      <EmployeePermissionsFormModal
        mode="edit"
        isOpen={openModals.has('edit-employee-permissions-modal')}
        onClose={() => closeModal('edit-employee-permissions-modal')}
        showToast={showToast}
        employee={editingPermissionsEmployee}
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
