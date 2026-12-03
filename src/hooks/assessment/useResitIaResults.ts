import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  getResitIaResultCourseUnits,
  getResitIaResults,
  ResitIaCategory,
  ResitIaResultsParams,
} from '@/lib/api/assessment/resitIaResults'

export const RESIT_IA_RESULTS_KEY = ['assessment-attendance-service', 'assessment', 'resit-ia-results'] as const

export function useResitIaResultCourseUnits(
  params: { intakeGuid: string; category: ResitIaCategory; resitConfigGuid?: string },
  enabled = true,
) {
  return useQuery({
    queryKey: [...RESIT_IA_RESULTS_KEY, 'course-units', params.intakeGuid, params.category, params.resitConfigGuid ?? ''],
    queryFn: () => getResitIaResultCourseUnits(params),
    enabled: enabled && !!params.intakeGuid,
  })
}

export function useResitIaResults(params: ResitIaResultsParams, enabled: boolean) {
  return useQuery({
    queryKey: [...RESIT_IA_RESULTS_KEY, params],
    queryFn: () => getResitIaResults(params),
    enabled: enabled && !!params.intakeGuid,
    placeholderData: keepPreviousData,
  })
}
