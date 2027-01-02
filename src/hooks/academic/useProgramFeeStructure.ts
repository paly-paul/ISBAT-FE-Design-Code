import { useInfiniteQuery, useQuery, useMutation, useQueryClient, keepPreviousData, type QueryClient } from '@tanstack/react-query'
import { POPUP_RECORD } from '@/hooks/useRecordPopups'
import {
  getFeeStructureDropdown,
  getProgramFeeStructures,
  getProgramFeeLines, getProgramFeeStructureHeader,
  saveProgramFeeStructureComplete,
  updateProgramFeeStructureComplete,
  deleteProgramFeeStructureComplete,
  FeeStructureListFilters,
  FeeStructureScope,
  ProgramFeeStructureHeader,
  ProgramFeeStructureHeaderInput,
  ProgramFeeLineSaveInput,
  ProgramFeeLineDetail,
  ProgramFeeStructureSaveCompleteInput,
  ProgramFeeStructureUpdateInput,
} from '@/lib/api/academic/programFeeStructure'
import { PROGRAM_MASTERS_KEY } from './useProgramMaster'
import { getNextPageParam } from '@/lib/pagination'

const PROGRAM_FEE_STRUCTURES_KEY = ['programFeeStructures']

// Full/large-page fetch — still used by every OTHER consumer of this list
// that genuinely needs it all in memory at once (FeeStructureModal's own
// "Copy Fee Code" source list across every programme, Admission Filing/
// Payment/Payment Refund's cross-reference lookups), unlike the standalone
// /academic/fee-structure page's own table, which now uses
// useProgramFeeStructuresPaged below instead of paginating this client-side.
export function useProgramFeeStructures(pageNumber = 1, pageSize = 1000, programGuid?: string, enabled = true) {
  return useQuery({
    queryKey: [...PROGRAM_FEE_STRUCTURES_KEY, pageNumber, pageSize, programGuid ?? null],
    queryFn: () => getProgramFeeStructures(pageNumber, pageSize, programGuid ? { programGuids: [programGuid] } : {}),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

// Every fee structure, for the Fee Structure page's column filters (Intake,
// Local / Foreign and Status have no server param). Pages through in
// 1000-row requests until totalCount is reached, so nothing past row 1000
// is dropped as the table grows.
const ALL_FEE_STRUCTURES_PAGE_SIZE = 1000

async function getAllProgramFeeStructures(): Promise<ProgramFeeStructureHeader[]> {
  const first = await getProgramFeeStructures(1, ALL_FEE_STRUCTURES_PAGE_SIZE)
  const pages = Math.ceil(first.totalCount / ALL_FEE_STRUCTURES_PAGE_SIZE)
  if (pages <= 1) return first.items
  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, i) => getProgramFeeStructures(i + 2, ALL_FEE_STRUCTURES_PAGE_SIZE).then(res => res.items)),
  )
  return [...first.items, ...rest.flat()]
}

export function useAllProgramFeeStructures(enabled: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_FEE_STRUCTURES_KEY, 'all'],
    queryFn: getAllProgramFeeStructures,
    enabled,
  })
}

// A programme's active fee structures, for pickers outside the Academic module.
export function useFeeStructureDropdown(programGuid: string, enabled = true) {
  return useQuery({
    queryKey: [...PROGRAM_FEE_STRUCTURES_KEY, 'dropdown', programGuid],
    queryFn: () => getFeeStructureDropdown(programGuid),
    enabled: enabled && !!programGuid,
  })
}

