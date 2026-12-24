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
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { codeName } from '@/lib/codeName'
import {
  getUeAttendanceSemesters,
  getUeAttendanceUnits,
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
  const canSave = Boolean(permissions.save)
  const queryClient = useQueryClient()
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)

  // Form State
  const [programGuid, setProgramGuid] = useState('')
  const [intakeGuid, setIntakeGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [unitGuid, setUnitGuid] = useState('')
  const [ueTypeManual, setUeTypeManual] = useState<string>('0')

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

  // 1. Dropdowns (Programme & Intake)
  const { data: programs, isLoading: loadingPrograms } = useProgramDropdown()
  const { data: intakes, isLoading: loadingIntakes } = useIntakesDropdown()
  const loadingInit = loadingPrograms || loadingIntakes

  // Auto-select current intake
  useEffect(() => {
    if (intakes && !intakeGuid) {
      const curr = intakes.find(i => i.currentIntake)
      if (curr) setIntakeGuid(curr.intakeGuid)
    }
  }, [intakes, intakeGuid])

  // 2. Semesters
  const { data: semesters, isLoading: loadingSemesters } = useQuery({
    queryKey: ['ueAttendanceSemesters', programGuid, intakeGuid],
    queryFn: () => getUeAttendanceSemesters(programGuid, intakeGuid),
    enabled: !!programGuid
  })

  // 3. Units
  const { data: units, isLoading: loadingUnits } = useQuery({
    queryKey: ['ueAttendanceUnits', programGuid, semesterGuid],
    queryFn: () => getUeAttendanceUnits(programGuid, semesterGuid),
    enabled: !!programGuid && !!semesterGuid
  })

  const selectedUnit = useMemo(() => units?.find(u => u.courseUnitGuid === unitGuid), [units, unitGuid])
  const showUeTypeToggle = selectedUnit?.unitType === 3

  const derivedUeType = useMemo(() => {
    if (!selectedUnit) return -1
    if (selectedUnit.unitType === 1) return 0 // Theory
    if (selectedUnit.unitType === 2) return 1 // Practical
    if (selectedUnit.unitType === 3) return parseInt(ueTypeManual)
    return 0 // default fallback
  }, [selectedUnit, ueTypeManual])

  const isReadyForData = !!(programGuid && semesterGuid && unitGuid && intakeGuid && derivedUeType !== -1)

  // 4. Schedule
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

  // 5. Students (load all pages so Save sends the full exam roster)
  const { data: studentsData, isLoading: loadingStudents, isFetching: fetchingStudents, error: studentsError } = useQuery({
    queryKey: ['ueAttendanceStudents', programGuid, semesterGuid, unitGuid, intakeGuid, derivedUeType, selectedUnit?.unitCat],
    queryFn: () => getAllUeAttendanceStudents(programGuid, semesterGuid, unitGuid, intakeGuid, derivedUeType, selectedUnit!.unitCat),
    enabled: isReadyForData && !!schedule, // Only load students if schedule exists
    retry: false,
  })
  const students = studentsData?.items

  // Sync local attendance state when students fetch
  useEffect(() => {
    if (students) {
      const newState: Record<string, boolean> = {}
      students.forEach(s => {
        newState[s.studentGuid] = s.isPresent
      })
      setAttendanceState(newState)
      setStudentPage(1)
    }
  }, [students])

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

  const handleProgramChange = (val: string) => {
    setProgramGuid(val)
    setSemesterGuid('')
    setUnitGuid('')
    setAttendanceState({})
  }

  const handleIntakeChange = (val: string) => {
    setIntakeGuid(val)
    setUnitGuid('')
    setAttendanceState({})
  }

  const handleSemesterChange = (val: string) => {
    setSemesterGuid(val)
    setUnitGuid('')
    setAttendanceState({})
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
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="form-label text-[11px] font-semibold text-slate-500 uppercase">Programme</label>
              <SearchSelect
                options={programs?.map(p => ({ value: p.programGuid, label: codeName(p.programCode, p.programName) })) || []}
                value={programGuid}
                onChange={handleProgramChange}
                isLoading={loadingInit}
                placeholder="Select Programme"
              />
            </div>
            <div>
              <label className="form-label text-[11px] font-semibold text-slate-500 uppercase">Intake</label>
              <SearchSelect
                options={intakes?.map(i => ({ value: i.intakeGuid, label: i.description })) || []}
                value={intakeGuid}
                onChange={handleIntakeChange}
                isLoading={loadingInit}
                placeholder="Select Intake"
              />
            </div>
            <div>
              <label className="form-label text-[11px] font-semibold text-slate-500 uppercase">Semester</label>
              <SearchSelect
                options={semesters?.map(s => ({ value: s.semesterGuid, label: s.semName })) || []}
                value={semesterGuid}
                onChange={handleSemesterChange}
                isLoading={loadingSemesters}
                disabled={!programGuid}
                placeholder="Select Semester"
              />
            </div>
            <div>
              <label className="form-label text-[11px] font-semibold text-slate-500 uppercase">Course Unit</label>
              <SearchSelect
                options={units?.map(u => ({ value: u.courseUnitGuid, label: `${u.courseUnitCode} - ${u.courseUnitName}` })) || []}
                value={unitGuid}
                onChange={setUnitGuid}
                isLoading={loadingUnits}
                disabled={!semesterGuid}
                placeholder="Select Unit"
              />
            </div>
          </div>

          {showUeTypeToggle && (
            <div className="mt-4 max-w-xs">
              <label className="form-label text-[11px] font-semibold text-slate-500 uppercase">Report Type</label>
              <SearchSelect
                options={[
                  { value: '0', label: 'Theory' },
                  { value: '1', label: 'Practical' }
                ]}
                value={ueTypeManual}
                onChange={setUeTypeManual}
              />
            </div>
          )}
        </div>
      </div>

      {isReadyForData && (
        <div className="card mb-5 border-l-4 border-l-blue-500">
          <div className="p-5 flex flex-col md:flex-row items-center gap-6">
            {loadingSchedule ? (
              <div className="flex items-center gap-3 text-slate-500 font-medium">
                <i className="lni lni-spinner-solid animate-spin text-xl text-blue-500"></i> Fetching schedule details...
              </div>
            ) : scheduleError ? (
              <div className="flex items-center gap-3 text-red-500 font-medium bg-red-50 p-3 rounded-lg border border-red-100 w-full">
                <i className="lni lni-warning text-xl"></i> {extractApiErrorMessage(scheduleError, 'No scheduled exam found for this combination. Please create the exam schedule first.')}
              </div>
            ) : schedule ? (
              <>
                <div className="h-14 w-14 rounded-2xl bg-blue-50 flex items-center justify-center text-blue-600 shrink-0 border border-blue-100 shadow-xs">
                  <i className="lni lni-calendar text-2xl"></i>
                </div>
                <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <i className="lni lni-calendar text-blue-500"></i> Exam Date
                    </div>
                    <div className="font-bold text-slate-800 text-[16px]">{schedule.examDate ? formatDate(`${schedule.examDate.slice(0, 10)}T00:00:00`) : '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <i className="lni lni-alarm-clock text-blue-500"></i> Start Time
                    </div>
                    <div className="font-bold text-slate-800 text-[16px]">{schedule.startTime?.slice(0, 5) || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                      <i className="lni lni-timer text-blue-500"></i> End Time
                    </div>
                    <div className="font-bold text-slate-800 text-[16px]">{schedule.endTime?.slice(0, 5) || '—'}</div>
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
