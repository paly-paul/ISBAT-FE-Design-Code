// Finance: part 5 "Server requests" and the
// part 1 helpers that live in the API modules, for NCHE & Guild Payment,
// Discount Allocation, Refugee Status and Advanced Payments
// (docs/finance-unit-tests/2-payment-collection/ and 5-outside-finance-menu/).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiPostForm: vi.fn(),
  apiPutForm: vi.fn(),
  apiDelete: vi.fn(),
}))

import { apiDelete, apiGet, apiPost, apiPostForm, apiPut, apiPutForm, AuthError } from '@/lib/api/client'
import {
  createRegulatoryPayment,
  digitsOnly,
  getRegulatoryPaymentHistory,
  getRegulatorySemesterStatus,
  regulatoryErrorField,
  REFERENCE_REQUIRED,
  searchNcheStudents,
  updateRegulatoryPayment,
  validateReference,
} from '@/lib/api/finance/ncheGuildPayment'
import { formatTotalAmount } from '@/lib/api/finance/totalPaid'
import {
  assignStudentDiscount,
  cancelStudentDiscount,
  DISCOUNT_STATUS_LABELS,
  getStudentDiscount,
  isOneSemesterDiscount,
  oneSemesterDiscountInForce,
  updateStudentDiscount,
} from '@/lib/api/student/studentDiscount'
import { assignRefugeeStatus, getStudentRefugeeDetails, removeRefugeeStatus, updateRefugeeStatus } from '@/lib/api/student/refugee'
import { getPaymentAdvances } from '@/lib/api/finance/payments'
import { updateAdvanceDeposit } from '@/lib/api/finance/advancePayment'
import { createAdvanceDeposit } from '@/lib/api/finance/paymentConsole'
import { getDefaultFinanceCurrencyGuid } from '@/lib/api/finance/currency'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)
const put = vi.mocked(apiPut)
const postForm = vi.mocked(apiPostForm)
const putForm = vi.mocked(apiPutForm)
const del = vi.mocked(apiDelete)

beforeEach(() => {
  for (const m of [get, post, put, postForm, putForm, del]) m.mockReset()
})

// ── NCHE & Guild ────────────────────────────────────────────────────────────

describe('digitsOnly', () => {
  it('keeps only digits', () => {
    expect(digitsOnly('12a-34 5')).toBe('12345')
    expect(digitsOnly('')).toBe('')
  })
})

describe('validateReference', () => {
  it('an NCHE PNR with letters is refused', () => {
    expect(validateReference('nche', 'AB12')).toBe('PNR number must contain digits only.')
  })
  it('digits only, or empty, is accepted', () => {
    expect(validateReference('nche', '12345')).toBeNull()
    expect(validateReference('nche', '')).toBeNull()
    expect(validateReference('nche', '   ')).toBeNull()
  })
  it('an unchanged saved PNR with letters is accepted on edit; a changed one is not', () => {
    expect(validateReference('nche', 'PNR/1', 'PNR/1')).toBeNull()
    expect(validateReference('nche', 'PNR/2', 'PNR/1')).toBe('PNR number must contain digits only.')
  })
  it('a Guild slip number may have letters', () => {
    expect(validateReference('guild', 'SLIP-A1')).toBeNull()
  })
  it('the required and 20-character rules are switched off for now', () => {
    expect(REFERENCE_REQUIRED).toBe(false)
    expect(validateReference('guild', '')).toBeNull()
    expect(validateReference('guild', 'x'.repeat(30))).toBeNull()
  })
})

describe('regulatoryErrorField', () => {
  it.each([
    ['PNR number is invalid.', 'reference'],
    ['Bank deposit slip number is required.', 'reference'],
    ['Slip number already used.', 'reference'],
    ['Only Uganda Shillings are accepted.', 'currencyGuid'],
    ['Currency not allowed.', 'currencyGuid'],
    ['Amount is not a multiple of the configured rate.', 'amount'],
    ['Payment exceeds the outstanding balance.', 'amount'],
    ['Pay date is required.', 'payDate'],
    ['Application not found.', null],
  ])('"%s" → %s', (msg, field) => {
    expect(regulatoryErrorField(msg)).toBe(field)
  })
  it('a reference error mentioning "exceed" goes to the reference', () => {
    expect(regulatoryErrorField('PNR number must not exceed 20 characters.')).toBe('reference')
  })
})

describe('formatTotalAmount', () => {
  it('separators and at most 2 decimals', () => {
    expect(formatTotalAmount(1234567.891)).toBe('1,234,567.89')
    expect(formatTotalAmount(50000)).toBe('50,000')
  })
})

