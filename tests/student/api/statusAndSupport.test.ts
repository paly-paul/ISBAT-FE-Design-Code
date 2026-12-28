// Status, Approvals, Discounts & Support APIs:
// learningMode, refugee, sponsor, studentDiscount, specialization,
// serviceCategories, serviceTickets, examGrievances.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPostForm: vi.fn(),
  apiPut: vi.fn(),
  apiPutForm: vi.fn(),
  apiDelete: vi.fn(),
}))

import { apiDelete, apiGet, apiPost, apiPostForm, apiPut, apiPutForm, AuthError } from '@/lib/api/client'
import { getExamGrievance, getExamGrievances, getGrievanceStatuses, updateExamGrievanceStatus } from '@/lib/api/student/examGrievances'
import { applyLearningModeChange, approveLearningModeChange, getLearningModeOptions, getLearningModeReport, getPendingLearningModeApprovals, getStudentLearningModeDetail } from '@/lib/api/student/learningMode'
import { approveRefugeeStatus, assignRefugeeStatus, getEligibleStudents, getPendingRefugeeApprovals, getRefugeeStudents, getStudentRefugeeDetails, removeRefugeeStatus, updateRefugeeStatus } from '@/lib/api/student/refugee'
import { createServiceCategory, deleteServiceCategory, getServiceCategories, getServiceCategoryDropdown, updateServiceCategory } from '@/lib/api/student/serviceCategories'
import { getServiceTicket, getServiceTicketQueue, getTicketStatuses, updateServiceTicket } from '@/lib/api/student/serviceTickets'
import { assignSpecialization, getSpecializationBatchesByIntake, getSpecializationBatchContext, getSpecializationStudentsInBatch } from '@/lib/api/student/specialization'
import { assignSponsorCategory, createSponsorCategory, deleteSponsorCategory, getSponsorCategories, getSponsorCategoriesDropdown, getSponsorDetails, updateSponsorCategory } from '@/lib/api/student/sponsor'
import { assignStudentDiscount, cancelStudentDiscount, getActiveAssignmentCount, getStudentDiscount, updateStudentDiscount } from '@/lib/api/student/studentDiscount'

const get = vi.mocked(apiGet)
const post = vi.mocked(apiPost)
const postForm = vi.mocked(apiPostForm)
const put = vi.mocked(apiPut)
const putForm = vi.mocked(apiPutForm)
const del = vi.mocked(apiDelete)

beforeEach(() => {
  for (const m of [get, post, postForm, put, putForm, del]) m.mockReset()
})

describe('learningMode.ts', () => {
  it('uses approval-view path when requested, trims/slices report search to 50 chars, and submits multipart apply', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce({}).mockResolvedValueOnce({}).mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await expect(getLearningModeOptions()).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/students/learning-mode/options')

    await getStudentLearningModeDetail('s1')
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/learning-mode/s1')
    await getStudentLearningModeDetail('s1', true)
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/students/learning-mode/s1/approval-view')

    await getPendingLearningModeApprovals('  011240 ', 2, 25)
    expect(get).toHaveBeenNthCalledWith(4, '/api/v1/students/learning-mode/pending-approvals?pageNumber=2&pageSize=25&search=011240')

    const longSearch = 'x'.repeat(65)
    await getLearningModeReport({ campusGuid: 'c1', learningMode: 2, intakeGuid: 'in1', learningModeChangeStatus: 1, search: longSearch }, 1, 10)
    const url = new URL(get.mock.calls[4][0], 'http://x')
    expect(url.pathname).toBe('/api/v1/students/learning-mode/report')
    expect(url.searchParams.get('search')).toHaveLength(50)

    const doc = new File(['pdf'], 'letter.pdf', { type: 'application/pdf' })
    postForm.mockResolvedValueOnce({ studentGuid: 's1' })
    await applyLearningModeChange('s1', { requestedLearningMode: 3, remarks: '   ', document: doc })
    expect(postForm).toHaveBeenCalledWith('/api/v1/students/learning-mode/s1/apply', expect.any(FormData))
    const fd = postForm.mock.calls[0][1] as FormData
    expect(fd.get('requestedLearningMode')).toBe('3')
    expect(fd.get('remarks')).toBeNull()
    expect(fd.get('document')).toBe(doc)

    post.mockResolvedValueOnce({ studentGuid: 's1' })
    await approveLearningModeChange('s1')
    expect(post).toHaveBeenCalledWith('/api/v1/students/learning-mode/s1/approve', {})
  })
})

