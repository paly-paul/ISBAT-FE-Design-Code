import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  getProvisionalTranscriptStudents,
  printProvisionalTranscripts,
  searchProvisionalTranscriptStudents,
  type ProvisionalTranscriptParams,
  type ProvisionalTranscriptPrintInput,
  type ProvisionalTranscriptSearchParams,
} from '@/lib/api/assessment/provisionalTranscript'

/**
 * Loads eligible students for Provisional Transcript Print (fresh on each Load click).
 */
export function useProvisionalTranscriptStudents(
  params: ProvisionalTranscriptParams | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['assessment', 'provisional-transcript', 'students', params],
    queryFn: () => getProvisionalTranscriptStudents(params as ProvisionalTranscriptParams),
    enabled: enabled && !!params,
    gcTime: 0,
  })
}

/**
 * Searches eligible students by name or number, one page at a time.
 */
export function useProvisionalTranscriptSearch(
  params: ProvisionalTranscriptSearchParams | null,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['assessment', 'provisional-transcript', 'print-search', params],
    queryFn: () => searchProvisionalTranscriptStudents(params as ProvisionalTranscriptSearchParams),
    enabled: enabled && !!params,
    gcTime: 0,
    // Keeps the rows on screen while another page loads.
    placeholderData: keepPreviousData,
  })
}

/**
 * Prints one or all eligible Provisional Pass Certificates as a PDF blob.
 */
export function usePrintProvisionalTranscript() {
  return useMutation({
    mutationFn: (input: ProvisionalTranscriptPrintInput) => printProvisionalTranscripts(input),
  })
}
