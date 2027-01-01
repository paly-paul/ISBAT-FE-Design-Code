import { useQuery, useMutation } from '@tanstack/react-query'
import { getProgramDropdown } from '@/lib/api/academic/programMaster'
import { getSemestersForProgram } from '@/lib/api/academic/semester'
import { getProgramCourseUnits } from '@/lib/api/academic/programCourseUnits'
import {
  getUeQuestionPrintCourseUnits,
  getUeBookletCourseUnits,
  getUeMaterialPrintScheduledUnits,
  getUeQuestionPrintScheduledUnits,
  getUeProjectScheduledUnits,
  printUeBooklet,
  downloadUeBookletPdf,
  downloadUeBookletAttendance,
  downloadUeBookletCover,
  printUeQuestionTheory,
  downloadUeQuestionTheoryPdf,
  downloadUeQuestionTheoryWord,
  deleteUeQuestionTheory,
  downloadUeQuestionTheoryAnswerKey,
  downloadUePracticalAnswerKey,
  downloadUeConsolidatedMarkSheet,
  UePrintParams,
} from '@/lib/api/assessment/ueMaterialPrint'

// Dropdown Queries
export function useUeMaterialPrintPrograms() {
  return useQuery({
    queryKey: ['ue-material-print-programs'],
    queryFn: () => getProgramDropdown(),
  })
}

export function useUeMaterialPrintSemesters(programGuid: string | null) {
  return useQuery({
    queryKey: ['ue-material-print-semesters', programGuid],
    queryFn: () => getSemestersForProgram(programGuid!),
    enabled: !!programGuid,
  })
}

export function useUeQuestionPrintCourseUnits(
  programGuid: string,
  semesterGuid: string,
  enabled: boolean,
  intakeGuid?: string,
  unitTypes?: string[]
) {
  return useQuery({
    queryKey: ['ue-question-print-course-units', programGuid, semesterGuid, intakeGuid, unitTypes],
    queryFn: () => getUeQuestionPrintCourseUnits(programGuid, semesterGuid, intakeGuid, unitTypes),
    enabled,
    retry: false,
  })
}

export function useUeBookletCourseUnits(
  programGuid: string,
  semesterGuid: string,
  enabled: boolean,
  intakeGuid?: string,
  unitTypes?: string[]
) {
  return useQuery({
    queryKey: ['ue-booklet-course-units', programGuid, semesterGuid, intakeGuid, unitTypes],
    queryFn: () => getUeBookletCourseUnits(programGuid, semesterGuid, intakeGuid, unitTypes),
    enabled,
    retry: false,
  })
}

// The current-intake course-unit endpoint owns the dropdown population. Its
// response does not reliably include unit type, so this lookup is used only
// to decide how the selected unit should be printed.
// retry: false keeps a 403 (assessment user without academic module
// permissions) from being retried. The error is NOT swallowed any more — it
// stays on the query (isError / error); every caller already reads
// `programUnits ?? []` and falls back to the current-intake course units, so
// a failure here never blocks the UI.
export function useUeMaterialPrintProgramUnits(programGuid: string | null) {
  return useQuery({
    queryKey: ['ue-material-print-program-course-units', programGuid],
    queryFn: () => getProgramCourseUnits(programGuid!),
    enabled: !!programGuid,
    retry: false,
  })
}

// Every unit with a scheduled exam in the intake, for the University Exam
// Material Print page's three dropdowns.
export function useUeMaterialPrintScheduledUnits(intakeGuid: string, enabled: boolean) {
  return useQuery({
    queryKey: ['ue-material-print-scheduled-units', intakeGuid],
    queryFn: () => getUeMaterialPrintScheduledUnits(intakeGuid),
    enabled: enabled && !!intakeGuid,
    staleTime: 0, // loaded each time the page opens
    retry: false,
  })
}

// The same list for the University Exam Question Print page.
export function useUeQuestionPrintScheduledUnits(intakeGuid: string, enabled: boolean) {
  return useQuery({
    queryKey: ['ue-question-print-scheduled-units', intakeGuid],
    queryFn: () => getUeQuestionPrintScheduledUnits(intakeGuid),
    enabled: enabled && !!intakeGuid,
    staleTime: 0, // loaded each time the page opens
    retry: false,
  })
}

// Every Project unit with a scheduled exam in the intake, for the University
// Exam Project Booklet Print page's three dropdowns.
export function useUeProjectScheduledUnits(intakeGuid: string, enabled: boolean) {
  return useQuery({
    queryKey: ['ue-project-scheduled-units', intakeGuid],
    queryFn: () => getUeProjectScheduledUnits(intakeGuid),
    enabled: enabled && !!intakeGuid,
    staleTime: 0, // loaded each time the page opens
    retry: false,
  })
}

// Theory Mutations
export function usePrintUeQuestionTheory() {
  return useMutation({
    mutationFn: (data: UePrintParams) => printUeQuestionTheory(data)
  })
}
export function useDownloadUeQuestionTheoryPdf() {
  return useMutation({
    mutationFn: (data: UePrintParams) => downloadUeQuestionTheoryPdf(data)
  })
}
export function useDownloadUeQuestionTheoryWord() {
  return useMutation({
    mutationFn: (data: UePrintParams) => downloadUeQuestionTheoryWord(data)
  })
}
export function useDeleteUeQuestionTheory() {
  return useMutation({
    mutationFn: (data: UePrintParams) => deleteUeQuestionTheory(data)
  })
}
export function useDownloadUeQuestionTheoryAnswerKey() {
  return useMutation({
    mutationFn: (data: UePrintParams) => downloadUeQuestionTheoryAnswerKey(data)
  })
}
export function useDownloadUePracticalAnswerKey() {
  return useMutation({
    mutationFn: (data: UePrintParams) => downloadUePracticalAnswerKey(data)
  })
}

// Booklet Mutations
export function usePrintUeBooklet() {
  return useMutation({
    mutationFn: (data: UePrintParams) => printUeBooklet(data)
  })
}
export function useDownloadUeBookletPdf() {
  return useMutation({
    mutationFn: (data: UePrintParams) => downloadUeBookletPdf(data)
  })
}
export function useDownloadUeBookletAttendance() {
  return useMutation({
    mutationFn: (data: UePrintParams) => downloadUeBookletAttendance(data)
  })
}
export function useDownloadUeBookletCover() {
  return useMutation({
    mutationFn: (data: UePrintParams) => downloadUeBookletCover(data)
  })
}

// Mark Sheet Mutation
export function useDownloadUeConsolidatedMarkSheet() {
  return useMutation({
    mutationFn: (data: UePrintParams) => downloadUeConsolidatedMarkSheet(data)
  })
}
