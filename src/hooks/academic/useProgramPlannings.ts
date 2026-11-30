import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createProgramPlannings,
  deleteProgramPlanning,
  getProgramPlanningById,
  getProgramPlannings,
  getUnallocatedCourseUnits,
  updateProgramPlanning,
  ProgramPlanningCreateInput,
  ProgramPlanningDto,
  ProgramPlanningInput,
  ProgramPlanningListParams,
  ProgramPlanningListResult,
} from '@/lib/api/academic/programPlanning'

const PROGRAM_PLANNINGS_KEY = ['program-plannings']

// One server page (get-program-plannings.md, paginated since 2026-11-02),
// newest intake first. Search and the guid filters apply server-side, across
// all pages.
export function useProgramPlannings(page: number, pageSize: number, filters: ProgramPlanningListParams = {}, enabled = true) {
  return useQuery<ProgramPlanningListResult>({
    queryKey: [...PROGRAM_PLANNINGS_KEY, 'list', page, pageSize, filters],
    queryFn: () => getProgramPlannings(filters, page, pageSize),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

// Several values picked in a column filter: the endpoint takes one guid per
// filter, so the page sends one request per combination of picked values and
// merges them (same approach as useStudentsFilterMulti). An allocation has
// exactly one lecturer, unit, school and intake, so combinations never
// overlap. The server orders each by intake, newest first
// (get-program-plannings.md "Ordering"), so the first K rows of the merged
// list are always among the first K of each combination: for page p fetch
// each combination's first K = p × pageSize rows (rounded up to a chunk so
// neighbouring pages share requests), merge by intake, and take page p.
// The rows carry intakeCode, not the internal IntIntake key the server sorts
// by; intakeCode rises with each new intake, so it gives the same order.
const MULTI_CHUNK = 50

export function useProgramPlanningsMulti(combos: ProgramPlanningListParams[], page: number, pageSize: number, enabled: boolean) {
  const needed = page * pageSize
  const fetchSize = Math.ceil(needed / MULTI_CHUNK) * MULTI_CHUNK
  const results = useQueries({
    queries: combos.map(f => ({
      queryKey: [...PROGRAM_PLANNINGS_KEY, 'list', 1, fetchSize, f],
      queryFn: () => getProgramPlannings(f, 1, fetchSize),
      enabled,
      staleTime: Infinity,
      gcTime: Infinity,
    })),
  })
  const ready = enabled && results.length > 0 && results.every(r => r.data)
  // Array.prototype.sort is stable: ties keep combination order, then the
  // server's own order within each combination.
  const items: ProgramPlanningDto[] = ready
    ? results.flatMap(r => r.data!.items).sort((a, b) => (b.intakeCode ?? 0) - (a.intakeCode ?? 0)).slice((page - 1) * pageSize, needed)
    : []
  const isError = results.some(r => r.isError)
  return {
    items,
    totalCount: results.reduce((sum, r) => sum + (r.data?.totalCount ?? 0), 0),
    isLoading: !isError && !ready,
  }
}

export function useProgramPlanning(guid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_PLANNINGS_KEY, guid],
    queryFn: () => getProgramPlanningById(guid as string),
    enabled: enabled && !!guid,
  })
}

// Under PROGRAM_PLANNINGS_KEY so every create, update and delete refreshes it:
// allocated units drop out of the list, removed ones come back.
export function useUnallocatedCourseUnits(lecturerGuid: string, intakeGuid: string, search: string) {
  return useInfiniteQuery({
    queryKey: [...PROGRAM_PLANNINGS_KEY, 'course-unit-dropdown', lecturerGuid, intakeGuid, search],
    queryFn: ({ pageParam }) => getUnallocatedCourseUnits(lecturerGuid, intakeGuid, pageParam, 20, search),
    initialPageParam: 1,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.items.length, 0)
      return loaded < last.totalCount && last.items.length > 0 ? all.length + 1 : undefined
    },
    enabled: !!lecturerGuid && !!intakeGuid,
  })
}

export function useCreateProgramPlannings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ProgramPlanningCreateInput) => createProgramPlannings(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRAM_PLANNINGS_KEY }),
  })
}

export function useUpdateProgramPlanning() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ guid, input }: { guid: string; input: ProgramPlanningInput }) => updateProgramPlanning(guid, input),
    onSuccess: (_data, { guid }) => {
      queryClient.invalidateQueries({ queryKey: PROGRAM_PLANNINGS_KEY })
      queryClient.invalidateQueries({ queryKey: [...PROGRAM_PLANNINGS_KEY, guid] })
    },
  })
}

export function useDeleteProgramPlanning() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (guid: string) => deleteProgramPlanning(guid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRAM_PLANNINGS_KEY }),
  })
}

export type { ProgramPlanningDto, ProgramPlanningInput, ProgramPlanningListParams }
