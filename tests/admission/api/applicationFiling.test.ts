// Application Filing + All Applicants: part 5 "Server requests" and the
// exported part 1 helpers (docs/admission-unit-tests/2-admission-flow and
// 3-records).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiGetBlob: vi.fn(),
  apiPost: vi.fn(),
  apiPostForm: vi.fn(),
  apiDelete: vi.fn(),
}))

import { apiDelete, apiGet, apiGetBlob, apiPost, apiPostForm } from '@/lib/api/client'
import {
  deleteQualification,
  exportApplicationsCsv,
  filingResultFromNewPayment,
  getApplicants,
  getApplicationAllDetail,
  getApplicationByPaymentGuid,
  getApplicationPhoto,
  getFilingCountries,
  saveGeneral,
  saveQualification,
  searchApplicationsForFiling,
  submitApplication,
  uploadPhoto,
} from '@/lib/api/admission/applicationFiling'

const get = vi.mocked(apiGet)
const getBlob = vi.mocked(apiGetBlob)
const post = vi.mocked(apiPost)
const postForm = vi.mocked(apiPostForm)
const del = vi.mocked(apiDelete)

beforeEach(() => {
  for (const m of [get, getBlob, post, postForm, del]) m.mockReset()
})

const formBody = () => Object.fromEntries((postForm.mock.calls[0][1] as FormData).entries())

describe('filingResultFromNewPayment ("Proceed to Filing" hand-off)', () => {
  const handoff = {
    paymentGuid: 'pay1', appRefNo: 'APP20261/388', studentName: 'Masereka Elijah Kato', mobile: '772456789',
    email: 'm@x.com', intakeCode: 20261, intakeGuid: 'in1', enquiryGuid: 'e1', countryGuid: 'ug', campusGuid: 'c1',
    programGuid: 'p1', programName: 'BSc Computer Science', semesterGuid: 's1', batchTimeGuid: 'bt1', batchGuid: 'b1', feeHdGuid: 'f1',
  }
  it('carries the payment over so Filing opens on that applicant', () => {
    const r = filingResultFromNewPayment(handoff)
    expect(r).toMatchObject({
      applicationGuid: 'pay1', appRefNo: 'APP20261/388', firstName: 'Masereka', lastName: 'Elijah Kato',
      phone: '772456789', emailId: 'm@x.com', intakeCode: '20261', intakeGuid: 'in1', enquiryGuid: 'e1',
      campusGuid: 'c1', programGuid: 'p1', programName: 'BSc Computer Science', semesterGuid: 's1',
      batchTimeGuid: 'bt1', batchGuid: 'b1', feeHdGuid: 'f1', countryGuid: 'ug',
    })
  })
  it('handles a one-word name and no phone', () => {
    const r = filingResultFromNewPayment({ ...handoff, studentName: 'Nakato', mobile: null })
    expect(r.firstName).toBe('Nakato')
    expect(r.lastName).toBeNull()
    expect(r.phone).toBeNull()
  })
})

describe('searchApplicationsForFiling', () => {
  it('GETs payment-search with the encoded term, page and page size', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 20 })
    await searchApplicationsForFiling('APP20261/388', 1, 20)
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-filling/payment-search?searchTerm=APP20261%2F388&pageNumber=1&pageSize=20')
  })
  it('returns an empty page when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(searchApplicationsForFiling('x', 2, 20)).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 20 })
  })
})

describe('getApplicationByPaymentGuid / getApplicationAllDetail', () => {
  it('loads the application from its payment', async () => {
    get.mockResolvedValue({})
    await getApplicationByPaymentGuid('pay1')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-filling/by-payment/pay1')
  })
  it('loads one applicant’s full record (All Applicants → View)', async () => {
    get.mockResolvedValue({})
    await getApplicationAllDetail('app1')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/all-applicants/app1/all-detail')
  })
})

describe('saveGeneral', () => {
  const input = {
    appRefNo: 'APP20261/388', enquiryGuid: null, intakeCode: '20261', emailId: 'm@x.com', dob: '2004-01-01',
    firstName: 'Masereka', lastName: 'Elijah', gender: 0, countryGuid: 'ug', phone: '772456789', nationalId: '',
    nationalIdFile: null, passportNo: null, passportFile: null, vStartDate: null, vEndDate: null, visaFile: null,
    spName: null, spEmail: null, spCountryGuid: null, spPhone: null, campusGuid: 'c1', programGuid: 'p1', feeHdGuid: 'f1',
    semesterGuid: 's1', batchTimeGuid: 'bt1', batchGuid: 'b1', refugee: false, refugeeId: null, refugeeFile: null,
  }
  it('POSTs form data to application-filling/general', async () => {
    postForm.mockResolvedValue({ intApplication: 1 })
    await saveGeneral(input as never)
    expect(postForm.mock.calls[0][0]).toBe('/api/v1/admissions/application-filling/general')
    expect(formBody()).toMatchObject({ appRefNo: 'APP20261/388', firstName: 'Masereka', gender: '0', refugee: 'false', campusGuid: 'c1' })
  })
  it('leaves out empty optional fields instead of sending the text "null"', async () => {
    postForm.mockResolvedValue({})
    await saveGeneral(input as never)
    const body = formBody()
    for (const k of ['enquiryGuid', 'nationalId', 'passportNo', 'spName', 'refugeeId', 'passportFile']) expect(body).not.toHaveProperty(k)
    expect(Object.values(body)).not.toContain('null')
  })
  it('attaches passport and visa files when picked', async () => {
    postForm.mockResolvedValue({})
    const f = (n: string) => new File(['x'], n)
    await saveGeneral({ ...input, passportNo: 'AB123', passportFile: f('p.pdf'), visaFile: f('v.pdf'), vStartDate: '2026-01-01', vEndDate: '2027-01-01' } as never)
    const fd = postForm.mock.calls[0][1] as FormData
    expect(fd.get('passportFile')).toBeInstanceOf(File)
    expect(fd.get('visaFile')).toBeInstanceOf(File)
    expect(fd.get('vEndDate')).toBe('2027-01-01')
  })
})

