// Student Requests, Approvals, Discounts, Specialization & Support Hooks:
// useLearningMode, useRefugee, useSponsor, useStudentDiscount,
// useSpecialization, useServiceCategories, useServiceTickets, useExamGrievances.
import { QueryClient } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/student/learningMode', async o => ({
  ...(await o<typeof import('@/lib/api/student/learningMode')>()),
  getLearningModeOptions: vi.fn(async () => []),
  getStudentLearningModeDetail: vi.fn(async () => ({ studentGuid: 's1' })),
  getPendingLearningModeApprovals: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })),
  getLearningModeReport: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })),
  applyLearningModeChange: vi.fn(async () => ({ studentGuid: 's1', learningModeChangeStatus: 1 })),
  approveLearningModeChange: vi.fn(async () => ({ studentGuid: 's1', learningModeChangeStatus: 2 })),
}))
vi.mock('@/lib/api/student/refugee', async o => ({
  ...(await o<typeof import('@/lib/api/student/refugee')>()),
  getStudentRefugeeDetails: vi.fn(async () => null),
  getEligibleStudents: vi.fn(async () => []),
  getRefugeeStudents: vi.fn(async () => []),
  getPendingRefugeeApprovals: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })),
  assignRefugeeStatus: vi.fn(async () => ({ studentGuid: 's1' })),
  updateRefugeeStatus: vi.fn(async () => ({ studentGuid: 's1' })),
  removeRefugeeStatus: vi.fn(async () => undefined),
  approveRefugeeStatus: vi.fn(async () => ({ studentGuid: 's1' })),
}))
vi.mock('@/lib/api/student/sponsor', async o => ({
  ...(await o<typeof import('@/lib/api/student/sponsor')>()),
  getSponsorCategoriesDropdown: vi.fn(async () => []),
  getSponsorDetails: vi.fn(async () => null),
  createSponsorCategory: vi.fn(async () => ({})),
  updateSponsorCategory: vi.fn(async () => ({})),
  deleteSponsorCategory: vi.fn(async () => undefined),
  assignSponsorCategory: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/student/studentDiscount', async o => ({
  ...(await o<typeof import('@/lib/api/student/studentDiscount')>()),
  getStudentDiscount: vi.fn(async () => null),
  assignStudentDiscount: vi.fn(async () => ({})),
  updateStudentDiscount: vi.fn(async () => ({})),
  cancelStudentDiscount: vi.fn(async () => ({})),
  getActiveAssignmentCount: vi.fn(async () => 0),
}))
vi.mock('@/lib/api/student/specialization', async o => ({
  ...(await o<typeof import('@/lib/api/student/specialization')>()),
  getSpecializationBatchesByIntake: vi.fn(async () => []),
  getSpecializationBatchContext: vi.fn(async () => ({ batchGuid: 'b1', streams: [] })),
  getSpecializationStudentsInBatch: vi.fn(async () => []),
  assignSpecialization: vi.fn(async () => true),
}))
vi.mock('@/lib/api/student/serviceCategories', async o => ({
  ...(await o<typeof import('@/lib/api/student/serviceCategories')>()),
  getServiceCategoryDropdown: vi.fn(async () => []),
  createServiceCategory: vi.fn(async () => ({})),
  updateServiceCategory: vi.fn(async () => ({})),
  deleteServiceCategory: vi.fn(async () => undefined),
}))
vi.mock('@/lib/api/student/serviceTickets', async o => ({
  ...(await o<typeof import('@/lib/api/student/serviceTickets')>()),
  getTicketStatuses: vi.fn(async () => []),
  getServiceTicketQueue: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })),
  getServiceTicket: vi.fn(async () => ({ ticketGuid: 't1' })),
  updateServiceTicket: vi.fn(async () => ({ ticketGuid: 't1' })),
}))
vi.mock('@/lib/api/student/examGrievances', async o => ({
  ...(await o<typeof import('@/lib/api/student/examGrievances')>()),
  getGrievanceStatuses: vi.fn(async () => []),
  getExamGrievances: vi.fn(async () => ({ summary: { active: 0, open: 0, inProgress: 0, pending: 0, closed: 0, all: 0 }, grievances: { items: [], totalCount: 0, pageNumber: 1, pageSize: 10 } })),
  getExamGrievance: vi.fn(async () => ({ grievanceGuid: 'g1' })),
  updateExamGrievanceStatus: vi.fn(async () => ({})),
}))

