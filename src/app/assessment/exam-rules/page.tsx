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
import { ExamRuleFormModal } from './_components/ExamRuleFormModal'
import { ExamRuleViewModal } from './_components/ExamRuleViewModal'
import { EXAM_RULES_KEY, useDeleteExamRule } from '@/hooks/assessment/useExamRules'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { ExamRuleDto, getExamRules } from '@/lib/api/assessment/examRule'
import { PageHelpButton } from '@/components/HelpPanel'

const PAGE_SIZE = 10

const SECTION_TYPE_FILTERS: { label: string; value: number | undefined }[] = [
  { label: 'All Types', value: undefined },
  { label: 'MCQ', value: 1 },
  { label: 'Descriptive', value: 2 },
]

export default function ExamRulesPage() {
  const permissions = usePagePermissions()
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingGuid, setEditingGuid] = useState<string | null>(null)
  const [isViewModalOpen, setIsViewModalOpen] = useState(false)
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ guid: string; name: string } | null>(null)
  const [sectionType, setSectionType] = useState<number | undefined>(undefined)

  const table = useServerTable({
    queryKey: [...EXAM_RULES_KEY, sectionType ?? 'all'],
    fetchPage: (p, ps, s) => getExamRules(p, ps, s, sectionType),
    pageSize: PAGE_SIZE,
    minSearch: 1,
  })
  const { items: rows, search, setSearch, term, page, setPage, totalPages, totalCount } = table
  const loading = table.isLoading || table.searchPending
  const pageItems = table.searchPending ? [] : rows
  const deleteMut = useDeleteExamRule()

  // Dynamically calculate max sections across current page items to generate columns (minimum 3: A, B, C)
  const maxSectionsCount = Math.max(3, ...pageItems.map(r => r.sections?.length || 0))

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
    setIsViewModalOpen(false)
    setEditingGuid(viewingGuid)
    setIsModalOpen(true)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    try {
      await deleteMut.mutateAsync(deleteTarget.guid)
      setDeleteTarget(null)
      setSuccessPopup({ title: 'Exam Rule Deleted', subtitle: 'Exam Rule deleted successfully.' })
    } catch (err: any) {
      setDeleteTarget(null)
      setFailurePopup({ title: 'Delete Failed', subtitle: err.message || 'Failed to delete' })
    }
  }

  function countSections(r: ExamRuleDto) {
    if (r.sections?.length) return r.sections.length
    let count = 0
    const hasData = (sec: any) => sec && sec.maxQuestions > 0
    if (hasData((r as any).sectionA)) count++
    if (hasData((r as any).sectionB)) count++
    if (hasData((r as any).sectionC)) count++
    return count
  }

  return (
    <div id="page-exam-rules">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-semibold text-g900">Exam Rules Master</h1>
          <p className="text-sm text-g500 mt-0.5">Manage reusable exam paper blueprints and section configurations</p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">          {permissions.add && <button className="btn btn-primary flex-1 sm:flex-none justify-center whitespace-nowrap" onClick={handleAddNew}><i className="lni lni-plus" /> Add Exam Rule</button>}
          <PageHelpButton />
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <h2 className="text-base font-semibold text-g800">Exam Rules</h2>
            <p className="text-xs text-g400 mt-0.5">{totalCount.toLocaleString()} total active rules</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
            <div className="flex items-center gap-1" role="group" aria-label="Section type filter">
              {SECTION_TYPE_FILTERS.map(opt => (
                <button
                  key={opt.label}
                  type="button"
                  className={`btn btn-sm ${sectionType === opt.value ? 'btn-primary' : 'btn-neu'}`}
                  onClick={() => { setSectionType(opt.value); setPage(1) }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <TableSearch
              className="w-full sm:w-64"
              placeholder="Search by code or name…"
              value={search}
              onChange={setSearch}
            />
          </div>
        </div>

        <ScrollTable>
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th>Code</th>
                <th>Name</th>
                {Array.from({ length: maxSectionsCount }).flatMap((_, i) => {
                  const secChar = String.fromCharCode(65 + i)
                  // Add a light left border for visual separation of sections
                  const borderClass = "border-l border-slate-200"
                  return [
                    <th key={`sec-${secChar}-total`} className={`text-right ${borderClass}`} style={{ whiteSpace: 'normal', minWidth: 100 }}>Sec. {secChar}<br/>Total Qns</th>,
                    <th key={`sec-${secChar}-max`} className="text-right" style={{ whiteSpace: 'normal', minWidth: 100 }}>Sec. {secChar}<br/>Max Qns</th>,
                    <th key={`sec-${secChar}-mark`} className="text-right" style={{ whiteSpace: 'normal', minWidth: 100 }}>Sec. {secChar}<br/>Marks/Qn</th>,
                    <th key={`sec-${secChar}-type`} style={{ whiteSpace: 'normal', minWidth: 100 }}>Sec. {secChar}<br/>Type</th>
                  ]
                })}
              </tr>
            </thead>
            <tbody>
              {loading
                ? <TableLoadingState colSpan={3 + (maxSectionsCount * 4)} />
                : table.isError
                  ? (
                    <tr>
                      <td colSpan={3 + (maxSectionsCount * 4)} className="text-center py-8">
                        <div className="text-sm font-semibold text-clr-red mb-1">Could not load exam rules.</div>
                        <button type="button" className="btn btn-neu btn-sm mt-2" onClick={() => table.refetch()}>
                          <i className="lni lni-reload" /> Retry
                        </button>
                      </td>
                    </tr>
                  )
                  : pageItems.length === 0
                    ? <EmptyState colSpan={3 + (maxSectionsCount * 4)} hasFilters={!!term || sectionType !== undefined} onClearFilters={() => { setSearch(''); setSectionType(undefined); setPage(1) }} />
                    : null}
              {pageItems.map(r => {
                const getTypeLabel = (t: number | null | undefined) => {
                  if (t === 1) return 'MCQ'
                  if (t === 2) return 'DQ'
                  return ''
                }

                return (
                  <tr key={r.examRuleGuid}>
                    <td>
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => handleView(r.examRuleGuid)}>
                          <i className="lni lni-eye" /> View
                        </button>
                        {permissions.edit && (
                          <button className="btn btn-neu btn-sm" onClick={() => handleEdit(r.examRuleGuid)}>
                            <i className="lni lni-pencil" /> Edit
                          </button>
                        )}
                        {permissions.delete && (
                          <button className="btn btn-neu btn-sm text-clr-red" onClick={() => setDeleteTarget({ guid: r.examRuleGuid, name: r.ruleName || '' })}>
                            <i className="lni lni-trash-can" /> Delete
                          </button>
                        )}
                      </ActionMenu>
                    </td>
                    <td className="font-mono text-sm">{r.ruleCode}</td>
                    <td className="font-medium">{r.ruleName}</td>
                    {Array.from({ length: maxSectionsCount }).flatMap((_, i) => {
                      const sec = r.sections?.[i] || (i === 0 ? (r as any).sectionA : i === 1 ? (r as any).sectionB : i === 2 ? (r as any).sectionC : undefined)
                      const secChar = String.fromCharCode(65 + i)
                      const borderClass = "border-l border-slate-200"
                      return [
                        <td key={`val-${secChar}-total`} className={`text-right ${borderClass}`}>{sec?.maxQuestions ?? 0}</td>,
                        <td key={`val-${secChar}-max`} className="text-right">{sec?.attemptQuestions ?? 0}</td>,
                        <td key={`val-${secChar}-mark`} className="text-right">{sec?.mark ?? 0}</td>,
                        <td key={`val-${secChar}-type`}>{getTypeLabel(sec?.type)}</td>
                      ]
                    })}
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
          itemLabel="rules"
          onPageChange={setPage}
        />
      </div>

      <ExamRuleFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        editingGuid={editingGuid}
      />

      <ExamRuleViewModal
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
            <div className="perm-delete-title">Delete {deleteTarget.name}?</div>
            <div className="perm-delete-sub">
              This will permanently delete this exam rule. This can&apos;t be undone.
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
