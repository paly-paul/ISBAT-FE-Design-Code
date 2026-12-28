'use client'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { PageHelpButton } from '@/components/HelpPanel'
import { FieldError } from '@/components/FieldError'
import { optionsLoadError, studentLoadErrorMessage } from '@/lib/loadError'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { SearchSelect } from '@/components/SearchSelect'
import { StudentLookup } from '@/components/student/StudentLookup'
import { BaselinePanel } from '@/components/student/BaselinePanel'
import { StudentDto, normalizeStudentDetail } from '@/lib/api/student/student'
import { useStudent } from '@/hooks/student/useStudents'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import {
  useLearningModeOptions,
  useStudentLearningModeDetail,
  useApplyLearningModeChange,
} from '@/hooks/student/useLearningMode'

// Ported from isbat_student_module.html's Learning Mode page, then rewired
// to the real students/learning-mode/*.md endpoints (2026-08-31). The
// campus-wide roster report that used to sit below the edit view moved to
// its own page, /student/learning-mode-report (2026-09-29). Only 3 real modes
// exist (Campus/Blended/Online).
//
// Mode changes go through approval (post-apply-learning-mode-change.md,
// 2026-09-30): this page applies (mode + optional remarks + required
// document); /student/learning-mode-approval lists pending requests and
// approves them. Pending state comes from the detail's
// learningModeChangeStatus (1 = Applied).

const REMARKS_MAX = 500

