'use client'

import { useEffect, useMemo, useState } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useUePrintPermissions } from '@/hooks/assessment/useUePrintPermissions'
import {
  useUeMaterialPrintScheduledUnits,
  usePrintUeBooklet,
  useDownloadUeBookletPdf,
  useDownloadUeBookletAttendance,
  useDownloadUeBookletCover,
  useDownloadUeConsolidatedMarkSheet,
  usePrintUeQuestionTheory,
  useDownloadUeQuestionTheoryPdf,
  useDownloadUeQuestionTheoryWord,
  useDeleteUeQuestionTheory,
  useDownloadUeQuestionTheoryAnswerKey,
  useDownloadUePracticalAnswerKey,
} from '@/hooks/assessment/useUeMaterialPrint'
import {
  usePrintUeQuestionPractical,
  useDownloadUeQuestionPracticalPdf,
  useDownloadUeQuestionPracticalWord,
  useDeleteUeQuestionPractical,
} from '@/hooks/assessment/useUePracticalPrint'
import {
  buildIntakeDropdownOptions,
  hasScheduledExamEnded,
  isScheduledExamStarted,
} from '@/lib/assessment/scheduledUnits'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { AuthError } from '@/lib/api/client'
import { UeMaterialPrintScheduledUnitDto, UePrintParams } from '@/lib/api/assessment/ueMaterialPrint'
import { PageHelpButton } from '@/components/HelpPanel'

const OUTCOME_NAMES = ['Printed', 'Reprinted', 'ExamRuleNotSet', 'QuestionsNotAvailable', 'ConfirmationRequired'] as const
type QpOutcome = typeof OUTCOME_NAMES[number]
type PartType = 'theory' | 'practical'

function parseOutcome(result: unknown): { outcome: QpOutcome | null; message: string } {
  if (result === null || result === undefined) return { outcome: null, message: '' }
  const obj = result as Record<string, any>
  const raw = obj?.outcome ?? obj?.Outcome ?? (typeof obj === 'object' && 'data' in obj ? (obj.data?.outcome ?? obj.data?.Outcome ?? obj.data) : obj)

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

  const message = (typeof obj?.message === 'string' && obj.message)
    || (typeof obj?.data?.message === 'string' && obj.data.message)
    || ''

  return { outcome, message }
}

function defaultPartForRow(row: UeMaterialPrintScheduledUnitDto | null): PartType {
  if (!row) return 'theory'
  if (row.theory) return 'theory'
  if (row.practical) return 'practical'
  return 'theory'
}

