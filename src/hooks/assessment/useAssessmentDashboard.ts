import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  AssessmentLecturerFilterParams,
  AssessmentLecturerOption,
  AssessmentOverviewDto,
  DashboardExamType,
  DashboardPublishStatus,
  DashboardScheduleFilters,
  DashboardTermFilter,
  getAssessmentLecturers,
  getAssessmentOverview,
  getHallTicketDashboard,
  getLecturerDashboard,
  getLecturerPendingQuestions,
  getPendingLecturers,
  getResitDashboard,
  HallTicketDashboardDto,
  isDashboardForbiddenError,
  isNoActiveResitWindowError,
  isNoCurrentIntakeError,
  LecturerDashboardDto,
  LecturerPendingQuestionsDto,
  LecturerPendingQuestionsParams,
  PendingLecturersParams,
  PendingLecturersResponseDto,
  ResitDashboardDto,
} from '@/lib/api/assessment/dashboard'
import { CampusDropdownItem, getCampusDropdown } from '@/lib/api/academic/campus'
import { FacultyDropdownItem, getFacultyDropdown } from '@/lib/api/academic/faculty'

export const ASSESSMENT_DASHBOARD_KEYS = {
  all: ['assessment-dashboard'] as const,
  overview: () => [...ASSESSMENT_DASHBOARD_KEYS.all, 'overview'] as const,
  hallTicket: () => [...ASSESSMENT_DASHBOARD_KEYS.all, 'hall-ticket'] as const,
  resit: (page: number, pageSize: number, filters?: DashboardScheduleFilters) =>
    [
      ...ASSESSMENT_DASHBOARD_KEYS.all,
      'resit',
      page,
      pageSize,
      filters?.courseUnitGuid ?? '',
      filters?.examType ?? null,
      filters?.publishStatus ?? null,
    ] as const,
  lecturers: (filters?: AssessmentLecturerFilterParams) =>
    [
      ...ASSESSMENT_DASHBOARD_KEYS.all,
      'lecturers',
      filters?.search?.trim() ?? '',
      filters?.campusGuid ?? '',
      filters?.facultyGuid ?? '',
      filters?.term ?? null,
    ] as const,
  pendingQuestions: (params?: Partial<LecturerPendingQuestionsParams>) =>
    [
      ...ASSESSMENT_DASHBOARD_KEYS.all,
      'pending-questions',
      params?.lecturerGuid ?? '',
      params?.campusGuid ?? '',
      params?.facultyGuid ?? '',
      params?.courseUnitGuid ?? '',
      params?.term ?? null,
      params?.type ?? null,
    ] as const,
  pendingLecturers: (params?: PendingLecturersParams) =>
    [
      ...ASSESSMENT_DASHBOARD_KEYS.all,
      'pending-lecturers',
      params?.page ?? 1,
      params?.pageSize ?? 10,
      params?.search?.trim() ?? '',
      params?.type ?? null,
      params?.term ?? null,
      params?.campusGuid ?? '',
      params?.facultyGuid ?? '',
    ] as const,
  lecturer: (filters?: DashboardScheduleFilters) =>
    [
      ...ASSESSMENT_DASHBOARD_KEYS.all,
      'lecturer',
      filters?.courseUnitGuid ?? '',
      filters?.examType ?? null,
      filters?.publishStatus ?? null,
    ] as const,
  campuses: () => ['academic', 'campus', 'dropdown'] as const,
  faculties: (campusGuid?: string) => ['academic', 'faculties', 'dropdown', campusGuid ?? 'all'] as const,
}

function shouldRetryDashboardQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false
  if (isDashboardForbiddenError(error) || isNoCurrentIntakeError(error) || isNoActiveResitWindowError(error)) {
    return false
  }
  const err = error as { code?: string; status?: number } | null
  if (err?.status === 400 || err?.status === 401 || err?.status === 403 || err?.status === 404) {
    return false
  }
  const code = err?.code
  if (code === 'bad_request' || code === 'validation_error' || code === 'not_found') {
    return false
  }
  return true
}

