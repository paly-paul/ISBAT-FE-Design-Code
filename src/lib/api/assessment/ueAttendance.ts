import { apiGet, apiPost } from '../client'

export interface UeAttendanceInitDto {
  programs: { programGuid: string; programCode: string; programName: string }[]
  intakes: { intakeGuid: string; intakeCode: number; description: string; currentIntake: boolean }[]
}

export interface UeAttendanceSemesterDto {
  semesterGuid: string
  semName: string
}

export interface UeAttendanceUnitDto {
  courseUnitGuid: string
  courseUnitName: string
  courseUnitCode: string
  semesterGuid: string
  unitCat: number
  unitType: number
}

export interface UeAttendanceScheduledUnitDto {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  programGuid: string
  programName: string
  semesterGuid: string
  semesterName: string
  ueType: number
  unitCat: number
  streamGuid: string | null
  universityExamGuid: string
  examDate: string | null
  startTime: string | null
  endTime: string | null
}

export interface UeAttendanceScheduleDto {
  universityExamGuid: string
  examDate: string | null
  startTime: string | null
  endTime: string | null
  ueType: number | string
  canMarkAttendance?: boolean
}

export interface UeAttendanceStudentDto {
  studentGuid: string
  studentRegNo: string
  studentName: string
  isPresent: boolean
}

export interface PagedUeAttendanceStudentsResult {
  items: UeAttendanceStudentDto[]
  totalCount: number
  pageNumber: number
  pageSize: number
  presentCount: number
  absentCount: number
}

export interface AllUeAttendanceStudentsResult {
  items: UeAttendanceStudentDto[]
  totalCount: number
  presentCount: number
  absentCount: number
}

export interface UeAttendanceSavePayload {
  programGuid: string
  semesterGuid: string
  unitGuid: string
  intakeGuid: string
  ueType: number
  students: { studentGuid: string; isPresent: boolean }[]
}

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Temporary: see saveUeAttendance.
const UE_ATTENDANCE_TERM = 1

export function getUeAttendanceInit() {
  if (MOCK_AUTH) {
    return Promise.resolve({
      programs: [{ programGuid: 'prog-1', programCode: 'BCS', programName: 'Bachelor of Computer Science' }],
      intakes: [{ intakeGuid: 'intk-1', intakeCode: 20261, description: '2026 Intake A', currentIntake: true }]
    })
  }
  return apiGet<UeAttendanceInitDto>('/api/v1/assessment/ue-attendance/init')
}

export function getUeAttendanceSemesters(programGuid: string, intakeGuid?: string) {
  if (!programGuid) return Promise.resolve([])
  if (MOCK_AUTH) {
    return Promise.resolve([{ semesterGuid: 'sem-1', semName: 'Year One - Semester One' }])
  }
  const params = new URLSearchParams()
  params.append('programGuid', programGuid)
  if (intakeGuid) params.append('intakeGuid', intakeGuid)
  return apiGet<UeAttendanceSemesterDto[]>(`/api/v1/assessment/ue-attendance/semesters?${params.toString()}`)
}

export function getUeAttendanceUnits(programGuid: string, semesterGuid: string) {
  if (!programGuid || !semesterGuid) return Promise.resolve([])
  if (MOCK_AUTH) {
    return Promise.resolve([
      { courseUnitGuid: 'unit-1', courseUnitName: 'Computer Org', courseUnitCode: 'BCS1102', semesterGuid: 'sem-1', unitCat: 1, unitType: 3 }
    ])
  }
  return apiGet<UeAttendanceUnitDto[]>(`/api/v1/assessment/ue-attendance/units?programGuid=${programGuid}&semesterGuid=${semesterGuid}`)
}

function normalizeScheduledUeType(raw: unknown): number {
  if (typeof raw === 'number') return raw
  const s = String(raw ?? '').trim().toLowerCase()
  return s === 'practical' || s === '1' ? 1 : 0
}

export function getUeAttendanceScheduledUnits(intakeGuid: string): Promise<UeAttendanceScheduledUnitDto[]> {
  if (!intakeGuid) return Promise.resolve([])
  if (MOCK_AUTH) {
    return Promise.resolve([
      {
        courseUnitGuid: 'unit-1',
        unitCode: 'BCS1102',
        unitName: 'Computer Organization and Architecture',
        programGuid: 'prog-1',
        programName: 'Bachelor of Computer Science',
        semesterGuid: 'sem-1',
        semesterName: 'Year One - Semester One',
        ueType: 0,
        unitCat: 1,
        streamGuid: null,
        universityExamGuid: 'exam-1',
        examDate: '2026-12-09T00:00:00',
        startTime: '11:00:00',
        endTime: '13:00:00',
      },
    ])
  }
  const qs = new URLSearchParams({ intakeGuid })
  return apiGet<UeAttendanceScheduledUnitDto[] | null>(`/api/v1/assessment/ue-attendance/scheduled-units?${qs.toString()}`)
    .then(data => (data ?? []).map(item => ({ ...item, ueType: normalizeScheduledUeType(item.ueType) })))
}

