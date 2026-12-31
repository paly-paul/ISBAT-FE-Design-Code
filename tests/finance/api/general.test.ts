// Finance General: part 1 "Small calculations" and part 5 "Server
// requests" for the Finance Dashboard and Student Statement
// (docs/finance-unit-tests/1-general/).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
}))

import { apiGet } from '@/lib/api/client'
import {
  fmtReportAmount,
  fmtReportCount,
  fmtReportDate,
  REPORT_PAYMODE_LABEL,
  REPORT_SOURCE_LABEL,
  reportChipValue,
  reportErrorMessage,
} from '@/lib/reportFormat'
import {
  getDashboardAttention,
  getDashboardBlockedStudents,
  getDashboardClearedStudents,
  getDashboardCollectionByFeeType,
  getDashboardCollections,
  getDashboardDiscounts,
  getDashboardOutstanding,
  getDashboardRecentPayments,
  getDashboardSummary,
} from '@/lib/api/finance/dashboard'
import {
  getStudentFeeSummary,
  getStudentStatement,
  getStudentStatementPdfUrl,
  searchStudentStatement,
  statementSearchFilters,
} from '@/lib/api/student/studentStatement'
import { semesterLabel } from '@/lib/semesterLabel'
import { permissionDeniedMessage } from '@/hooks/users/useActionGuard'

const get = vi.mocked(apiGet)
// The URL of the last GET, split into path and query.
function lastUrl() {
  const url = get.mock.calls.at(-1)![0] as string
  const [path, query = ''] = url.split('?')
  return { path, q: new URLSearchParams(query) }
}

beforeEach(() => {
  get.mockReset()
  get.mockResolvedValue({})
})

// ── Part 1 ──────────────────────────────────────────────────────────────────

describe('report formatting (lib/reportFormat.ts)', () => {
  it('date: "2026-09-24" → "24/Sep/2026"', () => expect(fmtReportDate('2026-09-24')).toBe('24/Sep/2026'))
  it('date with a time: no time-zone shift', () => expect(fmtReportDate('2026-09-24T00:00:00')).toBe('24/Sep/2026'))
  it('not a date: returned unchanged', () => expect(fmtReportDate('soon')).toBe('soon'))
  it('amount: two decimals with commas', () => expect(fmtReportAmount(1234.5)).toBe('1,234.50'))
  it('count: commas, no decimals', () => expect(fmtReportCount(12345)).toBe('12,345'))
  it('payment methods', () => expect(REPORT_PAYMODE_LABEL).toEqual({ 1: 'Cash', 2: 'Cheque', 3: 'Bank', 4: 'Demand draft', 5: 'Online' }))
  it('row sources', () =>
    expect(REPORT_SOURCE_LABEL).toEqual({ 1: 'Direct payment', 2: 'Advance adjustment', 3: 'Advance deposit', 4: 'Other payment', 5: 'Refund', 6: 'Application fee' }))
  const opts = [{ value: 'a', label: 'Tuition' }, { value: 'b', label: 'Library' }]
  it('chip for one choice: its name', () => expect(reportChipValue(opts, ['b'], 'ledgers')).toBe('Library'))
  it('chip for one choice not in the list: "1 selected"', () => expect(reportChipValue(opts, ['z'], 'ledgers')).toBe('1 selected'))
  it('chip for several: "{n} {noun}"', () => expect(reportChipValue(opts, ['a', 'b', 'c'], 'ledgers')).toBe('3 ledgers'))
  it('error text: the message, else the fallback', () => {
    expect(reportErrorMessage(new Error('Boom'), 'Fallback')).toBe('Boom')
    expect(reportErrorMessage(new Error(''), 'Fallback')).toBe('Fallback')
    expect(reportErrorMessage('nope', 'Fallback')).toBe('Fallback')
  })
})

