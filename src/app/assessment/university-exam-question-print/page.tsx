'use client'

import { useEffect, useMemo, useState } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useUePrintPermissions } from '@/hooks/assessment/useUePrintPermissions'
import {
  useDownloadUeBookletPdf,
  useDownloadUeQuestionTheoryWord,
  usePrintUeBooklet,
  usePrintUeQuestionTheory,
  useUeQuestionPrintScheduledUnits,
  useDownloadUeQuestionTheoryPdf,
  useDeleteUeQuestionTheory,
  useDownloadUeQuestionTheoryAnswerKey,
  useDownloadUePracticalAnswerKey,
  useDownloadUeBookletAttendance,
  useDownloadUeBookletCover,
  useDownloadUeConsolidatedMarkSheet,
} from '@/hooks/assessment/useUeMaterialPrint'
import {
  usePrintUeQuestionPractical,
  useDownloadUeQuestionPracticalPdf,
  useDownloadUeQuestionPracticalWord,
  useDeleteUeQuestionPractical,
} from '@/hooks/assessment/useUePracticalPrint'
import { hasUeExamEnded, hasUeExamStarted } from '@/lib/api/assessment/ueMaterialPrint'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { PageHelpButton } from '@/components/HelpPanel'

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
    } else if (trimmed.toLowerCase() === 'schedulenotset') {
      outcome = 'ExamRuleNotSet'
    } else {
      outcome = OUTCOME_NAMES.find(n => n.toLowerCase() === trimmed.toLowerCase()) ?? null
    }
  }

  const message = (typeof result?.message === 'string' && result.message)
    || (typeof result?.data?.message === 'string' && result.data.message)
    || ''

  return { outcome, message }
}