export default function UniversityExamMaterialPrintPage() {
  const perms = useUePrintPermissions('uematerialprint')
  const theoryPerms = useUePrintPermissions('uetheoryqpprint', '/assessment/university-exam-question-print')
  const practicalPerms = useUePrintPermissions('uepracticalqpprint', '/assessment/university-exam-practical-qp-print')
  const projectPerms = useUePrintPermissions('ueprojectbooklet', '/assessment/university-exam-project-booklet-print')

  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle: string } | null>(null)
  const [intakeGuid, setIntakeGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [partType, setPartType] = useState<PartType>('theory')
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void } | null>(null)
  const [activeAction, setActiveAction] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Periodically refresh time-window button enablement while the tab stays open.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const showSuccess = (title: string, subtitle: string) => setSuccessPopup({ title, subtitle })
  const showFailure = (title: string, subtitle: string) => setFailurePopup({ title, subtitle })

  // 1. Intake dropdown: only Current (default) + Previous (never use currentAdmissionIntake)
  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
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

  // 2. Scheduled units list for chosen intake
  const {
    data: scheduledUnits = [],
    isLoading: scheduledUnitsLoading,
    isFetching: scheduledUnitsFetching,
    isError: scheduledUnitsError,
    error: scheduledUnitsErr,
  } = useUeMaterialPrintScheduledUnits(intakeGuid, Boolean(perms.canGet && intakeGuid))

  const noScheduledExams = Boolean(
    intakeGuid && !scheduledUnitsLoading && !scheduledUnitsFetching && !scheduledUnitsError && scheduledUnits.length === 0,
  )

  // 3. Cascading options built from scheduledUnits in memory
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

  const courseUnitOptions = useMemo(() => {
    if (programGuid && semesterGuid) {
      const seen = new Set<string>()
      const opts: { value: string; label: string }[] = []
      for (const u of scheduledUnits) {
        if (u.programGuid === programGuid && u.semesterGuid === semesterGuid && !seen.has(u.courseUnitGuid)) {
          seen.add(u.courseUnitGuid)
          opts.push({ value: u.courseUnitGuid, label: `${u.unitCode} - ${u.unitName}` })
        }
      }
      return opts
    }
    if (programGuid) {
      const seen = new Set<string>()
      const opts: { value: string; label: string }[] = []
      for (const u of scheduledUnits) {
        if (u.programGuid === programGuid && !seen.has(u.courseUnitGuid)) {
          seen.add(u.courseUnitGuid)
          opts.push({ value: u.courseUnitGuid, label: `${u.unitCode} - ${u.unitName}` })
        }
      }
      return opts
    }
    // Before Program is chosen, list every course unit once
    const seen = new Set<string>()
    const opts: { value: string; label: string }[] = []
    for (const u of scheduledUnits) {
      if (!seen.has(u.courseUnitGuid)) {
        seen.add(u.courseUnitGuid)
        opts.push({ value: u.courseUnitGuid, label: `${u.unitCode} - ${u.unitName}` })
      }
    }
    return opts
  }, [scheduledUnits, programGuid, semesterGuid])

  const unitProgramCount = useMemo(() => {
    if (!courseUnitGuid) return 0
    return new Set(
      scheduledUnits.filter(u => u.courseUnitGuid === courseUnitGuid).map(u => u.programGuid),
    ).size
  }, [scheduledUnits, courseUnitGuid])

  const selectedRow = useMemo(() => {
    if (!courseUnitGuid || !programGuid || !semesterGuid) return null
    return scheduledUnits.find(
      u => u.courseUnitGuid === courseUnitGuid && u.programGuid === programGuid && u.semesterGuid === semesterGuid,
    ) ?? null
  }, [scheduledUnits, courseUnitGuid, programGuid, semesterGuid])

  const hasTheoryPart = Boolean(selectedRow?.theory)
  const hasPracticalPart = Boolean(selectedRow?.practical)
  const effectivePart: PartType =
    hasTheoryPart && hasPracticalPart
      ? partType
      : hasPracticalPart
        ? 'practical'
        : 'theory'
  const isPractical = effectivePart === 'practical'
  const selectedPartSchedule = selectedRow
    ? (isPractical ? selectedRow.practical : selectedRow.theory)
    : null

  const selectedExamStarted = isScheduledExamStarted(selectedPartSchedule, nowMs)
  const selectedExamEnded = hasScheduledExamEnded(selectedPartSchedule, nowMs)

  const scheduledParts = selectedRow
    ? ([selectedRow.theory, selectedRow.practical].filter((p): p is NonNullable<typeof p> => p !== null))
    : []
  const allUnitPartsStarted = scheduledParts.length > 0 && scheduledParts.every(p => isScheduledExamStarted(p, nowMs))
  const isPreviousIntake = Boolean(intakeGuid && currentIntakeGuid && intakeGuid !== currentIntakeGuid)

  // Strict Section 4 permissions
  const formComplete = Boolean(intakeGuid && programGuid && semesterGuid && courseUnitGuid && selectedRow)
  const canQpPrintPerm = perms.canPrint
  const canQpDownloadPerm = perms.canGet
  const canQpDeletePerm = isPractical
    ? (perms.canDelete || practicalPerms.canDelete)
    : theoryPerms.canDelete
  const canAnswerKeyPerm = isPractical
    ? practicalPerms.canGetAnswerKey
    : theoryPerms.canGetAnswerKey
  const canPrintBookletPerm = perms.canPrintBooklet
  const canGetBookletPerm = perms.canGetBooklet
  const canAttendancePerm = theoryPerms.canGetAttendanceSheet || practicalPerms.canGetAttendanceSheet || projectPerms.canGetAttendanceSheet
  const canCoverPerm = theoryPerms.canGetCoverLetter || practicalPerms.canGetCoverLetter || projectPerms.canGetCoverLetter
  const canConsolidatedPerm = theoryPerms.canGetConsolidatedMarkSheet || practicalPerms.canGetConsolidatedMarkSheet || projectPerms.canGetConsolidatedMarkSheet

  const hasAnyPrintPermission =
    canQpPrintPerm || canQpDownloadPerm || canQpDeletePerm || canAnswerKeyPerm ||
    canPrintBookletPerm || canGetBookletPerm || canAttendancePerm || canCoverPerm || canConsolidatedPerm

  // Enable conditions combining form selection + permission + exam schedule/intake
  const canPrintQp = formComplete && canQpPrintPerm && !selectedExamStarted
  const canDownloadQpPdf = formComplete && canQpDownloadPerm
  const canDownloadQpWord = formComplete && canQpDownloadPerm
  const canDeleteQp = formComplete && canQpDeletePerm && !selectedExamStarted
  const canDownloadAnswerKey = formComplete && canAnswerKeyPerm && selectedExamEnded
  const canPrintBooklet = formComplete && canPrintBookletPerm && !isPreviousIntake && !allUnitPartsStarted
  const canDownloadBooklet = formComplete && canGetBookletPerm
  const canDownloadAttendance = formComplete && canAttendancePerm
  const canDownloadCover = formComplete && canCoverPerm
  const canDownloadConsolidated = formComplete && canConsolidatedPerm

  // Mutations
  const printBooklet = usePrintUeBooklet()
  const downloadBooklet = useDownloadUeBookletPdf()
  const downloadAttendance = useDownloadUeBookletAttendance()
  const downloadCover = useDownloadUeBookletCover()
  const downloadConsolidated = useDownloadUeConsolidatedMarkSheet()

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

  const qpPrint = isPractical ? printPractical : printTheory
  const qpPdf = isPractical ? downloadPracticalPdf : downloadTheoryPdf
  const qpWord = isPractical ? downloadPracticalWord : downloadTheoryWord
  const qpDelete = isPractical ? deletePractical : deleteTheory
  const qpAnswerKey = isPractical ? downloadPracticalAnswerKey : downloadTheoryAnswerKey
  const partLabel = isPractical ? 'Practical' : 'Theory'

  const isWorking = activeAction !== null ||
    printBooklet.isPending || downloadBooklet.isPending ||
    downloadAttendance.isPending || downloadCover.isPending || downloadConsolidated.isPending ||
    printTheory.isPending || downloadTheoryPdf.isPending || downloadTheoryWord.isPending ||
    deleteTheory.isPending || downloadTheoryAnswerKey.isPending ||
    printPractical.isPending || downloadPracticalPdf.isPending || downloadPracticalWord.isPending ||
    deletePractical.isPending || downloadPracticalAnswerKey.isPending

  // Filter handlers
  const handleIntakeChange = (nextIntakeGuid: string) => {
    setIntakeGuid(nextIntakeGuid)
    setProgramGuid('')
    setSemesterGuid('')
    setCourseUnitGuid('')
    setPartType('theory')
    setConfirmation(null)
    setFailurePopup(null)
  }

  const handleProgramChange = (nextProgramGuid: string) => {
    setFailurePopup(null)
    setConfirmation(null)
    if (!nextProgramGuid) {
      setProgramGuid('')
      setSemesterGuid('')
      setCourseUnitGuid('')
      setPartType('theory')
      return
    }
    if (courseUnitGuid) {
      const match = scheduledUnits.find(
        u => u.courseUnitGuid === courseUnitGuid && u.programGuid === nextProgramGuid,
      )
      if (match) {
        setProgramGuid(nextProgramGuid)
        setSemesterGuid(match.semesterGuid)
        setPartType(defaultPartForRow(match))
        return
      }
    }
    setProgramGuid(nextProgramGuid)
    setSemesterGuid('')
    setCourseUnitGuid('')
    setPartType('theory')
  }

  const handleSemesterChange = (nextSemesterGuid: string) => {
    setSemesterGuid(nextSemesterGuid)
    setCourseUnitGuid('')
    setPartType('theory')
    setConfirmation(null)
    setFailurePopup(null)
  }

  const handleUnitChange = (nextUnitGuid: string) => {
    setConfirmation(null)
    setFailurePopup(null)
    if (!nextUnitGuid) {
      setCourseUnitGuid('')
      setPartType('theory')
      return
    }
    const row = (
      programGuid && semesterGuid
        ? scheduledUnits.find(u => u.courseUnitGuid === nextUnitGuid && u.programGuid === programGuid && u.semesterGuid === semesterGuid)
        : programGuid
          ? scheduledUnits.find(u => u.courseUnitGuid === nextUnitGuid && u.programGuid === programGuid)
          : scheduledUnits.find(u => u.courseUnitGuid === nextUnitGuid)
    ) ?? scheduledUnits.find(u => u.courseUnitGuid === nextUnitGuid) ?? null

    setCourseUnitGuid(nextUnitGuid)
    if (row) {
      if (!programGuid) setProgramGuid(row.programGuid)
      if (!semesterGuid || !programGuid) setSemesterGuid(row.semesterGuid)
      setPartType(defaultPartForRow(row))
    } else {
      setPartType('theory')
    }
  }

  const handleClearSelection = () => {
    setProgramGuid('')
    setSemesterGuid('')
    setCourseUnitGuid('')
    setPartType('theory')
    setConfirmation(null)
    setFailurePopup(null)
  }

  const request = (confirm = false): UePrintParams => ({
    programGuid,
    semesterGuid,
    courseUnitGuid,
    intakeGuid,
    confirm,
  })

  const downloadFile = (blob: Blob, filename: string | null, fallback: string) => {
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename || fallback
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
  }

  // QP Print (`POST`)
  const handleQpPrint = async (confirm = false) => {
    if (!canPrintQp || isWorking) return
    setFailurePopup(null)
    setActiveAction('qp-print')
    try {
      const result = await qpPrint.mutateAsync(request(confirm))
      const { outcome, message } = parseOutcome(result)

      if (outcome === 'ConfirmationRequired') {
        setActiveAction(null)
        setConfirmation({
          message: message || 'Questions are already printed. Do you want to reprint the same?',
          action: () => handleQpPrint(true),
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
      showSuccess(
        'Question Paper Ready',
        message || (outcome === 'Reprinted' ? `${partLabel} question paper reprinted successfully.` : `${partLabel} question paper printed successfully.`),
      )
    } catch (error) {
      showFailure('Could Not Print Question Paper', extractApiErrorMessage(error, 'Failed to print question paper.'))
    } finally {
      setActiveAction(null)
    }
  }

  // Pure download helper (`PDF`, `Word`, `Answer Key`, `Booklet PDF`, `Attendance`, `Cover Letter`, `Consolidated`)
  const runDownload = async (
    actionKey: string,
    allowed: boolean,
    mutateAsync: (req: UePrintParams) => Promise<{ blob: Blob; filename: string | null }>,
    fallbackFileName: string,
    successTitle: string,
    successMsg: string,
    fallbackError: string,
  ) => {
    if (!allowed || isWorking) return
    setFailurePopup(null)
    setActiveAction(actionKey)
    try {
      const file = await mutateAsync(request())
      downloadFile(file.blob, file.filename, fallbackFileName)
      showSuccess(successTitle, successMsg)
    } catch (error) {
      showFailure('Download Failed', extractApiErrorMessage(error, fallbackError))
    } finally {
      setActiveAction(null)
    }
  }

  // QP Delete (`DELETE`)
  const handleQpDelete = async (confirm = false) => {
    if (!canDeleteQp || isWorking) return
    setFailurePopup(null)
    setActiveAction('qp-delete')
    try {
      const res = await qpDelete.mutateAsync(request(confirm))
      if (res.data === false && !confirm) {
        setActiveAction(null)
        setConfirmation({
          message: res.message || 'You are about to delete the QP set. Do you want to continue?',
          action: () => handleQpDelete(true),
        })
        return
      }
      if (res.data === true || confirm) {
        showSuccess('Question Paper Deleted', res.message || 'Question paper deleted successfully.')
      }
    } catch (error) {
      if (error instanceof AuthError && (error.status === 404 || error.code === 'not_found')) {
        return
      }
      showFailure('Could Not Delete Question Paper', extractApiErrorMessage(error, 'Could not delete question paper.'))
    } finally {
      setActiveAction(null)
    }
  }

  // Booklet Print (`POST /ue-booklet` -> downloads `GET /ue-booklet/pdf` if permitted)
  const handleBookletPrint = async (confirm = false) => {
    if (!canPrintBooklet || isWorking) return
    setFailurePopup(null)
    setActiveAction('booklet-print')
    try {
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
        downloadFile(file.blob, file.filename, 'Booklet.pdf')
      }
      showSuccess(
        'Booklet Ready',
        result.message || (result.wasReprint ? 'Booklet reprinted successfully.' : 'Booklet printed successfully.'),
      )
    } catch (error) {
      showFailure('Could Not Print Booklet', extractApiErrorMessage(error, 'Failed to print booklet.'))
    } finally {
      setActiveAction(null)
    }
  }

  // Descriptive tooltips for disabled controls
  const baseHint = !formComplete ? 'Select Intake, Programme, Semester and Course Unit first.' : ''
  const qpPrintHint = baseHint || (!canQpPrintPerm ? 'You do not have permission to print question papers.' : '') || (selectedExamStarted ? 'The exam has already started. Printing is no longer allowed.' : '')
  const qpDownloadHint = baseHint || (!canQpDownloadPerm ? 'You do not have permission to download question papers.' : '')
  const qpDeleteHint = baseHint || (!canQpDeletePerm ? `Deleting ${partLabel} QP requires ${isPractical ? 'Material Print or Practical QP Print' : 'Theory QP Print'} delete permission.` : '') || (selectedExamStarted ? 'The exam has already started. Deleting is no longer allowed.' : '')
  const answerKeyHint = baseHint || (!canAnswerKeyPerm ? `Downloading ${partLabel} answer key requires ${isPractical ? 'Practical QP Print' : 'Theory QP Print'} answer key permission.` : '') || (!selectedExamEnded ? 'Answer key is available only after the scheduled exam end time has passed.' : '')
  const bookletPrintHint = baseHint || (!canPrintBookletPerm ? 'You do not have permission to print booklets.' : '') || (isPreviousIntake ? 'Booklets can only be printed for the current intake.' : '') || (allUnitPartsStarted ? 'The exam has already started. Printing is no longer allowed.' : '')
  const bookletPdfHint = baseHint || (!canGetBookletPerm ? 'You do not have permission to download booklets.' : '')
  const attendanceHint = baseHint || (!canAttendancePerm ? 'Requires Theory QP Print, Practical QP Print or Project Booklet attendance permission.' : '')
  const coverHint = baseHint || (!canCoverPerm ? 'Requires Theory QP Print, Practical QP Print or Project Booklet cover letter permission.' : '')
  const consolidatedHint = baseHint || (!canConsolidatedPerm ? 'Requires Theory QP Print, Practical QP Print or Project Booklet mark sheet permission.' : '')

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">University Exam Material Print</h1>
          <p className="pg-sub">Print and download question papers, answer keys, booklets, attendance sheets, cover letters, and consolidated mark sheets.</p>
        </div>
        <PageHelpButton />
      </div>

      <div className="card mb-5">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 p-5">
          <div className="fg mb-0">
            <label className="lbl">Intake <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder="— Select Intake —"
              value={intakeGuid}
              onChange={handleIntakeChange}
              disabled={intakesLoading || intakeOptions.length === 0}
              options={intakeOptions}
            />
          </div>

          <div className="fg mb-0">
            <label className="lbl">Programme <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={noScheduledExams ? 'No scheduled exams' : '— Select Programme —'}
              value={programGuid}
              onChange={handleProgramChange}
              disabled={!perms.canGet || !intakeGuid || scheduledUnitsLoading || noScheduledExams}
              isLoading={(scheduledUnitsLoading || scheduledUnitsFetching) && !!intakeGuid}
              emptyText={noScheduledExams ? 'No scheduled exams' : 'No matches'}
              options={programOptions}
            />
          </div>

          <div className="fg mb-0">
            <label className="lbl">Semester <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={noScheduledExams ? 'No scheduled exams' : '— Select Semester —'}
              value={semesterGuid}
              onChange={handleSemesterChange}
              disabled={!programGuid || noScheduledExams}
              emptyText={noScheduledExams ? 'No scheduled exams' : 'No matches'}
              options={semesterOptions}
            />
          </div>

          <div className="fg mb-0">
            <label className="lbl">Course Unit <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={!perms.canGet ? 'No view permission' : noScheduledExams ? 'No scheduled exams' : '— Select Course Unit —'}
              value={courseUnitGuid}
              onChange={handleUnitChange}
              disabled={!perms.canGet || !intakeGuid || scheduledUnitsLoading || noScheduledExams}
              isLoading={(scheduledUnitsLoading || scheduledUnitsFetching) && !!intakeGuid}
              emptyText={noScheduledExams ? 'No scheduled exams' : 'No matches'}
              options={courseUnitOptions}
            />
          </div>
        </div>

        {(unitProgramCount > 1 || (selectedRow && (hasTheoryPart || hasPracticalPart)) || programGuid || semesterGuid || courseUnitGuid) && (
          <div className="px-5 pb-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-6">
              {selectedRow && (hasTheoryPart || hasPracticalPart) && (
                <div className="flex items-center gap-4" role="radiogroup" aria-label="Exam Part">
                  <span className="lbl mb-0">Exam Part:</span>
                  {hasTheoryPart && (
                    <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
                      <input
                        type="radio"
                        name="material-part-type"
                        value="theory"
                        checked={effectivePart === 'theory'}
                        onChange={() => { setPartType('theory'); setFailurePopup(null) }}
                        disabled={isWorking}
                      />
                      <span className="font-medium">Theory</span>
                    </label>
                  )}
                  {hasPracticalPart && (
                    <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
                      <input
                        type="radio"
                        name="material-part-type"
                        value="practical"
                        checked={effectivePart === 'practical'}
                        onChange={() => { setPartType('practical'); setFailurePopup(null) }}
                        disabled={isWorking}
                      />
                      <span className="font-medium">Practical</span>
                    </label>
                  )}
                </div>
              )}

              {unitProgramCount > 1 && (
                <span className="text-xs text-b600 font-medium">
                  This unit is under {unitProgramCount} programs
                </span>
              )}
            </div>

            {(programGuid || semesterGuid || courseUnitGuid) && (
              <button
                type="button"
                className="btn btn-neu btn-sm"
                onClick={handleClearSelection}
                disabled={isWorking}
              >
                Clear
              </button>
            )}
          </div>
        )}

        {scheduledUnitsError && (
          <div className="mx-5 mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2">
            <i className="lni lni-warning text-base text-red-500 flex-shrink-0" />
            <span>{extractApiErrorMessage(scheduledUnitsErr, 'Could not load scheduled exams.')}</span>
          </div>
        )}

        {formComplete && !hasAnyPrintPermission && (
          <div className="mx-5 mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-sm flex items-center gap-2.5">
            <i className="lni lni-warning text-base text-amber-600 flex-shrink-0" />
            <span className="font-medium">You do not have permission to print or download university exam materials.</span>
          </div>
        )}

        <div className="p-5 pt-0 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Question Paper Materials */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-slate-50 px-5 py-4 border-b border-gray-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                <i className="lni lni-layout" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-800 text-sm m-0">Question Paper Materials</h3>
                <p className="text-xs text-gray-500 m-0">
                  {isPractical ? 'Practical QP print, downloads, answer key and delete' : 'Theory QP print, downloads, answer key and delete'}
                </p>
              </div>
            </div>
            <div className="p-5 flex flex-wrap gap-3">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleQpPrint()}
                disabled={!canPrintQp || isWorking}
                title={qpPrintHint}
              >
                <i className={`lni ${activeAction === 'qp-print' ? 'lni-spinner lni-is-spinning' : 'lni-printer'}`} />
                {activeAction === 'qp-print' ? 'Printing...' : 'QP Print'}
              </button>

              <button
                type="button"
                className="btn btn-neu"
                onClick={() => runDownload('qp-pdf', canDownloadQpPdf, q => qpPdf.mutateAsync(q), `${partLabel}QuestionPaper.pdf`, 'Question Paper Ready', `${partLabel} question paper PDF downloaded successfully.`, 'Failed to download question paper PDF.')}
                disabled={!canDownloadQpPdf || isWorking}
                title={qpDownloadHint}
              >
                <i className={`lni ${activeAction === 'qp-pdf' ? 'lni-spinner lni-is-spinning' : 'lni-empty-file'}`} />
                {activeAction === 'qp-pdf' ? 'Downloading...' : 'PDF'}
              </button>

              <button
                type="button"
                className="btn btn-neu"
                onClick={() => runDownload('qp-word', canDownloadQpWord, q => qpWord.mutateAsync(q), `${partLabel}QuestionPaper.doc`, 'Question Paper Ready', `${partLabel} question paper Word file downloaded successfully.`, 'Failed to download question paper Word file.')}
                disabled={!canDownloadQpWord || isWorking}
                title={qpDownloadHint}
              >
                <i className={`lni ${activeAction === 'qp-word' ? 'lni-spinner lni-is-spinning' : 'lni-download'}`} />
                {activeAction === 'qp-word' ? 'Downloading...' : 'Word'}
              </button>

              <button
                type="button"
                className="btn btn-neu"
                onClick={() => runDownload('answer-key', canDownloadAnswerKey, q => qpAnswerKey.mutateAsync(q), `${partLabel}AnswerKey.pdf`, 'Answer Key Downloaded', `${partLabel} answer key downloaded successfully.`, `Failed to download ${partLabel.toLowerCase()} answer key.`)}
                disabled={!canDownloadAnswerKey || isWorking}
                title={answerKeyHint}
              >
                <i className={`lni ${activeAction === 'answer-key' ? 'lni-spinner lni-is-spinning' : 'lni-key'}`} />
                {activeAction === 'answer-key' ? 'Downloading...' : 'Answer Key'}
              </button>

              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleQpDelete()}
                disabled={!canDeleteQp || isWorking}
                title={qpDeleteHint}
              >
                <i className={`lni ${activeAction === 'qp-delete' ? 'lni-spinner lni-is-spinning' : 'lni-trash-can'}`} />
                {activeAction === 'qp-delete' ? 'Deleting...' : 'QP Delete'}
              </button>
            </div>
          </div>

          {/* Booklet & Registers */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-slate-50 px-5 py-4 border-b border-gray-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center">
                <i className="lni lni-book" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-800 text-sm m-0">Booklet &amp; Registers</h3>
                <p className="text-xs text-gray-500 m-0">Theory layout booklet print and standalone register downloads</p>
              </div>
            </div>
            <div className="p-5 flex flex-wrap gap-3">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleBookletPrint()}
                disabled={!canPrintBooklet || isWorking}
                title={bookletPrintHint}
              >
                <i className={`lni ${activeAction === 'booklet-print' ? 'lni-spinner lni-is-spinning' : 'lni-printer'}`} />
                {activeAction === 'booklet-print' ? 'Printing...' : 'Print Booklet'}
              </button>

              <button
                type="button"
                className="btn btn-neu"
                onClick={() => runDownload('booklet-pdf', canDownloadBooklet, q => downloadBooklet.mutateAsync(q), 'Booklet.pdf', 'Booklet Ready', 'Booklet downloaded successfully.', 'Failed to download booklet PDF.')}
                disabled={!canDownloadBooklet || isWorking}
                title={bookletPdfHint}
              >
                <i className={`lni ${activeAction === 'booklet-pdf' ? 'lni-spinner lni-is-spinning' : 'lni-empty-file'}`} />
                {activeAction === 'booklet-pdf' ? 'Downloading...' : 'Booklet PDF'}
              </button>

              <button
                type="button"
                className="btn btn-neu"
                onClick={() => runDownload('attendance', canDownloadAttendance, q => downloadAttendance.mutateAsync(q), 'AttendanceSheet.pdf', 'Attendance Sheet Downloaded', 'Attendance sheet downloaded successfully.', 'Failed to download attendance sheet.')}
                disabled={!canDownloadAttendance || isWorking}
                title={attendanceHint}
              >
                <i className={`lni ${activeAction === 'attendance' ? 'lni-spinner lni-is-spinning' : 'lni-users'}`} />
                {activeAction === 'attendance' ? 'Downloading...' : 'Attendance Sheet'}
              </button>

              <button
                type="button"
                className="btn btn-neu"
                onClick={() => runDownload('cover', canDownloadCover, q => downloadCover.mutateAsync(q), 'CoverLetter.pdf', 'Cover Letter Downloaded', 'Cover letter downloaded successfully.', 'Failed to download cover letter.')}
                disabled={!canDownloadCover || isWorking}
                title={coverHint}
              >
                <i className={`lni ${activeAction === 'cover' ? 'lni-spinner lni-is-spinning' : 'lni-envelope'}`} />
                {activeAction === 'cover' ? 'Downloading...' : 'Cover Letter'}
              </button>

              <button
                type="button"
                className="btn btn-neu"
                onClick={() => runDownload('consolidated', canDownloadConsolidated, q => downloadConsolidated.mutateAsync(q), 'ConsolidatedMarkSheet.pdf', 'Consolidated Mark Sheet Downloaded', 'Consolidated mark sheet downloaded successfully.', 'Failed to download consolidated mark sheet.')}
                disabled={!canDownloadConsolidated || isWorking}
                title={consolidatedHint}
              >
                <i className={`lni ${activeAction === 'consolidated' ? 'lni-spinner lni-is-spinning' : 'lni-list'}`} />
                {activeAction === 'consolidated' ? 'Downloading...' : 'Consolidated Mark Sheet'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {confirmation && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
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
