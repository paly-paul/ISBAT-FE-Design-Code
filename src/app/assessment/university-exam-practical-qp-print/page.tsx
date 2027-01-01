'use client'

import { useEffect, useMemo, useState } from 'react'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useUePrintPermissions } from '@/hooks/assessment/useUePrintPermissions'
import {
  useUePracticalScheduledUnits,
  usePrintUeQuestionPractical,
  useDownloadUeQuestionPracticalPdf,
  useDownloadUeQuestionPracticalWord,
  useDeleteUeQuestionPractical
} from '@/hooks/assessment/useUePracticalPrint'
import {
  usePrintUeBooklet,
  useDownloadUeBookletPdf,
  useDownloadUeBookletAttendance,
  useDownloadUeBookletCover,
  useDownloadUeConsolidatedMarkSheet
} from '@/hooks/assessment/useUeMaterialPrint'
import { hasUeExamStarted } from '@/lib/api/assessment/ueMaterialPrint'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { PageHelpButton } from '@/components/HelpPanel'

const TILE = 'flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-primary hover:text-primary hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700'
const OUTCOME_NAMES = ['Printed', 'Reprinted', 'ExamRuleNotSet', 'QuestionsNotAvailable', 'ConfirmationRequired'] as const
type QpOutcome = typeof OUTCOME_NAMES[number]

function parseOutcome(result: any): { outcome: QpOutcome | null; message: string } {
  if (result === null || result === undefined) return { outcome: null, message: '' }

  const raw = result?.outcome ?? result?.Outcome ?? (typeof result === 'object' && 'data' in result ? (result.data?.outcome ?? result.data?.Outcome ?? result.data) : result)

  let outcome: QpOutcome | null = null
  if (typeof raw === 'number') {
    outcome = OUTCOME_NAMES[raw] ?? null
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (/^\d+$/.test(trimmed)) {
      outcome = OUTCOME_NAMES[Number(trimmed)] ?? null
    } else {
      outcome = OUTCOME_NAMES.find(n => n.toLowerCase() === trimmed.toLowerCase()) ?? null
    }
  }

  const message = (typeof result?.message === 'string' && result.message)
    || (typeof result?.data?.message === 'string' && result.data.message)
    || ''

  return { outcome, message }
}