describe('search box reading (statementSearchFilters)', () => {
  it('empty: no filter', () => {
    expect(statementSearchFilters('')).toEqual({})
    expect(statementSearchFilters('   ')).toEqual({})
  })
  it('contains "@": email', () => expect(statementSearchFilters(' ann@isbat.ac.ug ')).toEqual({ email: 'ann@isbat.ac.ug' }))
  it('phone numbers, spaces, dashes and brackets removed', () => {
    expect(statementSearchFilters('+256 778-643 270')).toEqual({ phone: '+256778643270' })
    expect(statementSearchFilters('256778643270')).toEqual({ phone: '256778643270' })
    expect(statementSearchFilters('0778 643270')).toEqual({ phone: '0778643270' })
    expect(statementSearchFilters('(778) 643270')).toEqual({ phone: '778643270' })
  })
  it('other digits: registration number', () => expect(statementSearchFilters('027240104')).toEqual({ studentRegNo: '027240104' }))
  it('anything else: name, trimmed', () => expect(statementSearchFilters('  Ashfa N ')).toEqual({ studentName: 'Ashfa N' }))
})

describe('semester names (semesterLabel)', () => {
  it('"Year One - Semester Two" → "Year 1 · Semester 2"', () => expect(semesterLabel('Year One - Semester Two')).toBe('Year 1 · Semester 2'))
  it('"Year 2 Sem 1" → "Year 2 · Semester 1"', () => expect(semesterLabel('Year 2 Sem 1')).toBe('Year 2 · Semester 1'))
  it('only a semester', () => expect(semesterLabel('Semester Two')).toBe('Semester 2'))
  it('anything else: unchanged', () => expect(semesterLabel('Short course')).toBe('Short course'))
  it('empty: nothing', () => {
    expect(semesterLabel(null)).toBeNull()
    expect(semesterLabel('')).toBeNull()
  })
})

describe('permission message (permissionDeniedMessage)', () => {
  it('with a subject', () =>
    expect(permissionDeniedMessage('print', 'receipts')).toBe('You don’t have permission to print receipts. Ask an administrator to grant it.'))
  it('without one: "this"', () =>
    expect(permissionDeniedMessage('print')).toBe('You don’t have permission to print this. Ask an administrator to grant it.'))
})

// ── Part 5: dashboard ───────────────────────────────────────────────────────

