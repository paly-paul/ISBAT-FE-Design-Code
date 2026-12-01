'use client'

import { useMemo, useState } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { Toast } from '@/components/Toast'
import { useCurrentAcademicIntake, useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useUePrintPermissions } from '@/hooks/assessment/useUePrintPermissions'
import {
  useDownloadUeBookletPdf,
  useDownloadUeQuestionTheoryWord,
  usePrintUeBooklet,
  usePrintUeQuestionTheory,
  useUeMaterialPrintPrograms,
  useUeMaterialPrintSemesters,
  useUeQuestionPrintCourseUnits,
} from '@/hooks/assessment/useUeMaterialPrint'
import {
  useDeleteUeQuestionPractical,
  useDownloadUeQuestionPracticalWord,
  usePrintUeQuestionPractical,
} from '@/hooks/assessment/useUePracticalPrint'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { UE_TYPE, UePrintParams, UeQuestionPrintCourseUnit } from '@/lib/api/assessment/ueMaterialPrint'
import { UePracticalPrintParams } from '@/lib/api/assessment/uePracticalPrint'

type EffectiveType = 'Theory' | 'Practical' | 'Project'

const MATERIAL_PRINT_UNIT_TYPES = ['Theory', 'Practical', 'Combined', 'Project']
const OUTCOME_NAMES = ['Printed', 'Reprinted', 'ExamRuleNotSet', 'QuestionsNotAvailable', 'ConfirmationRequired'] as const
type QpOutcome = typeof OUTCOME_NAMES[number]

function getUnitType(value?: string | null): EffectiveType | 'Combined' {
  switch ((value ?? '').trim().toLowerCase()) {
    case 'practical': return 'Practical'
    case 'project': return 'Project'
    case 'combined': return 'Combined'
    default: return 'Theory'
  }
}

