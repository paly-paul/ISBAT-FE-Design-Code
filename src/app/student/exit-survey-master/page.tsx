'use client'
import { FormEvent, Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { ActionMenu } from '@/components/ActionMenu'
import { EmptyState } from '@/components/EmptyState'
import { ScrollTable } from '@/components/ScrollTable'
import { SearchSelect } from '@/components/SearchSelect'
import { LoadingState } from '@/components/TableLoadingState'
import { Toast } from '@/components/Toast'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import {
  useAddExitSurveyQuestion,
  useCopyPreviousExitSurvey,
  useCurrentExitSurvey,
  useDeleteExitSurveyQuestion,
  useSaveExitSurvey,
  useUpdateExitSurveyQuestion,
  EXIT_SURVEY_QUESTION_TYPES,
  formatQuestionTypeCode,
  getQuestionTypeMeta,
  getSectionTitle,
  ExitSurveyQuestion,
} from '@/hooks/student/useExitSurveyMaster'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { AuthError } from '@/lib/api/client'

// Exit Survey Master (pages/students/exit-survey-master-admin-page.md) —
// manages the single exit survey header and section-grouped questions for the
// current active academic intake (server-resolved; no intake picker).

const EMPTY_QUESTIONS: ExitSurveyQuestion[] = []

function errorLines(e: unknown, fallback: string): string[] {
  if (e instanceof AuthError && e.errors?.length) return e.errors
  const msg = e instanceof Error ? e.message.trim() : ''
  return [msg && msg.toLowerCase() !== 'unknown' ? msg : fallback]
}

function ErrorList({ lines }: { lines: string[] }) {
  if (!lines.length) return null
  return (
    <div className="text-clr-red" style={{ fontSize: 12, marginTop: 6 }}>
      {lines.map((l, i) => (
        <div key={i}>
          <i className="lni lni-warning"></i> {l}
        </div>
      ))}
    </div>
  )
}

function shortSectionLabel(sectionNumber: number): string {
  const full = getSectionTitle(sectionNumber)
  const parts = full.split('—')
  if (parts.length > 1) return `S${sectionNumber} · ${parts[1].trim()}`
  return full
}

function answerFormatHint(typeCode: string): string | null {
  if (!typeCode) return null
  const meta = getQuestionTypeMeta(Number(typeCode))
  if (!meta) return null
  if (meta.kind.startsWith('Sub-question')) {
    return meta.kind.includes('Yes/No')
      ? 'Conditional follow-up shown on the student portal when its parent question is answered Yes (Yes / No).'
      : 'Conditional follow-up shown on the student portal when its parent question is answered Yes (Free text).'
  }
  if (meta.kind.startsWith('Grid')) {
    return 'Displayed in the section rating grid where students pick a rating option (e.g. Excellent – Poor).'
  }
  if (meta.kind.includes('Rating')) {
    return 'Header rating question where students choose from the section rating scale.'
  }
  if (meta.kind.includes('Yes/No')) {
    return 'Standalone Yes / No choice question.'
  }
  return 'Standalone free-text box where students type comments or suggestions.'
}

type QuestionModalState =
  | { mode: 'add' }
  | { mode: 'edit'; question: ExitSurveyQuestion }

type ConfirmAction =
  | { kind: 'copy'; exitSurveyGuid: string }
  | { kind: 'delete'; question: ExitSurveyQuestion }

interface QuestionSectionGroup {
  sectionNumber: number
  title: string
  items: ExitSurveyQuestion[]
}

export default function ExitSurveyMasterPage() {
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Save / copy outcomes. Form failures stay inline; deletes stay toasts.
  const [result, setResult] = useState<ActionResult | null>(null)

  function showToast(msg: string, type = '') {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ msg, type })
    toastTimerRef.current = setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  // ---- Current intake survey query -----------------------------------------
  const { data: survey, isLoading, isError, error, refetch, isFetching } = useCurrentExitSurvey()
  const questions = survey?.questions ?? EMPTY_QUESTIONS
  const hasQuestions = !!survey && (survey.hasQuestions || questions.length > 0)

  // ---- Summary stats derived strictly from API data ------------------------
  const lockedCount = useMemo(() => questions.filter(q => q.hasStudentAnswers).length, [questions])
  const editableCount = questions.length - lockedCount
  const sectionCounts = useMemo(() => {
    const map = new Map<number, number>()
    for (const q of questions) map.set(q.sectionNumber, (map.get(q.sectionNumber) ?? 0) + 1)
    return [...map.entries()].sort(([a], [b]) => a - b)
  }, [questions])

  // ---- Header form (create when data is null; update otherwise) ------------
  const [description, setDescription] = useState('')
  const [headerErrors, setHeaderErrors] = useState<string[]>([])
  const lastServerDescRef = useRef<string | undefined>(undefined)
  const saveSurvey = useSaveExitSurvey()

  useEffect(() => {
    if (survey === undefined) return
    const serverDesc = survey?.description ?? ''
    if (lastServerDescRef.current !== serverDesc) {
      lastServerDescRef.current = serverDesc
      setDescription(serverDesc)
      setHeaderErrors([])
    }
  }, [survey])

  const canSaveHeader = survey ? Boolean(permissions.add || permissions.edit) : Boolean(permissions.add)
  const headerDirty = !survey || description.trim().toUpperCase() !== (survey.description ?? '').trim().toUpperCase()

  function handleHeaderSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSaveHeader) {
      showToast('You do not have permission to save the exit survey.', 'warn')
      return
    }
    const trimmed = description.trim()
    const errs: string[] = []
    if (!trimmed) errs.push('Description is required.')
    else if (trimmed.length > 100) errs.push('Description must be 100 characters or fewer.')
    setHeaderErrors(errs)
    if (errs.length > 0) return

    const wasNew = !survey
    saveSurvey.mutate(
      { description: trimmed },
      {
        onSuccess: saved => {
          lastServerDescRef.current = saved.description
          setDescription(saved.description)
          setHeaderErrors([])
          setResult({ ok: true, title: wasNew ? 'Exit Survey Created!' : 'Exit Survey Updated!', msg: 'The exit survey has been saved.' })
        },
        onError: err => setHeaderErrors(errorLines(err, 'Could not save the exit survey.')),
      },
    )
  }

  // ---- Grouped dropdown options (32 decimal codes across 9 sections) -------
  const questionTypeOptions = useMemo(
    () =>
      EXIT_SURVEY_QUESTION_TYPES.map(t => ({
        value: t.code,
        label: t.label,
        group: t.sectionGroup,
      })),
    [],
  )

  // ---- Add / Edit question modal state -------------------------------------
  const [questionModal, setQuestionModal] = useState<QuestionModalState | null>(null)
  const [modalText, setModalText] = useState('')
  const [modalType, setModalType] = useState('')
  const [modalErrors, setModalErrors] = useState<string[]>([])
  const addQuestion = useAddExitSurveyQuestion()
  const updateQuestion = useUpdateExitSurveyQuestion()
  const modalSaving = addQuestion.isPending || updateQuestion.isPending
  const modalHint = useMemo(() => answerFormatHint(modalType), [modalType])

  const activeModalQuestion = useMemo(() => {
    if (questionModal?.mode !== 'edit') return null
    return questions.find(q => q.questionGuid === questionModal.question.questionGuid) ?? questionModal.question
  }, [questionModal, questions])

  const modalLocked = questionModal?.mode === 'edit' && !!activeModalQuestion?.hasStudentAnswers
  const modalReadOnly =
    questionModal?.mode === 'edit' && (modalLocked || !permissions.edit)
  const modalDirty =
    questionModal?.mode === 'add' ||
    (questionModal?.mode === 'edit' &&
      !!activeModalQuestion &&
      !modalLocked &&
      (modalText.trim() !== activeModalQuestion.questionText.trim() ||
        modalType !== formatQuestionTypeCode(activeModalQuestion.questionType)))

  function openAddQuestionModal() {
    setQuestionModal({ mode: 'add' })
    setModalText('')
    setModalType('')
    setModalErrors([])
  }

  function openEditQuestionModal(q: ExitSurveyQuestion) {
    setQuestionModal({ mode: 'edit', question: q })
    setModalText(q.questionText)
    setModalType(formatQuestionTypeCode(q.questionType))
    setModalErrors([])
  }

  function closeQuestionModal() {
    if (modalSaving) return
    setQuestionModal(null)
    setModalText('')
    setModalType('')
    setModalErrors([])
  }

  function handleQuestionModalSubmit(e: FormEvent) {
    e.preventDefault()
    if (!questionModal) return

    if (questionModal.mode === 'add') {
      if (!survey?.exitSurveyGuid) return
      if (!permissions.add) {
        showToast('You do not have permission to add questions.', 'warn')
        return
      }
    } else {
      if (!activeModalQuestion || modalLocked) return
      if (!permissions.edit) {
        showToast('You do not have permission to edit questions.', 'warn')
        return
      }
    }

    const text = modalText.trim()
    const errs: string[] = []
    if (!text) errs.push('Question text is required.')
    else if (text.length > 400) errs.push('Question text must be 400 characters or fewer.')
    if (!modalType) errs.push('Question type is required.')
    setModalErrors(errs)
    if (errs.length > 0) return

    const input = { questionText: text, questionType: Number(modalType) }
    if (questionModal.mode === 'add') {
      if (!survey?.exitSurveyGuid) return
      addQuestion.mutate(
        { exitSurveyGuid: survey.exitSurveyGuid, input },
        {
          onSuccess: () => {
            setQuestionModal(null)
            setModalText('')
            setModalType('')
            setModalErrors([])
            setResult({ ok: true, title: 'Question Added!', msg: 'The question has been added to the exit survey.' })
          },
          onError: err => setModalErrors(errorLines(err, 'Could not add the question.')),
        },
      )
      return
    }

    if (!activeModalQuestion) return
    updateQuestion.mutate(
      { questionGuid: activeModalQuestion.questionGuid, input },
      {
        onSuccess: () => {
          setQuestionModal(null)
          setModalText('')
          setModalType('')
          setModalErrors([])
          setResult({ ok: true, title: 'Question Updated!', msg: 'The question has been saved.' })
        },
        onError: err => setModalErrors(errorLines(err, 'Could not update the question.')),
      },
    )
  }

  // ---- Search + section filter pills ---------------------------------------
  const [search, setSearch] = useState('')
  const [selectedSection, setSelectedSection] = useState<number | null>(null)
  const activeSection =
    selectedSection !== null && sectionCounts.some(([num]) => num === selectedSection)
      ? selectedSection
      : null
  const hasFilters = search.trim().length > 0 || activeSection !== null

  const sectionGroups = useMemo<QuestionSectionGroup[]>(() => {
    const needle = search.trim().toLowerCase()
    const filtered = questions.filter(q => {
      if (activeSection !== null && q.sectionNumber !== activeSection) return false
      if (!needle) return true
      const code = formatQuestionTypeCode(q.questionType).toLowerCase()
      const kind = (getQuestionTypeMeta(q.questionType)?.kind ?? '').toLowerCase()
      const secTitle = getSectionTitle(q.sectionNumber).toLowerCase()
      return (
        q.questionText.toLowerCase().includes(needle) ||
        code.includes(needle) ||
        kind.includes(needle) ||
        secTitle.includes(needle)
      )
    })

    const grouped = new Map<number, ExitSurveyQuestion[]>()
    for (const q of filtered) {
      const list = grouped.get(q.sectionNumber)
      if (list) list.push(q)
      else grouped.set(q.sectionNumber, [q])
    }

    return [...grouped.entries()]
      .sort(([a], [b]) => a - b)
      .map(([sectionNumber, items]) => ({
        sectionNumber,
        title: getSectionTitle(sectionNumber),
        items: [...items].sort((a, b) => a.questionType - b.questionType),
      }))
  }, [questions, search, activeSection])

  // ---- Copy from previous & Delete confirm modal ---------------------------
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null)
  const copyPrevious = useCopyPreviousExitSurvey()
  const deleteQuestion = useDeleteExitSurveyQuestion()
  const confirmBusy = copyPrevious.isPending || deleteQuestion.isPending

  function runConfirm() {
    if (!confirm) return
    if (confirm.kind === 'copy') {
      copyPrevious.mutate(confirm.exitSurveyGuid, {
        onSuccess: ({ message }) => {
          setConfirm(null)
          setResult({ ok: true, title: 'Questions Copied!', msg: message || 'Questions copied from previous survey successfully.' })
        },
        onError: err => {
          setConfirm(null)
          setResult({ ok: false, title: "Couldn't Copy Questions", msg: errorLines(err, 'Could not copy questions from the previous survey.')[0] })
        },
      })
      return
    }

    const target = confirm.question
    deleteQuestion.mutate(target.questionGuid, {
      onSuccess: () => {
        setConfirm(null)
        if (activeModalQuestion?.questionGuid === target.questionGuid) {
          setQuestionModal(null)
        }
        showToast('Question deleted successfully.', 'ok')
      },
      onError: err => {
        setConfirm(null)
        showToast(errorLines(err, 'Could not delete the question.')[0], 'error')
      },
    })
  }

  return (
    <>
      <div className="page active">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Exit Survey Master</div>
            <div className="pg-sub">
              Set up the exit survey and section questions shown to graduating students for the current intake
            </div>
          </div>

          {!isLoading && !isError && survey && permissions.add && (
            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              <button
                type="button"
                className="btn btn-neu flex-1 sm:flex-none justify-center"
                disabled={hasQuestions || copyPrevious.isPending}
                title={
                  hasQuestions
                    ? 'Questions already exist — copy is only allowed into an empty survey.'
                    : 'Copy all questions from the previous intake survey'
                }
                onClick={() => setConfirm({ kind: 'copy', exitSurveyGuid: survey.exitSurveyGuid })}
              >
                <i className="lni lni-files"></i>{' '}
                {copyPrevious.isPending ? 'Copying…' : 'Copy from Previous'}
              </button>
              <button
                type="button"
                className="btn btn-primary flex-1 sm:flex-none justify-center"
                onClick={openAddQuestionModal}
              >
                <i className="lni lni-plus"></i> Add Question
              </button>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="card">
            <LoadingState
              title="Loading exit survey…"
              subtitle="Fetching the current academic intake survey and questions."
            />
          </div>
        ) : isError ? (
          <div className="card">
            <div className="danger-box items-center justify-between flex-wrap" role="alert">
              <div className="flex items-start gap-2">
                <i className="lni lni-warning" style={{ marginTop: 2 }}></i>
                <div>
                  <div className="font-bold">Could not load exit survey</div>
                  <div style={{ fontSize: 12.5 }}>
                    {errorLines(error, 'Unable to fetch the current intake exit survey. Check that the Exit Survey API is deployed and reachable.')[0]}
                  </div>
                </div>
              </div>
              <button type="button" className="btn btn-neu btn-sm" onClick={() => refetch()} disabled={isFetching}>
                <i className="lni lni-reload"></i> {isFetching ? 'Retrying…' : 'Retry'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* ---- Summary strip derived strictly from API data ---- */}
            <div className="stat-grid-fluid mb-4">
              <div
                className={`stat-card ${survey ? '[--b700:var(--green)] [--b400:#34d399]' : '[--b700:var(--amber)] [--b400:#fbbf24]'}`}
              >
                <div className="stat-lbl">Current Intake Survey</div>
                <div className="stat-num" style={{ fontSize: 18, lineHeight: 1.35, marginTop: 6 }}>
                  {survey ? survey.description : 'Not Created Yet'}
                </div>
                <div className={`stat-sub ${survey ? 'up' : 'warn'}`}>
                  {survey ? 'Active for current academic intake' : 'Step 1: Create header to begin'}
                </div>
              </div>

              <div className="stat-card">
                <div className="stat-lbl">Configured Questions</div>
                <div className="stat-num">{questions.length}</div>
                <div className="stat-sub" style={{ color: 'var(--b700)' }}>
                  {!survey
                    ? 'Available after header creation'
                    : questions.length === 0
                      ? 'Add manually or copy previous'
                      : `${sectionCounts.length} section${sectionCounts.length === 1 ? '' : 's'} active`}
                </div>
              </div>

              <div
                className={`stat-card ${lockedCount > 0 ? '[--b700:var(--amber)] [--b400:#fbbf24]' : '[--b700:var(--green)] [--b400:#34d399]'}`}
              >
                <div className="stat-lbl">Student Answer Protection</div>
                <div className="stat-num">{lockedCount} Locked</div>
                <div className={`stat-sub ${lockedCount > 0 ? 'warn' : 'up'}`}>
                  {questions.length === 0
                    ? 'No student answers yet'
                    : `${editableCount} editable · ${lockedCount} answered`}
                </div>
              </div>
            </div>

            {!survey ? (
              /* ---- Create Mode: Guided 2-panel Onboarding ---- */
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <div className="card xl:col-span-5" style={{ marginBottom: 0 }}>
                  <div className="card-hdr">
                    <div className="card-title">
                      <span className="ctitle-icon">
                        <i className="lni lni-clipboard"></i>
                      </span>
                      Create Survey Header
                    </div>
                    <span className="badge badge-amber">Not Created</span>
                  </div>

                  <div className="info-box mb-4">
                    <i className="lni lni-information" style={{ color: 'var(--b600)', fontSize: 16, flexShrink: 0, marginTop: 1 }}></i>
                    <div>
                      No exit survey exists for the current academic intake yet. Create a survey description first to unlock adding or copying questions.
                    </div>
                  </div>

                  <form onSubmit={handleHeaderSubmit}>
                    <div className="fg">
                      <div className="flex items-center justify-between gap-2">
                        <label className="lbl" htmlFor="esm-description">
                          Description <span className="req">*</span>
                        </label>
                        <span className="text-g400 tabular-nums" style={{ fontSize: 11 }}>
                          {description.length}/100
                        </span>
                      </div>
                      <input
                        id="esm-description"
                        className="ctrl"
                        maxLength={100}
                        placeholder="e.g. EXIT SURVEY 2026"
                        value={description}
                        disabled={!canSaveHeader || saveSurvey.isPending}
                        onChange={e => {
                          setDescription(e.target.value)
                          if (headerErrors.length > 0) setHeaderErrors([])
                        }}
                      />
                      <div className="text-g500" style={{ fontSize: 11, marginTop: 4 }}>
                        Stored automatically in uppercase for the current academic intake.
                      </div>
                      <ErrorList lines={headerErrors} />
                    </div>

                    <button
                      type="submit"
                      className="btn btn-primary w-full"
                      style={{ justifyContent: 'center' }}
                      disabled={!canSaveHeader || saveSurvey.isPending}
                    >
                      <i className="lni lni-plus"></i>{' '}
                      {saveSurvey.isPending ? 'Creating…' : 'Create Survey'}
                    </button>
                  </form>
                </div>

                <div className="card xl:col-span-7" style={{ marginBottom: 0 }}>
                  <div className="card-hdr">
                    <div className="card-title">
                      <span className="ctitle-icon">
                        <i className="lni lni-layers"></i>
                      </span>
                      How Exit Survey Setup Works
                    </div>
                  </div>

                  <div className="space-y-3" style={{ fontSize: 13, color: 'var(--g700)' }}>
                    <div className="flex items-start gap-3 p-3 rounded-[var(--rsm)]" style={{ background: 'var(--g50)', border: '1px solid var(--g200)' }}>
                      <span className="badge badge-blue">1</span>
                      <div>
                        <div className="font-bold text-g900">Create the Survey Header</div>
                        <div className="text-g500" style={{ fontSize: 12, marginTop: 2 }}>
                          Set the title on the left (e.g. EXIT SURVEY 2026). Each intake has one active exit survey.
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3 rounded-[var(--rsm)]" style={{ background: 'var(--g50)', border: '1px solid var(--g200)' }}>
                      <span className="badge badge-blue">2</span>
                      <div>
                        <div className="font-bold text-g900">Copy Previous Questions or Add New</div>
                        <div className="text-g500" style={{ fontSize: 12, marginTop: 2 }}>
                          Reuse all questions from the previous intake in one click while empty, or add questions via the Add Question button at top-right.
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3 rounded-[var(--rsm)]" style={{ background: 'var(--g50)', border: '1px solid var(--g200)' }}>
                      <span className="badge badge-amber">3</span>
                      <div>
                        <div className="font-bold text-g900">Automatic Response Lock</div>
                        <div className="text-g500" style={{ fontSize: 12, marginTop: 2 }}>
                          Once graduating students submit responses on the Student Portal, answered questions are automatically locked from edits or deletion.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* ---- Active Workspace: Full-width Survey Header + Filterable Questions Table ---- */
              <div className="flex flex-col gap-4">
                <div className="card" style={{ marginBottom: 0 }}>
                  <div className="card-hdr">
                    <div className="card-title">
                      <span className="ctitle-icon">
                        <i className="lni lni-clipboard"></i>
                      </span>
                      Survey Header
                    </div>
                    <span className="badge badge-green">Configured</span>
                  </div>

                  <form onSubmit={handleHeaderSubmit}>
                    <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                      <div className="fg w-full sm:w-[420px]" style={{ marginBottom: 0 }}>
                        <div className="flex items-center justify-between gap-2">
                          <label className="lbl" htmlFor="esm-description">
                            Description <span className="req">*</span>
                          </label>
                          <span className="text-g400 tabular-nums" style={{ fontSize: 11 }}>
                            {description.length}/100
                          </span>
                        </div>
                        <input
                          id="esm-description"
                          className="ctrl"
                          maxLength={100}
                          placeholder="e.g. EXIT SURVEY 2026"
                          value={description}
                          disabled={!canSaveHeader || saveSurvey.isPending}
                          onChange={e => {
                            setDescription(e.target.value)
                            if (headerErrors.length > 0) setHeaderErrors([])
                          }}
                        />
                      </div>

                      <button
                        type="submit"
                        className="btn btn-primary shrink-0 w-full sm:w-auto"
                        style={{ justifyContent: 'center' }}
                        disabled={!canSaveHeader || saveSurvey.isPending || !headerDirty}
                      >
                        <i className="lni lni-save"></i>{' '}
                        {saveSurvey.isPending ? 'Updating…' : 'Update Survey'}
                      </button>
                    </div>
                    <div className="text-g500" style={{ fontSize: 11, marginTop: 4 }}>
                      Stored in uppercase for the current academic intake.
                    </div>
                    <ErrorList lines={headerErrors} />
                  </form>
                </div>

                <div className="card" style={{ marginBottom: 0 }}>
                  <div className="card-hdr flex-wrap gap-2">
                    <div className="card-title">
                      <span className="ctitle-icon">
                        <i className="lni lni-list"></i>
                      </span>
                      Questions
                      <span className="badge badge-blue">{questions.length}</span>
                    </div>

                    {questions.length > 0 && (
                      <div className="inp-wrap" style={{ width: 'min(280px, 100%)' }}>
                        <span className="inp-icon">
                          <i className="lni lni-search-alt"></i>
                        </span>
                        <input
                          className="ctrl"
                          placeholder="Search question, code, section…"
                          value={search}
                          onChange={e => setSearch(e.target.value)}
                        />
                      </div>
                    )}
                  </div>

                  {sectionCounts.length > 1 && (
                    <div className="cm-status-tabs mb-3" role="tablist" aria-label="Filter questions by section">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeSection === null}
                        className={`cm-status-tab${activeSection === null ? ' active' : ''}`}
                        onClick={() => setSelectedSection(null)}
                      >
                        All ({questions.length})
                      </button>
                      {sectionCounts.map(([secNum, count]) => (
                        <button
                          key={secNum}
                          type="button"
                          role="tab"
                          aria-selected={activeSection === secNum}
                          className={`cm-status-tab${activeSection === secNum ? ' active' : ''}`}
                          onClick={() => setSelectedSection(prev => (prev === secNum ? null : secNum))}
                        >
                          {shortSectionLabel(secNum)} ({count})
                        </button>
                      ))}
                    </div>
                  )}

                  {questions.length === 0 ? (
                    <div className="empty" style={{ minHeight: 260 }}>
                      <div className="empty-icon">
                        <i className="lni lni-files"></i>
                      </div>
                      <div className="empty-title">No questions yet</div>
                      <div className="empty-sub">
                        No questions yet. Add a question or copy all questions from the previous intake survey.
                      </div>
                      {permissions.add && (
                        <div className="flex items-center gap-2 flex-wrap justify-center mt-4">
                          <button
                            type="button"
                            className="btn btn-neu"
                            disabled={copyPrevious.isPending}
                            onClick={() => setConfirm({ kind: 'copy', exitSurveyGuid: survey.exitSurveyGuid })}
                          >
                            <i className="lni lni-files"></i>{' '}
                            {copyPrevious.isPending ? 'Copying…' : 'Copy from Previous'}
                          </button>
                          <button type="button" className="btn btn-primary" onClick={openAddQuestionModal}>
                            <i className="lni lni-plus"></i> Add Question
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="text-g500 mb-2" style={{ fontSize: 11.5 }}>
                        Click any row or open its action menu to edit in a modal. Questions with student responses are locked.
                      </div>
                      <ScrollTable>
                        <table>
                          <thead>
                            <tr>
                              <th style={{ width: 48 }}></th>
                              <th style={{ width: 44 }}>#</th>
                              <th>Question</th>
                              <th style={{ width: 250 }}>Type</th>
                              <th style={{ width: 108 }}>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sectionGroups.length === 0 ? (
                              <EmptyState
                                colSpan={5}
                                title="No matching questions"
                                subtitle="No questions match the current search or section filter."
                                hasFilters={hasFilters}
                                onClearFilters={() => {
                                  setSearch('')
                                  setSelectedSection(null)
                                }}
                              />
                            ) : (
                              sectionGroups.map(group => (
                                <Fragment key={group.sectionNumber}>
                                  <tr>
                                    <td
                                      colSpan={5}
                                      style={{
                                        background: 'var(--g50)',
                                        fontWeight: 700,
                                        fontSize: 12.5,
                                        color: 'var(--b700)',
                                        borderTop: '1px solid var(--g200)',
                                        borderBottom: '1px solid var(--g200)',
                                        padding: '8px 12px',
                                      }}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span>{group.title}</span>
                                        <span className="badge badge-grey">
                                          {group.items.length} question{group.items.length === 1 ? '' : 's'}
                                        </span>
                                      </div>
                                    </td>
                                  </tr>

                                  {group.items.map((q, idx) => {
                                    const typeCode = formatQuestionTypeCode(q.questionType)
                                    const typeMeta = getQuestionTypeMeta(q.questionType)
                                    const isSelected = activeModalQuestion?.questionGuid === q.questionGuid

                                    return (
                                      <tr
                                        key={q.questionGuid}
                                        onClick={() => openEditQuestionModal(q)}
                                        style={{
                                          cursor: 'pointer',
                                          background: isSelected ? 'var(--b50)' : undefined,
                                        }}
                                      >
                                        <td onClick={e => e.stopPropagation()}>
                                          <ActionMenu>
                                            <button
                                              type="button"
                                              className="btn btn-neu btn-sm"
                                              onClick={() => openEditQuestionModal(q)}
                                            >
                                              <i className={`lni ${q.hasStudentAnswers || !permissions.edit ? 'lni-eye' : 'lni-pencil'}`}></i>{' '}
                                              {q.hasStudentAnswers || !permissions.edit ? 'Inspect' : 'Edit'}
                                            </button>
                                            {permissions.delete && (
                                              <button
                                                type="button"
                                                className="btn btn-neu btn-sm"
                                                disabled={q.hasStudentAnswers || deleteQuestion.isPending}
                                                title={
                                                  q.hasStudentAnswers
                                                    ? 'Cannot delete — students have answered this question.'
                                                    : 'Delete question'
                                                }
                                                onClick={() => setConfirm({ kind: 'delete', question: q })}
                                              >
                                                <i className="lni lni-trash-can"></i> Delete
                                              </button>
                                            )}
                                          </ActionMenu>
                                        </td>
                                        <td className="tabular-nums text-g500">{idx + 1}</td>
                                        <td style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', fontWeight: 500 }}>{q.questionText}</td>
                                        <td style={{ whiteSpace: 'normal' }}>
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="badge badge-blue font-mono">{typeCode}</span>
                                            <span className="text-g500" style={{ fontSize: 12 }}>
                                              {typeMeta?.kind ?? 'Question'}
                                            </span>
                                          </div>
                                        </td>
                                        <td>
                                          {q.hasStudentAnswers ? (
                                            <span className="badge badge-amber" title="Has student responses">
                                              <i className="lni lni-lock"></i> Locked
                                            </span>
                                          ) : (
                                            <span className="badge badge-grey">Editable</span>
                                          )}
                                        </td>
                                      </tr>
                                    )
                                  })}
                                </Fragment>
                              ))
                            )}
                          </tbody>
                        </table>
                      </ScrollTable>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ---- Add / Edit Question Modal ---- */}
      {questionModal && (
        <div className="modal-overlay open" onClick={closeQuestionModal}>
          <div className="modal modal-md" onClick={e => e.stopPropagation()}>
            <div className="modal-hdr modal-hdr-blue">
              <div className="modal-title">
                <i
                  className={`lni ${
                    questionModal.mode === 'add'
                      ? 'lni-plus'
                      : modalLocked
                        ? 'lni-lock'
                        : 'lni-pencil-alt'
                  }`}
                ></i>{' '}
                {questionModal.mode === 'add'
                  ? 'Add Question'
                  : modalLocked
                    ? 'Question Details (Locked)'
                    : 'Edit Question'}
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Close modal"
                onClick={closeQuestionModal}
                disabled={modalSaving}
              >
                <i className="lni lni-close"></i>
              </button>
            </div>

            <form onSubmit={handleQuestionModalSubmit}>
              <div style={{ padding: 20 }}>
                {modalLocked && (
                  <div className="info-box mb-4">
                    <i className="lni lni-lock" style={{ color: 'var(--amber)', fontSize: 15, flexShrink: 0, marginTop: 1 }}></i>
                    <div style={{ fontSize: 12.5 }}>
                      This question has student responses — text and type are locked.
                    </div>
                  </div>
                )}

                <div className="fg">
                  <div className="flex items-center justify-between gap-2">
                    <label className="lbl" htmlFor="esm-modal-text">
                      Question Text <span className="req">*</span>
                    </label>
                    <span className="text-g400 tabular-nums" style={{ fontSize: 11 }}>
                      {modalText.length}/400
                    </span>
                  </div>
                  <textarea
                    id="esm-modal-text"
                    className="ctrl"
                    rows={3}
                    maxLength={400}
                    placeholder="e.g. How did you hear about the institution?"
                    value={modalText}
                    disabled={modalReadOnly || modalSaving}
                    readOnly={modalReadOnly}
                    autoFocus={!modalReadOnly}
                    onChange={e => {
                      setModalText(e.target.value)
                      if (modalErrors.length > 0) setModalErrors([])
                    }}
                    style={{
                      height: 'auto',
                      minHeight: 84,
                      background: modalReadOnly ? 'var(--g100)' : undefined,
                    }}
                  />
                </div>

                <div className="fg" style={{ marginBottom: 0 }}>
                  <div className="lbl">
                    Question Type <span className="req">*</span>
                  </div>
                  <SearchSelect
                    placeholder="— Select Question Type —"
                    options={questionTypeOptions}
                    value={modalType}
                    disabled={modalReadOnly || modalSaving}
                    onChange={val => {
                      setModalType(val)
                      if (modalErrors.length > 0) setModalErrors([])
                    }}
                  />
                  {modalHint && (
                    <div className="info-box mt-3" style={{ padding: '8px 10px', fontSize: 12 }}>
                      <i className="lni lni-eye" style={{ color: 'var(--b600)', flexShrink: 0, marginTop: 2 }}></i>
                      <span>{modalHint}</span>
                    </div>
                  )}
                </div>

                <ErrorList lines={modalErrors} />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-neu"
                  onClick={closeQuestionModal}
                  disabled={modalSaving}
                >
                  {questionModal.mode === 'edit' && modalReadOnly ? 'Close' : 'Cancel'}
                </button>
                {(questionModal.mode === 'add' || (!modalReadOnly && permissions.edit)) && (
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={modalSaving || !modalDirty}
                  >
                    <i className={`lni ${questionModal.mode === 'add' ? 'lni-plus' : 'lni-save'}`}></i>{' '}
                    {modalSaving
                      ? questionModal.mode === 'add'
                        ? 'Adding…'
                        : 'Saving…'
                      : questionModal.mode === 'add'
                        ? 'Add Question'
                        : 'Update Question'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {confirm && (
        <div
          className="perm-delete-overlay"
          style={{ position: 'fixed', zIndex: 500 }}
          onClick={() => !confirmBusy && setConfirm(null)}
        >
          <div className="perm-delete-card tab-panel-in" onClick={e => e.stopPropagation()}>
            <div
              className="perm-delete-icon"
              style={
                confirm.kind === 'copy'
                  ? {
                      background: 'var(--b50)',
                      borderColor: 'var(--b200)',
                      color: 'var(--b600)',
                      animation: 'none',
                    }
                  : undefined
              }
            >
              <i className={`lni ${confirm.kind === 'copy' ? 'lni-files' : 'lni-trash-can'}`}></i>
            </div>
            <div className="perm-delete-title">
              {confirm.kind === 'copy' ? 'Copy from previous survey?' : 'Delete this question?'}
            </div>
            <div className="perm-delete-sub">
              {confirm.kind === 'copy'
                ? 'Copy all questions from the previous survey? This cannot be undone if the survey already has questions.'
                : `Delete this question? This cannot be undone.\n"${confirm.question.questionText}"`}
            </div>
            <div className="perm-delete-actions">
              <button type="button" className="btn btn-neu" onClick={() => setConfirm(null)} disabled={confirmBusy}>
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${confirm.kind === 'copy' ? 'btn-primary' : 'btn-danger'}`}
                onClick={runConfirm}
                disabled={confirmBusy}
              >
                <i className={`lni ${confirm.kind === 'copy' ? 'lni-files' : 'lni-trash-can'}`}></i>{' '}
                {confirm.kind === 'copy'
                  ? confirmBusy
                    ? 'Copying…'
                    : 'Copy Questions'
                  : confirmBusy
                    ? 'Deleting…'
                    : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
      <ResultPopup result={result} onClose={() => setResult(null)} />
    </>
  )
}
