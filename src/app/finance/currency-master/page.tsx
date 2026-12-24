'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { Toast } from '@/components/Toast'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useServerTable } from '@/hooks/useServerTable'
import { CurrencyFormModal } from '@/components/modals/finance/CurrencyFormModal'
import { ViewCurrencyModal } from '@/components/modals/finance/ViewCurrencyModal'
import { PageHelpButton } from '@/components/HelpPanel'
import { CURRENCIES_KEY, useCreateCurrency, useUpdateCurrency, useDeleteCurrency, Currency } from '@/hooks/finance/useCurrencies'
import { getCurrenciesPaged } from '@/lib/api/finance/currencyMaster'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// master pages' search boxes.
const MIN_SEARCH_CHARS = 2

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast]           = useState<{ msg: string; type: string } | null>(null)
  const [editingCurrencyGuid, setEditingCurrencyGuid] = useState<string | null>(null)
  const [viewingCurrencyGuid, setViewingCurrencyGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Currency | null>(null)

  // One page at a time from the server (?page=&pageSize=10&search=), newest
  // first. Search goes to the server too, like the other master pages.
  const table = useServerTable({ queryKey: CURRENCIES_KEY, fetchPage: getCurrenciesPaged, pageSize: PAGE_SIZE, minSearch: MIN_SEARCH_CHARS })
  const { items: rows, search, setSearch, page, setPage, totalPages, totalCount } = table
  const isLoading = table.isLoading || table.searchPending
  const createCurrency = useCreateCurrency()
  const updateCurrency = useUpdateCurrency()
  const deleteCurrency = useDeleteCurrency()

  function nav(id: string) { router.push('/config/' + id) }
  function openModal(id: string)  { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openEditModal(guid: string) {
    setEditingCurrencyGuid(guid)
    openModal('edit-currency-modal')
  }

  function openViewModal(guid: string) {
    setViewingCurrencyGuid(guid)
    openModal('view-currency-modal')
    setSearch('')
  }

  function confirmDeleteCurrency() {
    if (!permissions.delete || !deleteTarget?.currencyGuid) return
    deleteCurrency.mutate(deleteTarget.currencyGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Currency deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete currency', 'error'),
    })
  }

  // Search-box preview: the first of the server's matches.
  const searchMatches = search.trim().length >= MIN_SEARCH_CHARS && !table.searchPending ? rows.slice(0, 8) : []
  const pageItems = table.searchPending ? [] : rows

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Currency Master</div>
            <div className="pg-sub">Configure system currencies and set the default</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.add && (
              <button className="btn btn-primary" onClick={() => openModal('new-currency-modal')}>
                <i className="lni lni-plus"></i> Add Currency
              </button>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-dollar"></i></span> Currencies</div>
            <TableSearch
              className="w-56"
              placeholder="Search by code or name…"
              value={search}
              onChange={setSearch}
              results={searchMatches.map(r => ({ id: r.currencyGuid ?? String(r.intCurrency), primary: r.currencyCode, secondary: r.currencyName }))}
              minChars={MIN_SEARCH_CHARS}
              loading={table.searchPending}
              onSelect={(r) => {
                const row = rows.find(x => (x.currencyGuid ?? String(x.intCurrency)) === r.id)
                if (row?.currencyGuid) openViewModal(row.currencyGuid)
              }}
            />
          </div>
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th>Currency Code</th>
                  <th>Currency Name</th>
                  <th>Default</th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? <TableLoadingState colSpan={999} />
                  : pageItems.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!table.term} onClearFilters={() => setSearch('')} />
                    : null}
                {pageItems.map((r) => (
                  <tr key={r.currencyGuid ?? r.intCurrency}>
                    <td>
                      {(permissions.edit || permissions.delete || true) && (
                        <ActionMenu>
                          <button
                            className="btn btn-neu btn-sm"
                            disabled={!r.currencyGuid}
                            title={r.currencyGuid ? undefined : 'This row has no currencyGuid to view by'}
                            onClick={() => r.currencyGuid && openViewModal(r.currencyGuid)}
                          >
                            <i className="lni lni-eye"></i> View
                          </button>
                          {permissions.edit && (
                            <button
                              className="btn btn-neu btn-sm"
                              disabled={!r.currencyGuid}
                              title={r.currencyGuid ? undefined : 'This row has no currencyGuid to edit by'}
                              onClick={() => r.currencyGuid && openEditModal(r.currencyGuid)}
                            >
                              <i className="lni lni-pencil"></i> Edit
                            </button>
                          )}
                          {permissions.delete && (
                            <button
                              className="btn btn-neu btn-sm"
                              disabled={!r.currencyGuid}
                              title={r.currencyGuid ? undefined : 'This row has no currencyGuid to delete by'}
                              onClick={() => r.currencyGuid && setDeleteTarget(r)}
                            >
                              <i className="lni lni-trash-can"></i> Delete
                            </button>
                          )}
                        </ActionMenu>
                      )}
                    </td>
                    <td className="font-mono font-bold">{r.currencyCode}</td>
                    <td><strong>{r.currencyName}</strong></td>
                    <td>
                      {r.isDefault === 1
                        ? <span className="badge badge-green">Default</span>
                        : <span className="badge-grey">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="currencies" onPageChange={setPage} />
        </div>
      </div>
      <CurrencyFormModal
        mode="new"
        isOpen={openModals.has('new-currency-modal')}
        onClose={() => closeModal('new-currency-modal')}
        showToast={showToast}
        currencyGuid={null}
        createCurrency={createCurrency}
        updateCurrency={updateCurrency}
      />
      <CurrencyFormModal
        mode="edit"
        isOpen={openModals.has('edit-currency-modal')}
        onClose={() => closeModal('edit-currency-modal')}
        showToast={showToast}
        currencyGuid={editingCurrencyGuid}
        createCurrency={createCurrency}
        updateCurrency={updateCurrency}
      />
      <ViewCurrencyModal
        isOpen={openModals.has('view-currency-modal')}
        onClose={() => closeModal('view-currency-modal')}
        showToast={showToast}
        currencyGuid={viewingCurrencyGuid}
        canEdit={permissions.edit}
        onEdit={() => { closeModal('view-currency-modal'); if (viewingCurrencyGuid) openEditModal(viewingCurrencyGuid) }}
      />
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.currencyCode}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this currency. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteCurrency.isPending} onClick={confirmDeleteCurrency}>
                <i className="lni lni-trash-can"></i> {deleteCurrency.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
