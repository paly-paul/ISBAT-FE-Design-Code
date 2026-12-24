'use client'

import React, { Suspense, useState, useMemo, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { SearchSelect } from '@/components/SearchSelect'
import { TableSearch, TableSearchResult } from '@/components/TableSearch'
import { ScrollTable } from '@/components/ScrollTable'
import { ActionMenu } from '@/components/ActionMenu'
import { Pagination } from '@/components/Pagination'
import { FilterTh } from '@/components/FilterTh'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { SuccessPopup } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import {
  useUeCourseUnits,
  useUeQuestionSummary,
  useUeQuestions,
  useVerifyUeQuestions,
} from '@/hooks/assessment/useUeQuestions'
import { UeQuestionDto, UeCourseUnitDto, UeQuestionReviewStatus } from '@/lib/api/assessment/ueQuestions'
import { RichTextDisplay, stripHtmlTags } from '@/components/RichTextEditor'
import { UeQuestionModal } from '@/components/modals/assessment/UeQuestionModal'
import { ViewUeQuestionModal } from '@/components/modals/assessment/ViewUeQuestionModal'
import { PageHelpButton } from '@/components/HelpPanel'

function QpUploadVettingContent() {
  const searchParams = useSearchParams()
  const permissions = usePagePermissions()

  // ── Mode Tabs ─────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'faculty' | 'vetting'>(() =>
    searchParams.get('tab') === 'vetting' ? 'vetting' : 'faculty',
  )

  // ── Filters & Scoping ─────────────────────────────────────────────────────
  const [selectedCourseUnitGuid, setSelectedCourseUnitGuid] = useState<string>('')
  // The user's Theory/Practical pick; only used for units that have both
  // banks. The type actually sent (ueType) is derived from the unit below.
  const [ueChoice, setUeChoice] = useState<number>(0) // 0 = Theory, 1 = Practical
  const [activeLevel, setActiveLevel] = useState<number>(1) // 1 = Sec A, 2 = Sec B, 3 = Sec C

  // ── Table Search & Pagination (Faculty Upload) ────────────────────────────
  const [search, setSearch] = useState('')
  const [reviewStatus, setReviewStatus] = useState<'' | UeQuestionReviewStatus>('')
  const [page, setPage] = useState(1)
  const pageSize = 10

  // ── Table Search & Pagination (Vetting Queue) ─────────────────────────────
  const [vettingSearch, setVettingSearch] = useState('')
  const [vettingPage, setVettingPage] = useState(1)
  const [vettingFilters, setVettingFilters] = useState<Record<string, string[]>>({})

  // ── Column Filter Dropdowns ───────────────────────────────────────────────
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [filters, setFilters] = useState<Record<string, string[]>>({})

  const handleFilterSelect = (col: string, vals: string[]) => {
    setFilters(prev => ({ ...prev, [col]: vals }))
    setOpenFilter(null)
  }

  const handleVettingFilterSelect = (col: string, vals: string[]) => {
    setVettingFilters(prev => ({ ...prev, [col]: vals }))
    setOpenFilter(null)
  }

  // ── Modals State ──────────────────────────────────────────────────────────
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false)
  const [editingQuestion, setEditingQuestion] = useState<UeQuestionDto | null>(null)
  const [viewingQuestion, setViewingQuestion] = useState<UeQuestionDto | null>(null)
  const [isVerifyDialogOpen, setIsVerifyDialogOpen] = useState(false)
  const [successModal, setSuccessModal] = useState<{ title: string; subtitle: string } | null>(null)
  // Set when Verify answers 409 exam_commenced; shown only while the same
  // unit and UE type are selected (Theory and Practical have their own dates).
  const [examClosed, setExamClosed] = useState<{ guid: string; ueType: number; msg: string } | null>(null)

  // ── Popup State ───────────────────────────────────────────────────────────
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  // ── Data Queries ──────────────────────────────────────────────────────────
  const { data: courseUnits = [], isLoading: isCuLoading, isError: isCuError, error: cuError } = useUeCourseUnits()

  // Auto-select first unit
  useEffect(() => {
    if (courseUnits.length > 0 && !selectedCourseUnitGuid) {
      setSelectedCourseUnitGuid(courseUnits[0].courseUnitGuid)
    }
  }, [courseUnits, selectedCourseUnitGuid])

  const handleCourseUnitSelect = (guid: string) => {
    setSelectedCourseUnitGuid(guid)
  }

  const selectedUnit = useMemo(() => {
    return courseUnits.find(cu => cu.courseUnitGuid === selectedCourseUnitGuid)
  }, [courseUnits, selectedCourseUnitGuid])

  // UE type sent on every call (summary, questions, verify, add/edit), driven
  // by the unit's allowedUeTypes: a single-type unit always uses its own type
  // (a Practical-only unit must never default to Theory); Combined and
  // untyped units use the user's selection.
  const ueOptions = unitUeTypes(selectedUnit)
  const ueType = ueOptions.length === 1 ? ueOptions[0] : (ueOptions.includes(ueChoice) ? ueChoice : ueOptions[0])
  const showUeSelector = ueOptions.length > 1

  const {
    data: summary = { totalCount: 0, sectionACount: 0, sectionBCount: 0, sectionCCount: 0, isVerified: false },
    isLoading: isSummaryLoading,
    isError: isSummaryError,
    error: summaryError,
  } = useUeQuestionSummary(selectedCourseUnitGuid, 5, ueType)

  const effectiveReviewStatus: UeQuestionReviewStatus | undefined =
    reviewStatus === 'OpenForReview'
      ? 'OpenForReview'
      : reviewStatus === 'Verified' && permissions.verify
        ? 'Verified'
        : undefined

  const {
    data: questions = [],
    isLoading: isQuestionsLoading,
    isError: isQuestionsError,
    error: questionsError,
  } = useUeQuestions(selectedCourseUnitGuid, 5, activeLevel, ueType, effectiveReviewStatus)

  const verifyMut = useVerifyUeQuestions()

  // ── Questions Filtering & Pagination ──────────────────────────────────────
  const filteredQuestions = useMemo(() => {
    let list = [...questions]

    // Type column filter
    const typeFilter = filters['type']
    if (typeFilter && typeFilter.length > 0) {
      list = list.filter(item => {
        const itemType = item.questionType === 1 ? 'MCQ' : 'Descriptive'
        return typeFilter.includes(itemType)
      })
    }

    // Status column filter
    const statusFilter = filters['status']
    if (statusFilter && statusFilter.length > 0) {
      list = list.filter(item => {
        const itemStatus = item.isVerified ? 'Verified' : 'Draft'
        return statusFilter.includes(itemStatus)
      })
    }

    // Text search
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(
        item =>
          stripHtmlTags(item.questionText).toLowerCase().includes(q) ||
          stripHtmlTags(item.answerText).toLowerCase().includes(q) ||
          item.option1Text?.toLowerCase().includes(q) ||
          item.option2Text?.toLowerCase().includes(q) ||
          item.option3Text?.toLowerCase().includes(q) ||
          item.option4Text?.toLowerCase().includes(q)
      )
    }

    return list
  }, [questions, search, filters])

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / pageSize))
  const paginatedQuestions = useMemo(() => {
    const start = (page - 1) * pageSize
    return filteredQuestions.slice(start, start + pageSize)
  }, [filteredQuestions, page])

  const searchResults: TableSearchResult[] = useMemo(() => {
    return filteredQuestions.slice(0, 8).map(q => ({
      id: q.questionGuid,
      primary: stripHtmlTags(q.questionText) || 'Untitled Question',
      secondary: q.questionType === 1 ? 'MCQ' : 'Descriptive',
    }))
  }, [filteredQuestions])

  useEffect(() => {
    setPage(1)
  }, [activeLevel, search, selectedCourseUnitGuid, ueType, filters])

  // ── Vetting Queue Filtering & Pagination ──────────────────────────────────
  const subjectCodeOptions = useMemo(() => {
    return Array.from(new Set(courseUnits.map(cu => cu.courseUnitCode || '').filter(Boolean)))
  }, [courseUnits])

  const filteredVettingUnits = useMemo(() => {
    let list = [...courseUnits]

    const codeFilter = vettingFilters['code']
    if (codeFilter && codeFilter.length > 0) {
      list = list.filter(cu => cu.courseUnitCode && codeFilter.includes(cu.courseUnitCode))
    }

    if (vettingSearch.trim()) {
      const q = vettingSearch.trim().toLowerCase()
      list = list.filter(
        cu =>
          (cu.courseUnitName && cu.courseUnitName.toLowerCase().includes(q)) ||
          (cu.courseUnitCode && cu.courseUnitCode.toLowerCase().includes(q))
      )
    }

    return list
  }, [courseUnits, vettingSearch, vettingFilters])

  const vettingTotalPages = Math.max(1, Math.ceil(filteredVettingUnits.length / pageSize))
  const paginatedVettingUnits = useMemo(() => {
    const start = (vettingPage - 1) * pageSize
    return filteredVettingUnits.slice(start, start + pageSize)
  }, [filteredVettingUnits, vettingPage])

  const vettingSearchResults: TableSearchResult[] = useMemo(() => {
    return filteredVettingUnits.slice(0, 8).map(cu => ({
      id: cu.courseUnitGuid,
      primary: cu.courseUnitName || '',
      secondary: cu.courseUnitCode || '',
    }))
  }, [filteredVettingUnits])

  useEffect(() => {
    setVettingPage(1)
  }, [vettingSearch, vettingFilters])

  // ── Actions ───────────────────────────────────────────────────────────────
  const handleOpenAddModal = () => {
    if (!permissions.add) return
    setEditingQuestion(null)
    setIsAddEditModalOpen(true)
  }

  const handleOpenEditModal = (q: UeQuestionDto) => {
    if (!permissions.edit) return
    setEditingQuestion(q)
    setIsAddEditModalOpen(true)
  }

  const handleConfirmVerify = () => {
    if (!selectedCourseUnitGuid || !permissions.verify) return
    verifyMut.mutate(
      { courseUnitGuid: selectedCourseUnitGuid, category: 5, ueType },
      {
        onSuccess: (count) => {
          setIsVerifyDialogOpen(false)
          const otherTypeName = ueType === 0 ? 'Practical' : 'Theory'
          setSuccessModal({
            title: 'Question Paper Verified & Locked',
            subtitle: showUeSelector
              ? `${count} questions for ${ueType === 0 ? 'Theory' : 'Practical'} have been officially verified and locked. Note: This is a Combined Course Unit — please ensure you also verify the ${otherTypeName} paper.`
              : `${count} questions across Sections A, B, and C have been officially verified and locked against edits.`,
          })
        },
        onError: (err: any) => {
          const code: string | undefined = err?.code
          // 409 exam_commenced: the exam date for this unit + UE type has
          // passed, so it can never be verified now. Close the dialog (a
          // retry can't succeed) and keep a notice on the page.
          if (code === 'exam_commenced') {
            const msg = err?.message || 'The exam date has passed. Questions can no longer be verified.'
            setIsVerifyDialogOpen(false)
            setExamClosed({ guid: selectedCourseUnitGuid, ueType, msg })
            setFailurePopup({ title: 'Verification Closed', subtitle: msg })
            return
          }
          const fallback = code === 'forbidden'
            ? 'You don’t have permission to verify question papers.'
            : 'Verification failed. Please try again.'
          setFailurePopup({
            title: code === 'forbidden' ? 'Permission Denied' : 'Verification Failed',
            subtitle: err?.message || fallback,
          })
        },
      }
    )
  }

  // Options for SearchSelect
  const courseUnitOptions = useMemo(() => {
    return courseUnits.map(cu => ({
      value: cu.courseUnitGuid,
      label: `${cu.courseUnitCode ? cu.courseUnitCode + ' – ' : ''}${cu.courseUnitName || 'Untitled Unit'} (${unitUeLabel(cu)})`,
    }))
  }, [courseUnits])

  const isLocked = Boolean(summary.isVerified)

  return (
    <div className="page active" id="page-qp-vetting">
      {/* ── Page Header ─────────────────────────────────────────────────────── */}
      <div className="pg-hdr">
        <div>
          <div className="pg-title">Question Paper Vetting</div>
          <div className="pg-sub">Faculty upload · Committee split-pane review · Lock on verify</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!isLocked && permissions.add && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleOpenAddModal}
              disabled={!selectedCourseUnitGuid}
            >
              <i className="lni lni-plus"></i> Add Question
            </button>
          )}
          {!isLocked && summary.totalCount > 0 && permissions.verify && (
            <button
              type="button"
              className="btn btn-neu"
              onClick={() => setIsVerifyDialogOpen(true)}
              disabled={verifyMut.isPending}
            >
              <i className="lni lni-shield"></i> Verify Paper
            </button>
          )}
          <PageHelpButton />
        </div>
      </div>

      {/* ── Tabs (Faculty Upload vs Vetting List) ────────────────────── */}
      <div className="flex flex-wrap items-center gap-2.5 mb-6">
        <button
          type="button"
          className={`btn ${activeTab === 'faculty' ? 'btn-primary' : 'btn-neu'} flex items-center gap-2 text-xs font-semibold`}
          onClick={() => setActiveTab('faculty')}
        >
          <i className="lni lni-upload"></i>
          <span>Faculty Upload</span>
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'vetting' ? 'btn-primary' : 'btn-neu'} flex items-center gap-2 text-xs font-semibold`}
          onClick={() => setActiveTab('vetting')}
        >
          <i className="lni lni-users"></i>
          <span>Vetting List</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ml-1 ${
            activeTab === 'vetting' ? 'bg-white/20 text-white' : 'bg-red-50 text-red-600 border border-red-100'
          }`}>
            {courseUnits.length}
          </span>
        </button>
      </div>

      {/* ── Tab 1: Faculty Upload & Question Paper Workspace ───────────────── */}
      {activeTab === 'faculty' && (
        <div className="flex flex-col gap-5">
          
          {/* Top Row: Scope Selection & Summary Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            
            {/* Selection & Scope */}
            <div className="lg:col-span-5 card p-4 sm:p-5 flex flex-col justify-between">
              <div className="card-title mb-3">
                <span className="ctitle-icon"><i className="lni lni-agenda"></i></span> Selection &amp; Scope
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                  <label className="text-[12px] font-semibold text-slate-700 block mb-1.5">
                    Subject / Course Unit <span className="text-red-500">*</span>
                  </label>
                  <SearchSelect
                    options={courseUnitOptions}
                    value={selectedCourseUnitGuid}
                    onChange={handleCourseUnitSelect}
                    placeholder="Select Course Unit"
                    className="w-full"
                    disabled={isCuLoading}
                  />
                </div>

                <div>
                  <label className="text-[12px] font-semibold text-slate-700 block mb-1.5">
                    Exam Type
                  </label>
                  {showUeSelector ? (
                    <div className="flex gap-1.5" role="group" aria-label="Exam type">
                      {ueOptions.map(t => (
                        <button
                          key={t}
                          type="button"
                          className={`btn btn-sm flex-1 justify-center ${ueType === t ? 'btn-primary' : 'btn-neu'}`}
                          aria-pressed={ueType === t}
                          onClick={() => setUeChoice(t)}
                        >
                          {t === 1 ? 'Practical' : 'Theory'}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md font-medium text-slate-800 flex items-center justify-between">
                      <span className="truncate">
                        {ueType === 1 ? 'UE (Practical)' : 'UE (Theory)'}
                      </span>
                      <span className={`badge ${ueType === 1 ? 'badge-amber' : 'badge-cyan'} text-[10.5px] font-semibold shrink-0`}>
                        {ueType === 1 ? 'Practical only' : 'Theory only'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              {showUeSelector && (
                <div className="mt-3 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 text-[11.5px] text-amber-900 flex items-center gap-2">
                  <i className="lni lni-information text-amber-600 shrink-0"></i>
                  <span>
                    Combined Course Unit: both <strong>Theory</strong> and <strong>Practical</strong> questions must be verified.
                  </span>
                </div>
              )}
            </div>

            {/* Summary Metrics */}
            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="card p-3 sm:p-4 text-center flex flex-col items-center justify-center">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Total Qs</div>
                <div className="text-[22px] font-extrabold text-slate-900 mt-1">
                  {isSummaryLoading ? '—' : summary.totalCount}
                </div>
              </div>
              <div className="card p-3 sm:p-4 text-center cursor-pointer hover:border-purple-300 flex flex-col items-center justify-center transition-colors" onClick={() => setActiveLevel(1)}>
                <div className="text-[11px] font-bold text-purple-700 uppercase">Sec A (MCQ)</div>
                <div className="text-[22px] font-extrabold text-purple-900 mt-1">
                  {isSummaryLoading ? '—' : summary.sectionACount}
                </div>
              </div>
              <div className="card p-3 sm:p-4 text-center cursor-pointer hover:border-blue-300 flex flex-col items-center justify-center transition-colors" onClick={() => setActiveLevel(2)}>
                <div className="text-[11px] font-bold text-blue-700 uppercase">Sec B</div>
                <div className="text-[22px] font-extrabold text-blue-900 mt-1">
                  {isSummaryLoading ? '—' : summary.sectionBCount}
                </div>
              </div>
              <div className="card p-3 sm:p-4 text-center cursor-pointer hover:border-indigo-300 flex flex-col items-center justify-center transition-colors" onClick={() => setActiveLevel(3)}>
                <div className="text-[11px] font-bold text-indigo-700 uppercase">Sec C</div>
                <div className="text-[22px] font-extrabold text-indigo-900 mt-1">
                  {isSummaryLoading ? '—' : summary.sectionCCount}
                </div>
              </div>
            </div>
          </div>

          {/* Question Summary Backend Error Banner */}
          {isSummaryError && (
            <div className="bg-red-50 border border-red-200 rounded-md p-3.5 flex gap-3 text-[12.5px] text-red-900 items-start shadow-xs" role="alert">
              <div className="mt-0.5 text-red-600"><i className="lni lni-warning text-[16px]"></i></div>
              <div>
                <strong className="font-semibold text-red-950">
                  Could not load summary for {selectedUnit?.courseUnitCode || 'this course unit'}:
                </strong>{' '}
                {(summaryError as Error)?.message || 'Failed to load summary counts from server.'}
              </div>
            </div>
          )}

          {/* Verification closed: exam date passed (from a 409 on Verify) */}
          {!isLocked && examClosed && examClosed.guid === selectedCourseUnitGuid && examClosed.ueType === ueType && (
            <div className="bg-amber-50 border border-amber-200 rounded-md p-3.5 flex gap-3 text-[12.5px] text-amber-900 items-start shadow-xs" role="status">
              <div className="mt-0.5 text-amber-600"><i className="lni lni-alarm-clock text-[16px]"></i></div>
              <div>
                <strong className="font-semibold text-amber-950">
                  Verification closed for {selectedUnit?.courseUnitCode || 'this course unit'} ({ueType === 1 ? 'Practical' : 'Theory'}).
                </strong>{' '}
                {examClosed.msg}
              </div>
            </div>
          )}

          {/* Locked State Warning Banner */}
          {isLocked && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-md p-3.5 flex gap-3 text-[12.5px] text-emerald-900 items-start shadow-xs">
              <div className="mt-0.5 text-emerald-600"><i className="lni lni-lock text-[16px]"></i></div>
              <div>
                <strong className="font-semibold text-emerald-950">
                  {selectedUnit?.courseUnitCode || 'Course Unit'} is locked.
                </strong>{' '}
                Question paper was officially verified by the committee. Editing and additions are disabled.
              </div>
            </div>
          )}

          {/* UG Pattern Reminder Box (commented out per user request)
          <div className="card p-5">
            <div className="card-title mb-2">
              <span className="ctitle-icon"><i className="lni lni-information"></i></span> UG Pattern Reminder
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 text-[12.5px] text-slate-700 leading-relaxed shadow-inner space-y-1">
              <div><strong className="text-slate-800">Sec A:</strong> 10 MCQ (2m each) — prepare 20</div>
              <div><strong className="text-slate-800">Sec B:</strong> Any 4 of 6 (15m each) — prepare 12</div>
              <div><strong className="text-slate-800">Sec C:</strong> Any 1 of 2 (20m each) — prepare 4</div>
              <div className="text-slate-500 pt-1 border-t border-slate-200 mt-1">Total: 100 marks (prorated to weightage)</div>
            </div>
          </div>
          */}

          {/* Draft Mode banner (commented out per user request)
          <div className="bg-amber-50 border border-amber-200 rounded-md p-3.5 flex gap-3 text-[12.5px] text-amber-900 items-start shadow-xs">
            <div className="mt-0.5 text-amber-600"><i className="lni lni-timer text-[16px]"></i></div>
            <div>
              <strong className="font-semibold text-amber-950">Draft Mode:</strong> Add questions to Sections A, B, and C below. Once prepared, the Vetting Committee will verify and sign off.
            </div>
          </div>
          */}

          {/* Questions Table Card - Full Width */}
          <div className="card w-full">
              
              {/* Card Header with Section Pills & Search */}
              <div className="card-hdr flex-wrap gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveLevel(1)}
                    className={`btn btn-sm ${
                      activeLevel === 1 ? 'btn-primary' : 'btn-neu'
                    } text-xs font-semibold`}
                  >
                    Section A ({summary.sectionACount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveLevel(2)}
                    className={`btn btn-sm ${
                      activeLevel === 2 ? 'btn-primary' : 'btn-neu'
                    } text-xs font-semibold`}
                  >
                    Section B ({summary.sectionBCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveLevel(3)}
                    className={`btn btn-sm ${
                      activeLevel === 3 ? 'btn-primary' : 'btn-neu'
                    } text-xs font-semibold`}
                  >
                    Section C ({summary.sectionCCount})
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200" role="group" aria-label="Review status filter">
                    <button
                      type="button"
                      onClick={() => { setReviewStatus(''); setPage(1) }}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        !effectiveReviewStatus ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => { setReviewStatus('OpenForReview'); setPage(1) }}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        effectiveReviewStatus === 'OpenForReview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Open for review
                    </button>
                    {permissions.verify && (
                      <button
                        type="button"
                        onClick={() => { setReviewStatus('Verified'); setPage(1) }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                          effectiveReviewStatus === 'Verified' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Verified
                      </button>
                    )}
                  </div>

                  <TableSearch
                    className="w-56"
                    placeholder="Search questions..."
                    value={search}
                    onChange={setSearch}
                    results={searchResults}
                    onSelect={(r) => setSearch(r.primary)}
                  />
                </div>
              </div>

              {/* Scrollable Table */}
              <ScrollTable>
                <table style={{ fontSize: '11.5px' }}>
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}></th>
                      <FilterTh
                        label="TYPE"
                        opts={['MCQ', 'Descriptive']}
                        isOpen={openFilter === 'type'}
                        activeFilter={filters['type'] || []}
                        onToggle={(e) => { e.stopPropagation(); setOpenFilter(openFilter === 'type' ? null : 'type') }}
                        onSelect={(vals) => handleFilterSelect('type', vals)}
                        onClear={() => handleFilterSelect('type', [])}
                        onClose={() => setOpenFilter(null)}
                      />
                      <th>QUESTION STATEMENT</th>
                      <th>ANSWER KEY</th>
                      <FilterTh
                        label="STATUS"
                        opts={['Verified', 'Draft']}
                        isOpen={openFilter === 'status'}
                        activeFilter={filters['status'] || []}
                        onToggle={(e) => { e.stopPropagation(); setOpenFilter(openFilter === 'status' ? null : 'status') }}
                        onSelect={(vals) => handleFilterSelect('status', vals)}
                        onClear={() => handleFilterSelect('status', [])}
                        onClose={() => setOpenFilter(null)}
                      />
                    </tr>
                  </thead>
                  <tbody>
                    {isQuestionsLoading ? (
                      <TableLoadingState colSpan={5} title="Loading section questions…" />
                    ) : isQuestionsError ? (
                      <EmptyState
                        colSpan={5}
                        title={(questionsError as Error)?.message || 'Failed to load questions'}
                        subtitle="Please check the server response or try refreshing."
                      />
                    ) : paginatedQuestions.length === 0 ? (
                      <EmptyState
                        colSpan={5}
                        title="No questions found in this section"
                        subtitle={
                          isLocked
                            ? 'Verified questions may be hidden for regular lecturers.'
                            : permissions.add
                              ? 'Click "+ Add Question" above to prepare questions.'
                              : 'No questions available in this section.'
                        }
                        hasFilters={Boolean(search || effectiveReviewStatus || filters['status']?.length || filters['type']?.length)}
                        onClearFilters={() => { setSearch(''); setReviewStatus(''); setFilters({}); setPage(1) }}
                      />
                    ) : (
                      paginatedQuestions.map((q) => {
                        const isMcq = q.questionType === 1
                        return (
                          <tr key={q.questionGuid} className="hover:bg-slate-50/60">
                            <td>
                              <ActionMenu>
                                <button
                                  className="btn btn-neu btn-sm"
                                  onClick={() => setViewingQuestion(q)}
                                >
                                  <i className="lni lni-search-alt" /> View Details
                                </button>
                                {!isLocked && !q.isVerified && permissions.edit && (
                                  <button
                                    className="btn btn-neu btn-sm"
                                    onClick={() => handleOpenEditModal(q)}
                                  >
                                    <i className="lni lni-pencil" /> Edit Question
                                  </button>
                                )}
                              </ActionMenu>
                            </td>
                            <td>
                              {isMcq ? (
                                <span className="badge badge-purple text-[10px]">MCQ</span>
                              ) : (
                                <span className="badge bg-slate-100 text-slate-700 text-[10px] border border-slate-200">
                                  Descriptive
                                </span>
                              )}
                            </td>
                            <td>
                              <div className="font-medium text-slate-900 line-clamp-2 pr-2">
                                <RichTextDisplay content={q.questionText} />
                              </div>
                            </td>
                            <td>
                              <div className="text-slate-600 line-clamp-1 max-w-xs">
                                {isMcq ? (
                                  <span className="font-semibold text-emerald-800">
                                    ✓ {stripHtmlTags(q.answerText)}
                                  </span>
                                ) : (
                                  <span className="italic text-slate-500">
                                    {stripHtmlTags(q.answerText) ? stripHtmlTags(q.answerText).slice(0, 50) + (stripHtmlTags(q.answerText).length > 50 ? '...' : '') : '—'}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              {q.isVerified ? (
                                <span className="badge badge-green">✓ Verified</span>
                              ) : (
                                <span className="badge badge-amber">Draft</span>
                              )}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </ScrollTable>

              {/* Pagination */}
              {filteredQuestions.length > pageSize && (
                <div className="p-3 border-t border-slate-100">
                  <Pagination
                    page={page}
                    totalPages={totalPages}
                    totalCount={filteredQuestions.length}
                    onPageChange={setPage}
                  />
                </div>
              )}

          </div>

        </div>
      )}

      {/* ── Tab 2: Vetting List Queue ─────────────────────────────────── */}
      {activeTab === 'vetting' && (
        <div className="card">
          <div className="card-hdr">
            <div className="card-title">
              <span className="ctitle-icon"><i className="lni lni-users"></i></span> Vetting Queue
              <span className="card-badge">{filteredVettingUnits.length}</span>
            </div>
            <TableSearch
              className="w-64"
              placeholder="Search by code or course unit..."
              value={vettingSearch}
              onChange={setVettingSearch}
              results={vettingSearchResults}
              onSelect={(r) => setVettingSearch(r.primary || r.secondary || '')}
            />
          </div>

          <ScrollTable>
            <table style={{ fontSize: '12px' }}>
              <thead>
                <tr>
                  <th style={{ width: 48 }}></th>
                  <FilterTh
                    label="SUBJECT CODE"
                    opts={subjectCodeOptions}
                    isOpen={openFilter === 'vetting_code'}
                    activeFilter={vettingFilters['code'] || []}
                    onToggle={(e) => { e.stopPropagation(); setOpenFilter(openFilter === 'vetting_code' ? null : 'vetting_code') }}
                    onSelect={(vals) => handleVettingFilterSelect('code', vals)}
                    onClear={() => handleVettingFilterSelect('code', [])}
                    onClose={() => setOpenFilter(null)}
                  />
                  <th>COURSE UNIT NAME</th>
                  <th style={{ width: 140 }}>INTAKE</th>
                  <th style={{ width: 160 }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {isCuLoading ? (
                  <TableLoadingState colSpan={5} title="Loading vetting queue…" />
                ) : isCuError ? (
                  <EmptyState
                    colSpan={5}
                    title={(cuError as Error)?.message || 'Failed to load course units for vetting queue'}
                    subtitle="Please check your active intake configuration or permissions."
                  />
                ) : paginatedVettingUnits.length === 0 ? (
                  <EmptyState
                    colSpan={5}
                    title="No course units found in queue"
                    hasFilters={Boolean(vettingSearch.trim() || vettingFilters['code']?.length)}
                    onClearFilters={() => {
                      setVettingSearch('')
                      setVettingFilters({})
                    }}
                  />
                ) : (
                  paginatedVettingUnits.map((cu) => (
                    <VettingQueueRow
                      key={cu.courseUnitGuid}
                      cu={cu}
                      onOpenReview={(guid, type) => {
                        setSelectedCourseUnitGuid(guid)
                        setUeChoice(type)
                        setActiveTab('faculty')
                      }}
                    />
                  ))
                )}
              </tbody>
            </table>
          </ScrollTable>

          {filteredVettingUnits.length > pageSize && (
            <div className="p-3 border-t border-slate-100">
              <Pagination
                page={vettingPage}
                totalPages={vettingTotalPages}
                totalCount={filteredVettingUnits.length}
                onPageChange={setVettingPage}
              />
            </div>
          )}
        </div>
      )}

      {/* ── Add / Edit Question Modal ────────────────────────────────────────── */}
      <UeQuestionModal
        isOpen={isAddEditModalOpen && (editingQuestion ? Boolean(permissions.edit) : Boolean(permissions.add))}
        onClose={() => setIsAddEditModalOpen(false)}
        courseUnitGuid={selectedCourseUnitGuid}
        courseUnitCode={selectedUnit?.courseUnitCode ?? undefined}
        courseUnitName={selectedUnit?.courseUnitName ?? undefined}
        ueType={ueType}
        defaultLevel={activeLevel}
        question={editingQuestion}
        onSuccess={() => {}}
      />

      {/* ── View Question Modal ──────────────────────────────────────────────── */}
      <ViewUeQuestionModal
        isOpen={Boolean(viewingQuestion)}
        onClose={() => setViewingQuestion(null)}
        question={viewingQuestion}
        courseUnitCode={selectedUnit?.courseUnitCode ?? undefined}
        courseUnitName={selectedUnit?.courseUnitName ?? undefined}
        onEdit={!isLocked && permissions.edit ? (q) => handleOpenEditModal(q) : undefined}
      />

      {/* ── Confirm Verification Dialog ──────────────────────────────────────── */}
      {isVerifyDialogOpen && permissions.verify && (
        <div className="modal-overlay open" style={{ zIndex: 650 }}>
          <div className="modal modal-md flex flex-col" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-hdr modal-hdr-blue shrink-0">
              <div className="modal-title flex items-center gap-2">
                <i className="lni lni-shield"></i>
                <span>Confirm Paper Verification</span>
              </div>
              <button type="button" className="modal-close" onClick={() => setIsVerifyDialogOpen(false)}>
                <i className="lni lni-close"></i>
              </button>
            </div>

            <div className="modal-body p-5 flex flex-col gap-4 bg-slate-50">
              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs leading-relaxed text-slate-700">
                You are officially signing off and locking the Question Paper for:
                <div className="font-bold text-slate-900 mt-1 text-sm">
                  {selectedUnit?.courseUnitCode} — {selectedUnit?.courseUnitName}
                </div>
                <div className="text-purple-700 font-semibold mt-0.5">
                  Mode: {ueType === 0 ? 'Theory (UE 0)' : 'Practical (UE 1)'}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1.5 text-slate-700">
                <div className="flex justify-between">
                  <span>Section A (Level 1 — MCQs):</span>
                  <strong>{summary.sectionACount} questions</strong>
                </div>
                <div className="flex justify-between">
                  <span>Section B (Level 2):</span>
                  <strong>{summary.sectionBCount} questions</strong>
                </div>
                <div className="flex justify-between">
                  <span>Section C (Level 3):</span>
                  <strong>{summary.sectionCCount} questions</strong>
                </div>
                <div className="border-t border-slate-200 pt-1.5 flex justify-between font-bold text-slate-900">
                  <span>Total Questions to Verify:</span>
                  <span className="text-emerald-700 font-bold">{summary.totalCount}</span>
                </div>
              </div>

              {showUeSelector && (
                <div className="bg-purple-50 border border-purple-200 text-purple-900 rounded-lg p-3 text-xs flex items-start gap-2">
                  <i className="lni lni-information text-purple-600 text-base shrink-0 mt-0.5"></i>
                  <div>
                    <strong className="text-purple-950 font-semibold block mb-0.5">Combined Course Unit:</strong>
                    <span>
                      Verifying now will sign off the <strong>{ueType === 0 ? 'Theory' : 'Practical'}</strong> paper. Please ensure you also verify the <strong>{ueType === 0 ? 'Practical' : 'Theory'}</strong> questions.
                    </span>
                  </div>
                </div>
              )}

              <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3 text-xs flex items-start gap-2">
                <i className="lni lni-warning text-amber-600 text-base shrink-0 mt-0.5"></i>
                <span>
                  <strong>Caution:</strong> Verifying signs off all sections at once. Once verified, this Question Paper is permanently locked and questions cannot be modified.
                </span>
              </div>
            </div>

            <div className="modal-ftr p-3 bg-white border-t border-slate-200 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                className="btn btn-neu btn-sm"
                onClick={() => setIsVerifyDialogOpen(false)}
                disabled={verifyMut.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm flex items-center gap-1.5"
                onClick={handleConfirmVerify}
                disabled={verifyMut.isPending}
              >
                {verifyMut.isPending && <i className="lni lni-reload animate-spin text-xs"></i>}
                <span>Confirm & Sign-Off</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Success Popup Modal ──────────────────────────────────────────────── */}
      {successModal && (
        <div className="modal-overlay open" style={{ zIndex: 700 }}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <SuccessPopup
              title={successModal.title}
              subtitle={successModal.subtitle}
              onClose={() => setSuccessModal(null)}
            />
          </div>
        </div>
      )}

      {/* ── Failure Notification Popup ───────────────────────────────────────── */}
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}
    </div>
  )
}

export default function QpUploadVettingPage() {
  return (
    <Suspense fallback={<div className="page active"><div className="card p-8 text-center text-sm text-slate-500">Loading Question Paper Vetting…</div></div>}>
      <QpUploadVettingContent />
    </Suspense>
  )
}

// ── Vetting Queue Row Component with Dynamic Action Button ───────────────────

// Banks a UE course unit has, from allowedUeTypes; null (Project / no type)
// is unrestricted, so both are offered.
function unitUeTypes(cu: UeCourseUnitDto | undefined): number[] {
  const t = cu?.allowedUeTypes
  if (!t || t.length === 0) return [0, 1]
  return [0, 1].filter(x => t.includes(x))
}

function unitUeLabel(cu: UeCourseUnitDto): string {
  const t = cu.allowedUeTypes
  if (!t || t.length === 0) return 'Theory / Practical'
  const types = unitUeTypes(cu)
  return types.length > 1 ? 'Combined' : types[0] === 1 ? 'Practical' : 'Theory'
}

function VettingQueueRow({
  cu,
  onOpenReview,
}: {
  cu: UeCourseUnitDto
  onOpenReview: (guid: string, ueType: number) => void
}) {
  // Theory and Practical are separate banks, so check each bank the unit has.
  const types = unitUeTypes(cu)
  const theory = useUeQuestionSummary(types.includes(0) ? cu.courseUnitGuid : '', 5, 0)
  const practical = useUeQuestionSummary(types.includes(1) ? cu.courseUnitGuid : '', 5, 1)
  const banks = [
    ...(types.includes(0) ? [{ type: 0, q: theory }] : []),
    ...(types.includes(1) ? [{ type: 1, q: practical }] : []),
  ]
  const isLoading = banks.some(b => b.q.isLoading)
  const hasError = banks.some(b => b.q.isError)
  const bankError = (banks.find(b => b.q.error)?.q.error as Error | undefined)?.message
  const withQuestions = banks.filter(b => (b.q.data?.totalCount ?? 0) > 0)
  const totalCount = withQuestions.reduce((n, b) => n + (b.q.data?.totalCount ?? 0), 0)
  const hasQuestions = totalCount > 0
  const isVerified = hasQuestions && withQuestions.every(b => b.q.data?.isVerified)
  // Open the first bank still awaiting verification.
  const reviewType = (withQuestions.find(b => !b.q.data?.isVerified) ?? withQuestions[0] ?? banks[0])?.type ?? 0

  return (
    <tr className="hover:bg-slate-50">
      <td>
        <ActionMenu>
          <button
            className="btn btn-neu btn-sm"
            disabled={!hasQuestions || isVerified || hasError}
            onClick={() => onOpenReview(cu.courseUnitGuid, reviewType)}
          >
            <i className="lni lni-search-alt" />{' '}
            {hasError ? 'Error checking' : !hasQuestions ? 'No Questions' : isVerified ? 'Verified' : 'Open for Review'}
          </button>
        </ActionMenu>
      </td>
      <td>
        <span className="font-mono font-bold text-blue-700 text-[12px]">
          {cu.courseUnitCode || '—'}
        </span>
      </td>
      <td className="font-semibold text-slate-800">
        {cu.courseUnitName || 'Untitled Unit'}
        <span className={`badge ${unitUeLabel(cu) === 'Practical' ? 'badge-amber' : unitUeLabel(cu) === 'Theory' ? 'badge-cyan' : 'badge-purple'} text-[10px] font-semibold ml-2`}>
          {unitUeLabel(cu)}
        </span>
      </td>
      <td>
        <span className="badge bg-slate-100 text-slate-600 text-[10.5px]">
          Active Intake
        </span>
      </td>
      <td>
        {isLoading ? (
          <button
            type="button"
            disabled
            className="btn btn-neu btn-sm opacity-60 cursor-not-allowed flex items-center gap-1.5 text-xs"
          >
            <span className="w-3.5 h-3.5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
            <span>Checking…</span>
          </button>
        ) : hasError ? (
          <button
            type="button"
            disabled
            title={bankError || 'Failed to check questions'}
            className="btn btn-neu btn-sm text-red-600 border-red-200 bg-red-50 opacity-90 cursor-not-allowed flex items-center gap-1.5 text-xs"
          >
            <i className="lni lni-warning" />
            <span className="truncate max-w-[120px]">{bankError || 'Error'}</span>
          </button>
        ) : !hasQuestions ? (
          <button
            type="button"
            disabled
            title="No questions added for this course unit yet"
            className="btn btn-neu btn-sm opacity-50 cursor-not-allowed flex items-center gap-1.5 text-xs text-slate-400"
          >
            <i className="lni lni-ban" />
            <span>No Questions</span>
          </button>
        ) : isVerified ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow-xs shrink-0">
            <i className="lni lni-checkmark-circle text-xs" /> Verified
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onOpenReview(cu.courseUnitGuid, reviewType)}
            title={`Review ${totalCount} uploaded questions`}
            className="btn btn-primary btn-sm flex items-center gap-1.5 shadow-xs text-xs"
          >
            <i className="lni lni-pencil-alt" />
            <span>Open for Review ({totalCount})</span>
          </button>
        )}
      </td>
    </tr>
  )
}

