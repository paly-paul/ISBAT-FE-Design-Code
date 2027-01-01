// Application Payment: part 5 "Server requests" and the exported part 1
// helpers (docs/admission-unit-tests/2-admission-flow).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiGetBlob: vi.fn(),
  apiPostForm: vi.fn(),
}))

import { apiGet, apiGetBlob, apiPostForm } from '@/lib/api/client'
import {
  createApplicationPayment,
  getApplicationPaymentBanks,
  getApplicationPaymentBatches,
  getApplicationPaymentExemptionTypes,
  getApplicationPaymentFees,
  getApplicationPaymentReceiptPdf,
  getApplicationPaymentTypes,
  getPaymentEnquiry,
  getUnconvertedEnquiries,
  hasPrintableReceipt,
} from '@/lib/api/admission/applicationPayment'

const get = vi.mocked(apiGet)
const getBlob = vi.mocked(apiGetBlob)
const postForm = vi.mocked(apiPostForm)

beforeEach(() => {
  get.mockReset()
  getBlob.mockReset()
  postForm.mockReset()
})

describe('hasPrintableReceipt', () => {
  it('is printable with a receipt number and no exemption', () => {
    expect(hasPrintableReceipt({ receiptNo: 1042 })).toBe(true)
  })
  it('is not printable when exempted', () => {
    expect(hasPrintableReceipt({ receiptNo: 1042, exemptionTypeGuid: 'x1' })).toBe(false)
    expect(hasPrintableReceipt({ receiptNo: 1042, exemptionType: 'HEC' })).toBe(false)
  })
  it('is not printable with a 0 or missing receipt number', () => {
    expect(hasPrintableReceipt({ receiptNo: 0 })).toBe(false)
    expect(hasPrintableReceipt({ receiptNo: null })).toBe(false)
    expect(hasPrintableReceipt({})).toBe(false)
  })
})

describe('createApplicationPayment', () => {
  const base = {
    enquiryGuid: 'e1', oDelIntApplication: 0, studentName: 'Nakato Sarah', intakeGuid: 'in1', campusGuid: 'c1',
    programGuid: 'p1', semesterGuid: 's1', batchGuid: 'b1', batchTimeGuid: 'bt1', feeHdGuid: 'f1', countryGuid: 'ug',
    mobile: '772456789', email: 'nakato@x.com', exemptionTypeGuid: null, payDate: '08/Dec/2026', payType: 1, amount: 50000,
    currencyGuid: 'ugx', bankGuid: null, receiptBookGuid: 'rb1', remarks: null, payProofFile: null,
  }
  const sent = () => Object.fromEntries((postForm.mock.calls[0][1] as FormData).entries())

  it('POSTs form data to /api/v1/admissions/application-payments', async () => {
    postForm.mockResolvedValue({ appRefNo: 'APP20261/1' })
    await createApplicationPayment(base as never)
    expect(postForm.mock.calls[0][0]).toBe('/api/v1/admissions/application-payments')
    expect(sent()).toMatchObject({
      enquiryGuid: 'e1', studentName: 'Nakato Sarah', mobile: '772456789', payDate: '08/Dec/2026',
      payType: '1', amount: '50000', currencyGuid: 'ugx', receiptBookGuid: 'rb1', email: 'nakato@x.com',
    })
  })
  it('sends the walk-in email token only when there is one', async () => {
    postForm.mockResolvedValue({})
    await createApplicationPayment(base as never)
    expect(sent()).not.toHaveProperty('emailVerificationToken')
    postForm.mockClear()
    await createApplicationPayment({ ...base, enquiryGuid: null, emailVerificationToken: 'v1' } as never)
    expect(sent()).toMatchObject({ emailVerificationToken: 'v1' })
  })
  it('leaves out empty optional fields instead of sending blanks', async () => {
    postForm.mockResolvedValue({})
    await createApplicationPayment({ ...base, enquiryGuid: null, email: null } as never)
    const body = sent()
    for (const k of ['enquiryGuid', 'email', 'exemptionTypeGuid', 'bankGuid', 'remarks', 'payProofFile']) expect(body).not.toHaveProperty(k)
  })
  it('sends no payment type, amount or currency for an exempted payment', async () => {
    postForm.mockResolvedValue({})
    await createApplicationPayment({ ...base, exemptionTypeGuid: 'x1', payType: null, amount: null, currencyGuid: null, receiptBookGuid: null } as never)
    const body = sent()
    expect(body.exemptionTypeGuid).toBe('x1')
    for (const k of ['payType', 'amount', 'currencyGuid', 'receiptBookGuid']) expect(body).not.toHaveProperty(k)
  })
  it('attaches the receipt file when one is picked', async () => {
    postForm.mockResolvedValue({})
    const file = new File(['x'], 'receipt.pdf', { type: 'application/pdf' })
    await createApplicationPayment({ ...base, payProofFile: file } as never)
    expect((postForm.mock.calls[0][1] as FormData).get('payProofFile')).toBeInstanceOf(File)
  })
  it('passes a server error back', async () => {
    postForm.mockRejectedValue(new Error('Applicant already exists'))
    await expect(createApplicationPayment(base as never)).rejects.toThrow('Applicant already exists')
  })
})

