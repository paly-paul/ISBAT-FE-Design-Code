import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import {
  getResitApplicationCourseUnits,
  getResitApplications,
  ResitAppItem,
  ResitApplicationQueryParams,
  ResitApplicationsResponse,
} from '@/lib/api/assessment/resitApplications'
import { mergePagedResults, multiFetchSize } from '@/hooks/useMultiPagedMerge'

export function useResitAppCourseUnits() {
  return useQuery({
    queryKey: ['assessment-attendance-service', 'assessment', 'resit-application', 'list-application-units'],
    queryFn: getResitApplicationCourseUnits,
  })
}

export function useResitApplications(params: ResitApplicationQueryParams, enabled = true) {
  return useQuery({
    queryKey: ['assessment-attendance-service', 'assessment', 'resit-application', 'list-applications', params],
    queryFn: () => getResitApplications(params),
    placeholderData: keepPreviousData,
    enabled,
  })
}

// Disjoint per-unit queries until GET /applications accepts repeated courseUnitGuids.
export function useResitApplicationsMulti(
  unitGuids: string[],
  baseParams: Omit<ResitApplicationQueryParams, 'courseUnitGuid' | 'page' | 'pageSize'>,
  page: number,
  pageSize: number,
  enabled: boolean,
) {
  const fetchSize = multiFetchSize(page, pageSize)
  const results = useQueries({
    queries: unitGuids.map(courseUnitGuid => ({
      queryKey: [
        'assessment-attendance-service',
        'assessment',
        'resit-application',
        'list-applications',
        { ...baseParams, courseUnitGuid, page: 1, pageSize: fetchSize },
      ],
      queryFn: () => getResitApplications({ ...baseParams, courseUnitGuid, page: 1, pageSize: fetchSize }),
      enabled,
    })),
  })

  const merged = mergePagedResults<ResitApplicationsResponse, ResitAppItem>({
    results,
    enabled,
    page,
    pageSize,
    getItems: d => d.applications.items,
    getTotalCount: d => d.applications.totalCount,
    sort: (a, b) =>
      (a.studentName ?? '').localeCompare(b.studentName ?? '', undefined, { sensitivity: 'base' })
      || (a.unitCode ?? '').localeCompare(b.unitCode ?? '')
      || (a.ueType ?? 0) - (b.ueType ?? 0),
  })

  const firstData = results.find(r => r.data)?.data
  return {
    ...merged,
    refetch: () => Promise.all(results.map(r => r.refetch())),
    resit: firstData?.resit ?? null,
    summary: firstData
      ? {
          total: results.reduce((sum, r) => sum + (r.data?.summary.total ?? 0), 0),
          paid: results.reduce((sum, r) => sum + (r.data?.summary.paid ?? 0), 0),
          unpaid: results.reduce((sum, r) => sum + (r.data?.summary.unpaid ?? 0), 0),
        }
      : undefined,
  }
}
