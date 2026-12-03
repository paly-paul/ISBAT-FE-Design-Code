import { keepPreviousData, useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query'
import { 
  getGraduateTranscriptPending,
  GraduateTranscriptPendingRow,
  generateGraduateTranscripts,
  getHecIntakesDropdown,
  getHecProgramsDropdown,
  getProgramGroupsDropdown,
  getGraduateTranscriptPdf,
  getGraduateTranscriptCollectionList,
  GraduateTranscriptCollectionListParams,
  GraduateTranscriptGenerateRequest,
  searchGraduateTranscriptCollection,
  recordGraduateTranscriptCollection,
  RecordCollectionRequest
} from '@/lib/api/assessment/graduateTranscript'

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

export function useGraduateTranscriptPending(academicIntakeGuid: string | null, programGuid?: string | null, enabled = true) {
  return useQuery({
    queryKey: ['graduate-transcript-pending', academicIntakeGuid, programGuid],
    queryFn: () => getGraduateTranscriptPending(academicIntakeGuid!, programGuid || undefined),
    enabled: enabled && !!academicIntakeGuid,
    staleTime: 1000 * 60 * 5 // 5 minutes
  })
}

export function useGraduateTranscriptPendingMulti(
  academicIntakeGuid: string | null,
  programGuids: string[],
  enabled: boolean,
) {
  const validEnabled = enabled && !!academicIntakeGuid && programGuids.length > 0
  const results = useQueries({
    queries: programGuids.map(programGuid => ({
      queryKey: ['graduate-transcript-pending', academicIntakeGuid, programGuid],
      queryFn: () => getGraduateTranscriptPending(academicIntakeGuid!, programGuid),
      enabled: validEnabled,
      staleTime: 1000 * 60 * 5,
    })),
  })
  const ready = validEnabled && results.length > 0 && results.every(r => r.data !== undefined)
  const seen = new Set<string>()
  const data: GraduateTranscriptPendingRow[] = []
  if (ready) {
    for (const r of results) {
      for (const s of r.data ?? []) {
        if (!seen.has(s.studentGuid)) {
          seen.add(s.studentGuid)
          data.push(s)
        }
      }
    }
    data.sort((a, b) => (a.studentName ?? '').localeCompare(b.studentName ?? '', undefined, { sensitivity: 'base' }))
  }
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
    onSuccess: (data, variables) => {
      // Invalidate the pending list so generated students disappear
      queryClient.invalidateQueries({ queryKey: ['graduate-transcript-pending', variables.academicIntakeGuid] })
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
  return useQuery({
    queryKey: ['graduate-transcript-collection-search', searchTerm],
    queryFn: () => searchGraduateTranscriptCollection(searchTerm),
    enabled: !!searchTerm && searchTerm.length > 2,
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
