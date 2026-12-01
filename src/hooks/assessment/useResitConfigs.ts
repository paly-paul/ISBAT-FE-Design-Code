import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  PagedResitConfigResult,
  ResitConfigDto,
  SaveResitConfigRequest,
  createResitConfig,
  deleteResitConfig,
  getResitConfigById,
  getResitConfigs,
  updateResitConfig,
} from '@/lib/api/assessment/resitConfig'
import { mergePagedResults, multiFetchSize } from '@/hooks/useMultiPagedMerge'

const RESIT_CONFIGS_KEY = ['resit-configs']

export function useResitConfigs(page: number, pageSize: number, academicIntakeGuid?: string, enabled = true) {
  return useQuery({
    queryKey: [...RESIT_CONFIGS_KEY, page, pageSize, academicIntakeGuid],
    queryFn: () => getResitConfigs(page, pageSize, academicIntakeGuid),
    placeholderData: keepPreviousData,
    enabled,
  })
}

// Disjoint per-intake queries until GET /resit-configs supports repeated academicIntakeGuids.
export function useResitConfigsMulti(
  intakeGuids: string[],
  page: number,
  pageSize: number,
  enabled: boolean,
) {
  const fetchSize = multiFetchSize(page, pageSize)
  const results = useQueries({
    queries: intakeGuids.map(guid => ({
      queryKey: [...RESIT_CONFIGS_KEY, 1, fetchSize, guid],
      queryFn: () => getResitConfigs(1, fetchSize, guid),
      enabled,
    })),
  })

  return mergePagedResults<PagedResitConfigResult, ResitConfigDto>({
    results,
    enabled,
    page,
    pageSize,
    getItems: d => d.items,
    getTotalCount: d => d.totalCount,
    sort: (a, b) =>
      (b.startDate ?? '').localeCompare(a.startDate ?? '')
      || (a.refCode ?? '').localeCompare(b.refCode ?? ''),
  })
}

export function useResitConfig(guid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...RESIT_CONFIGS_KEY, guid],
    queryFn: () => getResitConfigById(guid as string),
    enabled: enabled && !!guid,
  })
}

export function useCreateResitConfig() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SaveResitConfigRequest) => createResitConfig(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: RESIT_CONFIGS_KEY })
    },
  })
}

export function useUpdateResitConfig() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ guid, input }: { guid: string; input: SaveResitConfigRequest }) => updateResitConfig(guid, input),
    onSuccess: (_data, { guid }) => {
      queryClient.invalidateQueries({ queryKey: RESIT_CONFIGS_KEY })
      queryClient.invalidateQueries({ queryKey: [...RESIT_CONFIGS_KEY, guid] })
    },
  })
}

export function useDeleteResitConfig() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (guid: string) => deleteResitConfig(guid),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: RESIT_CONFIGS_KEY })
    },
  })
}