describe('createRegulatoryPayment / updateRegulatoryPayment', () => {
  const input = { applicationGuid: 'a1', studentGuid: 's1', amount: 10000, currencyGuid: 'c1', payDate: '2026-12-01', pnrNumber: '123' }
  it('NCHE POSTs to /nche/payment-nche and passes back paymentNcheGuid as paymentGuid', async () => {
    post.mockResolvedValue({ paymentNcheGuid: 'p1', amount: 10000, remainingBalance: 30000 })
    const r = await createRegulatoryPayment('nche', input)
    expect(post).toHaveBeenCalledWith('/api/v1/finance/nche/payment-nche', input)
    expect(r).toEqual({ paymentGuid: 'p1', amount: 10000, remainingBalance: 30000 })
  })
  it('Guild POSTs to /guild/payment-guild and passes back paymentGuildGuid', async () => {
    post.mockResolvedValue({ paymentGuildGuid: 'p2', amount: 1, remainingBalance: 0 })
    const r = await createRegulatoryPayment('guild', input)
    expect(post).toHaveBeenCalledWith('/api/v1/finance/guild/payment-guild', input)
    expect(r.paymentGuid).toBe('p2')
  })
  it('edit PUTs to …/payment-{category}/{guid}', async () => {
    put.mockResolvedValue({ paymentNcheGuid: 'p1', amount: 1, remainingBalance: 0 })
    const body = { amount: 1, payDate: '2026-12-01', pnrNumber: null, remarks: null }
    await updateRegulatoryPayment('nche', 'p1', body)
    expect(put).toHaveBeenCalledWith('/api/v1/finance/nche/payment-nche/p1', body)
    put.mockResolvedValue({ paymentGuildGuid: 'p9', amount: 1, remainingBalance: 0 })
    expect((await updateRegulatoryPayment('guild', 'p9', body)).paymentGuid).toBe('p9')
    expect(put).toHaveBeenLastCalledWith('/api/v1/finance/guild/payment-guild/p9', body)
  })
  it('a server error is passed back', async () => {
    post.mockRejectedValue(new Error('Amount is not a multiple of the configured rate.'))
    await expect(createRegulatoryPayment('nche', input)).rejects.toThrow('Amount is not a multiple of the configured rate.')
  })
})

describe('getRegulatoryPaymentHistory', () => {
  it('GETs …/payment-history/{studentGuid}; each row id becomes paymentGuid', async () => {
    get.mockResolvedValue({ items: [{ paymentNcheGuid: 'h1', amount: 5, payDate: '2026-01-01' }], totalPaid: [{ currency: null, totalAmount: 5 }] })
    const r = await getRegulatoryPaymentHistory('nche', 's1')
    expect(get).toHaveBeenCalledWith('/api/v1/finance/nche/payment-history/s1')
    expect(r.items[0]).toEqual({ paymentGuid: 'h1', amount: 5, payDate: '2026-01-01' })
    expect(r.totalPaid).toHaveLength(1)
  })
  it('Guild rows use paymentGuildGuid', async () => {
    get.mockResolvedValue({ items: [{ paymentGuildGuid: 'h2' }], totalPaid: null })
    const r = await getRegulatoryPaymentHistory('guild', 's1')
    expect(get).toHaveBeenCalledWith('/api/v1/finance/guild/payment-history/s1')
    expect(r.items[0].paymentGuid).toBe('h2')
    expect(r.totalPaid).toEqual([])
  })
  it('nothing back → empty list and no totals', async () => {
    get.mockResolvedValue(null)
    expect(await getRegulatoryPaymentHistory('nche', 's1')).toEqual({ items: [], totalPaid: [] })
  })
})

describe('getRegulatorySemesterStatus', () => {
  it('GETs …/semester-status/{applicationGuid}, adding ?studentGuid= when there is one', async () => {
    get.mockResolvedValue([])
    await getRegulatorySemesterStatus('nche', 'a1')
    expect(get).toHaveBeenLastCalledWith('/api/v1/finance/nche/semester-status/a1')
    await getRegulatorySemesterStatus('guild', 'a1', 's 1')
    expect(get).toHaveBeenLastCalledWith('/api/v1/finance/guild/semester-status/a1?studentGuid=s%201')
  })
  it('a failure is passed back as nothing', async () => {
    get.mockRejectedValue(new Error('Application not found'))
    expect(await getRegulatorySemesterStatus('nche', 'a1')).toBeNull()
  })
})

