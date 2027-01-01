import { apiGet, apiPost, apiPutForm } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Confirmed via a real GET /api/v1/students response. programName/
// semesterName/batchCode come back as empty strings (not null) when unset —
// treat '' the same as missing when rendering.
export interface StudentDto {
  studentGuid: string
  studentRegNo: string
  studentNum: string
  studentName: string
  // Programme code (added 2026-12-07); null when it can't be resolved.
  programCode?: string | null
  programName: string
  semesterName: string
  batchCode: string
  // Signed photo link (expires after ~1 hour, use directly as img src);
  // null when no photo was uploaded.
  photoUrl?: string | null
  // Intake code (e.g. 20241) — on /students/filter list items since
  // 2026-09-30; absent on older responses. GET /students/{guid} instead
  // returns the intake's description here ("Spring 2027"), not the code.
  academicIntake?: number | string | null
  // Display name of the student's joined intake (T_STUDENT.INTAKEGUID ->
  // M_INTAKE), e.g. "January 2023" — on /students/filter items (2026-12-02).
  joinedIntakeName?: string | null
  // Registration status as text ("Registered", "YetToRegister", "DropOut",
  // "YetToClear", "Passout") from the active history row — on
  // /students/filter list items (get-students-filter.md, 2026-09-29).
  regStatusName?: string | null
}

// Confirmed via a real GET /api/v1/students/:guid response. Everything past
// batchCode is new versus the list DTO and largely unglossed on the wire —
// displayed raw rather than translated, same "don't invent a label mapping"
// caution used elsewhere in this app (e.g. vetting's gender/enquiryStatus
// ints). studActive reads as a real active/inactive flag (1/0) by naming
// convention only — not confirmed against docs, flagged here rather than
// silently assumed.
export interface StudentDetailDto extends StudentDto {
  regStatusName: string
  iStatus: number
  studActive: number
  regDate: string | null
  discountGuid: string | null
  // Name of the assigned discount, e.g. "Staff dependant 10%"
  // (get-student-by-guid.md, 2026-12-08). null — or '' as seen live — when
  // none is assigned or Finance didn't answer in time.
  discountName?: string | null
  calcType: string | null
  amtPer: number | null
  intSem: number | null
  discountStatus: string | null
  discountEffectiveFromSemesterGuid: string | null
  discountCancelledAtSemesterGuid: string | null
  intType: number | null
  regSemesterGuid: string | null
  currentSemesterGuid: string | null
  aptechCe: boolean | null
  // Fields confirmed on a real GET /api/v1/students/:guid response
  // (2026-08-31) that don't exist on the shape above at all — the response
  // that day carried none of the iStatus/regStatusName/discount fields
  // above, only these, under different names than the list DTO's own
  // (regNo not studentRegNo, batch not batchCode, etc.). Both sets are kept
  // — optional here rather than replacing the fields above outright, since
  // Profile and Programme Transfer already read the older fields and there
  // is no confirmation the backend won't return either shape depending on
  // route/version. The Student Profile *view modal* is the one place wired
  // to prefer these.
  regNo?: string | null
  batch?: string | null
  semester?: string | null
  programme?: string | null
  faculty?: string | null
  campus?: string | null
  email?: string | null
  // Added to GET /students/{guid} 2027-01-02. null when not assigned.
  universityEmail?: string | null
  phone?: string | null
  nationalityGuid?: string | null
  nationality?: string | null
  nationalityCode?: string | null
  gender?: string | null
  sponsor?: string | null
  learningMode?: string | null
  // Refugee status, added to GET /students/{guid} 2026-11-25. No document link.
  isRefugee?: boolean | null
  refugeeId?: string | null
  // Intake code the student joined in (e.g. "20222") — added to
  // GET /students/{guid} 2026-09-29.
  joinedIntake?: string | null
  joinedDate?: string | null
  feeStructure?: string | null
  // Display name of how the student was admitted, e.g. "Lateral Entry Student".
  registrationType?: string | null
  // Rejoin history. Only ever seen empty — item shape not confirmed yet, so
  // nothing renders it.
  rejoins?: unknown[] | null
  // A third live shape, confirmed against students/students/get-student-by-guid.md
  // (2026-08-17 doc) — that response has no top-level nationalityGuid at all;
  // the actual country identifier lives here instead, nested under the
  // cross-service admissions summary. Kept alongside nationalityGuid above
  // rather than replacing it, since which of the two a given live response
  // actually populates hasn't been confirmed — StudentProfileModal checks
  // both when resolving a country name.
  applicationSummary?: {
    applicationGuid?: string | null
    studentName?: string | null
    emailId?: string | null
    phone?: string | null
    gender?: number | null
    countryGuid?: string | null
  } | null
}

