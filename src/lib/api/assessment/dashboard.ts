import { apiGet } from '../client'
import { appendGuidParam } from './queryParams'

// Assessment Dashboard endpoints (assessment-dashboard/*.md)
// 1. GET /api/v1/assessment/assessment-overview
// 2. GET /api/v1/assessment/hall-ticket-dashboard
// 3. GET /api/v1/assessment/resit-dashboard
// 4. GET /api/v1/assessment/lecturer-dashboard

// ---------------------------------------------------------------------------
// 1. Assessment Overview (Admin, Registrar, Dean)
// ---------------------------------------------------------------------------
export interface AssessmentOverviewDto {
  academicIntakeGuid: string
  isUniversityWide: boolean
  facultyGuids: string[]
  cwSubmissionPendingCount: number
  classTestSubmissionPendingCount: number
  cwEvaluationPendingCount: number
  ueQpAwaitingVettingCount: number
}

export function getAssessmentOverview(): Promise<AssessmentOverviewDto> {
  return apiGet<AssessmentOverviewDto>('/api/v1/assessment/assessment-overview')
}

// ---------------------------------------------------------------------------
// 2. Hall Ticket Dashboard (Intake-wide summary)
// ---------------------------------------------------------------------------
export interface HallTicketTermCount {
  term: number // 1 or 2
  issuedCount: number
  pendingCount: number
  requiredFeePercent?: number
}

export interface HallTicketDashboardDto {
  academicIntakeGuid: string
  registeredStudentCount: number
  terms: HallTicketTermCount[]
}

export function getHallTicketDashboard(): Promise<HallTicketDashboardDto> {
  return apiGet<HallTicketDashboardDto>('/api/v1/assessment/hall-ticket-dashboard')
}

// ---------------------------------------------------------------------------
// 3. Resit Dashboard (Resit window & exam schedule summary)
// ---------------------------------------------------------------------------
export interface ScheduledResitExamItem {
  examType: number // 1: class test, 2: coursework, 5: university exam
  scheduleGuid: string
  courseUnitGuid: string | null
  courseUnitCode: string | null
  courseUnitName: string | null
  startDateTime: string
  endDateTime: string
  publishStatus: number // 0: unpublished, 1: published
}

export interface ScheduledResitExamsPaged {
  items: ScheduledResitExamItem[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export interface PendingResitEvaluationItem {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  category: number // 2: Coursework 1, 3: Coursework 2
  categoryLabel: string
  programmeNames: string[]
  headCount: number
  submittedCount: number
  evaluatedCount: number
  pendingCount: number
}

export interface ResitDashboardDto {
  academicIntakeGuid: string
  resitConfigGuid: string
  refCode: string
  applicationOpenDate: string
  applicationCloseDate: string
  registeredStudentCount: number
  registeredCourseUnitCount: number
  feeClearedStudentCount: number
  feeClearedCourseUnitCount: number
  scheduledExams: ScheduledResitExamsPaged
  pendingEvaluations: PendingResitEvaluationItem[]
}

// Allowed dashboard exam categories (3 ClassActivity & 4 Attendance never appear on dashboards).
// Distinct from resit-schedule's test-mode examType (0 = Online, 1 = Offline).
export type DashboardExamType = 1 | 2 | 5
export type DashboardPublishStatus = 0 | 1

export interface DashboardScheduleFilters {
  courseUnitGuid?: string
  examType?: DashboardExamType
  publishStatus?: DashboardPublishStatus
}

function buildDashboardScheduleParams(
  filters?: DashboardScheduleFilters,
  base?: Record<string, string>,
): URLSearchParams {
  const params = new URLSearchParams(base)
  appendGuidParam(params, 'courseUnitGuid', filters?.courseUnitGuid)
  if (filters?.examType === 1 || filters?.examType === 2 || filters?.examType === 5) {
    params.append('examType', String(filters.examType))
  }
  if (filters?.publishStatus === 0 || filters?.publishStatus === 1) {
    params.append('publishStatus', String(filters.publishStatus))
  }
  return params
}

export function getResitDashboard(
  page: number = 1,
  pageSize: number = 10,
  filters?: DashboardScheduleFilters,
): Promise<ResitDashboardDto> {
  const params = buildDashboardScheduleParams(filters, { page: String(page), pageSize: String(pageSize) })
  return apiGet<ResitDashboardDto>(`/api/v1/assessment/resit-dashboard?${params.toString()}`)
}

// ---------------------------------------------------------------------------
// 4. Lecturer Dashboard ("My subjects" view for logged-in lecturer)
// ---------------------------------------------------------------------------
export interface LecturerScheduleItem {
  scheduleType: number // 1: class test, 2: coursework, 5: university exam
  scheduleGuid: string
  number: number | null // e.g. 1 for CW1, null for UE
  courseUnitGuid: string | null
  courseUnitCode: string | null
  courseUnitName: string | null
  startDateTime: string
  endDateTime: string
  maxMark: number
  publishStatus: number // 0: unpublished, 1: published
}

export interface LecturerDashboardDto {
  academicIntakeGuid: string
  cwSubmissionPendingCount: number
  classTestSubmissionPendingCount: number
  cwEvaluationPendingCount: number
  ueQpAwaitingVettingCount: number
  schedules: LecturerScheduleItem[]
}

export function getLecturerDashboard(filters?: DashboardScheduleFilters): Promise<LecturerDashboardDto> {
  const params = buildDashboardScheduleParams(filters)
  const qs = params.toString()
  return apiGet<LecturerDashboardDto>(`/api/v1/assessment/lecturer-dashboard${qs ? `?${qs}` : ''}`)
}
