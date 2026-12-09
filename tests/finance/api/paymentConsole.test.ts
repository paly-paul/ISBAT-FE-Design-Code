// Payment Console and Payment History: part 5 "Server requests" and the
// exported part 1 helpers (docs/finance-unit-tests/2-payment-collection/PAYMENT_CONSOLE_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiGetBlob: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
}))

import { apiGet, apiGetBlob, apiPost, apiPut, AuthError } from '@/lib/api/client'
import {
  EARLIEST_PAYMENT_YMD,
  PAY_DATE_RANGE_MESSAGE,
  PAY_TYPE_TO_RECEIPT_CATEGORY,
  createAdvanceDeposit,
  createPayment,
  createPaymentOther,
  findGrievanceLedger,
  findPenaltyLedger,
  getAllOutstandingLedgers,
  getCurrentSemesterPayable,
  getExchangeRateCheck,
  getLedgerOthers,
  getOutstandingLedgers,
  getPayableLedgers,
  getPaymentHistory,
  getPaymentHistoryList,
  getPaymentReceiptPdf,
  isPayDateError,
  isResitLedger,
  isSelfPaidStudent,
  refugeeLabel,
  searchStudents,
  sponsorCategoryLabel,
  studentLookupErrorMessage,
  updatePayment,
  updatePaymentOther,
} from '@/lib/api/finance/paymentConsole'
import { getPaymentOtherReceiptPdf } from '@/lib/api/finance/paymentOthers'

const get = vi.mocked(apiGet)
const getBlob = vi.mocked(apiGetBlob)
const post = vi.mocked(apiPost)
const put = vi.mocked(apiPut)

beforeEach(() => {
  get.mockReset()
  getBlob.mockReset()
  post.mockReset()
  put.mockReset()
})

const url = () => get.mock.calls[0][0] as string
const params = () => new URL(url(), 'http://x').searchParams

// ── Part 1: helpers ──────────────────────────────────────────────────────

describe('isSelfPaidStudent', () => {
  it("uses the student's own flag first", () => {
    expect(isSelfPaidStudent({ isSelfPaid: false, studCategory: 1 })).toBe(false)
    expect(isSelfPaidStudent({ isSelfPaid: true, studCategory: 2 })).toBe(true)
  })
  it('falls back to category 1 = self-paid', () => {
    expect(isSelfPaidStudent({ isSelfPaid: null, studCategory: 1 })).toBe(true)
    expect(isSelfPaidStudent({ isSelfPaid: null, studCategory: 2 })).toBe(false)
  })
  it('is unknown with neither', () => {
    expect(isSelfPaidStudent({ isSelfPaid: null, studCategory: null })).toBeNull()
  })
})

describe('sponsorCategoryLabel', () => {
  it("shows the sponsor's name when there is one", () => {
    expect(sponsorCategoryLabel({ sponsorCategoryName: ' HESFB ', isSelfPaid: false, studCategory: 2 })).toBe('HESFB')
  })
  it('else Self-paid or Sponsored', () => {
    expect(sponsorCategoryLabel({ sponsorCategoryName: null, isSelfPaid: true, studCategory: null })).toBe('Self-paid')
    expect(sponsorCategoryLabel({ sponsorCategoryName: '', isSelfPaid: null, studCategory: 3 })).toBe('Sponsored')
  })
  it('else —', () => {
    expect(sponsorCategoryLabel({ sponsorCategoryName: null, isSelfPaid: null, studCategory: null })).toBe('—')
  })
})

describe('refugeeLabel', () => {
  it('1 is Refugee, anything else No', () => {
    expect(refugeeLabel(1)).toBe('Refugee')
    expect(refugeeLabel(0)).toBe('No')
    expect(refugeeLabel(null)).toBe('No')
  })
})

describe('PAY_TYPE_TO_RECEIPT_CATEGORY', () => {
  it('Cash uses Cash books; every other method uses Bank books', () => {
    expect(PAY_TYPE_TO_RECEIPT_CATEGORY).toEqual({ 1: 0, 2: 1, 3: 1, 4: 1, 5: 1 })
  })
})

