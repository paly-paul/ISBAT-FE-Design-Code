// Student Lifecycle & Transfer Hooks:
// useBatchTransfer, useProgramTransfer, useFeeTransfer, useDropoutRejoin,
// usePassoutConfirmation, useStudentTermination, useTerminationReasons.
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeQueryClient, withQueryClient } from '../../helpers/ui'

vi.mock('@/lib/api/student/batchTransfer', async o => ({
  ...(await o<typeof import('@/lib/api/student/batchTransfer')>()),
  getBatchTransferDetail: vi.fn(async () => ({ studentGuid: 's1' })),
  getEligibleBatches: vi.fn(async () => []),
  getBatchTransferHistory: vi.fn(async () => []),
  postBatchTransfer: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/student/programTransfer', async o => ({
  ...(await o<typeof import('@/lib/api/student/programTransfer')>()),
  getProgramTransferDetail: vi.fn(async () => ({ studentGuid: 's1' })),
  getProgramTransferBatches: vi.fn(async () => []),
  getProgramTransferFeeStructures: vi.fn(async () => []),
  getProgramTransferHistory: vi.fn(async () => []),
  postProgramTransfer: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/student/feeTransfer', async o => ({
  ...(await o<typeof import('@/lib/api/student/feeTransfer')>()),
  getFeeTransferContext: vi.fn(async () => ({ studentGuid: 's1' })),
  getFeeTransferHistory: vi.fn(async () => []),
  executeFeeTransfer: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/student/dropoutRejoin', async o => ({
  ...(await o<typeof import('@/lib/api/student/dropoutRejoin')>()),
  getDropoutStudents: vi.fn(async () => ({ items: [], totalCount: 0 })),
  getRejoinCandidate: vi.fn(async () => ({ studentGuid: 's1' })),
  getRejoinBatches: vi.fn(async () => []),
  rejoinStudent: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/student/passoutConfirmation', async o => ({
  ...(await o<typeof import('@/lib/api/student/passoutConfirmation')>()),
  getPassoutCandidates: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })),
  getPassoutCandidateDetail: vi.fn(async () => ({ studentGuid: 's1' })),
  confirmPassout: vi.fn(async () => ({})),
}))
vi.mock('@/lib/api/student/studentTermination', async o => ({
  ...(await o<typeof import('@/lib/api/student/studentTermination')>()),
  terminateStudent: vi.fn(async () => true),
}))
vi.mock('@/lib/api/student/terminationReason', async o => ({
  ...(await o<typeof import('@/lib/api/student/terminationReason')>()),
  getTerminationReasons: vi.fn(async () => ({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })),
  getTerminationReasonsDropdown: vi.fn(async () => []),
  getTerminationReasonByGuid: vi.fn(async () => ({ terminationReasonGuid: 'tr1', reasonName: 'Other' })),
  createTerminationReason: vi.fn(async () => ({})),
  updateTerminationReason: vi.fn(async () => ({})),
  deleteTerminationReason: vi.fn(async () => true),
}))

import * as btApi from '@/lib/api/student/batchTransfer'
import * as rejoinApi from '@/lib/api/student/dropoutRejoin'
import * as ftApi from '@/lib/api/student/feeTransfer'
import * as passoutApi from '@/lib/api/student/passoutConfirmation'
import * as ptApi from '@/lib/api/student/programTransfer'
import * as trApi from '@/lib/api/student/terminationReason'
import { useBatchTransferDetail, useBatchTransferHistory, useEligibleBatches, useExecuteBatchTransfer } from '@/hooks/student/useBatchTransfer'
import { useDropoutStudents, useRejoinBatches, useRejoinCandidate, useRejoinStudent } from '@/hooks/student/useDropoutRejoin'
import { useExecuteFeeTransfer, useFeeTransferContext, useFeeTransferHistory } from '@/hooks/student/useFeeTransfer'
import { useConfirmPassout, usePassoutCandidateDetail, usePassoutCandidates } from '@/hooks/student/usePassoutConfirmation'
import { usePostProgramTransfer, useProgramTransferBatches, useProgramTransferDetail, useProgramTransferFeeStructures, useProgramTransferHistory } from '@/hooks/student/useProgramTransfer'
import { useTerminateStudent } from '@/hooks/student/useStudentTermination'
import { useCreateTerminationReason, useDeleteTerminationReason, useTerminationReason, useTerminationReasons, useTerminationReasonsDropdown, useUpdateTerminationReason } from '@/hooks/student/useTerminationReasons'

