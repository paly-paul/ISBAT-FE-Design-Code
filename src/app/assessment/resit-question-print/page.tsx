'use client'

import { Suspense, useState, useMemo, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { PageHelpButton } from '@/components/HelpPanel'
import { SearchSelect } from '@/components/SearchSelect'
import { useIntakesDropdown, useCurrentAcademicIntake } from '@/hooks/academic/useIntakes'
import {
  useResitScheduledUnits,
  usePrintResitTheory,
  useDownloadResitTheoryPdf,
  useDownloadResitTheoryWord,
  useDeleteResitTheory,
  useDownloadResitTheoryAnswerKey,
  useDownloadResitPracticalAnswerKey,
  usePrintResitPractical,
  useDownloadResitPracticalPdf,
  useDownloadResitPracticalWord,
  useDeleteResitPractical,
  usePrintResitBooklet,
  useDownloadResitBookletPdf,
  useDownloadResitBookletAttendance,
  useDownloadResitBookletCover,
  useDownloadResitBookletConsolidated,
} from '@/hooks/assessment/useResitQuestionPrint'
import type { ResitScheduledCourseUnitOption } from '@/lib/api/assessment/resitQuestionPrint'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { codeName } from '@/lib/codeName'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'

type EffectiveType = 'Theory' | 'Practical'

interface ResitUnitSelection {
  programGuid: string
  semesterGuid: string
  unit: ResitScheduledCourseUnitOption | null
  userChangedSelection: boolean
}

const EMPTY_SCHEDULED_UNITS: ResitScheduledCourseUnitOption[] = []

function sameGuid(left: string | null | undefined, right: string | null | undefined) {
  return Boolean(left && right && left.toLowerCase() === right.toLowerCase())
}

const OUTCOME_NAMES = ['Printed', 'Reprinted', 'ScheduleNotSet', 'QuestionsNotAvailable', 'ConfirmationRequired'] as const
type ResitQpOutcome = typeof OUTCOME_NAMES[number]

function parseOutcome(result: any): { outcome: ResitQpOutcome | null; message: string } {
  if (result === null || result === undefined) return { outcome: null, message: '' }

  const raw = result?.outcome ?? result?.Outcome ?? (typeof result === 'object' && 'data' in result ? (result.data?.outcome ?? result.data?.Outcome ?? result.data) : result)

  let outcome: ResitQpOutcome | null = null
  if (typeof raw === 'number') {
    outcome = OUTCOME_NAMES[raw] ?? null
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (/^\d+$/.test(trimmed)) {
      outcome = OUTCOME_NAMES[Number(trimmed)] ?? null
    } else if (trimmed.toLowerCase() === 'examrulenotset') {
      outcome = 'ScheduleNotSet'
    } else {
      outcome = OUTCOME_NAMES.find(n => n.toLowerCase() === trimmed.toLowerCase()) ?? null
    }
  }

  const message = (typeof result?.message === 'string' && result.message)
    || (typeof result?.data?.message === 'string' && result.data.message)
    || ''

  return { outcome, message }
}

export default function ResitQuestionPrintPage() {
  return (
    <Suspense fallback={
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <h1 className="pg-title">Resit Question Print</h1>
            <p className="pg-sub">Loading scheduled course units…</p>
          </div>
        </div>
      </div>
    }>
      <ResitQuestionPrintContent />
    </Suspense>
  )
}

function ResitQuestionPrintContent() {
  const searchParams = useSearchParams()
  const preselectedCourseUnitGuid = searchParams.get('courseUnitGuid') ?? ''
  const requestedAcademicIntakeGuid = searchParams.get('academicIntakeGuid') ?? ''
  const permissions = usePagePermissions()
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle: string } | null>(null)
  const [failurePopup, setFailurePopup] = useState<{ title: string; subtitle: string } | null>(null)

  const showSuccess = (title: string, subtitle: string) => setSuccessPopup({ title, subtitle })
  const showFailure = (title: string, subtitle: string) => setFailurePopup({ title, subtitle })

  // Dropdown States
  const [selectedIntakeGuid, setSelectedIntakeGuid] = useState<string>(requestedAcademicIntakeGuid)
  const [selectedQPIntakeGuid, setSelectedQPIntakeGuid] = useState<string>('')
  const [selection, setSelection] = useState<ResitUnitSelection>({
    programGuid: '',
    semesterGuid: '',
    unit: null,
    userChangedSelection: false,
  })
  const [combinedType, setCombinedType] = useState<'Theory' | 'Practical'>('Theory')
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void } | null>(null)
  const [activeAction, setActiveAction] = useState<string | null>(null)

  // Data Hooks
  const { data: intakes, isLoading: intakesLoading } = useIntakesDropdown()
  const { data: currentIntake } = useCurrentAcademicIntake()
  const scheduledUnitsQuery = useResitScheduledUnits()
  const scheduledUnits = scheduledUnitsQuery.data ?? EMPTY_SCHEDULED_UNITS
  const routeUnit = useMemo(
    () => preselectedCourseUnitGuid
      ? scheduledUnits.find(unit => sameGuid(unit.courseUnitGuid, preselectedCourseUnitGuid)) ?? null
      : null,
    [preselectedCourseUnitGuid, scheduledUnits],
  )
  const selectedUnit = selection.userChangedSelection ? selection.unit : routeUnit ?? selection.unit
  const selectedProgramGuid = selectedUnit?.programGuid ?? selection.programGuid
  const selectedSemesterGuid = selectedUnit?.semesterGuid ?? selection.semesterGuid
  const selectedCourseUnitGuid = selectedUnit?.courseUnitGuid ?? ''

  // The scheduled units carry only the programme name; the code comes from
  // the shared programme dropdown list.
  const { data: allPrograms = [] } = useProgramDropdown()
  const programOptions = useMemo(() => {
    const codes = new Map(allPrograms.map(p => [p.programGuid.toLowerCase(), p.programCode]))
    const distinct = new Map<string, { programGuid: string; programName: string; programCode: string | null }>()
    for (const unit of scheduledUnits) {
      const key = unit.programGuid.toLowerCase()
      if (!distinct.has(key)) distinct.set(key, { programGuid: unit.programGuid, programName: unit.programName, programCode: codes.get(key) ?? null })
    }
    return Array.from(distinct.values())
  }, [scheduledUnits, allPrograms])

  const semesterOptions = useMemo(() => {
    const distinct = new Map<string, { semesterGuid: string; semesterName: string }>()
    for (const unit of scheduledUnits) {
      if (!sameGuid(unit.programGuid, selectedProgramGuid)) continue
      const key = unit.semesterGuid.toLowerCase()
      if (!distinct.has(key)) distinct.set(key, { semesterGuid: unit.semesterGuid, semesterName: unit.semesterName })
    }
    return Array.from(distinct.values())
  }, [scheduledUnits, selectedProgramGuid])

  const courseUnitOptions = useMemo(
    () => scheduledUnits.filter(unit =>
      (!selectedProgramGuid || sameGuid(unit.programGuid, selectedProgramGuid)) &&
      (!selectedSemesterGuid || sameGuid(unit.semesterGuid, selectedSemesterGuid))
    ),
    [scheduledUnits, selectedProgramGuid, selectedSemesterGuid],
  )

  // API Hooks
  const printTheoryMut = usePrintResitTheory()
  const dlTheoryPdfMut = useDownloadResitTheoryPdf()
  const dlTheoryWordMut = useDownloadResitTheoryWord()
  const delTheoryMut = useDeleteResitTheory()
  const dlAnswerKeyMut = useDownloadResitTheoryAnswerKey()

  const printPracticalMut = usePrintResitPractical()
  const dlPracticalPdfMut = useDownloadResitPracticalPdf()
  const dlPracticalWordMut = useDownloadResitPracticalWord()
  const delPracticalMut = useDeleteResitPractical()
  const dlPracticalAnswerKeyMut = useDownloadResitPracticalAnswerKey()

  const printBookletMut = usePrintResitBooklet()
  const dlBookletPdfMut = useDownloadResitBookletPdf()
  const dlAttendanceMut = useDownloadResitBookletAttendance()
  const dlCoverMut = useDownloadResitBookletCover()
  const dlConsolidatedMut = useDownloadResitBookletConsolidated()

  const hasTheoryScheduled = selectedUnit?.theoryScheduled === true
  const hasPracticalScheduled = selectedUnit?.practicalScheduled === true
  const isCombinedUnit = hasTheoryScheduled && hasPracticalScheduled
  const selectedUnitProgramMatches = selectedUnit
    ? scheduledUnits.filter(unit => sameGuid(unit.courseUnitGuid, selectedUnit.courseUnitGuid))
    : []
  const selectedUnitProgramCount = new Set(
    selectedUnitProgramMatches.map(unit => unit.programGuid.toLowerCase()),
  ).size
  const effectiveType: EffectiveType = isCombinedUnit
    ? combinedType
    : hasPracticalScheduled ? 'Practical' : 'Theory'
  const isPractical = effectiveType === 'Practical'
  const selectedTypeIsScheduled = isPractical ? hasPracticalScheduled : hasTheoryScheduled
  const bookletUeType = isPractical ? 1 : 0

  const formComplete = Boolean(selectedIntakeGuid && selectedUnit)

  // Permissions mapping
  const canPrint = permissions.print !== false && Boolean(
    permissions.print || permissions.generate || permissions.add || permissions.view || permissions.get
  )
  const canDelete = permissions.delete !== false && Boolean(
    permissions.delete || permissions.edit
  )
  const canGetAnswerKeyPermission = (permissions as any).getanswerkey !== false && Boolean(
    (permissions as any).getanswerkey || permissions.get || permissions.view || permissions.print
  )
  const canGetAttendancePermission = (permissions as any).getattendancesheet !== false && Boolean(
    (permissions as any).getattendancesheet || permissions.get || permissions.view || permissions.print
  )
  const canGetCoverLetterPermission = (permissions as any).getcoverletter !== false && Boolean(
    (permissions as any).getcoverletter || permissions.get || permissions.view || permissions.print
  )
  const canGetConsolidatedPermission = permissions.get !== false && Boolean(
    permissions.get || permissions.view || permissions.print
  )

  const canPrintBooklet = formComplete && selectedTypeIsScheduled && canPrint
  const canPrintQuestionPaperWord = formComplete && selectedTypeIsScheduled && canPrint
  const canPrintQuestionPaperPdf = formComplete && selectedTypeIsScheduled && canPrint
  const canDeleteQuestionPaper = formComplete && selectedTypeIsScheduled && canDelete
  const canGetAnswerKey = formComplete && selectedTypeIsScheduled && canGetAnswerKeyPermission
  const canGetAttendance = formComplete && selectedTypeIsScheduled && canGetAttendancePermission
  const canGetCoverLetter = formComplete && selectedTypeIsScheduled && canGetCoverLetterPermission
  const canGetConsolidated = formComplete && selectedTypeIsScheduled && canGetConsolidatedPermission

  // Pre-select the current intake unless the schedule list supplied the active resit's intake.
  useEffect(() => {
    if (!selectedIntakeGuid && currentIntake?.intakeGuid) {
      setSelectedIntakeGuid(currentIntake.intakeGuid)
    }
  }, [currentIntake, selectedIntakeGuid])

  const isWorking = activeAction !== null ||
    printTheoryMut.isPending || dlTheoryPdfMut.isPending || dlTheoryWordMut.isPending ||
    delTheoryMut.isPending || dlAnswerKeyMut.isPending ||
    printPracticalMut.isPending || dlPracticalPdfMut.isPending || dlPracticalWordMut.isPending ||
    delPracticalMut.isPending || dlPracticalAnswerKeyMut.isPending ||
    printBookletMut.isPending || dlBookletPdfMut.isPending ||
    dlAttendanceMut.isPending || dlCoverMut.isPending || dlConsolidatedMut.isPending

  // Filter change handlers
  const handleIntakeChange = (guid: string) => {
    setSelectedIntakeGuid(guid)
    setSelection({
      programGuid: selectedProgramGuid,
      semesterGuid: selectedSemesterGuid,
      unit: null,
      userChangedSelection: true,
    })
    setCombinedType('Theory')
    setFailurePopup(null)
  }

  const handleProgramChange = (guid: string) => {
    const matchingUnit = selectedUnit
      ? scheduledUnits.find(unit =>
          sameGuid(unit.courseUnitGuid, selectedUnit.courseUnitGuid) &&
          sameGuid(unit.programGuid, guid)
        ) ?? null
      : null
    setSelection({
      programGuid: matchingUnit?.programGuid ?? guid,
      semesterGuid: matchingUnit?.semesterGuid ?? '',
      unit: matchingUnit,
      userChangedSelection: true,
    })
    setCombinedType(matchingUnit?.theoryScheduled ? 'Theory' : 'Practical')
    setFailurePopup(null)
  }

  const handleSemesterChange = (guid: string) => {
    setSelection(prev => ({
      ...prev,
      programGuid: selectedProgramGuid,
      semesterGuid: guid,
      unit: null,
      userChangedSelection: true,
    }))
    setCombinedType('Theory')
    setFailurePopup(null)
  }

  const handleCourseUnitChange = (guid: string) => {
    const unit = courseUnitOptions.find(option => sameGuid(option.courseUnitGuid, guid)) ?? null
    setSelection(prev => ({
      ...prev,
      programGuid: unit?.programGuid ?? prev.programGuid,
      semesterGuid: unit?.semesterGuid ?? prev.semesterGuid,
      unit,
      userChangedSelection: true,
    }))
    setCombinedType(unit?.theoryScheduled ? 'Theory' : 'Practical')
    setFailurePopup(null)
  }

  const reset = () => {
    setSelection({ programGuid: '', semesterGuid: '', unit: null, userChangedSelection: true })
    setSelectedQPIntakeGuid('')
    setCombinedType('Theory')
    setFailurePopup(null)
    setActiveAction(null)
    if (currentIntake?.intakeGuid) {
      setSelectedIntakeGuid(currentIntake.intakeGuid)
    }
  }

  const buildRequest = (confirm = false) => ({
    programGuid: selectedUnit?.programGuid ?? '',
    semesterGuid: selectedUnit?.semesterGuid ?? '',
    courseUnitGuid: selectedUnit?.courseUnitGuid ?? '',
    academicIntakeGuid: selectedIntakeGuid,
    questionBankIntakeGuid: selectedQPIntakeGuid || selectedIntakeGuid,
    ueType: bookletUeType,
    confirm,
  })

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

  // 1. Booklet Print (POST /resit-booklet -> confirm if needed -> GET /resit-booklet/pdf)
  const handleBookletPrint = async (confirm = false) => {
    if (!canPrintBooklet || isWorking) return
    setFailurePopup(null)
    setActiveAction('booklet')
    try {
      const result = await printBookletMut.mutateAsync(buildRequest(confirm))
      if (result.confirmationRequired && !confirm) {
        setActiveAction(null)
        setConfirmation({
          message: result.message || 'Booklets are already printed. Do you want to reprint the same?',
          action: () => handleBookletPrint(true),
        })
        return
      }
      const file = await dlBookletPdfMut.mutateAsync(buildRequest())
      downloadFile(file.blob, file.filename, 'Booklet.pdf')
      showSuccess(
        'Booklet Ready',
        result.message || (result.wasReprint ? 'Booklet reprinted successfully.' : 'Booklet downloaded successfully.')
      )
    } catch (error: any) {
      showFailure('Could Not Print Booklet', extractApiErrorMessage(error, 'Failed to print booklet.'))
    } finally {
      setActiveAction(null)
    }
  }

  // 2. Question Paper Print (Word or PDF: POST /resit-question-print/{theory|practical} -> GET .../{pdf|word})
  const handleQuestionPaperPrint = async (format: 'word' | 'pdf', confirm = false) => {
    const allowed = format === 'word' ? canPrintQuestionPaperWord : canPrintQuestionPaperPdf
    if (!allowed || isWorking) return
    setFailurePopup(null)
    setActiveAction(format === 'word' ? 'qp-word' : 'qp-pdf')
    try {
      const req = buildRequest(confirm)
      const result = isPractical
        ? await printPracticalMut.mutateAsync(req)
        : await printTheoryMut.mutateAsync(req)

      const { outcome, message } = parseOutcome(result)

      if (outcome === 'ConfirmationRequired') {
        setActiveAction(null)
        setConfirmation({
          message: message || 'Questions are already printed. Do you want to reprint the same?',
          action: () => handleQuestionPaperPrint(format, true),
        })
        return
      }
      if (outcome === 'ScheduleNotSet') {
        showFailure('Resit Exam Not Scheduled', message || 'Resit Exam not yet Scheduled/Exam Rule not yet set!!')
        return
      }
      if (outcome === 'QuestionsNotAvailable') {
        showFailure('Questions Not Uploaded', message || 'Questions are not yet uploaded!!')
        return
      }
      if (outcome === 'Printed' || outcome === 'Reprinted') {
        if (format === 'pdf') {
          const file = isPractical
            ? await dlPracticalPdfMut.mutateAsync(buildRequest())
            : await dlTheoryPdfMut.mutateAsync(buildRequest())
          downloadFile(file.blob, file.filename, 'QuestionPaper.pdf')
        } else {
          const file = isPractical
            ? await dlPracticalWordMut.mutateAsync(buildRequest())
            : await dlTheoryWordMut.mutateAsync(buildRequest())
          downloadFile(file.blob, file.filename, 'QuestionPaper.doc')
        }
        showSuccess(
          'Question Paper Ready',
          message || (outcome === 'Reprinted' ? 'Question paper reprinted successfully.' : 'Question paper downloaded successfully.')
        )
        return
      }

      // Any outcome not listed above is a backend validation outcome; show its message
      showFailure('Could Not Print Question Paper', message || 'Question paper could not be generated.')
    } catch (error: any) {
      showFailure('Could Not Print Question Paper', extractApiErrorMessage(error, 'Failed to print question paper.'))
    } finally {
      setActiveAction(null)
    }
  }

  // 3. Delete Question Paper (DELETE /resit-question-print/{theory|practical} with confirm=false -> confirm=true)
  const handleQuestionPaperDelete = async (confirm = false) => {
    if (!canDeleteQuestionPaper || isWorking) return
    setFailurePopup(null)
    setActiveAction('qp-delete')
    try {
      const req = buildRequest(confirm)
      const res = isPractical
        ? await delPracticalMut.mutateAsync(req)
        : await delTheoryMut.mutateAsync(req)

      if (res.data === false && !confirm) {
        setActiveAction(null)
        setConfirmation({
          message: res.message || 'You are about to delete the resit QP set. Do you want to continue?',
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

  // 4. Download Answer Key — theory key, or the practical key for practical
  // units / the Practical side of a Combined unit (404 until that paper has
  // been printed; the server's message is shown as-is).
  const handleAnswerKeyDownload = async () => {
    if (!canGetAnswerKey || isWorking) return
    setFailurePopup(null)
    setActiveAction('answer-key')
    const label = isPractical ? 'Practical' : 'Theory'
    try {
      const file = await (isPractical ? dlPracticalAnswerKeyMut : dlAnswerKeyMut).mutateAsync(buildRequest())
      downloadFile(file.blob, file.filename, isPractical ? 'ResitPracticalAnswerKey.pdf' : 'AnswerKey.pdf')
      showSuccess('Answer Key Downloaded', `${label} answer key downloaded successfully.`)
    } catch (error: any) {
      showFailure('Download Failed', extractApiErrorMessage(error, `Failed to download ${label.toLowerCase()} answer key.`))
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
      const file = await dlAttendanceMut.mutateAsync(buildRequest())
      downloadFile(file.blob, file.filename, 'AttendanceSheet.pdf')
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
      const file = await dlCoverMut.mutateAsync(buildRequest())
      downloadFile(file.blob, file.filename, 'CoverLetter.pdf')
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
      const file = await dlConsolidatedMut.mutateAsync(buildRequest())
      downloadFile(file.blob, file.filename, 'ConsolidatedMarkSheet.pdf')
      showSuccess('Consolidated Mark Sheet Downloaded', 'Consolidated mark sheet downloaded successfully.')
    } catch (error: any) {
      showFailure('Download Failed', extractApiErrorMessage(error, 'Failed to download consolidated mark sheet.'))
    } finally {
      setActiveAction(null)
    }
  }

  // Tooltips & Hints
  const formHint = !formComplete ? 'Select Academic Intake and Course Unit first.' : ''
  const bookletHint = formHint || (!canPrint ? 'You do not have permission to print booklets.' : '')
  const qpPdfHint = formHint || (!canPrint ? 'You do not have permission to print question papers.' : '')
  const qpWordHint = formHint || (!canPrint ? 'You do not have permission to download question papers in Word.' : '')
  const qpDeleteHint = formHint || (!canDelete ? 'You do not have permission to delete question papers.' : '')
  const answerKeyHint = formHint
    || (!canGetAnswerKeyPermission ? 'You do not have permission to download answer key.' : '')
    || (isPractical ? 'Practical answer key — available once the practical question paper has been printed.' : '')
  const attendanceHint = formHint || (!canGetAttendancePermission ? 'You do not have permission to download attendance sheet.' : '')
  const coverLetterHint = formHint || (!canGetCoverLetterPermission ? 'You do not have permission to download cover letter.' : '')
  const consolidatedHint = formHint || (!canGetConsolidatedPermission ? 'You do not have permission to download consolidated mark sheet.' : '')

  return (
    <div className="page active">
      <div className="pg-hdr flex justify-between items-end">
        <div>
          <h1 className="pg-title">Resit Question Print</h1>
          <p className="pg-sub">Generate and download resit exam booklets, question papers, answer keys, attendance sheets, and cover letters.</p>
        </div>
        <PageHelpButton />
      </div>

      <div className="card mb-5">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 p-5">
          <div className="fg mb-0">
            <label className="lbl">Academic Intake <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder="— Select Intake —"
              value={selectedIntakeGuid}
              onChange={handleIntakeChange}
              disabled={intakesLoading}
              options={(intakes ?? []).map(i => ({
                value: i.intakeGuid,
                label: i.description || `Intake ${i.intakeCode}`,
              }))}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Programme <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder="— Select Programme —"
              value={selectedProgramGuid}
              onChange={handleProgramChange}
              disabled={scheduledUnitsQuery.isLoading || scheduledUnitsQuery.isError}
              options={programOptions.map(p => ({
                value: p.programGuid,
                label: codeName(p.programCode, p.programName),
              }))}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Semester <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder="— Select Semester —"
              value={selectedSemesterGuid}
              onChange={handleSemesterChange}
              disabled={!selectedProgramGuid || scheduledUnitsQuery.isLoading || scheduledUnitsQuery.isError}
              options={semesterOptions.map(s => ({
                value: s.semesterGuid,
                label: s.semesterName,
              }))}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Course Unit <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder="— Select Course Unit —"
              value={selectedCourseUnitGuid}
              onChange={handleCourseUnitChange}
              disabled={scheduledUnitsQuery.isLoading || scheduledUnitsQuery.isError}
              options={courseUnitOptions.map(u => ({
                value: u.courseUnitGuid,
                label: `${u.unitCode} - ${u.unitName}`,
              }))}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Question Bank Intake <span className="text-gray-400 text-xs">(Opt)</span></label>
            <SearchSelect
              placeholder="— Inherit from Academic —"
              value={selectedQPIntakeGuid}
              onChange={guid => {
                setSelectedQPIntakeGuid(guid)
                setFailurePopup(null)
              }}
              disabled={intakesLoading}
              options={(intakes ?? []).map(i => ({
                value: i.intakeGuid,
                label: i.description || `Intake ${i.intakeCode}`,
              }))}
            />
          </div>
        </div>

        {scheduledUnitsQuery.isError && (
          <div className="mx-5 mb-4 p-3.5 rounded-lg text-sm flex items-center justify-between gap-3" role="alert" style={{ background: 'var(--red-bg)', border: '1px solid var(--red-bd)', color: 'var(--red)' }}>
            <span>{extractApiErrorMessage(scheduledUnitsQuery.error, 'Could not load scheduled course units.')}</span>
            <button className="btn btn-neu btn-sm shrink-0" onClick={() => { void scheduledUnitsQuery.refetch() }} disabled={scheduledUnitsQuery.isFetching}>
              <i className={`lni ${scheduledUnitsQuery.isFetching ? 'lni-spinner lni-is-spinning' : 'lni-reload'}`}></i>
              {scheduledUnitsQuery.isFetching ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        )}
        {scheduledUnitsQuery.isSuccess && scheduledUnits.length === 0 && (
          <div className="mx-5 mb-4 p-3.5 rounded-lg text-sm text-gray-600 bg-slate-50 border border-slate-200" role="status">
            No scheduled course units
          </div>
        )}
        {preselectedCourseUnitGuid && scheduledUnitsQuery.isSuccess && scheduledUnits.length > 0 && !routeUnit && (
          <div className="mx-5 mb-4 p-3.5 rounded-lg text-sm" role="alert" style={{ background: 'var(--red-bg)', border: '1px solid var(--red-bd)', color: 'var(--red)' }}>
            This course unit is no longer scheduled in the active resit.
          </div>
        )}
        {selectedUnit && selectedUnitProgramCount > 1 && (
          <div className="mx-5 mb-4 p-3.5 rounded-lg text-sm text-blue-900 bg-blue-50 border border-blue-200" role="status">
            This unit is applied under {selectedUnitProgramCount} programs. Showing {selectedUnit.programName}. Change the program if needed. Practical print includes only the selected program&apos;s students; print once per program.
          </div>
        )}

        {selectedUnit && isCombinedUnit && (
          <div className="px-5 py-4 border-t border-gray-100 bg-slate-50 flex items-center gap-6">
            <span className="lbl mb-0">Print component</span>
            {(['Theory', 'Practical'] as const).map(type => (
              <label key={type} className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
                <input
                  type="radio"
                  name="resit-combined-unit-type"
                  checked={combinedType === type}
                  onChange={() => {
                    setCombinedType(type)
                    setFailurePopup(null)
                  }}
                  className="w-4 h-4 text-primary"
                />
                {type}
              </label>
            ))}
          </div>
        )}

        {formComplete && !canPrint && (
          <div className="mx-5 mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-sm flex items-center gap-2.5">
            <i className="lni lni-warning text-base text-amber-600 flex-shrink-0" />
            <span className="font-medium">You do not have permission to print resit exam materials.</span>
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
                <p className="text-xs text-gray-500 m-0">{selectedCourseUnitGuid ? `Type: ${effectiveType}` : 'Select a course unit'}</p>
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
                {activeAction === 'qp-pdf' ? 'Printing...' : 'QP Print (PDF)'}
              </button>

              <button
                className="flex flex-col items-center justify-center p-4 border rounded-xl gap-2 text-sm font-medium transition-all hover:border-primary hover:text-primary hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:shadow-none disabled:hover:text-gray-700 bg-slate-50 border-slate-200"
                onClick={() => handleQuestionPaperPrint('word')}
                disabled={!canPrintQuestionPaperWord || isWorking}
                title={qpWordHint}
              >
                <i className={`lni ${activeAction === 'qp-word' ? 'lni-spinner lni-is-spinning' : 'lni-wordpress'} text-3xl text-blue-500`}></i>
                {activeAction === 'qp-word' ? 'Downloading...' : 'QP Print in MS Word'}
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
                <p className="text-xs text-gray-500 m-0">Merge students &amp; download files</p>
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
                {activeAction === 'booklet' ? 'Printing...' : 'Print Booklet'}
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
