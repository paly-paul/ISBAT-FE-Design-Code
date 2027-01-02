import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { POPUP_RECORD } from '@/hooks/useRecordPopups'
import {
  RegisterStudentInput,
  RegistrarDeskQueueFilters,
  getAllRegistrarDeskApplications,
  getRegistrarDeskApplications,
  getRegistrarDeskCounts,
  getRegistrationDetail,
  registerStudent,
  sendAcceptanceLetter,
  sendAdmissionLetter,
  sendProvisionalLetter,
} from '@/lib/api/admission/registrarDesk'
import { getRegistrationTypes } from '@/lib/api/admission/registrationType'

const REGISTRAR_QUEUE_KEY = ['registrar-desk-queue']
const REGISTRAR_COUNTS_KEY = ['registrar-desk-counts']
const REGISTRAR_DETAIL_KEY = ['registrar-desk-detail']
const REGISTRATION_TYPES_KEY = ['registration-types']

// The desk's Reg. Fee column and paid/unpaid counts change when Finance
// records a payment, but these queries are cached until invalidated
// (staleTime: Infinity) — so payment mutations (Payment Console) call this.
// Without it the desk kept showing "not paid" until a full page refresh.
export function invalidateRegistrarDesk(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: REGISTRAR_QUEUE_KEY })
  queryClient.invalidateQueries({ queryKey: REGISTRAR_COUNTS_KEY })
  queryClient.invalidateQueries({ queryKey: REGISTRAR_DETAIL_KEY })
}

export function useRegistrarDeskApplications(page: number, pageSize: number, filters?: RegistrarDeskQueueFilters, enabled = true) {
  return useQuery({
    queryKey: [
      ...REGISTRAR_QUEUE_KEY,
      page,
      pageSize,
      filters?.appRefNo ?? '',
      filters?.studentName ?? '',
      filters?.programGuid ?? '',
      filters?.intakeGuid ?? '',
      filters?.status ?? null,
    ],
    queryFn: () => getRegistrarDeskApplications(page, pageSize, filters),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

export function useAllRegistrarDeskApplications(filters?: RegistrarDeskQueueFilters, enabled = false) {
  return useQuery({
    queryKey: [
      ...REGISTRAR_QUEUE_KEY,
      'all',
      filters?.appRefNo ?? '',
      filters?.studentName ?? '',
      filters?.programGuid ?? '',
      filters?.intakeGuid ?? '',
      filters?.status ?? null,
    ],
    queryFn: () => getAllRegistrarDeskApplications(filters),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

// Summary tile counts — independent of whatever filters are applied to the
// search grid, per registrar-desk-api-docs.html.
export function useRegistrarDeskCounts() {
  return useQuery({
    queryKey: REGISTRAR_COUNTS_KEY,
    queryFn: () => getRegistrarDeskCounts(),
  })
}

// Fetches full registration detail (fee lines, readiness flags) for one
// application. Only enabled while the Complete Registration modal is
// actually open with a guid, same fetch-by-guid convention as the rest of
// the app's real Edit/Review modals.
export function useRegistrationDetail(applicationGuid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...REGISTRAR_DETAIL_KEY, applicationGuid],
    queryFn: () => getRegistrationDetail(applicationGuid as string),
    enabled: enabled && !!applicationGuid,
    meta: POPUP_RECORD,
  })
}

// Dropdown source for registrationTypeId — small, static-ish lookup, same
// staleTime:Infinity convention as the app's other little master lists.
export function useRegistrationTypes(search = '') {
  return useQuery({
    queryKey: [...REGISTRATION_TYPES_KEY, search],
    queryFn: () => getRegistrationTypes(search),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// On success the application flips to Registered server-side — invalidate
// the queue (it drops out of the RegistrarVetted-only list) and the counts
// tile alongside this one application's own detail cache.
export function useRegisterStudent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ applicationGuid, input }: { applicationGuid: string; input: RegisterStudentInput }) =>
      registerStudent(applicationGuid, input),
    onSuccess: (_data, { applicationGuid }) => {
      queryClient.invalidateQueries({ queryKey: REGISTRAR_QUEUE_KEY })
      queryClient.invalidateQueries({ queryKey: REGISTRAR_COUNTS_KEY })
      queryClient.invalidateQueries({ queryKey: [...REGISTRAR_DETAIL_KEY, applicationGuid] })
    },
  })
}

// Emails the admission letter (queued, not delivered — see registrarDesk.ts).
// Nothing cached reflects the issued flag yet, so there's nothing to invalidate.
export function useSendAdmissionLetter() {
  return useMutation({
    mutationFn: ({ applicationGuid, entryType }: { applicationGuid: string; entryType: number }) =>
      sendAdmissionLetter(applicationGuid, entryType),
  })
}

// A send sets provisionalLetterIssued, so a cached registration detail is stale.
export function useSendProvisionalLetter() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ applicationGuid, entryType }: { applicationGuid: string; entryType: number }) =>
      sendProvisionalLetter(applicationGuid, entryType),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: REGISTRAR_DETAIL_KEY }),
  })
}

// entryType is left out before registration.
export function useSendAcceptanceLetter() {
  return useMutation({
    mutationFn: ({ applicationGuid, entryType }: { applicationGuid: string; entryType?: number }) =>
      sendAcceptanceLetter(applicationGuid, entryType),
  })
}

export type {
  AcceptanceLetterSendResult,
  AdmissionLetterSendResult,
  ProvisionalLetterSendResult,
  RegistrarDeskQueueItem,
  RegistrarDeskQueueFilters,
  RegistrarDeskCounts,
  RegistrationDetail,
  RegistrationFeeLine,
  RegisterStudentInput,
  RegisterStudentResponse,
} from '@/lib/api/admission/registrarDesk'
export type { RegistrationType } from '@/lib/api/admission/registrationType'