let client: ReturnType<typeof makeQueryClient>
let invalidated: unknown[][]
let removed: unknown[][]

beforeEach(() => {
  vi.clearAllMocks()
  client = makeQueryClient()
  invalidated = []
  removed = []
  vi.spyOn(client, 'invalidateQueries').mockImplementation(async (f?: { queryKey?: readonly unknown[] }) => {
    invalidated.push([...(f?.queryKey ?? [])])
  })
  vi.spyOn(client, 'removeQueries').mockImplementation((f?: { queryKey?: readonly unknown[] }) => {
    removed.push([...(f?.queryKey ?? [])])
  })
})

const wrapper = () => withQueryClient(client)
const hook = <T,>(fn: () => T) => renderHook(fn, { wrapper: wrapper() })
const settle = () => act(() => new Promise(r => setTimeout(r, 0)))

describe('transfer hooks (batch, programme, fee)', () => {
  it('guards transfer queries until required GUIDs exist and invalidates exact caches on execute', async () => {
    hook(() => useBatchTransferDetail('s1', { studentRegNo: '1', studentName: 'A' }, false))
    hook(() => useProgramTransferBatches('p1', null))
    hook(() => useFeeTransferContext(null, true))
    await settle()
    expect(btApi.getBatchTransferDetail).not.toHaveBeenCalled()
    expect(ptApi.getProgramTransferBatches).not.toHaveBeenCalled()
    expect(ftApi.getFeeTransferContext).not.toHaveBeenCalled()

    hook(() => useBatchTransferDetail('s1', { studentRegNo: '1', studentName: 'A' }, true))
    hook(() => useEligibleBatches('s1', true))
    hook(() => useBatchTransferHistory('s1', true))
    hook(() => useProgramTransferDetail('s1'))
    hook(() => useProgramTransferBatches('p1', 'sem1'))
    hook(() => useProgramTransferFeeStructures('p1'))
    hook(() => useProgramTransferHistory('s1'))
    hook(() => useFeeTransferContext('s1', true))
    hook(() => useFeeTransferHistory('s1', true))

    await waitFor(() => {
      expect(btApi.getBatchTransferDetail).toHaveBeenCalled()
      expect(ptApi.getProgramTransferBatches).toHaveBeenCalledWith('p1', 'sem1')
      expect(ftApi.getFeeTransferContext).toHaveBeenCalledWith('s1')
    })

    const btMut = hook(() => useExecuteBatchTransfer())
    await act(async () => { await btMut.result.current.mutateAsync({ studentGuid: 's1', input: { newBatchGuid: 'b2', remarks: 'ok' } }) })
    expect(invalidated).toEqual(expect.arrayContaining([
      ['batch-transfer', 'detail', 's1'],
      ['batch-transfer', 'eligible-batches', 's1'],
      ['batch-transfer', 'history', 's1'],
    ]))

    invalidated.length = 0
    const ptMut = hook(() => usePostProgramTransfer())
    await act(async () => { await ptMut.result.current.mutateAsync({ studentGuid: 's1', input: { newProgramGuid: 'p2', newSemesterGuid: 'sem2', newBatchGuid: 'b2', newFeeGuid: 'f2' } }) })
    expect(invalidated).toEqual(expect.arrayContaining([['program-transfer-history', 's1'], ['program-transfer-detail', 's1']]))

    invalidated.length = 0
    const ftMut = hook(() => useExecuteFeeTransfer())
    await act(async () => { await ftMut.result.current.mutateAsync({ studentGuid: 's1', payload: { newFeeGuid: 'f2', changeAllSemesters: false, remarks: 'Change' } }) })
    expect(invalidated).toEqual(expect.arrayContaining([['fee-transfer-history', 's1'], ['fee-transfer-context', 's1']]))
  })
})