import * as grievanceApi from '@/lib/api/student/examGrievances'
import * as lmApi from '@/lib/api/student/learningMode'
import * as refugeeApi from '@/lib/api/student/refugee'
import * as spApi from '@/lib/api/student/specialization'
import * as sponsorApi from '@/lib/api/student/sponsor'
import * as discountApi from '@/lib/api/student/studentDiscount'
import * as ticketApi from '@/lib/api/student/serviceTickets'
import { EXAM_GRIEVANCE_KEYS, useExamGrievance, useExamGrievances, useExamGrievancesMulti, useUpdateGrievanceStatus } from '@/hooks/student/useExamGrievances'
import { useApplyLearningModeChange, useApproveLearningModeChange, useLearningModeApprovalDetail, useLearningModeReport, usePendingLearningModeApprovals, useStudentLearningModeDetail } from '@/hooks/student/useLearningMode'
import { useApproveRefugeeStatus, useAssignRefugeeStatus, useEligibleRefugeeStudents, usePendingRefugeeApprovals, useRefugeeApprovalDetails, useRefugeeStudents, useRemoveRefugeeStatus, useStudentRefugeeDetails, useUpdateRefugeeStatus } from '@/hooks/student/useRefugee'
import { useCreateServiceCategory, useServiceCategoryDropdown } from '@/hooks/student/useServiceCategories'
import { SERVICE_TICKET_KEYS, useServiceTicket, useServiceTicketQueue, useUpdateServiceTicket } from '@/hooks/student/useServiceTickets'
import { useAssignSpecialization, useSpecializationBatchContext, useSpecializationBatchesByIntake, useSpecializationStudentsInBatch } from '@/hooks/student/useSpecialization'
import { useAssignSponsorCategory, useSponsorCategoriesDropdown, useSponsorDetails } from '@/hooks/student/useSponsor'
import { useActiveAssignmentCount, useAssignStudentDiscount, useCancelStudentDiscount, useStudentDiscount, useUpdateStudentDiscount } from '@/hooks/student/useStudentDiscount'

let client: ReturnType<typeof makeQueryClient>
let invalidated: unknown[][]
let setDataCalls: Array<[unknown[], unknown]>

beforeEach(() => {
  vi.clearAllMocks()
  client = makeQueryClient()
  invalidated = []
  setDataCalls = []
  vi.spyOn(client, 'invalidateQueries').mockImplementation(async (f?: { queryKey?: readonly unknown[] }) => {
    invalidated.push([...(f?.queryKey ?? [])])
  })
  const origSet = client.setQueryData.bind(client)
  vi.spyOn(client, 'setQueryData').mockImplementation((key, updater) => {
    setDataCalls.push([[...(key as readonly unknown[])], updater])
    return origSet(key, updater)
  })
})

const wrapper = () => withQueryClient(client)
const hook = <T,>(fn: () => T) => renderHook(fn, { wrapper: wrapper() })
const settle = () => act(() => new Promise(r => setTimeout(r, 0)))

