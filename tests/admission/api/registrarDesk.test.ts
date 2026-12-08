// Registrar's Desk: part 5 "Server requests" and the exported part 1 helper
// (docs/admission-unit-tests/2-admission-flow).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiGetBlob: vi.fn(),
  apiPost: vi.fn(),
}))

import { apiGet, apiGetBlob, apiPost } from '@/lib/api/client'
import {
  admissionLetterEntryType,
  getAcceptanceLetterPdf,
  getAdmissionLetterPdf,
  getProvisionalLetterPdf,
  getRegistrarDeskApplications,
  getRegistrarDeskCounts,
  getRegistrationDetail,
  registerStudent,
  sendAcceptanceLetter,
  sendAdmissionLetter,
  sendProvisionalLetter,
} from '@/lib/api/admission/registrarDesk'

const get = vi.mocked(apiGet)
const getBlob = vi.mocked(apiGetBlob)
const post = vi.mocked(apiPost)
const BASE = '/api/v1/admissions/registrar-desk/applications'

beforeEach(() => {
  get.mockReset()
  getBlob.mockReset()
  post.mockReset()
})

describe('admissionLetterEntryType', () => {
  it.each([
    [1, 1, 'Regular'],
    [2, 2, 'Lateral Entry'],
    [3, 3, 'Credit Transfer'],
    [4, 1, 'Existing Students uses Regular'],
  ])('registration type %i → letter type %i (%s)', (reg, entry) => {
    expect(admissionLetterEntryType(reg)).toBe(entry)
  })
})

describe('getRegistrarDeskApplications', () => {
  it('sends page and page size, leaving out empty filters', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0 })
    await getRegistrarDeskApplications(1, 10, {})
    expect(get).toHaveBeenCalledWith(`${BASE}?page=1&pageSize=10`)
  })
  it('sends the filters that are set', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0 })
    await getRegistrarDeskApplications(1, 10, { studentName: 'Nakato', programGuid: 'p1', intakeGuid: 'in1' })
    expect(get).toHaveBeenCalledWith(`${BASE}?page=1&pageSize=10&studentName=Nakato&programGuid=p1&intakeGuid=in1`)
  })
  it('returns an empty list when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getRegistrarDeskApplications(2, 10)).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 10 })
  })
})

describe('getRegistrarDeskCounts', () => {
  it('GETs the counts', async () => {
    get.mockResolvedValue({ regFeePaidCount: 3, regFeeNotPaidCount: 1, registeredCount: 9 })
    await expect(getRegistrarDeskCounts()).resolves.toEqual({ regFeePaidCount: 3, regFeeNotPaidCount: 1, registeredCount: 9 })
    expect(get).toHaveBeenCalledWith(`${BASE}/counts`)
  })
  it('returns zero counts when the server sends nothing', async () => {
    get.mockResolvedValue(null)
    await expect(getRegistrarDeskCounts()).resolves.toEqual({ regFeePaidCount: 0, regFeeNotPaidCount: 0, registeredCount: 0 })
  })
})

describe('registration', () => {
  it('GETs one registration’s details', async () => {
    get.mockResolvedValue({})
    await getRegistrationDetail('app1')
    expect(get).toHaveBeenCalledWith(`${BASE}/app1/registration-detail`)
  })
  it('POSTs the registration', async () => {
    post.mockResolvedValue({ studentNumber: 'S1' })
    const input = { registrationTypeId: 1, refugeeId: null }
    await registerStudent('app1', input as never)
    expect(post).toHaveBeenCalledWith(`${BASE}/app1/register`, input)
  })
  it('passes the server’s refusal back as-is', async () => {
    post.mockRejectedValue(new Error('Registration fee not confirmed.'))
    await expect(registerStudent('app1', {} as never)).rejects.toThrow('Registration fee not confirmed.')
  })
})

describe('letters', () => {
  it.each([
    ['admission', () => getAdmissionLetterPdf('app1', 2), `${BASE}/app1/admission-letter?entryType=2`],
    ['provisional', () => getProvisionalLetterPdf('app1', 1), `${BASE}/app1/provisional-letter?entryType=1`],
    ['acceptance before registration', () => getAcceptanceLetterPdf('app1'), `${BASE}/app1/acceptance-letter`],
    ['acceptance after registration', () => getAcceptanceLetterPdf('app1', 3), `${BASE}/app1/acceptance-letter?entryType=3`],
  ])('opens the %s letter as a file', async (_name, call, url) => {
    getBlob.mockResolvedValue({ blob: new Blob(), filename: null })
    await call()
    expect(getBlob).toHaveBeenCalledWith(url)
  })
  it.each([
    ['admission', () => sendAdmissionLetter('app1', 1), `${BASE}/app1/admission-letter/send?entryType=1`],
    ['provisional', () => sendProvisionalLetter('app1', 1), `${BASE}/app1/provisional-letter/send?entryType=1`],
    ['acceptance', () => sendAcceptanceLetter('app1'), `${BASE}/app1/acceptance-letter/send`],
  ])('emails the %s letter', async (_name, call, url) => {
    post.mockResolvedValue({})
    await call()
    expect(post).toHaveBeenCalledWith(url, {})
  })
  it('encodes the application guid in the address', async () => {
    getBlob.mockResolvedValue({ blob: new Blob(), filename: null })
    await getProvisionalLetterPdf('a/b', 1)
    expect(getBlob).toHaveBeenCalledWith(`${BASE}/a%2Fb/provisional-letter?entryType=1`)
  })
})
