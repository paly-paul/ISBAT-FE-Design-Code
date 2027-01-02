import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { POPUP_RECORD } from '@/hooks/useRecordPopups'
import { EmailOtpScope, createEnquiry, Enquiry, EnquiryCounts, EnquiryCountsFilters, EnquiryInput, EnquiryListExtraFilters, EnquiryScope, EnquiryUpdateInput, GenderOption, getEnquiries, getEnquiryById, getEnquiryCounts, getEnquiryDropdown, getEnquiryGenders, updateEnquiry, requestEnquiryEmailOtp, verifyEnquiryEmailOtp } from '@/lib/api/admission/enquiry'

const ENQUIRIES_KEY = ['enquiries']
const ENQUIRY_COUNTS_KEY = ['enquiry-counts']
const ENQUIRY_GENDERS_KEY = ['enquiry-genders']

// Fixed backend enum — fetched once per session.
export function useEnquiryGenders(enabled = true) {
  return useQuery({
    queryKey: ENQUIRY_GENDERS_KEY,
    queryFn: () => getEnquiryGenders(),
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  })
}

// A create 404 means the chosen intake, enquiry source, ISBAT source or
// mobile country was removed after the form loaded (enquiry-create-page.md)
// — drop those cached lists so the pickers refetch. Keys match useIntakes /
// useEnquirySourceMasters / useEnquirySources / useCountries.
export function useReloadEnquiryDropdowns() {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['intakes'] })
    queryClient.invalidateQueries({ queryKey: ['countries'] })
    queryClient.invalidateQueries({ queryKey: ['enquiry-source-masters'] })
    queryClient.invalidateQueries({ queryKey: ['enquiry-sources'] })
  }
}

// Real (paginated) — 11k+ rows in the sample data, so unlike the small
// master-data lists elsewhere in this app, this can't just fetch everything
// in one big page. page/pageSize/search are part of the query key so each
// combination is cached separately.
export function useEnquiries(page: number, pageSize: number, search = '', enquiryStatusGuid = '', intakeGuid = '', extra: EnquiryListExtraFilters = {}) {
  return useQuery({
    queryKey: [...ENQUIRIES_KEY, page, pageSize, search, enquiryStatusGuid, intakeGuid, extra.programGuid ?? '', extra.campusGuid ?? '', extra.enquirySourceName ?? ''],
    queryFn: () => getEnquiries(page, pageSize, search, enquiryStatusGuid, intakeGuid, extra),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// Stats-row summary (Total/Converted/Pending Follow-up/Closed) —
// a separate endpoint from the paginated list above, not derived from it.
// Takes the list's own filters (minus status), so every filter change
// refetches it alongside the list, in parallel.
export function useEnquiryCounts(filters?: EnquiryCountsFilters) {
  return useQuery({
    queryKey: [...ENQUIRY_COUNTS_KEY, filters?.intakeGuid ?? '', filters?.search ?? '', filters?.programGuid ?? '', filters?.campusGuid ?? '', filters?.enquirySourceName ?? ''],
    queryFn: () => getEnquiryCounts(filters),
  })
}

export function useEnquiryDropdown(search: string, enabled: boolean) {
  return useQuery({
    queryKey: [...ENQUIRIES_KEY, 'dropdown', search],
    queryFn: () => getEnquiryDropdown(search),
    enabled,
  })
}

export function useCreateEnquiry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: EnquiryInput) => createEnquiry(input),
    // Invalidates every cached page (partial key match), not just page 1,
    // plus the counts tile — a new enquiry moves totalCount too.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ENQUIRIES_KEY })
      queryClient.invalidateQueries({ queryKey: ENQUIRY_COUNTS_KEY })
    },
  })
}

// Fetches a single enquiry for the assign/view modal. Only enabled while
// the modal is actually open with a guid, same convention as the other
// fetch-by-guid Edit modals in this app.
export function useEnquiry(guid: string | null, enabled: boolean, scope: EnquiryScope = 'enquiries') {
  return useQuery({
    queryKey: [...ENQUIRIES_KEY, guid, scope],
    queryFn: () => getEnquiryById(guid as string, scope),
    enabled: enabled && !!guid,
    meta: POPUP_RECORD,
  })
}

export function useUpdateEnquiry(scope: EnquiryScope = 'enquiries') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ guid, input }: { guid: string; input: EnquiryUpdateInput }) => updateEnquiry(guid, input, scope),
    onSuccess: (_data, { guid }) => {
      queryClient.invalidateQueries({ queryKey: ENQUIRIES_KEY })
      queryClient.invalidateQueries({ queryKey: [...ENQUIRIES_KEY, guid] })
    },
  })
}

// Email OTP for a not-yet-created enquiry. Neither call touches an existing
// enquiry, so there's nothing to invalidate — the verificationToken is just
// handed on to useCreateEnquiry (or the payment, for 'application-payments').
export function useRequestEnquiryEmailOtp(scope?: EmailOtpScope) {
  return useMutation({ mutationFn: (email: string) => requestEnquiryEmailOtp(email, scope) })
}

export function useVerifyEnquiryEmailOtp(scope?: EmailOtpScope) {
  return useMutation({
    mutationFn: ({ email, challengeToken, otp }: { email: string; challengeToken: string; otp: string }) =>
      verifyEnquiryEmailOtp(email, challengeToken, otp, scope),
  })
}

export type { Enquiry, EnquiryCounts, EnquiryCountsFilters, EnquiryInput, EnquiryUpdateInput, GenderOption }
