'use client'

import { useState, useMemo, useEffect } from 'react'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useUePrintPermissions } from '@/hooks/assessment/useUePrintPermissions'
import {
  useUeProjectScheduledUnits,
  usePrintUeBooklet,
  useDownloadUeBookletPdf,
  useDownloadUeBookletAttendance,
  useDownloadUeBookletCover,
  useDownloadUeConsolidatedMarkSheet,
} from '@/hooks/assessment/useUeMaterialPrint'
import { hasUeExamStarted } from '@/lib/api/assessment/ueMaterialPrint'
import { PageHelpButton } from '@/components/HelpPanel'

// University Exam Project Booklet Print (university-exam-project-booklet-print-page.md).
// Booklet roster and its documents for a Project course unit — no question
// paper, answer key or delete (Project units have none). Print is the
// confirm-then-print flow: confirm:false first; if a booklet already exists
// the backend asks, and only on Yes is it resent with confirm:true; then the
// booklet PDF downloads. The other four are plain downloads of a printed set.
// Print only accepts the current intake and is refused once the exam has
// started (disabled here, and 400s shown as sent); downloads work for both
// intakes and after the exam.

type Action = 'booklet' | 'booklet-pdf' | 'attendance' | 'cover' | 'consolidated'

export default function UniversityExamProjectBookletPrintPage() {
  const perms = useUePrintPermissions('ueprojectbooklet')
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle?: string } | null>(null)
  const [activeAction, setActiveAction] = useState<Action | null>(null)
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void } | null>(null)

  // Dropdown States
  const [pickedIntakeGuid, setPickedIntakeGuid] = useState<string>('')
  const [selectedProgramGuid, setSelectedProgramGuid] = useState<string>('')
  const [selectedSemesterGuid, setSelectedSemesterGuid] = useState<string>('')
  const [selectedCourseUnitGuid, setSelectedCourseUnitGuid] = useState<string>('')

  // Print closes when the exam starts, also while the page is open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // Intake: only the current one (selected by default) and the one before it.
  // No current intake leaves the dropdown empty.
  const { data: intakes, isLoading: intakesLoading } = useIntakesDropdown()
  const currentIntake = (intakes ?? []).find(i => i.currentIntake) ?? null
  const previousIntake = currentIntake
    ? (intakes ?? []).filter(i => i.intakeCode < currentIntake.intakeCode).sort((a, b) => b.intakeCode - a.intakeCode)[0]
    : undefined
  const intakeOptions = [currentIntake, previousIntake].flatMap(i => i ? [{
    value: i.intakeGuid,
    label: `${i.description || i.intakeCode}${i.currentIntake ? ' (Current)' : ''}`,
  }] : [])
  const selectedIntakeGuid = pickedIntakeGuid || currentIntake?.intakeGuid || ''
  const isCurrentIntake = !!currentIntake && selectedIntakeGuid === currentIntake.intakeGuid

  // One list of scheduled Project units fills the three dropdowns below.
  const unitsQuery = useUeProjectScheduledUnits(selectedIntakeGuid, perms.canGet)
  const units = unitsQuery.data
  const noScheduledExams = !!units && units.length === 0 && !unitsQuery.isFetching

  const programOptions = useMemo(
    () => [...new Map((units ?? []).map(u => [u.programGuid, { value: u.programGuid, label: u.programName }])).values()]
      .sort((a, b) => a.label.localeCompare(b.label)),
    [units],
  )
  const programUnits = useMemo(() => (units ?? []).filter(u => u.programGuid === selectedProgramGuid), [units, selectedProgramGuid])
  const semesterOptions = useMemo(
    () => [...new Map(programUnits.map(u => [u.semesterGuid, { value: u.semesterGuid, label: u.semesterName }])).values()],
    [programUnits],
  )
  // Every unit once until a programme is chosen, then that programme's (and semester's).
  const courseUnitOptions = useMemo(() => {
    const rows = selectedProgramGuid
      ? programUnits.filter(u => !selectedSemesterGuid || u.semesterGuid === selectedSemesterGuid)
      : units ?? []
    return [...new Map(rows.map(u => [u.courseUnitGuid, { value: u.courseUnitGuid, label: `${u.unitCode} - ${u.unitName}` }])).values()]
  }, [units, programUnits, selectedProgramGuid, selectedSemesterGuid])
  const selectedUnit = programUnits.find(u => u.semesterGuid === selectedSemesterGuid && u.courseUnitGuid === selectedCourseUnitGuid)

  const handleProgramChange = (guid: string) => {
    setSelectedProgramGuid(guid)
    setSelectedSemesterGuid('')
    setSelectedCourseUnitGuid('')
  }
  const handleIntakeChange = (guid: string) => {
    setPickedIntakeGuid(guid)
    handleProgramChange('')
  }
  const handleSemesterChange = (guid: string) => {
    setSelectedSemesterGuid(guid)
    setSelectedCourseUnitGuid('')
  }
  const handleCourseUnitChange = (guid: string) => {
    setSelectedCourseUnitGuid(guid)
    // Picked before the programme or semester: fill them from its first row.
    const row = guid && !(selectedProgramGuid && selectedSemesterGuid)
      ? (selectedProgramGuid ? programUnits : units ?? []).find(u => u.courseUnitGuid === guid)
      : undefined
    if (row) {
      setSelectedProgramGuid(row.programGuid)
      setSelectedSemesterGuid(row.semesterGuid)
    }
  }
  // Back to the current intake with nothing else selected.
  const handleCancel = () => handleIntakeChange('')

  // ── Actions ─────────────────────────────────────────────────────────────
  const printBooklet = usePrintUeBooklet()
  const downloadBooklet = useDownloadUeBookletPdf()
  const downloadAttendance = useDownloadUeBookletAttendance()
  const downloadCover = useDownloadUeBookletCover()
  const downloadConsolidated = useDownloadUeConsolidatedMarkSheet()

  const formComplete = Boolean(selectedIntakeGuid && selectedUnit)
  const isWorking = activeAction !== null

  // Strict Section 2 permissions (assessment.ueprojectbooklet.*):
  const canPrint = perms.canPrint
  const printBlocked = !selectedUnit ? undefined
    : !isCurrentIntake ? 'Booklets can only be printed for the current intake.'
    : hasUeExamStarted(selectedUnit, now) ? 'The exam has already started. Printing is no longer allowed.'
    : undefined
  const canGetBooklet = perms.canGet
  const canGetAttendance = perms.canGetAttendanceSheet
  const canGetCover = perms.canGetCoverLetter
  const canGetConsolidated = perms.canGetConsolidatedMarkSheet

  const request = (confirm = false) => ({
    programGuid: selectedProgramGuid,
    semesterGuid: selectedSemesterGuid,
    courseUnitGuid: selectedCourseUnitGuid,
    intakeGuid: selectedIntakeGuid,
    confirm,
  })

  const saveFile = (blob: Blob, filename: string | null, fallback: string) => {
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename || fallback
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  }

  // A refused call (current intake only, exam started, not printed yet…):
  // show the backend's message once and stop — no retry, no follow-up call.
  const fail = (error: unknown, fallback: string, title = 'Action Failed') => {
    const msg = (error as { message?: string } | null)?.message || fallback
    setFailurePopup({ title, subtitle: msg })
  }

  // 1. Print booklet → (confirm reprint) → download booklet PDF.
  const handlePrintBooklet = async (confirm = false) => {
    if (!formComplete || !canPrint || printBlocked || isWorking) return
    setFailurePopup(null)
    setActiveAction('booklet')
    try {
      const result = await printBooklet.mutateAsync(request(confirm))
      if (result.confirmationRequired && !confirm) {
        setActiveAction(null)
        setConfirmation({
          message: result.message || 'Booklets are already printed. Do you want to reprint the same?',
          action: () => handlePrintBooklet(true),
        })
        return
      }
      if (canGetBooklet) {
        const file = await downloadBooklet.mutateAsync(request())
        saveFile(file.blob, file.filename, 'ProjectBooklet.pdf')
      }
      setSuccessPopup({
        title: result.wasReprint ? 'Booklet Reprinted' : 'Booklet Printed',
        subtitle: result.message || (result.wasReprint ? 'Booklet reprinted successfully.' : 'Booklet printed successfully.'),
      })
    } catch (error) {
      fail(error, 'Failed to print the booklet.', 'Print Failed')
    } finally {
      setActiveAction(null)
    }
  }

  // 2–5. Downloads of an already printed set (404 until the booklet is printed).
  const runDownload = async (action: Exclude<Action, 'booklet'>, fallbackName: string, okMsg: string, failMsg: string) => {
    if (!formComplete || isWorking) return
    const mut = action === 'booklet-pdf' ? downloadBooklet
      : action === 'attendance' ? downloadAttendance
      : action === 'cover' ? downloadCover
      : downloadConsolidated
    setFailurePopup(null)
    setActiveAction(action)
    try {
      const file = await mut.mutateAsync(request())
      saveFile(file.blob, file.filename, fallbackName)
      setSuccessPopup({ title: 'Download Complete', subtitle: okMsg })
    } catch (error) {
      fail(error, failMsg, 'Download Failed')
    } finally {
      setActiveAction(null)
    }
  }

  const ACTIONS: { key: Action; label: string; icon: string; allowed: boolean; blocked?: string; run: () => void }[] = [
    { key: 'booklet', label: 'Print Booklet', icon: 'lni-printer', allowed: canPrint, blocked: printBlocked, run: () => handlePrintBooklet() },
    { key: 'booklet-pdf', label: 'Booklet PDF', icon: 'lni-empty-file', allowed: canGetBooklet, run: () => runDownload('booklet-pdf', 'ProjectBooklet.pdf', 'Booklet downloaded.', 'Failed to download the booklet. Print it first.') },
    { key: 'attendance', label: 'Attendance', icon: 'lni-users', allowed: canGetAttendance, run: () => runDownload('attendance', 'AttendanceSheet.pdf', 'Attendance sheet downloaded.', 'Failed to download the attendance sheet. Print the booklet first.') },
    { key: 'cover', label: 'Cover Letter', icon: 'lni-envelope', allowed: canGetCover, run: () => runDownload('cover', 'CoverLetter.pdf', 'Cover letter downloaded.', 'Failed to download the cover letter. Print the booklet first.') },
    { key: 'consolidated', label: 'Mark Sheet', icon: 'lni-list', allowed: canGetConsolidated, run: () => runDownload('consolidated', 'ConsolidatedMarkSheet.pdf', 'Consolidated mark sheet downloaded.', 'Failed to download the consolidated mark sheet. Print the booklet first.') },
  ]

  return (
    <div className="page active">
      <div className="pg-hdr flex justify-between items-end">
        <div>
          <h1 className="pg-title">University Exam Project Booklet Print</h1>
          <p className="pg-sub">Generate and print exam booklets for Project course units</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button className="btn btn-neu" onClick={handleCancel} disabled={isWorking}>
          <i className="lni lni-close"></i> Cancel
          </button>
          <PageHelpButton />
        </div>
      </div>

      <div className="card mb-5">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-5">
          <div className="fg mb-0">
            <label className="lbl">Academic Intake <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={!intakesLoading && intakeOptions.length === 0 ? 'No current intake' : '— Select Intake —'}
              value={selectedIntakeGuid}
              onChange={handleIntakeChange}
              disabled={intakesLoading || intakeOptions.length === 0}
              // Print only accepts the current intake, but the downloads work for both.
              options={intakeOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Programme <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={noScheduledExams ? 'No scheduled exams' : '— Select Programme —'}
              value={selectedProgramGuid}
              onChange={handleProgramChange}
              disabled={!units?.length}
              options={programOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Semester <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={noScheduledExams ? 'No scheduled exams' : '— Select Semester —'}
              value={selectedSemesterGuid}
              onChange={handleSemesterChange}
              disabled={!selectedProgramGuid}
              options={semesterOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Course Unit (Project) <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={!perms.canGet ? 'No view permission' : noScheduledExams ? 'No scheduled exams' : '— Select Project Unit —'}
              value={selectedCourseUnitGuid}
              onChange={handleCourseUnitChange}
              disabled={!units?.length}
              options={courseUnitOptions}
            />
            {unitsQuery.isError && (
              <p style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>
                {(unitsQuery.error as Error)?.message || 'Couldn’t load the course units.'}
              </p>
            )}
          </div>
        </div>

        <div className="p-5 pt-0 mt-4 grid grid-cols-1 gap-6">
          {/* Booklet & registers */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs max-w-4xl mx-auto w-full">
            <div className="bg-gray-50 px-5 py-4 border-b border-gray-200 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: 'var(--b50)', color: 'var(--b600)' }}>
                <i className="lni lni-book"></i>
              </div>
              <div>
                <h3 className="font-semibold text-gray-800 text-sm m-0">Project Booklet &amp; Registers</h3>
                <p className="text-xs text-gray-500 m-0">
                  {formComplete ? 'Print the booklet first; the downloads need a printed booklet.' : 'Select a course unit'}
                </p>
              </div>
            </div>
            <div className="p-5 grid grid-cols-2 md:grid-cols-5 gap-3">
              {ACTIONS.filter(a => a.allowed).map(a => {
                const busy = activeAction === a.key
                return (
                  <button
                    key={a.key}
                    type="button"
                    className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all bg-white hover:border-primary hover:text-primary hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700"
                    onClick={a.run}
                    disabled={!formComplete || !!a.blocked || isWorking}
                    title={a.blocked}
                    aria-busy={busy || undefined}
                  >
                    <i className={`lni ${busy ? 'lni-spinner-arrow spin' : a.icon} text-3xl text-primary`} aria-hidden="true"></i>
                    {a.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {confirmation && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" role="alertdialog" aria-modal="true" aria-label="Confirmation required">
            <div className="perm-delete-icon"><i className="lni lni-warning" /></div>
            <div className="perm-delete-title">Confirmation Required</div>
            <div className="perm-delete-sub">{confirmation.message}</div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setConfirmation(null)}>No</button>
              <button className="btn btn-primary" autoFocus onClick={() => { const action = confirmation.action; setConfirmation(null); action() }}>Yes, reprint</button>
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
