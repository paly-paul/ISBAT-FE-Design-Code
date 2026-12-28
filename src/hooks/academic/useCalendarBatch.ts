import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AcademicCalendarBatchEntryDto, bulkUpdateCalendarBatch, getCalendarBatch } from '@/lib/api/academic/intake'

const CALENDAR_BATCH_KEY = ['intakes', 'calendar-batch']

export function useCalendarBatch() {
  return useQuery({
    queryKey: CALENDAR_BATCH_KEY,
    queryFn: getCalendarBatch,
    // Same reasoning as useIntakes: this is a small, rarely-changing set —
    // don't refetch on tab focus, only once a save actually changes it.
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function useBulkUpdateCalendarBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (entries: AcademicCalendarBatchEntryDto[]) => bulkUpdateCalendarBatch(entries),
    // The endpoint hands back the entire refreshed batch in one shot, so
    // there's no need to invalidate-and-refetch — just seed the cache with
    // the response directly (see patch-calendar-batch-bulk.md: "Replace your
    // client-side state with this response wholesale rather than merging").
    onSuccess: (data, entries) => {
      queryClient.setQueryData(CALENDAR_BATCH_KEY, data)
      // The same dates are cached under each intake (Intake Master's cards,
      // View and Edit) and in the intake lists. Drop the saved intakes, so
      // Edit can't open on, and save back, the old dates; refresh the rest.
      for (const guid of new Set(entries.map(e => e.intakeGuid))) {
        queryClient.removeQueries({ queryKey: ['intakes', guid], exact: true })
      }
      void queryClient.invalidateQueries({
        queryKey: ['intakes'],
        predicate: q => q.queryKey[1] !== 'calendar-batch',
      })
    },
  })
}

export type { AcademicCalendarBatchEntryDto } from '@/lib/api/academic/intake'