export default function UniversityExamTheoryQpPrintPage() {
  const perms = useUePrintPermissions('uetheoryqpprint')
  // The Practical calls are gated by the backend on these pages' permissions.
  const practicalPerms = useUePrintPermissions('uepracticalqpprint', '/assessment/university-exam-practical-qp-print')
  const materialPerms = useUePrintPermissions('uematerialprint', '/assessment/university-exam-material-print')
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle: string } | null>(null)
  const [pickedIntakeGuid, setPickedIntakeGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  // Theory/Practical choice for the question paper. Reset to Theory whenever
  // the unit changes.
  const [qpType, setQpType] = useState<'theory' | 'practical'>('theory')
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void } | null>(null)
  const [activeAction, setActiveAction] = useState<string | null>(null)

  const showSuccess = (title: string, subtitle: string) => setSuccessPopup({ title, subtitle })
  const showFailure = (title: string, subtitle: string) => setFailurePopup({ title, subtitle })

  // Buttons open and close with the exam's start and end while the page is open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // Intake: only the current one (selected by default) and the one before it.
  // No current intake leaves the dropdown empty.
  const { data: intakes, isLoading: intakeLoading, isError: intakesError } = useIntakesDropdown()
  const currentIntake = (intakes ?? []).find(i => i.currentIntake) ?? null
  const previousIntake = currentIntake
    ? (intakes ?? []).filter(i => i.intakeCode < currentIntake.intakeCode).sort((a, b) => b.intakeCode - a.intakeCode)[0]
    : undefined
  const intakeOptions = [currentIntake, previousIntake].flatMap(i => i ? [{
    value: i.intakeGuid,
    label: `${i.description || i.intakeCode}${i.currentIntake ? ' (Current)' : ''}`,
  }] : [])
  const intakeGuid = pickedIntakeGuid || currentIntake?.intakeGuid || ''

  // One list of scheduled units fills the three dropdowns below.
  const { data: units, isFetching: unitsLoading, isError: unitsError, error: unitsErrorObj } = useUeQuestionPrintScheduledUnits(intakeGuid, perms.canGet)
  const noScheduledExams = !!units && units.length === 0 && !unitsLoading

  const programOptions = useMemo(
    () => [...new Map((units ?? []).map(u => [u.programGuid, { value: u.programGuid, label: u.programName }])).values()]
      .sort((a, b) => a.label.localeCompare(b.label)),
    [units],
  )
  const programUnits = useMemo(() => (units ?? []).filter(u => u.programGuid === programGuid), [units, programGuid])
  const semesterOptions = useMemo(
    () => [...new Map(programUnits.map(u => [u.semesterGuid, { value: u.semesterGuid, label: u.semesterName }])).values()],
    [programUnits],
  )
  // Every unit once until a programme is chosen, then that programme's (and semester's).
  const courseUnitOptions = useMemo(() => {
    const rows = programGuid ? programUnits.filter(u => !semesterGuid || u.semesterGuid === semesterGuid) : units ?? []
    return [...new Map(rows.map(u => [u.courseUnitGuid, { value: u.courseUnitGuid, label: `${u.unitCode} - ${u.unitName}` }])).values()]
  }, [units, programUnits, programGuid, semesterGuid])
  const unitProgramCount = courseUnitGuid
    ? new Set((units ?? []).filter(u => u.courseUnitGuid === courseUnitGuid).map(u => u.programGuid)).size
    : 0

  const selectedUnit = programUnits.find(u => u.semesterGuid === semesterGuid && u.courseUnitGuid === courseUnitGuid) ?? null
  const formComplete = Boolean(intakeGuid && selectedUnit)

  // What the user may do with the Practical paper; without any of it the
  // Practical radio is disabled.
  const practicalAccess = {
    canGet: practicalPerms.canGet || materialPerms.canGet,
    canPrint: practicalPerms.canPrint || materialPerms.canPrint,
    canDelete: practicalPerms.canDelete || materialPerms.canDelete,
    canGetAnswerKey: practicalPerms.canGetAnswerKey,
  }
  const canUsePractical = Object.values(practicalAccess).some(Boolean)

  // A radio per scheduled part. The choice only affects the question paper
  // (print, Word, PDF, delete) and the answer key; booklet, attendance, cover
  // letter and mark sheet are the same for both.
  const paperTypes: ('theory' | 'practical')[] = [
    ...(selectedUnit?.theory ? ['theory' as const] : []),
    ...(selectedUnit?.practical ? ['practical' as const] : []),
  ]
  const paperType = paperTypes.includes(qpType) ? qpType : paperTypes[0] ?? 'theory'
  const isPracticalQp = paperType === 'practical'
  const selectedPart = selectedUnit?.[paperType] ?? null
  const examStarted = !!selectedPart && hasUeExamStarted(selectedPart, now)
  const examEnded = !!selectedPart && hasUeExamEnded(selectedPart, now)

  // Printing and deleting stop when the exam starts; downloading an already
  // printed paper stays allowed.
  const qpPerms = isPracticalQp ? practicalAccess : perms
  const printQp = qpPerms.canPrint && !examStarted

  // Strict Section 2 permission checks (assessment.uetheoryqpprint.*):
  const canUseBookletAction = perms.canPrintBooklet || perms.canGetBooklet
  const canUseQpAction = printQp || qpPerms.canGet
  const hasAnyPrintPermission =
    perms.canGet ||
    perms.canPrint ||
    perms.canDelete ||
    perms.canGetAnswerKey ||
    perms.canPrintBooklet ||
    perms.canGetBooklet ||
    perms.canGetAttendanceSheet ||
    perms.canGetCoverLetter ||
    perms.canGetConsolidatedMarkSheet

  const canPrintBooklet = formComplete && canUseBookletAction
  const canPrintQuestionPaperWord = formComplete && canUseQpAction
  const canPrintQuestionPaperPdf = formComplete && canUseQpAction
  const canDeleteQuestionPaper = formComplete && qpPerms.canDelete && !examStarted
  const canGetAnswerKey = formComplete && qpPerms.canGetAnswerKey && examEnded
  const canGetAttendance = formComplete && perms.canGetAttendanceSheet
  const canGetCoverLetter = formComplete && perms.canGetCoverLetter
  const canGetConsolidated = formComplete && perms.canGetConsolidatedMarkSheet

  // Hook instances
  const printBooklet = usePrintUeBooklet()
  const downloadBooklet = useDownloadUeBookletPdf()
  const downloadAttendance = useDownloadUeBookletAttendance()
  const downloadCover = useDownloadUeBookletCover()
  const downloadConsolidated = useDownloadUeConsolidatedMarkSheet()

  const printTheory = usePrintUeQuestionTheory()
  const downloadTheoryWord = useDownloadUeQuestionTheoryWord()
  const downloadTheoryPdf = useDownloadUeQuestionTheoryPdf()
  const deleteTheory = useDeleteUeQuestionTheory()
  const downloadTheoryAnswerKey = useDownloadUeQuestionTheoryAnswerKey()

  const printPractical = usePrintUeQuestionPractical()
  const downloadPracticalWord = useDownloadUeQuestionPracticalWord()
  const downloadPracticalPdf = useDownloadUeQuestionPracticalPdf()
  const deletePractical = useDeleteUeQuestionPractical()
  const downloadPracticalAnswerKey = useDownloadUePracticalAnswerKey()

  // The question-paper calls for the chosen paper type — same params and
  // the same confirm-then-reprint flow for both.
  const qpPrint = isPracticalQp ? printPractical : printTheory
  const qpWord = isPracticalQp ? downloadPracticalWord : downloadTheoryWord
  const qpPdf = isPracticalQp ? downloadPracticalPdf : downloadTheoryPdf
  const qpDelete = isPracticalQp ? deletePractical : deleteTheory
  const qpAnswerKey = isPracticalQp ? downloadPracticalAnswerKey : downloadTheoryAnswerKey
  const qpLabel = isPracticalQp ? 'Practical' : 'Theory'

  const isWorking = activeAction !== null ||
    printBooklet.isPending || downloadBooklet.isPending ||
    downloadAttendance.isPending || downloadCover.isPending || downloadConsolidated.isPending ||
    printTheory.isPending || downloadTheoryWord.isPending || downloadTheoryPdf.isPending ||
    deleteTheory.isPending || downloadTheoryAnswerKey.isPending ||
    printPractical.isPending || downloadPracticalWord.isPending || downloadPracticalPdf.isPending ||
    deletePractical.isPending || downloadPracticalAnswerKey.isPending

  const request = (confirm = false) => ({
    programGuid,
    semesterGuid,
    courseUnitGuid,
    intakeGuid,
    confirm,
  })

  // Clears the programme, semester and unit; the intake stays.
  const clearSelection = () => {
    setProgramGuid('')
    setSemesterGuid('')
    setCourseUnitGuid('')
    setQpType('theory')
    setFailurePopup(null)
  }

  const handleIntakeChange = (guid: string) => {
    setPickedIntakeGuid(guid)
    clearSelection()
  }

  const handleProgramChange = (guid: string) => {
    // A unit that is also under the new programme stays, with the semester
    // it has there.
    const sameUnit = courseUnitGuid
      ? units?.find(u => u.programGuid === guid && u.courseUnitGuid === courseUnitGuid)
      : undefined
    clearSelection()
    setProgramGuid(guid)
    if (sameUnit) {
      setSemesterGuid(sameUnit.semesterGuid)
      setCourseUnitGuid(sameUnit.courseUnitGuid)
    }
  }

  const handleCourseUnitChange = (guid: string) => {
    setCourseUnitGuid(guid)
    setQpType('theory')
    setFailurePopup(null)
    // Picked before the programme or semester: fill them from its first row.
    const row = guid && !(programGuid && semesterGuid)
      ? (programGuid ? programUnits : units ?? []).find(u => u.courseUnitGuid === guid)
      : undefined
    if (row) {
      setProgramGuid(row.programGuid)
      setSemesterGuid(row.semesterGuid)
    }
  }

  const download = (blob: Blob, filename: string | null, fallback: string) => {
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename || fallback
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  }

  // 1. Booklet Print / PDF
  const handleBookletPrint = async (confirm = false) => {
    if (!canPrintBooklet || isWorking) return
    setFailurePopup(null)
    setActiveAction('booklet')
    try {
      if (!perms.canPrintBooklet) {
        const file = await downloadBooklet.mutateAsync(request())
        download(file.blob, file.filename, 'Booklet.pdf')
        showSuccess('Booklet Ready', 'Booklet downloaded successfully.')
        return
      }
      const result = await printBooklet.mutateAsync(request(confirm))
      if (result.confirmationRequired && !confirm) {
        setActiveAction(null)
        setConfirmation({
          message: result.message || 'Booklets are already printed. Do you want to reprint the same?',
          action: () => handleBookletPrint(true),
        })
        return
      }
      if (perms.canGetBooklet) {
        const file = await downloadBooklet.mutateAsync(request())
        download(file.blob, file.filename, 'Booklet.pdf')
      }
      showSuccess(
        'Booklet Ready',
        result.message || (
          result.wasReprint
            ? 'Booklet reprinted successfully.'
            : perms.canGetBooklet
              ? 'Booklet downloaded successfully.'
              : 'Booklet printed successfully.'
        )
      )
    } catch (error: any) {
      showFailure('Could Not Print Booklet', extractApiErrorMessage(error, 'Failed to print booklet.'))
    } finally {
      setActiveAction(null)
    }
  }

  // 2. Question Paper Print / Download (Word or PDF — Theory, or Practical for a Combined unit)
  const handleQuestionPaperPrint = async (format: 'word' | 'pdf', confirm = false) => {
    const allowed = format === 'word' ? canPrintQuestionPaperWord : canPrintQuestionPaperPdf
    if (!allowed || isWorking) return
    setFailurePopup(null)
    setActiveAction(format === 'word' ? 'qp-word' : 'qp-pdf')
    const fallbackName = `${qpLabel}QuestionPaper`
    try {
      if (!printQp) {
        if (format === 'pdf') {
          const file = await qpPdf.mutateAsync(request())
          download(file.blob, file.filename, `${fallbackName}.pdf`)
        } else {
          const file = await qpWord.mutateAsync(request())
          download(file.blob, file.filename, `${fallbackName}.doc`)
        }
        showSuccess('Question Paper Ready', 'Question paper downloaded successfully.')
        return
      }

      const result = await qpPrint.mutateAsync(request(confirm))
      const { outcome, message } = parseOutcome(result)

      if (outcome === 'ConfirmationRequired') {
        setActiveAction(null)
        setConfirmation({
          message: message || 'Questions are already printed. Do you want to reprint the same?',
          action: () => handleQuestionPaperPrint(format, true),
        })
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
      if (outcome === 'Printed' || outcome === 'Reprinted') {
        if (qpPerms.canGet) {
          if (format === 'pdf') {
            const file = await qpPdf.mutateAsync(request())
            download(file.blob, file.filename, `${fallbackName}.pdf`)
          } else {
            const file = await qpWord.mutateAsync(request())
            download(file.blob, file.filename, `${fallbackName}.doc`)
          }
        }
        showSuccess(
          'Question Paper Ready',
          message || (
            outcome === 'Reprinted'
              ? 'Question paper reprinted successfully.'
              : qpPerms.canGet
                ? 'Question paper downloaded successfully.'
                : 'Question paper printed successfully.'
          )
        )
        return
      }

      // Fallback when 200 OK completes without an explicit blocking outcome
      if (qpPerms.canGet) {
        if (format === 'pdf') {
          const file = await qpPdf.mutateAsync(request())
          download(file.blob, file.filename, `${fallbackName}.pdf`)
        } else {
          const file = await qpWord.mutateAsync(request())
          download(file.blob, file.filename, `${fallbackName}.doc`)
        }
      }
      showSuccess('Question Paper Ready', message || (qpPerms.canGet ? 'Question paper downloaded successfully.' : 'Question paper printed successfully.'))
    } catch (error: any) {
      showFailure('Could Not Print Question Paper', extractApiErrorMessage(error, 'Failed to print question paper.'))
    } finally {
      setActiveAction(null)
    }
  }

  // 3. Delete Question Paper (Theory, or Practical for a Combined unit)
  const handleQuestionPaperDelete = async (confirm = false) => {
    if (!canDeleteQuestionPaper || isWorking) return
    setFailurePopup(null)
    setActiveAction('qp-delete')
    try {
      const res = await qpDelete.mutateAsync(request(confirm))

      if (res.data === false && !confirm) {
        setActiveAction(null)
        setConfirmation({
          message: res.message || 'You are about to delete the QP set. Do you want to continue?',
          action: () => handleQuestionPaperDelete(true),
        })
        return
      }
      if (res.data === true || confirm) {
        showSuccess('Question Paper Deleted', res.message || 'Question paper deleted successfully.')
      }
    } catch (error: any) {
      showFailure('Could Not Delete Question Paper', extractApiErrorMessage(error, 'Could not delete question paper.'))
    } finally {
      setActiveAction(null)
    }
  }

  // 4. Download Answer Key
  const handleAnswerKeyDownload = async () => {
    if (!canGetAnswerKey || isWorking) return
    setFailurePopup(null)
    setActiveAction('answer-key')
    try {
      const file = await qpAnswerKey.mutateAsync(request())
      download(file.blob, file.filename, isPracticalQp ? 'PracticalAnswerKey.pdf' : 'AnswerKey.pdf')
      showSuccess('Answer Key Downloaded', `${qpLabel} answer key downloaded successfully.`)
    } catch (error: any) {
      showFailure('Download Failed', extractApiErrorMessage(error, `Failed to download ${qpLabel.toLowerCase()} answer key.`))
    } finally {
      setActiveAction(null)
    }
  }

  // 5. Download Attendance Sheet
  const handleAttendanceDownload = async () => {
    if (!canGetAttendance || isWorking) return
    setFailurePopup(null)
    setActiveAction('attendance')
    try {
      const file = await downloadAttendance.mutateAsync(request())
      download(file.blob, file.filename, 'AttendanceSheet.pdf')
      showSuccess('Attendance Sheet Downloaded', 'Attendance sheet downloaded successfully.')
    } catch (error: any) {
      showFailure('Download Failed', extractApiErrorMessage(error, 'Failed to download attendance sheet.'))
    } finally {
      setActiveAction(null)
    }
  }

  // 6. Download Cover Letter
  const handleCoverLetterDownload = async () => {
    if (!canGetCoverLetter || isWorking) return
    setFailurePopup(null)
    setActiveAction('cover')
    try {
      const file = await downloadCover.mutateAsync(request())
      download(file.blob, file.filename, 'CoverLetter.pdf')
      showSuccess('Cover Letter Downloaded', 'Cover letter downloaded successfully.')
    } catch (error: any) {
      showFailure('Download Failed', extractApiErrorMessage(error, 'Failed to download cover letter.'))
    } finally {
      setActiveAction(null)
    }
  }

  // 7. Download Consolidated Mark Sheet
  const handleConsolidatedMarkSheetDownload = async () => {
    if (!canGetConsolidated || isWorking) return
    setFailurePopup(null)
    setActiveAction('consolidated')
    try {
      const file = await downloadConsolidated.mutateAsync(request())
      download(file.blob, file.filename, 'ConsolidatedMarkSheet.pdf')
      showSuccess('Consolidated Mark Sheet Downloaded', 'Consolidated mark sheet downloaded successfully.')
    } catch (error: any) {
      showFailure('Download Failed', extractApiErrorMessage(error, 'Failed to download consolidated mark sheet.'))
    } finally {
      setActiveAction(null)
    }
  }

  // Tooltips & Hints
  const formHint = !formComplete ? 'Select Academic Intake, Programme, Semester and Course Unit first.' : ''
  const bookletHint = formHint || (!canUseBookletAction ? 'You do not have permission to print or download booklets.' : '')
  const startedHint = 'The exam has already started. Printing is no longer allowed.'
  const qpPdfHint = formHint || (!canUseQpAction ? qpPerms.canPrint ? startedHint : 'You do not have permission to print or download question papers.' : '')
  const qpWordHint = formHint || (!canUseQpAction ? qpPerms.canPrint ? startedHint : 'You do not have permission to download question papers in Word.' : '')
  const qpDeleteHint = formHint || (!qpPerms.canDelete ? 'You do not have permission to delete question papers.' : '')
    || (examStarted ? 'The exam has already started. Deleting is no longer allowed.' : '')
  const answerKeyHint = formHint
    || (!qpPerms.canGetAnswerKey ? 'You do not have permission to download answer key.' : '')
    || (!examEnded ? 'Available once the exam has ended.' : '')
    || (isPracticalQp ? 'Practical answer key — available once the practical question paper has been printed.' : '')
  const attendanceHint = formHint || (!perms.canGetAttendanceSheet ? 'You do not have permission to download attendance sheet.' : '')
  const coverLetterHint = formHint || (!perms.canGetCoverLetter ? 'You do not have permission to download cover letter.' : '')
  const consolidatedHint = formHint || (!perms.canGetConsolidatedMarkSheet ? 'You do not have permission to download consolidated mark sheet.' : '')

  return (
    <div className="page active">
      <div className="pg-hdr flex justify-between items-end">
        <div>
          <h1 className="pg-title">University Exam Theory QP Print</h1>
          <p className="pg-sub">Generate and download university exam booklets, question papers, answer keys, attendance sheets, and cover letters.</p>
        </div>
        <PageHelpButton />
      </div>

      <div className="card mb-5">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-5">
          <div className="fg mb-0">
            <label className="lbl">Academic Intake <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={intakeLoading ? 'Loading…' : intakeOptions.length === 0 ? 'No current intake' : '— Select Intake —'}
              value={intakeGuid}
              onChange={handleIntakeChange}
              disabled={intakeLoading || intakeOptions.length === 0 || isWorking}
              options={intakeOptions}
            />
            {!intakeLoading && intakeOptions.length === 0 && (
              <p className="text-clr-red text-xs mt-1">
                {intakesError
                  ? 'Could not load academic intakes. Please reload and try again.'
                  : 'No current academic intake is set. Mark one as current in Intake Master.'}
              </p>
            )}
          </div>
          <div className="fg mb-0">
            <label className="lbl">Programme <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={noScheduledExams ? 'No scheduled exams' : '— Select Programme —'}
              value={programGuid}
              onChange={handleProgramChange}
              disabled={!units?.length || isWorking}
              options={programOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Semester <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={noScheduledExams ? 'No scheduled exams' : '— Select Semester —'}
              value={semesterGuid}
              onChange={guid => {
                setSemesterGuid(guid)
                setCourseUnitGuid('')
                setQpType('theory')
                setFailurePopup(null)
              }}
              disabled={!programGuid || isWorking}
              options={semesterOptions}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Course Unit <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={!perms.canGet ? 'No view permission' : unitsLoading && !units ? 'Loading…' : noScheduledExams ? 'No scheduled exams' : '— Select Course Unit —'}
              value={courseUnitGuid}
              onChange={handleCourseUnitChange}
              disabled={!units?.length || isWorking}
              options={courseUnitOptions}
            />
          </div>
        </div>

        {unitsError && (
          <div className="mx-5 mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2" role="alert">
            <i className="lni lni-warning text-base text-red-500 shrink-0" />
            <span>{extractApiErrorMessage(unitsErrorObj, 'Failed to load scheduled exams.')}</span>
          </div>
        )}

        {(programGuid || courseUnitGuid) && (
          <div className="px-5 pb-4 -mt-1 flex flex-wrap items-center gap-3">
            {unitProgramCount > 1 && (
              <span className="text-xs font-medium text-b600">This unit is under {unitProgramCount} programs</span>
            )}
            <button type="button" className="btn btn-neu btn-sm" onClick={clearSelection} disabled={isWorking}>
              <i className="lni lni-close" /> Clear Selection
            </button>
          </div>
        )}

        {/* One radio per scheduled part: which paper the QP buttons and answer key use. */}
        {paperTypes.length > 0 && (
          <div className="px-5 pb-1 -mt-1 flex flex-wrap items-center gap-x-5 gap-y-2" role="radiogroup" aria-label="Question paper type">
            <span className="lbl mb-0">Paper type <span className="text-red-500">*</span></span>
            {paperTypes.map(type => {
              const noAccess = type === 'practical' && !canUsePractical
              return (
                <label
                  key={type}
                  className={`flex items-center gap-2 text-sm font-medium text-slate-700 ${noAccess ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                  title={noAccess ? 'You do not have permission for the Practical question paper.' : undefined}
                >
                  <input
                    type="radio"
                    name="qpTypeRadio"
                    value={type}
                    checked={paperType === type}
                    onChange={() => { setQpType(type); setFailurePopup(null) }}
                    disabled={isWorking || noAccess}
                  />
                  {type === 'theory' ? 'Theory' : 'Practical'}
                </label>
              )
            })}
          </div>
        )}

        {formComplete && !hasAnyPrintPermission && (
          <div className="mx-5 mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-sm flex items-center gap-2.5">
            <i className="lni lni-warning text-base text-amber-600 flex-shrink-0" />
            <span className="font-medium">You do not have permission to print or download university exam materials.</span>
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
                <h3 className="font-semibold text-gray-800 text-sm m-0">Question Paper Materials</h3>
                <p className="text-xs text-gray-500 m-0">
                  {isPracticalQp ? 'Generate & download practical QP · one page per student' : 'Generate & download theory QP'}
                </p>
              </div>
            </div>
            <div className="p-5 grid grid-cols-2 sm:grid-cols-2 gap-3">
              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-primary hover:text-primary hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-blue-50 border-blue-100"
                onClick={() => handleQuestionPaperPrint('pdf')}
                disabled={!canPrintQuestionPaperPdf || isWorking}
                title={qpPdfHint}
              >
                <i className={`lni ${activeAction === 'qp-pdf' ? 'lni-spinner lni-is-spinning' : 'lni-printer'} text-3xl text-red-500`}></i>
                {activeAction === 'qp-pdf' ? 'Printing...' : !printQp && qpPerms.canGet ? 'QP PDF' : 'QP Print (PDF)'}
              </button>

              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-primary hover:text-primary hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-slate-50 border-slate-200"
                onClick={() => handleQuestionPaperPrint('word')}
                disabled={!canPrintQuestionPaperWord || isWorking}
                title={qpWordHint}
              >
                <i className={`lni ${activeAction === 'qp-word' ? 'lni-spinner lni-is-spinning' : 'lni-wordpress'} text-3xl text-blue-500`}></i>
                {activeAction === 'qp-word' ? 'Downloading...' : !printQp && qpPerms.canGet ? 'QP Word' : 'QP Print in MS Word'}
              </button>

              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-primary hover:text-primary hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-sky-50 border-sky-100"
                onClick={handleAnswerKeyDownload}
                disabled={!canGetAnswerKey || isWorking}
                title={answerKeyHint}
              >
                <i className={`lni ${activeAction === 'answer-key' ? 'lni-spinner lni-is-spinning' : 'lni-key'} text-3xl text-amber-500`}></i>
                {activeAction === 'answer-key' ? 'Downloading...' : 'Answer Key'}
              </button>

              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-red-500 hover:text-red-600 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-red-50 border-red-100"
                onClick={() => handleQuestionPaperDelete()}
                disabled={!canDeleteQuestionPaper || isWorking}
                title={qpDeleteHint}
              >
                <i className={`lni ${activeAction === 'qp-delete' ? 'lni-spinner lni-is-spinning' : 'lni-trash-can'} text-3xl text-red-600`}></i>
                {activeAction === 'qp-delete' ? 'Deleting...' : 'Delete QP'}
              </button>
            </div>
          </div>

          {/* Booklet Card */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-slate-50 px-5 py-4 border-b border-gray-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center">
                <i className="lni lni-book"></i>
              </div>
              <div>
                <h3 className="font-semibold text-gray-800 text-sm m-0">Booklet &amp; Registers</h3>
                <p className="text-xs text-gray-500 m-0">Generate &amp; download booklets and exam registers</p>
              </div>
            </div>
            <div className="p-5 grid grid-cols-2 sm:grid-cols-2 gap-3">
              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-indigo-500 hover:text-indigo-600 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-white"
                onClick={() => handleBookletPrint()}
                disabled={!canPrintBooklet || isWorking}
                title={bookletHint}
              >
                <i className={`lni ${activeAction === 'booklet' ? 'lni-spinner lni-is-spinning' : 'lni-printer'} text-3xl text-indigo-500`}></i>
                {activeAction === 'booklet' ? 'Printing...' : !perms.canPrintBooklet && perms.canGetBooklet ? 'Booklet PDF' : 'Print Booklet'}
              </button>

              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-indigo-500 hover:text-indigo-600 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-gray-50 border-gray-200"
                onClick={handleAttendanceDownload}
                disabled={!canGetAttendance || isWorking}
                title={attendanceHint}
              >
                <i className={`lni ${activeAction === 'attendance' ? 'lni-spinner lni-is-spinning' : 'lni-users'} text-3xl text-green-600`}></i>
                {activeAction === 'attendance' ? 'Downloading...' : 'Attendance Sheet'}
              </button>

              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-indigo-500 hover:text-indigo-600 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-emerald-50 border-emerald-100"
                onClick={handleCoverLetterDownload}
                disabled={!canGetCoverLetter || isWorking}
                title={coverLetterHint}
              >
                <i className={`lni ${activeAction === 'cover' ? 'lni-spinner lni-is-spinning' : 'lni-envelope'} text-3xl text-orange-500`}></i>
                {activeAction === 'cover' ? 'Downloading...' : 'Cover Letter'}
              </button>

              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-indigo-500 hover:text-indigo-600 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-orange-50 border-orange-100"
                onClick={handleConsolidatedMarkSheetDownload}
                disabled={!canGetConsolidated || isWorking}
                title={consolidatedHint}
              >
                <i className={`lni ${activeAction === 'consolidated' ? 'lni-spinner lni-is-spinning' : 'lni-list'} text-3xl text-purple-600`}></i>
                {activeAction === 'consolidated' ? 'Downloading...' : 'Consolidated Mark Sheet'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {confirmation && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={event => event.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-warning" /></div>
            <div className="perm-delete-title">Confirmation Required</div>
            <div className="perm-delete-sub">{confirmation.message}</div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setConfirmation(null)}>No</button>
              <button className="btn btn-primary" onClick={() => { const action = confirmation.action; setConfirmation(null); action() }}>Yes</button>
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
