// Core Student APIs: student, studentSearch, academicRecord, studentStatement, idCards.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiPutForm: vi.fn(),
}))

import { apiGet, apiPost, apiPut, apiPutForm, AuthError } from '@/lib/api/client'
import { getCreditAccumulation, getProgramUnits } from '@/lib/api/student/academicRecord'
import { getIdCardDetails, getIdCardQrImageUrl, issueOrRenewIdCard, scanIdCardQr, updateIdCardDates } from '@/lib/api/student/idCards'
import { getStudentByGuid, getStudents, getStudentsFilter, getStudentTimeline, updateStudentPhoto } from '@/lib/api/student/student'
import { searchStudentsAdvanced } from '@/lib/api/student/studentSearch'
import { getStudentFeeSummary, getStudentStatement, getStudentStatementPdfUrl, searchStudentStatement } from '@/lib/api/student/studentStatement'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)
const put = vi.mocked(apiPut)
const putForm = vi.mocked(apiPutForm)

beforeEach(() => {
  for (const m of [get, post, put, putForm]) m.mockReset()
})

describe('student.ts', () => {
  it('getStudents queries /api/v1/students with trimmed searchTerm and empty fallback', async () => {
    get.mockResolvedValueOnce(null)
    await expect(getStudents(2, 15, { searchTerm: '  Aisha  ' })).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 15 })
    expect(get).toHaveBeenCalledWith('/api/v1/students?searchTerm=Aisha&page=2&pageSize=15')
  })

  it('getStudentsFilter drops blank and all-zero GUIDs and preserves active filter params', async () => {
    get.mockResolvedValueOnce(null)
    const res = await getStudentsFilter(1, 10, {
      programGuid: '00000000-0000-0000-0000-000000000000',
      semesterGuid: '  ',
      semCode: '3',
      batchGuid: 'batch-1',
      joinedIntakeGuid: 'ji-1',
      intakeGuid: 'in-1',
      academicIntakeGuid: 'in-1',
      regStatus: '1',
      searchTerm: ' 011240 ',
    })

    expect(res).toEqual({
      students: { items: [], totalCount: 0, pageNumber: 1, pageSize: 10 },
      programs: [],
      semesters: [],
      semCodes: [],
      batches: [],
      joinedIntakes: [],
    })
    const url = new URL(get.mock.calls[0][0], 'http://x')
    expect(url.pathname).toBe('/api/v1/students/filter')
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({
      semCode: '3',
      batchGuid: 'batch-1',
      joinedIntakeGuid: 'ji-1',
      intakeGuid: 'in-1',
      academicIntakeGuid: 'in-1',
      regStatus: '1',
      searchTerm: '011240',
      page: '1',
      pageSize: '10',
    })
  })

  it('getStudentByGuid, updateStudentPhoto, and getStudentTimeline hit expected endpoints', async () => {
    get.mockResolvedValueOnce({ studentGuid: 's1' })
    await getStudentByGuid('s1')
    expect(get).toHaveBeenCalledWith('/api/v1/students/s1')

    const photo = new File(['img'], 'avatar.png', { type: 'image/png' })
    putForm.mockResolvedValueOnce(null)
    await updateStudentPhoto('s1', photo)
    expect(putForm).toHaveBeenCalledWith('/api/v1/students/s1/photo', expect.any(FormData))
    expect((putForm.mock.calls[0][1] as FormData).get('photo')).toBe(photo)

    get.mockResolvedValueOnce({ joinedDate: null, joinedIntake: null, events: [] })
    await getStudentTimeline('s1')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/s1/timeline')
  })
})

describe('studentSearch.ts', () => {
  it('posts null defaults, translates refugee boolean to 1/0, and normalizes alternate programCode/semName fields', async () => {
    post.mockResolvedValueOnce({
      items: [{ studentGuid: 's1', studentRegNo: '011', studentNum: 'N1', studentName: 'Okello', programCode: 'BSc.VFX', semName: 'Sem 1', batchCode: 'B1' }],
      totalCount: 1,
      pageNumber: 2,
      pageSize: 8,
    })

    const res = await searchStudentsAdvanced({ studentName: 'Okello', refugee: true, gender: 0, pageNumber: 2, pageSize: 8 })
    expect(post).toHaveBeenCalledWith('/api/v1/students/search/search', {
      schoolGuid: null, programGuid: null, batchGuid: null, semesterGuid: null, campusGuid: null,
      intCountryCode: null, countryGuid: null, sponsorCategoryGuid: null, intakeCode: null,
      studentRegNo: null, studentName: 'Okello', refugee: 1, refugeeId: null, gender: 0, pageNumber: 2, pageSize: 8,
    })
    expect(res.items[0]).toMatchObject({ programName: 'BSc.VFX', semesterName: 'Sem 1' })

    post.mockResolvedValueOnce(null)
    await expect(searchStudentsAdvanced({ refugee: false })).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 1, pageSize: 25 })
    expect(post.mock.calls[1][1]).toMatchObject({ refugee: 0 })
  })
})

