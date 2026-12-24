'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { SearchSelect } from '@/components/SearchSelect'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { TableSearch } from '@/components/TableSearch'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { ActionMenu } from '@/components/ActionMenu'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { PageHelpButton } from '@/components/HelpPanel'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { ProjectReviewFormModal } from '@/components/modals/assessment/ProjectReviewFormModal'
import {
  useProjectReviewUnits,
  useProjectReviewStudents,
  useProjectReviews,
  useDeleteProjectReview
} from '@/hooks/assessment/useProjectReviews'

export default function ProjectReviewsPage() {
  const permissions = usePagePermissions()
  const router = useRouter()

  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  // Filters
  const [unitGuid, setUnitGuid] = useState('')
  const [proposalGuid, setProposalGuid] = useState('')
  const [reviewSearchInput, setReviewSearchInput] = useState('')
  const [reviewSearch, setReviewSearch] = useState('')
  const [reviewPage, setReviewPage] = useState(1)
  const REVIEW_PAGE_SIZE = 10

  useEffect(() => {
    const t = setTimeout(() => {
      const next = reviewSearchInput.trim()
      setReviewSearch(prev => {
        if (prev !== next) setReviewPage(1)
        return next
      })
    }, 350)
    return () => clearTimeout(t)
  }, [reviewSearchInput])

  const { data: units, isLoading: isLoadingUnits, error: unitsError } = useProjectReviewUnits()
  const { data: students, isLoading: isLoadingStudents, error: studentsError } = useProjectReviewStudents(unitGuid)
  
  const {
    data: reviewData,
    isLoading: isLoadingReviews,
    isFetching: isFetchingReviews,
    isError: isReviewsError,
    error: reviewsError,
  } = useProjectReviews(proposalGuid || null, {
    page: reviewPage,
    pageSize: REVIEW_PAGE_SIZE,
    search: reviewSearch,
  })
  const totalReviewCount = reviewData?.totalCount ?? reviewData?.reviews?.length ?? 0
  const effectiveReviewPageSize = reviewData?.pageSize && reviewData.pageSize > 0 ? reviewData.pageSize : REVIEW_PAGE_SIZE
  const totalReviewPages = Math.max(1, Math.ceil(totalReviewCount / effectiveReviewPageSize))
  const currentReviewPage = Math.min(reviewData?.pageNumber ?? reviewPage, totalReviewPages)
  const deleteMut = useDeleteProjectReview()

  useEffect(() => {
    const err = reviewsError || studentsError || unitsError
    if (err instanceof Error && err.message) {
      setFailurePopup({ title: 'Load Failed', subtitle: err.message })
    }
  }, [reviewsError, studentsError, unitsError])

  const unitOptions = useMemo(() => {
    if (!units) return []
    return units.map(u => ({ value: u.unitGuid, label: `${u.unitCode} - ${u.unitName}` }))
  }, [units])

  const studentOptions = useMemo(() => {
    if (!students) return []
    return students.map(s => ({ value: s.proposalGuid, label: `${s.studentNum} - ${s.studentName}` }))
  }, [students])

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingGuid, setEditingGuid] = useState<string | null>(null)

  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false)
  const [deletingGuid, setDeletingGuid] = useState<string | null>(null)

  const handleEdit = (guid: string) => {
    setEditingGuid(guid)
    setIsFormOpen(true)
  }

  const handleDeleteClick = (guid: string) => {
    setDeletingGuid(guid)
    setIsConfirmDeleteOpen(true)
  }

  const handleConfirmDelete = () => {
    if (!deletingGuid) return
    deleteMut.mutate(deletingGuid, {
      onSuccess: () => {
        setIsConfirmDeleteOpen(false)
        setDeletingGuid(null)
        setSuccessPopup({ title: 'Review Deleted!', subtitle: 'Review deleted successfully.' })
      },
      onError: (err: any) => {
        setFailurePopup({ title: 'Delete Failed', subtitle: err?.message || 'Failed to delete review' })
      }
    })
  }

  return (
    <div className="pg-cont">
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

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
        <div>
          <div className="pg-title">Project Reviews</div>
          <div className="pg-sub text-xs text-slate-500">
            Manage reviews and track progress of student project proposals
          </div>
        </div>
        <PageHelpButton />
      </div>

      {/* Top Filters */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-4 mb-4 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5 flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-700 shrink-0 w-24">
              Course Unit<span className="text-rose-600 font-bold">*</span>
            </label>
            <div className="flex-1 min-w-0">
              <SearchSelect
                placeholder="Select Course Unit..."
                options={unitOptions}
                value={unitGuid}
                onChange={(val) => {
                  setUnitGuid(val)
                  setProposalGuid('')
                  setReviewSearchInput('')
                  setReviewSearch('')
                  setReviewPage(1)
                }}
              />
            </div>
          </div>

          <div className="md:col-span-5 flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-700 shrink-0 w-16">
              Student<span className="text-rose-600 font-bold">*</span>
            </label>
            <div className="flex-1 min-w-0">
              <SearchSelect
                placeholder="Select Student..."
                options={studentOptions}
                value={proposalGuid}
                onChange={(val) => {
                  setProposalGuid(val)
                  setReviewSearchInput('')
                  setReviewSearch('')
                  setReviewPage(1)
                }}
                disabled={!unitGuid || isLoadingStudents}
              />
            </div>
          </div>
        </div>
      </div>

      {proposalGuid && reviewData && (
        <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 mb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-blue-900 mb-1">{reviewData.projectName}</h3>
            {reviewData.members && (
              <div className="text-xs text-blue-700 mb-1">Members: {reviewData.members}</div>
            )}
            {reviewData.synopsisFileName && reviewData.synopsisUrl ? (
              <a href={reviewData.synopsisUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                <i className="lni lni-empty-file"></i> {reviewData.synopsisFileName}
              </a>
            ) : reviewData.synopsisFileName ? (
              <span className="text-xs text-slate-600 flex items-center gap-1">
                <i className="lni lni-empty-file"></i> {reviewData.synopsisFileName}
              </span>
            ) : (
              <span className="text-xs text-slate-500 italic">No synopsis document attached</span>
            )}
          </div>
        </div>
      )}

      {/* Reviews Table */}
      <div className="card">
        <div className="card-hdr flex-wrap gap-3">
          <div className="font-semibold text-lg flex items-center gap-2">
            <span className="ctitle-icon"><i className="lni lni-list"></i></span> Review History
            {proposalGuid && reviewData && (
              <span className="badge badge-grey text-xs tabular-nums">{totalReviewCount}</span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {proposalGuid && (
              <TableSearch
                className="w-full sm:w-64"
                placeholder="Search status or recommendations..."
                value={reviewSearchInput}
                onChange={setReviewSearchInput}
                results={[]}
                minChars={999}
              />
            )}
            {proposalGuid && permissions.add && (
              <button className="btn btn-primary btn-sm" onClick={() => { setEditingGuid(null); setIsFormOpen(true) }}>
                <i className="lni lni-plus"></i> Add New Review
              </button>
            )}
          </div>
        </div>
        
        <ScrollTable>
          <table>
            <thead>
              <tr>
                <th className="w-16">Action</th>
                <th className="w-48 text-center">Review Date</th>
                <th>Current Status</th>
                <th>Recommendations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white" style={{ opacity: isFetchingReviews && !isLoadingReviews ? 0.6 : 1 }}>
              {!proposalGuid ? (
                <EmptyState colSpan={4} title="Select a Student" subtitle="Please select a course unit and a student to view their project reviews." />
              ) : isLoadingReviews ? (
                <TableLoadingState colSpan={4} title="Loading reviews..." />
              ) : isReviewsError ? (
                <tr>
                  <td colSpan={4} className="text-clr-red text-center" style={{ padding: 24 }}>
                    <i className="lni lni-warning"></i> {(reviewsError as Error)?.message || 'Could not load project reviews.'}
                  </td>
                </tr>
              ) : !reviewData || !reviewData.reviews || reviewData.reviews.length === 0 ? (
                <EmptyState
                  colSpan={4}
                  title={reviewSearch ? 'No reviews match your search.' : 'No reviews found for this project proposal.'}
                  hasFilters={Boolean(reviewSearch)}
                  onClearFilters={() => { setReviewSearchInput(''); setReviewSearch(''); setReviewPage(1) }}
                />
              ) : (
                reviewData.reviews.map((row) => (
                  <tr key={row.reviewGuid} className="hover:bg-slate-50/70 transition-colors">
                    <td className="text-center">
                      {(permissions.edit || permissions.delete) && (
                        <ActionMenu>
                          {permissions.edit && (
                            <button className="btn btn-neu btn-sm w-full text-left" onClick={() => handleEdit(row.reviewGuid)}>
                              <i className="lni lni-pencil mr-2 text-slate-400"></i>Edit Review
                            </button>
                          )}
                          {permissions.delete && (
                            <button className="btn btn-neu btn-sm w-full text-left text-rose-600" onClick={() => handleDeleteClick(row.reviewGuid)}>
                              <i className="lni lni-trash-can mr-2 text-rose-400"></i>Delete
                            </button>
                          )}
                        </ActionMenu>
                      )}
                    </td>
                    <td className="text-center font-semibold text-slate-700">
                      {row.reviewDate ? new Date(row.reviewDate).toLocaleDateString('en-GB') : '-'}
                    </td>
                    <td className="text-slate-800">{row.currentStatus || '-'}</td>
                    <td className="text-slate-800">{row.recommendations || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollTable>
        {proposalGuid && (
          <Pagination
            page={currentReviewPage}
            totalPages={totalReviewPages}
            totalCount={totalReviewCount}
            itemLabel="reviews"
            onPageChange={setReviewPage}
          />
        )}
      </div>

      {/* Add / Edit Review Modal */}
      <ProjectReviewFormModal 
        isOpen={isFormOpen} 
        onClose={() => {
          setIsFormOpen(false)
          setEditingGuid(null)
        }} 
        proposalGuid={proposalGuid}
        reviewGuid={editingGuid}
      />

      {/* Delete Confirmation Overlay */}
      {isConfirmDeleteOpen && deletingGuid && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete Review?</div>
            <div className="perm-delete-sub">
              Are you sure you want to delete this project review? This action cannot be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => { setIsConfirmDeleteOpen(false); setDeletingGuid(null) }}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteMut.isPending} onClick={handleConfirmDelete}>
                <i className="lni lni-trash-can"></i> {deleteMut.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