describe('isPayDateError', () => {
  it('spots payment-date messages', () => {
    expect(isPayDateError('Payment date must be within range.')).toBe(true)
    expect(isPayDateError('Invalid pay date')).toBe(true)
    expect(isPayDateError('A cash payment must be dated today.')).toBe(true)
  })
  it('ignores the rest', () => {
    expect(isPayDateError('Receipt book exhausted.')).toBe(false)
  })
  it('the earliest date and its message', () => {
    expect(EARLIEST_PAYMENT_YMD).toBe('2016-10-20')
    expect(PAY_DATE_RANGE_MESSAGE).toBe('Payment date must be between 20-Oct-2016 and today.')
  })
})

describe('isResitLedger', () => {
  it('matches only "Resit Exam Fee", in any case', () => {
    expect(isResitLedger({ ledgerCode: 'RSF', ledgerName: ' resit EXAM fee ' })).toBe(true)
    expect(isResitLedger({ ledgerCode: 'RSF', ledgerName: 'Resit Fee' })).toBe(false)
  })
})

describe('findGrievanceLedger', () => {
  const g = { ledgerCode: 'EGF', ledgerName: 'Exam Grievance Fee' }
  it('finds the one ledger with "griev" in its name or code', () => {
    expect(findGrievanceLedger([{ ledgerCode: 'LFN', ledgerName: 'Library Fine' }, g])).toBe(g)
    const byCode = { ledgerCode: 'GRIEV', ledgerName: 'Appeal' }
    expect(findGrievanceLedger([byCode])).toBe(byCode)
  })
  it('none or several give nothing', () => {
    expect(findGrievanceLedger([{ ledgerCode: 'LFN', ledgerName: 'Library Fine' }])).toBeNull()
    expect(findGrievanceLedger([g, { ledgerCode: 'G2', ledgerName: 'Grievance 2' }])).toBeNull()
  })
})

describe('findPenaltyLedger', () => {
  it('class test: "Penalty-CBT" or code CBT', () => {
    const l = { ledgerCode: 'X', ledgerName: 'Penalty-CBT' }
    expect(findPenaltyLedger([l], 'ClassTest')).toBe(l)
    const c = { ledgerCode: 'cbt', ledgerName: 'Something' }
    expect(findPenaltyLedger([c], 'ClassTest')).toBe(c)
  })
  it('coursework: "Penalty for Coursework" or code CW1P', () => {
    const l = { ledgerCode: 'CW1P', ledgerName: 'Other' }
    expect(findPenaltyLedger([l], 'Coursework')).toBe(l)
  })
  it('only when exactly one matches', () => {
    expect(findPenaltyLedger([{ ledgerCode: 'CBT', ledgerName: 'A' }, { ledgerCode: 'B', ledgerName: 'Penalty-CBT' }], 'ClassTest')).toBeNull()
    expect(findPenaltyLedger([], 'Coursework')).toBeNull()
  })
})

describe('studentLookupErrorMessage', () => {
  it('a 403 on search', () => {
    expect(studentLookupErrorMessage(new AuthError('forbidden', 'x'), 'search', 'f'))
      .toBe("You don't have access to search students. Please contact an administrator.")
  })
  it('a 403 on the profile', () => {
    expect(studentLookupErrorMessage(new AuthError('forbidden', 'x'), 'profile', 'f'))
      .toBe("You don't have access to view this student's details. Please contact an administrator.")
  })
  it("any other error's message, else the fallback", () => {
    expect(studentLookupErrorMessage(new Error('Boom'), 'search', 'f')).toBe('Boom')
    expect(studentLookupErrorMessage('nope', 'search', 'Fallback')).toBe('Fallback')
  })
})

// ── Part 5: requests ─────────────────────────────────────────────────────

describe('searchStudents', () => {
  it('GETs the payment-console search with term, page and size', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0 })
    await searchStudents('Alice T', 2, 20)
    expect(url()).toBe('/api/v1/admissions/application-filling/payment-console/search?searchTerm=Alice%20T&pageNumber=2&pageSize=20')
  })
  it('uses the termination route for Terminate Student', async () => {
    get.mockResolvedValue(null)
    const r = await searchStudents('abc', 1, 20, 'termination')
    expect(url()).toMatch(/^\/api\/v1\/students\/termination\/search\?/)
    expect(r).toEqual({ items: [], totalCount: 0, pageNumber: 1, pageSize: 20 })
  })
})