describe('academicRecord.ts', () => {
  it('routes profile vs dropout-rejoin sources to their respective endpoints and defaults missing semesters', async () => {
    get.mockResolvedValueOnce({ totalCredit: 120, earnedCredit: 60, creditPercentage: 50 })
    await getCreditAccumulation('s1', 'profile')
    expect(get).toHaveBeenCalledWith('/api/v1/students/s1/academic-record/credit-accumulation')

    get.mockResolvedValueOnce({ semesters: [] })
    await getProgramUnits('s1', 'profile')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/s1/academic-record')

    get.mockResolvedValueOnce({ studentName: 'Aisha', studentRegNo: '1', programGroupName: 'BIT', totalProgramCredit: 120, autoExpandSemesterIndex: -1, semesters: null })
    const units = await getProgramUnits('s1', 'dropout-rejoin')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/dropout-rejoin/s1/program-units')
    expect(units.semesters).toEqual([])
  })
})

describe('studentStatement.ts', () => {
  it('searches students with clean query params and normalizes statement applicationFee, outstanding category, and future amountDue', async () => {
    get.mockResolvedValueOnce(null)
    await expect(searchStudentStatement({ email: ' a@b.com ', studentName: '   ' }, 2, 10)).resolves.toEqual({
      items: [], totalCount: 0, page: 2, pageSize: 10,
    })
    expect(get).toHaveBeenCalledWith('/api/v1/students/studentstatement/search?email=a%40b.com&pageNumber=2&pageSize=10')

    get.mockResolvedValueOnce({
      header: { applicationGuid: 'a1' },
      applicationFee: { paymentGuid: 'app-pay', appRefNo: 'APP1', paymentCode: 'PC1', payDate: '2026-01-01', amount: 50000, currencyGuid: 'c1', receipt: 'R1', payTypeName: 'Cash', iStatus: 1 },
      paymentHistory: [{ slNo: 1, paymentGuid: 'p1', category: 1, paymentCode: 'P1', payDate: '2026-02-01', amount: 100000, currencyGuid: 'c1', currencyName: 'UGX', receipt: 'R2', payType: 'Bank' }],
      outstandingItems: [
        { slNo: 1, ledgerGuid: null, semesterGuid: null, description: 'NCHE', currencyGuid: null, currencyName: 'UGX', outstanding: 20000 },
        { slNo: 2, ledgerGuid: null, semesterGuid: null, description: 'GUILD', currencyGuid: null, currencyName: 'UGX', outstanding: 10000 },
        { slNo: 3, ledgerGuid: 'l1', semesterGuid: 's1', description: 'Tuition', currencyGuid: null, currencyName: 'UGX', outstanding: 300000 },
      ],
      futurePayments: [{ slNo: 1, description: 'Sem 2', outstanding: 500000, currencyName: 'UGX' }],
    })

    const st = await getStudentStatement('s1', 'dropout-rejoin')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/dropout-rejoin/statement/s1')
    expect(st.paymentHistory.map(p => p.category)).toEqual([6, 1])
    expect(st.outstandingItems.map(o => o.category)).toEqual([3, 4, 1])
    expect(st.futurePayments?.[0].amountDue).toBe(500000)

    get.mockResolvedValueOnce({ totalAmountPaidUgx: 1, totalAmountPaidUsd: 0, toBePaidUgx: 2, toBePaidUsd: 0 })
    await getStudentFeeSummary('s1', 'statement')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/studentstatement/s1/fee-summary')

    expect(getStudentStatementPdfUrl('s1')).toBe('/api/v1/students/studentstatement/s1/pdf')
    expect(getStudentStatementPdfUrl('s1', 'dropout-rejoin')).toBe('/api/v1/students/dropout-rejoin/statement/s1/pdf')
  })
})

describe('idCards.ts', () => {
  it('resolves null on 404 not_found while rethrowing other errors, and hits issue/update/QR routes', async () => {
    get.mockRejectedValueOnce(new AuthError('not_found', 'No card', undefined, 404))
    await expect(getIdCardDetails('s1')).resolves.toBeNull()

    get.mockRejectedValueOnce(new AuthError('forbidden', 'Denied', undefined, 403))
    await expect(getIdCardDetails('s1')).rejects.toThrow('Denied')

    post.mockResolvedValueOnce({ cardIssueId: 'c1' })
    await issueOrRenewIdCard({ studentGuid: 's1', joiningDate: '2026-01-01', expiryDate: '2027-01-01', isRenewal: true })
    expect(post).toHaveBeenCalledWith('/api/v1/students/id-cards', { studentGuid: 's1', joiningDate: '2026-01-01', expiryDate: '2027-01-01', isRenewal: true })

    put.mockResolvedValueOnce({})
    await updateIdCardDates('card-1', { joiningDate: '2026-02-01', expiryDate: '2027-02-01' })
    expect(put).toHaveBeenCalledWith('/api/v1/students/id-cards/card-1', { joiningDate: '2026-02-01', expiryDate: '2027-02-01' })

    get.mockResolvedValueOnce(null)
    await scanIdCardQr('s1')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/id-cards/qr/s1')

    expect(getIdCardQrImageUrl('s1')).toBe('/api/v1/students/id-cards/s1/qr-image')
  })
})