function resolveMaterialUnitType(unit: UeQuestionPrintCourseUnit | null): EffectiveType | 'Combined' {
  if (!unit) return 'Theory'
  const allowed = unit.allowedUeTypes
  if (Array.isArray(allowed) && allowed.length > 0) {
    const hasTheory = allowed.includes(UE_TYPE.Theory)
    const hasPractical = allowed.includes(UE_TYPE.Practical)
    if (hasTheory && hasPractical) return 'Combined'
    if (hasPractical) return 'Practical'
    if (hasTheory) return 'Theory'
  }
  return getUnitType(unit.unitTypeName)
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
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [combinedType, setCombinedType] = useState<'Theory' | 'Practical'>('Theory')
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void } | null>(null)

  const showToast = (msg: string, type = '') => {
    setToast({ msg, type })
    window.setTimeout(() => setToast(null), 3500)
  }

  // Silent Intake Resolution per specification: no intake dropdown rendered
  const { data: currentIntake } = useCurrentAcademicIntake()
  const { data: dropdownIntakes } = useIntakesDropdown()
  const intakeGuid = currentIntake?.intakeGuid
    || (dropdownIntakes ?? []).find(i => i.currentIntake)?.intakeGuid
    || (dropdownIntakes && dropdownIntakes.length > 0 ? dropdownIntakes[0].intakeGuid : '')

  // Dropdown Queries
  const { data: programs, isLoading: programsLoading } = useUeMaterialPrintPrograms()
  const { data: semesters, isLoading: semestersLoading } = useUeMaterialPrintSemesters(programGuid || null)
  const { data: courseUnits = [], isLoading: unitsLoading } = useUeQuestionPrintCourseUnits(
    programGuid,
    semesterGuid,
    Boolean(programGuid && semesterGuid && perms.canGet),
    intakeGuid,
    MATERIAL_PRINT_UNIT_TYPES
  )

  const selectedUnitRow = useMemo(() => {
    if (!courseUnitGuid) return null
    return courseUnits.find(unit =>
      unit.courseUnitGuid?.toLowerCase() === courseUnitGuid.toLowerCase()
    ) ?? null
  }, [courseUnitGuid, courseUnits])

  const selectedUnitType = useMemo(() => resolveMaterialUnitType(selectedUnitRow), [selectedUnitRow])
  const effectiveType: EffectiveType = selectedUnitType === 'Combined' ? combinedType : selectedUnitType

  // Strict Section 2 permission checks (assessment.uematerialprint.*):
  const formComplete = Boolean(programGuid && semesterGuid && courseUnitGuid)
  const canUseBookletAction = perms.canPrintBooklet || perms.canGetBooklet
  const canUseQpAction = perms.canPrint || perms.canGet
  const hasAnyPrintPermission =
    perms.canGet || perms.canPrint || perms.canDelete || perms.canPrintBooklet || perms.canGetBooklet

  const canPrintBooklet = formComplete && Boolean(intakeGuid) && canUseBookletAction && effectiveType !== 'Practical'
  const canPrintQuestionPaper = formComplete && Boolean(intakeGuid) && canUseQpAction && effectiveType !== 'Project'
  const canDeletePracticalQp = formComplete && Boolean(intakeGuid) && effectiveType === 'Practical' && perms.canDelete

  // Mutations
  const printBooklet = usePrintUeBooklet()
  const downloadBooklet = useDownloadUeBookletPdf()
  const printTheory = usePrintUeQuestionTheory()
  const downloadTheoryWord = useDownloadUeQuestionTheoryWord()
  const printPractical = usePrintUeQuestionPractical()
  const downloadPracticalWord = useDownloadUeQuestionPracticalWord()
  const deletePractical = useDeleteUeQuestionPractical()

  const isWorking = printBooklet.isPending || downloadBooklet.isPending ||
    printTheory.isPending || downloadTheoryWord.isPending ||
    printPractical.isPending || downloadPracticalWord.isPending ||
    deletePractical.isPending

  const request = (confirm = false): UePrintParams => ({
    programGuid,
    semesterGuid,
    courseUnitGuid,
    intakeGuid,
    confirm,
  })

  const practicalRequest = (confirm = false): UePracticalPrintParams => ({
    programGuid,
    semesterGuid,
    courseUnitGuid,
    intakeGuid,
    streamGuid: selectedUnitRow?.streamGuid ?? null,
    confirm,
  })

  const reset = () => {
    setProgramGuid('')
    setSemesterGuid('')
    setCourseUnitGuid('')
    setCombinedType('Theory')
    setValidationError(null)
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
    setValidationError(null)
    try {
      if (!perms.canPrintBooklet) {
        const file = await downloadBooklet.mutateAsync(request())
        download(file.blob, file.filename, 'Booklet.pdf')
        showToast('Booklet downloaded successfully.', 'success')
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
      showToast(
        result.message || (
          result.wasReprint
            ? 'Booklet reprinted successfully.'
            : perms.canGetBooklet
              ? 'Booklet downloaded successfully.'
              : 'Booklet printed successfully.'
        ),
        'success'
      )
    } catch (error: any) {
      const errMsg = extractApiErrorMessage(error, 'Failed to print booklet.')
      setValidationError(errMsg)
      showToast(errMsg, 'error')
    }
  }

  // QP Print in MS Word (Theory & Practical)
  const handleQuestionPaperPrint = async (confirm = false) => {
    if (!canPrintQuestionPaper || isWorking) return
    setValidationError(null)
    try {
      if (!perms.canPrint) {
        const file = effectiveType === 'Practical'
          ? await downloadPracticalWord.mutateAsync(practicalRequest())
          : await downloadTheoryWord.mutateAsync(request())
        download(file.blob, file.filename, 'QuestionPaper.doc')
        showToast('Question paper downloaded successfully.', 'success')
        return
      }

      const result = effectiveType === 'Practical'
        ? await printPractical.mutateAsync(practicalRequest(confirm))
        : await printTheory.mutateAsync(request(confirm))

      const { outcome, message } = parseOutcome(result)

      if (outcome === 'ConfirmationRequired') {
        setConfirmation({
          message: message || 'Questions are already printed. Do you want to reprint the same?',
          action: () => handleQuestionPaperPrint(true),
        })
        return
      }
      if (outcome === 'ExamRuleNotSet') {
        const msg = message || 'University Exam not yet Scheduled!!'
        setValidationError(msg)
        showToast(msg, 'error')
        return
      }
      if (outcome === 'QuestionsNotAvailable') {
        const msg = message || 'Questions are not yet uploaded!!'
        setValidationError(msg)
        showToast(msg, 'error')
        return
      }
      if (outcome === 'Printed' || outcome === 'Reprinted') {
        setValidationError(null)
        if (perms.canGet) {
          const file = effectiveType === 'Practical'
            ? await downloadPracticalWord.mutateAsync(practicalRequest())
            : await downloadTheoryWord.mutateAsync(request())
          download(file.blob, file.filename, 'QuestionPaper.doc')
        }
        showToast(
          message || (
            outcome === 'Reprinted'
              ? 'Question paper reprinted successfully.'
              : perms.canGet
                ? 'Question paper downloaded successfully.'
                : 'Question paper printed successfully.'
          ),
          'success'
        )
        return
      }

      if (perms.canGet) {
        const file = effectiveType === 'Practical'
          ? await downloadPracticalWord.mutateAsync(practicalRequest())
          : await downloadTheoryWord.mutateAsync(request())
        download(file.blob, file.filename, 'QuestionPaper.doc')
      }
      showToast(message || (perms.canGet ? 'Question paper downloaded successfully.' : 'Question paper printed successfully.'), 'success')
    } catch (error: any) {
      const errMsg = extractApiErrorMessage(error, 'Failed to print question paper.')
      setValidationError(errMsg)
      showToast(errMsg, 'error')
    }
  }

  // Delete Practical QP (Practical only)
  const handleDeletePracticalQP = async (confirm = false) => {
    if (!canDeletePracticalQp || isWorking) return
    setValidationError(null)
    try {
      const res = await deletePractical.mutateAsync(practicalRequest(confirm))
      if (res.data === false && !confirm) {
        setConfirmation({
          message: res.message || 'You are about to delete the QP set. Do you want to continue?',
          action: () => handleDeletePracticalQP(true),
        })
        return
      }
      if (res.data === true || confirm) {
        showToast(res.message || 'Deleted successfully......!', 'success')
      }
    } catch (error: any) {
      const errMsg = extractApiErrorMessage(error, 'Could not delete....!')
      setValidationError(errMsg)
      showToast(errMsg, 'error')
    }
  }

  const bookletHint = !formComplete
    ? 'Select Programme, Semester and Course Unit first.'
    : !intakeGuid
      ? 'Academic intake could not be determined. Please refresh.'
      : !canUseBookletAction
        ? 'You do not have permission to print or download booklets.'
        : effectiveType === 'Practical'
          ? 'Booklet print is not supported for practical units yet.'
          : ''

  const qpHint = !formComplete
    ? 'Select Programme, Semester and Course Unit first.'
    : !intakeGuid
      ? 'Academic intake could not be determined. Please refresh.'
      : !canUseQpAction
        ? 'You do not have permission to print or download question papers.'
        : ''

  return (
    <div className="page active">
      <div className="pg-hdr">
        <div>
          <h1 className="pg-title">University Exam Material Print</h1>
          <p className="pg-sub">A leaner, unit-type-agnostic print console for Theory, Practical, Combined, and Project units.</p>
        </div>
      </div>

      <div className="card mb-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-5">
          <div className="fg mb-0">
            <label className="lbl">Programme <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder="— Select Programme —"
              value={programGuid}
              onChange={guid => {
                setProgramGuid(guid)
                setSemesterGuid('')
                setCourseUnitGuid('')
                setCombinedType('Theory')
                setValidationError(null)
              }}
              disabled={programsLoading}
              options={(programs ?? []).map((p: any) => ({
                value: p.programGuid,
                label: p.programName,
              }))}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Semester <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder="— Select Semester —"
              value={semesterGuid}
              onChange={guid => {
                setSemesterGuid(guid)
                setCourseUnitGuid('')
                setCombinedType('Theory')
                setValidationError(null)
              }}
              disabled={!programGuid || semestersLoading}
              options={(semesters ?? []).map((s: any) => ({
                value: s.semesterGuid,
                label: s.semName,
              }))}
            />
          </div>
          <div className="fg mb-0">
            <label className="lbl">Course Unit <span className="text-red-500">*</span></label>
            <SearchSelect
              placeholder={perms.canGet ? '— Select Course Unit —' : 'No view permission'}
              value={courseUnitGuid}
              onChange={guid => {
                setCourseUnitGuid(guid)
                setCombinedType('Theory')
                setValidationError(null)
              }}
              disabled={!semesterGuid || unitsLoading || !perms.canGet}
              options={(courseUnits ?? []).map(unit => ({
                value: unit.courseUnitGuid,
                label: `${unit.courseUnitCode} - ${unit.courseUnitName}${unit.unitTypeName ? ` (${unit.unitTypeName})` : ''}`,
              }))}
            />
          </div>
        </div>

        {selectedUnitType === 'Combined' && (
          <div className="px-5 py-4 border-t border-gray-100 bg-slate-50 flex items-center gap-6">
            <span className="lbl mb-0">Select Exam Component:</span>
            {(['Theory', 'Practical'] as const).map(type => (
              <label key={type} className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
                <input
                  type="radio"
                  name="combined-unit-type"
                  value={type}
                  checked={combinedType === type}
                  onChange={() => setCombinedType(type)}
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

        {validationError && (
          <div className="mx-5 mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <i className="lni lni-warning text-base text-red-500 flex-shrink-0" />
              <span className="font-medium">{validationError}</span>
            </div>
            <button
              type="button"
              className="text-red-400 hover:text-red-700 p-1 rounded transition-colors"
              onClick={() => setValidationError(null)}
              title="Dismiss"
            >
              <i className="lni lni-close text-xs" />
            </button>
          </div>
        )}

        <div className="p-5 pt-0 flex flex-wrap gap-3">
          <button
            className="btn btn-primary"
            onClick={() => handleBookletPrint()}
            disabled={!canPrintBooklet || isWorking}
            title={bookletHint}
          >
            <i className={`lni ${printBooklet.isPending || downloadBooklet.isPending ? 'lni-spinner lni-is-spinning' : 'lni-printer'}`} />
            {printBooklet.isPending || downloadBooklet.isPending
              ? ' Printing...'
              : !perms.canPrintBooklet && perms.canGetBooklet
                ? ' Booklet PDF'
                : ' Print (Booklet)'}
          </button>

          {effectiveType !== 'Project' && (
            <button
              className="btn btn-neu"
              onClick={() => handleQuestionPaperPrint()}
              disabled={!canPrintQuestionPaper || isWorking}
              title={qpHint}
            >
              <i className={`lni ${printTheory.isPending || downloadTheoryWord.isPending || printPractical.isPending || downloadPracticalWord.isPending ? 'lni-spinner lni-is-spinning' : 'lni-download'}`} />
              {printTheory.isPending || downloadTheoryWord.isPending || printPractical.isPending || downloadPracticalWord.isPending
                ? ' Downloading...'
                : !perms.canPrint && perms.canGet
                  ? ' QP Word'
                  : ' QP Print in MS Word'}
            </button>
          )}

          {effectiveType === 'Practical' && (
            <button
              className="btn btn-danger"
              onClick={() => handleDeletePracticalQP()}
              disabled={!canDeletePracticalQp || isWorking}
              title={!perms.canDelete ? 'You do not have permission to delete question papers.' : ''}
            >
              <i className="lni lni-trash-can" /> Delete Practical QP
            </button>
          )}

          <button className="btn btn-neu" onClick={reset} disabled={isWorking}>
            <i className="lni lni-reload" /> Refresh
          </button>
        </div>
      </div>

      {confirmation && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }} onClick={() => setConfirmation(null)}>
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

      <Toast toast={toast} />
    </div>
  )
}
