'use client'

import React, { useState, useEffect, useRef, useMemo } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { SuccessPopupModal } from '@/components/modals/shared/SuccessPopup'
import { FailurePopupModal } from '@/components/modals/shared/FailurePopup'
import { usePagePermissions, useRawPagePermissions } from '@/hooks/users/usePagePermissions'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import {
  useUeMarkImportScheduledUnits,
  useUeMarkImportExam,
  useDownloadUeMarkImportTemplate,
  useUeMarkImportSheets,
  useUeMarkImportPreview,
  useUeMarkImportImport
} from '@/hooks/assessment/useUeMarkImport'
import { UeMarkImportPreviewItem } from '@/lib/api/assessment/ueMarkImport'
import { hasTheoryMarks } from '@/lib/api/assessment/ueMarks'
import { PageHelpButton } from '@/components/HelpPanel'

function extractApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const apiErr = err as { errors?: unknown; message?: unknown }
    if (Array.isArray(apiErr.errors)) {
      const first = apiErr.errors.find((e): e is string => typeof e === 'string' && e.trim().length > 0)
      if (first) return first
    }
    if (typeof apiErr.message === 'string' && apiErr.message.trim().length > 0) {
      return apiErr.message
    }
  }
  return fallback
}

function pickPartForRow(
  row: { theoryExamGuid: string | null; practicalExamGuid: string | null },
  preferred: '0' | '1',
): '0' | '1' {
  if (row.theoryExamGuid && row.practicalExamGuid) return preferred === '1' ? '1' : '0'
  if (row.practicalExamGuid) return '1'
  return '0'
}

