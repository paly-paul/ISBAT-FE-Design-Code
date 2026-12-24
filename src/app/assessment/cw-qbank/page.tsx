'use client'

import React, { Suspense, useState, useEffect, useRef, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { SearchSelect } from '@/components/SearchSelect'
import { TableSearch } from '@/components/TableSearch'
import { ScrollTable } from '@/components/ScrollTable'
import { FilterTh } from '@/components/FilterTh'
import { ActionMenu } from '@/components/ActionMenu'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { SingleQuestionModal } from '@/components/modals/assessment/SingleQuestionModal'
import { RichTextDisplay, stripHtmlTags } from '@/components/RichTextEditor'
import { useIntakesDropdown, useCurrentAcademicIntake } from '@/hooks/academic/useIntakes'
import { getSessionIdentity, getLoggedInUserGuid } from '@/lib/session'
import {
  useSingleQuestionCategories,
  useSingleQuestionCourseUnits,
  useQuestions,
  useDeleteQuestion,
} from '@/hooks/assessment/useQuestions'
import {
  useQuestionBankCategories,
  useDownloadQuestionBankTemplate,
  useQuestionBankSheets,
  useQuestionBankPreview,
  useQuestionBankImport,
  useDeleteQuestionBank,
  useQuestionBankCourseUnits,
  QuestionPreviewItem,
} from '@/hooks/assessment/useQuestionBank'
import { QuestionDto } from '@/lib/api/assessment/questions'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import {
  ExistingQuestionsTable,
  QUESTION_TYPE_FILTER_OPTS,
  questionSectionLabel,
  getSectionFilterOpts,
} from './ExistingQuestionsTable'
import { PageHelpButton } from '@/components/HelpPanel'

const CATEGORY_UNIVERSITY_EXAM = 5
const UE_TYPE = { Theory: 0, Practical: 1 } as const

function QuestionBankUploadContent() {
  const searchParams = useSearchParams()
  const intakeParam = searchParams?.get('intake')?.trim() || ''
  const categoryParam = searchParams?.get('category')?.trim() || ''
  const courseUnitParam = searchParams?.get('courseUnit')?.trim() || ''
  const ueTypeParam = searchParams?.get('ueType')?.trim().toUpperCase() || ''
  const appliedCourseUnitParamRef = useRef<string | null>(null)
  const permissions = usePagePermissions()
  // ── Popup State ─────────────────────────────────────────────────────────────
  const [failureModal, setFailureModal] = useState<{ title: string; subtitle?: string } | null>(null)

  // ── Active Left Tab ('repository' or 'import') ──────────────────────────────
  const [activeTab, setActiveTab] = useState<'repository' | 'import'>('repository')
  const [isCategoryLoading, setIsCategoryLoading] = useState<boolean>(false)

  const handleTabChange = (newTab: 'repository' | 'import') => {
    if (newTab === activeTab) return
    if (newTab === 'import') {
      if (repoCategory) setImportCategory(repoCategory)
      if (repoCourseUnitGuid) setImportCourseUnitGuid(repoCourseUnitGuid)
    } else {
      if (importCategory) setRepoCategory(importCategory)
      if (importCourseUnitGuid) setRepoCourseUnitGuid(importCourseUnitGuid)
    }
    setActiveTab(newTab)
    setImportUeType(null)
    setIsCategoryLoading(true)
    setTimeout(() => {
      setIsCategoryLoading(false)
    }, 450)
  }

  // ── Global Scope State: Academic Intake & Faculty ───────────────────────────
  const [intakeGuid, setIntakeGuid] = useState<string>(() => intakeParam)
  const [loggedInUserGuid, setLoggedInUserGuid] = useState<string>(() => getLoggedInUserGuid())
  const [loggedInUserName, setLoggedInUserName] = useState<string>(() => getSessionIdentity()?.displayName || '')

  // ── Tab 1: Question Repository Scope (Single Question API) ──────────────────
  // Categories: Class Test (1), Course Work (2), University Exam (5)
  const [repoCategory, setRepoCategory] = useState<string>(() => categoryParam)
  const [repoCourseUnitGuid, setRepoCourseUnitGuid] = useState<string>('')
  const [repoTypeFilters, setRepoTypeFilters] = useState<string[]>([])
  const [repoSecFilters, setRepoSecFilters] = useState<string[]>([])
  const [repoOpenCol, setRepoOpenCol] = useState<'type' | 'sec' | null>(null)
  const repoFilterType: 'ALL' | 'MCQ' | 'DQ' = repoTypeFilters.length === 1 ? (repoTypeFilters[0] as 'MCQ' | 'DQ') : 'ALL'
  const setRepoFilterType = (t: 'ALL' | 'MCQ' | 'DQ') => setRepoTypeFilters(t === 'ALL' ? [] : [t])
  // The on-screen Theory/Practical pick — only offered for combined units.
  // Read `repoUeFilterType` (derived below), which forces single-type units
  // to their own type.
  const [repoUeFilterChoice, setRepoUeFilterType] = useState<'THEORY' | 'PRACTICAL'>(() =>
    ueTypeParam === 'PRACTICAL' ? 'PRACTICAL' : 'THEORY'
  )
  const [repoSearch, setRepoSearch] = useState<string>('')

  // ── Tab 2: Bulk Excel Import Scope (Question Bank API) ──────────────────────
  // Categories: Class Test (1), Course Work (2), University Exam (5)
  const [importCategory, setImportCategory] = useState<string>(() => categoryParam)
  const [importCourseUnitGuid, setImportCourseUnitGuid] = useState<string>('')
  const [importUeType, setImportUeType] = useState<number | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [sheetNames, setSheetNames] = useState<string[]>([])
  const [selectedSheet, setSelectedSheet] = useState<string>('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [showUploadBox, setShowUploadBox] = useState<boolean>(false)

  // ── Excel Preview Table State ───────────────────────────────────────────────
  const [previewRows, setPreviewRows] = useState<QuestionPreviewItem[] | null>(null)
  const [previewTypeFilters, setPreviewTypeFilters] = useState<string[]>([])
  const [previewSecFilters, setPreviewSecFilters] = useState<string[]>([])
  const [previewOpenCol, setPreviewOpenCol] = useState<'type' | 'sec' | null>(null)
  const previewFilterType: 'ALL' | 'MCQ' | 'DQ' = previewTypeFilters.length === 1 ? (previewTypeFilters[0] as 'MCQ' | 'DQ') : 'ALL'
  const setPreviewFilterType = (t: 'ALL' | 'MCQ' | 'DQ') => setPreviewTypeFilters(t === 'ALL' ? [] : [t])
  const [previewSearch, setPreviewSearch] = useState<string>('')

  // ── Modals State ────────────────────────────────────────────────────────────
  const [isAddingQuestion, setIsAddingQuestion] = useState<boolean>(false)
  const [editingQuestion, setEditingQuestion] = useState<QuestionDto | null>(null)
  const [viewingQuestion, setViewingQuestion] = useState<QuestionDto | null>(null)
  const [questionToDelete, setQuestionToDelete] = useState<QuestionDto | null>(null)
  const [showDeleteBankModal, setShowDeleteBankModal] = useState<boolean>(false)
  const [successModal, setSuccessModal] = useState<{ title: string; subtitle: string } | null>(null)

  // ── Section Scroll Refs ─────────────────────────────────────────────────────
  const previewSectionRef = useRef<HTMLDivElement>(null)

  // ── Global Queries ──────────────────────────────────────────────────────────
  const { data: intakes, isLoading: isLoadingIntakes } = useIntakesDropdown()
  const { data: currentIntake } = useCurrentAcademicIntake()

  // ── Tab 1 Queries: Question Repository (Single Question Endpoints) ──────────
  const {
    data: singleCategories,
    isLoading: isLoadingSingleCategories,
    isError: isSingleCategoriesError,
    error: singleCategoriesError,
    refetch: refetchSingleCategories,
  } = useSingleQuestionCategories(activeTab === 'repository')
  const repoUnitsQuery = useSingleQuestionCourseUnits(
    intakeGuid,
    loggedInUserGuid || undefined,
    activeTab === 'repository'
  )
  const repoCourseUnits = repoUnitsQuery.data

  const {
    data: liveQuestions,
    isLoading: isLoadingQuestions,
    isFetching: isFetchingQuestions,
    isError: isLiveQuestionsError,
    error: liveQuestionsError,
    refetch: refetchQuestions,
  } = useQuestions(
    repoCourseUnitGuid,
    Number(repoCategory),
    intakeGuid,
    activeTab === 'repository' && Boolean(repoCourseUnitGuid && repoCategory && intakeGuid)
  )

  // ── Tab 2 Queries: Bulk Excel Import (Question Bank Endpoints) ──────────────
  const {
    data: bankCategories,
    isLoading: isLoadingBankCategories,
    isError: isBankCategoriesError,
    error: bankCategoriesError,
    refetch: refetchBankCategories,
  } = useQuestionBankCategories(activeTab === 'import')
  const importUnitsQuery = useQuestionBankCourseUnits(
    intakeGuid,
    loggedInUserGuid,
    activeTab === 'import'
  )
  const importCourseUnits = importUnitsQuery.data
  const needsLecturer = activeTab === 'import' && !loggedInUserGuid

  // ── Derived Lookups: Tab 2 (Import) ─────────────────────────────────────────
  const selectedImportUnit = useMemo(() => {
    return importCourseUnits?.find(u => u.courseUnitGuid === importCourseUnitGuid)
  }, [importCourseUnits, importCourseUnitGuid])

  const isImportUniversityExam = String(importCategory) === String(CATEGORY_UNIVERSITY_EXAM)
  const importAllowedUeTypes = selectedImportUnit?.allowedUeTypes ?? null
  const importUeOptions = useMemo(() => {
    if (!isImportUniversityExam) return []
    if (importAllowedUeTypes && importAllowedUeTypes.length > 0) return importAllowedUeTypes
    return [UE_TYPE.Theory, UE_TYPE.Practical]
  }, [isImportUniversityExam, importAllowedUeTypes])

  const showImportUeRadios = isImportUniversityExam && importUeOptions.length > 1
  const effectiveImportUeType = useMemo(() => {
    if (!isImportUniversityExam) return null
    if (importUeOptions.length === 1) return importUeOptions[0]
    return importUeType !== null ? importUeType : (importUeOptions.includes(UE_TYPE.Theory) ? UE_TYPE.Theory : (importUeOptions[0] ?? null))
  }, [isImportUniversityExam, importUeOptions, importUeType])

  // ── Tab 2: Query already uploaded questions for selected course unit & category ──
  const {
    data: importExistingQuestions,
    isLoading: isLoadingImportExistingQuestions,
    isFetching: isFetchingImportExistingQuestions,
    isError: isImportExistingQuestionsError,
    error: importExistingQuestionsError,
  } = useQuestions(
    importCourseUnitGuid,
    Number(importCategory),
    intakeGuid,
    Boolean(activeTab === 'import' && importCourseUnitGuid && importCategory && intakeGuid)
  )

  const importTheoryCount = useMemo(
    () => importExistingQuestions?.filter(q => q.universityExamType === 0 || q.universityExamType === null || q.universityExamType === undefined).length ?? 0,
    [importExistingQuestions],
  )
  const importPracticalCount = useMemo(
    () => importExistingQuestions?.filter(q => q.universityExamType === 1).length ?? 0,
    [importExistingQuestions],
  )

  // Filter existing questions by selected exam type (Theory / Practical) when category is University Exam
  const currentImportQuestions = useMemo(() => {
    if (!importExistingQuestions) return []
    if (isImportUniversityExam && effectiveImportUeType !== null) {
      if (effectiveImportUeType === 1) {
        return importExistingQuestions.filter((q) => q.universityExamType === 1)
      } else {
        return importExistingQuestions.filter((q) => q.universityExamType === 0 || q.universityExamType === null || q.universityExamType === undefined)
      }
    }
    return importExistingQuestions
  }, [importExistingQuestions, isImportUniversityExam, effectiveImportUeType])

  useEffect(() => {
    setShowUploadBox(false)
  }, [importCourseUnitGuid, importCategory, effectiveImportUeType])

  useEffect(() => {
    if (activeTab === 'repository' && isSingleCategoriesError && singleCategoriesError) {
      setFailureModal({
        title: 'Category Load Failed',
        subtitle: extractApiErrorMessage(singleCategoriesError, 'Failed to load assessment categories.'),
      })
    } else if (activeTab === 'import' && isBankCategoriesError && bankCategoriesError) {
      setFailureModal({
        title: 'Category Load Failed',
        subtitle: extractApiErrorMessage(bankCategoriesError, 'Failed to load assessment categories.'),
      })
    }
  }, [activeTab, isSingleCategoriesError, singleCategoriesError, isBankCategoriesError, bankCategoriesError])

  // ── Mutations ───────────────────────────────────────────────────────────────
  const downloadTemplateMut = useDownloadQuestionBankTemplate()
  const sheetsMut = useQuestionBankSheets()
  const previewMut = useQuestionBankPreview()
  const importMut = useQuestionBankImport()
  const deleteSingleMut = useDeleteQuestion()
  const deleteBankMut = useDeleteQuestionBank()

  // ── Resolve logged-in faculty identity & UUID ──────────────────────────────
  useEffect(() => {
    const identity = getSessionIdentity()
    if (identity) {
      if (identity.displayName) setLoggedInUserName(identity.displayName)
      const guid =
        identity.employeeGuid ||
        identity.userGuid ||
        (identity as any)?.uuid ||
        (identity as any)?.id ||
        ''
      if (guid && !loggedInUserGuid) {
        setLoggedInUserGuid(guid)
      }
    }
  }, [loggedInUserGuid])

  // ── Auto-select current intake (or fall back if URL intake param is invalid) ──
  useEffect(() => {
    if (!intakeGuid) {
      if (currentIntake?.intakeGuid) {
        setIntakeGuid(currentIntake.intakeGuid)
      } else if (intakes && intakes.length > 0) {
        setIntakeGuid(intakes[0].intakeGuid)
      }
      return
    }
    if (intakeParam && intakeGuid === intakeParam && intakes && intakes.length > 0) {
      if (!intakes.some(i => i.intakeGuid === intakeParam)) {
        setIntakeGuid(currentIntake?.intakeGuid || intakes[0].intakeGuid)
      }
    }
  }, [currentIntake, intakes, intakeGuid, intakeParam])

  // ── Prefill Course Unit once dropdown options load for the requested intake ──
  useEffect(() => {
    if (!courseUnitParam || appliedCourseUnitParamRef.current === courseUnitParam) return
    if (!repoCourseUnits || repoCourseUnits.length === 0) return
    if (repoCourseUnits.some(u => u.courseUnitGuid === courseUnitParam)) {
      appliedCourseUnitParamRef.current = courseUnitParam
      setRepoCourseUnitGuid(courseUnitParam)
      setImportCourseUnitGuid(courseUnitParam)
    }
  }, [courseUnitParam, repoCourseUnits])

  // ── Reset course units only if previously selected unit is no longer available in intake ──
  useEffect(() => {
    if (repoCourseUnitGuid && repoCourseUnits && !repoCourseUnits.some(u => u.courseUnitGuid === repoCourseUnitGuid)) {
      setRepoCourseUnitGuid('')
    }
  }, [repoCourseUnits, repoCourseUnitGuid])

  useEffect(() => {
    if (importCourseUnitGuid && importCourseUnits && !importCourseUnits.some(u => u.courseUnitGuid === importCourseUnitGuid)) {
      setImportCourseUnitGuid('')
    }
  }, [importCourseUnits, importCourseUnitGuid])

  const handleIntakeChange = (val: string) => {
    setIntakeGuid(val)
    setRepoCourseUnitGuid('')
    setImportCourseUnitGuid('')
    setPreviewRows(null)
  }

  // ── File Selection & Sheets Fetching ────────────────────────────────────────
  const handleFilePicked = (pickedFile: File) => {
    if (!pickedFile.name.toLowerCase().endsWith('.xlsx')) {
      setFailureModal({ title: 'Invalid File', subtitle: 'Please upload an Excel workbook (.xlsx format).' })
      return
    }

    setFile(pickedFile)
    setPreviewRows(null)
    setSheetNames([])
    setSelectedSheet('')

    // Immediately fetch sheet names
    sheetsMut.mutate(pickedFile, {
      onSuccess: (sheets) => {
        if (sheets && sheets.length > 0) {
          setSheetNames(sheets)
          const defaultSheet = sheets.find(s => s.toLowerCase() === 'questions') ?? sheets[0]
          setSelectedSheet(defaultSheet)
        } else {
          setSheetNames([])
          setSelectedSheet('')
        }
      },
      onError: (err) => {
        setFailureModal({ title: 'Sheet Load Failed', subtitle: extractApiErrorMessage(err, 'Failed to inspect workbook sheets.') })
      },
    })
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      handleFilePicked(files[0])
    }
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilePicked(e.dataTransfer.files[0])
    }
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleClearFile = () => {
    setFile(null)
    setSheetNames([])
    setSelectedSheet('')
    setPreviewRows(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  // ── Preview Submission ──────────────────────────────────────────────────────
  const handlePreview = () => {
    if (!file) {
      setFailureModal({ title: 'File Required', subtitle: 'Please select an Excel file to preview.' })
      return
    }
    if (!importCourseUnitGuid) {
      setFailureModal({ title: 'Selection Required', subtitle: 'Please select a Course Unit for bulk import.' })
      return
    }
    if (!importCategory) {
      setFailureModal({ title: 'Selection Required', subtitle: 'Please select an Assessment Category for bulk import.' })
      return
    }
    if (!intakeGuid) {
      setFailureModal({ title: 'Selection Required', subtitle: 'Please select an Academic Intake.' })
      return
    }
    if (isImportUniversityExam && effectiveImportUeType === null) {
      setFailureModal({ title: 'Exam Type Required', subtitle: 'This is a combined course unit. Please select Theory or Practical before previewing.' })
      return
    }

    previewMut.mutate(
      {
        file,
        sheetName: selectedSheet || undefined,
        courseUnitGuid: importCourseUnitGuid,
        category: Number(importCategory),
        intakeGuid,
        universityExamType: isImportUniversityExam ? effectiveImportUeType : undefined,
      },
      {
        onSuccess: (data) => {
          setPreviewRows(data)
          setSuccessModal({ title: 'Preview Loaded', subtitle: `Preview loaded successfully (${data.length} question(s)).` })
          setTimeout(() => {
            previewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }, 100)
        },
        onError: (err) => {
          setPreviewRows(null)
          const msg = extractApiErrorMessage(err, 'Validation failed. Please verify the Excel sheet structure.')
          setFailureModal({
            title: 'Excel Sheet Validation Failed',
            subtitle: /no valid data/i.test(msg)
              ? `${msg} The uploaded file contains only column headers (Row 1) with no question rows below it.`
              : msg,
          })
        },
      },
    )
  }

  // ── Import / Save Submission ────────────────────────────────────────────────
  const handleImport = () => {
    if (!file || !importCourseUnitGuid || !importCategory || !intakeGuid) {
      setFailureModal({ title: 'Selection Required', subtitle: 'Missing required fields for import.' })
      return
    }
    if (isImportUniversityExam && effectiveImportUeType === null) {
      setFailureModal({ title: 'Exam Type Required', subtitle: 'This is a combined course unit. Please select Theory or Practical before uploading.' })
      return
    }

    importMut.mutate(
      {
        file,
        sheetName: selectedSheet || undefined,
        courseUnitGuid: importCourseUnitGuid,
        category: Number(importCategory),
        intakeGuid,
        universityExamType: isImportUniversityExam ? effectiveImportUeType : undefined,
      },
      {
        onSuccess: (res) => {
          const count = previewRows?.length ?? 0
          setSuccessModal({
            title: 'Questions Uploaded Successfully!',
            // Backend's own message first; existing count text as fallback.
            subtitle: res?.message || `${count > 0 ? `${count} question(s)` : 'Questions'} committed to the Question Bank database.`,
          })
          handleClearFile()
          // Automatically sync repository unit; live questions invalidate via useQuestionBankImport
          if (importCategory === '2') {
            setRepoCategory('2')
          }
          if (importCourseUnitGuid) {
            setRepoCourseUnitGuid(importCourseUnitGuid)
          }
          setShowUploadBox(false)
          setActiveTab('import')
        },
        onError: (err) => {
          const msg = extractApiErrorMessage(err, 'Import failed. Please check validation rules.')
          setFailureModal({
            title: 'Import Failed',
            subtitle: /no valid data/i.test(msg)
              ? `${msg} The uploaded file contains only column headers (Row 1) with no question rows below it.`
              : msg,
          })
        },
      },
    )
  }

  // ── Single Question Delete ──────────────────────────────────────────────────
  const handleConfirmDeleteSingle = () => {
    if (!questionToDelete) return

    deleteSingleMut.mutate(questionToDelete.questionGuid, {
      onSuccess: () => {
        setSuccessModal({ title: 'Question Deleted', subtitle: 'Question deleted successfully!' })
        setQuestionToDelete(null)
      },
      onError: (err) => {
        setFailureModal({ title: 'Delete Failed', subtitle: extractApiErrorMessage(err, 'Failed to delete question.') })
      },
    })
  }

  // ── Delete Entire Bank Questions ────────────────────────────────────────────
  const handleConfirmDeleteBank = () => {
    const targetUnit = activeTab === 'import' ? importCourseUnitGuid : repoCourseUnitGuid
    const targetCat = activeTab === 'import' ? importCategory : repoCategory
    if (!targetUnit || !targetCat || !intakeGuid) return

    deleteBankMut.mutate(
      {
        courseUnitGuid: targetUnit,
        category: Number(targetCat),
        intakeGuid,
        universityExamType: deleteBankUeType,
      },
      {
        onSuccess: (res) => {
          setShowDeleteBankModal(false)
          setPreviewRows(null)
          setSuccessModal({
            title: 'Question Bank Cleared',
            subtitle: res.message || 'The questions have been soft-deleted from the database.',
          })
        },
        onError: (err) => {
          setFailureModal({ title: 'Delete Failed', subtitle: extractApiErrorMessage(err, 'Failed to delete question bank.') })
        },
      },
    )
  }

  // ── Template Download ───────────────────────────────────────────────────────
  const handleDownloadTemplate = () => {
    downloadTemplateMut.mutate(undefined, {
      onSuccess: () => {
        setSuccessModal({ title: 'Template Downloaded', subtitle: 'Template download started.' })
      },
      onError: (err) => {
        setFailureModal({ title: 'Download Failed', subtitle: extractApiErrorMessage(err, 'Failed to generate template download link.') })
      },
    })
  }

  // ── Derived Lookups: Tab 1 (Repository) ─────────────────────────────────────
  const selectedRepoUnit = useMemo(() => {
    return repoCourseUnits?.find(u => u.courseUnitGuid === repoCourseUnitGuid)
  }, [repoCourseUnits, repoCourseUnitGuid])

  const isRepoUniversityExam = String(repoCategory) === String(CATEGORY_UNIVERSITY_EXAM)
  const repoAllowedUeTypes = selectedRepoUnit?.allowedUeTypes ?? null

  const repoUeTypeInfo = useMemo(() => {
    if (!isRepoUniversityExam || !selectedRepoUnit) return null
    const types = repoAllowedUeTypes

    if (types && types.length > 0) {
      const has0 = types.includes(0)
      const has1 = types.includes(1)

      if (has0 && has1) {
        return { label: 'Combined', type: 'combined', badgeClass: 'badge-purple' }
      }
      if (has1 && !has0) {
        return { label: 'Practical', type: 'practical', badgeClass: 'badge-amber' }
      }
      if (has0 && !has1) {
        return { label: 'Theory', type: 'theory', badgeClass: 'badge-cyan' }
      }
    }

    // Default fallback if not specified: Combined
    return { label: 'Combined', type: 'combined', badgeClass: 'badge-purple' }
  }, [isRepoUniversityExam, selectedRepoUnit, repoAllowedUeTypes])

  // Practical-only / theory-only units always show their own type; only
  // combined units follow the Theory/Practical toggle.
  const repoUeFilterType: 'THEORY' | 'PRACTICAL' =
    repoUeTypeInfo?.type === 'practical' ? 'PRACTICAL'
    : repoUeTypeInfo?.type === 'theory' ? 'THEORY'
    : repoUeFilterChoice

  // Which University Exam bank "Delete All" removes: the backend keeps Theory
  // and Practical separately and deletes Theory when no type is sent, so the
  // Practical bank must be targeted explicitly. Single-type units use their
  // own type; combined units use the Theory/Practical selection on screen.
  // null for other categories (no UE type is sent).
  const repoDeleteUeType: number | null = !isRepoUniversityExam
    ? null
    : repoUeTypeInfo?.type === 'practical' ? UE_TYPE.Practical
    : repoUeTypeInfo?.type === 'theory' ? UE_TYPE.Theory
    : repoUeFilterType === 'PRACTICAL' ? UE_TYPE.Practical : UE_TYPE.Theory
  const deleteBankUeType: number | null = activeTab === 'import'
    ? (isImportUniversityExam ? effectiveImportUeType : null)
    : repoDeleteUeType

  const selectedRepoCategoryObj = useMemo(() => {
    if (!repoCategory) return null
    const defaultList = [
      { value: 1, name: 'Class Test' },
      { value: 2, name: 'Course Work' },
      { value: 5, name: 'University Exam' },
    ]
    const list = singleCategories && singleCategories.length > 0 ? singleCategories : defaultList
    return list.find(c => String(c.value) === String(repoCategory)) || null
  }, [singleCategories, repoCategory])

  // ── Derived Lookups: Tab 2 (Import) ─────────────────────────────────────────
  const selectedImportCategoryObj = useMemo(() => {
    if (!importCategory) return null
    const defaultList = [
      { value: 1, name: 'Class Test' },
      { value: 2, name: 'Course Work' },
      { value: 5, name: 'University Exam' },
    ]
    const list = bankCategories && bankCategories.length > 0 ? bankCategories : defaultList
    return list.find(c => String(c.value) === String(importCategory)) || null
  }, [bankCategories, importCategory])

  // Shared active-tab context for View Details & Edit Question modals (used across both tabs)
  const activeModalUnitGuid = activeTab === 'import' ? importCourseUnitGuid : repoCourseUnitGuid
  const activeModalCategory = Number(activeTab === 'import' ? importCategory : repoCategory)
  const activeModalUnit = activeTab === 'import' ? selectedImportUnit : selectedRepoUnit
  const activeModalCategoryObj = activeTab === 'import' ? selectedImportCategoryObj : selectedRepoCategoryObj
  const activeModalInitialUeType = activeTab === 'import'
    ? effectiveImportUeType
    : (repoUeFilterType === 'THEORY' ? UE_TYPE.Theory : UE_TYPE.Practical)

  // ── Global Lookups ──────────────────────────────────────────────────────────
  const selectedIntake = useMemo(() => {
    return intakes?.find(i => i.intakeGuid === intakeGuid)
  }, [intakes, intakeGuid])

  // ── Filtered Live Questions ─────────────────────────────────────────────────
  const repoSecOpts = useMemo(
    () => getSectionFilterOpts(liveQuestions || []),
    [liveQuestions]
  )

  const filteredLiveQuestions = useMemo(() => {
    if (!liveQuestions) return []
    return liveQuestions.filter((q) => {
      if (repoTypeFilters.length > 0 && !repoTypeFilters.includes(q.questionType === 1 ? 'MCQ' : 'DQ')) return false
      if (repoSecFilters.length > 0) {
        const sLabel = questionSectionLabel(q.level)
        if (!sLabel || !repoSecFilters.includes(sLabel)) return false
      }
      if (repoCategory === '5') {
        if (repoUeFilterType === 'THEORY' && q.universityExamType === 1) return false
        if (repoUeFilterType === 'PRACTICAL' && q.universityExamType !== 1) return false
      }
      if (repoSearch.trim()) {
        const needle = repoSearch.toLowerCase()
        const matchQ = q.questionText?.toLowerCase().includes(needle)
        const matchAns = q.answerText?.toLowerCase().includes(needle)
        const matchOpts =
          q.option1Text?.toLowerCase().includes(needle) ||
          q.option2Text?.toLowerCase().includes(needle) ||
          q.option3Text?.toLowerCase().includes(needle) ||
          q.option4Text?.toLowerCase().includes(needle)
        return matchQ || matchAns || matchOpts
      }
      return true
    })
  }, [liveQuestions, repoTypeFilters, repoSecFilters, repoUeFilterType, repoCategory, repoSearch])

  const liveMcqCount = useMemo(() => {
    let list = liveQuestions || []
    if (repoCategory === '5') {
      if (repoUeFilterType === 'THEORY') list = list.filter(q => q.universityExamType !== 1)
      if (repoUeFilterType === 'PRACTICAL') list = list.filter(q => q.universityExamType === 1)
    }
    return list.filter(q => q.questionType === 1).length
  }, [liveQuestions, repoCategory, repoUeFilterType])

  const liveDqCount = useMemo(() => {
    let list = liveQuestions || []
    if (repoCategory === '5') {
      if (repoUeFilterType === 'THEORY') list = list.filter(q => q.universityExamType !== 1)
      if (repoUeFilterType === 'PRACTICAL') list = list.filter(q => q.universityExamType === 1)
    }
    return list.filter(q => q.questionType === 2).length
  }, [liveQuestions, repoCategory, repoUeFilterType])
  const repoTheoryCount = useMemo(
    () => liveQuestions?.filter(q => q.universityExamType !== 1).length ?? 0,
    [liveQuestions],
  )
  const repoPracticalCount = useMemo(
    () => liveQuestions?.filter(q => q.universityExamType === 1).length ?? 0,
    [liveQuestions],
  )

  // ── Filtered Preview Rows ───────────────────────────────────────────────────
  const previewSecOpts = useMemo(
    () => getSectionFilterOpts(previewRows || []),
    [previewRows]
  )

  const filteredPreviewRows = useMemo(() => {
    if (!previewRows) return []
    return previewRows.filter((item) => {
      if (previewTypeFilters.length > 0 && !previewTypeFilters.includes(item.questionType)) {
        return false
      }
      if (previewSecFilters.length > 0) {
        const sLabel = questionSectionLabel(item.level)
        if (!sLabel || !previewSecFilters.includes(sLabel)) return false
      }
      if (previewSearch.trim()) {
        const needle = previewSearch.toLowerCase()
        const matchQuestion = item.question?.toLowerCase().includes(needle)
        const matchAnswer = item.answer?.toLowerCase().includes(needle)
        const matchOptions =
          item.option1?.toLowerCase().includes(needle) ||
          item.option2?.toLowerCase().includes(needle) ||
          item.option3?.toLowerCase().includes(needle) ||
          item.option4?.toLowerCase().includes(needle)
        return matchQuestion || matchAnswer || matchOptions
      }
      return true
    })
  }, [previewRows, previewTypeFilters, previewSecFilters, previewSearch])

  const previewMcqCount = useMemo(
    () => previewRows?.filter(r => r.questionType === 'MCQ').length ?? 0,
    [previewRows],
  )
  const previewDqCount = useMemo(
    () => previewRows?.filter(r => r.questionType === 'DQ').length ?? 0,
    [previewRows],
  )

  const isFormValidForPreview = Boolean(
    file &&
    importCourseUnitGuid &&
    importCategory &&
    intakeGuid &&
    !sheetsMut.isPending &&
    (!isImportUniversityExam || effectiveImportUeType !== null),
  )

  return (
    <div className="page active">
      {/* ── Page Header ─────────────────────────────────────────────────────── */}
      <div className="pg-hdr flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div className="flex-1 min-w-0">
          <div className="pg-title flex items-center gap-2 flex-wrap">
            <span>Question Bank Upload</span>
          </div>
          <div className="pg-sub text-xs text-slate-500">
            Manage course examination questions individually or in bulk via Excel (.xlsx)
          </div>
        </div>
        <PageHelpButton />
      </div>

      {/* ── Unified Filter Card ───── */}
      <div className="flex flex-col items-stretch gap-4 mb-4">
        {/* Unified Filter & Academic Scope Card */}
        <div className="card p-4 flex-1 min-w-0 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between pb-3 mb-3 border-b border-slate-100 gap-2">
            <div className="font-semibold text-sm text-slate-800 flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center text-xs font-bold">
                <i className="lni lni-funnel"></i>
              </span>
              <span>
                {activeTab === 'repository'
                  ? 'Question Repository Scope & Filters'
                  : 'Bulk Import Scope & Target'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Col 1: Academic Intake */}
            <div className="fg mb-0">
              <label className="lbl">
                Academic Intake <span className="text-red-500">*</span>
              </label>
              <SearchSelect
                options={
                  intakes?.map(i => ({
                    value: i.intakeGuid,
                    label: `${i.intakeCode} — ${i.description}`,
                  })) || []
                }
                value={intakeGuid}
                onChange={handleIntakeChange}
                placeholder={isLoadingIntakes ? 'Loading intakes...' : 'Select intake'}
                disabled={isLoadingIntakes}
              />
            </div>

            {/* Col 2: Assessment Category (Shows loading spinner on tab change) */}
            <div className="fg mb-0">
              <label className="lbl flex items-center justify-between">
                <span>
                  Assessment Category <span className="text-red-500">*</span>
                </span>
                {isCategoryLoading && (
                  <span className="flex items-center gap-1 text-[11px] text-indigo-600 font-semibold animate-pulse">
                    <span className="inline-block w-2.5 h-2.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></span>
                    <span>Loading...</span>
                  </span>
                )}
              </label>
              <SearchSelect
                options={
                  activeTab === 'repository'
                    ? (singleCategories?.map(c => ({
                        value: String(c.value),
                        label: c.name,
                      })) ?? [])
                    : (bankCategories?.map(c => ({
                        value: String(c.value),
                        label: c.name,
                      })) ?? [])
                }
                value={activeTab === 'repository' ? repoCategory : importCategory}
                onChange={val => {
                  if (activeTab === 'repository') {
                    setRepoCategory(val)
                    setRepoUeFilterType('THEORY')
                  } else {
                    setImportCategory(val)
                    setImportUeType(null)
                    setPreviewRows(null)
                  }
                }}
                placeholder={
                  isCategoryLoading
                    ? `Loading ${activeTab === 'repository' ? 'Repository' : 'Bulk'} categories...`
                    : (activeTab === 'repository' ? isLoadingSingleCategories : isLoadingBankCategories)
                      ? 'Loading categories...'
                      : (activeTab === 'repository' ? isSingleCategoriesError : isBankCategoriesError)
                        ? 'Failed to load categories'
                        : 'Select category'
                }
                disabled={
                  isCategoryLoading ||
                  (activeTab === 'repository'
                    ? isLoadingSingleCategories || isSingleCategoriesError
                    : isLoadingBankCategories || isBankCategoriesError)
                }
                isLoading={
                  isCategoryLoading ||
                  (activeTab === 'repository' ? isLoadingSingleCategories : isLoadingBankCategories)
                }
              />
              {(activeTab === 'repository' ? isSingleCategoriesError : isBankCategoriesError) && (
                <div className="text-[11px] text-red-600 mt-1 truncate">
                  Failed to load categories.{' '}
                  <button
                    type="button"
                    className="underline font-semibold hover:text-red-700"
                    onClick={() => (activeTab === 'repository' ? refetchSingleCategories() : refetchBankCategories())}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>

            {/* Col 3: Course Unit */}
            <div className="fg mb-0">
              <label className="lbl flex items-center justify-between">
                <span>
                  Course Unit <span className="text-red-500">*</span>
                </span>
                {((activeTab === 'repository' ? repoUnitsQuery.isFetching : importUnitsQuery.isFetching) || isCategoryLoading) && (
                  <span className="text-[11px] text-indigo-500 font-normal">Updating...</span>
                )}
              </label>
              <SearchSelect
                options={
                  (activeTab === 'repository' ? repoCourseUnits : importCourseUnits)?.map(u => ({
                    value: u.courseUnitGuid,
                    label: u.courseUnitCode
                      ? `${u.courseUnitCode} — ${u.courseUnitName || 'Untitled Unit'}`
                      : (u.courseUnitName || 'Untitled Unit'),
                  })) || []
                }
                value={activeTab === 'repository' ? repoCourseUnitGuid : importCourseUnitGuid}
                onChange={val => {
                  if (activeTab === 'repository') {
                    setRepoCourseUnitGuid(val)
                    setRepoUeFilterType('THEORY')
                  } else {
                    setImportCourseUnitGuid(val)
                    setImportUeType(null)
                    setPreviewRows(null)
                  }
                }}
                placeholder={
                  !intakeGuid
                    ? 'Pick Academic Intake first'
                    : isCategoryLoading || (activeTab === 'repository' ? repoUnitsQuery.isLoading : (needsLecturer || importUnitsQuery.isLoading))
                      ? 'Loading course units...'
                      : (activeTab === 'repository' ? repoCourseUnits : importCourseUnits)?.length === 0
                        ? 'No course units found for this intake'
                        : 'Select course unit'
                }
                disabled={
                  !intakeGuid ||
                  isCategoryLoading ||
                  (activeTab === 'repository' ? repoUnitsQuery.isLoading : (needsLecturer || importUnitsQuery.isLoading))
                }
                isLoading={
                  isCategoryLoading ||
                  (activeTab === 'repository' ? repoUnitsQuery.isLoading : importUnitsQuery.isLoading)
                }
              />
            </div>
          </div>

          {/* University Exam Type (Theory / Practical / Combined) Selector for Question Repository */}
          {activeTab === 'repository' && isRepoUniversityExam && repoCourseUnitGuid && repoUeTypeInfo && (
            <div className="mt-3 pt-3 border-t border-slate-100">
              {repoUeTypeInfo.type === 'combined' ? (
                <div className="w-full flex flex-col gap-2">
                  <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-gradient-to-r from-purple-50/80 via-slate-50/60 to-white py-2 px-3 rounded-xl border border-purple-200/80 shadow-2xs">
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="w-6 h-6 rounded-md bg-purple-600 text-white flex items-center justify-center text-xs font-bold shadow-2xs shrink-0">
                        <i className="lni lni-layers" />
                      </div>
                      <span className="text-xs font-bold text-slate-800 whitespace-nowrap">
                        University Exam Type <span className="text-purple-600">*</span>
                      </span>
                      <span className="badge badge-purple text-[10px] font-bold py-0.5 px-2 whitespace-nowrap">
                        Combined Unit
                      </span>
                    </div>

                    <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg shadow-2xs gap-0.5 shrink-0 self-start sm:self-auto">
                      <button
                        type="button"
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          repoUeFilterType === 'THEORY'
                            ? 'bg-blue-600 text-white shadow-xs font-bold'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                        }`}
                        onClick={() => setRepoUeFilterType('THEORY')}
                      >
                        <i className="lni lni-book text-xs" />
                        <span>Theory</span>
                        {repoTheoryCount > 0 && (
                          <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${repoUeFilterType === 'THEORY' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 border border-slate-200'}`}>
                            {repoTheoryCount}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          repoUeFilterType === 'PRACTICAL'
                            ? 'bg-amber-600 text-white shadow-xs font-bold'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                        }`}
                        onClick={() => setRepoUeFilterType('PRACTICAL')}
                      >
                        <i className="lni lni-cog text-xs" />
                        <span>Practical</span>
                        {repoPracticalCount > 0 && (
                          <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${repoUeFilterType === 'PRACTICAL' ? 'bg-amber-700 text-white' : 'bg-slate-100 text-slate-700 border border-slate-200'}`}>
                            {repoPracticalCount}
                          </span>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Combined Unit Info Alert */}
                  <div className="flex items-center gap-2 text-xs text-purple-900 bg-purple-50/70 py-1.5 px-3 rounded-lg border border-purple-200/60">
                    <i className="lni lni-information text-purple-600 shrink-0 text-sm" />
                    <span>
                      This is a <strong>Combined Course Unit</strong>. Both <strong>Theory</strong> and <strong>Practical</strong> questions must be uploaded.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="w-full flex items-center gap-2 text-xs text-slate-700 bg-slate-50/90 py-1.5 px-3 rounded-xl border border-slate-200/90 shadow-2xs">
                  <span className="w-5 h-5 rounded-md bg-blue-50 text-blue-600 border border-blue-200/60 flex items-center justify-center text-[10px] shrink-0">
                    <i className="lni lni-information" />
                  </span>
                  <span className="font-bold text-slate-800 whitespace-nowrap">University Exam Type:</span>
                  <span className={`badge ${repoUeTypeInfo.badgeClass} font-bold whitespace-nowrap text-[11px] py-0.5 px-2.5`}>
                    {repoUeTypeInfo.label}
                  </span>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    (Auto-selected)
                  </span>
                </div>
              )}
            </div>
          )}

          {/* University Exam Type (Theory / Practical) Selector for Bulk Import */}
          {activeTab === 'import' && isImportUniversityExam && importCourseUnitGuid && (
            <div className="mt-3 pt-3 border-t border-slate-100">
              {showImportUeRadios ? (
                <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-gradient-to-r from-blue-50/80 via-slate-50/60 to-white py-2 px-3 rounded-xl border border-blue-200/80 shadow-2xs">
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-bold shadow-2xs shrink-0">
                      <i className="lni lni-layers" />
                    </div>
                    <span className="text-xs font-bold text-slate-900 whitespace-nowrap">
                      University Exam Type <span className="text-red-500">*</span>
                    </span>
                    <span className="badge badge-amber text-[10px] font-bold py-0.5 px-2 whitespace-nowrap">
                      Combined Unit
                    </span>
                  </div>

                  <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg shadow-2xs gap-0.5 shrink-0 self-start sm:self-auto overflow-x-auto max-w-full">
                    <button
                      type="button"
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        effectiveImportUeType === UE_TYPE.Theory
                          ? 'bg-blue-600 text-white shadow-xs font-bold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                      onClick={() => {
                        setImportUeType(UE_TYPE.Theory)
                        setPreviewRows(null)
                        setShowUploadBox(false)
                      }}
                    >
                      <i className="lni lni-book text-xs" />
                      <span>Theory</span>
                      {importTheoryCount > 0 && (
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                          effectiveImportUeType === UE_TYPE.Theory ? 'bg-blue-800 text-white' : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}>
                          {importTheoryCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        effectiveImportUeType === UE_TYPE.Practical
                          ? 'bg-blue-600 text-white shadow-xs font-bold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                      onClick={() => {
                        setImportUeType(UE_TYPE.Practical)
                        setPreviewRows(null)
                        setShowUploadBox(false)
                      }}
                    >
                      <i className="lni lni-cog text-xs" />
                      <span>Practical</span>
                      {importPracticalCount > 0 && (
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                          effectiveImportUeType === UE_TYPE.Practical ? 'bg-blue-800 text-white' : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}>
                          {importPracticalCount}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="w-full flex items-center gap-2 text-xs text-slate-700 bg-slate-50/90 py-1.5 px-3 rounded-xl border border-slate-200/90">
                  <span className="w-5 h-5 rounded-md bg-blue-50 text-blue-600 border border-blue-200/60 flex items-center justify-center text-[10px] shrink-0">
                    <i className="lni lni-information" />
                  </span>
                  <span className="font-bold text-slate-800 whitespace-nowrap">University Exam Type:</span>
                  <span className={`badge ${effectiveImportUeType === 1 ? 'badge-amber' : 'badge-cyan'} font-bold whitespace-nowrap text-[11px] py-0.5 px-2`}>
                    {effectiveImportUeType === 1 ? 'Practical' : 'Theory'}
                  </span>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    (Auto-selected)
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

      </div>

      {/* ── Mode Tabs: positioned below the Scope & Filters card ───── */}
      <div className="pc-tabs mb-4">
        <button
          type="button"
          className={`pc-tab-btn${activeTab === 'repository' ? ' active' : ''}`}
          onClick={() => handleTabChange('repository')}
        >
          <i className="lni lni-library"></i> Question Repository
        </button>
        <button
          type="button"
          className={`pc-tab-btn${activeTab === 'import' ? ' active' : ''}`}
          onClick={() => handleTabChange('import')}
        >
          <i className="lni lni-cloud-upload"></i> Bulk Excel Import
        </button>
      </div>

      {/* ── Active Tab Workspace: Expanded to 100% Full Width ───── */}
      <div className="w-full">

        {/* ───────────────────────────────────────────────────────────────────
            SECTION 1: QUESTION REPOSITORY CONTENT (FULL WIDTH)
           ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'repository' && (
          <div className="space-y-4 w-full">

              {/* Questions List Card */}
              <div className="card p-4">
                {/* Header Bar */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-3 mb-3 border-b border-slate-100 gap-3">
                  <div className="flex-1 min-w-0">
                    <div className={`font-semibold text-base text-slate-800 ${selectedRepoUnit ? 'mb-1' : ''} flex items-center gap-2 flex-wrap`}>
                      <span className="w-6 h-6 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center text-xs font-bold">
                        <i className="lni lni-list"></i>
                      </span>
                      <span>Active Questions List</span>
                      {selectedRepoUnit && (
                        <span className="font-mono text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded">
                          {selectedRepoUnit.courseUnitCode}
                        </span>
                      )}
                    </div>
                    {selectedRepoUnit && (
                      <div className="text-xs text-slate-500 leading-relaxed">
                        Course: <strong className="text-slate-800">{selectedRepoUnit.courseUnitName || 'Untitled Unit'}</strong>
                        {selectedIntake && (
                          <>
                            {' • '}
                            Intake: <strong className="text-slate-800">{selectedIntake.intakeCode}</strong>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto sm:ml-auto">
                    {permissions.add && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm flex items-center gap-1.5 whitespace-nowrap"
                      onClick={() => setIsAddingQuestion(true)}
                      disabled={!repoCourseUnitGuid || !repoCategory || !intakeGuid}
                      title="Add a single new question to the selected course unit bank"
                    >
                      <i className="lni lni-plus"></i>
                      <span>Add Single Question</span>
                    </button>
                    )}

                    {permissions.delete && repoCourseUnitGuid && (liveQuestions && liveQuestions.length > 0) && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm flex items-center gap-1.5 whitespace-nowrap"
                        onClick={() => setShowDeleteBankModal(true)}
                        title="Delete all questions in this question bank"
                      >
                        <i className="lni lni-trash-can"></i>
                        <span>Delete All</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Filter Toolbar with Counts & Search */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200/70">
                      <button
                        type="button"
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${repoFilterType === 'ALL'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                          }`}
                        onClick={() => setRepoFilterType('ALL')}
                      >
                        <span>All Questions</span>
                        <span className="badge badge-neu text-[11px] font-bold px-1.5 py-0.2">
                          {isRepoUniversityExam
                            ? (repoUeFilterType === 'THEORY' ? repoTheoryCount : repoPracticalCount)
                            : (liveQuestions?.length ?? 0)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${repoFilterType === 'MCQ'
                          ? 'bg-white text-purple-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                          }`}
                        onClick={() => setRepoFilterType('MCQ')}
                      >
                        <span>Multiple Choice</span>
                        <span className="badge badge-purple text-[11px] font-bold px-1.5 py-0.2">
                          {liveMcqCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5 ${repoFilterType === 'DQ'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                          }`}
                        onClick={() => setRepoFilterType('DQ')}
                      >
                        <span>Descriptive</span>
                        <span className="badge badge-blue text-[11px] font-bold px-1.5 py-0.2">
                          {liveDqCount}
                        </span>
                      </button>
                    </div>
                  </div>

                  <TableSearch
                    className="w-full sm:w-72"
                    placeholder="Search question text or answer..."
                    value={repoSearch}
                    onChange={setRepoSearch}
                    results={filteredLiveQuestions.slice(0, 5).map(q => ({
                      id: q.questionGuid,
                      primary: stripHtmlTags(q.questionText) || 'Untitled Question',
                      secondary: `${q.questionType === 1 ? 'MCQ' : 'DQ'} • Ans: ${stripHtmlTags(q.answerText)}`,
                    }))}
                    onSelect={r => setRepoSearch(r.primary)}
                  />
                </div>

                {/* Live Questions Table */}
                <ScrollTable
                  maxHeight="540px"
                  filters={{ type: repoTypeFilters, sec: repoSecFilters }}
                  onResetFilters={() => { setRepoTypeFilters([]); setRepoSecFilters([]) }}
                >
                  <table style={{ minWidth: 880, width: '100%' }}>
                    <thead className="sticky top-0 z-10 shadow-xs">
                      <tr>
                        <th style={{ width: 48, textAlign: 'center' }}>ACTION</th>
                        <th style={{ width: 45, textAlign: 'center' }}>#</th>
                        <FilterTh
                          label="TYPE"
                          opts={QUESTION_TYPE_FILTER_OPTS}
                          isOpen={repoOpenCol === 'type'}
                          activeFilter={repoTypeFilters}
                          onToggle={(e) => { e.stopPropagation(); setRepoOpenCol(c => c === 'type' ? null : 'type') }}
                          onSelect={(vals) => { setRepoTypeFilters(vals); setRepoOpenCol(null) }}
                          onClear={() => { setRepoTypeFilters([]); setRepoOpenCol(null) }}
                          onClose={() => setRepoOpenCol(null)}
                        />
                        <th style={{ minWidth: 280, maxWidth: 460 }}>QUESTION</th>
                        <th style={{ minWidth: 260 }}>OPTIONS</th>
                        <th style={{ minWidth: 160 }}>ANSWER</th>
                        {repoSecOpts.length > 0 ? (
                          <FilterTh
                            label="SECTION"
                            opts={repoSecOpts}
                            isOpen={repoOpenCol === 'sec'}
                            activeFilter={repoSecFilters}
                            onToggle={(e) => { e.stopPropagation(); setRepoOpenCol(c => c === 'sec' ? null : 'sec') }}
                            onSelect={(vals) => { setRepoSecFilters(vals); setRepoOpenCol(null) }}
                            onClear={() => { setRepoSecFilters([]); setRepoOpenCol(null) }}
                            onClose={() => setRepoOpenCol(null)}
                          />
                        ) : (
                          <th style={{ width: 85, textAlign: 'center' }}>SECTION</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {isLoadingQuestions ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--g500)' }}>
                            <span className="inline-block w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mb-2"></span>
                            <div className="text-xs font-medium">Fetching live questions from repository...</div>
                          </td>
                        </tr>
                      ) : isLiveQuestionsError ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--clr-red, #dc2626)' }}>
                            <i className="lni lni-warning text-3xl block mb-2 opacity-80"></i>
                            <div className="text-sm font-semibold">{(liveQuestionsError as Error)?.message || 'Failed to load questions from repository.'}</div>
                            <div className="text-xs text-slate-500 mt-1">
                              Please check the server response or retry.
                            </div>
                            <div className="mt-4">
                              <button
                                type="button"
                                className="btn btn-neu btn-sm"
                                onClick={() => refetchQuestions()}
                              >
                                <i className="lni lni-reload mr-1"></i> Retry
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : !repoCategory || !repoCourseUnitGuid ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--g500)' }}>
                            <i className="lni lni-funnel text-3xl block mb-2 opacity-40"></i>
                            <div className="text-sm font-semibold text-slate-700">
                              {!repoCategory && !repoCourseUnitGuid
                                ? 'Please select Assessment Category and Course Unit above'
                                : !repoCategory
                                ? 'Please select an Assessment Category above'
                                : 'Please select a Course Unit above'}
                            </div>
                            <div className="text-xs text-slate-400 mt-1">
                              Choose your category and course unit to inspect active questions.
                            </div>
                          </td>
                        </tr>
                      ) : filteredLiveQuestions.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--g400)' }}>
                            <i className="lni lni-inbox text-3xl block mb-2 opacity-40"></i>
                            <div className="text-sm font-semibold text-slate-700">No questions found in this Question Bank</div>
                            <div className="text-xs text-slate-400 mt-1">
                              There are currently no active questions for {selectedRepoUnit?.courseUnitCode} under {selectedRepoCategoryObj?.name || 'this category'}.
                            </div>
                            <div className="mt-4 flex items-center justify-center gap-2">
                              {permissions.add && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm flex items-center gap-1.5"
                                onClick={() => setIsAddingQuestion(true)}
                              >
                                <i className="lni lni-plus"></i>
                                <span>Add First Question</span>
                              </button>
                              )}
                              {permissions.import && (
                                <button
                                  type="button"
                                  className="btn btn-neu btn-sm flex items-center gap-1.5"
                                  onClick={() => handleTabChange('import')}
                                >
                                  <i className="lni lni-upload"></i>
                                  <span>Upload Excel (.xlsx)</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : (
                        filteredLiveQuestions.map((q, idx) => (
                          <tr key={q.questionGuid || idx} className="hover:bg-slate-50/80 transition-colors">
                            {/* ActionMenu in First Column */}
                            <td style={{ width: 48, textAlign: 'center' }}>
                              <ActionMenu tooltip="Question Actions">
                                <button
                                  type="button"
                                  className="btn btn-neu btn-sm flex items-center gap-1.5"
                                  onClick={() => setViewingQuestion(q)}
                                >
                                  <i className="lni lni-eye text-indigo-600"></i>
                                  <span>View Details</span>
                                </button>
                                {permissions.edit && (
                                  <button
                                    type="button"
                                    className="btn btn-neu btn-sm flex items-center gap-1.5"
                                    onClick={() => setEditingQuestion(q)}
                                  >
                                    <i className="lni lni-pencil-alt text-amber-600"></i>
                                    <span>Edit Question</span>
                                  </button>
                                )}
                                {permissions.delete && (
                                  <button
                                    type="button"
                                    className="btn btn-neu btn-sm flex items-center gap-1.5 text-red-600"
                                    onClick={() => setQuestionToDelete(q)}
                                  >
                                    <i className="lni lni-trash-can"></i>
                                    <span>Delete Question</span>
                                  </button>
                                )}
                              </ActionMenu>
                            </td>

                            {/* SL No */}
                            <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: 12, color: 'var(--g500)' }}>
                              {idx + 1}
                            </td>

                            {/* Type Badge */}
                            <td style={{ textAlign: 'center' }}>
                              <span
                                className={`badge ${q.questionType === 1 ? 'badge-purple' : 'badge-blue'
                                  }`}
                              >
                                {q.questionType === 1 ? 'MCQ' : 'DQ'}
                              </span>
                            </td>

                            {/* Question Text */}
                            <td style={{ whiteSpace: 'normal', minWidth: 280, maxWidth: 460, lineHeight: 1.6, color: 'var(--g800)' }}>
                              <RichTextDisplay content={q.questionText} />
                              {q.imageUrl && <QuestionImageThumb url={q.imageUrl} fileName={q.imageFileName} />}
                            </td>

                            {/* Options */}
                            <td style={{ whiteSpace: 'normal', minWidth: 260 }}>
                              {q.questionType === 1 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                                  <div className={`border rounded px-2 py-0.5 ${q.answerText === q.option1Text ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                                    <strong className="text-slate-400 mr-1">A:</strong>
                                    {q.option1Text || '—'}
                                  </div>
                                  <div className={`border rounded px-2 py-0.5 ${q.answerText === q.option2Text ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                                    <strong className="text-slate-400 mr-1">B:</strong>
                                    {q.option2Text || '—'}
                                  </div>
                                  <div className={`border rounded px-2 py-0.5 ${q.answerText === q.option3Text ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                                    <strong className="text-slate-400 mr-1">C:</strong>
                                    {q.option3Text || '—'}
                                  </div>
                                  <div className={`border rounded px-2 py-0.5 ${q.answerText === q.option4Text ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                                    <strong className="text-slate-400 mr-1">D:</strong>
                                    {q.option4Text || '—'}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400 text-xs italic">Descriptive (No options)</span>
                              )}
                            </td>

                            {/* Answer */}
                            <td style={{ whiteSpace: 'normal', minWidth: 160 }}>
                              {q.questionType === 1 ? (
                                <span className="inline-block bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11.5px] px-2.5 py-1 rounded font-medium font-mono font-bold">
                                  {stripHtmlTags(q.answerText)}
                                </span>
                              ) : (
                                <span className="inline-block bg-slate-50 border border-slate-200 text-slate-700 text-xs px-2.5 py-1 rounded font-medium max-w-[220px] truncate" title={stripHtmlTags(q.answerText)}>
                                  <RichTextDisplay content={q.answerText} />
                                </span>
                              )}
                            </td>

                            {/* Section */}
                            <td style={{ textAlign: 'center' }}>
                              {q.level ? (
                                <span
                                  className="badge badge-neu text-xs font-mono font-semibold"
                                  title={`Section ${q.level === 1 ? 'A' : q.level === 2 ? 'B' : q.level === 3 ? 'C' : q.level}`}
                                >
                                  {q.level === 1 ? 'Sec A' : q.level === 2 ? 'Sec B' : q.level === 3 ? 'Sec C' : `L${q.level}`}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ScrollTable>
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────────────
              RIGHT PANEL 2: BULK EXCEL IMPORT CONTENT
             ─────────────────────────────────────────────────────────────────── */}
          {activeTab === 'import' && (
            <div className="space-y-4">
              {isImportExistingQuestionsError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-xs flex items-center gap-2">
                  <i className="lni lni-warning text-base shrink-0" />
                  <span>{(importExistingQuestionsError as Error)?.message || 'Failed to load existing questions for this course unit.'}</span>
                </div>
              )}

              {/* If questions already exist for current type and user has not toggled upload box: Show Existing Questions */}
              {currentImportQuestions && currentImportQuestions.length > 0 && !showUploadBox ? (
                <ExistingQuestionsTable
                  canAdd={permissions.import}
                  canEdit={permissions.edit}
                  canDelete={permissions.delete}
                  questions={currentImportQuestions}
                  allQuestions={importExistingQuestions ?? []}
                  selectedUeType={isImportUniversityExam ? effectiveImportUeType : undefined}
                  allowedUeTypes={isImportUniversityExam ? importUeOptions : undefined}
                  isLoading={isLoadingImportExistingQuestions}
                  isFetching={isFetchingImportExistingQuestions}
                  onUploadClick={() => setShowUploadBox(true)}
                  onDeleteBankClick={() => setShowDeleteBankModal(true)}
                  onViewQuestion={setViewingQuestion}
                  onEditQuestion={setEditingQuestion}
                  courseUnitCode={selectedImportUnit?.courseUnitCode}
                  courseUnitName={selectedImportUnit?.courseUnitName}
                  categoryName={selectedImportCategoryObj?.name}
                  intakeCode={selectedIntake?.intakeCode}
                />
              ) : !permissions.import ? (
                <div className="card p-8 text-center">
                  <i className="lni lni-lock text-2xl text-slate-400 block mb-2"></i>
                  <div className="text-sm font-semibold text-slate-700">No questions uploaded yet</div>
                  <div className="text-xs text-slate-500 mt-1">
                    You have view-only access. Import permission is required to upload Excel question banks.
                  </div>
                </div>
              ) : (
                /* Upload Card */
                <div className="card p-5">
                  <div className="flex flex-wrap items-center justify-between pb-3 mb-4 border-b border-slate-100 gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-xs">
                        <i className="lni lni-cloud-upload"></i>
                      </span>
                      <div className="card-title mb-0">Upload Questions via Excel (.xlsx)</div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {permissions.download && (
                        <button
                          type="button"
                          className="btn btn-neu btn-sm flex items-center gap-1.5 shadow-xs text-xs"
                          onClick={handleDownloadTemplate}
                          disabled={downloadTemplateMut.isPending}
                          title="Download the official 9-column question import template"
                        >
                          {downloadTemplateMut.isPending ? (
                            <>
                              <span className="inline-block w-3.5 h-3.5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin"></span>
                              <span>Generating Link...</span>
                            </>
                          ) : (
                            <>
                              <i className="lni lni-download text-slate-600"></i>
                              <span>Download Template (.xlsx)</span>
                            </>
                          )}
                        </button>
                      )}

                      {/* Back to existing questions toggle if bank already has questions for current type */}
                      {currentImportQuestions && currentImportQuestions.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-neu btn-sm flex items-center gap-1.5"
                          onClick={() => setShowUploadBox(false)}
                        >
                          <i className="lni lni-arrow-left"></i>
                          <span>Back to Existing Questions ({currentImportQuestions.length})</span>
                        </button>
                      )}
                    </div>
                  </div>

                {/* Template Format Note */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3 text-xs text-slate-600 mb-4 flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <strong className="text-slate-800">Required 9 Columns:</strong> 1. Sl No · 2. Question · 3. Type (MCQ/DQ) · 4. Option 1 · 5. Option 2 · 6. Option 3 · 7. Option 4 · 8. Answer · 9. Section (1/2/3)
                  </div>
                  <span className="text-[11px] font-mono bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-500">
                    .xlsx format only
                  </span>
                </div>

                {/* File Upload Dropzone & Sheet Selector */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start mb-4">
                  <div className="lg:col-span-2">
                    <input
                      type="file"
                      ref={fileInputRef}
                      accept=".xlsx"
                      onChange={handleFileInputChange}
                      className="hidden"
                      id="qb-file-input"
                    />

                    {!file ? (
                      <div
                        onDrop={handleDrop}
                        onDragOver={handleDragOver}
                        onClick={() => fileInputRef.current?.click()}
                        className="border-2 border-dashed border-slate-300 hover:border-indigo-500 bg-slate-50 hover:bg-indigo-50/20 rounded-xl p-6 text-center cursor-pointer transition-all duration-200 group flex flex-col items-center justify-center min-h-[120px]"
                      >
                        <div className="w-10 h-10 rounded-full bg-slate-100 group-hover:bg-indigo-100 text-slate-500 group-hover:text-indigo-600 flex items-center justify-center text-xl mb-1.5 transition-colors">
                          <i className="lni lni-cloud-upload"></i>
                        </div>
                        <div className="text-sm font-semibold text-slate-800 group-hover:text-indigo-600">
                          Drop your Excel (.xlsx) file here or <span className="underline decoration-indigo-300">browse</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          Must follow the official 9-column format · Maximum 10MB
                        </div>
                      </div>
                    ) : (
                      <div className="border border-slate-200 rounded-xl p-3 bg-white shadow-xs flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl shrink-0">
                            <i className="lni lni-empty-file"></i>
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-slate-900 line-clamp-1">{file.name}</div>
                            <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                              <span>{(file.size / 1024).toFixed(1)} KB</span>
                              <span>•</span>
                              <span className="text-emerald-600 font-medium">Ready for preview</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="btn btn-neu btn-sm"
                            onClick={() => fileInputRef.current?.click()}
                            title="Choose a different file"
                          >
                            Replace
                          </button>
                          <button
                            type="button"
                            className="w-8 h-8 rounded-lg border border-slate-200 text-slate-400 hover:text-red-500 hover:border-red-200 hover:bg-red-50 flex items-center justify-center transition-colors"
                            onClick={handleClearFile}
                            title="Remove file"
                          >
                            <i className="lni lni-close text-xs"></i>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Sheet Selector */}
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 flex flex-col gap-3">
                    <div className="fg mb-0">
                      <label className="lbl flex items-center justify-between">
                        <span>Select Worksheet</span>
                        {sheetsMut.isPending && (
                          <span className="text-[11px] text-indigo-500 flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></span>
                            Scanning...
                          </span>
                        )}
                      </label>
                      <SearchSelect
                        options={sheetNames.map(s => ({ value: s, label: s }))}
                        value={selectedSheet}
                        onChange={val => {
                          setSelectedSheet(val)
                          setPreviewRows(null)
                        }}
                        placeholder={
                          !file
                            ? 'Upload file to load sheets'
                            : sheetsMut.isPending
                              ? 'Reading workbook sheets...'
                              : sheetNames.length === 0
                                ? 'No sheets detected'
                                : 'Select worksheet'
                        }
                        disabled={!file || sheetsMut.isPending || sheetNames.length === 0}
                      />
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-primary flex items-center gap-1.5"
                      onClick={handlePreview}
                      disabled={!isFormValidForPreview || previewMut.isPending}
                    >
                      {previewMut.isPending ? (
                        <>
                          <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                          <span>Validating & Parsing...</span>
                        </>
                      ) : (
                        <>
                          <i className="lni lni-eye"></i>
                          <span>Preview & Validate Questions</span>
                        </>
                      )}
                    </button>

                    {file && (
                      <button
                        type="button"
                        className="btn btn-neu flex items-center gap-1"
                        onClick={handleClearFile}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>
              )}

              {/* Excel Preview Grid Section */}
              {previewRows && (
                <div ref={previewSectionRef} style={{ scrollMarginTop: '20px' }} className="card">
                  <div className="card-hdr flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
                    <div>
                      <div className="card-title flex items-center gap-2 mb-1">
                        <span className="ctitle-icon">
                          <i className="lni lni-eye"></i>
                        </span>
                        <span>Question Bank Preview</span>
                        <span className="badge badge-green ml-2">Validated & Ready</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Course Unit: <strong className="text-slate-800 font-mono">{selectedImportUnit?.courseUnitCode || 'Selected Unit'}</strong>
                        {' • '}
                        Category: <strong className="text-slate-800">{selectedImportCategoryObj?.name || 'Category'}</strong>
                        {' • '}
                        Worksheet: <strong className="text-slate-800">{selectedSheet || 'Default'}</strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {permissions.import && (
                        <button
                          type="button"
                          className="btn btn-primary bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white flex items-center gap-2 px-5 py-2 shadow-xs font-semibold"
                          onClick={handleImport}
                          disabled={importMut.isPending}
                        >
                          {importMut.isPending ? (
                            <>
                              <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                              <span>Saving Questions...</span>
                            </>
                          ) : (
                            <>
                              <i className="lni lni-upload text-base"></i>
                              <span>Commit & Import Questions ({previewRows.length})</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-5 pt-0">
                    {/* KPI Summary Chips */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                        <div className="text-xs text-slate-500 font-medium">Total Questions</div>
                        <div className="text-xl font-bold text-slate-900 mt-0.5">{previewRows.length}</div>
                      </div>
                      <div className="bg-purple-50/60 border border-purple-200/60 rounded-lg p-3">
                        <div className="text-xs text-purple-700 font-medium">MCQ (Multiple Choice)</div>
                        <div className="text-xl font-bold text-purple-900 mt-0.5">{previewMcqCount}</div>
                      </div>
                      <div className="bg-blue-50/60 border border-blue-200/60 rounded-lg p-3">
                        <div className="text-xs text-blue-700 font-medium">DQ (Descriptive)</div>
                        <div className="text-xl font-bold text-blue-900 mt-0.5">{previewDqCount}</div>
                      </div>
                      <div className="bg-emerald-50/60 border border-emerald-200/60 rounded-lg p-3">
                        <div className="text-xs text-emerald-700 font-medium">Validation Status</div>
                        <div className="text-sm font-bold text-emerald-800 mt-1 flex items-center gap-1">
                          <i className="lni lni-checkmark-circle text-emerald-600"></i> All Rules Passed
                        </div>
                      </div>
                    </div>

                    {/* Filter Tabs & Standard TableSearch */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                        <button
                          type="button"
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${previewFilterType === 'ALL'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                            }`}
                          onClick={() => setPreviewFilterType('ALL')}
                        >
                          All ({previewRows.length})
                        </button>
                        <button
                          type="button"
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${previewFilterType === 'MCQ'
                            ? 'bg-white text-purple-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                            }`}
                          onClick={() => setPreviewFilterType('MCQ')}
                        >
                          MCQ ({previewMcqCount})
                        </button>
                        <button
                          type="button"
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${previewFilterType === 'DQ'
                            ? 'bg-white text-blue-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                            }`}
                          onClick={() => setPreviewFilterType('DQ')}
                        >
                          DQ ({previewDqCount})
                        </button>
                      </div>

                      <TableSearch
                        className="w-full sm:w-72"
                        placeholder="Search in questions or answers..."
                        value={previewSearch}
                        onChange={setPreviewSearch}
                        results={filteredPreviewRows.slice(0, 5).map(q => ({
                          id: q.slNo,
                          primary: q.question,
                          secondary: `${q.questionType} • Ans: ${q.answer}`,
                        }))}
                        onSelect={r => setPreviewSearch(r.primary)}
                      />
                    </div>

                    {/* Preview Table */}
                    <ScrollTable
                      className="no-sticky-col"
                      maxHeight="540px"
                      filters={{ type: previewTypeFilters, sec: previewSecFilters }}
                      onResetFilters={() => { setPreviewTypeFilters([]); setPreviewSecFilters([]) }}
                    >
                      <table style={{ width: '100%', minWidth: 820, tableLayout: 'auto' }}>
                        <thead className="sticky top-0 z-10 shadow-xs">
                          <tr>
                            <th style={{ width: 55, textAlign: 'center' }}>SL NO</th>
                            <FilterTh
                              label="TYPE"
                              opts={QUESTION_TYPE_FILTER_OPTS}
                              isOpen={previewOpenCol === 'type'}
                              activeFilter={previewTypeFilters}
                              onToggle={(e) => { e.stopPropagation(); setPreviewOpenCol(c => c === 'type' ? null : 'type') }}
                              onSelect={(vals) => { setPreviewTypeFilters(vals); setPreviewOpenCol(null) }}
                              onClear={() => { setPreviewTypeFilters([]); setPreviewOpenCol(null) }}
                              onClose={() => setPreviewOpenCol(null)}
                            />
                            <th style={{ minWidth: 240, maxWidth: 420 }}>QUESTION</th>
                            <th style={{ minWidth: 230, width: '28%' }}>OPTIONS</th>
                            <th style={{ minWidth: 150, width: '20%' }}>ANSWER</th>
                            {previewSecOpts.length > 0 ? (
                              <FilterTh
                                label="SECTION"
                                opts={previewSecOpts}
                                isOpen={previewOpenCol === 'sec'}
                                activeFilter={previewSecFilters}
                                onToggle={(e) => { e.stopPropagation(); setPreviewOpenCol(c => c === 'sec' ? null : 'sec') }}
                                onSelect={(vals) => { setPreviewSecFilters(vals); setPreviewOpenCol(null) }}
                                onClear={() => { setPreviewSecFilters([]); setPreviewOpenCol(null) }}
                                onClose={() => setPreviewOpenCol(null)}
                              />
                            ) : (
                              <th style={{ width: 75, textAlign: 'center' }}>SECTION</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredPreviewRows.length === 0 ? (
                            <tr>
                              <td colSpan={6} style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--g400)' }}>
                                <i className="lni lni-search text-2xl block mb-2 opacity-50"></i>
                                No questions match the current filter or search criteria.
                              </td>
                            </tr>
                          ) : (
                            filteredPreviewRows.map((q, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                                <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: 12, color: 'var(--g500)', width: 55 }}>
                                  {q.slNo}
                                </td>
                                <td style={{ textAlign: 'center', width: 75 }}>
                                  <span
                                    className={`badge ${q.questionType === 'MCQ' ? 'badge-purple' : 'badge-blue'
                                      }`}
                                  >
                                    {q.questionType}
                                  </span>
                                </td>
                                <td style={{ whiteSpace: 'normal', minWidth: 240, maxWidth: 420, lineHeight: 1.55, color: 'var(--g800)' }}>
                                  <RichTextDisplay content={q.question} />
                                </td>
                                <td style={{ whiteSpace: 'normal', minWidth: 230 }}>
                                  {q.questionType === 'MCQ' ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                                      <div className="bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-slate-700">
                                        <strong className="text-slate-400 mr-1">A:</strong>
                                        {q.option1}
                                      </div>
                                      <div className="bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-slate-700">
                                        <strong className="text-slate-400 mr-1">B:</strong>
                                        {q.option2}
                                      </div>
                                      <div className="bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-slate-700">
                                        <strong className="text-slate-400 mr-1">C:</strong>
                                        {q.option3}
                                      </div>
                                      <div className="bg-slate-50 border border-slate-200 rounded px-2 py-0.5 text-slate-700">
                                        <strong className="text-slate-400 mr-1">D:</strong>
                                        {q.option4}
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-slate-400 text-xs italic">Descriptive (No options)</span>
                                  )}
                                </td>
                                <td style={{ whiteSpace: 'normal', minWidth: 150 }}>
                                  <span className="inline-block bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11.5px] px-2.5 py-1 rounded font-medium max-w-full break-words">
                                    <RichTextDisplay content={q.answer} />
                                  </span>
                                </td>
                                <td style={{ textAlign: 'center', width: 75 }}>
                                  {q.level ? (
                                    <span
                                      className="badge badge-neu text-xs font-mono font-semibold"
                                      title={`Section ${String(q.level) === '1' ? 'A' : String(q.level) === '2' ? 'B' : String(q.level) === '3' ? 'C' : q.level}`}
                                    >
                                      {String(q.level) === '1'
                                        ? 'Sec A'
                                        : String(q.level) === '2'
                                          ? 'Sec B'
                                          : String(q.level) === '3'
                                            ? 'Sec C'
                                            : `L${q.level}`}
                                    </span>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </ScrollTable>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

      {/* ── Single Question Add Modal ───────────────────────────────────────── */}
      {isAddingQuestion && (
        <SingleQuestionModal
          isOpen={isAddingQuestion}
          onClose={() => setIsAddingQuestion(false)}
          courseUnitGuid={repoCourseUnitGuid}
          category={Number(repoCategory)}
          intakeGuid={intakeGuid}
          courseUnitCode={selectedRepoUnit?.courseUnitCode || ''}
          courseUnitName={selectedRepoUnit?.courseUnitName || ''}
          categoryName={selectedRepoCategoryObj?.name || ''}
          allowedUeTypes={selectedRepoUnit?.allowedUeTypes}
          initialUeType={repoUeFilterType === 'THEORY' ? 0 : 1}
          onSuccess={() => {}}
        />
      )}

      {/* ── Single Question Edit Modal ──────────────────────────────────────── */}
      {editingQuestion && (
        <SingleQuestionModal
          isOpen={Boolean(editingQuestion)}
          onClose={() => setEditingQuestion(null)}
          courseUnitGuid={activeModalUnitGuid}
          category={activeModalCategory}
          intakeGuid={intakeGuid}
          question={editingQuestion}
          courseUnitCode={activeModalUnit?.courseUnitCode || ''}
          courseUnitName={activeModalUnit?.courseUnitName || ''}
          categoryName={activeModalCategoryObj?.name || ''}
          allowedUeTypes={activeModalUnit?.allowedUeTypes}
          initialUeType={activeModalInitialUeType}
          onSuccess={() => {}}
        />
      )}

      {/* ── Question Details View Modal ─────────────────────────────────────── */}
      {viewingQuestion && (
        <div className="modal-overlay open" style={{ zIndex: 640 }}>
          <div
            className="modal modal-lg flex flex-col"
            onClick={e => e.stopPropagation()}
            style={{ maxWidth: 640 }}
          >
            <div className="modal-hdr modal-hdr-blue shrink-0">
              <div className="modal-title flex items-center gap-2">
                <i className="lni lni-eye"></i>
                <span>Question Details</span>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setViewingQuestion(null)}
              >
                <i className="lni lni-close"></i>
              </button>
            </div>

            <div className="modal-body p-5 flex flex-col gap-4 bg-slate-50 overflow-y-auto max-h-[70vh]">
              {/* Type, Level, & Scope Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-white border border-slate-200 rounded-lg shadow-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`badge ${viewingQuestion.questionType === 1 ? 'badge-purple' : 'badge-blue'
                      } text-xs font-semibold`}
                  >
                    {viewingQuestion.questionType === 1 ? 'Multiple Choice (MCQ)' : 'Descriptive Question (DQ)'}
                  </span>

                  {viewingQuestion.level ? (
                    <span className="badge badge-neu text-xs font-mono">
                      {viewingQuestion.level === 1
                        ? 'Section A'
                        : viewingQuestion.level === 2
                          ? 'Section B'
                          : viewingQuestion.level === 3
                            ? 'Section C'
                            : `Section ${viewingQuestion.level}`}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400 font-medium">Section: Not Required</span>
                  )}

                  {viewingQuestion.universityExamType !== undefined && viewingQuestion.universityExamType !== null && (
                    <span className={`badge ${viewingQuestion.universityExamType === 1 ? 'badge-amber' : 'badge-cyan'} text-xs font-semibold`}>
                      Exam Type: {viewingQuestion.universityExamType === 1 ? 'Practical' : 'Theory'}
                    </span>
                  )}
                </div>

                <div className="text-xs text-slate-500 font-mono font-medium">
                  {activeModalUnit?.courseUnitCode} • {activeModalCategoryObj?.name}
                </div>
              </div>

              {/* Question Text Card */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                  Question Statement
                </div>
                <div className="text-sm font-medium text-slate-800 leading-relaxed">
                  <RichTextDisplay content={viewingQuestion.questionText} />
                </div>
              </div>

              {/* Question Image (If attached) */}
              {viewingQuestion.imageUrl && (
                <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <i className="lni lni-image text-indigo-600 text-xs"></i>
                      <span>Attached Diagram / Image</span>
                    </div>
                    <a
                      href={viewingQuestion.imageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 hover:underline"
                    >
                      <span>Open full size</span>
                      <i className="lni lni-arrow-right text-[10px]"></i>
                    </a>
                  </div>

                  <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 flex items-center justify-center p-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={viewingQuestion.imageUrl}
                      alt={viewingQuestion.imageFileName || 'Question diagram'}
                      className="max-h-64 max-w-full rounded object-contain shadow-2xs"
                    />
                  </div>

                  {viewingQuestion.imageFileName && (
                    <div className="mt-2 text-[11px] text-slate-500 font-mono text-center">
                      {viewingQuestion.imageFileName}
                    </div>
                  )}
                </div>
              )}

              {/* Options Section (If MCQ) */}
              {viewingQuestion.questionType === 1 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2.5">
                    Options (A, B, C, D)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className={`p-2.5 rounded-lg border ${viewingQuestion.answerText === viewingQuestion.option1Text ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-medium' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <strong className="text-slate-400 block mb-1">Option A {viewingQuestion.answerText === viewingQuestion.option1Text && <span className="text-emerald-700 ml-1 font-bold">✓ Correct Answer</span>}</strong>
                      <div>{viewingQuestion.option1Text}</div>
                    </div>
                    <div className={`p-2.5 rounded-lg border ${viewingQuestion.answerText === viewingQuestion.option2Text ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-medium' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <strong className="text-slate-400 block mb-1">Option B {viewingQuestion.answerText === viewingQuestion.option2Text && <span className="text-emerald-700 ml-1 font-bold">✓ Correct Answer</span>}</strong>
                      <div>{viewingQuestion.option2Text}</div>
                    </div>
                    <div className={`p-2.5 rounded-lg border ${viewingQuestion.answerText === viewingQuestion.option3Text ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-medium' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <strong className="text-slate-400 block mb-1">Option C {viewingQuestion.answerText === viewingQuestion.option3Text && <span className="text-emerald-700 ml-1 font-bold">✓ Correct Answer</span>}</strong>
                      <div>{viewingQuestion.option3Text}</div>
                    </div>
                    <div className={`p-2.5 rounded-lg border ${viewingQuestion.answerText === viewingQuestion.option4Text ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-medium' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <strong className="text-slate-400 block mb-1">Option D {viewingQuestion.answerText === viewingQuestion.option4Text && <span className="text-emerald-700 ml-1 font-bold">✓ Correct Answer</span>}</strong>
                      <div>{viewingQuestion.option4Text}</div>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Correct Answer / Key */}
              <div className="bg-white border border-emerald-200/80 rounded-lg p-4 shadow-xs bg-emerald-50/30">
                <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <i className="lni lni-checkmark-circle text-emerald-600"></i>
                  <span>{viewingQuestion.questionType === 1 ? 'Verified Answer' : 'Descriptive Answer / Evaluation Rubric'}</span>
                </div>
                <div className="text-xs text-slate-800 leading-relaxed font-medium bg-white p-3 rounded border border-emerald-100">
                  <RichTextDisplay content={viewingQuestion.answerText} />
                </div>
              </div>
            </div>

            <div className="modal-footer shrink-0 flex items-center justify-end gap-2 p-4 bg-white border-t border-slate-200">
              {permissions.edit && (
                <button
                  type="button"
                  className="btn btn-primary flex items-center gap-1.5"
                  onClick={() => {
                    const target = viewingQuestion
                    setViewingQuestion(null)
                    setEditingQuestion(target)
                  }}
                >
                  <i className="lni lni-pencil-alt"></i>
                  <span>Edit Question</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-neu"
                onClick={() => setViewingQuestion(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Single Question Delete Confirmation Modal ──────────────────────── */}
      {questionToDelete && (
        <div className="modal-overlay open" style={{ zIndex: 670 }}>
          <div
            className="modal modal-md flex flex-col"
            onClick={e => e.stopPropagation()}
            style={{ maxWidth: 500 }}
          >
            <div className="modal-hdr modal-hdr-red shrink-0">
              <div className="modal-title flex items-center gap-2">
                <i className="lni lni-warning"></i>
                <span>Delete Question</span>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setQuestionToDelete(null)}
              >
                <i className="lni lni-close"></i>
              </button>
            </div>

            <div className="modal-body p-5 flex flex-col gap-4 bg-slate-50">
              <div className="bg-red-50 border border-red-200 text-red-900 rounded-lg p-3 text-xs leading-relaxed">
                <strong>Warning:</strong> Are you sure you want to delete this question from the Question Bank? This action cannot be undone.
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-700">
                <div className="font-semibold text-slate-500 mb-1">Question Text:</div>
                <div className="font-medium line-clamp-3 text-slate-900">
                  <RichTextDisplay content={questionToDelete.questionText} />
                </div>
              </div>
            </div>

            <div className="modal-footer shrink-0 flex items-center justify-end gap-2 p-4 bg-white border-t border-slate-200">
              <button
                type="button"
                className="btn btn-neu"
                onClick={() => setQuestionToDelete(null)}
                disabled={deleteSingleMut.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger flex items-center gap-1.5"
                onClick={handleConfirmDeleteSingle}
                disabled={deleteSingleMut.isPending}
              >
                {deleteSingleMut.isPending ? (
                  <>
                    <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <i className="lni lni-trash-can"></i>
                    <span>Confirm Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bulk Delete Bank Questions Modal ────────────────────────────────── */}
      {showDeleteBankModal && (
        <div className="modal-overlay open" style={{ zIndex: 670 }}>
          <div
            className="modal modal-md flex flex-col"
            onClick={e => e.stopPropagation()}
            style={{ maxWidth: 520 }}
          >
            <div className="modal-hdr modal-hdr-red shrink-0">
              <div className="modal-title flex items-center gap-2">
                <i className="lni lni-warning"></i>
                <span>Delete All Questions for Course Unit</span>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setShowDeleteBankModal(false)}
              >
                <i className="lni lni-close"></i>
              </button>
            </div>

            <div className="modal-body p-5 flex flex-col gap-4 bg-slate-50">
              <div className="bg-red-50 border border-red-200 text-red-900 rounded-lg p-3 text-xs leading-relaxed">
                <strong>Warning:</strong> Are you sure you want to delete all questions for this course unit in the selected category and intake? This action cannot be undone.
              </div>

              <div className="border border-slate-200 rounded-lg p-3.5 bg-white space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Course Unit:</span>
                  <strong className="text-slate-800 font-mono">
                    {activeTab === 'import'
                      ? (selectedImportUnit ? `${selectedImportUnit.courseUnitCode} — ${selectedImportUnit.courseUnitName}` : importCourseUnitGuid)
                      : (selectedRepoUnit ? `${selectedRepoUnit.courseUnitCode} — ${selectedRepoUnit.courseUnitName}` : repoCourseUnitGuid)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Assessment Category:</span>
                  <strong className="text-slate-800">
                    {activeTab === 'import' ? (selectedImportCategoryObj?.name || importCategory) : (selectedRepoCategoryObj?.name || repoCategory)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Academic Intake:</span>
                  <strong className="text-slate-800 font-mono">{selectedIntake?.intakeCode || intakeGuid}</strong>
                </div>
                {deleteBankUeType !== null && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Exam Type:</span>
                    <strong className={deleteBankUeType === UE_TYPE.Practical ? 'text-amber-700' : 'text-cyan-700'}>
                      {deleteBankUeType === UE_TYPE.Practical ? 'Practical only' : 'Theory only'}
                    </strong>
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer shrink-0 flex items-center justify-end gap-2 p-4 bg-white border-t border-slate-200">
              <button
                type="button"
                className="btn btn-neu"
                onClick={() => setShowDeleteBankModal(false)}
                disabled={deleteBankMut.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger flex items-center gap-1.5"
                onClick={handleConfirmDeleteBank}
                disabled={deleteBankMut.isPending}
              >
                {deleteBankMut.isPending ? (
                  <>
                    <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <i className="lni lni-trash-can"></i>
                    <span>Confirm Soft Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Popup Notifications ─────────────────────────────────────────────── */}
      {successModal && (
        <SuccessPopupModal
          title={successModal.title}
          subtitle={successModal.subtitle}
          onClose={() => setSuccessModal(null)}
        />
      )}
      {failureModal && (
        <FailurePopupModal
          title={failureModal.title}
          subtitle={failureModal.subtitle}
          onClose={() => setFailureModal(null)}
        />
      )}
    </div>
  )
}

// The question's attached diagram, shown in the row so it can be read without
// opening it. Clicking opens the full-size image in a new tab. If the image
// can't be loaded (e.g. an expired link), it falls back to the plain link.
function QuestionImageThumb({ url, fileName }: { url: string; fileName?: string | null }) {
  const [failed, setFailed] = useState(false)
  const label = fileName ? `Open ${fileName} full size` : 'Open the attached image full size'
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={failed
        ? 'mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 rounded text-[11px] font-medium transition-colors'
        : 'group mt-2 block w-fit max-w-full rounded-md border border-slate-200 bg-slate-50 p-1 hover:border-blue-300 transition-colors'}
      title={label}
      aria-label={label}
      onClick={e => e.stopPropagation()}
    >
      {failed ? (
        <>
          <i className="lni lni-image text-xs"></i>
          <span>Image Attached</span>
          {fileName && <span className="text-slate-400 font-mono text-[10px]">({fileName})</span>}
        </>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded file URL; next/image can't optimise it on the static export
        <img
          src={url}
          alt={fileName ? `Attached image: ${fileName}` : 'Attached question image'}
          loading="lazy"
          onError={() => setFailed(true)}
          className="block max-h-40 max-w-full rounded object-contain"
        />
      )}
    </a>
  )
}

export default function QuestionBankUploadPage() {
  return (
    <Suspense fallback={null}>
      <QuestionBankUploadContent />
    </Suspense>
  )
}