describe('Learning Mode & Refugee hooks', () => {
  it('calls approval-view when requested, runs the report only once filters are given (campus optional), and seeds detail cache + invalidates pending/report on apply/approve', async () => {
    hook(() => useStudentLearningModeDetail(null))
    hook(() => useLearningModeReport(null, 1, 10))
    await settle()
    expect(lmApi.getStudentLearningModeDetail).not.toHaveBeenCalled()
    expect(lmApi.getLearningModeReport).not.toHaveBeenCalled()

    hook(() => useLearningModeApprovalDetail('s1'))
    hook(() => usePendingLearningModeApprovals('011', 1, 20))
    hook(() => useLearningModeReport({ campusGuid: 'c1' }, 1, 20))
    hook(() => useLearningModeReport({ campusGuid: null }, 1, 20))
    await waitFor(() => {
      expect(lmApi.getStudentLearningModeDetail).toHaveBeenCalledWith('s1', true)
      expect(lmApi.getPendingLearningModeApprovals).toHaveBeenCalledWith('011', 1, 20)
      expect(lmApi.getLearningModeReport).toHaveBeenCalledWith({ campusGuid: 'c1' }, 1, 20)
      expect(lmApi.getLearningModeReport).toHaveBeenCalledWith({ campusGuid: null }, 1, 20)
    })

    const apply = hook(() => useApplyLearningModeChange())
    await act(async () => {
      await apply.result.current.mutateAsync({ studentGuid: 's1', input: { requestedLearningMode: 2, document: new File(['x'], 'f.pdf') } })
    })
    expect(setDataCalls.some(([k]) => JSON.stringify(k) === JSON.stringify(['learning-mode', 'detail', 's1']))).toBe(true)
    expect(invalidated).toEqual(expect.arrayContaining([
      ['learning-mode', 'detail', 's1'],
      ['learning-mode', 'report'],
      ['learning-mode', 'pending'],
    ]))

    invalidated.length = 0
    const approve = hook(() => useApproveLearningModeChange())
    await act(async () => { await approve.result.current.mutateAsync('s1') })
    expect(invalidated).toEqual(expect.arrayContaining([['learning-mode', 'detail', 's1'], ['learning-mode', 'report'], ['learning-mode', 'pending']]))
  })

  it('loads an approval request again each time it is opened, even while an earlier copy is kept', async () => {
    for (const [open, load] of [
      [() => useRefugeeApprovalDetails('s1', true), refugeeApi.getStudentRefugeeDetails],
      [() => useLearningModeApprovalDetail('s1'), lmApi.getStudentLearningModeDetail],
    ] as const) {
      // The app's own defaults: kept until something asks for it again.
      const appClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
      const first = renderHook(open as () => unknown, { wrapper: withQueryClient(appClient) })
      await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
      await settle()
      first.unmount()
      renderHook(open as () => unknown, { wrapper: withQueryClient(appClient) })
      await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    }
  })

  it.each([
    ['learning mode', usePendingLearningModeApprovals, lmApi.getPendingLearningModeApprovals],
    ['refugee', usePendingRefugeeApprovals, refugeeApi.getPendingRefugeeApprovals],
  ] as const)('keeps the %s approval rows until the next page arrives', async (_name, useList, load) => {
    const page1 = { items: [{ studentGuid: 's1' }], totalCount: 11, pageNumber: 1, pageSize: 10 }
    vi.mocked(load).mockResolvedValueOnce(page1 as never).mockReturnValueOnce(new Promise<never>(() => {}))
    const view = renderHook(({ page }) => useList('', page, 10), { initialProps: { page: 1 }, wrapper: wrapper() })
    await waitFor(() => expect(view.result.current.data).toEqual(page1))
    view.rerender({ page: 2 })
    expect(load).toHaveBeenLastCalledWith('', 2, 10)
    expect(view.result.current).toMatchObject({ data: page1, isPlaceholderData: true })
  })

  it('refugee hooks gate on enabled/guid, distinguish assign/remove vs update/approve invalidations', async () => {
    hook(() => useStudentRefugeeDetails('s1', false))
    hook(() => useEligibleRefugeeStudents(false))
    hook(() => useRefugeeStudents(false))
    await settle()
    expect(refugeeApi.getStudentRefugeeDetails).not.toHaveBeenCalled()
    expect(refugeeApi.getEligibleStudents).not.toHaveBeenCalled()

    hook(() => useRefugeeApprovalDetails('s1', true))
    await waitFor(() => expect(refugeeApi.getStudentRefugeeDetails).toHaveBeenCalledWith('s1', true))

    const payload = { studentGuid: 's1', countryGuid: 'cg1', refugeeId: 'R1', remarks: 'ok', document: new File(['x'], 'd.pdf') }
    const assign = hook(() => useAssignRefugeeStatus())
    await act(async () => { await assign.result.current.mutateAsync(payload) })
    expect(invalidated).toEqual(expect.arrayContaining([['refugee-details', 's1'], ['refugee-eligible-students'], ['refugee-students'], ['refugee-pending-approvals']]))

    invalidated.length = 0
    const update = hook(() => useUpdateRefugeeStatus())
    await act(async () => { await update.result.current.mutateAsync(payload) })
    expect(invalidated).not.toContainEqual(['refugee-eligible-students'])
    expect(invalidated).toEqual(expect.arrayContaining([['refugee-details', 's1'], ['refugee-students'], ['refugee-pending-approvals']]))

    invalidated.length = 0
    const approve = hook(() => useApproveRefugeeStatus())
    await act(async () => { await approve.result.current.mutateAsync('s1') })
    expect(invalidated).not.toContainEqual(['refugee-eligible-students'])

    invalidated.length = 0
    const remove = hook(() => useRemoveRefugeeStatus())
    await act(async () => { await remove.result.current.mutateAsync('s1') })
    expect(invalidated).toContainEqual(['refugee-eligible-students'])
  })
})

