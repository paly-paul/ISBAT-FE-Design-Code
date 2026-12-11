import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getIdCardDetails,
  issueOrRenewIdCard,
  scanIdCardQr,
  IssueOrRenewIdCardRequest,
  updateIdCardDates,
  UpdateIdCardDatesRequest,
  verifyIdCard,
} from '@/lib/api/student/idCards'

const ID_CARD_KEY = ['id-card']

// Only enabled once a student is actually loaded, same convention as
// useStudent's profile-modal gating.
export function useIdCard(studentGuid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...ID_CARD_KEY, studentGuid],
    queryFn: () => getIdCardDetails(studentGuid as string),
    enabled: enabled && !!studentGuid,
  })
}

export function useIssueOrRenewIdCard() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: IssueOrRenewIdCardRequest) => issueOrRenewIdCard(payload),
    onSuccess: (_data, payload) => queryClient.invalidateQueries({ queryKey: [...ID_CARD_KEY, payload.studentGuid] }),
  })
}

export function useUpdateIdCardDates(studentGuid: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ cardIssueId, payload }: { cardIssueId: string; payload: UpdateIdCardDatesRequest }) =>
      updateIdCardDates(cardIssueId, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...ID_CARD_KEY, studentGuid] }),
  })
}

// A scan happens when the user asks for it, so it's a mutation, not a query.
export function useScanIdCardQr() {
  return useMutation({ mutationFn: (studentGuid: string) => scanIdCardQr(studentGuid) })
}

export function useVerifyIdCard(token: string) {
  return useQuery({
    queryKey: [...ID_CARD_KEY, 'verify', token],
    queryFn: () => verifyIdCard(token),
    enabled: !!token,
  })
}

export { getIdCardQrImageUrl, currentCardIssue } from '@/lib/api/student/idCards'
export type { IdCardDetailsDto, IdCardHistoryEntry, IssueOrRenewIdCardRequest, UpdateIdCardDatesRequest } from '@/lib/api/student/idCards'
