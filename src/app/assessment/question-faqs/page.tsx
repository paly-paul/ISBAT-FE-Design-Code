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
import { useServerTable } from '@/hooks/useServerTable'
import { QuestionFaqFormModal } from './_components/QuestionFaqFormModal'
import { QuestionFaqViewModal } from './_components/QuestionFaqViewModal'
import { QUESTION_FAQS_KEY, useDeleteQuestionFaq } from '@/hooks/assessment/useQuestionFaqs'
import { getQuestionFaqs } from '@/lib/api/assessment/questionFaq'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { PageHelpButton } from '@/components/HelpPanel'

const PAGE_SIZE = 10

export default function QuestionFaqsPage() {
  const permissions = usePagePermissions()
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)
  
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingGuid, setEditingGuid] = useState<string | null>(null)
  
  const [isViewModalOpen, setIsViewModalOpen] = useState(false)
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)
  
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)

  const table = useServerTable({
    queryKey: QUESTION_FAQS_KEY,
    fetchPage: getQuestionFaqs,
    pageSize: PAGE_SIZE,
    minSearch: 1,
  })
  const { items: rows, search, setSearch, term, page, setPage, totalPages, totalCount } = table
  const loading = table.isLoading || table.searchPending
  const pageItems = table.searchPending ? [] : rows
  const deleteMut = useDeleteQuestionFaq()

  function handleAddNew() {
    setEditingGuid(null)
    setIsModalOpen(true)
  }

  function handleEdit(guid: string) {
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
    if (!deleteTarget) return
    try {
      await deleteMut.mutateAsync(deleteTarget)
      setDeleteTarget(null)
      setSuccessPopup({ title: 'FAQ Deleted', subtitle: 'FAQ deleted successfully.' })
    } catch (err: any) {
      setDeleteTarget(null)
      setFailurePopup({ title: 'Delete Failed', subtitle: err.message || 'Failed to delete' })
    }
  }

  return (
    <div id="page-question-faqs">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Question FAQs</h1>
          <p className="text-sm text-g500 mt-0.5">Manage frequently asked questions and their standard answers</p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">          {permissions.add && (
            <button className="btn btn-primary flex-1 sm:flex-none justify-center whitespace-nowrap" onClick={handleAddNew}>
              <i className="lni lni-plus" /> Add FAQ
            </button>
          )}
          <PageHelpButton />
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <h2 className="text-base font-semibold text-g800">FAQ List</h2>
            <p className="text-xs text-g400 mt-0.5">{totalCount.toLocaleString()} total entries</p>
          </div>
          <TableSearch
            className="w-full sm:w-64"
            placeholder="Search question or answer…"
            value={search}
            onChange={setSearch}
          />
        </div>

        <ScrollTable>
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th style={{ width: '40%' }}>Question</th>
                <th style={{ width: '60%' }}>Answer Preview</th>
              </tr>
            </thead>
            <tbody>
              {loading
                ? <TableLoadingState colSpan={3} />
                : table.isError
                  ? (
                    <tr>
                      <td colSpan={3} className="text-center py-8">
                        <div className="text-sm font-semibold text-clr-red mb-1">Could not load question FAQs.</div>
                        <button type="button" className="btn btn-neu btn-sm mt-2" onClick={() => table.refetch()}>
                          <i className="lni lni-reload" /> Retry
                        </button>
                      </td>
                    </tr>
                  )
                  : pageItems.length === 0
                    ? <EmptyState colSpan={3} hasFilters={!!term} onClearFilters={() => setSearch('')} />
                    : null}
              {pageItems.map(r => (
                <tr key={r.questionFaqGuid}>
                  <td>
                    <ActionMenu>
                      <button className="btn btn-neu btn-sm" onClick={() => handleView(r.questionFaqGuid)}>
                        <i className="lni lni-eye" /> View
                      </button>
                      {permissions.edit && (
                        <button className="btn btn-neu btn-sm" onClick={() => handleEdit(r.questionFaqGuid)}>
                          <i className="lni lni-pencil" /> Edit
                        </button>
                      )}
                      {permissions.delete && (
                        <button className="btn btn-neu btn-sm text-clr-red" onClick={() => setDeleteTarget(r.questionFaqGuid)}>
                          <i className="lni lni-trash-can" /> Delete
                        </button>
                      )}
                    </ActionMenu>
                  </td>
                  <td style={{ maxWidth: 350 }}>
                    <div className="font-medium text-g800 truncate" title={r.questionText || ''}>
                      {r.questionText}
                    </div>
                  </td>
                  <td style={{ maxWidth: 450 }}>
                    <div className="text-g600 truncate" title={r.answerText || ''}>
                      {r.answerText}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>

        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          itemLabel="FAQs"
          onPageChange={setPage}
        />
      </div>

      <QuestionFaqFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        editingGuid={editingGuid}
      />

      <QuestionFaqViewModal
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

      {deleteTarget && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete FAQ?</div>
            <div className="perm-delete-sub">
              This will remove the FAQ entry. This action cannot be undone.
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