// Real server-side pagination (2026-09-10) for the standalone
// /academic/fee-structure page's own table — replaces the
// useProgramFeeStructures(1, 1000)/useProgramFeeStructureSearch() pair (a
// full 1000-row fetch + a separate page-1-only search query, paginated
// client-side) with one hook, same consolidation Programme Master/Batches/
// Lecturer Skills already went through. getProgramFeeStructures is already
// confirmed to genuinely support pageNumber/pageSize/search together with a
// real totalCount envelope — see its own comment.
export function useProgramFeeStructuresPaged(page: number, pageSize: number, search: string, filters: FeeStructureListFilters = {}, enabled = true) {
  return useQuery({
    queryKey: [...PROGRAM_FEE_STRUCTURES_KEY, 'paged', page, pageSize, search, filters],
    queryFn: () => getProgramFeeStructures(page, pageSize, filters, search),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useSearchProgramFeeStructuresInfinite(search: string, pageSize: number, enabled: boolean, scope: FeeStructureScope = 'fee-structure') {
  return useInfiniteQuery({
    queryKey: [...PROGRAM_FEE_STRUCTURES_KEY, 'search-infinite', search, pageSize, scope],
    queryFn: ({ pageParam }) => getProgramFeeStructures(pageParam, pageSize, {}, search, scope),
    initialPageParam: 1,
    getNextPageParam,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Fetch-by-guid convention, same as the rest of the app's real Edit modals —
// backs FeeStructureModal's Edit mode prefill. The header fields (feeCode,
// calcType, lef/cef/ace, intakeGuid, etc.) come from the list row the page
// already has, not from this endpoint — GET fee-lines only ever returns the
// line items themselves.
export function useProgramFeeLines(feeHdGuid: string | null, enabled: boolean, scope: FeeStructureScope = 'fee-structure') {
  return useQuery({
    queryKey: [...PROGRAM_FEE_STRUCTURES_KEY, 'feeLines', feeHdGuid, scope],
    queryFn: () => getProgramFeeLines(feeHdGuid as string, scope),
    meta: POPUP_RECORD,
    enabled: enabled && !!feeHdGuid,
  })
}

// One fee structure's own fields (code, discount, status…), without its lines —
// the View and Edit pop-ups load it instead of trusting the table row.
export function useProgramFeeStructureHeader(feeHdGuid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...PROGRAM_FEE_STRUCTURES_KEY, 'header', feeHdGuid],
    queryFn: () => getProgramFeeStructureHeader(feeHdGuid as string),
    meta: POPUP_RECORD,
    enabled: enabled && !!feeHdGuid,
  })
}

// Everything that can show a fee structure: its lists, its fee lines, and the
// programme's full details. refetchType 'all' includes closed modals' queries,
// and it's awaited, because the edit forms prefill once from whatever is cached
// when they open — a stale entry would load old fee lines into the form.
function refreshFeeStructureQueries(queryClient: QueryClient, programGuid: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: PROGRAM_FEE_STRUCTURES_KEY, refetchType: 'all' }),
    queryClient.invalidateQueries({ queryKey: [...PROGRAM_MASTERS_KEY, 'fullDetails', programGuid], refetchType: 'all' }),
  ])
}

export function useSaveProgramFeeStructureComplete(scope: FeeStructureScope = 'fee-structure') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ProgramFeeStructureSaveCompleteInput) => saveProgramFeeStructureComplete(input, scope),
    onSuccess: (_result, input) => refreshFeeStructureQueries(queryClient, input.programGuid),
  })
}

export function useUpdateProgramFeeStructureComplete(scope: FeeStructureScope = 'fee-structure') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ feeHdGuid, input }: { feeHdGuid: string; input: ProgramFeeStructureUpdateInput }) => updateProgramFeeStructureComplete(feeHdGuid, input, scope),
    onSuccess: (_result, { input }) => refreshFeeStructureQueries(queryClient, input.programGuid),
  })
}

export function useDeleteProgramFeeStructureComplete() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ feeHdGuid }: { feeHdGuid: string; programGuid: string }) => deleteProgramFeeStructureComplete(feeHdGuid),
    onSuccess: (_result, { programGuid }) => refreshFeeStructureQueries(queryClient, programGuid),
  })
}

export type {
  ProgramFeeStructureHeader,
  ProgramFeeStructureHeaderInput,
  ProgramFeeLineSaveInput,
  ProgramFeeLineDetail,
  ProgramFeeStructureSaveCompleteInput,
  ProgramFeeStructureUpdateInput,
}
