import { apiGet } from '../client'
import { getPagedList } from '../pagedList'
import type { PaginatedItems } from '@/lib/pagination'
import type { TimetableEntry } from './timetable'

// Academic Structure Explorer — read-only, always scoped to the current
// academic intake server-side (no intake param on any call).
// Docs: pages/academic/academic-structure-explorer-page.md and
//       api/academic-service/academic/academic-structure/*.md
// All eight endpoints need `academic.structure.get` (403 `forbidden` without it).

const BASE = '/api/v1/academic/structure'

function withSearch(path: string, search: string, extra?: Record<string, string>): string {
  const qs = new URLSearchParams(extra)
  const q = search.trim()
  if (q) qs.set('search', q)
  const s = qs.toString()
  return s ? `${path}?${s}` : path
}

// ── Programs ────────────────────────────────────────────────────────────────

export interface ProgramListItem {
  programGuid: string
  programCode: string
  programName: string
  facultyName: string | null
}

// Shared by program detail and course-unit detail (ProgramStructureBatchDto).
export interface StructureBatch {
  batchGuid: string
  batchCode: string
  intakeLabel: string
  specializationName: string
  currentSemesterName: string   // '' when not set
  batchTime: string             // '' when not set
  status: string                // 'Active' | 'Inactive'
}

export interface ProgramFeeCode {
  feeHdGuid: string
  feeCode: string | null
  feeDescription: string | null
  isActive: boolean
  isLocal: boolean
}

export interface ProgramCourseUnit {
  programUnitGuid: string
  courseUnitGuid: string
  courseUnitCode: string
  courseUnitName: string
  credits: number
  unitType: string | null
  unitCategory: string | null
  isElective: boolean
}

export interface ProgramSemester {
  semesterGuid: string
  semesterCode: number
  semesterName: string
  yearNumber: number
  courseUnits: ProgramCourseUnit[]
}

export interface ProgramDetail {
  programGuid: string
  programCode: string
  programName: string
  facultyName: string | null
  durationYears: number
  semesterCount: number
  feeCodes: ProgramFeeCode[]
  currentIntakeBatches: StructureBatch[]
  semesters: ProgramSemester[]
}

// Unpaginated; ordered by programName.
export function getStructurePrograms(search = ''): Promise<ProgramListItem[]> {
  return apiGet<ProgramListItem[]>(withSearch(`${BASE}/programs`, search)).then(d => d ?? [])
}

export function getStructureProgram(guid: string): Promise<ProgramDetail> {
  return apiGet<ProgramDetail>(`${BASE}/programs/${encodeURIComponent(guid)}`)
}

// ── Course units ────────────────────────────────────────────────────────────

export interface CourseUnitListItem {
  courseUnitGuid: string
  courseUnitCode: string
  courseUnitName: string
  credits: number
}

export interface CourseUnitProgram {
  programGuid: string
  programCode: string
  programName: string
  facultyName: string | null
  semesterNames: string[]
  currentIntakeBatches: StructureBatch[]
}

export interface CourseUnitDetail {
  courseUnitGuid: string
  courseUnitCode: string
  courseUnitName: string
  credits: number
  programs: CourseUnitProgram[]   // [] when the unit isn't allocated anywhere
}

export function getStructureCourseUnits(page: number, pageSize: number, search = ''): Promise<PaginatedItems<CourseUnitListItem>> {
  return getPagedList<CourseUnitListItem>(`${BASE}/course-units`, page, pageSize, search)
}

export function getStructureCourseUnit(guid: string): Promise<CourseUnitDetail> {
  return apiGet<CourseUnitDetail>(`${BASE}/course-units/${encodeURIComponent(guid)}`)
}

// ── Batches ─────────────────────────────────────────────────────────────────

export interface BatchListItem {
  batchGuid: string
  batchCode: string
  programCode: string
  programName: string
  intakeLabel: string
  specializationName: string
  currentSemesterName: string
  batchTime: string
}

export type SemesterProgressStatus = 'Completed' | 'Current' | 'Not Started'

export interface BatchSemesterProgress {
  semCode: number
  semesterName: string
  intakeLabel: string             // '' for Not Started
  status: SemesterProgressStatus
  registeredStudentCount: number
  dropoutStudentCount: number
}

export interface BatchDetail {
  batchGuid: string
  batchCode: string
  programCode: string
  programName: string
  facultyName: string | null
  intakeLabel: string
  specializationName: string
  currentSemesterName: string
  batchTime: string
  status: string
  startDate: string | null
  endDate: string | null
  batchInChargeGuid: string
  batchInChargeName: string | null
  programHeadGuid: string | null
  programHeadName: string | null
  lateralEntryCount: number
  creditExemptionCount: number
  semesterProgress: BatchSemesterProgress[]   // ordered by semCode
}

// Only batches in the current academic intake.
export function getStructureBatches(page: number, pageSize: number, search = ''): Promise<PaginatedItems<BatchListItem>> {
  return getPagedList<BatchListItem>(`${BASE}/batches`, page, pageSize, search)
}

export function getStructureBatch(guid: string): Promise<BatchDetail> {
  return apiGet<BatchDetail>(`${BASE}/batches/${encodeURIComponent(guid)}`)
}

// ── Lecturers ───────────────────────────────────────────────────────────────

export interface LecturerListItem {
  lecturerGuid: string
  lecturerName: string | null     // null when Identity can't resolve it
  totalLoad: number
}

export interface LecturerCourseUnit {
  courseUnitGuid: string
  courseUnitCode: string | null
  courseUnitName: string | null
  load: number | null
}

export interface LecturerDetail {
  lecturerGuid: string
  lecturerName: string | null
  designationName: string | null
  departmentName: string | null
  campusNames: string[]
  skills: (string | null)[]
  totalLoad: number
  courseUnits: LecturerCourseUnit[]
  timetableEntries: TimetableEntry[]   // TimetableCalendarEntryDto, ordered by day then start time
}

// Unpaginated; only lecturers with a timetable slot in the current intake + term.
export function getStructureLecturers(term: number, search = ''): Promise<LecturerListItem[]> {
  return apiGet<LecturerListItem[]>(withSearch(`${BASE}/lecturers`, search, { term: String(term) })).then(d => d ?? [])
}

export function getStructureLecturer(guid: string, term: number): Promise<LecturerDetail> {
  return apiGet<LecturerDetail>(`${BASE}/lecturers/${encodeURIComponent(guid)}?term=${term}`)
}
