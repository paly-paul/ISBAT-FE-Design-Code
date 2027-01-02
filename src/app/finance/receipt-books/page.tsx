'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { TableSearch } from '@/components/TableSearch'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { Toast } from '@/components/Toast'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { useServerTable } from '@/hooks/useServerTable'
import { ReceiptBookFormModal } from '@/components/modals/finance/ReceiptBookFormModal'
import { ViewReceiptBookModal } from '@/components/modals/finance/ViewReceiptBookModal'
import { PageHelpButton } from '@/components/HelpPanel'
import { RECEIPT_BOOKS_KEY, useCreateReceiptBook, useUpdateReceiptBook, useDeleteReceiptBook, ReceiptBook } from '@/hooks/finance/useReceiptBooks'
import { getReceiptBooksPaged } from '@/lib/api/finance/receiptBook'
import { STATUS_LABELS, CATEGORY_LABELS, BOOK_CATEGORY_LABELS } from '@/lib/api/finance/receiptBook'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'

const PAGE_SIZE = 10
// Don't narrow the table (or open the search dropdown) until the user's
// typed at least this many characters — same convention as the other
// master pages' search boxes.
const MIN_SEARCH_CHARS = 2
const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))

export default function Page() {
  const router = useRouter()
  const permissions = usePagePermissions()
  const [openModals, setOpenModals] = useState<Set<string>>(new Set())
  const [toast, setToast]           = useState<{ msg: string; type: string } | null>(null)
  const [editingBook, setEditingBook] = useState<ReceiptBook | null>(null)
  const [viewingBook, setViewingBook] = useState<ReceiptBook | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ReceiptBook | null>(null)

  // One page at a time from the server (?page=&pageSize=10&search=), newest
  // first. Search goes to the server too, like the other master pages.
  // The Category header filter has its own parameter (?category=), so it
  // combines with the search box.
  const [category, setCategory] = useState<string | null>(null)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const table = useServerTable({
    queryKey: [...RECEIPT_BOOKS_KEY, 'category', category],
    fetchPage: (p, size, q) => getReceiptBooksPaged(p, size, q, category === null ? null : Number(category)),
    pageSize: PAGE_SIZE,
    minSearch: MIN_SEARCH_CHARS,
  })
  const { items: rows, search, setSearch, page, setPage, totalPages, totalCount } = table
  const isLoading = table.isLoading || table.searchPending
  const createReceiptBook = useCreateReceiptBook()
  const updateReceiptBook = useUpdateReceiptBook()
  const deleteReceiptBook = useDeleteReceiptBook()

  function nav(id: string) { router.push('/finance/' + id) }
  function openModal(id: string)  { setOpenModals(prev => new Set(prev).add(id)) }
  function closeModal(id: string) { setOpenModals(prev => { const s = new Set(prev); s.delete(id); return s }) }
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  function openEditModal(book: ReceiptBook) {
    setEditingBook(book)
    openModal('edit-receipt-book-modal')
  }

  function openViewModal(book: ReceiptBook) {
    setViewingBook(book)
    openModal('view-receipt-book-modal')
    setSearch('')
  }

  function applyCategory(value: string | null) {
    setCategory(value)
    setPage(1)
    setCategoryOpen(false)
  }

  // Search-box preview: the first of the server's matches.
  const searchMatches = search.trim().length >= MIN_SEARCH_CHARS && !table.searchPending ? rows.slice(0, 8) : []
  const pageItems = table.searchPending ? [] : rows

  function confirmDeleteReceiptBook() {
    if (!permissions.delete || !deleteTarget) return
    deleteReceiptBook.mutate(deleteTarget.receiptBookGuid, {
      onSuccess: () => { setDeleteTarget(null); showToast('Receipt book deleted successfully', 'success') },
      onError: (error: Error) => showToast(error.message || 'Failed to delete receipt book', 'error'),
    })
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Receipt Book Master</div>
            <div className="pg-sub">Manage numbered receipt books used for cash, bank, and online payments</div>
          </div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {permissions.add && (
              <button className="btn btn-primary" onClick={() => openModal('new-receipt-book-modal')}>
                <i className="lni lni-plus"></i> Add Receipt Book
              </button>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-hdr">
            <div className="card-title"><span className="ctitle-icon"><i className="lni lni-ticket"></i></span> Receipt Books</div>
            <TableSearch
              className="w-56"
              placeholder="Search by code or prefix…"
              value={search}
              onChange={setSearch}
              results={searchMatches.map(r => ({ id: r.receiptBookGuid, primary: r.bookCode, secondary: r.prefix || undefined }))}
              minChars={MIN_SEARCH_CHARS}
              loading={table.searchPending}
              onSelect={(r) => {
                const row = rows.find(x => x.receiptBookGuid === r.id)
                if (row) openViewModal(row)
              }}
            />
          </div>
          <ScrollTable>
            <table>
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <th>Book Code</th>
                  <th>Prefix</th>
                  <th>Start — End No.</th>
                  <th>Current Receipt</th>
                  <th>Count</th>
                  <GuidColumnFilter
                    single
                    label="Category"
                    options={CATEGORY_OPTIONS}
                    isOpen={categoryOpen}
                    activeFilter={category === null ? [] : [category]}
                    onToggle={e => { e.stopPropagation(); setCategoryOpen(o => !o) }}
                    onSelect={vals => applyCategory(vals[0] ?? null)}
                    onClear={() => applyCategory(null)}
                    onClose={() => setCategoryOpen(false)}
                  />
                  <th>Book Category</th>
                  <th>Copy</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? <TableLoadingState colSpan={999} />
                  : pageItems.length === 0
                    ? <EmptyState colSpan={999} hasFilters={!!table.term || category !== null} onClearFilters={() => { setSearch(''); applyCategory(null) }} />
                    : null}
                {pageItems.map((r) => (
                  <tr key={r.receiptBookGuid}>
                    <td>
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => openViewModal(r)}>
                          <i className="lni lni-eye"></i> View
                        </button>
                        {permissions.edit && <button className="btn btn-neu btn-sm" onClick={() => openEditModal(r)}>
                          <i className="lni lni-pencil"></i> Edit
                        </button>}
                        {permissions.delete && <button className="btn btn-neu btn-sm" onClick={() => setDeleteTarget(r)}>
                          <i className="lni lni-trash-can"></i> Delete
                        </button>}
                      </ActionMenu>
                    </td>
                    <td className="font-mono font-bold uppercase">{r.bookCode}</td>
                    <td className="font-mono uppercase">{r.prefix || <span className="text-g400">—</span>}</td>
                    <td className="font-mono">{r.startNo} — {r.endNo ?? '—'}</td>
                    <td className="font-mono">{r.receipt ?? <span className="text-g400">—</span>}</td>
                    <td>{r.count ?? <span className="text-g400">—</span>}</td>
                    <td>{CATEGORY_LABELS[r.category] ?? <span className="text-g400">—</span>}</td>
                    <td>{r.bookCategory != null ? BOOK_CATEGORY_LABELS[r.bookCategory] : <span className="text-g400">—</span>}</td>
                    <td>{r.copy ?? <span className="text-g400">—</span>}</td>
                    <td>
                      {STATUS_LABELS[r.status] === 'Active'
                        ? <span className="badge badge-green"><i className="lni lni-checkmark"></i> Active</span>
                        : <span className="badge badge-grey">Inactive</span>
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} totalPages={totalPages} totalCount={totalCount} itemLabel="receipt books" onPageChange={setPage} />
        </div>
      </div>
      <ReceiptBookFormModal
        mode="new"
        isOpen={openModals.has('new-receipt-book-modal')}
        onClose={() => closeModal('new-receipt-book-modal')}
        showToast={showToast}
        receiptBook={null}
        createReceiptBook={createReceiptBook}
        updateReceiptBook={updateReceiptBook}
      />
      <ReceiptBookFormModal
        mode="edit"
        isOpen={openModals.has('edit-receipt-book-modal')}
        onClose={() => closeModal('edit-receipt-book-modal')}
        showToast={showToast}
        receiptBook={editingBook}
        createReceiptBook={createReceiptBook}
        updateReceiptBook={updateReceiptBook}
      />
      <ViewReceiptBookModal
        isOpen={openModals.has('view-receipt-book-modal')}
        onClose={() => closeModal('view-receipt-book-modal')}
        showToast={showToast}
        receiptBook={viewingBook}
        canEdit={permissions.edit}
        onEdit={(book) => { closeModal('view-receipt-book-modal'); openEditModal(book) }}
      />
      <Toast toast={toast} />

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete {deleteTarget.bookCode}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this receipt book. This can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteReceiptBook.isPending} onClick={confirmDeleteReceiptBook}>
                <i className="lni lni-trash-can"></i> {deleteReceiptBook.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