describe('Sponsor, Discount, Specialization, Service Tickets & Exam Grievances hooks', () => {
  it('handles sponsor, discount, and specialization query gating + invalidations', async () => {
    hook(() => useSponsorCategoriesDropdown(false))
    hook(() => useSponsorDetails('s1', false))
    hook(() => useStudentDiscount('s1', false))
    hook(() => useActiveAssignmentCount(null, true))
    hook(() => useSpecializationBatchesByIntake(null))
    hook(() => useSpecializationBatchContext(null))
    hook(() => useSpecializationStudentsInBatch(null))
    await settle()
    expect(sponsorApi.getSponsorDetails).not.toHaveBeenCalled()
    expect(discountApi.getStudentDiscount).not.toHaveBeenCalled()
    expect(spApi.getSpecializationBatchesByIntake).not.toHaveBeenCalled()

    const assignSp = hook(() => useAssignSponsorCategory())
    await act(async () => { await assignSp.result.current.mutateAsync({ studentGuid: 's1', sponsorCategoryGuid: 'cat1' }) })
    expect(invalidated).toContainEqual(['sponsor-details', 's1'])

    invalidated.length = 0
    const assignDisc = hook(() => useAssignStudentDiscount())
    const updDisc = hook(() => useUpdateStudentDiscount())
    const cancelDisc = hook(() => useCancelStudentDiscount())
    await act(async () => {
      await assignDisc.result.current.mutateAsync({ studentGuid: 's1', payload: { discountGuid: 'd1', effectiveFromSemesterGuid: 'sem1' } })
      await updDisc.result.current.mutateAsync({ studentGuid: 's1', payload: { amtPer: 20 } })
      await cancelDisc.result.current.mutateAsync({ studentGuid: 's1', includeCurrentSemester: true })
    })
    expect(invalidated.filter(k => JSON.stringify(k) === JSON.stringify(['student-discount', 's1']))).toHaveLength(3)

    invalidated.length = 0
    const assignSpec = hook(() => useAssignSpecialization())
    await act(async () => { await assignSpec.result.current.mutateAsync({ batchGuid: 'b1', streamGuid: 'st1', studentGuids: ['s1'] }) })
    expect(invalidated).toContainEqual(['specialization-students', 'b1'])
  })

  it('uses onSettled invalidation even after 404/rejection on service tickets and exam grievances, and merges multi-status grievances', async () => {
    hook(() => useServiceCategoryDropdown())
    hook(() => useServiceTicketQueue({ page: 1, pageSize: 10 }))
    hook(() => useServiceTicket(null))
    hook(() => useExamGrievances({ intakeGuid: '', status: 'Active' }))
    hook(() => useExamGrievance(null))
    await settle()
    expect(ticketApi.getServiceTicket).not.toHaveBeenCalled()
    expect(grievanceApi.getExamGrievances).not.toHaveBeenCalled()
    expect(grievanceApi.getExamGrievance).not.toHaveBeenCalled()

    vi.mocked(ticketApi.updateServiceTicket).mockRejectedValueOnce(new Error('404'))
    const tMut = hook(() => useUpdateServiceTicket())
    await act(async () => {
      await tMut.result.current.mutateAsync({ ticketGuid: 't1', payload: { serviceCategoryGuid: 'sc1', status: 'Open', responseText: 'x' } }).catch(() => {})
    })
    expect(invalidated).toContainEqual([...SERVICE_TICKET_KEYS.all])

    invalidated.length = 0
    vi.mocked(grievanceApi.updateExamGrievanceStatus).mockRejectedValueOnce(new Error('404'))
    const gMut = hook(() => useUpdateGrievanceStatus())
    await act(async () => {
      await gMut.result.current.mutateAsync({ grievanceGuid: 'g1', payload: { status: 2, response: 'Done' } }).catch(() => {})
    })
    expect(invalidated).toContainEqual([...EXAM_GRIEVANCE_KEYS.all])

    vi.mocked(grievanceApi.getExamGrievances)
      .mockResolvedValueOnce({
        summary: { active: 2, open: 1, inProgress: 1, pending: 0, closed: 0, all: 2 },
        grievances: { items: [{ grievanceGuid: 'g-paid', receiptNumber: '101', grievanceDate: '2026-01-01' }] as never, totalCount: 1, pageNumber: 1, pageSize: 50 },
      })
      .mockResolvedValueOnce({
        summary: { active: 2, open: 1, inProgress: 1, pending: 0, closed: 0, all: 2 },
        grievances: { items: [{ grievanceGuid: 'g-unpaid', receiptNumber: null, grievanceDate: '2026-02-01' }] as never, totalCount: 1, pageNumber: 1, pageSize: 50 },
      })

    const multi = hook(() => useExamGrievancesMulti(['Open', 'InProgress'], { intakeGuid: 'in1' }, 1, 10, true))
    await waitFor(() => expect(multi.result.current.isLoading).toBe(false))
    expect(multi.result.current.items.map(g => g.grievanceGuid)).toEqual(['g-unpaid', 'g-paid'])
    expect(multi.result.current.summary?.active).toBe(2)

    const createCat = hook(() => useCreateServiceCategory())
    await act(async () => { await createCat.result.current.mutateAsync({ categoryName: 'Library' }) })
    expect(invalidated).toContainEqual(['service-categories'])
  })
})
