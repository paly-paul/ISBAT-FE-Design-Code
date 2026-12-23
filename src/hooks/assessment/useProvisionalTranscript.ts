import { useMutation, useQuery } from '@tanstack/react-query'
import {
  getProvisionalTranscriptStudents,
  printProvisionalTranscripts,
  type ProvisionalTranscriptParams,
  type ProvisionalTranscriptPrintInput,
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
 * Prints one or all eligible Provisional Pass Certificates as a PDF blob.
 */
export function usePrintProvisionalTranscript() {
  return useMutation({
    mutationFn: (input: ProvisionalTranscriptPrintInput) => printProvisionalTranscripts(input),
  })
}