describe('searchNcheStudents', () => {
  it('GETs /students/nche-search with page and pageSize; searchTerm only when typed', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 15 })
    await searchNcheStudents('  Alice ', 2, 15)
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/nche-search?page=2&pageSize=15&searchTerm=Alice')
    await searchNcheStudents('   ', 1, 15)
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/nche-search?page=1&pageSize=15')
  })
  it('nothing back → an empty list', async () => {
    get.mockResolvedValue(null)
    expect(await searchNcheStudents('x', 3, 10)).toEqual({ items: [], totalCount: 0, pageNumber: 3, pageSize: 10 })
  })
})

// ── Discount Allocation ─────────────────────────────────────────────────────

describe('discount status helpers', () => {
  it('labels', () => {
    expect(DISCOUNT_STATUS_LABELS[1]).toBe('Active')
    expect(DISCOUNT_STATUS_LABELS[2]).toBe('Cancelled')
    expect(DISCOUNT_STATUS_LABELS[3]).toBe('Cancelled Immediately')
  })
  const oneSem = { discountStatus: 2, discountEffectiveFromSemesterGuid: 'sem1', discountCancelledAtSemesterGuid: 'sem1' }
  it('a one-semester discount: Cancelled in the semester it started', () => {
    expect(isOneSemesterDiscount(oneSem)).toBe(true)
    expect(isOneSemesterDiscount({ ...oneSem, discountCancelledAtSemesterGuid: 'sem2' })).toBe(false)
    expect(isOneSemesterDiscount({ ...oneSem, discountStatus: 1 })).toBe(false)
    expect(isOneSemesterDiscount({ ...oneSem, discountEffectiveFromSemesterGuid: null, discountCancelledAtSemesterGuid: null })).toBe(false)
  })
  it('Cancelled Immediately is not a one-semester discount', () => {
    expect(isOneSemesterDiscount({ ...oneSem, discountStatus: 3 })).toBe(false)
  })
  it('in force while the student is still in that semester, or when it is unknown', () => {
    expect(oneSemesterDiscountInForce(oneSem, 'sem1')).toBe(true)
    expect(oneSemesterDiscountInForce(oneSem, null)).toBe(true)
    expect(oneSemesterDiscountInForce(oneSem, 'sem2')).toBe(false)
  })
})

describe('student discount requests', () => {
  it('load GETs /students/{guid}/discount', async () => {
    get.mockResolvedValue({ discountGuid: 'd1' })
    expect(await getStudentDiscount('s1')).toEqual({ discountGuid: 'd1' })
    expect(get).toHaveBeenCalledWith('/api/v1/students/s1/discount')
  })
  it('not found → nothing, not an error', async () => {
    get.mockRejectedValue(new AuthError('not_found', 'No discount'))
    expect(await getStudentDiscount('s1')).toBeNull()
  })
  it('any other error is passed back', async () => {
    get.mockRejectedValue(new AuthError('forbidden', 'Denied'))
    await expect(getStudentDiscount('s1')).rejects.toThrow('Denied')
  })
  it('assign POSTs and edit PUTs the details', async () => {
    const payload = { discountGuid: 'd1', calcType: 2, amtPer: 30, cop: null, effectiveFromSemesterGuid: 'sem1', remarks: null }
    await assignStudentDiscount('s1', payload)
    expect(post).toHaveBeenCalledWith('/api/v1/students/s1/discount', payload)
    const upd = { calcType: 2, amtPer: 30, cop: null, remarks: 'x' }
    await updateStudentDiscount('s1', upd)
    expect(put).toHaveBeenCalledWith('/api/v1/students/s1/discount', upd)
  })
  it('cancel POSTs …/discount/cancel?includeCurrentSemester=', async () => {
    await cancelStudentDiscount('s1', true)
    expect(post).toHaveBeenLastCalledWith('/api/v1/students/s1/discount/cancel?includeCurrentSemester=true', null)
    await cancelStudentDiscount('s1', false)
    expect(post).toHaveBeenLastCalledWith('/api/v1/students/s1/discount/cancel?includeCurrentSemester=false', null)
  })
})

// ── Refugee Status ──────────────────────────────────────────────────────────

