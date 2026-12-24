'use client'
import { useState } from 'react'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { ScrollTable } from '@/components/ScrollTable'
import { TableSearch } from '@/components/TableSearch'
import { ActionMenu } from '@/components/ActionMenu'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { SearchSelect } from '@/components/SearchSelect'
import { FilterTh } from '@/components/FilterTh'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { useServerTable } from '@/hooks/useServerTable'
import { ResitConfigFormModal } from './_components/ResitConfigFormModal'
import { ResitConfigViewModal } from './_components/ResitConfigViewModal'
import { RESIT_CONFIGS_KEY, useDeleteResitConfig } from '@/hooks/assessment/useResitConfigs'
import { getResitConfigs } from '@/lib/api/assessment/resitConfig'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { PageHelpButton } from '@/components/HelpPanel'

const PAGE_SIZE = 10
const STATUS_COL_OPTS = ['Active Window', 'Inactive']

export default function ResitConfigsPage() {
  const permissions = usePagePermissions()
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingGuid, setEditingGuid] = useState<string | null>(null)

  const [isViewModalOpen, setIsViewModalOpen] = useState(false)
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [intakeFilterGuids, setIntakeFilterGuids] = useState<string[]>([])
  const [statusFilter, setStatusFilter] = useState<string[]>([])
  const [openFilter, setOpenFilter] = useState<'intake' | 'status' | null>(null)

  const isActive: boolean | undefined =
    statusFilter.length === 1 ? statusFilter[0] === 'Active Window' : undefined

  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const intakeOptions = intakes.map(i => ({ value: i.intakeGuid, label: i.description }))

  const table = useServerTable({
    queryKey: [...RESIT_CONFIGS_KEY, isActive ?? 'all', intakeFilterGuids],
    fetchPage: (p, ps, s) => getResitConfigs(p, ps, undefined, {
      isActive,
      search: s,
      academicIntakeGuids: intakeFilterGuids,
    }),
    pageSize: PAGE_SIZE,
    minSearch: 1,
  })
  const { items: pageItems, search, setSearch, term, page, setPage, totalPages, totalCount } = table
  const loading = table.isLoading || table.searchPending
  const fetching = table.searchPending
  const deleteMut = useDeleteResitConfig()

  const hasFilters = intakeFilterGuids.length > 0 || statusFilter.length > 0 || Boolean(term)

  function applyIntakeFilter(vals: string[]) {
    setIntakeFilterGuids(vals)
    setPage(1)
    setOpenFilter(null)
  }

  function applyStatusFilter(vals: string[]) {
    setStatusFilter(vals.length === 2 ? [] : vals)
    setPage(1)
    setOpenFilter(null)
  }

  function resetAllFilters() {
    setIntakeFilterGuids([])
    setStatusFilter([])
    setSearch('')
    setPage(1)
    setOpenFilter(null)
  }

  function handleAddNew() {
    if (!permissions.add) return
    setEditingGuid(null)
    setIsModalOpen(true)
  }

  function handleEdit(guid: string) {
    if (!permissions.edit) return
    setEditingGuid(guid)
    setIsModalOpen(true)
  }

  function handleView(guid: string) {
    setViewingGuid(guid)
    setIsViewModalOpen(true)
  }

  function handleEditFromView() {
    if (!permissions.edit) return
    setIsViewModalOpen(false)
    setEditingGuid(viewingGuid)
    setIsModalOpen(true)
  }

  async function confirmDelete() {
    if (!deleteTarget || !permissions.delete) return
    try {
      await deleteMut.mutateAsync(deleteTarget)
      setDeleteTarget(null)
      setSuccessPopup({ title: 'Resit Config Deleted', subtitle: 'Resit Config deleted successfully.' })
    } catch (err: any) {
      setDeleteTarget(null)
      setFailurePopup({ title: 'Delete Failed', subtitle: extractApiErrorMessage(err, 'Failed to delete') })
    }
  }

  return (
    <div id="page-resit-configs">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Resit Configs Master</h1>
          <p className="text-sm text-g500 mt-0.5">Manage resit exam windows and supplementary schedules</p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {permissions.add && (
            <button className="btn btn-primary flex-1 sm:flex-none justify-center whitespace-nowrap" onClick={handleAddNew}>
              <i className="lni lni-plus" /> Create Resit Window
            </button>
          )}
          <PageHelpButton />
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <h2 className="text-base font-semibold text-g800">Resit Configurations</h2>
            <p className="text-xs text-g400 mt-0.5">{totalCount.toLocaleString()} total entries</p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <TableSearch
              className="w-full sm:w-60"
              placeholder="Search reference code…"
              value={search}
              onChange={setSearch}
            />
            <SearchSelect
              options={intakeOptions}
              value={intakeFilterGuids.length === 1 ? intakeFilterGuids[0] : ''}
              onChange={val => applyIntakeFilter(val ? [val] : [])}
              placeholder={intakeFilterGuids.length > 1 ? `${intakeFilterGuids.length} intakes selected` : 'All Intakes'}
              style={{ width: 200, margin: 0 }}
            />
          </div>
        </div>

        <ScrollTable
          filters={{ academicIntakeGuid: intakeFilterGuids, status: statusFilter }}
          onResetFilters={resetAllFilters}
        >
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Reference Code</th>
                <GuidColumnFilter
                  label="Academic Intake"
                  options={intakeOptions}
                  isLoading={intakesLoading}
                  isOpen={openFilter === 'intake'}
                  activeFilter={intakeFilterGuids}
                  onToggle={e => { e.stopPropagation(); setOpenFilter(p => (p === 'intake' ? null : 'intake')) }}
                  onSelect={applyIntakeFilter}
                  onClear={() => applyIntakeFilter([])}
                  onClose={() => setOpenFilter(null)}
                />
                <th>Start Date</th>
                <th>End Date</th>
                <FilterTh
                  label="Status"
                  opts={STATUS_COL_OPTS}
                  isOpen={openFilter === 'status'}
                  activeFilter={statusFilter}
                  onToggle={e => { e.stopPropagation(); setOpenFilter(p => (p === 'status' ? null : 'status')) }}
                  onSelect={applyStatusFilter}
                  onClear={() => applyStatusFilter([])}
                  onClose={() => setOpenFilter(null)}
                />
              </tr>
            </thead>
            <tbody style={{ opacity: fetching && !loading ? 0.6 : 1 }}>
              {loading
                ? <TableLoadingState colSpan={6} />
                : pageItems.length === 0
                  ? <EmptyState colSpan={6} hasFilters={hasFilters} onClearFilters={resetAllFilters} />
                  : null}
              {pageItems.map(r => {
                const intakeDesc = intakes.find(i => i.intakeGuid === r.academicIntakeGuid)?.description || 'Unknown'
                return (
                  <tr key={r.resitConfigGuid}>
                    <td>
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => handleView(r.resitConfigGuid)}>
                          <i className="lni lni-eye" /> View
                        </button>
                        {permissions.edit && (
                          <button className="btn btn-neu btn-sm" onClick={() => handleEdit(r.resitConfigGuid)}>
                            <i className="lni lni-pencil" /> Edit
                          </button>
                        )}
                        {permissions.delete && (
                          <button className="btn btn-neu btn-sm text-clr-red" onClick={() => setDeleteTarget(r.resitConfigGuid)}>
                            <i className="lni lni-trash-can" /> Delete
                          </button>
                        )}
                      </ActionMenu>
                    </td>
                    <td className="font-medium text-g800">{r.refCode}</td>
                    <td className="text-g600">{intakeDesc}</td>
                    <td className="font-mono text-sm text-g600">{r.startDate ? new Date(r.startDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                    <td className="font-mono text-sm text-g600">{r.endDate ? new Date(r.endDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                    <td>
                      {r.isActive
                        ? <span className="badge badge-green">Active Window</span>
                        : <span className="badge badge-red">Inactive</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </ScrollTable>

        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          itemLabel="configurations"
          onPageChange={setPage}
        />
      </div>

      <ResitConfigFormModal
        isOpen={isModalOpen && (editingGuid ? Boolean(permissions.edit) : Boolean(permissions.add))}
        onClose={() => setIsModalOpen(false)}
        editingGuid={editingGuid}
      />

      <ResitConfigViewModal
        isOpen={isViewModalOpen}
        onClose={() => setIsViewModalOpen(false)}
        onEdit={handleEditFromView}
        viewingGuid={viewingGuid}
        canEdit={Boolean(permissions.edit)}
      />

      {successPopup && (
        <SuccessPopupModal
          title={successPopup.title}
          subtitle={successPopup.subtitle}
          onClose={() => setSuccessPopup(null)}
        />
      )}
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}

      {deleteTarget && permissions.delete && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete Resit Config?</div>
            <div className="perm-delete-sub">
              This will remove the resit configuration entry. This action cannot be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteMut.isPending} onClick={confirmDelete}>
                <i className="lni lni-trash-can"></i> {deleteMut.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
