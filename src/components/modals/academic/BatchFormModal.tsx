'use client'
import { useEffect, useMemo, useState } from 'react'
import { ModalProps } from '../types'
import { SuccessPopup } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import DatePicker from '@/components/DatePicker'
import { BatchCreateInput, BatchUpdateInput, EMPTY_GUID } from '@/lib/api/academic/batch'
import { useBatch } from '@/hooks/academic/useBatches'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { useCurrentAcademicIntake, useIntake, useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { useSemestersForProgram } from '@/hooks/academic/useSemesters'
import { useSpecializationsDropdown } from '@/hooks/config/useStreams'
import { useBatchTimesDropdown } from '@/hooks/config/useBatchTimes'
import { useEmployeeDropdown } from '@/hooks/employee/useEmployees'
import { AuthError } from '@/lib/api/client'
import { FieldError } from '@/components/FieldError'
import { optionsLoadError } from '@/lib/loadError'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'

// Create and Edit share this form — same fields, just different prefill,
// locked fields, and which mutation runs on submit.
interface BatchFormModalProps extends ModalProps {
  mode: 'new' | 'edit'
  batchGuid: string | null
  createBatch: {
    mutate: (input: BatchCreateInput, options?: { onSuccess?: () => void; onError?: (error: Error) => void }) => void
    isPending: boolean
  }
  // Called after a successful create with the batch's intake. The list only
  // shows one intake at a time, so the page switches to it; otherwise a batch
  // made for the current or next intake seems not to have saved.
  onCreated?: (intakeGuid: string) => void
  updateBatch: {
    mutate: (variables: { guid: string; input: BatchUpdateInput }, options?: { onSuccess?: () => void; onError?: (error: Error) => void }) => void
    isPending: boolean
  }
}

// The backend compares dates as UTC calendar days (post-batch.md / put-batch.md).
function todayUtcYmd() {
  return new Date().toISOString().slice(0, 10)
}

function displayYmd(ymd: string) {
  return ymd ? ymd.split('-').reverse().join('/') : '—'
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// "2027-01-01" → "01-Jan-2027", the format the server's message uses.
function displayDdMmmYyyy(ymd: string) {
  const [y, m, d] = ymd.split('-')
  return `${d}-${MONTHS[+m - 1]}-${y}`
}

// An intake's earliest allowed date (post-intake.md "Earliest allowed date"):
// Fall (intakes = 2) → 1 Jan of financialYear; Spring (intakes = 1) → 1 Oct
// of the year before. null when the intake doesn't say which it is.
function earliestBatchStart(intake: { financialYear?: number; intakes?: number } | undefined): string | null {
  if (!intake?.financialYear) return null
  if (intake.intakes === 2) return `${intake.financialYear}-01-01`
  if (intake.intakes === 1) return `${intake.financialYear - 1}-10-01`
  return null
}

// The intake after a given one, as POST /batches derives it (post-batch.md):
// codes are YYYYS — Spring 20261 is followed by Fall 20262, and Fall 20262
// by Spring 20271 of the next year. null for a code in another shape.
function nextIntakeCode(code: number): number | null {
  const season = code % 10
  if (season === 1) return code + 1
  if (season === 2) return (Math.floor(code / 10) + 1) * 10 + 1
  return null
}

// Server "not found" messages (all HTTP 400) → the field the user should fix.
// The third value replaces the server's wording; null shows the server's own
// message under the field.
const NOT_FOUND_FIELDS: [RegExp, string, string | null][] = [
  [/intake not found/i,     'intakeGuid',    'This intake no longer exists, or has no month / financial year set. Pick another intake.'],
  // The picked intake isn't one create accepts: "Batches can only be created
  // for the current, next or admission intake." (validation_error), or the
  // current / admission intake isn't set up at all ("No current intake is
  // configured." not_found / "No admission intake is configured.") — all
  // shown as the server sends them.
  [/only be created for the current/i, 'intakeGuid', null],
  [/no (current|admission) intake is configured/i, 'intakeGuid', null],
  [/program not found/i,    'programGuid',   'This programme no longer exists. Pick another programme.'],
  [/semester not found/i,   'semesterGuid',  'This semester no longer exists. Pick another semester.'],
  [/stream not found/i,     'streamGuid',    'This specialization no longer exists. Pick another one.'],
  [/batch time not found/i, 'batchTimeGuid', 'This batch time no longer exists. Pick another batch time.'],
]

// Programme/Semester/Stream/Batch Time/Batch In-Charge/Intake are all real guids (BatchCreateInput/
// BatchUpdateInput in lib/api/academic/batch.ts). bInCharge/pHead come back as the all-zero sentinel
// guid from GET /batches/:guid when unassigned — treated as unset.
export function BatchFormModal({ isOpen, onClose, showToast, mode, batchGuid, createBatch, updateBatch, onCreated }: BatchFormModalProps) {
  const isEdit = mode === 'edit'
  const { data: batch, isLoading, isError, error } = useBatch(batchGuid, isOpen && isEdit)
  const [programGuid, setProgramGuid] = useState('')
  const [intakeGuid, setIntakeGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [streamGuid, setStreamGuid] = useState('')
  const [batchTimeGuid, setBatchTimeGuid] = useState('')
  const [inChargeGuid, setInChargeGuid] = useState('')
  const [pHeadGuid, setPHeadGuid] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [active, setActive] = useState(1)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [programSearch, setProgramSearch] = useState('')
  const [committedProgramSearch, setCommittedProgramSearch] = useState('')
  const [programPickerOpen, setProgramPickerOpen] = useState(false)
  const [streamSearch, setStreamSearch] = useState('')
  const [committedStreamSearch, setCommittedStreamSearch] = useState('')
  const [streamPickerOpen, setStreamPickerOpen] = useState(false)
  const [employeeSearch, setEmployeeSearch] = useState('')
  const [committedEmployeeSearch, setCommittedEmployeeSearch] = useState('')
  const [employeePickerOpen, setEmployeePickerOpen] = useState(false)

  const selectedIntake = useIntake(intakeGuid, isOpen && !!intakeGuid)

  const { data: programDropdownItems = [], isLoading: isProgramLoading, isError: programsFailed, error: programsError } = useProgramDropdown(undefined, isOpen)
  // Create offers exactly the intakes POST /batches accepts (post-batch.md,
  // 2026-11-18): the current intake, the next one after it (see
  // nextIntakeCode) and the admission intake, with the current one preselected.
  // There's no "next intake" endpoint, so all three are picked out of the
  // intakes dropdown by its flags. Edit keeps the batch's own (locked)
  // intake, whatever it is.
  const currentIntake = useCurrentAcademicIntake(isOpen && !isEdit)
  const { data: intakeDropdownItems = [] } = useIntakesDropdown(isOpen && !isEdit)
  const { data: specializationDropdownItems = [], isLoading: isSpecializationLoading, isError: streamsFailed, error: streamsError } = useSpecializationsDropdown(isOpen)
  const { data: employeeDropdownItems = [], isLoading: isEmployeesLoading, isError: employeesFailed, error: employeesError } = useEmployeeDropdown(isOpen)

  // A saved value the dropdown doesn't list (e.g. staff no longer approved)
  // keeps its label from the batch's own name fields.
  const programOptions = useMemo(() => {
    const arr = programDropdownItems.map(p => ({ value: p.programGuid, label: `${p.programName} (${p.programCode})` }))
    if (batch?.programName && programGuid === batch.programGuid && !arr.some(option => option.value === programGuid)) {
      arr.unshift({ value: programGuid, label: batch.programCode ? `${batch.programName} (${batch.programCode})` : batch.programName })
    }
    return arr
  }, [programDropdownItems, programGuid, batch])

  const intakeOptions = useMemo(() => {
    const toOption = (i: { intakeGuid: string; intakeCode: number; description: string }) => ({ value: i.intakeGuid, label: `${i.intakeCode} — ${i.description}` })
    if (isEdit) return selectedIntake.data ? [toOption(selectedIntake.data)] : []
    const current = intakeDropdownItems.find(i => i.currentIntake)
    const nextCode = current ? nextIntakeCode(current.intakeCode) : null
    const next = nextCode != null ? intakeDropdownItems.find(i => i.intakeCode === nextCode) : undefined
    const admission = intakeDropdownItems.find(i => i.currentAdmissionIntake)
    // One option per intake, tagged with every role it has (the admission
    // intake is often also the current or next one).
    const tagged = new Map<string, { item: typeof intakeDropdownItems[number]; tags: string[] }>()
    for (const [item, tag] of [[current, 'Current'], [next, 'Next'], [admission, 'Admission']] as const) {
      if (!item) continue
      const entry = tagged.get(item.intakeGuid) ?? { item, tags: [] }
      entry.tags.push(tag)
      tagged.set(item.intakeGuid, entry)
    }
    return [...tagged.values()]
      .sort((a, b) => a.item.intakeCode - b.item.intakeCode)
      .map(({ item, tags }) => ({ ...toOption(item), label: `${toOption(item).label} · ${tags.join(' & ')}` }))
  }, [isEdit, selectedIntake.data, intakeDropdownItems])

  const streamOptions = useMemo(() => {
    const arr = specializationDropdownItems.map(s => ({
      value: s.guid || s.streamGuid || '',
      label: s.name || s.streamName || '',
    }))
    if (batch?.streamName && streamGuid === batch.streamGuid && !arr.some(option => option.value === streamGuid)) {
      arr.unshift({ value: streamGuid, label: batch.streamName })
    }
    return arr
  }, [specializationDropdownItems, streamGuid, batch])

  const advisorOptions = useMemo(() => {
    const arr = employeeDropdownItems.map(e => ({ value: e.employeeGuid, label: e.displayName }))
    if (batch?.bInChargeName && inChargeGuid === batch.bInCharge && !arr.some(option => option.value === inChargeGuid)) {
      arr.unshift({ value: inChargeGuid, label: batch.bInChargeName })
    }
    if (batch?.pHeadName && pHeadGuid === batch.pHead && !arr.some(option => option.value === pHeadGuid)) {
      arr.unshift({ value: pHeadGuid, label: batch.pHeadName })
    }
    return arr
  }, [employeeDropdownItems, inChargeGuid, pHeadGuid, batch])

  const { data: semesters = [], isError: semestersFailed, error: semestersError } = useSemestersForProgram(programGuid, !!programGuid)

  const { data: batchTimes = [], isLoading: isBatchTimesLoading, isError: batchTimesFailed, error: batchTimesError } = useBatchTimesDropdown(isOpen)

  const semesterOptions  = semesters.map(s => ({ value: s.semesterGuid, label: s.semName }))
  const batchTimeOptions = batchTimes.map(b => ({ value: b.batchTimeGuid, label: b.batchTime }))
  const advisorOptionsList = advisorOptions

  const [saved, setSaved] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setCommittedProgramSearch(programSearch.trim()), 300)
    return () => clearTimeout(timer)
  }, [programSearch])

  useEffect(() => {
    const timer = setTimeout(() => setCommittedStreamSearch(streamSearch.trim()), 300)
    return () => clearTimeout(timer)
  }, [streamSearch])

  useEffect(() => {
    const timer = setTimeout(() => setCommittedEmployeeSearch(employeeSearch.trim()), 300)
    return () => clearTimeout(timer)
  }, [employeeSearch])

  // Every field prefills from the fetched record on Edit — GET returns real
  // guids for all of Programme/Semester/Stream/Batch Time/Intake/In-Charge.
  useEffect(() => {
    if (!isOpen) return
    if (isEdit && batch) {
      setProgramGuid(batch.programGuid)
      setIntakeGuid(batch.intakeGuid)
      setSemesterGuid(batch.semesterGuid)
      setStreamGuid(batch.streamGuid)
      setBatchTimeGuid(batch.batchTimeGuid)
      setInChargeGuid(batch.bInCharge && batch.bInCharge !== EMPTY_GUID ? batch.bInCharge : '')
      setPHeadGuid(batch.pHead && batch.pHead !== EMPTY_GUID ? batch.pHead : '')
      setStartDate(batch.bStartDate ? batch.bStartDate.slice(0, 10) : '')
      setEndDate(batch.bEndDate ? batch.bEndDate.slice(0, 10) : '')
      setActive(batch.active ?? 1)
      setErrors({})
    } else if (!isEdit) {
      setProgramGuid(''); setIntakeGuid(''); setSemesterGuid(''); setStreamGuid(''); setBatchTimeGuid(''); setInChargeGuid('')
      setPHeadGuid('')
      setStartDate(''); setEndDate(''); setActive(1); setErrors({})
    }
  }, [isOpen, isEdit, batch])

  // Preselect the current intake on create as soon as it loads. Must stay after
  // the effect above: when the intakes are already loaded both run on opening,
  // and its reset would otherwise empty the box again.
  useEffect(() => {
    if (isOpen && !isEdit && !intakeGuid && currentIntake.data) setIntakeGuid(currentIntake.data.intakeGuid)
  }, [isOpen, isEdit, intakeGuid, currentIntake.data])

  // put-batch.md "ended-batch" rule: once the current end date is before
  // today (UTC), the only accepted edit is extending bEndDate past today with
  // every other field unchanged. Lock everything else so the user can't build
  // an update the server will reject.
  const originalEnd = isEdit && batch?.bEndDate ? batch.bEndDate.slice(0, 10) : ''
  const isEnded = !!originalEnd && originalEnd < todayUtcYmd()

  // Acd-013 (post-batch.md / put-batch.md): bStartDate can't be before the
  // intake's earliest allowed date. On edit it's only checked when the start
  // date changes, so an older batch can still be edited as is.
  const minStart = earliestBatchStart(selectedIntake.data)
  const originalStart = isEdit && batch?.bStartDate ? batch.bStartDate.slice(0, 10) : ''
  const startChanged = !isEdit || startDate !== originalStart
  const enforceMinStart = !!minStart && (startChanged || originalStart >= minStart)

  // Ask before ✕ / Cancel / browser Back throw away changes. Create is ready
  // once the current intake (preselected) has loaded; Edit once the record has.
  const guard = useUnsavedChangesGuard({
    isOpen,
    saved,
    ready: isEdit ? !!batch : !currentIntake.isLoading,
    snapshot: JSON.stringify({ programGuid, intakeGuid, semesterGuid, streamGuid, batchTimeGuid, inChargeGuid, pHeadGuid, startDate, endDate, active }),
    onDiscard: () => handleClose(),
  })

  if (!isOpen) return null

  function clearError(field: string) {
    setErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev))
  }

  function handleClose() {
    setSaved(false); setFailure(null)
    setProgramGuid(''); setIntakeGuid(''); setSemesterGuid(''); setStreamGuid(''); setBatchTimeGuid(''); setInChargeGuid('')
    setPHeadGuid('')
    setStartDate(''); setEndDate(''); setActive(1); setErrors({})
    onClose()
  }

  function validate() {
    const e: Record<string, string> = {}
    if (!programGuid)    e.programGuid = 'Please select a Programme'
    if (!intakeGuid)     e.intakeGuid = isEdit || currentIntake.data || intakeOptions.length
      ? 'Please select an Intake'
      : currentIntake.isError
        ? 'The current intake couldn’t be loaded. Reload the page and try again.'
        : 'No intake is set as the current intake. Set one in Intake Master first.'
    if (!semesterGuid)   e.semesterGuid = 'Please select a Semester'
    if (!streamGuid)     e.streamGuid = 'Please select a Specialization'
    if (!batchTimeGuid)  e.batchTimeGuid = 'Please select a Batch Time'
    if (!inChargeGuid)   e.inChargeGuid = 'Please select a Batch In-Charge'
    // Create rejects an intake without Month / FinancialYear as "Intake not
    // found." — catch it here with a clearer reason.
    const intake = selectedIntake.data
    if (!isEdit && intakeGuid && intake && (!intake.month || !intake.financialYear)) {
      e.intakeGuid = 'This intake has no month or financial year set. Update it in Intake Master first.'
    }
    // Both dates are optional on create and edit (post-batch.md / put-batch.md,
    // 2026-11-18). On edit an omitted date keeps the stored one rather than
    // clearing it, so clearing a saved date is refused here instead of
    // silently doing nothing. End must be strictly after start, checked on
    // the dates the batch will end up with.
    if (isEdit && !startDate && originalStart) e.startDate = 'A saved start date can’t be removed. Pick a new date instead.'
    else if (startDate && minStart && startChanged && startDate < minStart) e.startDate = `Start date can't be before ${displayDdMmmYyyy(minStart)} for this intake`
    if (isEdit && !endDate && originalEnd) e.endDate = 'A saved end date can’t be removed. Pick a new date instead.'
    const resultingStart = startDate || originalStart
    const resultingEnd = endDate || originalEnd
    if (!e.endDate && resultingStart && resultingEnd && resultingEnd <= resultingStart) e.endDate = 'End date must be after the start date'
    if (isEnded && (!endDate || endDate <= todayUtcYmd())) {
      e.endDate = 'This batch has ended. Extend the end date to a date after today to save.'
    }
    setErrors(e)
    scrollToFirstError(e)
    return Object.keys(e).length === 0
  }

  function handleSubmit() {
    if (!validate()) return
    const input: BatchCreateInput = {
      programGuid,
      semesterGuid,
      streamGuid,
      batchTimeGuid,
      bStartDate: startDate ? `${startDate}T00:00:00` : null,
      bEndDate: endDate ? `${endDate}T00:00:00` : null,
      bInCharge: inChargeGuid,
      intakeGuid,
      pHead: pHeadGuid || null,
      active,
    }
    // An ended batch must send stream / start / in-charge / head back exactly
    // as stored (the server compares them), so use the raw fetched values
    // rather than the form's normalised copies (e.g. all-zero guid → null).
    if (isEnded && batch) {
      input.streamGuid = batch.streamGuid
      input.bStartDate = batch.bStartDate
      input.bInCharge = batch.bInCharge
      input.pHead = batch.pHead
    }
    const onSuccess = () => {
      setSaved(true)
      if (!isEdit) onCreated?.(intakeGuid)
    }
    const onError = (error: Error) => {
      // A 400 validation_error carries every problem in errors[]; message is
      // only the first. Field-level ones go back onto the form under their
      // field instead of a dead-end popup; anything left over is shown as-is.
      const messages = error instanceof AuthError && error.errors?.length ? error.errors : [error.message || '']
      const fieldErrors: Record<string, string> = {}
      const unmatched: string[] = []
      for (const msg of messages) {
        const fieldHit = NOT_FOUND_FIELDS.find(([re]) => re.test(msg))
        if (fieldHit) fieldErrors[fieldHit[1]] = fieldHit[2] ?? msg
        else if (/start ?date cannot be before/i.test(msg)) fieldErrors.startDate = msg
        else if (/end ?date must be after/i.test(msg)) fieldErrors.endDate = 'End date must be after the start date'
        else if (msg) unmatched.push(msg)
      }
      if (Object.keys(fieldErrors).length) {
        setErrors(prev => ({ ...prev, ...fieldErrors }))
        scrollToFirstError(fieldErrors)
      }
      if (unmatched.length === 0 && Object.keys(fieldErrors).length) return
      const message = unmatched.some(m => /batch already exists/i.test(m))
        ? 'A batch already exists for this programme, intake and batch time combination.'
        : unmatched.join(' ') || `Failed to ${isEdit ? 'update' : 'create'} batch. Please try again.`
      setFailure(message)
    }

    if (isEdit && batchGuid) {
      updateBatch.mutate({ guid: batchGuid, input }, { onSuccess, onError })
    } else {
      createBatch.mutate(input, { onSuccess, onError })
    }
  }

  const isPending = isEdit ? updateBatch.isPending : createBatch.isPending

  if (saved) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <SuccessPopup
            title={isEdit ? 'Batch Updated!' : 'Batch Added!'}
            subtitle={isEdit ? 'The batch details have been saved successfully.' : 'The new batch has been added successfully.'}
            onClose={handleClose}
          />
        </div>
      </div>
    )
  }

  if (failure) {
    return (
      <>
      {guard.dialog}
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <FailurePopup
            title={isEdit ? "Couldn't Update Batch" : "Couldn't Add Batch"}
            subtitle={failure}
            onClose={() => setFailure(null)}
          />
        </div>
      </div>
      </>
    )
  }

  if (isEdit && isError) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400, padding: 24, textAlign: 'center' }}>
          <div style={{ fontSize: 24, marginBottom: 12, color: 'var(--red)' }}><i className="lni lni-warning"></i></div>
          <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>Couldn&apos;t Load Batch</div>
          <div style={{ color: 'var(--g500)', marginBottom: 20 }}>
            {error instanceof AuthError ? (error.message || 'Failed to load batch details.') : 'Failed to load batch details.'}
          </div>
          <button className="btn btn-neu" onClick={handleClose}>Close</button>
        </div>
      </div>
    )
  }

  if (isEdit && (isLoading || !batch)) {
    return (
      <div className="modal-overlay open" id="edit-batch-modal">
        <div className="modal modal-xl" onClick={e => e.stopPropagation()}>
          <div className="modal-hdr modal-hdr-blue">
            <div className="modal-title"><i className="lni lni-pencil"></i> Edit Batch</div>
            <button className="modal-close" onClick={handleClose}><i className="lni lni-close"></i></button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 180 }}>
            <span style={{ color: 'var(--g400)' }}>Loading batch details…</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
    <div className="modal-overlay open" id={isEdit ? 'edit-batch-modal' : 'new-batch-modal'}>
      <div className="modal modal-xl" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title">
            <i className={`lni ${isEdit ? 'lni-pencil' : 'lni-users'}`}></i> {isEdit ? `Edit Batch — ${batch!.batchCode}` : 'Create New Batch'}
          </div>
          <button className="modal-close" onClick={guard.requestClose}><i className="lni lni-close"></i></button>
        </div>

        <div className="g3">
          {isEnded && (
            <div className="warn-box" role="note" style={{ gridColumn: '1 / -1' }}>
              <i className="lni lni-timer" aria-hidden="true" style={{ marginTop: 2 }}></i>
              <span>
                This batch ended on <strong>{displayYmd(originalEnd)}</strong>. To reactivate it, set a new
                end date after today. Other details can&apos;t be changed while the batch has ended.
              </span>
            </div>
          )}
          {/* Intake/Programme/Semester/Batch Time are locked on Edit — the
              batch's students are already enrolled against this exact
              combination, so changing any of them here would silently
              re-scope an existing cohort rather than create a new one.
              Still prefilled and still sent in the update payload as-is,
              just not user-editable. */}
          <div className="fg">
            <div className="lbl">Intake <span className="req">*</span></div>
            <SearchSelect
              placeholder={isEdit || currentIntake.isLoading || currentIntake.data || intakeOptions.length
                ? '— Select intake —'
                : currentIntake.isError ? 'Couldn’t load the current intake' : 'No current intake set'}
              options={intakeOptions}
              value={intakeGuid}
              disabled={isEdit}
              isLoading={!isEdit && currentIntake.isLoading}
              onChange={isEdit ? undefined : (val => { setIntakeGuid(val); if (errors.intakeGuid) setErrors(p => ({ ...p, intakeGuid: '' })) })}
            />
            {errors.intakeGuid
              ? <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.intakeGuid}</p>
              : !isEdit && <p className="text-xs text-g500 mt-1">Batches can be created for the current, next or admission intake.</p>}
            {!errors.intakeGuid && <FieldError msg={isEdit
              ? optionsLoadError('the intake', selectedIntake.isError, selectedIntake.error)
              : optionsLoadError('intakes', currentIntake.isError, currentIntake.error)} />}
          </div>
          <div className="fg">
            <div className="lbl">Programme <span className="req">*</span></div>
            <SearchSelect
              placeholder="— Select programme —"
              options={programOptions}
              value={programGuid}
              disabled={isEdit}
              isLoading={isProgramLoading}
              onChange={isEdit ? undefined : (val => { setProgramGuid(val); setSemesterGuid(''); if (errors.programGuid) setErrors(p => ({ ...p, programGuid: '' })) })}
            />
            {errors.programGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.programGuid}</p>}
            {!errors.programGuid && <FieldError msg={optionsLoadError('programmes', programsFailed, programsError)} />}
          </div>
          <div className="fg">
            <div className="lbl">Semester <span className="req">*</span></div>
            <SearchSelect placeholder={programGuid ? '— Select semester —' : 'Select a programme first'} options={semesterOptions} value={semesterGuid} disabled={isEdit} onChange={isEdit ? undefined : (val => { setSemesterGuid(val); if (errors.semesterGuid) setErrors(p => ({ ...p, semesterGuid: '' })) })} />
            {errors.semesterGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.semesterGuid}</p>}
            {!errors.semesterGuid && <FieldError msg={optionsLoadError('semesters', semestersFailed, semestersError)} />}
          </div>
          <div className="fg">
            <div className="lbl">Specialization <span className="req">*</span></div>
            <SearchSelect
              placeholder="— Select specialization —"
              options={streamOptions}
              value={streamGuid}
              disabled={isEnded}
              isLoading={isSpecializationLoading}
              onChange={isEnded ? undefined : (val => { setStreamGuid(val); clearError('streamGuid') })}
            />
            {errors.streamGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.streamGuid}</p>}
            {!errors.streamGuid && <FieldError msg={optionsLoadError('specializations', streamsFailed, streamsError)} />}
          </div>
          <div className="fg">
            <div className="lbl">Batch Time <span className="req">*</span></div>
            <SearchSelect placeholder="— Select batch time —" options={batchTimeOptions} value={batchTimeGuid} disabled={isEdit} isLoading={isBatchTimesLoading} onChange={isEdit ? undefined : (val => { setBatchTimeGuid(val); if (errors.batchTimeGuid) setErrors(p => ({ ...p, batchTimeGuid: '' })) })} />
            {errors.batchTimeGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.batchTimeGuid}</p>}
            {!errors.batchTimeGuid && <FieldError msg={optionsLoadError('batch times', batchTimesFailed, batchTimesError)} />}
          </div>
          <div className="fg">
            <div className="lbl">Batch In-Charge <span className="req">*</span></div>
            <SearchSelect
              placeholder="— Select faculty member —"
              options={advisorOptionsList}
              value={inChargeGuid}
              disabled={isEnded}
              isLoading={isEmployeesLoading}
              onChange={isEnded ? undefined : (val => { setInChargeGuid(val); clearError('inChargeGuid') })}
            />
            {errors.inChargeGuid && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.inChargeGuid}</p>}
            {!errors.inChargeGuid && <FieldError msg={optionsLoadError('staff', employeesFailed, employeesError)} />}
          </div>
          <div className="fg">
            <div className="lbl">Programme Head</div>
            <SearchSelect
              placeholder="— Select faculty member —"
              options={advisorOptionsList}
              value={pHeadGuid}
              disabled={isEnded}
              isLoading={isEmployeesLoading}
              onChange={isEnded ? undefined : setPHeadGuid}
            />
            <FieldError msg={optionsLoadError('staff', employeesFailed, employeesError)} />
          </div>
          <div className="fg">
            <div className="lbl">Start Date</div>
            {isEnded
              // DatePicker has no disabled mode — show the locked value read-only.
              ? <input className="ctrl" readOnly value={displayYmd(startDate)} style={{ background: 'var(--surface)', color: 'var(--g700)', cursor: 'default' }} aria-label="Start date (locked)" />
              : <DatePicker
                  value={startDate}
                  onChange={v => { setStartDate(v); clearError('startDate'); clearError('endDate') }}
                  minYmd={enforceMinStart ? minStart ?? undefined : undefined}
                  rangeMessage={minStart ? `Start date can't be before ${displayDdMmmYyyy(minStart)} for this intake` : undefined}
                  hasError={!!errors.startDate}
                />}
            {errors.startDate && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.startDate}</p>}
          </div>
          <div className="fg">
            <div className="lbl">End Date</div>
            <DatePicker value={endDate} onChange={v => { setEndDate(v); clearError('endDate') }} hasError={!!errors.endDate} />
            {errors.endDate && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.endDate}</p>}
          </div>
          {isEdit && (
            <div className="fg">
              <div className="lbl">Status <span className="req">*</span></div>
              <div className="flex items-center gap-4 mt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="batchStatus" checked={active === 1} onChange={() => setActive(1)} />
                  <span>Active</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="batchStatus" checked={active === 0} onChange={() => setActive(0)} />
                  <span>Inactive</span>
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-neu" onClick={guard.requestClose}>Cancel</button>
          <button className="btn btn-primary" disabled={isPending} onClick={handleSubmit}>
            <i className="lni lni-checkmark"></i> {isPending ? (isEdit ? 'Updating…' : 'Creating…') : (isEdit ? 'Update Batch' : 'Create Batch')}
          </button>
        </div>
      </div>
    </div>
    {guard.dialog}
    </>
  )
}