describe('refugee.ts', () => {
  it('treats not_found as null while rethrowing other errors, and preserves PascalCase POST vs camelCase PUT FormData keys', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await expect(getEligibleStudents()).resolves.toEqual([])
    await expect(getRefugeeStudents()).resolves.toEqual([])

    get.mockRejectedValueOnce(new AuthError('not_found', 'Missing'))
    await expect(getStudentRefugeeDetails('s1')).resolves.toBeNull()
    get.mockRejectedValueOnce(new AuthError('forbidden', 'Blocked', undefined, 403))
    await expect(getStudentRefugeeDetails('s1', true)).rejects.toThrow('Blocked')
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/refugee/s1/approval-view')

    const doc = new File(['doc'], 'id.pdf')
    postForm.mockResolvedValueOnce({ studentGuid: 's1' })
    await assignRefugeeStatus({ studentGuid: 's1', countryGuid: 'cg1', refugeeId: 'REF-1', remarks: 'Verified', document: doc })
    expect(postForm).toHaveBeenCalledWith('/api/v1/students/refugee/s1', expect.any(FormData))
    const postFd = Object.fromEntries((postForm.mock.calls[0][1] as FormData).entries())
    expect(postFd).toEqual({ CountryGuid: 'cg1', RefugeeId: 'REF-1', Remarks: 'Verified', document: doc })

    putForm.mockResolvedValueOnce({ studentGuid: 's1' })
    await updateRefugeeStatus({ studentGuid: 's1', countryGuid: 'cg1', refugeeId: 'REF-2', remarks: 'Updated', document: doc })
    expect(putForm).toHaveBeenCalledWith('/api/v1/students/refugee/s1', expect.any(FormData))
    const putFd = Object.fromEntries((putForm.mock.calls[0][1] as FormData).entries())
    expect(putFd).toEqual({ countryGuid: 'cg1', refugeeId: 'REF-2', remarks: 'Updated', document: doc })

    get.mockResolvedValueOnce(null)
    await getPendingRefugeeApprovals('REF-2', 1, 20)
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/refugee/pending-approvals?pageNumber=1&pageSize=20&search=REF-2')

    post.mockResolvedValueOnce({ studentGuid: 's1' })
    await approveRefugeeStatus('s1')
    expect(post).toHaveBeenCalledWith('/api/v1/students/refugee/s1/approve', {})

    del.mockResolvedValueOnce(undefined)
    await removeRefugeeStatus('s1')
    expect(del).toHaveBeenCalledWith('/api/v1/students/refugee/s1')
  })
})

describe('sponsor.ts', () => {
  it('normalizes dropdown rows from alternate guid/name keys, treats 404 sponsor as null, and propagates 401 unauthorized', async () => {
    get.mockResolvedValueOnce(null)
    await expect(getSponsorCategories(2, 10)).resolves.toEqual({ items: [], totalCount: 0, pageNumber: 2, pageSize: 10 })
    expect(get).toHaveBeenCalledWith('/api/v1/students/sponsor-categories?page=2&pageSize=10')

    get.mockResolvedValueOnce([
      { guid: 'g1', name: 'HEC' },
      { sponsorCategoryGuid: 'g2', category: 'SELF' },
      { category: 'NO_GUID' },
    ])
    await expect(getSponsorCategoriesDropdown('  h e c ')).resolves.toEqual([
      { sponsorCategoryGuid: 'g1', category: 'HEC' },
      { sponsorCategoryGuid: 'g2', category: 'SELF' },
    ])
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/sponsor-categories/dropdown?search=h%20e%20c')

    get.mockRejectedValueOnce(new AuthError('not_found', 'None', undefined, 404))
    await expect(getSponsorDetails('s1')).resolves.toBeNull()
    get.mockRejectedValueOnce(new AuthError('unauthorized', 'Campus restricted', undefined, 401))
    await expect(getSponsorDetails('s1')).rejects.toThrow('Campus restricted')

    post.mockResolvedValueOnce({ sponsorCategoryGuid: 'g1' })
    await createSponsorCategory({ category: 'HEC', mandatoryFeeCheck: 1 })
    put.mockResolvedValueOnce({ sponsorCategoryGuid: 'g1' })
    await updateSponsorCategory('g1', { category: 'HEC2', mandatoryFeeCheck: 0 })
    del.mockResolvedValueOnce(undefined)
    await deleteSponsorCategory('g1')
    post.mockResolvedValueOnce({})
    await assignSponsorCategory('s1', 'g1')
    expect(post).toHaveBeenLastCalledWith('/api/v1/students/sponsor-assignment/s1/sponsor-assignment', { sponsorCategoryGuid: 'g1' })
  })
})

