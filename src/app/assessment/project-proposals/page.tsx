'use client'

import React, { useState } from 'react'
import { ScrollTable } from '@/components/ScrollTable'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { ActionMenu } from '@/components/ActionMenu'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { ProjectProposalFormModal } from '@/components/modals/assessment/ProjectProposalFormModal'
import { ProjectProposalViewModal } from '@/components/modals/assessment/ProjectProposalViewModal'
import { ProjectProposalUploadModal } from '@/components/modals/assessment/ProjectProposalUploadModal'
import { TableSearch } from '@/components/TableSearch'
import { Pagination } from '@/components/Pagination'
import { FilterTh } from '@/components/FilterTh'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import {
  useProjectProposals,
  useProjectProposalUnits,
  useDeleteProjectProposal,
} from '@/hooks/assessment/useProjectProposals'
import { getProjectProposalSynopsis, ProjectProposalRow } from '@/lib/api/assessment/projectProposals'
import { PageHelpButton } from '@/components/HelpPanel'

export default function ProjectProposalsPage() {
  const permissions = usePagePermissions()
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingGuid, setEditingGuid] = useState<string | null>(null)
  
  const [isViewOpen, setIsViewOpen] = useState(false)
  const [viewingGuid, setViewingGuid] = useState<string | null>(null)

  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [uploadingGuid, setUploadingGuid] = useState<string | null>(null)
  const [uploadingRow, setUploadingRow] = useState<ProjectProposalRow | null>(null)

  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false)
  const [deletingGuid, setDeletingGuid] = useState<string | null>(null)

  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [unitFilter, setUnitFilter] = useState<string[]>([])
  const [groupFilter, setGroupFilter] = useState<string[]>([])
  const [openFilter, setOpenFilter] = useState<'unit' | 'group' | null>(null)
  const [page, setPage] = useState(1)

  const {
    data: proposals,
    isLoading: isLoadingProposals,
    isError: isProposalsError,
    refetch: refetchProposals,
  } = useProjectProposals()
  const { data: proposalUnits = [], isLoading: unitsLoading } = useProjectProposalUnits()
  const unitOptions = proposalUnits.map(u => ({
    value: u.unitGuid,
    label: `${u.unitCode} — ${u.unitName}`,
  }))
  const deleteMut = useDeleteProjectProposal()

  const filteredProposals = proposals?.filter(p => {
    if (unitFilter.length > 0 && (!p.unitGuid || !unitFilter.includes(p.unitGuid))) return false
    if (groupFilter.length > 0 && !groupFilter.includes(p.isGroup ? 'Group' : 'Solo')) return false
    if (search) {
      const needle = search.toLowerCase()
      const hit = p.projectName.toLowerCase().includes(needle)
        || (p.studentName && p.studentName.toLowerCase().includes(needle))
        || (p.studentNum && p.studentNum.toLowerCase().includes(needle))
        || (p.unitCode && p.unitCode.toLowerCase().includes(needle))
      if (!hit) return false
    }
    return true
  }) || []

  const hasFilters = Boolean(search) || unitFilter.length > 0 || groupFilter.length > 0
  function clearAllFilters() {
    setSearchInput('')
    setSearch('')
    setUnitFilter([])
    setGroupFilter([])
    setOpenFilter(null)
    setPage(1)
  }
  
  const itemsPerPage = 10
  const totalCount = filteredProposals.length
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage))
  const paginatedProposals = filteredProposals.slice((page - 1) * itemsPerPage, page * itemsPerPage)

  const notify = (kind: 'success' | 'error', title: string, subtitle?: string) => {
    if (kind === 'success') setSuccessPopup({ title, subtitle })
    else setFailurePopup({ title, subtitle })
  }

  const handleAdd = () => {
    setEditingGuid(null)
    setIsFormOpen(true)
  }

  const handleOpenUpload = (row?: ProjectProposalRow | null) => {
    if (row) {
      setUploadingGuid(row.proposalGuid)
      setUploadingRow(row)
    } else {
      setUploadingGuid(null)
      setUploadingRow(null)
    }
    setIsUploadOpen(true)
  }

  const handleEdit = (guid: string) => {
    setEditingGuid(guid)
    setIsFormOpen(true)
  }
  
  const handleView = (guid: string) => {
    setViewingGuid(guid)
    setIsViewOpen(true)
  }

  const handleDeleteRequest = (guid: string) => {
    setDeletingGuid(guid)
    setIsConfirmDeleteOpen(true)
  }

  const handleConfirmDelete = () => {
    if (!deletingGuid) return
    deleteMut.mutate(deletingGuid, {
      onSuccess: () => {
        setIsConfirmDeleteOpen(false)
        setDeletingGuid(null)
        setSuccessPopup({ title: 'Proposal Deleted!', subtitle: 'Project proposal deleted successfully.' })
      },
      onError: (err: any) => {
        setIsConfirmDeleteOpen(false)
        setDeletingGuid(null)
        setFailurePopup({ title: 'Delete Failed', subtitle: err?.message || 'Failed to delete proposal.' })
      }
    })
  }

  const handleDownloadSynopsis = async (guid: string, studentName: string) => {
    try {
      const data = await getProjectProposalSynopsis(guid)
      if (data && data.url) {
        window.open(data.url, '_blank')
        setSuccessPopup({ title: 'Synopsis Download Started', subtitle: `Synopsis download started for ${studentName || 'student'}` })
      } else {
        setFailurePopup({ title: 'No Synopsis Found', subtitle: 'No synopsis file found for this proposal.' })
      }
    } catch (err: any) {
      setFailurePopup({ title: 'Download Failed', subtitle: err?.message || 'Failed to download synopsis.' })
    }
  }

  return (
    <div className="page active">
      {successPopup && (
        <SuccessPopupModal
          title={successPopup.title}
          subtitle={successPopup.subtitle}
          zIndex={900}
          onClose={() => setSuccessPopup(null)}
        />
      )}
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          zIndex={900}
          onClose={() => setFailurePopup(null)}
        />
      )}

      <div className="pg-hdr flex justify-between items-end">
        <div>
          <h1 className="pg-title">Project Proposals</h1>
          <p className="pg-sub">Manage and track student project proposals for the current intake.</p>
        </div>
        <div className="flex items-center gap-2">
          {permissions.add && (
            <button className="btn btn-neu" onClick={() => handleOpenUpload(null)}>
              <i className="lni lni-cloud-upload"></i> Upload Document
            </button>
          )}
          {permissions.add && (
            <button className="btn btn-primary" onClick={handleAdd}>
              <i className="lni lni-plus"></i> Add New Proposal
            </button>
          )}
          <PageHelpButton />
        </div>
      </div>

      <div className="card">
        <div className="card-hdr">
          <div className="font-semibold text-lg flex items-center gap-2">
            <span className="ctitle-icon"><i className="lni lni-list"></i></span> Records
          </div>
          <div className="flex gap-2">
            <TableSearch
              className="w-64"
              placeholder="Search records..."
              value={searchInput}
              onChange={setSearchInput}
              onEnter={() => { setSearch(searchInput); setPage(1) }}
              onClear={() => { setSearchInput(''); setSearch(''); setPage(1) }}
            />
            {search && <button className="btn btn-neu" onClick={() => { setSearchInput(''); setSearch(''); setPage(1) }}>Clear</button>}
          </div>
        </div>
        <ScrollTable
          filters={{ unitGuid: unitFilter, group: groupFilter }}
          onResetFilters={() => {
            setUnitFilter([])
            setGroupFilter([])
            setOpenFilter(null)
            setPage(1)
          }}
        >
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}>Action</th>
                <th>Student No</th>
                <th>Student Name</th>
                <th>Unit Code</th>
                <GuidColumnFilter
                  label="Unit Name"
                  options={unitOptions}
                  isLoading={unitsLoading}
                  isOpen={openFilter === 'unit'}
                  activeFilter={unitFilter}
                  onToggle={e => { e.stopPropagation(); setOpenFilter(p => (p === 'unit' ? null : 'unit')) }}
                  onSelect={vals => { setUnitFilter(vals); setPage(1); setOpenFilter(null) }}
                  onClear={() => { setUnitFilter([]); setPage(1); setOpenFilter(null) }}
                  onClose={() => setOpenFilter(null)}
                />
                <th>Project Name</th>
                <th>Lecturer</th>
                <FilterTh
                  label="Group"
                  opts={['Group', 'Solo']}
                  isOpen={openFilter === 'group'}
                  activeFilter={groupFilter}
                  onToggle={e => { e.stopPropagation(); setOpenFilter(p => (p === 'group' ? null : 'group')) }}
                  onSelect={vals => { setGroupFilter(vals); setPage(1); setOpenFilter(null) }}
                  onClear={() => { setGroupFilter([]); setPage(1); setOpenFilter(null) }}
                  onClose={() => setOpenFilter(null)}
                />
              </tr>
            </thead>
            <tbody>
              {isLoadingProposals ? (
                <TableLoadingState colSpan={8} title="Loading project proposals..." />
              ) : isProposalsError ? (
                <tr>
                  <td colSpan={8} className="text-center py-8">
                    <div className="text-sm font-semibold text-clr-red mb-1">Could not load project proposals.</div>
                    <button type="button" className="btn btn-neu btn-sm mt-2" onClick={() => refetchProposals()}>
                      <i className="lni lni-reload" /> Retry
                    </button>
                  </td>
                </tr>
              ) : paginatedProposals.length === 0 ? (
                <EmptyState colSpan={8} title={hasFilters ? "No project proposals match your filters." : "No project proposals found in this intake."} hasFilters={hasFilters} onClearFilters={clearAllFilters} />
              ) : (
                paginatedProposals.map((row) => (
                  <tr key={row.proposalGuid}>
                    <td className="text-center">
                      <ActionMenu>
                        <button className="btn btn-neu btn-sm" onClick={() => handleView(row.proposalGuid)}>
                          <i className="lni lni-eye"></i> View Details
                        </button>
                        {permissions.add && (
                          <button className="btn btn-neu btn-sm" onClick={() => handleOpenUpload(row)}>
                            <i className="lni lni-cloud-upload"></i> Upload Document
                          </button>
                        )}
                        <button className="btn btn-neu btn-sm" onClick={() => handleDownloadSynopsis(row.proposalGuid, row.studentName || 'Student')}>
                          <i className="lni lni-download"></i> Download Synopsis
                        </button>
                        {row.canEdit && (
                          <>
                            {permissions.edit && (
                              <button className="btn btn-neu btn-sm" onClick={() => handleEdit(row.proposalGuid)}>
                                <i className="lni lni-pencil-alt"></i> Edit
                              </button>
                            )}
                            {permissions.delete && (
                              <button className="btn btn-neu btn-sm text-rose-600 hover:text-rose-700" onClick={() => handleDeleteRequest(row.proposalGuid)}>
                                <i className="lni lni-trash-can"></i> Delete
                              </button>
                            )}
                          </>
                        )}
                      </ActionMenu>
                    </td>
                    <td className="font-mono text-slate-700">{row.studentNum || '-'}</td>
                    <td className="font-medium text-slate-800">{row.studentName || '-'}</td>
                    <td className="font-mono text-slate-700">{row.unitCode || '-'}</td>
                    <td className="text-slate-800">{row.unitName || '-'}</td>
                    <td>{row.projectName}</td>
                    <td className="text-slate-700">{row.facultyName || '-'}</td>
                    <td className="text-center">
                      {row.isGroup ? (
                        <span className="badge badge-indigo" title={`Group of ${row.studentCount || '?'}`}>Group</span>
                      ) : (
                        <span className="badge badge-slate">Solo</span>
                      )}
                    </td>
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
          onPageChange={setPage}
        />
      </div>

      <ProjectProposalFormModal 
        isOpen={isFormOpen} 
        onClose={() => {
          setIsFormOpen(false)
          setEditingGuid(null)
        }} 
        proposalGuid={editingGuid}
      />

      <ProjectProposalViewModal
        isOpen={isViewOpen}
        onClose={() => {
          setIsViewOpen(false)
          setViewingGuid(null)
        }}
        proposalGuid={viewingGuid}
        row={proposals?.find(p => p.proposalGuid === viewingGuid) || null}
        onNotify={notify}
      />

      <ProjectProposalUploadModal
        isOpen={isUploadOpen}
        onClose={() => {
          setIsUploadOpen(false)
          setUploadingGuid(null)
          setUploadingRow(null)
        }}
        proposalGuid={uploadingGuid}
        initialRow={uploadingRow}
      />

      {isConfirmDeleteOpen && deletingGuid && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title">Delete Proposal?</div>
            <div className="perm-delete-sub">
              Are you sure you want to delete this project proposal? This action cannot be undone.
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