export default function UniversityExamPracticalQpPrintPage() {
  const perms = useUePrintPermissions('uepracticalqpprint')
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle: string } | null>(null)

  const showSuccess = (title: string, subtitle: string) => setSuccessPopup({ title, subtitle })
  const showFailure = (title: string, subtitle: string) => setFailurePopup({ title, subtitle })

  // Dropdown States
  const [pickedIntakeGuid, setPickedIntakeGuid] = useState<string>('')
  const [selectedProgramGuid, setSelectedProgramGuid] = useState<string>('')
  const [selectedSemesterGuid, setSelectedSemesterGuid] = useState<string>('')
  const [selectedCourseUnitGuid, setSelectedCourseUnitGuid] = useState<string>('')

  // Modals for confirmation
  const [showConfirmModal, setShowConfirmModal] = useState(false)
  const [confirmAction, setConfirmAction] = useState<(() => void) | null>(null)
  const [confirmMessage, setConfirmMessage] = useState('')

  // QP Print and QP Delete close when the exam starts, also while the page is open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // Intake: only the current one (selected by default) and the one before it.
  // No current intake leaves the dropdown empty.
  const { data: intakes, isLoading: intakesLoading, isError: intakesError } = useIntakesDropdown()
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

  // One list of scheduled units fills the three dropdowns below.
  const { data: units, isFetching: unitsLoading, isError: unitsError, error: unitsErrorObj } = useUePracticalScheduledUnits(selectedIntakeGuid, perms.canGet)
  const noScheduledExams = !!units && units.length === 0 && !unitsLoading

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

  const selectedRow = programUnits.find(u => u.semesterGuid === selectedSemesterGuid && u.courseUnitGuid === selectedCourseUnitGuid) ?? null
  const isFormValid = !!selectedIntakeGuid && !!selectedRow
  const examStarted = !!selectedRow && hasUeExamStarted(selectedRow, now)

  // Printing the paper stops when the exam starts, and booklets print for the
  // current intake only. Downloading what is already printed stays allowed.
  const printQp = perms.canPrint && !examStarted
  const printBookletAllowed = perms.canPrintBooklet && isCurrentIntake

  // API Hooks
  const printPracticalMut = usePrintUeQuestionPractical()
  const dlPracticalPdfMut = useDownloadUeQuestionPracticalPdf()
  const dlPracticalWordMut = useDownloadUeQuestionPracticalWord()
  const delPracticalMut = useDeleteUeQuestionPractical()
  const printBookletMut = usePrintUeBooklet()
  const dlBookletMut = useDownloadUeBookletPdf()
  const dlAttendanceMut = useDownloadUeBookletAttendance()
  const dlCoverMut = useDownloadUeBookletCover()
  const dlMarkSheetMut = useDownloadUeConsolidatedMarkSheet()

  // Handlers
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

  const downloadFile = (blob: Blob, filename: string | null, fallbackName: string) => {
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename || fallbackName
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  }

  const confirmAndExecute = (msg: string, action: () => void) => {
    setConfirmMessage(msg)
    setConfirmAction(() => action)
    setShowConfirmModal(true)
  }

  const executeConfirm = () => {
    if (confirmAction) confirmAction()
    setShowConfirmModal(false)
  }

  const buildRequest = (confirm = false) => ({
    programGuid: selectedProgramGuid,
    semesterGuid: selectedSemesterGuid,
    courseUnitGuid: selectedCourseUnitGuid,
    intakeGuid: selectedIntakeGuid,
    confirm
  })

  // --- Actions ---

  const downloadQP = async (format: 'pdf' | 'word') => {
    const { blob, filename } = await (format === 'pdf' ? dlPracticalPdfMut : dlPracticalWordMut).mutateAsync(buildRequest())
    downloadFile(blob, filename, format === 'pdf' ? 'Practical_QuestionPaper.pdf' : 'Practical_QuestionPaper.doc')
  }

  // 1. QP Print, then download as PDF or Word. Download only when printing
  // isn't permitted or the exam has started.
  const handlePrintQP = async (format: 'pdf' | 'word', confirm = false) => {
    if (!isFormValid || !(printQp || perms.canGet)) return

    try {
      if (!printQp) {
        await downloadQP(format)
        return
      }

      const { outcome, message } = parseOutcome(await printPracticalMut.mutateAsync(buildRequest(confirm)))

      if (outcome === 'ConfirmationRequired') {
        confirmAndExecute(message || 'Questions are already printed. Do you want to reprint the same?', () => handlePrintQP(format, true))
        return
      }

      if (outcome === 'ExamRuleNotSet') {
        showFailure('University Exam Not Scheduled', message || 'University Exam not yet Scheduled!!')
        return
      }

      if (outcome === 'QuestionsNotAvailable') {
        showFailure('Questions Not Uploaded', message || 'Questions are not yet uploaded!!')
        return
      }

      if (perms.canGet) await downloadQP(format)
      showSuccess('Question Paper Ready', message || (outcome === 'Reprinted' ? 'Question Paper Reprinted!' : 'Question Paper Generated!'))
    } catch (err: any) {
      showFailure(printQp ? 'Could Not Print Practical QP' : 'Download Failed', extractApiErrorMessage(err, 'Failed to print practical QP'))
    }
  }

  // 2. QP Delete
  const handleDeleteQP = async (confirm = false) => {
    if (!isFormValid || !perms.canDelete || examStarted) return
    const req = buildRequest(confirm)

    try {
      const res = await delPracticalMut.mutateAsync(req)
      if (res.data === false && !confirm) {
        confirmAndExecute(res.message || 'You are about to delete the QP set. Do you want to continue?', () => handleDeleteQP(true))
        return
      }
      if (res.data === true || confirm) {
        showSuccess('Question Paper Deleted', res.message || 'Deleted successfully!')
      }
    } catch (err: any) {
      showFailure('Could Not Delete Question Paper', extractApiErrorMessage(err, 'Could not delete question paper.'))
    }
  }

  // 3. Booklet: print, then download. Download only when printing isn't
  // permitted or the intake isn't the current one.
  const handleBooklet = async (confirm = false) => {
    if (!isFormValid || !(printBookletAllowed || perms.canGetBooklet)) return

    try {
      let message = ''
      if (printBookletAllowed) {
        const res = await printBookletMut.mutateAsync(buildRequest(confirm))
        if (res.confirmationRequired && !confirm) {
          confirmAndExecute(res.message || 'Booklets are already printed. Do you want to reprint the same?', () => handleBooklet(true))
          return
        }
        message = res.message || 'Booklet printed.'
      }
      if (perms.canGetBooklet) {
        const { blob, filename } = await dlBookletMut.mutateAsync(buildRequest())
        downloadFile(blob, filename, 'Booklet.pdf')
      }
      if (message) showSuccess('Booklet Ready', message)
    } catch (err: any) {
      showFailure(printBookletAllowed ? 'Could Not Print Booklet' : 'Download Failed', extractApiErrorMessage(err, 'Failed to print booklet.'))
    }
  }

  // 4. Attendance, Cover Letter and Consolidated Mark Sheet
  const registers = [
    { name: 'Attendance', icon: 'lni-users', allowed: perms.canGetAttendanceSheet, mutation: dlAttendanceMut, file: 'AttendanceSheet.pdf' },
    { name: 'Cover Letter', icon: 'lni-envelope', allowed: perms.canGetCoverLetter, mutation: dlCoverMut, file: 'CoverLetter.pdf' },
    { name: 'Consolidated Mark Sheet', icon: 'lni-list', allowed: perms.canGetConsolidatedMarkSheet, mutation: dlMarkSheetMut, file: 'ConsolidatedMarkSheet.pdf' },
  ]
  const handleRegister = async ({ name, allowed, mutation, file }: typeof registers[number]) => {
    if (!isFormValid || !allowed) return
    try {
      const { blob, filename } = await mutation.mutateAsync(buildRequest())
      downloadFile(blob, filename, file)
    } catch (err: any) {
      showFailure('Download Failed', extractApiErrorMessage(err, `Failed to download ${name.toLowerCase()}.`))
    }
  }

  const isWorking = [
    printPracticalMut, dlPracticalPdfMut, dlPracticalWordMut, delPracticalMut,
    printBookletMut, dlBookletMut, dlAttendanceMut, dlCoverMut, dlMarkSheetMut,
  ].some(m => m.isPending)

  const startedHint = 'The exam has already started.'
  const qpHint = printQp || perms.canGet
    ? undefined
    : perms.canPrint ? startedHint : 'You do not have permission to print question papers.'
  const bookletHint = printBookletAllowed || perms.canGetBooklet
    ? undefined
    : perms.canPrintBooklet ? 'Booklets can only be printed for the current intake.' : 'You do not have permission to print booklets.'

  return (
    <div className="page active">
      <div className="pg-hdr flex justify-between items-end">
        <div>
          <h1 className="pg-title">University Exam Practical QP Print</h1>
          <p className="pg-sub">Print and download the practical exam materials for Practical and Combined units with a scheduled University Exam.</p>
        </div>
        <PageHelpButton />
      </div>

      <div className="card mb-5">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-5">
          <div className="fg mb-0">
            <label className="lbl">Academic Intake <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={intakesLoading ? 'Loading…' : intakeOptions.length === 0 ? 'No current intake' : '— Select Intake —'}
              value={selectedIntakeGuid}
              onChange={handleIntakeChange}
              disabled={intakesLoading || intakeOptions.length === 0 || isWorking}
              options={intakeOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Programme <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={noScheduledExams ? 'No scheduled exams' : '— Select Programme —'}
              value={selectedProgramGuid}
              onChange={handleProgramChange}
              disabled={!units?.length || isWorking}
              options={programOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Semester <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={noScheduledExams ? 'No scheduled exams' : '— Select Semester —'}
              value={selectedSemesterGuid}
              onChange={handleSemesterChange}
              disabled={!selectedProgramGuid || isWorking}
              options={semesterOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Course Unit <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={!perms.canGet ? 'No view permission' : unitsLoading && !units ? 'Loading…' : noScheduledExams ? 'No scheduled exams' : '— Select Course Unit —'}
              value={selectedCourseUnitGuid}
              onChange={handleCourseUnitChange}
              disabled={!units?.length || isWorking}
              options={courseUnitOptions}
            />
          </div>
        </div>

        {(intakesError || unitsError) && (
          <div className="mx-5 mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2" role="alert">
            <i className="lni lni-warning text-base text-red-500 shrink-0" />
            <span>{intakesError ? 'Could not load academic intakes.' : extractApiErrorMessage(unitsErrorObj, 'Failed to load scheduled exams.')}</span>
          </div>
        )}

        <div className="p-5 pt-0 mt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Question Paper Card */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-slate-50 px-5 py-4 border-b border-gray-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                <i className="lni lni-layout"></i>
              </div>
              <div>
                <h3 className="font-semibold text-gray-800 text-sm m-0">Practical QP Materials</h3>
                <p className="text-xs text-gray-500 m-0">Generate & download practical QP</p>
              </div>
            </div>
            <div className="p-5 grid grid-cols-2 sm:grid-cols-2 gap-3">
              {([
                { format: 'pdf', print: 'QP Print', download: 'QP PDF', icon: 'lni-printer text-primary', bg: 'bg-blue-50 border-blue-100' },
                { format: 'word', print: 'QP Print in MS Word', download: 'QP Word', icon: 'lni-wordpress text-blue-500', bg: 'bg-slate-50 border-slate-200' },
              ] as const).map(b => (
                <button
                  key={b.format}
                  className={`${TILE} ${b.bg}`}
                  onClick={() => handlePrintQP(b.format)}
                  disabled={!isFormValid || !(printQp || perms.canGet) || isWorking}
                  title={qpHint}
                >
                  <i className={`lni ${b.icon} text-3xl`}></i>
                  {!printQp && perms.canGet ? b.download : b.print}
                </button>
              ))}

              {perms.canDelete && (
                <button 
                  className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-red-500 hover:text-red-600 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-red-50 border-red-100"
                  onClick={() => handleDeleteQP()}
                  disabled={!isFormValid || examStarted || isWorking}
                  title={examStarted ? startedHint : undefined}
                >
                  <i className="lni lni-trash-can text-3xl text-red-600"></i>
                  QP Delete
                </button>
              )}
            </div>
          </div>

          {/* Booklet Card */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-slate-50 px-5 py-4 border-b border-gray-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                <i className="lni lni-book"></i>
              </div>
              <div>
                <h3 className="font-semibold text-gray-800 text-sm m-0">Booklet & Registers</h3>
                <p className="text-xs text-gray-500 m-0">Print the booklet before downloading the registers</p>
              </div>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3">
              <button
                className={`${TILE} bg-sky-50 border-sky-100`}
                onClick={() => handleBooklet()}
                disabled={!isFormValid || !(printBookletAllowed || perms.canGetBooklet) || isWorking}
                title={bookletHint}
              >
                <i className="lni lni-printer text-3xl text-primary"></i>
                {!printBookletAllowed && perms.canGetBooklet ? 'Booklet PDF' : 'Booklet'}
              </button>
              {registers.map(r => (
                <button
                  key={r.name}
                  className={`${TILE} bg-slate-50 border-slate-200`}
                  onClick={() => handleRegister(r)}
                  disabled={!isFormValid || !r.allowed || isWorking}
                  title={r.allowed ? undefined : `You do not have permission to download the ${r.name.toLowerCase()}.`}
                >
                  <i className={`lni ${r.icon} text-3xl text-primary`}></i>
                  {r.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Confirm Modal */}
      {showConfirmModal && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-warning"></i></div>
            <div className="perm-delete-title">Confirmation Required</div>
            <div className="perm-delete-sub">{confirmMessage}</div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setShowConfirmModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={executeConfirm}>Continue</button>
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