// GET /api/v1/students/{guid} (getStudentByGuid) can come back in the
// alternate-field-name shape described above — regNo/batch/semester/
// programme populated instead of studentRegNo/batchCode/semesterName/
// programName. Student Profile's own page compensates for this ad hoc,
// with a `student.xxx || detail?.yyy` fallback at every render site that
// needs one; any other page seeding its own `student` state straight from
// this fetch (e.g. via a ?studentGuid= deep link) doesn't get that same
// per-render safety net, so the primary fields silently end up blank —
// confirmed live (2026-09-04): Batch Transfer's own detail call takes
// studentRegNo as a request param, so an unnormalized fetch left it
// sending an empty string and nothing came back. Backfills the primary
// fields from their alternates once, at the seeding point, so a `student`
// built from this call behaves identically to one picked via StudentLookup
// (which only ever returns the primary shape) everywhere downstream.
//
// requestedGuid backfills studentGuid itself — also confirmed missing on a
// real response (2026-09-04): Student Profile's own ?studentGuid= seeding
// set `student.studentGuid` to that same undefined, and every link Profile
// builds off `student.studentGuid` (this app's whole deep-link convention)
// silently carried a literal "undefined" instead of a guid. The guid this
// was fetched *with* is always the right one regardless of what the
// response body says, so pass it in whenever it's known.
export function normalizeStudentDetail(d: StudentDetailDto, requestedGuid?: string | null): StudentDetailDto {
  return {
    ...d,
    studentGuid: d.studentGuid || requestedGuid || '',
    studentRegNo: d.studentRegNo || d.regNo || '',
    programName: d.programName || d.programme || '',
    semesterName: d.semesterName || d.semester || '',
    batchCode: d.batchCode || d.batch || '',
    photoUrl: d.photoUrl ?? null,
  }
}

