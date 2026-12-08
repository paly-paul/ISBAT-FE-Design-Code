// Application Payment Status (Paid Students): part 5 "Server requests" and
// the exported part 1 helpers (docs/admission-unit-tests/3-records).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiGetBlob: vi.fn(),
}))

import { apiGet, apiGetBlob } from '@/lib/api/client'
import { canPrintPaidReceipt, getPaidStudentReceiptPdf, getPaidStudents, PaidStudent } from '@/lib/api/admission/paidStudents'
import { APPLICATION_STAGES, STAGE_IN_PROGRESS } from '@/lib/api/admission/applicationStatusReport'

const get = vi.mocked(apiGet)
const getBlob = vi.mocked(apiGetBlob)

beforeEach(() => {
  get.mockReset()
  getBlob.mockReset()
})

const paid = (over: Partial<PaidStudent> = {}): PaidStudent => ({
  paymentGuid: 'pay1', appRefNo: 'APP20261/1', studentName: 'Nakato Sarah', email: null, mobile: null,
  programGuid: null, programName: null, campusGuid: null, campusName: null, amount: 50000, currencyGuid: 'ugx',
  currencyName: 'Uganda Shilling', amountUsh: 50000, payDate: null, receiptNo: 1042, paymentKind: 'Paid',
  isExempted: false, exemptionTypeGuid: null, exemptionTypeName: null, stage: 1, stageName: 'Payment received', formStep: null,
  ...over,
})

describe('canPrintPaidReceipt', () => {
  it('is printable with a receipt number, amount and currency', () => {
    expect(canPrintPaidReceipt(paid())).toBe(true)
  })
  it.each([
    ['exempted', { isExempted: true }],
    ['receipt number 0', { receiptNo: 0 }],
    ['no receipt number', { receiptNo: null }],
    ['no amount', { amount: null }],
    ['no currency', { currencyGuid: null }],
  ])('is not printable when %s', (_label, over) => {
    expect(canPrintPaidReceipt(paid(over as Partial<PaidStudent>))).toBe(false)
  })
})

describe('application stages', () => {
  it('lists the seven stages in order', () => {
    expect(APPLICATION_STAGES.map(s => s.label)).toEqual([
      'Payment received', 'Application in progress', 'Waiting', 'Vetting', 'Registrar desk', 'Rejected', 'Registered',
    ])
  })
  it('marks stage 2 as in progress', () => {
    expect(STAGE_IN_PROGRESS).toBe(2)
  })
})

describe('getPaidStudents', () => {
  it('sends only page and page size when no filters are set', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
    await getPaidStudents({ page: 1, pageSize: 10, searchTerm: '  ' })
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-payments/paid-students?page=1&pageSize=10')
  })
  it('sends every filter that is set', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 2, pageSize: 10 })
    await getPaidStudents({ page: 2, pageSize: 10, intakeGuid: 'in1', paymentKind: 'Exempted', stage: 4, searchTerm: ' Nakato ', programName: 'Computer' })
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-payments/paid-students?page=2&pageSize=10&intakeGuid=in1&paymentKind=Exempted&stage=4&searchTerm=Nakato&programName=Computer')
  })
  it('returns an empty page when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getPaidStudents({ page: 3, pageSize: 10 })).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 3, pageSize: 10 })
  })
  it('passes a server error back', async () => {
    get.mockRejectedValue(new Error('Intake not found'))
    await expect(getPaidStudents({ page: 1, pageSize: 10 })).rejects.toThrow('Intake not found')
  })
})

describe('getPaidStudentReceiptPdf', () => {
  it('GETs the print-receipt file', async () => {
    getBlob.mockResolvedValue({ blob: new Blob(), filename: null })
    await getPaidStudentReceiptPdf('pay1')
    expect(getBlob).toHaveBeenCalledWith('/api/v1/admissions/application-payments/pay1/print-receipt')
  })
})
