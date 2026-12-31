import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getScheduledUeUnits,
  getScheduledUeVerifyUnits,
  getUeDetailedMarks,
  saveStudentUeMark,
  verifyUeMarks,
  ScheduledUeUnitDto,
  UeDetailedMarksGridDto,
  UeMarkValues,
} from '@/lib/api/assessment/ueMarks'

const KEY = ['ue-detailed-marks']

export function useScheduledUeUnits(
  intakeGuid: string,
  enabled = true,
  scope: 'entry' | 'verify' = 'entry',
) {
  return useQuery<ScheduledUeUnitDto[]>({
    queryKey: [...KEY, 'scheduled-units', scope, intakeGuid],
    queryFn: () =>
      scope === 'verify'
        ? getScheduledUeVerifyUnits(intakeGuid)
        : getScheduledUeUnits(intakeGuid),
    enabled: enabled && !!intakeGuid,
    retry: false,
  })
}

export function useUeDetailedMarks(universityExamGuid: string | null) {
  return useQuery({
    queryKey: [...KEY, 'grid', universityExamGuid],
    queryFn: () => getUeDetailedMarks(universityExamGuid!),
    enabled: !!universityExamGuid,
    retry: false,
  })
}

// One student per PUT. The response row (with the server-computed total) is
// written straight into the cached grid — no refetch of the whole sheet.
export function useSaveUeMark(universityExamGuid: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ studentGuid, marks }: { studentGuid: string, marks: UeMarkValues }) =>
      saveStudentUeMark(universityExamGuid!, studentGuid, marks),
    onSuccess: saved => {
      queryClient.setQueryData<UeDetailedMarksGridDto | undefined>(
        [...KEY, 'grid', universityExamGuid],
        old => old && {
          ...old,
          rows: old.rows.map(r => r.studentGuid === saved.studentGuid ? { ...r, ...saved, isAbsent: r.isAbsent } : r),
        },
      )
    },
  })
}

export function useVerifyUeMarks(universityExamGuid: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => verifyUeMarks(universityExamGuid!),
    onSuccess: data => {
      queryClient.setQueryData<UeDetailedMarksGridDto | undefined>(
        [...KEY, 'grid', universityExamGuid],
        old => old && { ...old, isVerified: data.isVerified },
      )
    },
  })
}