export default function UeMarkImportPage() {
  const permissions = usePagePermissions()
  const rawPermissions = useRawPagePermissions()
  const canImport = Boolean(permissions.import || permissions.add)
  const hasExplicitPreview = rawPermissions != null && 'preview' in rawPermissions
  const hasExplicitDownload = rawPermissions != null && 'download' in rawPermissions
  const canPreview = hasExplicitPreview ? Boolean(rawPermissions.preview) : canImport
  const canDownloadTemplate = hasExplicitDownload ? Boolean(rawPermissions.download) : canImport

  const [intakeGuid, setIntakeGuid] = useState('')
  const [programGuid, setProgramGuid] = useState('')
  const [semesterGuid, setSemesterGuid] = useState('')
  const [courseUnitGuid, setCourseUnitGuid] = useState('')
  const [ueType, setUeType] = useState<'0' | '1'>('0') // '0' = Theory, '1' = Practical

  const [file, setFile] = useState<File | null>(null)
  const [sheetNames, setSheetNames] = useState<string[]>([])
  const [selectedSheet, setSelectedSheet] = useState('')

  const [previewRows, setPreviewRows] = useState<UeMarkImportPreviewItem[] | null>(null)
  const [successModal, setSuccessModal] = useState<{ title: string; subtitle: string } | null>(null)
  const [failureModal, setFailureModal] = useState<{ title: string; subtitle: string } | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewSectionRef = useRef<HTMLDivElement>(null)

  // -- Queries --
  const { data: intakes = [], isLoading: isLoadingIntakes } = useIntakesDropdown()

  // Intake dropdown: only Current (currentIntake: true) + Previous (highest intakeCode < current).
  // Do not use currentAdmissionIntake; leave empty if no entry has currentIntake: true.
  const currentIntake = useMemo(() => intakes.find(i => Boolean(i.currentIntake)) ?? null, [intakes])
  const intakeOptions = useMemo(() => {
    if (!currentIntake) return []
    const previous = intakes
      .filter(i => !i.currentIntake && i.intakeCode < currentIntake.intakeCode)
      .sort((a, b) => b.intakeCode - a.intakeCode)[0]
    const list = previous ? [currentIntake, previous] : [currentIntake]
    return list.map(i => ({
      value: i.intakeGuid,
      label: `${i.description || `Intake ${i.intakeCode}`}${i.currentIntake ? ' (Current)' : ''}`,
    }))
  }, [intakes, currentIntake])

  const currentIntakeGuid = currentIntake?.intakeGuid ?? ''
  useEffect(() => {
    if (!intakeGuid && currentIntakeGuid) {
      setIntakeGuid(currentIntakeGuid)
    }
  }, [currentIntakeGuid, intakeGuid])

  const {
    data: scheduledUnits = [],
    isLoading: isLoadingScheduledUnits,
    isFetching: isFetchingScheduledUnits,
    isError: isScheduledUnitsError,
    error: scheduledUnitsError,
  } = useUeMarkImportScheduledUnits(intakeGuid, Boolean(intakeGuid))

  const noScheduledExams = Boolean(
    intakeGuid && !isLoadingScheduledUnits && !isFetchingScheduledUnits && !isScheduledUnitsError && scheduledUnits.length === 0,
  )

  const programOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const u of scheduledUnits) {
      if (!map.has(u.programGuid)) map.set(u.programGuid, u.programName)
    }
    return Array.from(map.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }))
  }, [scheduledUnits])

  const semesterOptions = useMemo(() => {
    if (!programGuid) return []
    const map = new Map<string, string>()
    for (const u of scheduledUnits) {
      if (u.programGuid === programGuid && !map.has(u.semesterGuid)) {
        map.set(u.semesterGuid, u.semesterName)
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }))
  }, [scheduledUnits, programGuid])

  const courseUnitOptions = useMemo(() => {
    if (programGuid && semesterGuid) {
      return scheduledUnits
        .filter(u => u.programGuid === programGuid && u.semesterGuid === semesterGuid)
        .map(u => ({ value: u.courseUnitGuid, label: `${u.unitCode} - ${u.unitName}` }))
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
    return new Set(scheduledUnits.filter(u => u.courseUnitGuid === courseUnitGuid).map(u => u.programGuid)).size
  }, [scheduledUnits, courseUnitGuid])

  const selectedRow = useMemo(() => {
    if (!courseUnitGuid || !programGuid || !semesterGuid) return null
    return scheduledUnits.find(
      u => u.courseUnitGuid === courseUnitGuid && u.programGuid === programGuid && u.semesterGuid === semesterGuid,
    ) ?? null
  }, [scheduledUnits, courseUnitGuid, programGuid, semesterGuid])

  const hasTheoryPart = Boolean(selectedRow?.theoryExamGuid)
  const hasPracticalPart = Boolean(selectedRow?.practicalExamGuid)
  const isCombinedUnit = hasTheoryPart && hasPracticalPart
  const selectedPartExamGuid = selectedRow
    ? (ueType === '1' ? selectedRow.practicalExamGuid : selectedRow.theoryExamGuid)
    : null

  const {
    data: examInfo,
    isLoading: isLoadingExamInfo,
    isFetching: isFetchingExamInfo,
    error: examError,
  } = useUeMarkImportExam(
    programGuid,
    semesterGuid,
    courseUnitGuid,
    intakeGuid,
    Number(ueType),
    Boolean(programGuid && semesterGuid && courseUnitGuid && intakeGuid && selectedPartExamGuid)
  )

  const targetExamGuid = selectedPartExamGuid || examInfo?.universityExamGuid || ''

  const examErrorMessage = useMemo(() => {
    if (!examError || !courseUnitGuid) return null
    return extractApiErrorMessage(examError, 'Failed to resolve exam details.')
  }, [examError, courseUnitGuid])

  const isTheoryExam = examInfo?.layout === 0
  const isTheoryNoRule = Boolean(isTheoryExam && examInfo && !hasTheoryMarks(examInfo.maxMarks))

  const downloadMut = useDownloadUeMarkImportTemplate()
  const sheetsMut = useUeMarkImportSheets()
  const previewMut = useUeMarkImportPreview()
  const importMut = useUeMarkImportImport()

  const handleClearFile = () => {
    setFile(null)
    setSheetNames([])
    setSelectedSheet('')
    setPreviewRows(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleProgramChange = (nextProgramGuid: string) => {
    if (!nextProgramGuid) {
      setProgramGuid('')
      setSemesterGuid('')
      setCourseUnitGuid('')
      setUeType('0')
      handleClearFile()
      return
    }
    // Multi-program unit: keep unit selected and take semester from that program's row.
    if (courseUnitGuid) {
      const match = scheduledUnits.find(u => u.courseUnitGuid === courseUnitGuid && u.programGuid === nextProgramGuid)
      if (match) {
        setProgramGuid(nextProgramGuid)
        setSemesterGuid(match.semesterGuid)
        setUeType(pickPartForRow(match, ueType))
        handleClearFile()
        return
      }
    }
    setProgramGuid(nextProgramGuid)
    setSemesterGuid('')
    setCourseUnitGuid('')
    setUeType('0')
    handleClearFile()
  }

  const handleSemesterChange = (val: string) => {
    setSemesterGuid(val)
    setCourseUnitGuid('')
    setUeType('0')
    handleClearFile()
  }

  const handleIntakeChange = (val: string) => {
    setIntakeGuid(val)
    setProgramGuid('')
    setSemesterGuid('')
    setCourseUnitGuid('')
    setUeType('0')
    handleClearFile()
  }

  const handleCourseUnitChange = (val: string) => {
    if (!val) {
      setCourseUnitGuid('')
      setUeType('0')
      handleClearFile()
      return
    }
    const row = (programGuid && semesterGuid
      ? scheduledUnits.find(u => u.courseUnitGuid === val && u.programGuid === programGuid && u.semesterGuid === semesterGuid)
      : undefined) ?? scheduledUnits.find(u => u.courseUnitGuid === val)

    setCourseUnitGuid(val)
    if (row) {
      if (!programGuid) setProgramGuid(row.programGuid)
      if (!semesterGuid || !programGuid) setSemesterGuid(row.semesterGuid)
      setUeType(pickPartForRow(row, '0'))
    } else {
      setUeType('0')
    }
    handleClearFile()
  }

  const handleClearSelection = () => {
    setProgramGuid('')
    setSemesterGuid('')
    setCourseUnitGuid('')
    setUeType('0')
    handleClearFile()
  }

  const handleUeTypeChange = (val: '0' | '1') => {
    if (val === ueType) return
    setUeType(val)
    handleClearFile()
  }

  const handleFilePicked = (pickedFile: File) => {
    if (!canPreview && !canImport) return
    if (!pickedFile.name.toLowerCase().endsWith('.xlsx')) {
      setFailureModal({ title: 'Invalid File', subtitle: 'Please upload an Excel workbook (.xlsx format).' })
      return
    }

    setFile(pickedFile)
    setPreviewRows(null)
    setSheetNames([])
    setSelectedSheet('')

    sheetsMut.mutate(pickedFile, {
      onSuccess: (sheets) => {
        if (sheets && sheets.length > 0) {
          setSheetNames(sheets)
          setSelectedSheet(sheets[0])
        } else {
          setSheetNames([])
          setSelectedSheet('')
        }
      },
      onError: (err: unknown) => {
        setFailureModal({ title: 'Sheet Load Failed', subtitle: extractApiErrorMessage(err, 'Failed to inspect workbook sheets.') })
      }
    })
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      handleFilePicked(files[0])
    }
  }

  const handlePreview = () => {
    if (!canPreview) return
    if (!file || !targetExamGuid) {
      setFailureModal({ title: 'Selection Required', subtitle: 'Please select a file and ensure exam info is loaded.' })
      return
    }

    setPreviewRows(null)
    previewMut.mutate({
      file,
      sheetName: selectedSheet || undefined,
      universityExamGuid: targetExamGuid
    }, {
      onSuccess: (data) => {
        setPreviewRows(data)
        setSuccessModal({ title: 'Preview Loaded', subtitle: `Preview loaded successfully (${data.length} records).` })
        setTimeout(() => {
          previewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 100)
      },
      onError: (err: unknown) => {
        setPreviewRows(null)
        setFailureModal({ title: 'Validation Error', subtitle: extractApiErrorMessage(err, 'Validation failed.') })
      }
    })
  }

  const handleImport = () => {
    if (!canImport) return
    if (!file || !targetExamGuid) {
      setFailureModal({ title: 'Selection Required', subtitle: 'Missing required fields.' })
      return
    }

    importMut.mutate({
      file,
      sheetName: selectedSheet || undefined,
      universityExamGuid: targetExamGuid
    }, {
      onSuccess: (res) => {
        setSuccessModal({
          title: 'Import Successful',
          subtitle: res.message || 'Marks have been saved successfully.',
        })
        handleClearFile()
      },
      onError: (err: unknown) => {
        setFailureModal({ title: 'Import Failed', subtitle: extractApiErrorMessage(err, 'Import failed.') })
      }
    })
  }

  const handleDownloadTemplate = () => {
    if (!canDownloadTemplate) return
    if (!targetExamGuid) {
      setFailureModal({ title: 'Exam Required', subtitle: 'Please select Course Unit to resolve exam first.' })
      return
    }

    downloadMut.mutate(targetExamGuid, {
      onSuccess: () => {
        setSuccessModal({ title: 'Template Downloaded', subtitle: 'Template downloaded successfully.' })
      },
      onError: (err: unknown) => {
        setFailureModal({ title: 'Download Failed', subtitle: extractApiErrorMessage(err, 'Failed to download template.') })
      }
    })
  }

  return (
    <div className="page active">
      <div className="pg-hdr flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div className="flex-1 min-w-0">
          <div className="pg-title flex items-center gap-2 flex-wrap">
            <span>University Exam Mark Import</span>
          </div>
          <div className="pg-sub text-xs text-slate-500">
            Upload and process legacy Excel templates for student marks.
          </div>
        </div>
        <PageHelpButton />
      </div>

      <div className="card mb-5 p-5">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="fg mb-0">
            <label className="lbl">Academic Intake <span className="text-red-500">*</span></label>
            <SearchSelect
              options={intakeOptions}
              value={intakeGuid}
              onChange={handleIntakeChange}
              disabled={isLoadingIntakes || intakeOptions.length === 0}
              placeholder={isLoadingIntakes ? 'Loading...' : '— Select Intake —'}
            />
          </div>

          <div className="fg mb-0">
            <label className="lbl">Programme <span className="text-red-500">*</span></label>
            <SearchSelect
              options={programOptions}
              value={programGuid}
              onChange={handleProgramChange}
              disabled={!intakeGuid || isLoadingScheduledUnits || noScheduledExams}
              isLoading={(isLoadingScheduledUnits || isFetchingScheduledUnits) && !!intakeGuid}
              placeholder={noScheduledExams ? 'No scheduled exams' : isLoadingScheduledUnits ? 'Loading...' : '— Select Programme —'}
            />
          </div>

          <div className="fg mb-0">
            <label className="lbl">Semester <span className="text-red-500">*</span></label>
            <SearchSelect
              options={semesterOptions}
              value={semesterGuid}
              onChange={handleSemesterChange}
              disabled={!programGuid || noScheduledExams}
              placeholder={!programGuid ? 'Select Programme first' : 'Select Semester'}
            />
          </div>

          <div className="fg mb-0">
            <label className="lbl">Course Unit <span className="text-red-500">*</span></label>
            <SearchSelect
              options={courseUnitOptions}
              value={courseUnitGuid}
              onChange={handleCourseUnitChange}
              disabled={!intakeGuid || isLoadingScheduledUnits || noScheduledExams}
              isLoading={(isLoadingScheduledUnits || isFetchingScheduledUnits) && !!intakeGuid}
              placeholder={noScheduledExams ? 'No scheduled exams' : isLoadingScheduledUnits ? 'Loading...' : '— Select Course Unit —'}
            />
          </div>

          {isCombinedUnit && (
            <div className="fg mb-0">
              <label className="lbl">Exam Component <span className="text-red-500">*</span></label>
              <div className="flex gap-4 items-center h-[38px] px-1">
                {hasTheoryPart && (
                  <label className="flex items-center gap-2 text-sm cursor-pointer font-medium text-slate-700">
                    <input
                      type="radio"
                      name="ueTypeRadio"
                      value="0"
                      checked={ueType === '0'}
                      onChange={() => handleUeTypeChange('0')}
                    />
                    Theory
                  </label>
                )}
                {hasPracticalPart && (
                  <label className="flex items-center gap-2 text-sm cursor-pointer font-medium text-slate-700">
                    <input
                      type="radio"
                      name="ueTypeRadio"
                      value="1"
                      checked={ueType === '1'}
                      onChange={() => handleUeTypeChange('1')}
                    />
                    Practical
                  </label>
                )}
              </div>
            </div>
          )}

          <div className="fg mb-0 flex items-end justify-between gap-3">
            <div>
              <label className="lbl text-slate-400">Maximum Marks</label>
              {isLoadingExamInfo ? (
                <div className="text-sm text-slate-500 animate-pulse">Resolving exam...</div>
              ) : examInfo ? (
                <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <span>{examInfo.examRuleTotalMark}</span>
                  {examInfo.isVerified && (
                    <span className="badge badge-green">Verified</span>
                  )}
                </div>
              ) : (
                <div className="text-sm text-slate-400">---</div>
              )}
            </div>
            {(programGuid || semesterGuid || courseUnitGuid || file || previewRows) && (
              <button
                type="button"
                className="btn btn-neu btn-sm"
                onClick={handleClearSelection}
              >
                <i className="lni lni-close"></i> Clear Selection
              </button>
            )}
          </div>
        </div>

        {unitProgramCount > 1 && (
          <div className="mt-3 text-xs font-medium text-b600">
            This unit is under {unitProgramCount} programs
          </div>
        )}

        {noScheduledExams && (
          <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm flex items-center gap-2">
            <i className="lni lni-warning text-base text-amber-600 flex-shrink-0" />
            <span>No scheduled exams</span>
          </div>
        )}

        {isScheduledUnitsError && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2">
            <i className="lni lni-warning text-base text-red-500 flex-shrink-0" />
            <span>{extractApiErrorMessage(scheduledUnitsError, 'Failed to load scheduled exams.')}</span>
          </div>
        )}

        {isTheoryNoRule && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2">
            <i className="lni lni-warning text-base text-red-500 flex-shrink-0" />
            <span>The exam rule has no section marks configured for this exam.</span>
          </div>
        )}

        {examErrorMessage && !isLoadingExamInfo && !isFetchingExamInfo && courseUnitGuid && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2">
            <i className="lni lni-warning text-base text-red-500 flex-shrink-0" />
            <span className="whitespace-pre-line">{examErrorMessage}</span>
          </div>
        )}
      </div>

      <div className="card mb-5 p-5">
        <div className="card-title mb-4">File Upload</div>
        {!canPreview && !canImport && !canDownloadTemplate ? (
          <div className="warn-box text-sm">
            <i className="lni lni-lock mt-0.5"></i>
            <span>You have view-only access — downloading templates, previewing, or importing marks requires permission.</span>
          </div>
        ) : (
          <>
            {(canPreview || canImport) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <div className="fg mb-0">
                  <label className="lbl">Select File <span className="text-red-500">*</span></label>
                  <div className="flex gap-2 items-center">
                    <input
                      type="file"
                      ref={fileInputRef}
                      accept=".xlsx"
                      onChange={handleFileInputChange}
                      className="ctrl flex-1 min-w-0"
                      disabled={!targetExamGuid || !examInfo || examInfo.isVerified}
                    />
                    {/* Same reset as Cancel: clears the file, sheet list and preview. */}
                    {file && (
                      <button
                        type="button"
                        className="btn btn-neu btn-sm"
                        onClick={handleClearFile}
                        disabled={previewMut.isPending || importMut.isPending}
                        aria-label={`Remove ${file.name}`}
                        title="Remove file"
                      >
                        <i className="lni lni-close"></i> Remove
                      </button>
                    )}
                  </div>
                </div>
                <div className="fg mb-0">
                  <label className="lbl">Select Sheet <span className="text-red-500">*</span></label>
                  <SearchSelect
                    options={sheetNames.map(s => ({ value: s, label: s }))}
                    value={selectedSheet}
                    onChange={v => {
                      setSelectedSheet(v)
                      setPreviewRows(null)
                    }}
                    disabled={!file || sheetNames.length === 0}
                    placeholder={!file ? 'Upload file first' : 'Select Sheet'}
                  />
                </div>
              </div>
            )}

            <div className={`${canPreview || canImport ? 'mt-5 ' : ''}flex gap-2`}>
              {canPreview && (
                <button
                  type="button"
                  className="btn btn-primary bg-indigo-600 text-white"
                  onClick={handlePreview}
                  disabled={!file || !selectedSheet || previewMut.isPending || isTheoryNoRule}
                  title={isTheoryNoRule ? "The exam rule has no section marks configured for this exam." : undefined}
                >
                  {previewMut.isPending ? 'Previewing...' : 'Preview'}
                </button>
              )}

              {(canPreview || canImport) && (
                <button
                  type="button"
                  className="btn btn-neu"
                  onClick={handleClearFile}
                  disabled={!file}
                >
                  Cancel
                </button>
              )}

              {canDownloadTemplate && (
                <button
                  type="button"
                  className="btn btn-neu ml-auto text-blue-600 flex items-center gap-1.5"
                  onClick={handleDownloadTemplate}
                  disabled={!targetExamGuid || !examInfo || downloadMut.isPending || isTheoryNoRule}
                  title={isTheoryNoRule ? 'The exam rule has no section marks configured for this exam.' : undefined}
                >
                  <i className={`lni ${downloadMut.isPending ? 'lni-spinner animate-spin' : 'lni-download'}`} />
                  {downloadMut.isPending ? 'Downloading...' : 'Template Download'}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {previewRows && previewRows.length > 0 && (
        <div ref={previewSectionRef} className="card p-0 overflow-hidden mb-5">
          <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
            <div className="font-bold text-slate-800">
              Preview Marks ({previewRows.length} records)
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="tbl w-full text-xs">
              <thead>
                <tr>
                  <th>Sl No</th>
                  <th>Matching Code</th>
                  {isTheoryExam ? (
                    <>
                      {examInfo?.maxMarks.sectionAMax != null && <th>Section A ({examInfo.maxMarks.sectionAMax})</th>}
                      {examInfo?.maxMarks.sectionBMax != null && <th>Section B ({examInfo.maxMarks.sectionBMax})</th>}
                      {examInfo?.maxMarks.sectionCMax != null && <th>Section C ({examInfo.maxMarks.sectionCMax})</th>}
                    </>
                  ) : (
                    <>
                      {previewRows.some(r => r.sectionAMark !== null) && <th>Section A</th>}
                      {previewRows.some(r => r.sectionBMark !== null) && <th>Section B</th>}
                      {previewRows.some(r => r.sectionCMark !== null) && <th>Section C</th>}
                      {(examInfo?.maxMarks.recordMax != null || previewRows.some(r => r.recordMark !== null)) && (
                        <th>Record {examInfo?.maxMarks.recordMax != null ? `(${examInfo.maxMarks.recordMax})` : ''}</th>
                      )}
                      {(examInfo?.maxMarks.codingMax != null || previewRows.some(r => r.codingMark !== null)) && (
                        <th>Coding {examInfo?.maxMarks.codingMax != null ? `(${examInfo.maxMarks.codingMax})` : ''}</th>
                      )}
                      {(examInfo?.maxMarks.outputMax != null || previewRows.some(r => r.outputMark !== null)) && (
                        <th>Output {examInfo?.maxMarks.outputMax != null ? `(${examInfo.maxMarks.outputMax})` : ''}</th>
                      )}
                      {(examInfo?.maxMarks.vivaMax != null || previewRows.some(r => r.vivaMark !== null)) && (
                        <th>Viva {examInfo?.maxMarks.vivaMax != null ? `(${examInfo.maxMarks.vivaMax})` : ''}</th>
                      )}
                      {previewRows.some(r => r.synopsisMark !== null) && <th>Synopsis</th>}
                      {previewRows.some(r => r.reviewMark !== null) && <th>Review</th>}
                      {previewRows.some(r => r.methodologyMark !== null) && <th>Methodology</th>}
                      {previewRows.some(r => r.analysisMark !== null) && <th>Analysis</th>}
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, i) => (
                  <tr key={i}>
                    <td>{row.slNo}</td>
                    <td className="font-mono font-medium text-slate-800">{row.matchingCode || '—'}</td>
                    {isTheoryExam ? (
                      <>
                        {examInfo?.maxMarks.sectionAMax != null && <td className="font-mono">{row.sectionAMark ?? '—'}</td>}
                        {examInfo?.maxMarks.sectionBMax != null && <td className="font-mono">{row.sectionBMark ?? '—'}</td>}
                        {examInfo?.maxMarks.sectionCMax != null && <td className="font-mono">{row.sectionCMark ?? '—'}</td>}
                      </>
                    ) : (
                      <>
                        {previewRows.some(r => r.sectionAMark !== null) && <td className="font-mono">{row.sectionAMark ?? '—'}</td>}
                        {previewRows.some(r => r.sectionBMark !== null) && <td className="font-mono">{row.sectionBMark ?? '—'}</td>}
                        {previewRows.some(r => r.sectionCMark !== null) && <td className="font-mono">{row.sectionCMark ?? '—'}</td>}
                        {(examInfo?.maxMarks.recordMax != null || previewRows.some(r => r.recordMark !== null)) && (
                          <td className="font-mono">{row.recordMark ?? '—'}</td>
                        )}
                        {(examInfo?.maxMarks.codingMax != null || previewRows.some(r => r.codingMark !== null)) && (
                          <td className="font-mono">{row.codingMark ?? '—'}</td>
                        )}
                        {(examInfo?.maxMarks.outputMax != null || previewRows.some(r => r.outputMark !== null)) && (
                          <td className="font-mono">{row.outputMark ?? '—'}</td>
                        )}
                        {(examInfo?.maxMarks.vivaMax != null || previewRows.some(r => r.vivaMark !== null)) && (
                          <td className="font-mono">{row.vivaMark ?? '—'}</td>
                        )}
                        {previewRows.some(r => r.synopsisMark !== null) && <td className="font-mono">{row.synopsisMark ?? '—'}</td>}
                        {previewRows.some(r => r.reviewMark !== null) && <td className="font-mono">{row.reviewMark ?? '—'}</td>}
                        {previewRows.some(r => r.methodologyMark !== null) && <td className="font-mono">{row.methodologyMark ?? '—'}</td>}
                        {previewRows.some(r => r.analysisMark !== null) && <td className="font-mono">{row.analysisMark ?? '—'}</td>}
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canImport && (
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn btn-success"
                onClick={handleImport}
                disabled={previewMut.isPending || importMut.isPending}
              >
                {importMut.isPending ? 'Saving...' : 'Save & Import'}
              </button>
            </div>
          )}
        </div>
      )}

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
