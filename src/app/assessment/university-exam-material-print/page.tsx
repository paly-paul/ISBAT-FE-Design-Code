'use client'

import { useEffect, useMemo, useState } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useUePrintPermissions } from '@/hooks/assessment/useUePrintPermissions'
import {
  useDeleteUeQuestionTheory,
  useDownloadUeBookletAttendance,
  useDownloadUeBookletCover,
  useDownloadUeBookletPdf,
  useDownloadUeConsolidatedMarkSheet,
  useDownloadUePracticalAnswerKey,
  useDownloadUeQuestionTheoryAnswerKey,
  useDownloadUeQuestionTheoryPdf,
  useDownloadUeQuestionTheoryWord,
  usePrintUeBooklet,
  usePrintUeQuestionTheory,
  useUeMaterialPrintScheduledUnits,
} from '@/hooks/assessment/useUeMaterialPrint'
import {
  useDeleteUeQuestionPractical,
  useDownloadUeQuestionPracticalPdf,
  useDownloadUeQuestionPracticalWord,
  usePrintUeQuestionPractical,
} from '@/hooks/assessment/useUePracticalPrint'
import { AuthError } from '@/lib/api/client'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { hasUeExamEnded, hasUeExamStarted, UeMaterialScheduledUnit, UePrintParams } from '@/lib/api/assessment/ueMaterialPrint'
import { PageHelpButton } from '@/components/HelpPanel'

type PaperType = 'Theory' | 'Practical'

const OUTCOME_NAMES = ['Printed', 'Reprinted', 'ExamRuleNotSet', 'QuestionsNotAvailable', 'ConfirmationRequired'] as const
type QpOutcome = typeof OUTCOME_NAMES[number]

// Each course unit once, as dropdown options.
function unitOptions(rows: UeMaterialScheduledUnit[]) {
  return [...new Map(rows.map(u => [u.courseUnitGuid, { value: u.courseUnitGuid, label: `${u.unitCode} - ${u.unitName}` }])).values()]
}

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