describe('studentDiscount.ts', () => {
  it('maps not_found to null and sends explicit includeCurrentSemester on cancel', async () => {
    get.mockRejectedValueOnce(new AuthError('not_found'))
    await expect(getStudentDiscount('s1')).resolves.toBeNull()

    post.mockResolvedValueOnce({ discountGuid: 'd1' })
    await assignStudentDiscount('s1', { discountGuid: 'd1', calcType: 2, amtPer: 15, effectiveFromSemesterGuid: 'sem1', remarks: 'Merit' })
    expect(post).toHaveBeenCalledWith('/api/v1/students/s1/discount', { discountGuid: 'd1', calcType: 2, amtPer: 15, effectiveFromSemesterGuid: 'sem1', remarks: 'Merit' })

    put.mockResolvedValueOnce({ discountGuid: 'd1' })
    await updateStudentDiscount('s1', { calcType: 1, amtPer: 500000 })
    expect(put).toHaveBeenCalledWith('/api/v1/students/s1/discount', { calcType: 1, amtPer: 500000 })

    post.mockResolvedValueOnce({})
    await cancelStudentDiscount('s1', true)
    expect(post).toHaveBeenLastCalledWith('/api/v1/students/s1/discount/cancel?includeCurrentSemester=true', null)

    get.mockResolvedValueOnce(4)
    await expect(getActiveAssignmentCount('d1')).resolves.toBe(4)
    expect(get).toHaveBeenLastCalledWith('/api/v1/students/discounts/d1/active-assignment-count')
  })
})

describe('specialization.ts', () => {
  it('hits intake batches, batch context/students, and specialization assign endpoints', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce({ batchGuid: 'b1', streams: [] }).mockResolvedValueOnce(null)
    await expect(getSpecializationBatchesByIntake('in1', '  BSC ')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(1, '/api/v1/students/specialization/batches?intakeGuid=in1&search=BSC')

    await getSpecializationBatchContext('b1')
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/specialization/batches/b1/context')

    await expect(getSpecializationStudentsInBatch('b1')).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/students/specialization/batches/b1/students')

    post.mockResolvedValueOnce(true)
    await assignSpecialization({ batchGuid: 'b1', streamGuid: 'st1', studentGuids: ['s1', 's2'] })
    expect(post).toHaveBeenCalledWith('/api/v1/students/specialization/assign', { batchGuid: 'b1', streamGuid: 'st1', studentGuids: ['s1', 's2'] })
  })
})

describe('serviceCategories.ts, serviceTickets.ts & examGrievances.ts', () => {
  it('handles service category CRUD and ticket queue/detail/update', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    await expect(getServiceCategories(1, 25)).resolves.toEqual({ items: [], totalCount: 0, page: 1, pageSize: 25 })
    await expect(getServiceCategoryDropdown()).resolves.toEqual([])
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/service-categories/dropdown')
    post.mockResolvedValueOnce({ serviceCategoryGuid: 'sc1', categoryName: 'IT' })
    await createServiceCategory({ categoryName: 'IT' })
    put.mockResolvedValueOnce({ serviceCategoryGuid: 'sc1', categoryName: 'Library' })
    await updateServiceCategory('sc1', { categoryName: 'Library' })
    del.mockResolvedValueOnce(undefined)
    await deleteServiceCategory('sc1')

    get.mockReset()
    get.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({ ticketGuid: 't1' })
    await expect(getTicketStatuses()).resolves.toEqual([])
    await expect(getServiceTicketQueue({ status: 1, categoryGuid: 'sc1', page: 2, pageSize: 10 })).resolves.toEqual({
      items: [], totalCount: 0, pageNumber: 2, pageSize: 10,
    })
    expect(get).toHaveBeenNthCalledWith(2, '/api/v1/students/service-tickets?page=2&pageSize=10&status=1&categoryGuid=sc1')
    await getServiceTicket('t1')
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/students/service-tickets/t1')

    put.mockResolvedValueOnce({ ticketGuid: 't1' })
    await updateServiceTicket('t1', { serviceCategoryGuid: 'sc1', status: 'Closed', responseText: 'Resolved' })
    expect(put).toHaveBeenLastCalledWith('/api/v1/students/service-tickets/t1', { serviceCategoryGuid: 'sc1', status: 'Closed', responseText: 'Resolved' })
  })

  it('calls exam grievance status, list (slicing search to 100 chars), detail, and update endpoints', async () => {
    get.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({ grievanceGuid: 'g1' })
    await expect(getGrievanceStatuses()).resolves.toEqual([])
    const search = 'a'.repeat(130)
    const empty = await getExamGrievances({ intakeGuid: 'in1', status: 'Active', paymentStatus: 'NotPaid', search, page: 1, pageSize: 10 })
    expect(empty.summary).toEqual({ active: 0, open: 0, inProgress: 0, pending: 0, closed: 0, all: 0 })
    const url = new URL(get.mock.calls[1][0], 'http://x')
    expect(url.pathname).toBe('/api/v1/students/exam-grievances')
    expect(url.searchParams.get('search')).toHaveLength(100)

    await getExamGrievance('g1')
    expect(get).toHaveBeenNthCalledWith(3, '/api/v1/students/exam-grievances/g1')

    put.mockResolvedValueOnce({ grievanceGuid: 'g1', status: 2, statusName: 'Closed', emailQueued: true })
    await updateExamGrievanceStatus('g1', { status: 2, response: 'Checked script.' })
    expect(put).toHaveBeenCalledWith('/api/v1/students/exam-grievances/g1/status', { status: 2, response: 'Checked script.' })
  })
})
