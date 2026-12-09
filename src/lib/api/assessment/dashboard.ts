import { apiGet } from '../client'
import { extractApiErrorMessage } from '@/lib/errorMessages'
import { appendGuidParam } from './queryParams'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Split Assessment & Lecturer Dashboard endpoints:
// Assessment Dashboard (Admin / Registrar / Dean):
// 1. GET /api/v1/assessment/assessment-overview
// 2. GET /api/v1/assessment/assessment-overview/lecturers
// 3. GET /api/v1/assessment/assessment-overview/pending-questions
// 4. GET /api/v1/assessment/assessment-overview/pending-lecturers
// 5. GET /api/v1/assessment/hall-ticket-dashboard
// 6. GET /api/v1/assessment/resit-dashboard
//
// Lecturer Dashboard (Lecturers):
// 7. GET /api/v1/assessment/lecturer-dashboard

export type DashboardExamType = 1 | 2 | 5
export type DashboardPublishStatus = 0 | 1
export type DashboardTermFilter = 1 | 2

export interface DashboardScheduleFilters {
  courseUnitGuid?: string
  examType?: DashboardExamType
  publishStatus?: DashboardPublishStatus
}

export interface QuestionPendingItemDto {
  courseUnitGuid: string
  courseUnitCode: string | null
  courseUnitName: string | null
  uploadedCount: number
  requiredCount: number
}

export interface UeQuestionLevelPendingDto {
  level: number
  uploadedCount: number
  requiredCount: number
}

export interface UeQuestionPendingItemDto {
  courseUnitGuid: string
  courseUnitCode: string | null
  courseUnitName: string | null
  part: number // 0: Theory, 1: Practical
  levels: UeQuestionLevelPendingDto[]
}

function buildDashboardScheduleParams(
  filters?: DashboardScheduleFilters,
  base?: Record<string, string>,
): URLSearchParams {
  const params = new URLSearchParams(base)
  appendGuidParam(params, 'courseUnitGuid', filters?.courseUnitGuid)
  if (filters?.examType === 1 || filters?.examType === 2 || filters?.examType === 5) {
    params.append('examType', String(filters.examType))
  }
  if (filters?.publishStatus === 0 || filters?.publishStatus === 1) {
    params.append('publishStatus', String(filters.publishStatus))
  }
  return params
}

// ---------------------------------------------------------------------------
// 1. Assessment Overview Totals (Admin, Registrar, Dean)
// ---------------------------------------------------------------------------
export interface AssessmentOverviewDto {
  academicIntakeGuid: string
  isUniversityWide: boolean
  facultyGuids: string[]
  cwSubmissionPendingCount: number
  classTestSubmissionPendingCount: number
  cwEvaluationPendingCount: number
  ueQpAwaitingVettingCount: number
}

export function getAssessmentOverview(): Promise<AssessmentOverviewDto> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      academicIntakeGuid: 'de6d9dfa-5634-4a87-88b7-7e8d2e93b4e2',
      isUniversityWide: true,
      facultyGuids: [],
      cwSubmissionPendingCount: 6534,
      classTestSubmissionPendingCount: 87,
      cwEvaluationPendingCount: 2181,
      ueQpAwaitingVettingCount: 62,
    })
  }
  return apiGet<AssessmentOverviewDto>('/api/v1/assessment/assessment-overview')
}

// ---------------------------------------------------------------------------
// 2. Lecturer Dropdown & Selected Lecturer Pending Questions (Admin / Registrar)
// ---------------------------------------------------------------------------
export interface AssessmentLecturerFilterParams {
  search?: string
  campusGuid?: string
  facultyGuid?: string
  term?: DashboardTermFilter
}

export interface AssessmentLecturerOption {
  lecturerGuid: string
  lecturerName: string | null
}

