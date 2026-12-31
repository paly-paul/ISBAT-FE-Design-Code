'use client'

import { useState, useMemo, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { SearchSelect } from '@/components/SearchSelect'
import { TableSearch } from '@/components/TableSearch'
import { ScrollTable } from '@/components/ScrollTable'
import { Pagination } from '@/components/Pagination'
import { FilterTh } from '@/components/FilterTh'
import { TableLoadingState } from '@/components/TableLoadingState'
import { EmptyState } from '@/components/EmptyState'
import { ActionMenu } from '@/components/ActionMenu'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { formatDate } from '@/lib/date'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { buildIntakeDropdownOptions } from '@/lib/assessment/scheduledUnits'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import {
  getUeAttendanceScheduledUnits,
  getUeAttendanceSchedule,
  getAllUeAttendanceStudents,
  saveUeAttendance
} from '@/lib/api/assessment/ueAttendance'
import { PageHelpButton } from '@/components/HelpPanel'

export default function UeAttendancePage() {
  const permissions = usePagePermissions()
  // POST /api/v1/assessment/ue-attendance enforces assessment.ueattendance.save;
  // gate save & edit controls on `permissions.save` (never `permissions.edit`,
  // which can be granted separately without save access).
  const canGet = Boolean(permissions.get)
  const canSave = Boolean(permissions.save)
  const queryClient = useQueryClient()
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  // Form State
  const [intakeGuid, setIntakeGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [unitGuid, setUnitGuid] = useState('')
  const [ueTypeManual, setUeTypeManual] = useState<string>('0')
  const [streamGuid, setStreamGuid] = useState('')

  // Search, Column Filter & Pagination State
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilters, setStatusFilters] = useState<string[]>([])
  const [openCol, setOpenCol] = useState<'status' | null>(null)
  const [studentPage, setStudentPage] = useState(1)
  const UE_PAGE_SIZE = 20

  // Modal State
  const [confirmStudent, setConfirmStudent] = useState<{ studentGuid: string, name: string, isPresent: boolean } | null>(null)

  // Local Attendance State (editable)
  const [attendanceState, setAttendanceState] = useState<Record<string, boolean>>({})

  // 1. Intakes (Current + Previous only; empty if no currentIntake)
  const { data: intakes = [], isLoading: loadingIntakes } = useIntakesDropdown()
  const { currentIntake, intakeOptions } = useMemo(
    () => buildIntakeDropdownOptions(intakes),
    [intakes],
  )
  const currentIntakeGuid = currentIntake?.intakeGuid ?? ''

  useEffect(() => {
    if (!intakeGuid && currentIntakeGuid) {
      setIntakeGuid(currentIntakeGuid)
    }
  }, [intakeGuid, currentIntakeGuid])

  // 2. Scheduled Units (replaces legacy init, semesters & units calls)
  const {
    data: scheduledUnits = [],
    isLoading: loadingScheduledUnits,
    isFetching: fetchingScheduledUnits,
    isError: scheduledUnitsError,
    error: scheduledUnitsErr,
  } = useQuery({
    queryKey: ['ueAttendanceScheduledUnits', intakeGuid],
    queryFn: () => getUeAttendanceScheduledUnits(intakeGuid),
    enabled: Boolean(canGet && intakeGuid),
    retry: false,
  })

  const noScheduledExams = Boolean(
    intakeGuid && !loadingScheduledUnits && !fetchingScheduledUnits && !scheduledUnitsError && scheduledUnits.length === 0,
  )

  const programOptions = useMemo(() => {
    const distinct = new Map<string, string>()
    for (const u of scheduledUnits) {
      if (!distinct.has(u.programGuid)) distinct.set(u.programGuid, u.programName)
    }
    return Array.from(distinct.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }))
  }, [scheduledUnits])

  const semesterOptions = useMemo(() => {
    if (!programGuid) return []
    const distinct = new Map<string, string>()
    for (const u of scheduledUnits) {
      if (u.programGuid === programGuid && !distinct.has(u.semesterGuid)) {
        distinct.set(u.semesterGuid, u.semesterName)
      }
    }
    return Array.from(distinct.entries()).map(([value, label]) => ({ value, label }))
  }, [scheduledUnits, programGuid])

  const unitOptions = useMemo(() => {
    if (!programGuid || !semesterGuid) return []
    const distinct = new Map<string, string>()
    for (const u of scheduledUnits) {
      if (u.programGuid === programGuid && u.semesterGuid === semesterGuid && !distinct.has(u.courseUnitGuid)) {
        distinct.set(u.courseUnitGuid, `${u.unitCode} - ${u.unitName}`)
      }
    }
    return Array.from(distinct.entries()).map(([value, label]) => ({ value, label }))
  }, [scheduledUnits, programGuid, semesterGuid])

  const unitRows = useMemo(() => {
    if (!programGuid || !semesterGuid || !unitGuid) return []
    return scheduledUnits.filter(
      u => u.programGuid === programGuid && u.semesterGuid === semesterGuid && u.courseUnitGuid === unitGuid,
    )
  }, [scheduledUnits, programGuid, semesterGuid, unitGuid])

  const availableUeTypes = useMemo(
    () => Array.from(new Set(unitRows.map(r => r.ueType))).sort((a, b) => a - b),
    [unitRows],
  )
  const showUeTypeToggle = availableUeTypes.includes(0) && availableUeTypes.includes(1)

  const derivedUeType = useMemo(() => {
    if (!unitGuid || availableUeTypes.length === 0) return -1
    if (showUeTypeToggle) {
      const picked = Number(ueTypeManual)
      return availableUeTypes.includes(picked) ? picked : availableUeTypes[0]
    }
    return availableUeTypes[0]
  }, [unitGuid, availableUeTypes, showUeTypeToggle, ueTypeManual])

  const partRows = useMemo(() => {
    if (derivedUeType === -1) return []
    return unitRows.filter(r => r.ueType === derivedUeType)
  }, [unitRows, derivedUeType])

  const streamOptions = useMemo(() => {
    const distinct = Array.from(new Set(partRows.map(r => r.streamGuid).filter((g): g is string => Boolean(g))))
    return distinct.map((guid, idx) => ({
      value: guid,
      label: `Stream ${idx + 1} (${guid.slice(0, 8)})`,
    }))
  }, [partRows])

  const showStreamSelect = streamOptions.length > 1
  const effectiveStreamGuid = showStreamSelect ? streamGuid : (streamOptions[0]?.value ?? '')

  const selectedRow = useMemo(() => {
    if (partRows.length === 0) return null
    if (showStreamSelect) {
      return streamGuid ? partRows.find(r => r.streamGuid === streamGuid) ?? null : null
    }
    if (effectiveStreamGuid) {
      return partRows.find(r => r.streamGuid === effectiveStreamGuid) ?? partRows[0]
    }
    return partRows[0]
  }, [partRows, showStreamSelect, streamGuid, effectiveStreamGuid])

  const isReadyForData = Boolean(
    canGet && intakeGuid && programGuid && semesterGuid && unitGuid && derivedUeType !== -1 && selectedRow && (!showStreamSelect || streamGuid),
  )

  // 3. Schedule (authoritative server `canMarkAttendance`)
  const { data: schedule, isLoading: loadingSchedule, error: scheduleError } = useQuery({
    queryKey: ['ueAttendanceSchedule', programGuid, semesterGuid, unitGuid, intakeGuid, derivedUeType],
    queryFn: () => getUeAttendanceSchedule(programGuid, semesterGuid, unitGuid, intakeGuid, derivedUeType),
    enabled: isReadyForData,
    retry: false,
  })

  // Driven by GET /ue-attendance/schedule (`canMarkAttendance`): never compute
  // exam-start eligibility from the browser clock. While the backend field is
  // absent on older deployments (`undefined`), only require a scheduled date/time
  // (server `POST` still enforces start time); once present, honour the boolean strictly.
  const effectiveSchedule = schedule ?? (selectedRow
    ? {
        universityExamGuid: selectedRow.universityExamGuid,
        examDate: selectedRow.examDate,
        startTime: selectedRow.startTime,
        endTime: selectedRow.endTime,
        ueType: selectedRow.ueType,
        canMarkAttendance: undefined,
      }
    : null)
  const canMarkAttendance = schedule
    ? typeof schedule.canMarkAttendance === 'boolean'
      ? schedule.canMarkAttendance
      : Boolean(schedule.examDate && schedule.startTime)
    : false
  const canEditAttendance = canSave && canMarkAttendance

  const scheduleNotice = useMemo(() => {
    if (!schedule || canMarkAttendance) return null
    if (!schedule.examDate || !schedule.startTime) {
      return 'This exam has no date / start time scheduled yet. Attendance cannot be marked.'
    }
    const dateText = formatDate(`${schedule.examDate.slice(0, 10)}T00:00:00`)
    const timeText = schedule.startTime.slice(0, 5)
    return dateText && timeText
      ? `Attendance can be marked only after the exam has started (${dateText} ${timeText}).`
      : 'Attendance can be marked only after the exam starts.'
  }, [schedule, canMarkAttendance])

  const markDisabledHint = !canMarkAttendance
    ? (scheduleNotice ?? 'Attendance can be marked only after the exam starts.')
    : undefined

  // 4. Students (load all pages so Save sends the full exam roster)
  const { data: studentsData, isLoading: loadingStudents, isFetching: fetchingStudents, error: studentsError } = useQuery({
    queryKey: ['ueAttendanceStudents', programGuid, semesterGuid, unitGuid, intakeGuid, derivedUeType, selectedRow?.unitCat, effectiveStreamGuid],
    queryFn: () => getAllUeAttendanceStudents(programGuid, semesterGuid, unitGuid, intakeGuid, derivedUeType, selectedRow!.unitCat, effectiveStreamGuid || undefined),
    enabled: isReadyForData && !!schedule, // Only load students once schedule resolves
    retry: false,
  })
  const students = studentsData?.items

  // Sync local attendance state whenever fetched students or exam context changes
  useEffect(() => {
    if (students) {
      const newState: Record<string, boolean> = {}
      students.forEach(s => {
        newState[s.studentGuid] = s.isPresent
      })
      setAttendanceState(newState)
      setStudentPage(1)
    } else {
      setAttendanceState({})
    }
  }, [students, derivedUeType, effectiveStreamGuid, intakeGuid, unitGuid])

  const attendanceSummary = useMemo(() => {
    if (!studentsData) return { totalCount: 0, presentCount: 0, absentCount: 0 }
    const hasLocalState = Object.keys(attendanceState).length > 0
    if (!hasLocalState) {
      return {
        totalCount: studentsData.totalCount,
        presentCount: studentsData.presentCount,
        absentCount: studentsData.absentCount,
      }
    }
    let presentCount = 0
    for (const s of studentsData.items) {
      if (attendanceState[s.studentGuid]) presentCount += 1
    }
    const totalCount = Math.max(studentsData.totalCount, studentsData.items.length)
    return {
      totalCount,
      presentCount,
      absentCount: Math.max(0, totalCount - presentCount),
    }
  }, [studentsData, attendanceState])

  // Save Mutation
  const { mutate: saveMutate, isPending: saving } = useMutation({
    mutationFn: saveUeAttendance,
    onSuccess: (res) => {
      setSuccessPopup({
        title: 'Attendance Saved!',
        subtitle: `Successfully saved attendance for ${res.savedCount} students.`,
      })
      queryClient.invalidateQueries({ queryKey: ['ueAttendanceStudents'] })
    },
    onError: (err: unknown) => {
      setFailurePopup({
        title: 'Save Failed',
        subtitle: extractApiErrorMessage(err, 'Failed to save attendance'),
      })
      queryClient.invalidateQueries({ queryKey: ['ueAttendanceSchedule'] })
    }
  })

  const handleSave = () => {
    if (!canEditAttendance || !students) return
    const payload = {
      programGuid,
      semesterGuid,
      unitGuid,
      intakeGuid,
      ueType: derivedUeType,
      students: students.map(s => ({
        studentGuid: s.studentGuid,
        isPresent: !!attendanceState[s.studentGuid]
      }))
    }
    saveMutate(payload, {
      onError: () => {
        // Rollback local state to match server's persisted state on refusal
        if (students) {
          const serverState: Record<string, boolean> = {}
          students.forEach(s => {
            serverState[s.studentGuid] = s.isPresent
          })
          setAttendanceState(serverState)
        }
      }
    })
  }

  function resetStudentView() {
    setAttendanceState({})
    setConfirmStudent(null)
    setStudentPage(1)
    setSearchTerm('')
    setStatusFilters([])
    setOpenCol(null)
  }

  const handleIntakeChange = (val: string) => {
    setIntakeGuid(val)
    setProgramGuid('')
    setSemesterGuid('')
    setUnitGuid('')
    setUeTypeManual('0')
    setStreamGuid('')
    resetStudentView()
  }

  const handleProgramChange = (val: string) => {
    setProgramGuid(val)
    setSemesterGuid('')
    setUnitGuid('')
    setUeTypeManual('0')
    setStreamGuid('')
    resetStudentView()
  }

  const handleSemesterChange = (val: string) => {
    setSemesterGuid(val)
    setUnitGuid('')
    setUeTypeManual('0')
    setStreamGuid('')
    resetStudentView()
  }

  const handleUnitChange = (val: string) => {
    setUnitGuid(val)
    const types = Array.from(new Set(
      scheduledUnits
        .filter(u => u.programGuid === programGuid && u.semesterGuid === semesterGuid && u.courseUnitGuid === val)
        .map(u => u.ueType),
    )).sort((a, b) => a - b)
    setUeTypeManual(types.length > 0 ? String(types[0]) : '0')
    setStreamGuid('')
    resetStudentView()
  }

  const handleUeTypeChange = (val: string) => {
    setUeTypeManual(val)
    setStreamGuid('')
    resetStudentView()
  }

  const handleStreamChange = (val: string) => {
    setStreamGuid(val)
    resetStudentView()
  }

  const handleSingleSave = (studentGuid: string, newStatus: boolean) => {
    if (!canEditAttendance || !students || saving) return

    // Remember previous status for safe rollback on refusal
    const previousStatus = !!attendanceState[studentGuid]

    // Update local state for immediate UI feedback
    setAttendanceState(prev => ({
      ...prev,
      [studentGuid]: newStatus
    }))

    // Fire API call immediately (preserve server state for unrelated rows)
    const payload = {
      programGuid,
      semesterGuid,
      unitGuid,
      intakeGuid,
      ueType: derivedUeType,
      students: students.map(s => {
        if (s.studentGuid === studentGuid) {
          return { studentGuid: s.studentGuid, isPresent: newStatus }
        }
        return { studentGuid: s.studentGuid, isPresent: Boolean(s.isPresent) }
      })
    }
    saveMutate(payload, {
      onError: () => {
        // Revert local state on refusal
        setAttendanceState(prev => ({
          ...prev,
          [studentGuid]: previousStatus
        }))
      }
    })
  }

  const handleToggleAttendance = (studentGuid: string) => {
    if (!canEditAttendance) return
    setAttendanceState(prev => ({
      ...prev,
      [studentGuid]: !prev[studentGuid]
    }))
  }

  const handleMarkAll = (status: boolean) => {
    if (!canEditAttendance || !students) return
    const newState = { ...attendanceState }
    students.forEach(s => {
      newState[s.studentGuid] = status
    })
    setAttendanceState(newState)
  }

  const filteredStudents = useMemo(() => {
    if (!students) return []
    const lower = searchTerm.trim().toLowerCase()
    return students.filter(s => {
      if (statusFilters.length > 0) {
        const label = attendanceState[s.studentGuid] ? 'Present' : 'Absent'
        if (!statusFilters.includes(label)) return false
      }
      if (!lower) return true
      return (
        s.studentName.toLowerCase().includes(lower) ||
        s.studentRegNo.toLowerCase().includes(lower)
      )
    })
  }, [students, searchTerm, statusFilters, attendanceState])

  const studentTotalPages = Math.max(1, Math.ceil(filteredStudents.length / UE_PAGE_SIZE))
  const safeStudentPage = Math.min(studentPage, studentTotalPages)
  const pagedStudents = useMemo(
    () => filteredStudents.slice((safeStudentPage - 1) * UE_PAGE_SIZE, safeStudentPage * UE_PAGE_SIZE),
    [filteredStudents, safeStudentPage]
  )

  const isLoadingData = loadingSchedule || fetchingStudents

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <div className="pg-title">UE Attendance</div>
          <div className="pg-sub">Mark or edit student attendance for scheduled exams</div>
        </div>
        <PageHelpButton />
      </div>

      <div className="card mb-5">
        <div className="card-body">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="fg mb-0">
              <label className="lbl form-label text-[11px] font-semibold text-slate-500 uppercase">Intake <span className="req">*</span></label>
              <SearchSelect
                options={intakeOptions}
                value={intakeGuid}
                onChange={handleIntakeChange}
                isLoading={loadingIntakes}
                disabled={loadingIntakes || intakeOptions.length === 0}
                placeholder="Select Intake"
              />
            </div>
            <div className="fg mb-0">
              <label className="lbl form-label text-[11px] font-semibold text-slate-500 uppercase">Programme <span className="req">*</span></label>
              <SearchSelect
                options={programOptions}
                value={programGuid}
                onChange={handleProgramChange}
                isLoading={(loadingScheduledUnits || fetchingScheduledUnits) && !!intakeGuid}
                disabled={!canGet || !intakeGuid || loadingScheduledUnits || noScheduledExams}
                emptyText={noScheduledExams ? 'No scheduled exams' : 'No matches'}
                placeholder={noScheduledExams ? 'No scheduled exams' : 'Select Programme'}
              />
            </div>
            <div className="fg mb-0">
              <label className="lbl form-label text-[11px] font-semibold text-slate-500 uppercase">Semester <span className="req">*</span></label>
              <SearchSelect
                options={semesterOptions}
                value={semesterGuid}
                onChange={handleSemesterChange}
                disabled={!programGuid || noScheduledExams}
                emptyText={noScheduledExams ? 'No scheduled exams' : 'No matches'}
                placeholder={noScheduledExams ? 'No scheduled exams' : 'Select Semester'}
              />
            </div>
            <div className="fg mb-0">
              <label className="lbl form-label text-[11px] font-semibold text-slate-500 uppercase">Course Unit <span className="req">*</span></label>
              <SearchSelect
                options={unitOptions}
                value={unitGuid}
                onChange={handleUnitChange}
                isLoading={(loadingScheduledUnits || fetchingScheduledUnits) && !!intakeGuid}
                disabled={!semesterGuid || loadingScheduledUnits || noScheduledExams}
                emptyText={noScheduledExams ? 'No scheduled exams' : 'No matches'}
                placeholder={noScheduledExams ? 'No scheduled exams' : 'Select Unit'}
              />
            </div>
          </div>

          {(showUeTypeToggle || showStreamSelect) && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mt-4">
              {showUeTypeToggle && (
                <div className="fg mb-0">
                  <label className="lbl form-label text-[11px] font-semibold text-slate-500 uppercase">Report Type</label>
                  <SearchSelect
                    options={[
                      { value: '0', label: 'Theory' },
                      { value: '1', label: 'Practical' }
                    ]}
                    value={ueTypeManual}
                    onChange={handleUeTypeChange}
                  />
                </div>
              )}
              {showStreamSelect && (
                <div className="fg mb-0">
                  <label className="lbl form-label text-[11px] font-semibold text-slate-500 uppercase">Stream <span className="req">*</span></label>
                  <SearchSelect
                    options={streamOptions}
                    value={streamGuid}
                    onChange={handleStreamChange}
                    placeholder="Select Stream"
                  />
                </div>
              )}
            </div>
          )}

          {scheduledUnitsError && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2">
              <i className="lni lni-warning text-base text-red-500 flex-shrink-0" />
              <span>{extractApiErrorMessage(scheduledUnitsErr, 'Could not load scheduled exams.')}</span>
            </div>
          )}
        </div>
      </div>

      {isReadyForData && (
        <div className="card mb-5 border-l-4 border-l-blue-500">
          <div className="p-5 flex flex-col md:flex-row items-center gap-6">
            {loadingSchedule && !effectiveSchedule ? (
              <div className="flex items-center gap-3 text-slate-500 font-medium">
                <i className="lni lni-spinner-solid animate-spin text-xl text-blue-500"></i> Fetching schedule details...
              </div>
            ) : scheduleError ? (
              <div className="flex items-center gap-3 text-red-500 font-medium bg-red-50 p-3 rounded-lg border border-red-100 w-full">
                <i className="lni lni-warning text-xl"></i> {extractApiErrorMessage(scheduleError, 'No scheduled exam found for this combination. Please create the exam schedule first.')}
              </div>
            ) : effectiveSchedule ? (
              <>
                <div className="h-14 w-14 rounded-2xl bg-blue-50 flex items-center justify-center text-blue-600 shrink-0 border border-blue-100 shadow-xs">
                  <i className="lni lni-calendar text-2xl"></i>
                </div>
                <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <i className="lni lni-calendar text-blue-500"></i> Exam Date
                    </div>
                    <div className="font-bold text-slate-800 text-[16px]">{effectiveSchedule.examDate ? formatDate(`${effectiveSchedule.examDate.slice(0, 10)}T00:00:00`) : '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <i className="lni lni-alarm-clock text-blue-500"></i> Start Time
                    </div>
                    <div className="font-bold text-slate-800 text-[16px]">{effectiveSchedule.startTime?.slice(0, 5) || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <i className="lni lni-timer text-blue-500"></i> End Time
                    </div>
                    <div className="font-bold text-slate-800 text-[16px]">{effectiveSchedule.endTime?.slice(0, 5) || '—'}</div>
                  </div>
                </div>
              </>
            ) : null}
          </div>
          {scheduleNotice && (
            <div className="px-5 pb-5">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-2.5 text-amber-800 text-sm">
                <i className="lni lni-alarm-clock text-amber-600 text-lg shrink-0"></i>
                <span>{scheduleNotice}</span>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <div className="card-hdr">
          <div className="card-title flex items-center gap-2 flex-wrap">
            <span className="ctitle-icon"><i className="lni lni-users"></i></span>
            <span>Eligible Students</span>
            {studentsData && (
              <div className="flex items-center gap-1.5 text-xs font-semibold ml-1">
                <span className="badge badge-neu">{attendanceSummary.totalCount} Total</span>
                <span className="badge badge-green">{attendanceSummary.presentCount} Present</span>
                <span className="badge badge-red">{attendanceSummary.absentCount} Absent</span>
              </div>
            )}
          </div>
          <div className="card-hdr-actions">
            {canSave && (
              <span className="inline-block" title={markDisabledHint}>
                <button
                  className="btn btn-primary"
                  disabled={!isReadyForData || !students || students.length === 0 || saving || !canMarkAttendance}
                  onClick={handleSave}
                >
                  {saving ? <i className="lni lni-spinner-solid animate-spin mr-2"></i> : <i className="lni lni-save mr-2"></i>}
                  Save Attendance
                </button>
              </span>
            )}
          </div>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row items-center justify-between gap-4">
          {canSave && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block" title={markDisabledHint}>
                <button
                  className="btn btn-neu btn-sm"
                  onClick={() => handleMarkAll(true)}
                  disabled={isLoadingData || !students || !canMarkAttendance}
                >
                  Mark All Present
                </button>
              </span>
              <span className="inline-block" title={markDisabledHint}>
                <button
                  className="btn btn-neu btn-sm"
                  onClick={() => handleMarkAll(false)}
                  disabled={isLoadingData || !students || !canMarkAttendance}
                >
                  Mark All Absent
                </button>
              </span>
              {!loadingSchedule && schedule && !canMarkAttendance && (
                <span className="text-xs text-amber-700 flex items-center gap-1.5 ml-1">
                  <i className="lni lni-lock"></i>
                  Attendance can be marked only after the exam starts.
                </span>
              )}
            </div>
          )}
          <div className="w-full md:w-64">
            <TableSearch value={searchTerm} onChange={v => { setSearchTerm(v); setStudentPage(1) }} placeholder="Search students..." disabled={!isReadyForData} />
          </div>
        </div>

        <ScrollTable
          filters={{ status: statusFilters }}
          onResetFilters={() => setStatusFilters([])}
        >
          <table>
            <thead>
              <tr>
                <th style={{ width: 48 }}></th>
                <th style={{ width: 60 }}>#</th>
                <th>STUDENT NO.</th>
                <th>STUDENT NAME</th>
                <FilterTh
                  label="STATUS"
                  opts={['Present', 'Absent']}
                  isOpen={openCol === 'status'}
                  activeFilter={statusFilters}
                  onToggle={(e) => { e.stopPropagation(); setOpenCol(c => c === 'status' ? null : 'status') }}
                  onSelect={(vals) => { setStatusFilters(vals); setStudentPage(1); setOpenCol(null) }}
                  onClear={() => { setStatusFilters([]); setStudentPage(1); setOpenCol(null) }}
                  onClose={() => setOpenCol(null)}
                />
              </tr>
            </thead>
            <tbody>
              {!isReadyForData ? (
                <EmptyState colSpan={5} title="No Exam Selected" subtitle="Select a Programme, Intake, Semester, and Unit to view students." />
              ) : isLoadingData ? (
                <TableLoadingState colSpan={5} title="Loading students..." subtitle="Fetching eligible students for this exam." />
              ) : studentsError ? (
                <tr>
                  <td colSpan={5} className="text-clr-red text-center" style={{ padding: 24 }}>
                    <i className="lni lni-warning"></i> {extractApiErrorMessage(studentsError, 'Could not load eligible students.')}
                  </td>
                </tr>
              ) : !students || students.length === 0 ? (
                <EmptyState colSpan={5} title="No students found" subtitle="No eligible students found for this exam combination." />
              ) : filteredStudents.length === 0 ? (
                <EmptyState colSpan={5} hasFilters={true} onClearFilters={() => { setSearchTerm(''); setStatusFilters([]) }} />
              ) : (
                pagedStudents.map((student, index) => {
                  const isPresent = attendanceState[student.studentGuid]
                  return (
                    <tr key={student.studentGuid}>
                      <td>
                        {canEditAttendance && (
                          <ActionMenu>
                            <button
                              className="btn btn-neu btn-sm"
                              disabled={saving}
                              onClick={() => setConfirmStudent({
                                studentGuid: student.studentGuid,
                                name: student.studentName,
                                isPresent: !!isPresent
                              })}
                            >
                              <i className={`lni ${isPresent ? 'lni-close' : 'lni-checkmark'}`}></i>
                              Mark {isPresent ? 'Absent' : 'Present'}
                            </button>
                          </ActionMenu>
                        )}
                      </td>
                      <td className="text-slate-500 font-mono text-[12px]">{(safeStudentPage - 1) * UE_PAGE_SIZE + index + 1}</td>
                      <td className="font-mono text-slate-700">{student.studentRegNo}</td>
                      <td className="font-medium text-slate-900">{student.studentName}</td>
                      <td>
                        {canEditAttendance ? (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleToggleAttendance(student.studentGuid)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-bold transition-colors ${isPresent
                                ? 'bg-green-50 text-green-700 border border-green-200 hover:bg-green-100'
                                : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                              }`}
                          >
                            <i className={`lni ${isPresent ? 'lni-checkmark-circle' : 'lni-close'}`}></i>
                            {isPresent ? 'Present' : 'Absent'}
                          </button>
                        ) : (
                          <span
                            title={canSave ? markDisabledHint : undefined}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-bold ${!canMarkAttendance && canSave ? 'opacity-70 cursor-not-allowed ' : ''
                              }${isPresent
                                ? 'bg-green-50 text-green-700 border border-green-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                              }`}
                          >
                            <i className={`lni ${isPresent ? 'lni-checkmark-circle' : 'lni-close'}`}></i>
                            {isPresent ? 'Present' : 'Absent'}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </ScrollTable>
        {filteredStudents.length > 0 && (
          <div className="px-4 pb-4">
            <Pagination
              page={safeStudentPage}
              totalPages={studentTotalPages}
              totalCount={filteredStudents.length}
              itemLabel="students"
              onPageChange={setStudentPage}
            />
          </div>
        )}
      </div>

      {canEditAttendance && confirmStudent && (
        <div className="modal-overlay open">
          <div className="modal" style={{ maxWidth: 400 }}>
            <div className="modal-hdr modal-hdr-blue">
              <div className="modal-title">Confirm Change</div>
              <button className="modal-close" onClick={() => setConfirmStudent(null)}><i className="lni lni-close"></i></button>
            </div>
            <div className="modal-body p-6 text-center">
              <div className="text-[48px] text-orange-500 mb-3"><i className="lni lni-warning"></i></div>
              <div className="text-lg font-semibold text-slate-800 mb-2">Are you sure?</div>
              <div className="text-[14px] text-slate-600">
                You are about to mark <strong className="text-slate-900">{confirmStudent.name}</strong> as
                <strong className={confirmStudent.isPresent ? 'text-red-600' : 'text-green-600'}> {confirmStudent.isPresent ? 'Absent' : 'Present'}</strong>.
              </div>
            </div>
            <div className="flex justify-end gap-3 p-4 border-t border-slate-200 bg-slate-50">
              <button className="btn btn-neu" onClick={() => setConfirmStudent(null)}>Cancel</button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  handleSingleSave(confirmStudent.studentGuid, !confirmStudent.isPresent)
                  setConfirmStudent(null)
                }}
              >
                Yes, Continue
              </button>
            </div>
          </div>
        </div>
      )}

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
    </div>
  )
}