export function useAssessmentOverview(options?: { enabled?: boolean }) {
  return useQuery<AssessmentOverviewDto>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.overview(),
    queryFn: getAssessmentOverview,
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
    retry: shouldRetryDashboardQuery,
  })
}

export function useHallTicketDashboard(options?: { enabled?: boolean }) {
  return useQuery<HallTicketDashboardDto>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.hallTicket(),
    queryFn: getHallTicketDashboard,
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
    retry: shouldRetryDashboardQuery,
  })
}

export function useResitDashboard(
  page = 1,
  pageSize = 10,
  options?: { enabled?: boolean; filters?: DashboardScheduleFilters },
) {
  const filters = options?.filters
  return useQuery<ResitDashboardDto>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.resit(page, pageSize, filters),
    queryFn: () => getResitDashboard(page, pageSize, filters),
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
    retry: shouldRetryDashboardQuery,
  })
}

export function useAssessmentLecturers(
  filters?: AssessmentLecturerFilterParams,
  options?: { enabled?: boolean },
) {
  return useQuery<AssessmentLecturerOption[]>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.lecturers(filters),
    queryFn: () => getAssessmentLecturers(filters),
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
    retry: shouldRetryDashboardQuery,
  })
}

export function useLecturerPendingQuestions(
  params: Partial<LecturerPendingQuestionsParams>,
  options?: { enabled?: boolean },
) {
  const lecturerGuid = params.lecturerGuid?.trim() ?? ''
  return useQuery<LecturerPendingQuestionsDto>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.pendingQuestions({ ...params, lecturerGuid }),
    queryFn: () => getLecturerPendingQuestions({ ...params, lecturerGuid }),
    enabled: Boolean(lecturerGuid) && (options?.enabled ?? true),
    staleTime: 60_000,
    retry: shouldRetryDashboardQuery,
  })
}

export function usePendingLecturers(
  params?: PendingLecturersParams,
  options?: { enabled?: boolean },
) {
  return useQuery<PendingLecturersResponseDto>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.pendingLecturers(params),
    queryFn: () => getPendingLecturers(params),
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
    retry: shouldRetryDashboardQuery,
  })
}

export function useLecturerDashboard(options?: { enabled?: boolean; filters?: DashboardScheduleFilters }) {
  const filters = options?.filters
  return useQuery<LecturerDashboardDto>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.lecturer(filters),
    queryFn: () => getLecturerDashboard(filters),
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
    retry: shouldRetryDashboardQuery,
  })
}

export function useDashboardCampuses(enabled = true) {
  return useQuery<CampusDropdownItem[]>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.campuses(),
    queryFn: getCampusDropdown,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function useDashboardFaculties(campusGuid?: string, enabled = true) {
  return useQuery<FacultyDropdownItem[]>({
    queryKey: ASSESSMENT_DASHBOARD_KEYS.faculties(campusGuid),
    queryFn: () => getFacultyDropdown(campusGuid || undefined),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export type {
  AssessmentLecturerFilterParams,
  AssessmentLecturerOption,
  AssessmentOverviewDto,
  DashboardExamType,
  DashboardPublishStatus,
  DashboardScheduleFilters,
  DashboardTermFilter,
  HallTicketDashboardDto,
  HallTicketTermCount,
  LecturerDashboardDto,
  LecturerPendingQuestionsDto,
  LecturerPendingQuestionsParams,
  LecturerScheduleItem,
  PendingLecturerCountDto,
  PendingLecturerItemDto,
  PendingLecturersPagedDto,
  PendingLecturersParams,
  PendingLecturersResponseDto,
  PendingLecturerUePartDto,
  PendingLecturerUnitDto,
  QuestionPendingItemDto,
  ResitDashboardDto,
  ScheduledResitExamItem,
  UeQuestionLevelPendingDto,
  UeQuestionPendingItemDto,
} from '@/lib/api/assessment/dashboard'
