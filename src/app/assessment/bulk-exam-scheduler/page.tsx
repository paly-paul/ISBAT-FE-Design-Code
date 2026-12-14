'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useQueryClient } from '@tanstack/react-query'
import { ScrollTable } from '@/components/ScrollTable'
import { EmptyState } from '@/components/EmptyState'
import { TableLoadingState } from '@/components/TableLoadingState'
import { Pagination } from '@/components/Pagination'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import { useCurrentAcademicIntake, useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useSessions } from '@/hooks/academic/useSessionManagement'
import { SessionListItemDto } from '@/lib/api/academic/sessionManagement'
import {
  BulkScheduleModal,
  BulkAssessmentType,
  BulkScheduleScope,
} from '@/components/modals/assessment/BulkScheduleModal'
import {
  getBulkCwScheduleStatus,
  getBulkTestScheduleStatus,
  // getBulkUeScheduleStatus,
  getBulkMockScheduleStatus,
} from '@/lib/api/assessment/iaBulkSchedule'

const PAGE_SIZE = 15

export default function BulkExamSchedulerPage() {
  const permissions = usePagePermissions()
  const queryClient = useQueryClient()

  // ── Failure Popup State ─────────────────────────────────────────────────────
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  // ── 1. Filters State ────────────────────────────────────────────────────────
  const [intakeGuid, setIntakeGuid] = useState('')
  const [campusGuid, setCampusGuid] = useState('')
  const [term, setTerm] = useState<number>(1) // 1 = Term 1, 2 = Term 2, 3 = Both
  const [page, setPage] = useState(1)

  const { data: intakesData = [], isLoading: isIntakesLoading } = useIntakesDropdown()
  const { data: campuses = [], isLoading: isCampusesLoading } = useCampusDropdown()
  const { data: currentIntake } = useCurrentAcademicIntake()

  // Intakes list from /api/v1/academic/intakes/dropdown
  const intakes = useMemo(() => {
    const items = [...intakesData]
    if (currentIntake && !items.some(i => i.intakeGuid === currentIntake.intakeGuid)) {
      items.unshift(currentIntake)
    }
    return items
  }, [currentIntake, intakesData])

  // Default to current intake on load
  useEffect(() => {
    if (intakeGuid) return
    if (currentIntake) {
      setIntakeGuid(currentIntake.intakeGuid)
    } else if (intakes.length > 0) {
      setIntakeGuid(intakes[0].intakeGuid)
    }
  }, [currentIntake, intakeGuid, intakes])

  // Reset page when intake or campus changes
  useEffect(() => setPage(1), [intakeGuid, campusGuid])

  // Current selected intake label
  const selectedIntake = intakes.find(i => i.intakeGuid === intakeGuid)
  const selectedIntakeLabel = selectedIntake
    ? `${selectedIntake.description || `Intake ${selectedIntake.intakeCode}`} (${selectedIntake.intakeCode})`
    : 'Selected Academic Session'

  const selectedCampus = campuses.find(c => c.campusGuid === campusGuid)
  const selectedCampusLabel = selectedCampus ? selectedCampus.campusName : 'All Campuses'

  // ── 2. Programs Metadata for GUID resolution (from /program-master/dropdown) ──
  const { data: allProgramsData } = useProgramDropdown()
  const allPrograms = useMemo(() => allProgramsData ?? [], [allProgramsData])

  // ── 3. Table Rows from Session Management API ───────────────────────────────
  // Errors are shown, not read as "no rows": a role with Bulk Exam Scheduler
  // but not Session Movement gets 403 from this endpoint, which used to look
  // like an empty intake. Shown once — no retries (global retry: false).
  const {
    data: sessionList,
    isLoading: isTableLoading,
    isPlaceholderData: isSessionsPlaceholder,
    isError: isTableError,
    error: tableError,
  } = useSessions(
    { intakeGuid, campusGuid: campusGuid || undefined, pageNumber: page, pageSize: PAGE_SIZE },
    !!intakeGuid
  )

  const serverRows = useMemo(() => sessionList?.items ?? [], [sessionList?.items])
  const totalPages = sessionList?.totalPages ?? 1
  const totalCount = sessionList?.totalCount ?? serverRows.length

  // Local overrides map to instantly reflect scheduled status changes on client
  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, Partial<Record<BulkAssessmentType, boolean>>>
  >({})

  // Clear overrides when intake or page changes
  useEffect(() => {
    setStatusOverrides({})
  }, [intakeGuid, campusGuid, page])

  // Pre-fetch live status for visible rows using the dedicated status endpoints (ia-bulk-cw-schedule/status, ia-bulk-test-schedule/status, ia-bulk-ue-schedule/status)
  useEffect(() => {
    if (!intakeGuid || isSessionsPlaceholder || serverRows.length === 0) return
    let active = true

    serverRows.forEach(row => {
      const rawRow = row as any
      const matchedProg = allPrograms.find(
        p =>
          p.programCode?.toLowerCase() === row.programCode?.toLowerCase() ||
          p.programName?.toLowerCase() === row.programName?.toLowerCase()
      )
      const progGuid = rawRow.programGuid || matchedProg?.programGuid
      const semGuid = rawRow.semesterGuid

      if (!progGuid || !semGuid) return

      // CW1 Status (ia-bulk-cw-schedule/status?cwNo=1)
      getBulkCwScheduleStatus({
        academicIntakeGuid: intakeGuid,
        programGuid: progGuid,
        semesterGuid: semGuid,
        cwNo: 1,
      })
        .then(res => {
          if (active && res) {
            setStatusOverrides(prev => ({
              ...prev,
              [row.sessionGuid]: { ...(prev[row.sessionGuid] || {}), CW: res.isFullyScheduled },
            }))
          }
        })
        .catch(() => { })

      // CA Status (ia-bulk-cw-schedule/status?cwNo=2)
      getBulkCwScheduleStatus({
        academicIntakeGuid: intakeGuid,
        programGuid: progGuid,
        semesterGuid: semGuid,
        cwNo: 2,
      })
        .then(res => {
          if (active && res) {
            setStatusOverrides(prev => ({
              ...prev,
              [row.sessionGuid]: { ...(prev[row.sessionGuid] || {}), CA: res.isFullyScheduled },
            }))
          }
        })
        .catch(() => { })

      // Class Test Status (ia-bulk-test-schedule/status)
      getBulkTestScheduleStatus({
        academicIntakeGuid: intakeGuid,
        programGuid: progGuid,
        semesterGuid: semGuid,
      })
        .then(res => {
          if (active && res) {
            setStatusOverrides(prev => ({
              ...prev,
              [row.sessionGuid]: { ...(prev[row.sessionGuid] || {}), CLASS_TEST: res.isFullyScheduled },
            }))
          }
        })
        .catch(() => { })

      // UE Status (ia-bulk-ue-schedule/status)
      // getBulkUeScheduleStatus({
      //   academicIntakeGuid: intakeGuid,
      //   programGuid: progGuid,
      //   semesterGuid: semGuid,
      // })
      //   .then(res => {
      //     if (active && res) {
      //       setStatusOverrides(prev => ({
      //         ...prev,
      //         [row.sessionGuid]: { ...(prev[row.sessionGuid] || {}), UE: res.isFullyScheduled },
      //       }))
      //     }
      //   })
      //   .catch(() => { })

      // Mock Status (ia-bulk-mock-schedule/status)
      getBulkMockScheduleStatus({
        academicIntakeGuid: intakeGuid,
        programGuid: progGuid,
        semesterGuid: semGuid,
      })
        .then(res => {
          if (active && res) {
            setStatusOverrides(prev => ({
              ...prev,
              [row.sessionGuid]: { ...(prev[row.sessionGuid] || {}), MOCK: res.isFullyScheduled },
            }))
          }
        })
        .catch(() => { })
    })

    return () => {
      active = false
    }
  }, [intakeGuid, isSessionsPlaceholder, serverRows, allPrograms])

  // ── 4. Modal State ──────────────────────────────────────────────────────────
  const [activeModalType, setActiveModalType] = useState<BulkAssessmentType | null>(null)
  const [activeModalScope, setActiveModalScope] = useState<BulkScheduleScope | null>(null)

  // Helper to open bulk modal for a specific column (Header click)
  function handleOpenHeaderBulkSchedule(type: BulkAssessmentType) {
    if (!intakeGuid) {
      setFailurePopup({ title: 'Session Required', subtitle: 'Please select an Academic Session first.' })
      return
    }
    const anyScheduled = serverRows.some(r => isCellScheduled(r, type))
    setActiveModalType(type)
    setActiveModalScope({
      intakeGuid,
      intakeLabel: selectedIntakeLabel,
      term,
      campusGuid: campusGuid || undefined,
      campusName: selectedCampusLabel,
      isBulkAll: true,
      isAlreadyScheduled: anyScheduled,
    })
  }

  // Helper to open bulk modal for a single row
  function handleOpenRowSchedule(row: SessionListItemDto, type: BulkAssessmentType) {
    if (!intakeGuid) return

    // Resolve programGuid from row or fallback lookup
    const rawRow = row as any
    const matchedProg = allPrograms.find(
      p =>
        p.programCode?.toLowerCase() === row.programCode?.toLowerCase() ||
        p.programName?.toLowerCase() === row.programName?.toLowerCase()
    )
    const resolvedProgramGuid = rawRow.programGuid || matchedProg?.programGuid || ''
    const resolvedSemesterGuid = rawRow.semesterGuid || ''
    const alreadyScheduled = isCellScheduled(row, type)

    setActiveModalType(type)
    setActiveModalScope({
      intakeGuid,
      intakeLabel: selectedIntakeLabel,
      term,
      campusGuid: campusGuid || undefined,
      campusName: selectedCampusLabel,
      programGuid: resolvedProgramGuid,
      programName: row.programName,
      programCode: row.programCode,
      semesterGuid: resolvedSemesterGuid,
      semesterCode: row.semesterCode,
      isBulkAll: false,
      isAlreadyScheduled: alreadyScheduled,
    })
  }

  // Success handler from modal (BulkScheduleModal swaps to SuccessPopupModal itself)
  function handleScheduleSuccess() {
    if (!activeModalType || !activeModalScope) return

    if (activeModalScope.isBulkAll) {
      // Mark all visible rows as scheduled for this type
      const newOverrides: Record<string, Partial<Record<BulkAssessmentType, boolean>>> = {}
      serverRows.forEach(r => {
        newOverrides[r.sessionGuid] = {
          ...(statusOverrides[r.sessionGuid] || {}),
          [activeModalType]: true,
        }
      })
      setStatusOverrides(prev => ({ ...prev, ...newOverrides }))
    } else if (activeModalScope.programCode && activeModalScope.semesterCode) {
      // Find matching row and mark as scheduled
      const targetRow = serverRows.find(
        r =>
          r.programCode === activeModalScope.programCode &&
          r.semesterCode === activeModalScope.semesterCode
      )
      if (targetRow) {
        setStatusOverrides(prev => ({
          ...prev,
          [targetRow.sessionGuid]: {
            ...(prev[targetRow.sessionGuid] || {}),
            [activeModalType]: true,
          },
        }))
      }
    }

    // Invalidate session management list in background
    queryClient.invalidateQueries({ queryKey: ['session-management'] })
  }

  // Helper to determine if a cell is scheduled
  function isCellScheduled(row: SessionListItemDto, type: BulkAssessmentType): boolean {
    const overridden = statusOverrides[row.sessionGuid]?.[type]
    if (overridden !== undefined) return overridden

    const status = row.schedulingStatus
    if (!status) return false

    switch (type) {
      case 'CW':
        return Boolean(status.cw1Scheduled)
      case 'CLASS_TEST':
        return Boolean(status.midScheduled)
      case 'CA':
        return Boolean(status.cw2Scheduled)
      case 'UE':
        return Boolean(status.ueScheduled)
      case 'MOCK':
        return false // Only populated via live override since session endpoint doesn't track it
      default:
        return false
    }
  }

  return (
    <>
      <div className="page active" id="page-bulk-exam-scheduler">
        {/* ── Page Header ─────────────────────────────────────────────────── */}
        <div className="pg-hdr flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-3">
          <div>
            <div className="pg-title">Bulk Scheduler</div>
            <div className="pg-sub text-xs text-slate-500">
              Schedule examinations in bulk or manage session-wise examination schedules
            </div>
          </div>
        </div>

        {/* ── Legacy Top Filters Bar (Matching Screenshot) ────────────────── */}
        <div className="bg-white border border-slate-200/80 rounded-lg p-4 mb-4 shadow-xs">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            {/* 1. Academic Session */}
            <div className="md:col-span-4 flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700 shrink-0 w-32">
                Academic Session<span className="text-rose-600 font-bold">*</span>
              </label>
              <div className="flex-1 min-w-0">
                <SearchSelect
                  options={intakes.map(i => ({
                    value: i.intakeGuid,
                    label: `${i.description || `Intake ${i.intakeCode}`} (${i.intakeCode})`,
                  }))}
                  value={intakeGuid}
                  isLoading={isIntakesLoading}
                  onChange={setIntakeGuid}
                  placeholder={isIntakesLoading ? "Loading Academic Sessions..." : "Select Academic Session..."}
                />
              </div>
            </div>

            {/* 2. Academic Term */}
            <div className="md:col-span-4 flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700 shrink-0 w-14">Term</label>
              <div className="flex-1 min-w-0">
                <SearchSelect
                  options={[
                    { value: '1', label: 'Term 1' },
                    { value: '2', label: 'Term 2' },
                    { value: '3', label: 'Both (Term 1 & 2)' },
                  ]}
                  value={String(term)}
                  onChange={(val) => setTerm(Number(val))}
                  placeholder="Select Term"
                />
              </div>
            </div>

            {/* 3. Campus */}
            <div className="md:col-span-4 flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700 shrink-0 w-16">Campus</label>
              <div className="flex-1 min-w-0">
                <SearchSelect
                  placeholder="All Campuses"
                  options={[
                    { value: '', label: 'All Campuses' },
                    ...campuses.map(c => ({
                      value: c.campusGuid,
                      label: c.campusName,
                    })),
                  ]}
                  value={campusGuid}
                  isLoading={isCampusesLoading}
                  onChange={setCampusGuid}
                />
              </div>
            </div>
          </div>
        </div>

        {/* ── Main Legacy Table View (Matching Screenshot) ──────────────────── */}
        <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
          {!intakeGuid ? (
            <div className="p-12 text-center text-slate-400 text-xs">
              <i className="lni lni-calendar text-2xl mb-2 block text-slate-300"></i>
              Please select an Academic Session above to load examination schedules.
            </div>
          ) : isTableLoading && serverRows.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
              <i className="lni lni-reload animate-spin text-base text-blue-600"></i>
              <span>Loading examination session schedules...</span>
            </div>
          ) : (
            <>
              <ScrollTable>
                <table className="w-full text-xs text-left border-collapse">
                  {/* ── Solid Blue Header (Exact match to screenshot) ── */}
                  <thead>
                    <tr className="bg-[#0066b2] text-white text-xs font-semibold border-b border-[#00528e]">
                      <th className="py-3 px-3 min-w-[120px] text-center border-r border-blue-400/30">
                        Admission Intake
                      </th>
                      <th className="py-3 px-4 min-w-[280px] text-center border-r border-blue-400/30">
                        Programme
                      </th>
                      <th className="py-3 px-3 w-20 text-center border-r border-blue-400/30">
                        Semester
                      </th>

                      {/* 1. Schedule All (CW) Header Trigger */}
                      <th className="py-2.5 px-2.5 min-w-[140px] text-center border-r border-blue-400/30">
                        <button
                          type="button"
                          onClick={() => { if (permissions.add || permissions.edit) handleOpenHeaderBulkSchedule('CW') }}
                          disabled={!permissions.add && !permissions.edit}
                          aria-label="Schedule Coursework for all programmes in this session"
                          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/80 bg-white px-2 py-1.5 text-[11px] font-bold text-[#004a7f] shadow-sm transition hover:bg-blue-50 hover:shadow-md active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
                          title="Click to schedule Coursework (CW1) for all programmes in this session"
                        >
                          <i className="lni lni-plus" aria-hidden="true" />
                          <span>Schedule All (CW)</span>
                        </button>
                      </th>

                      {/* 2. Schedule All (Class Test) Header Trigger */}
                      <th className="py-2.5 px-2.5 min-w-[160px] text-center border-r border-blue-400/30">
                        <button
                          type="button"
                          onClick={() => { if (permissions.add || permissions.edit) handleOpenHeaderBulkSchedule('CLASS_TEST') }}
                          disabled={!permissions.add && !permissions.edit}
                          aria-label="Schedule Class Test for all programmes in this session"
                          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/80 bg-white px-2 py-1.5 text-[11px] font-bold text-[#004a7f] shadow-sm transition hover:bg-blue-50 hover:shadow-md active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
                          title="Click to schedule Class Test for all programmes in this session"
                        >
                          <i className="lni lni-plus" aria-hidden="true" />
                          <span>Schedule All (Class Test)</span>
                        </button>
                      </th>

                      {/* 3. Schedule All (CA) Header Trigger */}
                      <th className="py-2.5 px-2.5 min-w-[140px] text-center border-r border-blue-400/30">
                        <button
                          type="button"
                          onClick={() => { if (permissions.add || permissions.edit) handleOpenHeaderBulkSchedule('CA') }}
                          disabled={!permissions.add && !permissions.edit}
                          aria-label="Schedule Continuous Assessment for all programmes in this session"
                          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/80 bg-white px-2 py-1.5 text-[11px] font-bold text-[#004a7f] shadow-sm transition hover:bg-blue-50 hover:shadow-md active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
                          title="Click to schedule Continuous Assessment (CA) for all programmes in this session"
                        >
                          <i className="lni lni-plus" aria-hidden="true" />
                          <span>Schedule All (CA)</span>
                        </button>
                      </th>

                      {/* 4. Schedule All (UE) Header Trigger */}
                      {/* <th className="py-2.5 px-2.5 min-w-[140px] text-center border-r border-blue-400/30">
                        <button
                          type="button"
                          onClick={() => handleOpenHeaderBulkSchedule('UE')}
                          className="w-full text-xs font-bold hover:underline hover:text-blue-100 flex items-center justify-center gap-1 focus:outline-hidden"
                          title="Click to schedule University Exam (UE) for all programmes in this session"
                        >
                          <span>Schedule All (UE)</span>
                        </button>
                      </th> */}

                      {/* 5. Schedule All (Mock) Header Trigger */}
                      <th className="py-2.5 px-2.5 min-w-[140px] text-center">
                        <button
                          type="button"
                          onClick={() => { if (permissions.add || permissions.edit) handleOpenHeaderBulkSchedule('MOCK') }}
                          disabled={!permissions.add && !permissions.edit}
                          aria-label="Schedule Mock Exam for all programmes in this session"
                          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/80 bg-white px-2 py-1.5 text-[11px] font-bold text-[#004a7f] shadow-sm transition hover:bg-blue-50 hover:shadow-md active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
                          title="Click to schedule Mock Exam (CBT) for all programmes in this session"
                        >
                          <i className="lni lni-plus" aria-hidden="true" />
                          <span>Schedule All (Mock)</span>
                        </button>
                      </th>
                    </tr>
                  </thead>

                  {/* ── Table Body ── */}
                  <tbody className="divide-y divide-slate-200/80 bg-white">
                    {isTableLoading ? (
                      <TableLoadingState colSpan={7} title="Loading schedules..." />
                    ) : isTableError ? (
                      // Before the rows: keepPreviousData would otherwise leave
                      // the last selection's rows on screen after a failure.
                      <tr>
                        <td colSpan={7} className="tbl-empty-cell">
                          <div className="tbl-empty-inner" role="alert">
                            <div className="tbl-empty-icon-wrap">
                              <i className={`lni lni-${(tableError as { code?: string } | null)?.code === 'forbidden' ? 'lock' : 'warning'}`} style={{ color: 'var(--red)' }} />
                            </div>
                            <div className="tbl-empty-title">
                              {(tableError as { code?: string } | null)?.code === 'forbidden'
                                ? 'No access to programme sessions'
                                : 'Couldn’t load programme sessions'}
                            </div>
                            <div className="tbl-empty-sub">
                              {/* AuthError falls back to its code as the message when the body had none — don't show that. */}
                              {(() => {
                                const e = tableError as { code?: string; message?: string } | null
                                return e?.message && e.message !== e.code ? e.message : 'The programme session list could not be loaded.'
                              })()}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : serverRows.length === 0 ? (
                      <EmptyState
                        colSpan={7}
                        title="No programme sessions found"
                        subtitle="No programmes match the selected academic session and campus."
                      />
                    ) : (
                      serverRows.map((row, idx) => {
                        const cwScheduled = isCellScheduled(row, 'CW')
                        const testScheduled = isCellScheduled(row, 'CLASS_TEST')
                        const caScheduled = isCellScheduled(row, 'CA')
                        // const ueScheduled = isCellScheduled(row, 'UE')
                        const mockScheduled = isCellScheduled(row, 'MOCK')

                        return (
                          <tr
                            key={row.sessionGuid || `row-${idx}`}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            {/* Admission Intake */}
                            <td className="py-2 px-3 text-slate-700 font-medium text-center border-r border-slate-100">
                              {row.intakeText || selectedIntakeLabel}
                            </td>

                            {/* Programme Name & Code */}
                            <td className="py-2 px-4 text-slate-800 border-r border-slate-100">
                              <span className="font-semibold text-slate-900">{row.programName}</span>{' '}
                              {row.programCode && (
                                <span className="text-slate-500 font-mono text-[11px]">
                                  ({row.programCode})
                                </span>
                              )}
                            </td>

                            {/* Semester */}
                            <td className="py-2 px-3 text-center font-bold text-slate-800 border-r border-slate-100">
                              {row.semesterCode}
                            </td>

                            {/* 1. CW Button */}
                            <td className="py-2 px-2.5 text-center border-r border-slate-100">
                              <button
                                type="button"
                                onClick={() => { if (cwScheduled ? permissions.edit : permissions.add) handleOpenRowSchedule(row, 'CW') }}
                                disabled={cwScheduled ? !permissions.edit : !permissions.add}
                                className={`w-full py-1 px-2.5 rounded text-[11px] font-semibold transition-all focus:outline-hidden shadow-xs ${
                                  (cwScheduled ? !permissions.edit : !permissions.add)
                                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                    : cwScheduled
                                    ? 'bg-[#0284c7] hover:bg-[#0369a1] text-white'
                                    : 'bg-[#0a2540] hover:bg-[#1e3a8a] text-white'
                                }`}
                              >
                                {cwScheduled ? 'Scheduled' : 'Schedule'}
                              </button>
                            </td>

                            {/* 2. Class Test Button */}
                            <td className="py-2 px-2.5 text-center border-r border-slate-100">
                              <button
                                type="button"
                                onClick={() => { if (testScheduled ? permissions.edit : permissions.add) handleOpenRowSchedule(row, 'CLASS_TEST') }}
                                disabled={testScheduled ? !permissions.edit : !permissions.add}
                                className={`w-full py-1 px-2.5 rounded text-[11px] font-semibold transition-all focus:outline-hidden shadow-xs ${
                                  (testScheduled ? !permissions.edit : !permissions.add)
                                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                    : testScheduled
                                    ? 'bg-[#0284c7] hover:bg-[#0369a1] text-white'
                                    : 'bg-[#0a2540] hover:bg-[#1e3a8a] text-white'
                                }`}
                              >
                                {testScheduled ? 'Scheduled' : 'Schedule'}
                              </button>
                            </td>

                            {/* 3. CA Button */}
                            <td className="py-2 px-2.5 text-center border-r border-slate-100">
                              <button
                                type="button"
                                onClick={() => { if (caScheduled ? permissions.edit : permissions.add) handleOpenRowSchedule(row, 'CA') }}
                                disabled={caScheduled ? !permissions.edit : !permissions.add}
                                className={`w-full py-1 px-2.5 rounded text-[11px] font-semibold transition-all focus:outline-hidden shadow-xs ${
                                  (caScheduled ? !permissions.edit : !permissions.add)
                                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                    : caScheduled
                                    ? 'bg-[#0284c7] hover:bg-[#0369a1] text-white'
                                    : 'bg-[#0a2540] hover:bg-[#1e3a8a] text-white'
                                }`}
                              >
                                {caScheduled ? 'Scheduled' : 'Schedule'}
                              </button>
                            </td>

                            {/* 4. UE Button */}
                            {/* <td className="py-2 px-2.5 text-center border-r border-slate-100">
                              <button
                                type="button"
                                onClick={() => handleOpenRowSchedule(row, 'UE')}
                                className={`w-full py-1 px-2.5 rounded text-[11px] font-semibold transition-all focus:outline-hidden shadow-xs ${ueScheduled
                                    ? 'bg-[#0284c7] hover:bg-[#0369a1] text-white'
                                    : 'bg-[#0a2540] hover:bg-[#1e3a8a] text-white'
                                  }`}
                              >
                                {ueScheduled ? 'Scheduled' : 'Schedule'}
                              </button>
                            </td> */}

                            {/* 5. Mock Button */}
                            <td className="py-2 px-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => { if (mockScheduled ? permissions.edit : permissions.add) handleOpenRowSchedule(row, 'MOCK') }}
                                disabled={mockScheduled ? !permissions.edit : !permissions.add}
                                className={`w-full py-1 px-2.5 rounded text-[11px] font-semibold transition-all focus:outline-hidden shadow-xs ${
                                  (mockScheduled ? !permissions.edit : !permissions.add)
                                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                    : mockScheduled
                                    ? 'bg-[#0284c7] hover:bg-[#0369a1] text-white'
                                    : 'bg-[#0a2540] hover:bg-[#1e3a8a] text-white'
                                }`}
                              >
                                {mockScheduled ? 'Scheduled' : 'Schedule'}
                              </button>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </ScrollTable>

              {/* Pagination */}
              {serverRows.length > 0 && (
                <div className="border-t border-slate-200 px-4 py-2 bg-slate-50/50">
                  <Pagination
                    page={page}
                    totalPages={totalPages}
                    totalCount={totalCount}
                    itemLabel="programme sessions"
                    onPageChange={setPage}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Unified Bulk Schedule Modal ──────────────────────────────────────── */}
      {activeModalType && activeModalScope && (
        <BulkScheduleModal
          isOpen={Boolean(activeModalType)}
          onClose={() => {
            setActiveModalType(null)
            setActiveModalScope(null)
          }}
          onSuccess={handleScheduleSuccess}
          scheduleType={activeModalType}
          scope={activeModalScope}
        />
      )}

      {/* ── Failure Notification Popup ───────────────────────────────────────── */}
      {failurePopup && (
        <FailurePopupModal
          title={failurePopup.title}
          subtitle={failurePopup.subtitle}
          onClose={() => setFailurePopup(null)}
        />
      )}
    </>
  )
}
