import { keepPreviousData, useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  COLLECTION_SEARCH_MAX_CHARS,
  COLLECTION_SEARCH_MIN_CHARS,
  generateGraduateTranscripts,
  getGraduateTranscriptCollectionList,
  getGraduateTranscriptPdf,
  getGraduateTranscriptPending,
  getGraduateTranscriptPrintAllPdf,
  getGraduateTranscriptPrintList,
  getGraduateTranscriptPrintPdf,
  getHecGraduateTranscriptPending,
  getHecIntakesDropdown,
  getHecProgramsDropdown,
  getProgramGroupsDropdown,
  GraduateTranscriptCollectionListParams,
  GraduateTranscriptGenerateRequest,
  GraduateTranscriptPendingRow,
  GraduateTranscriptPrintParams,
  GraduateTranscriptPrintSearchParams,
  PagedGraduateTranscriptPendingResult,
  RecordCollectionRequest,
  recordGraduateTranscriptCollection,
  searchGraduateTranscriptCollection,
  searchGraduateTranscriptPrint,
} from '@/lib/api/assessment/graduateTranscript'
import { isNonEmptyGuid } from '@/lib/api/assessment/queryParams'

export function useHecIntakesDropdown() {
  return useQuery({
    queryKey: ['hec-intakes-dropdown'],
    queryFn: getHecIntakesDropdown,
    staleTime: Infinity
  })
}

export function useHecProgramsDropdown() {
  return useQuery({
    queryKey: ['hec-programs-dropdown'],
    queryFn: getHecProgramsDropdown,
    staleTime: Infinity
  })
}

export function useProgramGroupsDropdown() {
  return useQuery({
    queryKey: ['program-groups-dropdown'],
    queryFn: getProgramGroupsDropdown,
    staleTime: Infinity
  })
}

export function useGraduateTranscriptPending(
  academicIntakeGuid: string | null,
  filterGuid?: string | null,
  enabled = true,
  isHec = false,
  page = 1,
  pageSize = 10,
) {
  return useQuery({
    queryKey: ['graduate-transcript-pending', isHec ? 'hec' : 'regular', academicIntakeGuid, filterGuid, page, pageSize],
    queryFn: () =>
      isHec
        ? getHecGraduateTranscriptPending(academicIntakeGuid!, filterGuid || undefined, page, pageSize)
        : getGraduateTranscriptPending(academicIntakeGuid!, filterGuid || undefined, page, pageSize),
    enabled: enabled && !!academicIntakeGuid,
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5 // 5 minutes
  })
}

export function useGraduateTranscriptPendingMulti(
  academicIntakeGuid: string | null,
  filterGuids: string[],
  enabled: boolean,
  isHec = false,
  page = 1,
  pageSize = 10,
) {
  const validEnabled = enabled && !!academicIntakeGuid && filterGuids.length > 0
  const results = useQueries({
    queries: filterGuids.map(filterGuid => ({
      queryKey: ['graduate-transcript-pending', isHec ? 'hec' : 'regular', academicIntakeGuid, filterGuid, 1, 100],
      queryFn: () =>
        isHec
          ? getHecGraduateTranscriptPending(academicIntakeGuid!, filterGuid, 1, 100)
          : getGraduateTranscriptPending(academicIntakeGuid!, filterGuid, 1, 100),
      enabled: validEnabled,
      staleTime: 1000 * 60 * 5,
    })),
  })
  const ready = validEnabled && results.length > 0 && results.every(r => r.data !== undefined)
  const seen = new Set<string>()
  const merged: GraduateTranscriptPendingRow[] = []
  if (ready) {
    for (const r of results) {
      for (const s of r.data?.items ?? []) {
        if (!seen.has(s.studentGuid)) {
          seen.add(s.studentGuid)
          merged.push(s)
        }
      }
    }
    merged.sort((a, b) => (a.studentName ?? '').localeCompare(b.studentName ?? '', undefined, { sensitivity: 'base' }))
  }
  const start = (Math.max(1, page) - 1) * pageSize
  const data: PagedGraduateTranscriptPendingResult | undefined = ready
    ? {
      items: merged.slice(start, start + pageSize),
      totalCount: merged.length,
      pageNumber: page,
      pageSize,
    }
    : undefined
  const firstErr = results.find(r => r.isError)?.error ?? null
  return {
    data,
    isLoading: validEnabled && !firstErr && !ready,
    isError: Boolean(firstErr),
    error: firstErr,
    refetch: () => Promise.all(results.map(r => r.refetch())),
  }
}

