import { useMutation, useQueries, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { POPUP_RECORD } from '@/hooks/useRecordPopups'
import { BatchDropdownItem, createBatch, deleteBatch, getAdmissionBatchDropdown, getBatchById, getBatchDropdown, getBatchFilterOptions, getBatches, getStudentCountsByBatch, updateBatch, Batch, BatchColumnFilters, BatchCreateInput, BatchDetail, BatchScope, BatchUpdateInput } from '@/lib/api/academic/batch'

const BATCHES_KEY = ['batches']

// Batch Management's table: one server page, with search and the
// Excel-style column filters applied server-side. Keeps the previous page
// on screen while the next one loads.
export function useFilteredBatches(pageNumber: number, pageSize: number, search: string, scope: BatchScope, filters: BatchColumnFilters, enabled = true) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'filtered', pageNumber, pageSize, search, scope.intakeGuid ?? '', scope.campusGuid ?? '', JSON.stringify(filters)],
    queryFn: () => getBatches(pageNumber, pageSize, search, scope, filters),
    placeholderData: keepPreviousData,
    enabled,
  })
}

// Options for each column filter, re-fetched whenever search, scope or any
// filter changes (the options narrow to what's still reachable).
export function useBatchFilterOptions(search: string, scope: BatchScope, filters: BatchColumnFilters) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'filter-options', search, scope.intakeGuid ?? '', scope.campusGuid ?? '', JSON.stringify(filters)],
    queryFn: () => getBatchFilterOptions(search, scope, filters),
    placeholderData: keepPreviousData,
  })
}

// No intakeGuid in scope = the current admission intake only (see BatchScope).
export function useBatches(pageNumber: number, pageSize: number, search = '', enabled = true, scope: BatchScope = {}) {
  return useQuery({
    queryKey: [...BATCHES_KEY, pageNumber, pageSize, search, scope.intakeGuid ?? '', scope.campusGuid ?? ''],
    queryFn: () => getBatches(pageNumber, pageSize, search, scope),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
    placeholderData: keepPreviousData,
  })
}

// Every batch in the given intakes, merged and sorted by code — one
// GET /batches/dropdown call per intake, since it takes a single intakeGuid.
// With programmes given, only their batches: one call per intake + programme.
export function useBatchesForIntakes(intakeGuids: string[], enabled = true, programGuids: string[] = []) {
  const programs = programGuids.length ? [...new Set(programGuids)].sort() : [undefined]
  const scopes = [...new Set(intakeGuids)].sort().flatMap(intakeGuid => programs.map(programGuid => ({ intakeGuid, programGuid })))
  const results = useQueries({
    queries: scopes.map(({ intakeGuid, programGuid }) => ({
      queryKey: [...BATCHES_KEY, 'dropdown-by-intake', intakeGuid, programGuid ?? ''],
      queryFn: () => getBatchDropdown(programGuid, undefined, intakeGuid),
      enabled,
      staleTime: Infinity,
      gcTime: Infinity,
    })),
  })
  const byGuid = new Map<string, BatchDropdownItem>()
  results.forEach(r => r.data?.forEach(b => byGuid.set(b.batchGuid, b)))
  return {
    batches: [...byGuid.values()].sort((a, b) => a.batchCode.localeCompare(b.batchCode)),
    isLoading: results.some(r => r.isLoading),
  }
}

// Server-side search for Batch Management's search box — hits the same list
// endpoint with the backend's own ?search= param instead of filtering the
// already-fetched full list client-side. Kept as its own hook/query key so
// useBatches() above still stays the plain unfiltered, cached list — only
// enabled while the search box actually has a query in it, at which point
// the page falls back to that shared unfiltered list instead of issuing a
// redundant identical request. Not confirmed against a spec (see the note on
// getBatches), so the caller re-filters client-side too.
export function useBatchSearch(search: string, pageSize: number) {
  const q = search.trim()
  return useQuery({
    queryKey: [...BATCHES_KEY, 'search', q],
    queryFn: () => getBatches(1, pageSize, q),
    enabled: q.length > 0,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Batches for one programme + semester — only enabled once both are picked.
export function useBatchDropdown(programGuid: string | null, semesterGuid: string | null) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'dropdown', programGuid, semesterGuid],
    queryFn: () => getBatchDropdown(programGuid as string, semesterGuid as string),
    enabled: !!programGuid && !!semesterGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Application Payment / Filing: active batches of the current admission intake
// for the picked programme, semester and batch time.
export function useAdmissionBatchDropdown(programGuid: string, semesterGuid: string, batchTimeGuid: string, enabled = true) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'dropdown', 'admission', programGuid, semesterGuid, batchTimeGuid],
    queryFn: () => getAdmissionBatchDropdown(programGuid, semesterGuid, batchTimeGuid),
    enabled: enabled && !!programGuid && !!semesterGuid && !!batchTimeGuid,
  })
}

// Batch codes in one intake — used to filter Batch Summary by intake, whose
// own rows carry no intake field (rows are matched on batchCode).
export function useBatchCodesForIntake(intakeGuid: string | null) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'dropdown', 'intake', intakeGuid],
    queryFn: () => getBatchDropdown(undefined, undefined, intakeGuid as string)
      .then(items => new Set(items.map(b => b.batchCode))),
    enabled: !!intakeGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function useCreateBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: BatchCreateInput) => createBatch(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BATCHES_KEY }),
  })
}


// Fetches a single batch for the Edit modal. Only enabled while the modal
// is actually open with a guid.
export function useBatch(guid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'byGuid', guid],
    queryFn: () => getBatchById(guid as string),
    meta: POPUP_RECORD,
    enabled: enabled && !!guid,
  })
}

export function useUpdateBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ guid, input }: { guid: string; input: BatchUpdateInput }) => updateBatch(guid, input),
    onSuccess: (_data, { guid }) => {
      queryClient.invalidateQueries({ queryKey: BATCHES_KEY })
      queryClient.invalidateQueries({ queryKey: [...BATCHES_KEY, 'byGuid', guid] })
    },
  })
}

// Backs the delete-confirmation note ("this batch has N students enrolled")
// — scoped to just the one batch actually being deleted rather than the
// whole visible page, since that's the only place this matters. See
// getStudentCountsByBatch's own comment for why a missing key means zero.
export function useBatchStudentCount(batchGuid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...BATCHES_KEY, 'studentCount', batchGuid],
    queryFn: () => getStudentCountsByBatch([batchGuid as string]).then(counts => counts[batchGuid as string] ?? 0),
    enabled: enabled && !!batchGuid,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function useDeleteBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (guid: string) => deleteBatch(guid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BATCHES_KEY }),
  })
}

export type { Batch, BatchCreateInput, BatchDetail, BatchUpdateInput }