describe('getCurrentSemesterPayable', () => {
  it('GETs with studentGuid, payDate and currencyGuid when known', async () => {
    get.mockResolvedValue({ ledgers: [] })
    await getCurrentSemesterPayable('a1', 's1', '2026-12-09', 'usd')
    expect(url().startsWith('/api/v1/finance/payment-console/current-semester-payable/a1?')).toBe(true)
    expect(Object.fromEntries(params())).toEqual({ studentGuid: 's1', payDate: '2026-12-09', currencyGuid: 'usd' })
  })
  it('sends no query string when nothing else is known', async () => {
    get.mockResolvedValue(null)
    await getCurrentSemesterPayable('a1')
    expect(url()).toBe('/api/v1/finance/payment-console/current-semester-payable/a1')
  })
  it('a plain list is treated as the ledgers, every total 0', async () => {
    const ledger = { ledgerName: 'Tuition' }
    get.mockResolvedValue([ledger])
    const r = await getCurrentSemesterPayable('a1')
    expect(r.ledgers).toEqual([ledger])
    expect(r.totalProgramAmount).toBe(0)
    expect(r.currentSemesterOutstanding).toBe(0)
  })
  it('fills missing fields with defaults', async () => {
    get.mockResolvedValue({ totalProgramAmount: 900 })
    const r = await getCurrentSemesterPayable('a1')
    expect(r).toMatchObject({ ledgers: [], upcomingSemesters: [], totalProgramAmount: 900, paidPercentage: 0, selectedCurrencyCode: null })
  })
  it('a 404 means nothing owed', async () => {
    get.mockRejectedValue(new AuthError('not_found', 'No outstanding ledgers found'))
    const r = await getCurrentSemesterPayable('a1')
    expect(r.ledgers).toEqual([])
  })
  it('other errors pass through', async () => {
    get.mockRejectedValue(new AuthError('server_error', 'Down'))
    await expect(getCurrentSemesterPayable('a1')).rejects.toThrow('Down')
  })
})

describe('getOutstandingLedgers / getAllOutstandingLedgers', () => {
  it('outstanding-ledgers with the student, 404 → empty', async () => {
    get.mockRejectedValue(new AuthError('not_found', 'x'))
    expect(await getOutstandingLedgers('a1', 's 1')).toEqual([])
    expect(url()).toBe('/api/v1/finance/payment-console/outstanding-ledgers/a1?studentGuid=s%201')
  })
  it('outstanding-all, 404 → empty', async () => {
    get.mockRejectedValue(new AuthError('not_found', 'x'))
    expect(await getAllOutstandingLedgers('a1')).toEqual([])
    expect(url()).toBe('/api/v1/finance/payment-console/outstanding-all/a1')
  })
  it('outstanding-all, other errors pass through', async () => {
    get.mockRejectedValue(new Error('Down'))
    await expect(getAllOutstandingLedgers('a1')).rejects.toThrow('Down')
  })
})

describe('getPaymentHistory', () => {
  it('GETs the history for one application; nothing gives []', async () => {
    get.mockResolvedValue(null)
    expect(await getPaymentHistory('a1')).toEqual([])
    expect(url()).toBe('/api/v1/finance/payment-console/payment-history/a1')
  })
})

describe('getPaymentHistoryList', () => {
  it('GETs the register with pageNumber and pageSize', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 20 })
    await getPaymentHistoryList({}, 3, 50)
    expect(url().startsWith('/api/v1/finance/payment-console/payment-history?')).toBe(true)
    expect(params().get('pageNumber')).toBe('3')
    expect(params().get('pageSize')).toBe('50')
  })
  it('repeats a parameter for each value of a list filter', async () => {
    get.mockResolvedValue(null)
    await getPaymentHistoryList({ categories: [1, 2], ledgerGuids: ['l1'] })
    expect(params().getAll('categories')).toEqual(['1', '2'])
    expect(params().getAll('ledgerGuids')).toEqual(['l1'])
  })
  it('leaves out empty filters', async () => {
    get.mockResolvedValue(null)
    await getPaymentHistoryList({ searchTerm: '', receiptNo: undefined, programGuids: [], isCancelled: false })
    expect(params().has('searchTerm')).toBe(false)
    expect(params().has('receiptNo')).toBe(false)
    expect(params().has('programGuids')).toBe(false)
    expect(params().get('isCancelled')).toBe('false')
  })
  it('asks for the filter lists only when told to', async () => {
    get.mockResolvedValue(null)
    await getPaymentHistoryList({}, 1, 20, true)
    expect(params().get('includeFilterOptions')).toBe('true')
    get.mockClear()
    await getPaymentHistoryList({}, 1, 20, false)
    expect(params().has('includeFilterOptions')).toBe(false)
  })
  it('nothing back gives an empty list with no filter options', async () => {
    get.mockResolvedValue(null)
    expect(await getPaymentHistoryList({}, 2, 10)).toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 10, filterOptions: null })
  })
  it('passes the error through', async () => {
    get.mockRejectedValue(new Error('Page size must be 1-100'))
    await expect(getPaymentHistoryList({})).rejects.toThrow('Page size must be 1-100')
  })
})