describe('dashboard requests (lib/api/finance/dashboard.ts)', () => {
  const D = '/api/v1/finance/dashboard'
  it('summary', async () => {
    await getDashboardSummary({ fromDate: '2026-12-01', toDate: '2026-12-09', intakeGuid: 'in1' })
    const { path, q } = lastUrl()
    expect(path).toBe(`${D}/summary`)
    expect(Object.fromEntries(q)).toEqual({ fromDate: '2026-12-01', toDate: '2026-12-09', intakeGuid: 'in1' })
  })
  it('no intake: intakeGuid left out', async () => {
    await getDashboardSummary({ fromDate: '2026-12-01', toDate: '2026-12-01' })
    expect(lastUrl().q.has('intakeGuid')).toBe(false)
  })
  it('outstanding, topCount 10 by default', async () => {
    await getDashboardOutstanding('in1')
    expect(lastUrl().path).toBe(`${D}/outstanding`)
    expect(Object.fromEntries(lastUrl().q)).toEqual({ intakeGuid: 'in1', topCount: '10' })
    await getDashboardOutstanding('in1', 25)
    expect(lastUrl().q.get('topCount')).toBe('25')
  })
  it('fee types', async () => {
    await getDashboardCollectionByFeeType('in1')
    expect(get).toHaveBeenLastCalledWith(`${D}/collection-by-fee-type?intakeGuid=in1`)
  })
  it('cleared students: only the basics when no filters are set', async () => {
    await getDashboardClearedStudents({ intakeGuid: 'in1', pageNumber: 2, pageSize: 15 })
    const { path, q } = lastUrl()
    expect(path).toBe(`${D}/cleared-students`)
    expect(Object.fromEntries(q)).toEqual({ intakeGuid: 'in1', pageNumber: '2', pageSize: '15' })
  })
  it('blocked students: filters, repeated once per choice', async () => {
    await getDashboardBlockedStudents({
      intakeGuid: 'in1', pageNumber: 1, pageSize: 15, campusGuid: 'c1', programGuid: 'p1',
      semesterGuids: ['s1', 's2'], batchGuids: ['b1'], regStatuses: [1, 4], search: 'ann',
    })
    const { path, q } = lastUrl()
    expect(path).toBe(`${D}/blocked-students`)
    expect(q.get('campusGuid')).toBe('c1')
    expect(q.get('programGuid')).toBe('p1')
    expect(q.getAll('semesterGuids')).toEqual(['s1', 's2'])
    expect(q.getAll('batchGuids')).toEqual(['b1'])
    expect(q.getAll('regStatuses')).toEqual(['1', '4'])
    expect(q.get('search')).toBe('ann')
  })
  it('recent payments: date only when given', async () => {
    await getDashboardRecentPayments('in1', 3)
    expect(Object.fromEntries(lastUrl().q)).toEqual({ intakeGuid: 'in1', limit: '3' })
    await getDashboardRecentPayments('in1', 3, '2026-12-01')
    expect(lastUrl().path).toBe(`${D}/recent-payments`)
    expect(lastUrl().q.get('date')).toBe('2026-12-01')
  })
  it('attention: no filters', async () => {
    await getDashboardAttention()
    expect(get).toHaveBeenLastCalledWith(`${D}/attention`)
  })
  it('collections with the granularity', async () => {
    await getDashboardCollections({ fromDate: '2026-12-01', toDate: '2026-12-09', intakeGuid: 'in1', granularity: 'Month' })
    const { path, q } = lastUrl()
    expect(path).toBe(`${D}/collections`)
    expect(Object.fromEntries(q)).toEqual({ fromDate: '2026-12-01', toDate: '2026-12-09', intakeGuid: 'in1', granularity: 'Month' })
  })
  it('discounts', async () => {
    await getDashboardDiscounts({ fromDate: '2026-12-01', toDate: '2026-12-09', intakeGuid: 'in1' })
    expect(lastUrl().path).toBe(`${D}/discounts`)
    expect(Object.fromEntries(lastUrl().q)).toEqual({ fromDate: '2026-12-01', toDate: '2026-12-09', intakeGuid: 'in1' })
  })
  it('a server error is passed back', async () => {
    get.mockRejectedValue(new Error('Dashboard down'))
    await expect(getDashboardAttention()).rejects.toThrow('Dashboard down')
  })
})

// ── Part 5: student statement ───────────────────────────────────────────────

