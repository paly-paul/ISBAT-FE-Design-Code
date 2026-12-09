// Payment Refund: part 5 "Server requests"
// (docs/finance-unit-tests/2-payment-collection/PAYMENT_REFUND_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
}))

import { apiGet, apiPost, AuthError } from '@/lib/api/client'
import {
  bulkRefundPassoutLibraryDeposit,
  createRefund,
  getLedgerDetailsBatch,
  getRefundsByApplication,
  getTotalPaid,
} from '@/lib/api/finance/paymentRefund'
import {
  getPassoutLibraryDepositByStudent,
  searchFakeCertificateTerminations,
  searchPassoutLibraryDeposit,
  searchRejectedApplications,
} from '@/lib/api/academic/refundSearch'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)

beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

const url = () => get.mock.calls[0][0] as string
const params = () => new URL(url(), 'http://x').searchParams

describe('searches', () => {
  it('rejected applications: search, page and page size', async () => {
    get.mockResolvedValue(null)
    const r = await searchRejectedApplications({ search: ' Ashfa ', page: 1, pageSize: 1000 })
    expect(url().startsWith('/api/v1/admissions/refund-search/rejected-applications?')).toBe(true)
    expect(Object.fromEntries(params())).toEqual({ page: '1', pageSize: '1000', search: 'Ashfa' })
    expect(r.items).toEqual([])
  })
  it('an empty search is left out', async () => {
    get.mockResolvedValue(null)
    await searchRejectedApplications({ search: '  ', page: 1, pageSize: 10 })
    expect(params().has('search')).toBe(false)
  })
  it('passout students with the filters', async () => {
    get.mockResolvedValue(null)
    await searchPassoutLibraryDeposit({ page: 2, pageSize: 20, intakeGuid: 'i1', campusGuid: 'c1', programGuid: 'p1', batchGuid: 'b1' })
    expect(url().startsWith('/api/v1/students/refund-search/passout-library-deposit?')).toBe(true)
    expect(Object.fromEntries(params())).toEqual({ page: '2', pageSize: '20', intakeGuid: 'i1', programGuid: 'p1', batchGuid: 'b1', campusGuid: 'c1' })
  })
  it('one passout student; a 404 gives nothing', async () => {
    get.mockRejectedValue(new AuthError('not_found', 'x'))
    expect(await getPassoutLibraryDepositByStudent('s1')).toBeNull()
    expect(url()).toBe('/api/v1/students/refund-search/passout-library-deposit/s1')
  })
  it('fake-certificate terminations', async () => {
    get.mockResolvedValue(null)
    await searchFakeCertificateTerminations({ search: 'Drake' })
    expect(url().startsWith('/api/v1/students/refund-search/fake-certificate-terminations?')).toBe(true)
    expect(params().get('search')).toBe('Drake')
  })
})

describe('getLedgerDetailsBatch', () => {
  it('POSTs the applications', async () => {
    post.mockResolvedValue({ a1: [] })
    expect(await getLedgerDetailsBatch(['a1'])).toEqual({ a1: [] })
    expect(post).toHaveBeenCalledWith('/api/v1/finance/refund/ledger-details-batch', { applicationGuids: ['a1'] })
  })
  it('adds the ledger name when given', async () => {
    post.mockResolvedValue(null)
    expect(await getLedgerDetailsBatch(['a1'], 'Library Deposit')).toEqual({})
    expect(post.mock.calls[0][1]).toEqual({ applicationGuids: ['a1'], ledgerName: 'Library Deposit' })
  })
  it('no applications sends nothing', async () => {
    expect(await getLedgerDetailsBatch([])).toEqual({})
    expect(post).not.toHaveBeenCalled()
  })
})

describe('getTotalPaid', () => {
  it('GETs with application and ledger', async () => {
    get.mockResolvedValue({ amount: 5 })
    await getTotalPaid('a1', 'l1')
    expect(url().startsWith('/api/v1/finance/refund/total-paid?')).toBe(true)
    expect(Object.fromEntries(params())).toEqual({ applicationGuid: 'a1', ledgerGuid: 'l1' })
  })
  it('a 404 gives nothing', async () => {
    get.mockRejectedValue(new AuthError('not_found', 'x'))
    expect(await getTotalPaid('a1', 'l1')).toBeNull()
  })
})

describe('createRefund', () => {
  it('POSTs to /refund/applications/{guid}', async () => {
    post.mockResolvedValue({ refundGuid: 'r1' })
    const input = { ledgerGuid: 'l1', amount: 10 } as never
    expect(await createRefund('a1', input)).toEqual({ refundGuid: 'r1' })
    expect(post).toHaveBeenCalledWith('/api/v1/finance/refund/applications/a1', input)
  })
  it("passes the server's message back", async () => {
    post.mockRejectedValue(new Error('This ledger was already refunded.'))
    await expect(createRefund('a1', {} as never)).rejects.toThrow('This ledger was already refunded.')
  })
})

describe('getRefundsByApplication', () => {
  it('GETs the refund history', async () => {
    get.mockResolvedValue([])
    await getRefundsByApplication('a1')
    expect(url()).toBe('/api/v1/finance/refund/by-application/a1')
  })
})

describe('bulkRefundPassoutLibraryDeposit', () => {
  it('POSTs every line', async () => {
    post.mockResolvedValue([])
    const lines = [{ applicationGuid: 'a1' }, { applicationGuid: 'a2' }] as never
    await bulkRefundPassoutLibraryDeposit(lines)
    expect(post).toHaveBeenCalledWith('/api/v1/finance/refund/passout-library-deposit/bulk', lines)
  })
})