export default function UniversityExamMaterialPrintPage() {
  const perms = useUePrintPermissions('uematerialprint')
  // Some buttons are gated by the backend on the other print pages' permissions.
  const theoryPerms = useUePrintPermissions('uetheoryqpprint', '/assessment/university-exam-question-print')
  const practicalPerms = useUePrintPermissions('uepracticalqpprint', '/assessment/university-exam-practical-qp-print')
  const projectPerms = useUePrintPermissions('ueprojectbooklet', '/assessment/university-exam-project-booklet-print')
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle: string } | null>(null)
  const [pickedIntakeGuid, setPickedIntakeGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [pickedType, setPickedType] = useState<PaperType>('Theory')
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void } | null>(null)
  const [activeAction, setActiveAction] = useState<string | null>(null)

  // Buttons open and close with the exam's start and end while the page is open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const showSuccess = (title: string, subtitle: string) => setSuccessPopup({ title, subtitle })
  const showFailure = (title: string, subtitle: string) => setFailurePopup({ title, subtitle })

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
  const intakeGuid = pickedIntakeGuid || currentIntake?.intakeGuid || ''
  const isCurrentIntake = !!currentIntake && intakeGuid === currentIntake.intakeGuid

  // One list of scheduled units fills the three dropdowns below.
  const { data: units, isFetching: unitsLoading, isError: unitsError, error: unitsErrorObj } = useUeMaterialPrintScheduledUnits(intakeGuid, perms.canGet)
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
  // Every unit until a programme is chosen, then that programme's (and semester's).
  const courseUnitOptions = useMemo(
    () => unitOptions(programGuid ? programUnits.filter(u => !semesterGuid || u.semesterGuid === semesterGuid) : units ?? []),
    [units, programUnits, programGuid, semesterGuid],
  )
  const unitProgramCount = courseUnitGuid
    ? new Set((units ?? []).filter(u => u.courseUnitGuid === courseUnitGuid).map(u => u.programGuid)).size
    : 0

  const selectedRow = programUnits.find(u => u.semesterGuid === semesterGuid && u.courseUnitGuid === courseUnitGuid) ?? null
  const paperTypes: PaperType[] = selectedRow
    ? [...(selectedRow.theory ? ['Theory' as const] : []), ...(selectedRow.practical ? ['Practical' as const] : [])]
    : []
  const paperType: PaperType = paperTypes.includes(pickedType) ? pickedType : paperTypes[0] ?? 'Theory'
  const isPractical = paperType === 'Practical'
  const selectedPart = (isPractical ? selectedRow?.practical : selectedRow?.theory) ?? null

  const formComplete = Boolean(intakeGuid && selectedRow)
  const examStarted = !!selectedPart && hasUeExamStarted(selectedPart, now)
  const examEnded = !!selectedPart && hasUeExamEnded(selectedPart, now)

  // The booklet covers all of the unit's exams, so it closes with the last one.
  const unitParts = [selectedRow?.theory, selectedRow?.practical].flatMap(p => p ? [p] : [])
  const allExamsStarted = unitParts.length > 0 && unitParts.every(p => hasUeExamStarted(p, now))

  // Printing stops when the exam starts, and booklets print for the current
  // intake only. Downloading what is already printed stays allowed.
  const printQp = perms.canPrint && !examStarted
  const printBookletAllowed = perms.canPrintBooklet && isCurrentIntake && !allExamsStarted
  const canUseBookletAction = printBookletAllowed || perms.canGetBooklet
  const canUseQpAction = printQp || perms.canGet

  const canDeletePerm = isPractical ? perms.canDelete : theoryPerms.canDelete
  const canAnswerKeyPerm = isPractical ? practicalPerms.canGetAnswerKey : theoryPerms.canGetAnswerKey
  const registerPerms = [theoryPerms, practicalPerms, projectPerms]
  const canAttendancePerm = registerPerms.some(p => p.canGetAttendanceSheet)
  const canCoverLetterPerm = registerPerms.some(p => p.canGetCoverLetter)
  const canMarkSheetPerm = registerPerms.some(p => p.canGetConsolidatedMarkSheet)
  const hasAnyPrintPermission =
    perms.canGet || perms.canPrint || perms.canDelete || perms.canPrintBooklet || perms.canGetBooklet

  const canPrintBooklet = formComplete && canUseBookletAction
  const canPrintQuestionPaper = formComplete && canUseQpAction
  const canDeleteQp = formComplete && canDeletePerm && !examStarted
  const canGetAnswerKey = formComplete && canAnswerKeyPerm && examEnded

  // Mutations
  const printBooklet = usePrintUeBooklet()
  const downloadBooklet = useDownloadUeBookletPdf()
  const downloadAttendance = useDownloadUeBookletAttendance()
  const downloadCover = useDownloadUeBookletCover()
  const downloadMarkSheet = useDownloadUeConsolidatedMarkSheet()
  const printTheory = usePrintUeQuestionTheory()
  const downloadTheoryPdf = useDownloadUeQuestionTheoryPdf()
  const downloadTheoryWord = useDownloadUeQuestionTheoryWord()
  const deleteTheory = useDeleteUeQuestionTheory()
  const downloadTheoryAnswerKey = useDownloadUeQuestionTheoryAnswerKey()
  const printPractical = usePrintUeQuestionPractical()
  const downloadPracticalPdf = useDownloadUeQuestionPracticalPdf()
  const downloadPracticalWord = useDownloadUeQuestionPracticalWord()
  const deletePractical = useDeleteUeQuestionPractical()
  const downloadPracticalAnswerKey = useDownloadUePracticalAnswerKey()

  // The radio changes only these calls.
  const qpPrint = isPractical ? printPractical : printTheory
  const qpPdf = isPractical ? downloadPracticalPdf : downloadTheoryPdf
  const qpWord = isPractical ? downloadPracticalWord : downloadTheoryWord
  const qpDelete = isPractical ? deletePractical : deleteTheory
  const qpAnswerKey = isPractical ? downloadPracticalAnswerKey : downloadTheoryAnswerKey

  const isWorking = activeAction !== null

  const request = (confirm = false): UePrintParams => ({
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
    setPickedType('Theory')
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

  const handleSemesterChange = (guid: string) => {
    setSemesterGuid(guid)
    setCourseUnitGuid('')
    setPickedType('Theory')
    setFailurePopup(null)
  }

  const handleCourseUnitChange = (guid: string) => {
    setCourseUnitGuid(guid)
    setPickedType('Theory')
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

  // Booklet Print / PDF
  const handleBookletPrint = async (confirm = false) => {
    if (!canPrintBooklet || isWorking) return
    setFailurePopup(null)
    setActiveAction('booklet')
    try {
      if (!printBookletAllowed) {
        const file = await downloadBooklet.mutateAsync(request())
        download(file.blob, file.filename, 'Booklet.pdf')
        showSuccess('Booklet Ready', 'Booklet downloaded successfully.')
        return
      }
      const result = await printBooklet.mutateAsync(request(confirm))
      if (result.confirmationRequired && !confirm) {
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

  const downloadQuestionPaper = async (format: 'word' | 'pdf') => {
    const file = await (format === 'pdf' ? qpPdf : qpWord).mutateAsync(request())
    download(file.blob, file.filename, format === 'pdf' ? 'QuestionPaper.pdf' : 'QuestionPaper.doc')
  }

  // QP Print, then download as Word or PDF. Download only when printing isn't
  // permitted or the exam has started.
  const handleQuestionPaperPrint = async (format: 'word' | 'pdf', confirm = false) => {
    if (!canPrintQuestionPaper || isWorking) return
    setFailurePopup(null)
    setActiveAction(`qp-${format}`)
    try {
      if (!printQp) {
        await downloadQuestionPaper(format)
        showSuccess('Question Paper Ready', 'Question paper downloaded successfully.')
        return
      }

      const { outcome, message } = parseOutcome(await qpPrint.mutateAsync(request(confirm)))

      if (outcome === 'ConfirmationRequired') {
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
      if (perms.canGet) await downloadQuestionPaper(format)
      showSuccess(
        'Question Paper Ready',
        message || (
          outcome === 'Reprinted'
            ? 'Question paper reprinted successfully.'
            : perms.canGet
              ? 'Question paper downloaded successfully.'
              : 'Question paper printed successfully.'
        )
      )
    } catch (error: any) {
      showFailure('Could Not Print Question Paper', extractApiErrorMessage(error, 'Failed to print question paper.'))
    } finally {
      setActiveAction(null)
    }
  }

  const handleDeleteQp = async (confirm = false) => {
    if (!canDeleteQp || isWorking) return
    setFailurePopup(null)
    setActiveAction('qp-delete')
    try {
      const res = await qpDelete.mutateAsync(request(confirm))
      if (res.data === false && !confirm) {
        setConfirmation({
          message: res.message || 'You are about to delete the QP set. Do you want to continue?',
          action: () => handleDeleteQp(true),
        })
        return
      }
      if (res.data === true || confirm) {
        showSuccess('Question Paper Deleted', res.message || 'Question paper deleted successfully.')
      }
    } catch (error: any) {
      // Nothing printed yet, so there is nothing to delete.
      if (error instanceof AuthError && (error.status === 404 || error.code === 'not_found')) return
      showFailure('Could Not Delete Question Paper', extractApiErrorMessage(error, 'Could not delete question paper.'))
    } finally {
      setActiveAction(null)
    }
  }

  // Answer key, attendance sheet, cover letter and mark sheet: one PDF each.
  const handleDownload = async (action: string, name: string, mutation: typeof downloadAttendance) => {
    if (!formComplete || isWorking) return
    setFailurePopup(null)
    setActiveAction(action)
    try {
      const file = await mutation.mutateAsync(request())
      download(file.blob, file.filename, `${name.replace(/ /g, '')}.pdf`)
      showSuccess(`${name} Downloaded`, `${name} downloaded successfully.`)
    } catch (error: any) {
      showFailure('Download Failed', extractApiErrorMessage(error, `Failed to download ${name.toLowerCase()}.`))
    } finally {
      setActiveAction(null)
    }
  }

  const formHint = !intakeGuid
    ? 'No current academic intake is set.'
    : !formComplete
      ? 'Select Programme, Semester and Course Unit first.'
      : ''

  const startedHint = 'The exam has already started. Printing is no longer allowed.'
  const bookletHint = formHint || (canUseBookletAction
    ? ''
    : !perms.canPrintBooklet
      ? 'You do not have permission to print or download booklets.'
      : isCurrentIntake
        ? startedHint
        : 'Booklets can only be printed for the current intake.')

  const qpHint = formHint || (canUseQpAction
    ? ''
    : perms.canPrint
      ? startedHint
      : 'You do not have permission to print or download question papers.')
  const deleteHint = formHint
    || (!canDeletePerm ? 'You do not have permission to delete question papers.' : '')
    || (examStarted ? 'The exam has already started. The question paper can no longer be deleted.' : '')
  const answerKeyHint = formHint || (examEnded ? '' : 'Available once the exam has ended.')

  const actionIcon = (action: string, icon: string) =>
    <i className={`lni ${activeAction === action ? 'lni-spinner lni-is-spinning' : icon}`} />

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">University Exam Material Print</h1>
          <p className="pg-sub">Print and download exam materials for Theory and Combined units with a scheduled University Exam.</p>
        </div>
        <PageHelpButton />
      </div>

      <div className="card mb-5">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 p-5">
          <div className="fg mb-0">
            <label className="lbl">Academic Intake <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={intakesLoading ? 'Loading…' : intakeOptions.length === 0 ? 'No current intake' : '— Select Intake —'}
              value={intakeGuid}
              onChange={handleIntakeChange}
              disabled={intakesLoading || intakeOptions.length === 0 || isWorking}
              options={intakeOptions}
            />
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
              onChange={handleSemesterChange}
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

        {(intakesError || unitsError) && (
          <div className="mx-5 mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2" role="alert">
            <i className="lni lni-warning text-base text-red-500 flex-shrink-0" />
            <span>{intakesError ? 'Could not load academic intakes.' : extractApiErrorMessage(unitsErrorObj, 'Failed to load scheduled exams.')}</span>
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

        {paperTypes.length > 0 && (
          <div className="px-5 py-4 mb-5 border-t border-gray-100 bg-slate-50 flex items-center gap-6" role="radiogroup" aria-label="Exam component">
            <span className="lbl mb-0">Select Exam Component:</span>
            {paperTypes.map(type => (
              <label key={type} className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
                <input
                  type="radio"
                  name="ue-paper-type"
                  value={type}
                  checked={paperType === type}
                  onChange={() => { setPickedType(type); setFailurePopup(null) }}
                  disabled={isWorking}
                  className="w-4 h-4 text-primary"
                />
                <span className="font-medium">{type}</span>
              </label>
            ))}
          </div>
        )}

        {formComplete && !hasAnyPrintPermission && (
          <div className="mx-5 mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-sm flex items-center gap-2.5">
            <i className="lni lni-warning text-base text-amber-600 flex-shrink-0" />
            <span className="font-medium">You do not have permission to print university exam materials.</span>
          </div>
        )}

        <div className="p-5 pt-0 flex flex-wrap gap-3">
          <button
            className="btn btn-primary"
            onClick={() => handleBookletPrint()}
            disabled={!canPrintBooklet || isWorking}
            title={bookletHint}
          >
            {actionIcon('booklet', 'lni-printer')}
            {activeAction === 'booklet'
              ? ' Printing...'
              : !printBookletAllowed && perms.canGetBooklet
                ? ' Booklet PDF'
                : ' Print (Booklet)'}
          </button>

          {(['word', 'pdf'] as const).map(format => (
            <button
              key={format}
              className="btn btn-neu"
              onClick={() => handleQuestionPaperPrint(format)}
              disabled={!canPrintQuestionPaper || isWorking}
              title={qpHint}
            >
              {actionIcon(`qp-${format}`, 'lni-download')}
              {activeAction === `qp-${format}`
                ? ' Downloading...'
                : !printQp && perms.canGet
                  ? (format === 'word' ? ' QP Word' : ' QP PDF')
                  : (format === 'word' ? ' QP Print in MS Word' : ' QP Print in PDF')}
            </button>
          ))}

          {canAnswerKeyPerm && (
            <button className="btn btn-neu" onClick={() => canGetAnswerKey && handleDownload('answer-key', 'Answer Key', qpAnswerKey)} disabled={!canGetAnswerKey || isWorking} title={answerKeyHint}>
              {actionIcon('answer-key', 'lni-key')} Answer Key
            </button>
          )}
          {canAttendancePerm && (
            <button className="btn btn-neu" onClick={() => handleDownload('attendance', 'Attendance Sheet', downloadAttendance)} disabled={!formComplete || isWorking} title={formHint}>
              {actionIcon('attendance', 'lni-users')} Attendance Sheet
            </button>
          )}
          {canCoverLetterPerm && (
            <button className="btn btn-neu" onClick={() => handleDownload('cover', 'Cover Letter', downloadCover)} disabled={!formComplete || isWorking} title={formHint}>
              {actionIcon('cover', 'lni-envelope')} Cover Letter
            </button>
          )}
          {canMarkSheetPerm && (
            <button className="btn btn-neu" onClick={() => handleDownload('mark-sheet', 'Consolidated Mark Sheet', downloadMarkSheet)} disabled={!formComplete || isWorking} title={formHint}>
              {actionIcon('mark-sheet', 'lni-list')} Consolidated Mark Sheet
            </button>
          )}

          {(isPractical || canDeletePerm) && (
            <button
              className="btn btn-danger"
              onClick={() => handleDeleteQp()}
              disabled={!canDeleteQp || isWorking}
              title={deleteHint}
            >
              {actionIcon('qp-delete', 'lni-trash-can')} Delete {paperType} QP
            </button>
          )}
        </div>
      </div>

      {confirmation && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div className="perm-delete-icon"><i className="lni lni-warning" /></div>
            <div className="perm-delete-title">Confirmation Required</div>
            <div className="perm-delete-sub">{confirmation.message}</div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" onClick={() => setConfirmation(null)}>No</button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  const action = confirmation.action
                  setConfirmation(null)
                  action()
                }}
              >
                Yes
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