describe('refugee requests', () => {
  const doc = new File(['x'], 'card.pdf', { type: 'application/pdf' })
  const payload = { studentGuid: 's1', countryGuid: 'c1', refugeeId: 'R-1', remarks: 'UNHCR verified', document: doc }
  const formOf = (m: typeof postForm) => Object.fromEntries((m.mock.calls[0][1] as FormData).entries())

  it('load GETs /students/refugee/{guid}', async () => {
    get.mockResolvedValue({ refugeeId: 'R-1' })
    await getStudentRefugeeDetails('s1')
    expect(get).toHaveBeenCalledWith('/api/v1/students/refugee/s1')
  })
  it('not found → nothing, not an error', async () => {
    get.mockRejectedValue(new AuthError('not_found'))
    expect(await getStudentRefugeeDetails('s1')).toBeNull()
  })
  it('request POSTs a form with CountryGuid, RefugeeId, Remarks and document', async () => {
    await assignRefugeeStatus(payload)
    expect(postForm.mock.calls[0][0]).toBe('/api/v1/students/refugee/s1')
    expect(formOf(postForm)).toEqual({ CountryGuid: 'c1', RefugeeId: 'R-1', Remarks: 'UNHCR verified', document: expect.any(File) })
  })
  it('edit PUTs a form with countryGuid, refugeeId, remarks and document', async () => {
    await updateRefugeeStatus(payload)
    expect(putForm.mock.calls[0][0]).toBe('/api/v1/students/refugee/s1')
    expect(formOf(putForm as unknown as typeof postForm)).toEqual({ countryGuid: 'c1', refugeeId: 'R-1', remarks: 'UNHCR verified', document: expect.any(File) })
  })
  it('remove DELETEs /students/refugee/{guid}', async () => {
    await removeRefugeeStatus('s1')
    expect(del).toHaveBeenCalledWith('/api/v1/students/refugee/s1')
  })
  it('a server error is passed back', async () => {
    postForm.mockRejectedValue(new Error('Refugee ID already used.'))
    await expect(assignRefugeeStatus(payload)).rejects.toThrow('Refugee ID already used.')
  })
})

// ── Advanced Payments ───────────────────────────────────────────────────────

describe('getDefaultFinanceCurrencyGuid', () => {
  const ugx = { currencyGuid: 'ugx', currencyCode: 'UGX', isDefault: 0 }
  const usd = { currencyGuid: 'usd', currencyCode: 'USD', isDefault: 0 }
  it('the default one, else UGX, else the first, else none', () => {
    expect(getDefaultFinanceCurrencyGuid([ugx, { ...usd, isDefault: 1 }])).toBe('usd')
    expect(getDefaultFinanceCurrencyGuid([usd, ugx])).toBe('ugx')
    expect(getDefaultFinanceCurrencyGuid([usd, { currencyGuid: 'eur', currencyCode: 'EUR', isDefault: 0 }])).toBe('usd')
    expect(getDefaultFinanceCurrencyGuid([])).toBe('')
  })
})

describe('advance deposit requests', () => {
  it('the list GETs /advance-payment with page and pageSize', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0 })
    await getPaymentAdvances(2, 10)
    expect(get).toHaveBeenLastCalledWith('/api/v1/finance/advance-payment?page=2&pageSize=10')
  })
  it('student and currency filters are added only when set', async () => {
    get.mockResolvedValue({ items: [], totalCount: 0 })
    await getPaymentAdvances(1, 10, 's1', { currencyGuids: ['c1'] })
    expect(get).toHaveBeenLastCalledWith('/api/v1/finance/advance-payment?page=1&pageSize=10&studentGuid=s1&currencyGuid=c1')
    await getPaymentAdvances(1, 10, null, { currencyGuids: [], search: '' })
    expect(get).toHaveBeenLastCalledWith('/api/v1/finance/advance-payment?page=1&pageSize=10')
  })
  it('nothing back → an empty page', async () => {
    get.mockResolvedValue(null)
    const r = await getPaymentAdvances(1, 10)
    expect(r.items).toEqual([])
    expect(r.totalCount).toBe(0)
  })
  it('a new deposit POSTs /advance-payment', async () => {
    const input = { applicationGuid: 'a1', studentGuid: 's1', amount: 5, currencyGuid: 'c1', receiptBookGuid: 'rb', payDate: '2026-12-01', payType: 1, procBankGuid: null, remarks: null }
    await createAdvanceDeposit(input)
    expect(post).toHaveBeenCalledWith('/api/v1/finance/advance-payment', input)
  })
  it('an edit PUTs /advance-payment/{guid}', async () => {
    const input = { amount: 5, payDate: '2026-12-01', bankGuid: null, remarks: null }
    await updateAdvanceDeposit('g 1', input)
    expect(put).toHaveBeenCalledWith('/api/v1/finance/advance-payment/g%201', input)
  })
  it('a server error is passed back', async () => {
    put.mockRejectedValue(new Error('Cash payments must be dated today.'))
    await expect(updateAdvanceDeposit('g1', { amount: 5, payDate: '2026-12-01', bankGuid: null, remarks: null })).rejects.toThrow('Cash payments must be dated today.')
  })
})