describe('dropout rejoin & passout confirmation hooks', () => {
  it('keeps the dropout rows until the next page arrives', async () => {
    const page1 = { items: [{ studentGuid: 'd1' }], totalCount: 11 }
    let finish = (_: unknown) => {}
    vi.mocked(rejoinApi.getDropoutStudents).mockResolvedValueOnce(page1 as never)
      .mockImplementationOnce(() => new Promise(r => { finish = r as typeof finish }))
    const view = renderHook(({ page }) => useDropoutStudents({ page, pageSize: 10 }, true), { initialProps: { page: 1 }, wrapper: withQueryClient(client) })
    await waitFor(() => expect(view.result.current.data).toEqual(page1))
    view.rerender({ page: 2 })
    expect(view.result.current).toMatchObject({ data: page1, isPlaceholderData: true })
    await act(async () => finish({ items: [], totalCount: 11 }))
    await waitFor(() => expect(view.result.current.data).toEqual({ items: [], totalCount: 11 }))
  })

  it('enforces cascading guards and removes stale candidate detail after rejoin/confirm', async () => {
    hook(() => useDropoutStudents({ page: 1, pageSize: 10 }, false))
    hook(() => useRejoinCandidate('s1', false))
    hook(() => useRejoinBatches('s1', 'sem1', null, true))
    hook(() => usePassoutCandidateDetail(null, true))
    await settle()
    expect(rejoinApi.getDropoutStudents).not.toHaveBeenCalled()
    expect(rejoinApi.getRejoinBatches).not.toHaveBeenCalled()
    expect(passoutApi.getPassoutCandidateDetail).not.toHaveBeenCalled()

    hook(() => useDropoutStudents({ page: 1, pageSize: 10, searchTerm: 'Grace' }, true))
    hook(() => useRejoinCandidate('s1', true))
    hook(() => useRejoinBatches('s1', 'sem1', 'bt1', true))
    hook(() => usePassoutCandidates(1, 10, { programGroup: 'PCSE' }))
    hook(() => usePassoutCandidateDetail('s2', true))
    await waitFor(() => {
      expect(rejoinApi.getRejoinBatches).toHaveBeenCalledWith('s1', 'sem1', 'bt1')
      expect(passoutApi.getPassoutCandidates).toHaveBeenCalledWith(1, 10, { programGroup: 'PCSE' })
    })

    const rejoinMut = hook(() => useRejoinStudent())
    await act(async () => { await rejoinMut.result.current.mutateAsync({ studentGuid: 's1', payload: { newSemesterGuid: 'sem1', newBatchGuid: 'b1', newFeeGuid: 'f1' } }) })
    expect(invalidated).toContainEqual(['dropout-students'])
    expect(removed).toContainEqual(['rejoin-candidate', 's1'])

    invalidated.length = 0
    removed.length = 0
    const passoutMut = hook(() => useConfirmPassout())
    await act(async () => { await passoutMut.result.current.mutateAsync({ studentGuid: 's2', payload: { remarks: 'Done' } }) })
    expect(invalidated).toContainEqual(['passout-candidates'])
    expect(removed).toContainEqual(['passout-candidate-detail', 's2'])
  })
})

describe('termination & termination reason hooks', () => {
  it('invalidates cross-module finance caches on terminate and termination-reasons cache on CRUD', async () => {
    const term = hook(() => useTerminateStudent())
    await act(async () => { await term.result.current.mutateAsync({ studentGuid: 's1', input: { terminationReasonGuid: 'tr1', remarks: null } }) })
    expect(invalidated).toEqual(expect.arrayContaining([
      ['student-detail', 's1'],
      ['refund-search'],
      ['payment-console'],
    ]))

    invalidated.length = 0
    hook(() => useTerminationReason('tr1', false))
    await settle()
    expect(trApi.getTerminationReasonByGuid).not.toHaveBeenCalled()

    hook(() => useTerminationReasons(1, 10, 'fake'))
    hook(() => useTerminationReasonsDropdown('fake', true))
    hook(() => useTerminationReason('tr1', true))
    await waitFor(() => expect(trApi.getTerminationReasonByGuid).toHaveBeenCalledWith('tr1'))

    const createMut = hook(() => useCreateTerminationReason())
    await act(async () => { await createMut.result.current.mutateAsync({ reasonName: 'Other' }) })
    const updMut = hook(() => useUpdateTerminationReason())
    await act(async () => { await updMut.result.current.mutateAsync({ guid: 'tr1', input: { reasonName: 'Other 2' } }) })
    const delMut = hook(() => useDeleteTerminationReason())
    await act(async () => { await delMut.result.current.mutateAsync('tr1') })
    expect(invalidated.filter(k => k[0] === 'termination-reasons')).toHaveLength(3)
  })
})
