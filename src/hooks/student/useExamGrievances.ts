import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ExamGrievanceListItem,
  ExamGrievancesParams,
  ExamGrievancesResponse,
  getExamGrievance,
  getExamGrievances,
  getGrievanceStatuses,
  GrievanceStatusFilter,
  updateExamGrievanceStatus,
  UpdateGrievanceStatusRequest,
} from '@/lib/api/student/examGrievances'
import { mergePagedResults, multiFetchSize } from '@/hooks/useMultiPagedMerge'

export const EXAM_GRIEVANCE_KEYS = {
  all: ['academic-service', 'students', 'exam-grievances'] as const,
  list: (params: ExamGrievancesParams) => [...EXAM_GRIEVANCE_KEYS.all, 'list', params] as const,
  detail: (grievanceGuid: string) => [...EXAM_GRIEVANCE_KEYS.all, 'detail', grievanceGuid] as const,
  statuses: ['academic-service', 'students', 'exam-grievances', 'statuses'] as const,
}

export function useGrievanceStatuses() {
  return useQuery({
    queryKey: EXAM_GRIEVANCE_KEYS.statuses,
    queryFn: getGrievanceStatuses,
    staleTime: Infinity,
  })
}

export function useExamGrievances(params: ExamGrievancesParams, enabled = true) {
  return useQuery({
    queryKey: EXAM_GRIEVANCE_KEYS.list(params),
    queryFn: () => getExamGrievances(params),
    enabled: enabled && !!params.intakeGuid,
    placeholderData: keepPreviousData,
  })
}

// Merges disjoint per-status queries until GET /students/exam-grievances accepts multiple statuses.
export function useExamGrievancesMulti(
  statuses: GrievanceStatusFilter[],
  baseParams: Omit<ExamGrievancesParams, 'status' | 'page' | 'pageSize'>,
  page: number,
  pageSize: number,
  enabled: boolean,
) {
  const fetchSize = multiFetchSize(page, pageSize)
  const results = useQueries({
    queries: statuses.map(status => ({
      queryKey: EXAM_GRIEVANCE_KEYS.list({ ...baseParams, status, page: 1, pageSize: fetchSize }),
      queryFn: () => getExamGrievances({ ...baseParams, status, page: 1, pageSize: fetchSize }),
      enabled: enabled && !!baseParams.intakeGuid,
    })),
  })

  const merged = mergePagedResults<ExamGrievancesResponse, ExamGrievanceListItem>({
    results,
    enabled: enabled && !!baseParams.intakeGuid,
    page,
    pageSize,
    getItems: d => d.grievances.items,
    getTotalCount: d => d.grievances.totalCount,
    sort: (a, b) =>
      Number(Boolean(a.receiptNumber)) - Number(Boolean(b.receiptNumber))
      || (a.grievanceDate ?? '').localeCompare(b.grievanceDate ?? ''),
  })

  return {
    ...merged,
    summary: results.find(r => r.data)?.data?.summary,
    refetch: () => Promise.all(results.map(r => r.refetch())),
  }
}

// staleTime 0: always reload on open — the student may have edited or
// deleted it, or another staff member may have responded.
export function useExamGrievance(grievanceGuid: string | null) {
  return useQuery({
    queryKey: EXAM_GRIEVANCE_KEYS.detail(grievanceGuid ?? ''),
    queryFn: () => getExamGrievance(grievanceGuid as string),
    enabled: !!grievanceGuid,
    staleTime: 0,
  })
}

// Settled, not just success: a 404 also means the list is stale.
export function useUpdateGrievanceStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ grievanceGuid, payload }: { grievanceGuid: string; payload: UpdateGrievanceStatusRequest }) =>
      updateExamGrievanceStatus(grievanceGuid, payload),
    onSettled: () => queryClient.invalidateQueries({ queryKey: EXAM_GRIEVANCE_KEYS.all }),
  })
}

export type {
  ExamGrievanceListItem,
  ExamGrievanceDetail,
  GrievanceStatusOption,
  GrievanceStatusFilter,
  GrievancePaymentFilter,
} from '@/lib/api/student/examGrievances'