describe('statement requests (lib/api/student/studentStatement.ts)', () => {
  const S = '/api/v1/students/studentstatement'
  it('search: the one filter, page number and size', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, page: 2, pageSize: 15 })
    await searchStudentStatement({ studentRegNo: ' 027240104 ' }, 2, 15)
    const { path, q } = lastUrl()
    expect(path).toBe(`${S}/search`)
    expect(Object.fromEntries(q)).toEqual({ studentRegNo: '027240104', pageNumber: '2', pageSize: '15' })
  })
  it('search with no filter: only paging', async () => {
    await searchStudentStatement({}, 1, 15)
    expect(Object.fromEntries(lastUrl().q)).toEqual({ pageNumber: '1', pageSize: '15' })
  })
  it('no results: an empty page, not an error', async () => {
    get.mockResolvedValue(null)
    await expect(searchStudentStatement({ studentName: 'x' }, 3, 15)).resolves.toEqual({ items: [], totalCount: 0, page: 3, pageSize: 15 })
  })

  const header = { applicationGuid: 'a1', studentName: 'Ann' }
  const fee = (over: Record<string, unknown> = {}) => ({
    paymentGuid: 'fee1', appRefNo: 'APP1', paymentCode: 'AP-1', payDate: '2026-01-02', amount: 50000,
    currencyGuid: 'ugx', receipt: 'R-APP', payTypeName: 'Cash', iStatus: 1, ...over,
  })
  const pay = { slNo: 1, paymentGuid: 'p1', category: 1, paymentCode: 'PC1', payDate: '2026-02-01', amount: 10, currencyGuid: 'usd', currencyName: 'USD', receipt: 'R1', payType: 'Bank' }

  it('statement: GET by student', async () => {
    await getStudentStatement('stu1')
    expect(get).toHaveBeenLastCalledWith(`${S}/stu1`)
  })
  it('Dropout Rejoin scope', async () => {
    await getStudentStatement('stu1', 'dropout-rejoin')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/dropout-rejoin/statement/stu1')
  })
  it('application fee paid: added as an Application Fee row first', async () => {
    get.mockResolvedValue({ header, paymentHistory: [pay], outstandingItems: [], applicationFee: fee() })
    const s = await getStudentStatement('stu1')
    expect(s.paymentHistory).toHaveLength(2)
    expect(s.paymentHistory[0]).toMatchObject({ paymentGuid: 'fee1', category: 6, receipt: 'R-APP', payType: 'Cash', amount: 50000, currencyName: null })
  })
  it('application fee unpaid (0.00, no receipt): not added', async () => {
    get.mockResolvedValue({ header, paymentHistory: [pay], outstandingItems: [], applicationFee: fee({ amount: 0, receipt: null }) })
    expect((await getStudentStatement('stu1')).paymentHistory).toEqual([pay])
  })
  it('already in the payment list: not added twice', async () => {
    const own = { ...pay, paymentGuid: 'old', category: 6 }
    get.mockResolvedValue({ header, paymentHistory: [own], outstandingItems: [], applicationFee: fee() })
    expect((await getStudentStatement('stu1')).paymentHistory).toEqual([own])
  })
  it('outstanding row with no category: from its description', async () => {
    const o = (description: string, category?: number) => ({ slNo: 1, ledgerGuid: null, semesterGuid: null, description, currencyGuid: null, currencyName: null, outstanding: 5, category })
    get.mockResolvedValue({ header, paymentHistory: [], outstandingItems: [o('NCHE'), o(' guild '), o('Tuition'), o('NCHE', 2)] })
    expect((await getStudentStatement('stu1')).outstandingItems.map(i => i.category)).toEqual([3, 4, 1, 2])
  })
  it('future amount: from outstanding when amountDue is missing, else 0', async () => {
    get.mockResolvedValue({
      header, paymentHistory: [], outstandingItems: [],
      futurePayments: [
        { slNo: 1, description: 'a', amountDue: 7, currencyName: 'UGX' },
        { slNo: 2, description: 'b', outstanding: 9, currencyName: 'UGX' },
        { slNo: 3, description: 'c', currencyName: 'UGX' },
      ],
    })
    expect((await getStudentStatement('stu1')).futurePayments!.map(f => f.amountDue)).toEqual([7, 9, 0])
  })
  it('missing lists: empty', async () => {
    get.mockResolvedValue({ header, paymentHistory: null, outstandingItems: null })
    const s = await getStudentStatement('stu1')
    expect(s.paymentHistory).toEqual([])
    expect(s.outstandingItems).toEqual([])
    expect(s.futurePayments).toEqual([])
  })
  it('fee summary', async () => {
    await getStudentFeeSummary('stu1')
    expect(get).toHaveBeenLastCalledWith(`${S}/stu1/fee-summary`)
    await getStudentFeeSummary('stu1', 'dropout-rejoin')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/dropout-rejoin/statement/stu1/fee-summary')
  })
  it('PDF link', () => {
    expect(getStudentStatementPdfUrl('stu1')).toBe(`${S}/stu1/pdf`)
    expect(getStudentStatementPdfUrl('stu1', 'dropout-rejoin')).toBe('/api/v1/students/dropout-rejoin/statement/stu1/pdf')
  })
  it('a server error is passed back', async () => {
    get.mockRejectedValue(new Error('Statement not available'))
    await expect(getStudentStatement('stu1')).rejects.toThrow('Statement not available')
  })
})
