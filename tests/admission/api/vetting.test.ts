// Vetting Desk: part 5 "Server requests" (docs/admission-unit-tests/2-admission-flow).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
}))

import { apiGet, apiPost } from '@/lib/api/client'
import {
  getVettingApplicationDetail,
  getVettingQueue,
  getVettingRejections,
  getVettingWaitingList,
  NO_CURRENT_INTAKE_MESSAGE,
  NOT_CURRENT_INTAKE_MESSAGE,
  revertApplicationRejection,
  vetApplication,
  waitApplication,
} from '@/lib/api/admission/vetting'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)

beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

describe('intake messages', () => {
  it('match the server wording shown when Approve is blocked', () => {
    expect(NOT_CURRENT_INTAKE_MESSAGE).toBe('Only applications and payments of the current admission intake can be approved.')
    expect(NO_CURRENT_INTAKE_MESSAGE).toBe('No current admission intake is configured.')
  })
})

describe('getVettingQueue', () => {
  it('sends page and page size, leaving out empty filters', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0 })
    await getVettingQueue(1, 10, {})
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/vetting/applications?page=1&pageSize=10')
  })
  it('sends the filters that are set', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0 })
    await getVettingQueue(2, 10, { studentName: 'Nakato', programName: 'Computer', type: 'ODL' })
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/vetting/applications?page=2&pageSize=10&studentName=Nakato&programName=Computer&type=ODL')
  })
  it('returns an empty queue with a zero pending count when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getVettingQueue(1, 10)).resolves.toEqual({
      items: [], totalCount: 0, pageNumber: 1, pageSize: 10, summary: { pendingCount: 0, oldestSubmittedDate: null },
    })
  })
})

describe('getVettingApplicationDetail', () => {
  it('GETs one application', async () => {
    get.mockResolvedValue({})
    await getVettingApplicationDetail('app1')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/vetting/applications/app1')
  })
})

describe.each([
  ['Waiting List', getVettingWaitingList, '/api/v1/admissions/vetting/waiting-list'],
  ['Rejections', getVettingRejections, '/api/v1/admissions/vetting/rejections'],
] as const)('%s', (_tab, fn, path) => {
  it('sends the trimmed search and the filters that are set', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0 })
    await fn(1, 10, { search: ' 2567721 ', programGuid: 'p1', type: 'Direct' })
    expect(get).toHaveBeenCalledWith(`${path}?page=1&pageSize=10&search=2567721&programGuid=p1&type=Direct`)
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(fn(1, 10, {})).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
  })
})

describe('actions', () => {
  it('puts an application on hold with its remarks', async () => {
    post.mockResolvedValue(true)
    await waitApplication('app1', 'Awaiting original transcript')
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/vetting/applications/app1/wait', { remarks: 'Awaiting original transcript' })
  })
  it('sends null remarks when none are given', async () => {
    post.mockResolvedValue(true)
    await waitApplication('app1')
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/vetting/applications/app1/wait', { remarks: null })
  })
  it('approves or rejects through Application Filing’s vet address', async () => {
    post.mockResolvedValue({})
    const input = { action: 3, rejectionReason: 'Docs', remarks: 'Unreadable' }
    await vetApplication('app1', input as never)
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/application-filling/app1/vet', input)
  })
  it('passes a blocked-approve error back', async () => {
    post.mockRejectedValue(new Error(NOT_CURRENT_INTAKE_MESSAGE))
    await expect(vetApplication('app1', { action: 2 } as never)).rejects.toThrow(NOT_CURRENT_INTAKE_MESSAGE)
  })
  it('reverts a rejection with no request body', async () => {
    post.mockResolvedValue(true)
    await revertApplicationRejection('app1')
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/vetting/applications/app1/revert-rejection', undefined)
  })
})