export function useGenerateGraduateTranscripts() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (req: GraduateTranscriptGenerateRequest) => generateGraduateTranscripts(req),
    onSuccess: () => {
      // Invalidate pending list (regular & HEC) so generated students drop out, and refresh
      // generated certificates + print search caches so newly created/refreshed rows appear.
      queryClient.invalidateQueries({ queryKey: ['graduate-transcript-pending'] })
      queryClient.invalidateQueries({ queryKey: ['graduate-transcript-collection-list'] })
      queryClient.invalidateQueries({ queryKey: ['graduate-transcript-print-search'] })
    }
  })
}

export function useGraduateTranscriptCollectionList(
  params?: GraduateTranscriptCollectionListParams,
  enabled = true,
) {
  return useQuery({
    queryKey: ['graduate-transcript-collection-list', params ?? null],
    queryFn: () => getGraduateTranscriptCollectionList(params),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useGraduateTranscriptCollectionSearch(searchTerm: string) {
  const trimmed = searchTerm.trim()
  const isValid =
    trimmed.length >= COLLECTION_SEARCH_MIN_CHARS &&
    trimmed.length <= COLLECTION_SEARCH_MAX_CHARS
  return useQuery({
    queryKey: ['graduate-transcript-collection-search', trimmed],
    queryFn: () => searchGraduateTranscriptCollection(trimmed),
    enabled: isValid,
  })
}

export function useDownloadGraduateTranscriptPdf() {
  return useMutation({ mutationFn: (transcriptGuid: string) => getGraduateTranscriptPdf(transcriptGuid) })
}

export function useRecordGraduateTranscriptCollection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (req: RecordCollectionRequest) => recordGraduateTranscriptCollection(req),
    onSuccess: () => {
      // Invalidate both the browse list and legacy search results to reflect the updated collection status
      queryClient.invalidateQueries({ queryKey: ['graduate-transcript-collection-list'] })
      queryClient.invalidateQueries({ queryKey: ['graduate-transcript-collection-search'] })
    }
  })
}

export function useGraduateTranscriptPrintList(
  params: GraduateTranscriptPrintParams | null,
  enabled = true,
) {
  const isValid = Boolean(
    enabled &&
    params &&
    isNonEmptyGuid(params.academicIntakeGuid) &&
    isNonEmptyGuid(params.programGroupGuid) &&
    Number.isInteger(params.registrationType) &&
    params.registrationType >= 1 &&
    params.registrationType <= 3,
  )
  return useQuery({
    queryKey: ['graduate-transcript-print-list', params ?? null],
    queryFn: () => getGraduateTranscriptPrintList(params!),
    enabled: isValid,
    refetchOnWindowFocus: false,
  })
}

export function useDownloadGraduateTranscriptPrintPdf() {
  return useMutation({
    mutationFn: (transcriptGuid: string) => getGraduateTranscriptPrintPdf(transcriptGuid),
  })
}

export function useDownloadGraduateTranscriptPrintAllPdf() {
  return useMutation({
    mutationFn: (params: GraduateTranscriptPrintParams) => getGraduateTranscriptPrintAllPdf(params),
  })
}

export function useGraduateTranscriptPrintSearch(
  params: GraduateTranscriptPrintSearchParams | null,
  enabled = true,
) {
  const trimmed = params?.searchTerm.trim() ?? ''
  const isValid = Boolean(enabled && params && trimmed.length >= 3 && trimmed.length <= 100)
  return useQuery({
    queryKey: ['graduate-transcript-print-search', params ?? null],
    queryFn: () => searchGraduateTranscriptPrint(params!),
    enabled: isValid,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  })
}
