// Lifecycle & Transfers APIs: batchTransfer, programTransfer, feeTransfer,
// dropoutRejoin, passoutConfirmation, studentTermination, terminationReason.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
}))

import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api/client'
import { getBatchTransferDetail, getBatchTransferHistory, getEligibleBatches, postBatchTransfer } from '@/lib/api/student/batchTransfer'
import { getDropoutStudents, getRejoinBatches, getRejoinCandidate, rejoinStudent } from '@/lib/api/student/dropoutRejoin'
import { executeFeeTransfer, getFeeTransferContext, getFeeTransferHistory } from '@/lib/api/student/feeTransfer'
import { confirmPassout, getPassoutCandidateDetail, getPassoutCandidates } from '@/lib/api/student/passoutConfirmation'
import { getProgramTransferBatches, getProgramTransferDetail, getProgramTransferFeeStructures, getProgramTransferHistory, postProgramTransfer } from '@/lib/api/student/programTransfer'
import { terminateStudent } from '@/lib/api/student/studentTermination'
import { createTerminationReason, deleteTerminationReason, getTerminationReasonByGuid, getTerminationReasons, getTerminationReasonsDropdown, updateTerminationReason } from '@/lib/api/student/terminationReason'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)
const put = vi.mocked(apiPut)
const del = vi.mocked(apiDelete)

beforeEach(() => {
  for (const m of [get, post, put, del]) m.mockReset()
})