export function getAssessmentLecturers(
  filters?: AssessmentLecturerFilterParams,
): Promise<AssessmentLecturerOption[]> {
  if (MOCK_AUTH) {
    const all: AssessmentLecturerOption[] = [
      { lecturerGuid: '6f1c2a9e-3b7d-4e58-9a21-0c5d8e4f7b13', lecturerName: 'JANE DOE' },
      { lecturerGuid: '9a2b3c4d-5e6f-4789-8012-3456789abcde', lecturerName: 'DR. RONALD SSEKIBUULE' },
    ]
    const q = filters?.search?.trim().toLowerCase() ?? ''
    return Promise.resolve(q ? all.filter(l => (l.lecturerName ?? '').toLowerCase().includes(q)) : all)
  }
  const params = new URLSearchParams()
  if (filters?.search?.trim()) params.set('search', filters.search.trim())
  appendGuidParam(params, 'campusGuid', filters?.campusGuid)
  appendGuidParam(params, 'facultyGuid', filters?.facultyGuid)
  if (filters?.term === 1 || filters?.term === 2) {
    params.set('term', String(filters.term))
  }
  const qs = params.toString()
  return apiGet<AssessmentLecturerOption[] | null>(
    `/api/v1/assessment/assessment-overview/lecturers${qs ? `?${qs}` : ''}`,
  ).then(data => (Array.isArray(data) ? data : []))
}

export interface LecturerPendingQuestionsParams {
  lecturerGuid: string
  campusGuid?: string
  facultyGuid?: string
  courseUnitGuid?: string
  term?: DashboardTermFilter
  type?: DashboardExamType
}

export interface LecturerPendingQuestionsDto {
  lecturerGuid: string
  lecturerName: string | null
  classTestQuestionsPending: QuestionPendingItemDto[] | null
  courseworkQuestionsPending: QuestionPendingItemDto[] | null
  universityExamQuestionsPending: UeQuestionPendingItemDto[] | null
}

export function getLecturerPendingQuestions(
  paramsInput: LecturerPendingQuestionsParams,
): Promise<LecturerPendingQuestionsDto> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      lecturerGuid: paramsInput.lecturerGuid,
      lecturerName: 'JANE DOE',
      classTestQuestionsPending: paramsInput.type && paramsInput.type !== 1
        ? []
        : [
            {
              courseUnitGuid: '383eaf93-1188-4fdd-a3e7-6c44ca4b7772',
              courseUnitCode: 'BIT103',
              courseUnitName: 'Security',
              uploadedCount: 30,
              requiredCount: 60,
            },
          ],
      courseworkQuestionsPending: [],
      universityExamQuestionsPending: paramsInput.type && paramsInput.type !== 5
        ? []
        : [
            {
              courseUnitGuid: '7bdf1ec0-b9fd-4180-b406-6afb1c060b53',
              courseUnitCode: 'BIT101',
              courseUnitName: 'Networks',
              part: 0,
              levels: [
                { level: 1, uploadedCount: 4, requiredCount: 10 },
                { level: 2, uploadedCount: 6, requiredCount: 6 },
                { level: 3, uploadedCount: 0, requiredCount: 2 },
              ],
            },
          ],
    })
  }

  const params = new URLSearchParams()
  appendGuidParam(params, 'lecturerGuid', paramsInput.lecturerGuid)
  appendGuidParam(params, 'campusGuid', paramsInput.campusGuid)
  appendGuidParam(params, 'facultyGuid', paramsInput.facultyGuid)
  appendGuidParam(params, 'courseUnitGuid', paramsInput.courseUnitGuid)
  if (paramsInput.term === 1 || paramsInput.term === 2) {
    params.set('term', String(paramsInput.term))
  }
  if (paramsInput.type === 1 || paramsInput.type === 2 || paramsInput.type === 5) {
    params.set('type', String(paramsInput.type))
  }
  return apiGet<LecturerPendingQuestionsDto>(
    `/api/v1/assessment/assessment-overview/pending-questions?${params.toString()}`,
  )
}

// ---------------------------------------------------------------------------
// 2b. Combined Paginated Pending Lecturers (Admin / Registrar)
// ---------------------------------------------------------------------------
export interface PendingLecturerCountDto {
  uploadedCount: number
  requiredCount: number
}

export interface PendingLecturerUePartDto {
  part: number // 0: Theory, 1: Practical
  levels: UeQuestionLevelPendingDto[]
}

export interface PendingLecturerUnitDto {
  courseUnitGuid: string
  courseUnitCode: string | null
  courseUnitName: string | null
  classTest: PendingLecturerCountDto | null
  coursework: PendingLecturerCountDto | null
  universityExam: PendingLecturerUePartDto[]
}

export interface PendingLecturerItemDto {
  lecturerGuid: string
  lecturerName: string | null
  units: PendingLecturerUnitDto[]
}