export function getUeAttendanceSchedule(programGuid: string, semesterGuid: string, unitGuid: string, intakeGuid: string, ueType: number) {
  if (!programGuid || !semesterGuid || !unitGuid || !intakeGuid) return Promise.reject(new Error('Missing params'))
  if (MOCK_AUTH) {
    return Promise.resolve({ universityExamGuid: 'exam-1', examDate: '2026-12-09', startTime: '11:00:00', endTime: '13:00:00', ueType, canMarkAttendance: true })
  }
  return apiGet<UeAttendanceScheduleDto>(`/api/v1/assessment/ue-attendance/schedule?programGuid=${programGuid}&semesterGuid=${semesterGuid}&unitGuid=${unitGuid}&intakeGuid=${intakeGuid}&ueType=${ueType}`)
}

export async function getUeAttendanceStudents(
  programGuid: string,
  semesterGuid: string,
  unitGuid: string,
  intakeGuid: string,
  ueType: number,
  unitCat: number,
  streamGuid?: string,
  page = 1,
  pageSize = 100
): Promise<PagedUeAttendanceStudentsResult> {
  const safePage = Math.max(1, page)
  const safePageSize = Math.min(100, Math.max(1, pageSize))
  if (!programGuid || !semesterGuid || !unitGuid || !intakeGuid) {
    return { items: [], totalCount: 0, pageNumber: safePage, pageSize: safePageSize, presentCount: 0, absentCount: 0 }
  }
  if (MOCK_AUTH) {
    const mock: UeAttendanceStudentDto[] = [
      { studentGuid: 'std-1', studentRegNo: '012230035', studentName: 'ALINDA DAVID WAMUMBI', isPresent: true },
      { studentGuid: 'std-2', studentRegNo: '012230294', studentName: 'NAMANYA T ELIAS', isPresent: false }
    ]
    const start = (safePage - 1) * safePageSize
    const presentCount = mock.filter(s => s.isPresent).length
    return {
      items: mock.slice(start, start + safePageSize),
      totalCount: mock.length,
      pageNumber: safePage,
      pageSize: safePageSize,
      presentCount,
      absentCount: mock.length - presentCount,
    }
  }
  const params = new URLSearchParams({
    programGuid,
    semesterGuid,
    unitGuid,
    intakeGuid,
    ueType: ueType.toString(),
    unitCat: unitCat.toString(),
    page: safePage.toString(),
    pageSize: safePageSize.toString(),
  })
  if (streamGuid) params.append('streamGuid', streamGuid)
  const res = await apiGet<PagedUeAttendanceStudentsResult | UeAttendanceStudentDto[]>(`/api/v1/assessment/ue-attendance/students?${params.toString()}`)
  if (Array.isArray(res)) {
    const presentCount = res.filter(s => s.isPresent).length
    return {
      items: res,
      totalCount: res.length,
      pageNumber: safePage,
      pageSize: safePageSize,
      presentCount,
      absentCount: res.length - presentCount,
    }
  }
  const items = Array.isArray(res?.items) ? res.items : []
  const totalCount = res?.totalCount ?? items.length
  const presentCount = res?.presentCount ?? items.filter(s => s.isPresent).length
  const absentCount = res?.absentCount ?? Math.max(0, totalCount - presentCount)
  return {
    items,
    totalCount,
    pageNumber: res?.pageNumber ?? safePage,
    pageSize: res?.pageSize ?? safePageSize,
    presentCount,
    absentCount,
  }
}

export async function getAllUeAttendanceStudents(
  programGuid: string,
  semesterGuid: string,
  unitGuid: string,
  intakeGuid: string,
  ueType: number,
  unitCat: number,
  streamGuid?: string
): Promise<AllUeAttendanceStudentsResult> {
  const first = await getUeAttendanceStudents(programGuid, semesterGuid, unitGuid, intakeGuid, ueType, unitCat, streamGuid, 1, 100)
  const collected: UeAttendanceStudentDto[] = [...first.items]
  const totalCount = first.totalCount
  let page = 2
  while (collected.length < totalCount) {
    const next = await getUeAttendanceStudents(programGuid, semesterGuid, unitGuid, intakeGuid, ueType, unitCat, streamGuid, page, 100)
    if (next.items.length === 0) break
    collected.push(...next.items)
    page += 1
  }
  return {
    items: collected,
    totalCount,
    presentCount: first.presentCount,
    absentCount: first.absentCount,
  }
}

export function saveUeAttendance(payload: UeAttendanceSavePayload) {
  if (MOCK_AUTH) {
    return Promise.resolve({ savedCount: payload.students.length })
  }
  // The backend requires Term (it rejects anything outside its allowed range),
  // but the page has no term picker or source for it yet, so it's fixed at 1
  // for now. Replace with the real value once the term is available.
  return apiPost<{ savedCount: number }>('/api/v1/assessment/ue-attendance', { ...payload, term: UE_ATTENDANCE_TERM })
}
