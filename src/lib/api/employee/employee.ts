import { apiGet, apiPost, apiPostForm, apiPut, AuthError } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export const EMPLOYEE_GENDERS = ['Male', 'Female', 'Other'] as const
export const EMPLOYEE_MARITAL_STATUSES = ['Single', 'Married', 'Divorced', 'Widowed'] as const

/** Resolve display label for employee sex (0=Male, 1=Female, 2=Other), preferring server genderLabel when valid. */
export function formatEmployeeGender(sex: number | null | undefined, genderLabel?: string | null): string {
  const label = genderLabel?.trim()
  if (label) {
    const matched = EMPLOYEE_GENDERS.find(g => g.toLowerCase() === label.toLowerCase())
    if (matched) return matched
    if (label.toLowerCase() === 'others') return 'Other'
    return label
  }
  return sex !== null && sex !== undefined ? (EMPLOYEE_GENDERS[sex] ?? '') : ''
}

export interface EmployeeStatusInfo {
  label: string
  badgeClass: string
  hint?: string
}

/** Map backend statusName (or fallback isApproved flag) to shared badge style and label. */
export function getEmployeeStatusInfo(isApproved?: boolean | null, statusName?: string | null): EmployeeStatusInfo {
  const raw = statusName?.trim()
  if (raw) {
    const lower = raw.toLowerCase()
    if (lower === 'active' || lower === 'approved') {
      return { label: raw, badgeClass: 'badge-green' }
    }
    if (lower === 'pending') {
      return { label: raw, badgeClass: 'badge-amber' }
    }
    if (lower === 'blocked' || lower === 'locked') {
      return { label: raw, badgeClass: 'badge-red' }
    }
    return { label: raw, badgeClass: 'badge-grey' }
  }
  if (isApproved) {
    return { label: 'Approved', badgeClass: 'badge-green' }
  }
  return {
    label: 'Pending',
    badgeClass: 'badge-amber',
    hint: 'Awaiting approval, or blocked/inactive (the API exposes only isApproved).',
  }
}

// Lightweight employee record used by the list view.
export interface EmployeeListItem {
  employeeGuid: string
  shortCode: string
  empName: string
  title: string
  surname: string
  firstName: string
  sex: number
  genderLabel?: string | null
  isApproved: boolean
  statusName?: string | null
  phone?: string | null
  esslNo?: string | null
  // Signed photo link (expires after ~1 hour, so it's used straight from the
  // list response, never cached); null when no photo was uploaded.
  photoUrl?: string | null
}

