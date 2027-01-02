// Admission: part 4 "Data loading (Custom hooks)" for every page
// (docs/admission-unit-tests). The API layer is mocked; these tests check
// what each hook asks for, when it is allowed to run, and what it refreshes
// after a save.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/admission/enquiry', async o => ({
  ...(await o<typeof import('@/lib/api/admission/enquiry')>()),
  getEnquiries: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getEnquiryCounts: vi.fn(async () => ({ totalCount: 0 })),
  getEnquiryById: vi.fn(async () => ({ enquiryGuid: 'g1' })),
  getEnquiryGenders: vi.fn(async () => []),
  getEnquiryDropdown: vi.fn(async () => []),
  createEnquiry: vi.fn(async () => ({})),
  updateEnquiry: vi.fn(async () => ({})),
  requestEnquiryEmailOtp: vi.fn(async () => ({})),
  verifyEnquiryEmailOtp: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/admission/enquiryFollowUp', async o => ({
  ...(await o<typeof import('@/lib/api/admission/enquiryFollowUp')>()),
  getEnquiryFollowUps: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getAllEnquiryFollowUps: vi.fn(async () => []),
  getEnquiryFollowUpsByAdvisor: vi.fn(async () => ({ items: [], totalCount: 0 })),
  createEnquiryFollowUp: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/admission/applicationPayment', async o => ({
  ...(await o<typeof import('@/lib/api/admission/applicationPayment')>()),
  getApplicationPaymentExemptionTypes: vi.fn(async () => []),
  getApplicationPaymentTypes: vi.fn(async () => []),
  getUnconvertedEnquiries: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getPaymentEnquiry: vi.fn(async () => ({})),
  createApplicationPayment: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/admission/applicationFiling', async o => ({
  ...(await o<typeof import('@/lib/api/admission/applicationFiling')>()),
  getApplicants: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getApplicationAllDetail: vi.fn(async () => ({})),
  getApplicationByPaymentGuid: vi.fn(async () => ({})),
  getApplicationPhoto: vi.fn(async () => null),
  getFilingApplicationsPage: vi.fn(async () => ({ items: [], totalCount: 0 })),
  saveGeneral: vi.fn(async () => ({})),
  saveQualification: vi.fn(async () => ({})),
  deleteQualification: vi.fn(async () => ({})),
  uploadPhoto: vi.fn(async () => ({})),
  submitApplication: vi.fn(async () => ({})),
  exportApplicationsCsv: vi.fn(async () => ({ blob: new Blob(), filename: 'a.csv' })),
}))
vi.mock('@/lib/api/admission/vetting', async o => ({
  ...(await o<typeof import('@/lib/api/admission/vetting')>()),
  getVettingQueue: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getVettingWaitingList: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getVettingRejections: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getVettingApplicationDetail: vi.fn(async () => ({})),
  waitApplication: vi.fn(async () => true),
  vetApplication: vi.fn(async () => ({})),
  revertApplicationRejection: vi.fn(async () => true),
}))
vi.mock('@/lib/api/admission/registrarDesk', async o => ({
  ...(await o<typeof import('@/lib/api/admission/registrarDesk')>()),
  getRegistrarDeskApplications: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getRegistrarDeskCounts: vi.fn(async () => ({})),
  getRegistrationDetail: vi.fn(async () => ({})),
  registerStudent: vi.fn(async () => ({})),
  sendProvisionalLetter: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/admission/registrationType', () => ({ getRegistrationTypes: vi.fn(async () => []) }))
vi.mock('@/lib/api/admission/paidStudents', async o => ({
  ...(await o<typeof import('@/lib/api/admission/paidStudents')>()),
  getPaidStudents: vi.fn(async () => ({ items: [], totalCount: 0 })),
}))

vi.mock('@/lib/api/admission/dashboard', () => ({ getAdmissionDashboard: vi.fn(async (guid?: string) => ({ intakeGuid: guid ?? 'current' })) }))

import * as enquiryApi from '@/lib/api/admission/enquiry'
import * as followUpApi from '@/lib/api/admission/enquiryFollowUp'
import * as paymentApi from '@/lib/api/admission/applicationPayment'
import * as filingApi from '@/lib/api/admission/applicationFiling'
import * as vettingApi from '@/lib/api/admission/vetting'
import * as registrarApi from '@/lib/api/admission/registrarDesk'
import * as paidApi from '@/lib/api/admission/paidStudents'
import { useCreateEnquiry, useEnquiries, useEnquiry, useEnquiryCounts, useEnquiryDropdown, useEnquiryGenders, useReloadEnquiryDropdowns, useUpdateEnquiry } from '@/hooks/admission/useEnquiries'
import { useAllEnquiryFollowUps, useCreateEnquiryFollowUp, useEnquiryFollowUps, useEnquiryFollowUpsByAdvisor } from '@/hooks/admission/useEnquiryFollowUps'
import { useApplicationPaymentExemptionTypes, useApplicationPaymentTypes, useCreateApplicationPayment, usePaymentEnquiry, useUnconvertedEnquiriesInfinite } from '@/hooks/admission/useApplicationPayments'
import { useApplicants, useApplicationAllDetail, useApplicationByPaymentGuid, useApplicationPhoto, useDeleteQualification, useExportApplicationsCsv, useSaveGeneral, useSaveQualification, useSearchApplicationsForFilingInfinite } from '@/hooks/admission/useApplicationFiling'
import { useRevertApplicationRejection, useVetApplication, useVettingApplicationDetail, useVettingQueue, useVettingRejections, useVettingWaitingList, useWaitApplication } from '@/hooks/admission/useVetting'
import { useRegisterStudent, useRegistrarDeskApplications, useRegistrarDeskCounts, useRegistrationDetail, useRegistrationTypes, useSendProvisionalLetter } from '@/hooks/admission/useRegistrarDesk'
import * as regTypeApi from '@/lib/api/admission/registrationType'
import { getAdmissionDashboard } from '@/lib/api/admission/dashboard'
import { useAdmissionDashboard } from '@/hooks/admission/useAdmissionDashboard'
import { usePaidStudents } from '@/hooks/admission/usePaidStudents'

let client: ReturnType<typeof makeQueryClient>
let invalidated: unknown[][]
beforeEach(() => {
  vi.clearAllMocks()
  client = makeQueryClient()
  invalidated = []
  vi.spyOn(client, 'invalidateQueries').mockImplementation(async (f?: { queryKey?: readonly unknown[] }) => { invalidated.push([...(f?.queryKey ?? [])]) })
})
const wrapper = () => withQueryClient(client)
const hook = <T,>(fn: () => T) => renderHook(fn, { wrapper: wrapper() })
// Lets any query that is allowed to run start, so "never called" checks mean something.
const settle = () => act(() => new Promise(r => setTimeout(r, 0)))

async function runMutation(result: { current: { mutateAsync: (v: never) => Promise<unknown> } }, vars: unknown) {
  await act(async () => { await result.current.mutateAsync(vars as never) })
}

describe('Dashboard hook (useAdmissionDashboard.ts)', () => {
  it('loads the current admission intake, and keeps a chosen intake separate', async () => {
    const current = hook(() => useAdmissionDashboard())
    await waitFor(() => expect(current.result.current.data).toEqual({ intakeGuid: 'current' }))
    expect(getAdmissionDashboard).toHaveBeenLastCalledWith(undefined)
    const chosen = hook(() => useAdmissionDashboard('in1'))
    await waitFor(() => expect(chosen.result.current.data).toEqual({ intakeGuid: 'in1' }))
    expect(getAdmissionDashboard).toHaveBeenLastCalledWith('in1')
    expect(current.result.current.data).toEqual({ intakeGuid: 'current' })
  })
})

describe('Enquiry hooks (useEnquiries.ts)', () => {
  it('useEnquiries asks for the right page and filters', async () => {
    hook(() => useEnquiries(2, 10, 'abc', 'st1', 'in1', { programGuid: 'p1' }))
    await waitFor(() => expect(enquiryApi.getEnquiries).toHaveBeenCalledWith(2, 10, 'abc', 'st1', 'in1', { programGuid: 'p1' }))
  })
  it('useEnquiryCounts sends the list filters', async () => {
    hook(() => useEnquiryCounts({ intakeGuid: 'in1', search: 'x' }))
    await waitFor(() => expect(enquiryApi.getEnquiryCounts).toHaveBeenCalledWith({ intakeGuid: 'in1', search: 'x' }))
  })
  it('useEnquiryGenders loads once and only when enabled', async () => {
    hook(() => useEnquiryGenders(false))
    await settle()
    expect(enquiryApi.getEnquiryGenders).not.toHaveBeenCalled()
    hook(() => useEnquiryGenders(true))
    await waitFor(() => expect(enquiryApi.getEnquiryGenders).toHaveBeenCalledTimes(1))
  })
  it('useEnquiry loads only once the pop-up is open with a guid', async () => {
    hook(() => useEnquiry('g1', false))
    hook(() => useEnquiry(null, true))
    await settle()
    expect(enquiryApi.getEnquiryById).not.toHaveBeenCalled()
    hook(() => useEnquiry('g1', true, 'enquiry-followups'))
    await waitFor(() => expect(enquiryApi.getEnquiryById).toHaveBeenCalledWith('g1', 'enquiry-followups'))
  })
  it('useEnquiryDropdown searches only when allowed to', async () => {
    hook(() => useEnquiryDropdown('EQ', false))
    await settle()
    expect(enquiryApi.getEnquiryDropdown).not.toHaveBeenCalled()
    hook(() => useEnquiryDropdown('EQ2', true))
    await waitFor(() => expect(enquiryApi.getEnquiryDropdown).toHaveBeenCalledWith('EQ2'))
  })
  it('useCreateEnquiry refreshes the list and the counts', async () => {
    const { result } = hook(() => useCreateEnquiry())
    await runMutation(result, {})
    expect(invalidated).toEqual(expect.arrayContaining([['enquiries'], ['enquiry-counts']]))
  })
  it('useUpdateEnquiry saves through its page scope and refreshes the list', async () => {
    const { result } = hook(() => useUpdateEnquiry('enquiry-followup-master'))
    await runMutation(result, { guid: 'g1', input: { campusGuid: 'c1', gender: 0 } })
    expect(enquiryApi.updateEnquiry).toHaveBeenCalledWith('g1', { campusGuid: 'c1', gender: 0 }, 'enquiry-followup-master')
    expect(invalidated).toEqual(expect.arrayContaining([['enquiries'], ['enquiries', 'g1']]))
  })
  it('useReloadEnquiryDropdowns refreshes the form’s dropdown lists', () => {
    const { result } = hook(() => useReloadEnquiryDropdowns())
    result.current()
    expect(invalidated).toEqual(expect.arrayContaining([['intakes'], ['countries'], ['enquiry-source-masters'], ['enquiry-sources']]))
  })
})

describe('Follow-up hooks (useEnquiryFollowUps.ts)', () => {
  it('useEnquiryFollowUps asks for the right page, search and programme', async () => {
    hook(() => useEnquiryFollowUps(1, 10, 'x', 'p1'))
    await waitFor(() => expect(followUpApi.getEnquiryFollowUps).toHaveBeenCalledWith(1, 10, 'x', 'p1', ''))
  })
  it('useAllEnquiryFollowUps only loads when a multi-value filter is in use', async () => {
    hook(() => useAllEnquiryFollowUps('x', '', false))
    await settle()
    expect(followUpApi.getAllEnquiryFollowUps).not.toHaveBeenCalled()
    hook(() => useAllEnquiryFollowUps('x', '', true))
    await waitFor(() => expect(followUpApi.getAllEnquiryFollowUps).toHaveBeenCalledWith('x', '', ''))
  })
  it('useEnquiryFollowUpsByAdvisor asks for the advisor’s list', async () => {
    hook(() => useEnquiryFollowUpsByAdvisor(1, 10, 'x', 'p1', 'c1'))
    await waitFor(() => expect(followUpApi.getEnquiryFollowUpsByAdvisor).toHaveBeenCalledWith(1, 10, 'x', 'p1', 'c1'))
  })
  it('useCreateEnquiryFollowUp saves through its page and refreshes both follow-up lists and enquiries', async () => {
    const { result } = hook(() => useCreateEnquiryFollowUp('enquiry-followups'))
    await runMutation(result, { remarks: 'x' })
    expect(followUpApi.createEnquiryFollowUp).toHaveBeenCalledWith({ remarks: 'x' }, 'enquiry-followups')
    expect(invalidated).toEqual(expect.arrayContaining([['enquiryFollowUps'], ['enquiryFollowUpsByAdvisor'], ['enquiries']]))
  })
})

describe('Payment hooks (useApplicationPayments.ts)', () => {
  it.each([
    ['exemption types', () => useApplicationPaymentExemptionTypes(), () => paymentApi.getApplicationPaymentExemptionTypes],
    ['payment types', () => useApplicationPaymentTypes(), () => paymentApi.getApplicationPaymentTypes],
  ] as [string, () => { isSuccess: boolean }, () => unknown][])('loads the %s once and keeps them', async (_n, use, api) => {
    const first = hook(use)
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
    const second = hook(use)
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(api()).toHaveBeenCalledTimes(1)
  })
  it('useUnconvertedEnquiriesInfinite waits for an intake and an open picker', async () => {
    hook(() => useUnconvertedEnquiriesInfinite('', 'x', 20, true))
    hook(() => useUnconvertedEnquiriesInfinite('in1', 'x', 20, false))
    await settle()
    expect(paymentApi.getUnconvertedEnquiries).not.toHaveBeenCalled()
    hook(() => useUnconvertedEnquiriesInfinite('in1', 'x', 20, true))
    await waitFor(() => expect(paymentApi.getUnconvertedEnquiries).toHaveBeenCalledWith('in1', 1, 20, 'x'))
  })
  it('useUnconvertedEnquiriesInfinite loads the next page while rows remain', async () => {
    vi.mocked(paymentApi.getUnconvertedEnquiries).mockResolvedValueOnce({ items: [{}, {}] as never, totalCount: 3, pageNumber: 1, pageSize: 2 })
    const { result } = hook(() => useUnconvertedEnquiriesInfinite('in1', '', 2, true))
    await waitFor(() => expect(result.current.hasNextPage).toBe(true))
  })
  it('usePaymentEnquiry loads only once an enquiry is picked', async () => {
    hook(() => usePaymentEnquiry(''))
    await settle()
    expect(paymentApi.getPaymentEnquiry).not.toHaveBeenCalled()
    hook(() => usePaymentEnquiry('e1'))
    await waitFor(() => expect(paymentApi.getPaymentEnquiry).toHaveBeenCalledWith('e1'))
  })
  it('useCreateApplicationPayment refreshes the enquiry picker, enquiries and counts', async () => {
    const { result } = hook(() => useCreateApplicationPayment())
    await runMutation(result, {})
    expect(invalidated).toEqual(expect.arrayContaining([['application-payments', 'unconverted-enquiries-infinite'], ['enquiries'], ['enquiry-counts']]))
  })
  it('useCreateApplicationPayment also refreshes the intakes after an intake error', async () => {
    vi.mocked(paymentApi.createApplicationPayment).mockRejectedValueOnce(new Error('Payments are allowed for the current intake only.'))
    const { result } = hook(() => useCreateApplicationPayment())
    await act(async () => { await result.current.mutateAsync({} as never).catch(() => {}) })
    expect(invalidated).toEqual(expect.arrayContaining([['intakes', 'current-academic'], ['intakes', 'current-admission']]))
  })
})

describe('Filing and All Applicants hooks (useApplicationFiling.ts)', () => {
  it('useApplicants asks for the right page, search and filters', async () => {
    hook(() => useApplicants(1, 10, 'x', { status: 'Registered' }))
    await waitFor(() => expect(filingApi.getApplicants).toHaveBeenCalledWith(1, 10, 'x', { status: 'Registered' }))
  })
  it('useApplicants keeps the previous page on screen while the next loads', async () => {
    vi.mocked(filingApi.getApplicants).mockResolvedValueOnce({ items: [{ applicationGuid: 'a' }] as never, totalCount: 11, pageNumber: 1, pageSize: 10 })
    vi.mocked(filingApi.getApplicants).mockImplementationOnce(() => new Promise(() => {}))
    const { result, rerender } = renderHook(({ page }) => useApplicants(page, 10), { wrapper: wrapper(), initialProps: { page: 1 } })
    await waitFor(() => expect(result.current.data?.items).toHaveLength(1))
    rerender({ page: 2 })
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true))
    expect(result.current.data?.items).toHaveLength(1)
  })
  it('the applicant search only runs when enabled', async () => {
    hook(() => useSearchApplicationsForFilingInfinite('Mas', 20, false))
    await settle()
    expect(filingApi.getFilingApplicationsPage).not.toHaveBeenCalled()
    hook(() => useSearchApplicationsForFilingInfinite('Mas', 20, true))
    await waitFor(() => expect(filingApi.getFilingApplicationsPage).toHaveBeenCalledWith(1, 20, 'Mas'))
  })
  it.each([
    ['useApplicationByPaymentGuid', (id: string | null, on: boolean) => useApplicationByPaymentGuid(id, on), () => filingApi.getApplicationByPaymentGuid],
    ['useApplicationAllDetail', (id: string | null, on: boolean) => useApplicationAllDetail(id, on), () => filingApi.getApplicationAllDetail],
    ['useApplicationPhoto', (id: string | null, on: boolean) => useApplicationPhoto(id, on), () => filingApi.getApplicationPhoto],
  ])('%s loads only with an id and when enabled', async (_n, use, api) => {
    hook(() => use(null, true))
    hook(() => use('a1', false))
    await settle()
    expect(api()).not.toHaveBeenCalled()
    hook(() => use('a1', true))
    await waitFor(() => expect(api()).toHaveBeenCalledWith('a1'))
  })
  it('useSaveGeneral refreshes the filing data', async () => {
    const { result } = hook(() => useSaveGeneral())
    await runMutation(result, {})
    expect(invalidated).toContainEqual(['application-filing'])
  })
  it('saving or removing a qualification marks the saved application out of date without reloading it', async () => {
    const spy = vi.mocked(client.invalidateQueries)
    const save = hook(() => useSaveQualification()).result
    await runMutation(save, {})
    const del = hook(() => useDeleteQualification()).result
    await runMutation(del, 7)
    expect(filingApi.deleteQualification).toHaveBeenCalledWith(7)
    expect(spy).toHaveBeenCalledWith({ queryKey: ['application-filing', 'by-payment'], refetchType: 'none' })
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('All Applicants export (useExportApplicationsCsv)', () => {
  it('returns the file and its name', async () => {
    const { result } = hook(() => useExportApplicationsCsv())
    let out: unknown
    await act(async () => { out = await result.current.mutateAsync({ status: 'Submitted' } as never) })
    expect(filingApi.exportApplicationsCsv).toHaveBeenCalledWith({ status: 'Submitted' })
    expect(out).toEqual({ blob: expect.any(Blob), filename: 'a.csv' })
  })
})

describe('Vetting hooks (useVetting.ts)', () => {
  it('useVettingQueue asks for the right page and filters', async () => {
    hook(() => useVettingQueue(1, 10, { studentName: 'x' }))
    await waitFor(() => expect(vettingApi.getVettingQueue).toHaveBeenCalledWith(1, 10, { studentName: 'x' }))
  })
  it('the Waiting List and Rejections only load when their tab is open', async () => {
    hook(() => useVettingWaitingList(1, 10, {}, false))
    hook(() => useVettingRejections(1, 10, {}, false))
    await settle()
    expect(vettingApi.getVettingWaitingList).not.toHaveBeenCalled()
    expect(vettingApi.getVettingRejections).not.toHaveBeenCalled()
    hook(() => useVettingWaitingList(1, 10, {}, true))
    hook(() => useVettingRejections(1, 10, {}, true))
    await waitFor(() => expect(vettingApi.getVettingWaitingList).toHaveBeenCalled())
    await waitFor(() => expect(vettingApi.getVettingRejections).toHaveBeenCalled())
  })
  it('useVettingApplicationDetail loads only once the pop-up is open', async () => {
    hook(() => useVettingApplicationDetail('a1', false))
    await settle()
    expect(vettingApi.getVettingApplicationDetail).not.toHaveBeenCalled()
    hook(() => useVettingApplicationDetail('a1', true))
    await waitFor(() => expect(vettingApi.getVettingApplicationDetail).toHaveBeenCalledWith('a1'))
  })
  it('approving or rejecting refreshes the queue, Waiting List, Rejections and that application', async () => {
    const { result } = hook(() => useVetApplication())
    await runMutation(result, { applicationGuid: 'a1', input: { action: 2 } })
    expect(invalidated).toEqual(expect.arrayContaining([['vetting-queue'], ['vetting-waiting'], ['vetting-rejections'], ['vetting-detail', 'a1']]))
  })
  it('putting on hold refreshes the queue, Waiting List and that application', async () => {
    const { result } = hook(() => useWaitApplication())
    await runMutation(result, { applicationGuid: 'a1', remarks: null })
    expect(vettingApi.waitApplication).toHaveBeenCalledWith('a1', null)
    expect(invalidated).toEqual(expect.arrayContaining([['vetting-queue'], ['vetting-waiting'], ['vetting-detail', 'a1']]))
    expect(invalidated).not.toContainEqual(['vetting-rejections'])
  })
  it('reverting refreshes Rejections, the queue and that application', async () => {
    const { result } = hook(() => useRevertApplicationRejection())
    await runMutation(result, 'a1')
    expect(invalidated).toEqual(expect.arrayContaining([['vetting-rejections'], ['vetting-queue'], ['vetting-detail', 'a1']]))
  })
})

describe('Registrar hooks (useRegistrarDesk.ts)', () => {
  it('useRegistrarDeskApplications asks for the right page and filters, only when enabled', async () => {
    hook(() => useRegistrarDeskApplications(1, 10, {}, false))
    await settle()
    expect(registrarApi.getRegistrarDeskApplications).not.toHaveBeenCalled()
    hook(() => useRegistrarDeskApplications(1, 10, { intakeGuid: 'in1' }))
    await waitFor(() => expect(registrarApi.getRegistrarDeskApplications).toHaveBeenCalledWith(1, 10, { intakeGuid: 'in1' }))
  })
  it('useRegistrationDetail loads only once the pop-up is open', async () => {
    hook(() => useRegistrationDetail('a1', false))
    await settle()
    expect(registrarApi.getRegistrationDetail).not.toHaveBeenCalled()
    hook(() => useRegistrationDetail('a1', true))
    await waitFor(() => expect(registrarApi.getRegistrationDetail).toHaveBeenCalledWith('a1'))
  })
  it('registering refreshes the list, the counts and that registration', async () => {
    const { result } = hook(() => useRegisterStudent())
    await runMutation(result, { applicationGuid: 'a1', input: {} })
    expect(invalidated).toEqual(expect.arrayContaining([['registrar-desk-queue'], ['registrar-desk-counts'], ['registrar-desk-detail', 'a1']]))
  })
  it('useRegistrarDeskCounts asks once for everyone showing the counts', async () => {
    hook(() => useRegistrarDeskCounts())
    hook(() => useRegistrarDeskCounts())
    await waitFor(() => expect(registrarApi.getRegistrarDeskCounts).toHaveBeenCalledTimes(1))
  })
  it('useRegistrationTypes asks once and keeps the result', async () => {
    const first = hook(() => useRegistrationTypes())
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
    const second = hook(() => useRegistrationTypes())
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true))
    expect(regTypeApi.getRegistrationTypes).toHaveBeenCalledTimes(1)
  })
  it('sending the provisional letter refreshes the registration details', async () => {
    const { result } = hook(() => useSendProvisionalLetter())
    await runMutation(result, { applicationGuid: 'a1', entryType: 1 })
    expect(invalidated).toContainEqual(['registrar-desk-detail'])
  })
})

describe('Paid Students hook (usePaidStudents.ts)', () => {
  it('asks with every filter', async () => {
    const f = { intakeGuid: 'in1', paymentKind: 'Paid' as const, page: 1, pageSize: 10 }
    hook(() => usePaidStudents(f))
    await waitFor(() => expect(paidApi.getPaidStudents).toHaveBeenCalledWith(f))
  })
})

describe('Paid Students paging', () => {
  it('keeps the previous page on screen while the next loads', async () => {
    let release: (v: unknown) => void = () => {}
    vi.mocked(paidApi.getPaidStudents)
      .mockResolvedValueOnce({ items: [{ applicationPaymentGuid: 'p1' }], totalCount: 11 } as never)
      .mockReturnValueOnce(new Promise(r => { release = r }) as never)
    const { result, rerender } = renderHook(({ page }) => usePaidStudents({ intakeGuid: 'in1', paymentKind: 'Paid', page, pageSize: 10 }), { wrapper: wrapper(), initialProps: { page: 1 } })
    await waitFor(() => expect(result.current.data?.items).toHaveLength(1))
    rerender({ page: 2 })
    expect(result.current.data?.items).toEqual([{ applicationPaymentGuid: 'p1' }])
    expect(result.current.isPlaceholderData).toBe(true)
    await act(async () => { release({ items: [], totalCount: 11 }) })
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false))
  })
})
