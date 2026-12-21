import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getTranscriptPrintEligibility,
  getTranscriptPrintPdf,
  getTranscriptPrintBulkPdf,
} from '@/lib/api/assessment/transcriptPrint'

export function useTranscriptPrintEligibility(academicIntakeGuid: string | null, programGuid: string | null, semesterGuid: string | null) {
  return useQuery({
    queryKey: ['transcript-print-eligibility', academicIntakeGuid, programGuid, semesterGuid],
    queryFn: () => getTranscriptPrintEligibility(academicIntakeGuid!, programGuid!, semesterGuid!),
    enabled: !!(academicIntakeGuid && programGuid && semesterGuid),
    retry: false,
  })
}

export function useDownloadTranscriptPrintPdf() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (params: { studentGuid: string; intakeGuid: string; programGuid: string; semesterGuid: string }) =>
      getTranscriptPrintPdf(params.studentGuid, params.intakeGuid, params.programGuid, params.semesterGuid),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transcript-print-eligibility'] })
    },
  })
}

export function useDownloadTranscriptPrintBulkPdf() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (params: { academicIntakeGuid: string, programGuid: string, semesterGuid: string }) =>
      getTranscriptPrintBulkPdf(params.academicIntakeGuid, params.programGuid, params.semesterGuid),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transcript-print-eligibility'] })
    },
  })
}