export interface EmployeeListResponse {
  items: EmployeeListItem[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

// Full employee record returned by the API — confirmed against a real
// EmployeeDto response (get-employee-by-guid.md, 2026-09-11 changelog
// entry): countryGuid/deptGuid/designationGuid/campusGuids replaced the
// earlier intCountryCode/intDept/intDesignation/campusIds ints, per request
// (2026-09-15) with a confirmed live payload sample.
//
// NOTE: departmentName/designationName are resolved server-side and
// returned alongside the guids here — prefer them for display. The
// Department/Designation MASTER list endpoints themselves
// (get-departments.md/get-designations.md) are still documented as
// int-keyed only with no guid field — EmployeeFormModal's own Department/
// Designation pickers are still built off those int-keyed masters, so
// there's currently no confirmed way to resolve a *different* department/
// designation's guid than the one an employee record already carries. Fine
// for prefilling Edit (the guid comes straight off the record being
// edited), but Add/re-picking a different department on Edit has no real
// guid source yet — flagged in EmployeeFormModal itself.
export interface Employee {
  employeeGuid: string
  shortCode: string
  empName: string
  category: number
  title: string
  surname: string
  firstName: string
  otherName: string | null
  sex: number
  genderLabel?: string | null
  birthDate: string
  placeOfBirth: string
  countryGuid: string | null
  natId: string
  nationalId: string | null
  emailId: string
  phone?: string | null
  esslNo?: string | null
  // Not in the documented EmployeeDto field table (post-employee.md /
  // get-employee-by-guid.md) — kept optional/unconfirmed rather than
  // dropped, same caution SEXES/MARITAL_STATUSES/RELIGIONS already carry
  // in EmployeeFormModal.
  intReligion?: number | null
  maritalStatus: number
  maritalStatusLabel?: string | null
  countryName: string | null
  isApproved?: boolean
  statusName?: string | null
  deptGuid?: string | null
  departmentName?: string | null
  designationGuid?: string | null
  designationName?: string | null
  // GUIDs of campuses assigned to this employee (T_USER_CAMPUS) — confirmed
  // via post-employee.md/put-employee.md's "UI notes: Campus field" section.
  campusGuids?: string[]
  // Signed link to the employee's photo, or null when none was uploaded
  // (get-employee-by-guid.md, 2026-11-09). Expires after about 1 hour.
  photoUrl?: string | null
}

// Payload used when creating/updating an employee — confirmed field-for-
// field against a real SaveEmployeeRequest sample (post-employee.md,
// put-employee.md; PUT uses the identical shape), per request (2026-09-15).
export interface CreateEmployeeInput {
  category: number
  categoryPrefix: string
  title: string
  surname: string
  firstName: string
  otherName: string | null
  designationGuid: string
  deptGuid: string
  sex: number
  birthDate: string
  placeOfBirth: string
  countryGuid: string
  natId: string
  nationalId: string | null
  emailId: string
  // verificationToken from POST /employees/email-otp/verify. Always needed on
  // Add; on Edit only when emailId changes, left out otherwise.
  emailVerificationToken?: string
  phone?: string | null
  esslNo?: string | null
  maritalStatus: number
  campusGuids: string[]
  // Not in the documented SaveEmployeeRequest field table — kept optional/
  // unconfirmed (see the note on Employee.intReligion above) rather than
  // silently dropping data the form still collects.
  intReligion?: number | null
}

// In-memory employee list used while mock auth is enabled.
const mockEmployees: EmployeeListItem[] = [
  { employeeGuid: '487c8f38-9db6-45ee-897b-32e2942e8e21', shortCode: 'AD/00111', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: 'b48bd2c6-6db1-4860-9e2e-0572cf92c079', shortCode: 'AD/00103', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: 'e07dc913-e0c4-45c8-839e-64f93250b35e', shortCode: 'AD/00102', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: 'ada0ced2-f3ca-4fd6-af9e-35cfc3f88415', shortCode: 'AD/00101', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: 'e9c923f8-6abe-49e3-a3f9-2dcc6e1578ca', shortCode: 'AD/00091', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: 'b2664414-50d6-4c5e-9bc6-6aed0737513b', shortCode: 'AD/00081', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: '0f8cbe96-579d-42d2-b94d-9aee22edcdbf', shortCode: 'AD/00071', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: '33703b3c-7e87-42e1-8726-8a9caf354bdd', shortCode: 'AD/00062', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: 'e2945c12-b66f-4acc-84db-3dbf90ab1fa1', shortCode: 'AD/00061', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
  { employeeGuid: '4c9649c7-b0b2-4637-b7e8-ffd1cffa6b29', shortCode: 'AD/00051', empName: 'DOE JOHN', title: 'Mr', surname: 'DOE', firstName: 'JOHN', sex: 1, isApproved: true, statusName: 'Active' },
]
let mockEmployeeSeq = 121

// Build the display name in the same format returned by the API.
function composeEmpName(surname: string, firstName: string, otherName: string | null): string {
  return [surname, firstName, otherName].filter(Boolean).join(' ').toUpperCase()
}

// Fetch the employee list for the UI. The backend paginates this endpoint
// (defaults to pageSize: 10 when unspecified — confirmed via a real
// response), so page/pageSize must be sent explicitly or the table only ever
// sees the first page no matter what the client-side Pagination component
// does on top of it. Same convention as getFaculties/getEmployees siblings.
// search is forwarded to the endpoint's own ?search= param — confirmed live
// against the real backend (search=<name substring> narrows totalCount from
// 229 down to an exact match; a nonsense query returns totalCount: 0), same
// convention as getSkills/getBatches/getIntakes.
export function getEmployees(page = 1, pageSize = 10, search = ''): Promise<EmployeeListItem[]> {
  if (MOCK_AUTH) {
    const q = search.trim().toLowerCase()
    return Promise.resolve(q ? mockEmployees.filter(e => e.empName.toLowerCase().includes(q) || e.shortCode.toLowerCase().includes(q)) : mockEmployees)
  }
  const q = search.trim()
  // get-employees.md: the query param is pageNumber (a `page` param is ignored).
  const params = new URLSearchParams({ pageNumber: String(page), pageSize: String(pageSize) })
  if (q) params.set('search', q)
  return apiGet<EmployeeListResponse | null>(`/api/v1/users/employees?${params}`).then(data => data?.items ?? [])
}

// Preserve the response envelope for server-side infinite dropdowns while
// keeping getEmployees() compatible with existing list consumers.
// status / sex: one value each, null = not filtered (get-employees.md,
// 2027-01-02). Any other value is a 400.
export const EMPLOYEE_STATUSES = ['Active', 'Pending', 'Blocked', 'Locked'] as const
export type EmployeeStatus = typeof EMPLOYEE_STATUSES[number]
export interface EmployeeListFilters {
  status?: EmployeeStatus | null
  sex?: number | null
}

export function getEmployeesPaged(page = 1, pageSize = 10, search = '', { status = null, sex = null }: EmployeeListFilters = {}): Promise<EmployeeListResponse> {
  if (MOCK_AUTH) {
    const q = search.trim().toLowerCase()
    const filtered = mockEmployees.filter(e => (status === null || e.statusName === status) && (sex === null || e.sex === sex) && (e.empName.toLowerCase().includes(q) || e.shortCode.toLowerCase().includes(q)))
    const start = (page - 1) * pageSize
    return Promise.resolve({ items: filtered.slice(start, start + pageSize), totalCount: filtered.length, pageNumber: page, pageSize })
  }
  const q = search.trim()
  // The employee endpoints in deployed environments have used both names:
  // keep them in sync so an infinite dropdown cannot silently receive page 1
  // again when the server reads pageNumber instead of page.
  const params = new URLSearchParams({ page: String(page), pageNumber: String(page), pageSize: String(pageSize) })
  if (q) params.set('search', q)
  if (status !== null) params.set('status', status)
  if (sex !== null) params.set('sex', String(sex))
  return apiGet<EmployeeListResponse | null>(`/api/v1/users/employees?${params}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

export interface EmployeeDropdownItemDto {
  employeeGuid: string
  displayName: string
}

export function getEmployeeDropdown(): Promise<EmployeeDropdownItemDto[]> {
  if (MOCK_AUTH) {
    return Promise.resolve(mockEmployees.filter(e => e.isApproved).map(e => ({
      employeeGuid: e.employeeGuid,
      displayName: `${e.empName} (${e.shortCode})`
    })))
  }
  return apiGet<EmployeeDropdownItemDto[]>('/api/v1/users/employees/dropdown')
}

// Fetch the employee list scoped to pending approvals, for Employee
// Approvals' own list (see employee-approve/page.tsx) — hits the same list
// endpoint as getEmployees but with the server's own ?isApproved=false
// filter and real pageNumber/pageSize pagination, instead of loading
// getEmployees' full 1000-row cache and filtering/paginating client-side.
// Confirmed query shape: ?pageNumber=1&pageSize=10&isApproved=false.
export function getPendingEmployees(pageNumber = 1, pageSize = 10): Promise<EmployeeListResponse> {
  if (MOCK_AUTH) {
    const pending = mockEmployees.filter(e => !e.isApproved)
    const items = pending.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)
    return Promise.resolve({ items, totalCount: pending.length, pageNumber, pageSize })
  }
  const params = new URLSearchParams({ pageNumber: String(pageNumber), pageSize: String(pageSize), isApproved: 'false' })
  return apiGet<EmployeeListResponse | null>(`/api/v1/users/employees?${params}`)
    .then(data => data ?? { items: [], totalCount: 0, pageNumber, pageSize })
}

/**
 * Resolves GUIDs of genuinely Pending employees via `?isApproved=false` (which returns
 * Pending only, whereas unfiltered lists return isApproved=false for Pending, Blocked, and Locked).
 */
export async function getPendingEmployeeGuids(search = ''): Promise<string[]> {
  const q = search.trim()
  if (MOCK_AUTH) {
    const lower = q.toLowerCase()
    return mockEmployees
      .filter(e => {
        const isPending = e.statusName ? e.statusName.trim().toLowerCase() === 'pending' : !e.isApproved
        return isPending && (!lower || e.empName.toLowerCase().includes(lower) || e.shortCode.toLowerCase().includes(lower))
      })
      .map(e => e.employeeGuid)
  }
  const pageSize = 100
  const MAX_PAGES = 50
  const CONCURRENCY = 4

  const fetchPage = (pageNumber: number) => {
    const params = new URLSearchParams({
      page: String(pageNumber),
      pageNumber: String(pageNumber),
      pageSize: String(pageSize),
      isApproved: 'false',
    })
    if (q) params.set('search', q)
    return apiGet<EmployeeListResponse | null>(`/api/v1/users/employees?${params}`)
      .then(data => data ?? { items: [], totalCount: 0, pageNumber, pageSize })
  }

  const first = await fetchPage(1)
  const guids = new Set(first.items.map(e => e.employeeGuid))
  const effectivePageSize = first.pageSize > 0 ? first.pageSize : pageSize
  const totalCount = typeof first.totalCount === 'number' ? first.totalCount : first.items.length
  const totalPages = Math.min(Math.max(1, Math.ceil(totalCount / effectivePageSize)), MAX_PAGES)
  if (totalCount / effectivePageSize > MAX_PAGES) {
    console.warn(`[employees] pending totalPages exceeds cap (${MAX_PAGES}); truncating`)
  }
  if (first.items.length === 0 || totalPages <= 1) return Array.from(guids)

  const remaining: number[] = []
  for (let p = 2; p <= totalPages; p++) remaining.push(p)
  for (let i = 0; i < remaining.length; i += CONCURRENCY) {
    const chunk = remaining.slice(i, i + CONCURRENCY)
    const pages = await Promise.all(chunk.map(fetchPage))
    for (const res of pages) {
      for (const item of res.items) guids.add(item.employeeGuid)
    }
  }
  return Array.from(guids)
}

// Fetch the full employee record for the edit form.
export function getEmployee(id: string): Promise<Employee> {
  if (MOCK_AUTH) {
    const listItem = mockEmployees.find(e => e.employeeGuid === id)
    if (!listItem) return Promise.reject(new Error('Employee not found'))
    const employee: Employee = {
      employeeGuid: listItem.employeeGuid,
      shortCode: listItem.shortCode,
      empName: listItem.empName,
      category: 1,
      title: listItem.title,
      surname: listItem.surname,
      firstName: listItem.firstName,
      otherName: null,
      sex: listItem.sex,
      birthDate: '1990-01-01T00:00:00',
      placeOfBirth: '',
      countryGuid: null,
      natId: '',
      nationalId: null,
      emailId: '',
      phone: listItem.phone ?? null,
      esslNo: listItem.esslNo ?? null,
      maritalStatus: 1,
      countryName: null,
      isApproved: listItem.isApproved,
      statusName: listItem.statusName ?? (listItem.isApproved ? 'Active' : 'Pending'),
      deptGuid: null,
      designationGuid: null,
      campusGuids: [],
    }
    return Promise.resolve(employee)
  }
  return apiGet<Employee>(`/api/v1/users/employees/${id}`)
}

// POST /employees is multipart/form-data since 2026-11-09 (post-employee.md):
// each SaveEmployeeRequest key is its own form field, campusGuids repeats once
// per campus, and empty values (a form can't send null) are left out.
// post-employee.md: every SaveEmployeeRequest field must be present in the
// form, even with no value — a missing field (most often otherName or
// nationalId) fails with 400 and an EMPTY body before validation runs. A form
// can't send null, so those two go as empty strings. Only fields outside the
// documented request (intReligion) are still left out when empty.
const ALWAYS_SENT_FIELDS = new Set(['otherName', 'nationalId'])

function employeeFormData(input: CreateEmployeeInput, photo: File | null): FormData {
  const fd = new FormData()
  for (const [key, value] of Object.entries(input)) {
    if (key === 'campusGuids') continue
    if (value === null || value === undefined || value === '') {
      if (ALWAYS_SENT_FIELDS.has(key)) fd.append(key, '')
      continue
    }
    fd.append(key, String(value))
  }
  for (const guid of input.campusGuids) fd.append('campusGuids', guid)
  if (photo) fd.append('photo', photo)
  return fd
}

// Create a new employee and return the saved record. The optional photo is
// saved with the employee (JPG/PNG, up to 2 MB); if the employee can't be
// created, no photo is kept.
export function createEmployee(input: CreateEmployeeInput, photo: File | null = null): Promise<Employee> {
  if (MOCK_AUTH) {
    const employee: Employee = {
      employeeGuid: crypto.randomUUID(),
      shortCode: `${input.categoryPrefix}/${String(mockEmployeeSeq++).padStart(5, '0')}`,
      empName: composeEmpName(input.surname, input.firstName, input.otherName),
      category: input.category,
      title: input.title,
      surname: input.surname.toUpperCase(),
      firstName: input.firstName.toUpperCase(),
      otherName: input.otherName,
      sex: input.sex,
      birthDate: input.birthDate,
      placeOfBirth: input.placeOfBirth,
      countryGuid: input.countryGuid,
      natId: input.natId,
      nationalId: input.nationalId,
      emailId: input.emailId,
      phone: input.phone?.trim() || null,
      esslNo: input.esslNo?.trim() || null,
      intReligion: input.intReligion,
      maritalStatus: input.maritalStatus,
      countryName: null,
      isApproved: false,
      statusName: 'Pending',
      deptGuid: input.deptGuid,
      designationGuid: input.designationGuid,
      campusGuids: input.campusGuids,
      photoUrl: photo ? URL.createObjectURL(photo) : null,
    }
    mockEmployees.push({
      employeeGuid: employee.employeeGuid,
      shortCode: employee.shortCode,
      empName: employee.empName,
      title: employee.title,
      surname: employee.surname,
      firstName: employee.firstName,
      sex: employee.sex,
      isApproved: employee.isApproved ?? false,
      statusName: employee.statusName ?? 'Pending',
      phone: employee.phone,
      esslNo: employee.esslNo,
    })
    return Promise.resolve(employee)
  }
  return apiPostForm<Employee>('/api/v1/users/employees', employeeFormData(input, photo))
}

export interface AssignPermissionGroupsInput {
  permissionGroupGuids: string[]
}

// Keyed by employeeGuid — lets mock assign/get round-trip within a session
// (an assign call updates this so a later get reflects it), same idea as
// the other domains' mock in-memory arrays.
const mockEmployeePermissionGroups: Record<string, string[]> = {}

// Real shape: an array of { permissionGroupGuid, groupName, description } —
// groupName/description are already available from Permission Master's own
// list (usePermissionGroups), so only the guid is actually needed here.
interface EmployeePermissionGroupApiItem {
  permissionGroupGuid: string
  groupName: string
  description: string
}

// Fetch the permission group guids currently assigned to an employee.
export function getEmployeePermissionGroups(employeeGuid: string): Promise<string[]> {
  if (MOCK_AUTH) return Promise.resolve(mockEmployeePermissionGroups[employeeGuid] ?? [])
  return apiGet<EmployeePermissionGroupApiItem[] | null>(`/api/v1/users/admin/users/${employeeGuid}/permission-groups`)
    .then(data => (data ?? []).map(g => g.permissionGroupGuid))
}

// Assign one or more permission groups (created in Permission Master) to an
// employee. Replaces whatever permission groups the employee currently has.
export function assignEmployeePermissionGroups(employeeGuid: string, input: AssignPermissionGroupsInput): Promise<void> {
  if (MOCK_AUTH) {
    mockEmployeePermissionGroups[employeeGuid] = input.permissionGroupGuids
    return Promise.resolve()
  }
  return apiPut<void>(`/api/v1/users/admin/users/${employeeGuid}/permission-groups`, input)
}

// POST /api/v1/users/employees/email-otp/request
// (post-employee-email-otp-request.md) — emails a 6-digit OTP. employeeGuid is
// sent on Edit only, so that employee is left out of the duplicate check.
export interface EmployeeEmailOtpChallenge {
  challengeToken: string
  maskedEmail: string
  expiryMinutes: number
}

export function requestEmployeeEmailOtp(email: string, employeeGuid?: string): Promise<EmployeeEmailOtpChallenge> {
  if (MOCK_AUTH) return Promise.resolve({ challengeToken: 'mock-challenge', maskedEmail: email.replace(/^(.{1,2}).*(?=@)/, '$1***'), expiryMinutes: 10 })
  return apiPost<EmployeeEmailOtpChallenge>('/api/v1/users/employees/email-otp/request', employeeGuid ? { email, employeeGuid } : { email })
}

// POST /api/v1/users/employees/email-otp/verify
// (post-employee-email-otp-verify.md) — the returned token goes out as
// emailVerificationToken on save. Mock mode accepts 123456, same as login.
export interface EmployeeEmailVerification {
  verificationToken: string
  validityMinutes: number
}

export function verifyEmployeeEmailOtp(email: string, challengeToken: string, otp: string): Promise<EmployeeEmailVerification> {
  if (MOCK_AUTH) {
    return otp === '123456'
      ? Promise.resolve({ verificationToken: 'mock-verified', validityMinutes: 30 })
      : Promise.reject(new AuthError('otp_invalid', 'Invalid or expired OTP.'))
  }
  return apiPost<EmployeeEmailVerification>('/api/v1/users/employees/email-otp/verify', { email, challengeToken, otp })
}

export function updateEmployee(id: string, input: CreateEmployeeInput): Promise<Employee> {
  if (MOCK_AUTH) {
    const listItem = mockEmployees.find(e => e.employeeGuid === id)
    if (!listItem) return Promise.reject(new Error('Employee not found'))
    const empName = composeEmpName(input.surname, input.firstName, input.otherName)
    listItem.title = input.title
    listItem.surname = input.surname.toUpperCase()
    listItem.firstName = input.firstName.toUpperCase()
    listItem.sex = input.sex
    listItem.empName = empName
    listItem.phone = input.phone?.trim() || null
    listItem.esslNo = input.esslNo?.trim() || null
    const employee: Employee = {
      employeeGuid: id,
      shortCode: listItem.shortCode,
      empName,
      category: input.category,
      title: input.title,
      surname: input.surname.toUpperCase(),
      firstName: input.firstName.toUpperCase(),
      otherName: input.otherName,
      sex: input.sex,
      birthDate: input.birthDate,
      placeOfBirth: input.placeOfBirth,
      countryGuid: input.countryGuid,
      natId: input.natId,
      nationalId: input.nationalId,
      emailId: input.emailId,
      phone: listItem.phone,
      esslNo: listItem.esslNo,
      intReligion: input.intReligion,
      maritalStatus: input.maritalStatus,
      countryName: null,
      isApproved: listItem.isApproved,
      statusName: listItem.statusName ?? (listItem.isApproved ? 'Active' : 'Pending'),
      deptGuid: input.deptGuid,
      designationGuid: input.designationGuid,
      campusGuids: input.campusGuids,
    }
    return Promise.resolve(employee)
  }
  return apiPut<Employee>(`/api/v1/users/employees/${id}`, input)
}

// Approve a pending employee — Employee Approvals' own Approve action (see
// employee-approve/page.tsx). Separate from updateEmployee since this
// dedicated endpoint doesn't need the full CreateEmployeeInput payload the
// generic update route requires.
export function approveEmployee(employeeGuid: string): Promise<void> {
  if (MOCK_AUTH) {
    const listItem = mockEmployees.find(e => e.employeeGuid === employeeGuid)
    if (!listItem) return Promise.reject(new Error('Employee not found'))
    listItem.isApproved = true
    listItem.statusName = 'Active'
    return Promise.resolve()
  }
  return apiPost<void>(`/api/v1/users/employees/${employeeGuid}/approve`, {})
}

// PUT /users/employees/{guid}/block, no body (users.employee.edit). Only an
// Active employee can be blocked; anything else 404s "Employee not found or
// not active". Switches their login off and revokes their sessions, so they
// are sent to the login screen on their next request.
export function blockEmployee(employeeGuid: string): Promise<boolean> {
  if (MOCK_AUTH) {
    const listItem = mockEmployees.find(e => e.employeeGuid === employeeGuid)
    if (listItem) {
      listItem.isApproved = false
      listItem.statusName = 'Blocked'
    }
    return Promise.resolve(true)
  }
  return apiPut<boolean>(`/api/v1/users/employees/${employeeGuid}/block`, undefined)
}

// PUT /users/employees/{guid}/unblock, no body (users.employee.edit, same as
// Block). 200 data: true; 404 not_found "Employee not found or not blocked"
// when they aren't blocked. Afterwards they can log in with their existing
// password straight away.
export function unblockEmployee(employeeGuid: string): Promise<boolean> {
  if (MOCK_AUTH) {
    const listItem = mockEmployees.find(e => e.employeeGuid === employeeGuid)
    if (listItem) {
      listItem.isApproved = true
      listItem.statusName = 'Active'
    }
    return Promise.resolve(true)
  }
  // undefined → JSON.stringify gives undefined → the request has no body.
  return apiPut<boolean>(`/api/v1/users/employees/${employeeGuid}/unblock`, undefined)
}