export interface PagedResult<T> {
  items: T[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export interface StudentListFilters {
  searchTerm?: string
}

// Confirmed via get-students-filter.md (2026-09-03). Filters at the DB
// level on the student's current ProgramGuid/SemesterGuid/BatchGuid —
// unlike getStudents above (GET /api/v1/students), which only supports
// free-text search — with searchTerm still applicable on top of any guid
// filter. StudentListItemDto's fields are identical to StudentDto
// (studentGuid/studentRegNo/studentName/programName/semesterName/
// batchCode), so no separate response type is needed for it.
export interface StudentColumnFilters {
  programGuid?: string
  semesterGuid?: string
  // Resolved server-side to the semester with this code within programGuid
  // (get-students-filter.md, 2026-11-27) — only meaningful with programGuid.
  semCode?: string
  batchGuid?: string
  // Joined intake (T_STUDENT.INTAKEGUID) — paired with joinedIntakes dropdown.
  joinedIntakeGuid?: string
  intakeGuid?: string
  // Intake code (e.g. "20241") from the student's active history row,
  // matching the list items' own academicIntake field — Student Master's
  // Academic Intake column filter.
  academicIntake?: string
  // Registration status code (get-students-filter.md): 1 Registered,
  // 2 YetToRegister, 3 DropOut, 4 YetToClear, 5 Passout.
  regStatus?: string
  searchTerm?: string
}

const mockStudents: StudentDto[] = [
  { studentGuid: 'stu-mock-1', studentNum: 'ISB/2024/BSCS/0142', studentRegNo: '011240104', studentName: 'Aisha Nakamya', programName: 'BSc. Computer Science', semesterName: 'Semester 1', batchCode: 'BSC-IT-S26-DA', joinedIntakeName: 'January 2024' },
  { studentGuid: 'stu-mock-2', studentNum: 'ISB/2024/BBA/0089', studentRegNo: '012221279', studentName: 'Okello James', programName: 'BBA Business Administration', semesterName: 'Semester 2', batchCode: 'BBA-2024-JAN-A', joinedIntakeName: 'January 2024' },
  { studentGuid: 'stu-mock-3', studentNum: 'ISB/2023/BSIT/0201', studentRegNo: '011250093', studentName: 'Grace Nampijja', programName: 'BSc. Information Technology', semesterName: 'Semester 3', batchCode: 'BSIT-2023-SEP-B', joinedIntakeName: 'September 2023' },
  { studentGuid: 'stu-mock-4', studentNum: 'ISB/2021/NUR/0034', studentRegNo: '012240747', studentName: 'Brian Ssemanda', programName: 'Diploma in Nursing', semesterName: 'Semester 4', batchCode: 'NUR-2025-MAY-A', joinedIntakeName: 'September 2021' },
]

export function getStudents(page: number, pageSize: number, filters?: StudentListFilters): Promise<PagedResult<StudentDto>> {
  if (MOCK_AUTH) {
    const term = filters?.searchTerm?.trim().toLowerCase()
    const items = term
      ? mockStudents.filter(s => `${s.studentNum} ${s.studentRegNo} ${s.studentName}`.toLowerCase().includes(term))
      : mockStudents
    return Promise.resolve({ items, totalCount: items.length, pageNumber: page, pageSize })
  }
  const params = new URLSearchParams()
  if (filters?.searchTerm?.trim()) params.set('searchTerm', filters.searchTerm.trim())
  params.set('page', String(page))
  params.set('pageSize', String(pageSize))
  return apiGet<PagedResult<StudentDto> | null>(`/api/v1/students?${params.toString()}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

// get-students-filter.md (2026-12-02): FilteredStudentsResultDto — the paged
// list under `students`, plus the filter columns' options, each populated
// once its parent filter is sent (cascade academicIntake → programGuid
// → semesterGuid/semCode → batchGuid; joinedIntakes is always populated for
// the given academicIntake).
export interface StudentFilterOption { guid: string; label: string }
export interface StudentSemesterFilterOption extends StudentFilterOption { semCode: number }

export interface StudentsFilterResult {
  students: PagedResult<StudentDto>
  programs: StudentFilterOption[]       // with academicIntake
  semesters: StudentSemesterFilterOption[] // with programGuid
  semCodes: number[]                    // with programGuid
  batches: StudentFilterOption[]        // with programGuid + semesterGuid/semCode
  joinedIntakes: StudentFilterOption[]  // with academicIntake
}

// The students page-number field is named `page` in the response, not
// `pageNumber` like PagedResult declares — nothing reads it back.
export function getStudentsFilter(page: number, pageSize: number, filters: StudentColumnFilters): Promise<StudentsFilterResult> {
  const emptyOptions = { programs: [], semesters: [], semCodes: [], batches: [], joinedIntakes: [] }
  if (MOCK_AUTH) {
    // The mock list's four rows carry no program/semester/batch guids at
    // all — mock mode only honors searchTerm here, same as getStudents.
    const term = filters.searchTerm?.trim().toLowerCase()
    const items = term
      ? mockStudents.filter(s => `${s.studentNum} ${s.studentRegNo} ${s.studentName}`.toLowerCase().includes(term))
      : mockStudents
    return Promise.resolve({ students: { items, totalCount: items.length, pageNumber: page, pageSize }, ...emptyOptions })
  }
  const appendGuid = (key: string, value?: string) => {
    const trimmed = value?.trim()
    if (trimmed && trimmed !== '00000000-0000-0000-0000-000000000000') params.set(key, trimmed)
  }
  const params = new URLSearchParams()
  appendGuid('programGuid', filters.programGuid)
  appendGuid('semesterGuid', filters.semesterGuid)
  if (filters.semCode) params.set('semCode', filters.semCode)
  appendGuid('batchGuid', filters.batchGuid)
  appendGuid('joinedIntakeGuid', filters.joinedIntakeGuid)
  appendGuid('intakeGuid', filters.intakeGuid)
  if (filters.academicIntake) params.set('academicIntake', filters.academicIntake)
  if (filters.regStatus) params.set('regStatus', filters.regStatus)
  if (filters.searchTerm?.trim()) params.set('searchTerm', filters.searchTerm.trim())
  params.set('page', String(page))
  params.set('pageSize', String(pageSize))
  return apiGet<Partial<StudentsFilterResult> | null>(`/api/v1/students/filter?${params.toString()}`)
    .then(data => ({
      students: data?.students ?? { items: [], totalCount: 0, pageNumber: page, pageSize },
      programs: data?.programs ?? [],
      semesters: data?.semesters ?? [],
      semCodes: data?.semCodes ?? [],
      batches: data?.batches ?? [],
      joinedIntakes: data?.joinedIntakes ?? [],
    }))
}

export function getStudentByGuid(guid: string): Promise<StudentDetailDto> {
  if (MOCK_AUTH) {
    const found = mockStudents.find(s => s.studentGuid === guid)
    if (!found) throw new Error('not_found')
    return Promise.resolve({
      ...found,
      photoUrl: null,
      regStatusName: '', iStatus: 0, studActive: 1, regDate: null,
      discountGuid: null, calcType: null, amtPer: null, intSem: null,
      discountStatus: null, discountEffectiveFromSemesterGuid: null, discountCancelledAtSemesterGuid: null,
      intType: 1, regSemesterGuid: null, currentSemesterGuid: null, aptechCe: null,
      regNo: found.studentRegNo, batch: found.batchCode, semester: found.semesterName, programme: found.programName,
      faculty: 'Faculty of Computing', campus: 'ISBAT University - Main Campus',
      email: 'student@example.com', universityEmail: null, phone: '+256700000000',
      nationalityGuid: null, nationality: 'Ugandan', nationalityCode: 'UG', gender: 'Female', sponsor: null, learningMode: 'Campus Mode', joinedIntake: '20241',
      registrationType: 'Regular Student',
    })
  }
  return apiGet<StudentDetailDto>(`/api/v1/students/${guid}`)
}

// PUT /api/v1/students/{guid}/photo (put-update-student-photo.md) —
// multipart, single `photo` field. Empty data on success; the new signed
// photoUrl comes from re-reading GET /students/{guid}.
export function updateStudentPhoto(guid: string, photo: File): Promise<null> {
  if (MOCK_AUTH) return Promise.resolve(null)
  const formData = new FormData()
  formData.append('photo', photo)
  return apiPutForm<null>(`/api/v1/students/${guid}/photo`, formData)
}

// POST /api/v1/students/{guid}/email/request-otp
// (post-request-email-change-otp.md) — sends a 6-digit OTP to the new address
// and cancels any earlier one.
export interface StudentEmailOtpResult {
  maskedEmail: string
  expiryMinutes: number
}

export function requestStudentEmailOtp(guid: string, newEmail: string): Promise<StudentEmailOtpResult> {
  if (MOCK_AUTH) return Promise.resolve({ maskedEmail: newEmail.replace(/^(.).*(?=@)/, '$1***'), expiryMinutes: 10 })
  return apiPost<StudentEmailOtpResult>(`/api/v1/students/${guid}/email/request-otp`, { newEmail })
}

// POST /api/v1/students/{guid}/email/verify-otp
// (post-verify-email-change-otp.md) — on success the server saves the new
// address as the personal email (EMAILID). A wrong, expired or locked OTP is a
// 400 `invalid_otp`.
export function verifyStudentEmailOtp(guid: string, newEmail: string, otp: string): Promise<null> {
  if (MOCK_AUTH) return Promise.resolve(null)
  return apiPost<null>(`/api/v1/students/${guid}/email/verify-otp`, { newEmail, otp })
}

// POST /api/v1/students/{guid}/university-email
// (post-update-student-university-email.md) — sets the university email, no OTP.
export function updateStudentUniversityEmail(guid: string, email: string): Promise<unknown> {
  if (MOCK_AUTH) return Promise.resolve({})
  return apiPost<unknown>(`/api/v1/students/${guid}/university-email`, { email })
}

// GET /api/v1/students/{guid}/timeline (get-student-timeline.md). Names are
// already resolved server-side; events arrive oldest first.
export interface StudentTimelineEventDto {
  eventDate: string | null
  remarks: string | null
  isActive: boolean
  programme: string | null
  batch: string | null
  semester: string | null
  feeStructure: string | null
  academicIntake: string | null
}

export interface StudentTimelineDto {
  joinedDate: string | null
  joinedIntake: string | null
  events: StudentTimelineEventDto[]
}

export function getStudentTimeline(guid: string): Promise<StudentTimelineDto> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      joinedDate: '2023-09-01T00:00:00',
      joinedIntake: 'September 2023',
      events: [
        { eventDate: '2023-09-01T00:00:00', remarks: null, isActive: false, programme: 'Bachelor of Science in Computer Science', batch: '2023/2024', semester: 'Semester 1', feeStructure: 'Standard Fee', academicIntake: 'September 2023' },
        { eventDate: '2024-02-01T00:00:00', remarks: 'Promoted to Semester 2', isActive: true, programme: 'Bachelor of Science in Computer Science', batch: '2023/2024', semester: 'Semester 2', feeStructure: 'Standard Fee', academicIntake: 'February 2024' },
      ],
    })
  }
  return apiGet<StudentTimelineDto>(`/api/v1/students/${guid}/timeline`)
}