describe('getUnconvertedEnquiries', () => {
  it('sends intake, page, page size and search', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 20 })
    await getUnconvertedEnquiries('in1', 1, 20, ' Kamya ')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-payments/unconverted-enquiries?intakeGuid=in1&page=1&pageSize=20&search=Kamya')
  })
  it('wraps a bare array reply into a page', async () => {
    get.mockResolvedValue([{ enquiryGuid: 'e1' }])
    await expect(getUnconvertedEnquiries('in1', 1, 20)).resolves.toEqual({ items: [{ enquiryGuid: 'e1' }], totalCount: 1, pageNumber: 1, pageSize: 20 })
  })
  it('returns an empty page when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getUnconvertedEnquiries('in1', 2, 20)).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 20 })
  })
})

describe('getPaymentEnquiry', () => {
  it('GETs the enquiry that fills the form', async () => {
    get.mockResolvedValue({ enquiryGuid: 'e1' })
    await getPaymentEnquiry('e1')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-payments/enquiries/e1')
  })
})

describe('dropdowns', () => {
  it.each([
    ['banks', () => getApplicationPaymentBanks(), '/api/v1/admissions/application-payments/dropdowns/banks'],
    ['exemption types', () => getApplicationPaymentExemptionTypes(), '/api/v1/admissions/application-payments/dropdowns/exemption-types'],
    ['payment types', () => getApplicationPaymentTypes(), '/api/v1/admissions/application-payments/dropdowns/payment-types'],
    ['fees', () => getApplicationPaymentFees('p1'), '/api/v1/admissions/application-payments/dropdowns/fees?programGuid=p1'],
    ['batches', () => getApplicationPaymentBatches('p1', 's1', 'bt1'), '/api/v1/admissions/application-payments/dropdowns/batches?programGuid=p1&semesterGuid=s1&batchTimeGuid=bt1'],
  ])('GETs %s from the right address', async (_name, call, url) => {
    get.mockResolvedValue([])
    await call()
    expect(get).toHaveBeenCalledWith(url)
  })
  it('adds a trimmed search when typed', async () => {
    get.mockResolvedValue([])
    await getApplicationPaymentFees('p1', ' std ')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-payments/dropdowns/fees?programGuid=p1&search=std')
  })
  it('uses the list inside a wrapped reply', async () => {
    get.mockResolvedValue({ items: [{ bankName: 'Stanbic' }] })
    await expect(getApplicationPaymentBanks()).resolves.toEqual([{ bankName: 'Stanbic' }])
    get.mockResolvedValue({ data: [{ bankName: 'Centenary' }] })
    await expect(getApplicationPaymentBanks()).resolves.toEqual([{ bankName: 'Centenary' }])
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getApplicationPaymentTypes()).resolves.toEqual([])
  })
})

describe('getApplicationPaymentReceiptPdf', () => {
  it('GETs the receipt as a file, with the guid encoded', async () => {
    getBlob.mockResolvedValue({ blob: new Blob(), filename: 'r.pdf' })
    await getApplicationPaymentReceiptPdf('a/b')
    expect(getBlob).toHaveBeenCalledWith('/api/v1/admissions/application-payments/a%2Fb/receipt')
  })
})