export interface PendingLecturersPagedDto {
  items: PendingLecturerItemDto[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export interface PendingLecturersResponseDto {
  lecturers: PendingLecturersPagedDto
  pendingUnitCount: number
}

export interface PendingLecturersParams {
  page?: number
  pageSize?: number
  search?: string
  type?: DashboardExamType
  term?: DashboardTermFilter
  campusGuid?: string
  facultyGuid?: string
}

export function getPendingLecturers(
  paramsInput?: PendingLecturersParams,
): Promise<PendingLecturersResponseDto> {
  const safePage = Math.max(1, Math.trunc(paramsInput?.page ?? 1) || 1)
  const safePageSize = Math.min(100, Math.max(1, Math.trunc(paramsInput?.pageSize ?? 10) || 10))

  if (MOCK_AUTH) {
    const sample: PendingLecturerItemDto[] = [
      {
        lecturerGuid: '291fdcf0-7386-4516-96e3-0eef0931c0a6',
        lecturerName: 'HERBERT BULEGA',
        units: [
          {
            courseUnitGuid: '2fc3aa46-c6f5-42a2-a16e-1e7b3a237707',
            courseUnitCode: 'DMA2221',
            courseUnitName: 'Lighting and Rendering',
            classTest: null,
            coursework: null,
            universityExam: [
              {
                part: 0,
                levels: [
                  { level: 1, uploadedCount: 0, requiredCount: 10 },
                  { level: 2, uploadedCount: 0, requiredCount: 6 },
                  { level: 3, uploadedCount: 0, requiredCount: 2 },
                ],
              },
            ],
          },
          {
            courseUnitGuid: '02ca8bd3-c270-4a6b-be3e-a315a9ec5137',
            courseUnitCode: 'DSE2117',
            courseUnitName: 'Programming - Lab2',
            classTest: { uploadedCount: 30, requiredCount: 60 },
            coursework: { uploadedCount: 1, requiredCount: 2 },
            universityExam: [
              {
                part: 1,
                levels: [{ level: 1, uploadedCount: 0, requiredCount: 2 }],
              },
            ],
          },
        ],
      },
      {
        lecturerGuid: '6f1c2a9e-3b7d-4e58-9a21-0c5d8e4f7b13',
        lecturerName: 'JANE DOE',
        units: [
          {
            courseUnitGuid: '383eaf93-1188-4fdd-a3e7-6c44ca4b7772',
            courseUnitCode: 'BIT103',
            courseUnitName: 'Security',
            classTest: { uploadedCount: 30, requiredCount: 60 },
            coursework: null,
            universityExam: [],
          },
        ],
      },
    ]

    const q = paramsInput?.search?.trim().toLowerCase() ?? ''
    const typeFilter = paramsInput?.type
    const filtered = sample
      .map(lec => {
        const unitsForType = lec.units.filter(u => {
          if (typeFilter === 1) return u.classTest !== null
          if (typeFilter === 2) return u.coursework !== null
          if (typeFilter === 5) return u.universityExam.length > 0
          return true
        })
        return { ...lec, units: unitsForType }
      })
      .filter(lec => {
        if (lec.units.length === 0) return false
        if (!q) return true
        const nameMatch = (lec.lecturerName ?? '').toLowerCase().includes(q)
        const unitMatch = lec.units.some(
          u =>
            (u.courseUnitCode ?? '').toLowerCase().includes(q) ||
            (u.courseUnitName ?? '').toLowerCase().includes(q),
        )
        return nameMatch || unitMatch
      })

    const start = (safePage - 1) * safePageSize
    const pagedItems = filtered.slice(start, start + safePageSize)
    const pendingUnitCount = filtered.reduce((acc, l) => acc + l.units.length, 0)

    return Promise.resolve({
      lecturers: {
        items: pagedItems,
        totalCount: filtered.length,
        pageNumber: safePage,
        pageSize: safePageSize,
      },
      pendingUnitCount,
    })
  }

  const params = new URLSearchParams({
    page: String(safePage),
    pageSize: String(safePageSize),
  })
  if (paramsInput?.search?.trim()) params.set('search', paramsInput.search.trim())
  if (paramsInput?.type === 1 || paramsInput?.type === 2 || paramsInput?.type === 5) {
    params.set('type', String(paramsInput.type))
  }
  if (paramsInput?.term === 1 || paramsInput?.term === 2) {
    params.set('term', String(paramsInput.term))
  }
  appendGuidParam(params, 'campusGuid', paramsInput?.campusGuid)
  appendGuidParam(params, 'facultyGuid', paramsInput?.facultyGuid)

  return apiGet<PendingLecturersResponseDto>(
    `/api/v1/assessment/assessment-overview/pending-lecturers?${params.toString()}`,
  )
}

// ---------------------------------------------------------------------------
// 3. Hall Ticket Dashboard (Intake-wide summary)
// ---------------------------------------------------------------------------
export interface HallTicketTermCount {
  term: number // 1 or 2
  issuedCount: number
  pendingCount: number
  requiredFeePercent?: number
}

export interface HallTicketDashboardDto {
  academicIntakeGuid: string
  registeredStudentCount: number
  terms: HallTicketTermCount[]
}

export function getHallTicketDashboard(): Promise<HallTicketDashboardDto> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      academicIntakeGuid: 'de6d9dfa-5634-4a87-88b7-7e8d2e93b4e2',
      registeredStudentCount: 2410,
      terms: [
        { term: 1, issuedCount: 1420, pendingCount: 990, requiredFeePercent: 50 },
        { term: 2, issuedCount: 310, pendingCount: 2100, requiredFeePercent: 100 },
      ],
    })
  }
  return apiGet<HallTicketDashboardDto>('/api/v1/assessment/hall-ticket-dashboard')
}