describe('getExchangeRateCheck', () => {
  it('GETs with application, currency, date and the student', async () => {
    get.mockResolvedValue({ isRateMissing: true, missingCurrencies: null, canAddRate: true, message: 'No rate' })
    const r = await getExchangeRateCheck({ applicationGuid: 'a1', studentGuid: 's1', currencyGuid: 'usd', payDate: '2026-12-09' })
    expect(url().startsWith('/api/v1/finance/payment-console/exchange-rate-check?')).toBe(true)
    expect(Object.fromEntries(params())).toEqual({ applicationGuid: 'a1', currencyGuid: 'usd', payDate: '2026-12-09', studentGuid: 's1' })
    expect(r).toEqual({ isRateMissing: true, missingCurrencies: [], canAddRate: true, message: 'No rate' })
  })
})

describe('getPayableLedgers', () => {
  it('GETs with application, amount, currency and date', async () => {
    get.mockResolvedValue(null)
    const r = await getPayableLedgers({ applicationGuid: 'a1', amount: 500000, currencyGuid: 'ugx', payDate: '2026-12-09' })
    expect(Object.fromEntries(params())).toEqual({ applicationGuid: 'a1', amount: '500000', currencyGuid: 'ugx', payDate: '2026-12-09' })
    expect(r).toEqual({ lines: [], balance: 0 })
  })
})

describe('saving', () => {
  it('createPayment POSTs to /payment-console/payments', async () => {
    post.mockResolvedValue({ paymentGuid: 'p1' })
    const input = { applicationGuid: 'a1', amount: 1 } as never
    await createPayment(input)
    expect(post).toHaveBeenCalledWith('/api/v1/finance/payment-console/payments', input)
  })
  it('updatePayment PUTs to /payment-console/payments/{guid}', async () => {
    put.mockResolvedValue({})
    const input = { amount: 1 } as never
    await updatePayment('p1', input)
    expect(put).toHaveBeenCalledWith('/api/v1/finance/payment-console/payments/p1', input)
  })
  it('createPaymentOther POSTs to /other-payment', async () => {
    post.mockResolvedValue({})
    await createPaymentOther({ lines: [] } as never)
    expect(post.mock.calls[0][0]).toBe('/api/v1/finance/other-payment')
  })
  it('updatePaymentOther PUTs to /other-payment/{guid}', async () => {
    put.mockResolvedValue({})
    await updatePaymentOther('o1', { amount: 1 } as never)
    expect(put.mock.calls[0][0]).toBe('/api/v1/finance/other-payment/o1')
  })
  it('createAdvanceDeposit POSTs to /advance-payment', async () => {
    post.mockResolvedValue({})
    await createAdvanceDeposit({ amount: 1 } as never)
    expect(post.mock.calls[0][0]).toBe('/api/v1/finance/advance-payment')
  })
  it("passes the server's message back", async () => {
    post.mockRejectedValue(new AuthError('concurrent_update', 'Another cashier paid first.'))
    await expect(createPayment({} as never)).rejects.toThrow('Another cashier paid first.')
  })
})

describe('getLedgerOthers', () => {
  it('GETs the ledger list; nothing gives []', async () => {
    get.mockResolvedValue(null)
    expect(await getLedgerOthers()).toEqual([])
    expect(url()).toBe('/api/v1/finance/payment-console/ledger-others')
  })
})

describe('receipts', () => {
  it('tuition receipt as a file', async () => {
    getBlob.mockResolvedValue({ blob: new Blob(), filename: 'r.pdf' })
    await getPaymentReceiptPdf('p/1')
    expect(getBlob).toHaveBeenCalledWith('/api/v1/finance/payment-console/payments/p%2F1/receipt')
  })
  it('other-payment receipt as a file', async () => {
    getBlob.mockResolvedValue({ blob: new Blob(), filename: null })
    await getPaymentOtherReceiptPdf('o1')
    expect(getBlob).toHaveBeenCalledWith('/api/v1/finance/other-payment/o1/receipt')
  })
})