// useSearchParams() requires a Suspense boundary above it (Next.js App
// Router) — see the wrapping default export at the bottom of this file,
// same split Student Profile uses for the same reason.
function LearningModeContent() {
  const permissions = usePagePermissions()
  const router = useRouter()
  const searchParams = useSearchParams()
  // Student Profile's action menu links here as
  // /student/learning-mode?studentGuid=<guid> instead of requiring a second
  // StudentLookup search for the student already open there — same
  // deep-link convention Student Master's own "View" action uses to reach
  // Profile itself.
  const studentGuidParam = searchParams.get('studentGuid')
  const [errors, setErrors] = useState<Record<string, string>>({})
  function clearError(field: string) { setErrors(p => (p[field] ? { ...p, [field]: '' } : p)) }
  const [result, setResult] = useState<ActionResult | null>(null)

  const [student, setStudent] = useState<StudentDto | null>(null)
  // Deep-link fetch: only run if the page opened with a ?studentGuid= param
  // and we haven't already seeded the student state (e.g. from StudentLookup).
  const { data: guidLoadedStudent, isError: linkFailed, error: linkError } = useStudent(studentGuidParam, !student && !!studentGuidParam)
  useEffect(() => {
    if (!student && studentGuidParam && guidLoadedStudent) setStudent(normalizeStudentDetail(guidLoadedStudent, studentGuidParam))
  }, [student, studentGuidParam, guidLoadedStudent])

  const { data: detail, isLoading: isDetailLoading, isError: detailFailed, error: detailError } = useStudentLearningModeDetail(student?.studentGuid ?? null)
  const { data: options = [], isError: optionsFailed, error: optionsError } = useLearningModeOptions()
  const applyChange = useApplyLearningModeChange()

  const [selectedMode, setSelectedMode] = useState('')
  const [remarks, setRemarks] = useState('')
  const [docFile, setDocFile] = useState<File | null>(null)
  // Bumped to remount the file input — the only way to clear its value.
  const [fileInputKey, setFileInputKey] = useState(0)

  // Once the detail loads for a newly-picked student, seed the picker with
  // their current mode (falls back to nothing selected if they've never had
  // one set — learningMode comes back null in that case).
  useEffect(() => {
    setSelectedMode(detail?.learningMode != null ? String(detail.learningMode) : '')
  }, [detail?.studentGuid, detail?.learningMode])

  const isPending = detail?.learningModeChangeStatus === 1
  const requestedLabel = detail?.requestedLearningModeLabel ?? detail?.learningModeLabel ?? '—'
  const programmeLabel = detail?.programName ?? (detail as any)?.programme ?? student?.programName ?? (student as any)?.programme ?? '—'
  const semesterLabel = detail?.semesterName ?? (detail as any)?.semester ?? student?.semesterName ?? (student as any)?.semester ?? '—'
  // While pending, detail.learningMode already holds the *requested* mode
  // (the backend writes it on apply) — the pre-request mode isn't returned,
  // so it isn't shown as "Current Mode" here.
  const modeValue = isPending
    ? <span>{requestedLabel} <span className="badge badge-amber" style={{ marginLeft: 4 }}>Pending approval</span></span>
    : detail?.learningModeLabel ?? (detail as any)?.learningMode ?? (student as any)?.learningMode ?? 'Not set'

  function resetForm() {
    setRemarks(''); setDocFile(null); setFileInputKey(k => k + 1); setErrors({})
  }

  // "Discard changes?" on the browser Back button, Clear and the app's
  // links. The starting values are taken once the student's current mode is
  // in the picker, and again when a request is submitted (status changes).
  const guard = useUnsavedChangesGuard({
    isOpen: !!student,
    ready: !isDetailLoading,
    resetKey: `${student?.studentGuid ?? ''}|${detail?.learningModeChangeStatus ?? ''}`,
    snapshot: JSON.stringify({ selectedMode, remarks, doc: docFile ? `${docFile.name}:${docFile.size}` : null }),
  })

  function handleLoad(s: StudentDto) {
    setStudent(s); resetForm()
    // Picking the same student again doesn't re-run the effect above.
    setSelectedMode(detail?.learningMode != null ? String(detail.learningMode) : '')
  }
  function handleClear() {
    setStudent(null); setSelectedMode(''); resetForm()
    // Drop ?studentGuid= so the effect above doesn't immediately reload the
    // same student right back in — same reasoning as Profile's own clear.
    if (studentGuidParam) router.replace('/student/learning-mode')
  }

  function handleSubmit() {
    if (!permissions.submit || !student) return
    const e: Record<string, string> = {}
    if (!selectedMode) e.mode = 'Please select a learning mode.'
    else if (detail?.learningMode != null && String(detail.learningMode) === selectedMode) e.mode = 'The student is already in this learning mode.'
    // Optional on the API, required here so every request carries a reason.
    if (!remarks.trim()) e.remarks = 'Remarks are required.'
    else if (remarks.trim().length > REMARKS_MAX) e.remarks = `Remarks must be ${REMARKS_MAX} characters or fewer.`
    if (!docFile) e.document = 'A supporting document is required.'
    setErrors(e)
    if (Object.keys(e).length || !docFile) { scrollToFirstError(e); return }
    applyChange.mutate(
      { studentGuid: student.studentGuid, input: { requestedLearningMode: Number(selectedMode), remarks: remarks.trim(), document: docFile } },
      {
        onSuccess: () => { resetForm(); setResult({ ok: true, title: 'Request Submitted!', msg: 'The learning mode change has been sent for approval.' }) },
        onError: (error: Error) => setResult({ ok: false, title: "Couldn't Submit Request", msg: error.message || 'Could not submit the request.' }),
      },
    )
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div><div className="pg-title">Learning Mode</div><div className="pg-sub">Request a change to a student&apos;s learning mode</div></div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            <Link
              className="btn btn-neu"
              href="/student/learning-mode-approval"
              // Asks first when the form has unsaved input, like the sidebar's links.
              onClick={e => {
                if (!guard.dirty || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                e.preventDefault()
                guard.confirmThen(() => router.push('/student/learning-mode-approval'))
              }}
            ><i className="lni lni-checkmark-circle"></i> Approvals</Link>
          </div>
        </div>

        <StudentLookup onLoad={s => guard.confirmThen(() => handleLoad(s))} onClear={() => guard.confirmThen(handleClear, 'clear')} loaded={!!student} />

        {!student && studentGuidParam && linkFailed && (
          <div className="danger-box" role="alert" style={{ marginBottom: 16 }}>
            <i className="lni lni-warning" aria-hidden="true"></i>
            <span>Couldn&apos;t load this student. {studentLoadErrorMessage(linkError)}</span>
          </div>
        )}

        {!student ? (
          <div className="empty">
            <div className="empty-icon"><i className="lni lni-display"></i></div>
            <div className="empty-title">No Student Loaded</div>
            <div className="empty-sub">Search for a student to request a learning mode change.</div>
          </div>
        ) : isDetailLoading ? (
          <div className="text-g400 text-center" style={{ padding: 24 }}>Loading learning mode…</div>
        ) : detailFailed && !detail ? (
          // Without it, the current mode and any waiting request aren't known.
          <div className="danger-box" role="alert">
            <i className="lni lni-warning" aria-hidden="true"></i>
            <span>Couldn&apos;t load this student&apos;s learning mode. {studentLoadErrorMessage(detailError)}</span>
          </div>
        ) : (
          <>
            <BaselinePanel
              label="Current Enrollment (Read-Only)"
              items={[
                { label: 'Student', value: detail?.studentName ?? student.studentName },
                { label: 'Programme', value: programmeLabel },
                { label: 'Semester', value: semesterLabel },
                { label: isPending ? 'Requested Mode' : 'Current Mode', value: modeValue },
              ]}
            />
            <div className="card">
              <div className="card-hdr"><div className="card-title"><i className="lni lni-display"></i> Update Learning Mode</div></div>
              {isPending && (
                <div className="info-box mb-3">
                  <i className="lni lni-hourglass" style={{ color: 'var(--amber)', fontSize: 15, flexShrink: 0 }}></i>
                  <div style={{ fontSize: 12.5 }}>
                    A change to <strong>{requestedLabel}</strong> is awaiting approval. A new request can be raised once it&apos;s approved.{' '}
                    <Link href={`/student/learning-mode-approval?studentGuid=${student.studentGuid}`} style={{ color: 'var(--b700)', fontWeight: 600 }}>Review it →</Link>
                  </div>
                </div>
              )}
              <div className="fg"><label className="lbl">Learning Mode <span className="req">*</span></label>
                <SearchSelect
                  placeholder="— Select mode —"
                  options={options.map(o => ({ value: String(o.value), label: o.label }))}
                  value={selectedMode}
                  onChange={v => { setSelectedMode(v); clearError('mode') }}
                  disabled={isPending}
                />
                <FieldError msg={errors.mode || optionsLoadError('learning modes', optionsFailed, optionsError)} />
              </div>
              <div className="fg">
                <label className="lbl">Remarks <span className="req">*</span></label>
                <textarea className="ctrl" rows={3} maxLength={REMARKS_MAX} placeholder="Reason for changing the learning mode…" value={remarks} aria-invalid={!!errors.remarks} onChange={e => { setRemarks(e.target.value); clearError('remarks') }} disabled={isPending} />
                <div style={{ fontSize: 11.5, color: 'var(--g500)', marginTop: 4, textAlign: 'right' }}>{remarks.length}/{REMARKS_MAX}</div>
                <FieldError msg={errors.remarks} />
              </div>
              <div className="fg">
                <label className="lbl">Supporting Document <span className="req">*</span></label>
                <div className="file-zone" style={isPending ? { opacity: 0.6, cursor: 'not-allowed' } : undefined}>
                  <input key={fileInputKey} type="file" onChange={e => { setDocFile(e.target.files?.[0] ?? null); clearError('document') }} disabled={isPending} />
                  <div className="file-zone-icon"><i className="lni lni-files"></i></div>
                  {docFile
                    // .fz-uploaded is display:none by default (the old
                    // prototype toggled it from script) — show it here.
                    ? <p className="fz-uploaded" style={{ display: 'block' }}><i className="lni lni-checkmark-circle"></i> {docFile.name}</p>
                    : <p>Click to upload a supporting document</p>}
                  <p className="text-g400" style={{ fontSize: 'var(--fs-xs)' }}>Required — e.g. proof of relocation or an employer letter</p>
                </div>
                <FieldError msg={errors.document} />
              </div>
              <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-neu" onClick={() => guard.confirmThen(handleClear, 'clear')}>Cancel</button>
                {permissions.submit && (
                  <button className="btn btn-primary" disabled={isPending || applyChange.isPending} onClick={handleSubmit}>
                    <i className="lni lni-telegram-original"></i> {applyChange.isPending ? 'Submitting…' : 'Submit for Approval'}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      <ResultPopup result={result} onClose={() => setResult(null)} />
      {guard.dialog}
    </>
  )
}

export default function Page() {
  return (
    <Suspense>
      <LearningModeContent />
    </Suspense>
  )
}