// ---------------------------------------------------------------------------
// 4. Resit Dashboard (Resit window & paged exam schedule summary)
// ---------------------------------------------------------------------------
export interface ScheduledResitExamItem {
  examType: number // 1: class test, 2: coursework, 5: university exam
  scheduleGuid: string
  courseUnitGuid: string | null
  courseUnitCode: string | null
  courseUnitName: string | null
  startDateTime: string | null
  endDateTime: string | null
  publishStatus: number // 0: unpublished, 1: published
}

export interface ScheduledResitExamsPaged {
  items: ScheduledResitExamItem[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export interface ResitDashboardDto {
  academicIntakeGuid: string
  resitConfigGuid: string
  refCode: string | null
  applicationOpenDate: string | null
  applicationCloseDate: string | null
  registeredStudentCount: number
  registeredCourseUnitCount: number
  feeClearedStudentCount: number
  feeClearedCourseUnitCount: number
  scheduledExams: ScheduledResitExamsPaged
}

export function getResitDashboard(
  page = 1,
  pageSize = 10,
  filters?: DashboardScheduleFilters,
): Promise<ResitDashboardDto> {
  const safePage = Math.max(1, page)
  const safePageSize = Math.min(100, Math.max(1, pageSize))
  if (MOCK_AUTH) {
    return Promise.resolve({
      academicIntakeGuid: 'de6d9dfa-5634-4a87-88b7-7e8d2e93b4e2',
      resitConfigGuid: '281240df-0e06-46dd-9cdb-119745e65f03',
      refCode: 'Resit SPRING 2026',
      applicationOpenDate: '2026-01-06T00:00:00',
      applicationCloseDate: '2026-03-13T00:00:00',
      registeredStudentCount: 541,
      registeredCourseUnitCount: 474,
      feeClearedStudentCount: 334,
      feeClearedCourseUnitCount: 373,
      scheduledExams: {
        items: [
          {
            examType: 5,
            scheduleGuid: '6f1c7a52-0c3e-4a0b-9d5e-2a3f8c1b7d10',
            courseUnitGuid: '383eaf93-1188-4fdd-a3e7-6c44ca4b7772',
            courseUnitCode: 'BIT101',
            courseUnitName: 'Networks',
            startDateTime: '2026-11-12T09:00:00',
            endDateTime: '2026-11-12T12:00:00',
            publishStatus: 1,
          },
          {
            examType: 2,
            scheduleGuid: '6f1c7a52-0c3e-4a0b-9d5e-2a3f8c1b7d11',
            courseUnitGuid: null,
            courseUnitCode: null,
            courseUnitName: null,
            startDateTime: '2026-11-20T09:00:00',
            endDateTime: '2026-11-20T17:00:00',
            publishStatus: 0,
          },
        ],
        totalCount: 2,
        pageNumber: safePage,
        pageSize: safePageSize,
      },
    })
  }
  const params = buildDashboardScheduleParams(filters, {
    page: String(safePage),
    pageSize: String(safePageSize),
  })
  return apiGet<ResitDashboardDto>(`/api/v1/assessment/resit-dashboard?${params.toString()}`)
}

// ---------------------------------------------------------------------------
// 5. Lecturer Dashboard (/assessment/lecturer-dashboard)
// ---------------------------------------------------------------------------
export interface LecturerScheduleItem {
  scheduleType: number // 1: class test, 2: coursework, 5: university exam
  scheduleGuid: string
  number: number | null // class test / coursework number, null for UE
  courseUnitGuid: string | null
  courseUnitCode: string | null
  courseUnitName: string | null
  startDateTime: string
  endDateTime: string | null
  maxMark: number | null
  publishStatus: number // 0: unpublished, 1: published
}

export interface LecturerDashboardDto {
  academicIntakeGuid: string
  cwSubmissionPendingCount: number
  classTestSubmissionPendingCount: number
  cwEvaluationPendingCount: number
  ueQpAwaitingVettingCount: number
  schedules: LecturerScheduleItem[]
  classTestQuestionsPending: QuestionPendingItemDto[] | null
  courseworkQuestionsPending: QuestionPendingItemDto[] | null
  universityExamQuestionsPending: UeQuestionPendingItemDto[] | null
}

export function getLecturerDashboard(filters?: DashboardScheduleFilters): Promise<LecturerDashboardDto> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      academicIntakeGuid: 'de6d9dfa-5634-4a87-88b7-7e8d2e93b4e2',
      cwSubmissionPendingCount: 236,
      classTestSubmissionPendingCount: 0,
      cwEvaluationPendingCount: 53,
      ueQpAwaitingVettingCount: 5,
      schedules: [
        {
          scheduleType: 1,
          scheduleGuid: 'c1e6a7d2-5b0f-4b0e-8f0a-6b1d2f7a9e31',
          number: 1,
          courseUnitGuid: '383eaf93-1188-4fdd-a3e7-6c44ca4b7772',
          courseUnitCode: 'BIT103',
          courseUnitName: 'Security',
          startDateTime: '2026-10-27T10:00:00',
          endDateTime: '2026-10-27T11:00:00',
          maxMark: 20,
          publishStatus: 1,
        },
        {
          scheduleType: 5,
          scheduleGuid: 'c1e6a7d2-5b0f-4b0e-8f0a-6b1d2f7a9e32',
          number: null,
          courseUnitGuid: '7bdf1ec0-b9fd-4180-b406-6afb1c060b53',
          courseUnitCode: 'BIT101',
          courseUnitName: 'Networks',
          startDateTime: '2026-11-12T09:00:00',
          endDateTime: '2026-11-12T12:00:00',
          maxMark: 100,
          publishStatus: 0,
        },
      ],
      classTestQuestionsPending: [
        {
          courseUnitGuid: '383eaf93-1188-4fdd-a3e7-6c44ca4b7772',
          courseUnitCode: 'BIT103',
          courseUnitName: 'Security',
          uploadedCount: 30,
          requiredCount: 60,
        },
      ],
      courseworkQuestionsPending: [],
      universityExamQuestionsPending: [
        {
          courseUnitGuid: '7bdf1ec0-b9fd-4180-b406-6afb1c060b53',
          courseUnitCode: 'BIT101',
          courseUnitName: 'Networks',
          part: 0,
          levels: [
            { level: 1, uploadedCount: 4, requiredCount: 10 },
            { level: 2, uploadedCount: 6, requiredCount: 6 },
            { level: 3, uploadedCount: 0, requiredCount: 2 },
          ],
        },
      ],
    })
  }
  const params = buildDashboardScheduleParams(filters)
  const qs = params.toString()
  return apiGet<LecturerDashboardDto>(`/api/v1/assessment/lecturer-dashboard${qs ? `?${qs}` : ''}`)
}

// ---------------------------------------------------------------------------
// Shared Dashboard Error Classifiers
// ---------------------------------------------------------------------------
export function isDashboardForbiddenError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: string; status?: number; message?: string }
  return (
    e.code === 'forbidden' ||
    e.status === 403 ||
    /\b403\b|forbidden/i.test(e.message ?? '')
  )
}

export function isNoCurrentIntakeError(err: unknown): boolean {
  return /no current academic intake is set/i.test(extractApiErrorMessage(err, ''))
}

export function isNoActiveResitWindowError(err: unknown): boolean {
  return /no active window/i.test(extractApiErrorMessage(err, ''))
}