describe('batchTransfer.ts', () => {
  it('reads detail, eligible batches, history and posts transfer payload', async () => {
    get.mockResolvedValueOnce({ studentGuid: 's1' }).mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await getBatchTransferDetail('s1', { studentRegNo: '011', studentName: 'Aisha' })
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/students/s1/batch-transfer/detail')
    await expect(getEligibleBatches('s1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/s1/batch-transfer/eligible-batches')
    await expect(getBatchTransferHistory('s1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/students/s1/batch-transfer/history')

    post.mockResolvedValueOnce({ transferCode: 'BT/1' })
    await postBatchTransfer('s1', { newBatchGuid: 'b2', remarks: 'Shift to evening' })
    expect(post).toHaveBeenCalledWith('/api/v1/students/s1/batch-transfer', { newBatchGuid: 'b2', remarks: 'Shift to evening' })
  })
})

describe('programTransfer.ts', () => {
  it('calls detail, filtered batches/fee-structures, history, and posts programme transfer', async () => {
    get.mockResolvedValueOnce({ studentGuid: 's1' }).mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await getProgramTransferDetail('s1')
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/students/s1/program-transfer/detail')
    await expect(getProgramTransferBatches('p1', 'sem1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/program-transfer/batches?programGuid=p1&semesterGuid=sem1')
    await expect(getProgramTransferFeeStructures('p1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/students/program-transfer/fee-structures?programGuid=p1')
    await expect(getProgramTransferHistory('s1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(4, '/api/v1/students/s1/program-transfer/history')

    post.mockResolvedValueOnce({ programTransferCode: 'PT/1' })
    const input = { newProgramGuid: 'p2', newSemesterGuid: 's2', newBatchGuid: 'b2', newFeeGuid: 'f2', remarks: 'Transfer' }
    await postProgramTransfer('s1', input)
    expect(post).toHaveBeenCalledWith('/api/v1/students/s1/program-transfer', input)
  })
})

describe('feeTransfer.ts', () => {
  it('fetches context/history and posts fee transfer', async () => {
    get.mockResolvedValueOnce({ studentGuid: 's1' }).mockResolvedValueOnce(null)
    await getFeeTransferContext('s1')
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/students/s1/fee-transfer/student-context')
    await expect(getFeeTransferHistory('s1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/s1/fee-transfer/history')

    post.mockResolvedValueOnce({ transferCode: 'FT/1' })
    await executeFeeTransfer('s1', { newFeeGuid: 'f2', changeAllSemesters: true, remarks: 'Scholarship' })
    expect(post).toHaveBeenCalledWith('/api/v1/students/s1/fee-transfer', { newFeeGuid: 'f2', changeAllSemesters: true, remarks: 'Scholarship' })
  })
})

describe('dropoutRejoin.ts', () => {
  it('sends both page and pageNumber on dropout list, and hits candidate/batches/rejoin endpoints', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce({ studentGuid: 's1' }).mockResolvedValueOnce(null)
    await expect(getDropoutStudents({ searchTerm: 'Grace', page: 2, pageSize: 10 })).resolves.toEqual({ items: [], totalCount: 0 })
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/students/dropout-rejoin?page=2&pageNumber=2&pageSize=10&searchTerm=Grace')

    await getRejoinCandidate('s1')
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/dropout-rejoin/s1/candidate')

    await expect(getRejoinBatches('s1', 'sem1', 'bt1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/students/dropout-rejoin/s1/batches?semesterGuid=sem1&batchTimeGuid=bt1')

    post.mockResolvedValueOnce({ studentGuid: 's1' })
    await rejoinStudent('s1', { newSemesterGuid: 'sem1', newBatchGuid: 'b1', newFeeGuid: 'f1' })
    expect(post).toHaveBeenCalledWith('/api/v1/students/dropout-rejoin/s1/rejoin', { newSemesterGuid: 'sem1', newBatchGuid: 'b1', newFeeGuid: 'f1' })
  })
})

describe('passoutConfirmation.ts', () => {
  it('queries candidates using `page` param and confirms passout', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce({ studentGuid: 's1' })
    await expect(getPassoutCandidates(3, 15, { searchTerm: ' Abdi ', programGroup: 'PCSE' })).resolves.toEqual({
      items: [], totalCount: 0, pageNumber: 3, pageSize: 15,
    })
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/students/passout-confirmation/candidates?searchTerm=Abdi&programGroup=PCSE&page=3&pageSize=15')

    await getPassoutCandidateDetail('s1')
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/passout-confirmation/s1')

    post.mockResolvedValueOnce({ studentGuid: 's1' })
    await confirmPassout('s1', { remarks: 'Completed all labs' })
    expect(post).toHaveBeenCalledWith('/api/v1/students/passout-confirmation/s1/confirm', { remarks: 'Completed all labs' })
  })
})

describe('studentTermination.ts & terminationReason.ts', () => {
  it('terminates a student and performs CRUD on termination reasons', async () => {
    post.mockResolvedValueOnce(true)
    await terminateStudent('s1', { terminationReasonGuid: 'tr1', remarks: 'Expelled' })
    expect(post).toHaveBeenCalledWith('/api/v1/students/s1/terminate', { terminationReasonGuid: 'tr1', remarks: 'Expelled' })

    get.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({ terminationReasonGuid: 'tr1', reasonName: 'Other' })
    await expect(getTerminationReasons(1, 20, '  fake  ')).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 1, pageSize: 20 })
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/students/termination-reasons?page=1&pageSize=20&search=fake')

    await expect(getTerminationReasonsDropdown('fake')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/termination-reasons/dropdown?search=fake')

    await getTerminationReasonByGuid('tr1')
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/students/termination-reasons/tr1')

    post.mockResolvedValueOnce({ terminationReasonGuid: 'tr2', reasonName: 'Misconduct' })
    await createTerminationReason({ reasonName: 'Misconduct' })
    expect(post).toHaveBeenLastCalledWith('/api/v1/students/termination-reasons', { reasonName: 'Misconduct' })

    put.mockResolvedValueOnce({ terminationReasonGuid: 'tr2', reasonName: 'Updated' })
    await updateTerminationReason('tr2', { reasonName: 'Updated' })
    expect(put).toHaveBeenCalledWith('/api/v1/students/termination-reasons/tr2', { reasonName: 'Updated' })

    del.mockResolvedValueOnce(true)
    await deleteTerminationReason('tr2')
    expect(del).toHaveBeenCalledWith('/api/v1/students/termination-reasons/tr2')
  })
})