describe('qualifications', () => {
  it('POSTs a qualification with its proof file', async () => {
    postForm.mockResolvedValue({ intApplicationQual: 7 })
    const proofFile = new File(['x'], 'cert.pdf')
    await saveQualification({ appRefNo: 'A1', institution: 'Kings College', university: 'UNEB', passYear: 2023, grade: 'Div 1', yearsTaken: 4, proofFile } as never)
    expect(postForm.mock.calls[0][0]).toBe('/api/v1/admissions/application-filling/qualifications')
    expect(formBody()).toMatchObject({ institution: 'Kings College', university: 'UNEB', passYear: '2023', yearsTaken: '4', grade: 'Div 1' })
  })
  it('DELETEs a qualification by id', async () => {
    del.mockResolvedValue({})
    await deleteQualification(7)
    expect(del).toHaveBeenCalledWith('/api/v1/admissions/application-filling/qualifications/7')
  })
})

describe('photo and submit', () => {
  it('uploads the photo with the ref no', async () => {
    postForm.mockResolvedValue({})
    await uploadPhoto('A1', new File(['x'], 'me.jpg'))
    expect(postForm.mock.calls[0][0]).toBe('/api/v1/admissions/application-filling/photo')
    expect((postForm.mock.calls[0][1] as FormData).get('appRefNo')).toBe('A1')
  })
  it('loads the photo, or nothing if it fails', async () => {
    get.mockResolvedValue('https://x/photo.jpg')
    await expect(getApplicationPhoto('app1')).resolves.toBe('https://x/photo.jpg')
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-filling/app1/photo')
    get.mockRejectedValue(new Error('404'))
    await expect(getApplicationPhoto('app1')).resolves.toBeNull()
  })
  it('submits with the declaration accepted', async () => {
    post.mockResolvedValue({})
    await submitApplication(12, 'A1')
    expect(post).toHaveBeenCalledWith('/api/v1/admissions/application-filling/12/submit', { appRefNo: 'A1', declarationAccepted: true })
  })
  it('passes a submit error back', async () => {
    post.mockRejectedValue(new Error('Photo missing'))
    await expect(submitApplication(12, 'A1')).rejects.toThrow('Photo missing')
  })
})

describe('getFilingCountries', () => {
  it('GETs countries, with the search if typed', async () => {
    get.mockResolvedValue([])
    await getFilingCountries()
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-filling/countries')
    await getFilingCountries('Ug')
    expect(get).toHaveBeenLastCalledWith('/api/v1/admissions/application-filling/countries?search=Ug')
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getFilingCountries()).resolves.toEqual([])
  })
})

describe('getApplicants (All Applicants)', () => {
  it('sends page, page size and only the filters that are set', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
    await getApplicants(1, 10, ' ', {})
    expect(get).toHaveBeenCalledWith('/api/v1/admissions/application-filling/applicants?page=1&pageSize=10')
  })
  it('sends the programme as its name and the intake as its code', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 10 })
    await getApplicants(1, 10, ' Nakato ', { programName: 'Computer Science', intakeCode: '20261', status: 'Registered' })
    const qs = new URL(get.mock.calls[0][0] as string, 'http://x').searchParams
    expect(Object.fromEntries(qs)).toEqual({ page: '1', pageSize: '10', search: 'Nakato', programName: 'Computer Science', intakeCode: '20261', status: 'Registered' })
  })
  it('caps the page size at 100', async () => {
    get.mockResolvedValue(null)
    await getApplicants(1, 500)
    expect(get.mock.calls[0][0]).toContain('pageSize=100')
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getApplicants(2, 10)).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 10 })
  })
})

describe('exportApplicationsCsv (All Applicants → Export CSV)', () => {
  it('GETs the CSV and puts the newest rows first, keeping the header on top', async () => {
    const csv = 'Ref,Name\r\nA1,"Old, One"\r\nA2,"Multi\nLine"\r\nA3,New\r\n'
    getBlob.mockResolvedValue({ blob: new Blob([csv]), filename: 'apps.csv' })
    const { blob, filename } = await exportApplicationsCsv()
    expect(getBlob).toHaveBeenCalledWith('/api/v1/admissions/application-filling/export/csv')
    expect(filename).toBe('apps.csv')
    expect(await blob.text()).toBe('Ref,Name\r\nA3,New\r\nA2,"Multi\nLine"\r\nA1,"Old, One"')
  })
  it('names the file applications.csv when the server gives no name', async () => {
    getBlob.mockResolvedValue({ blob: new Blob(['Ref\n']), filename: null })
    await expect(exportApplicationsCsv()).resolves.toMatchObject({ filename: 'applications.csv' })
  })
  it('sends the optional filters', async () => {
    getBlob.mockResolvedValue({ blob: new Blob(['Ref\n']), filename: null })
    await exportApplicationsCsv({ intakeGuid: 'in1', fromDate: '2026-01-01' })
    expect(getBlob).toHaveBeenCalledWith('/api/v1/admissions/application-filling/export/csv?intakeGuid=in1&fromDate=2026-01-01')
  })
})
