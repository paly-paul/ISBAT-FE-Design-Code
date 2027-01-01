'use client'
import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ModalProps } from '../types'
import { AuthError } from '@/lib/api/client'
import { SuccessPopup } from '../shared/SuccessPopup'
import { FailurePopup } from '../shared/FailurePopup'
import { SearchSelect } from '@/components/SearchSelect'
import { MultiSelect } from '@/components/MultiSelect'
import DatePicker from '@/components/DatePicker'
import {
  CreateEmployeeInput,
  EMPLOYEE_GENDERS,
  EMPLOYEE_MARITAL_STATUSES,
  formatEmployeeGender,
  getEmployeeStatusInfo,
} from '@/lib/api/employee/employee'
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from '@/lib/api/users/profile'
import { useEmployee, useCreateEmployee, useRequestEmployeeEmailOtp, useUpdateEmployee, useVerifyEmployeeEmailOtp } from '@/hooks/employee/useEmployees'
import { useDepartmentsDropdown } from '@/hooks/config/useDepartments'
import { useDesignationsDropdown } from '@/hooks/config/useDesignations'
import { useCountryDropdown } from '@/hooks/config/useCountries'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import { sameOriginApiUrl } from '@/lib/apiFileUrl'
import { extractApiErrorMessage } from '@/lib/errorMessages'

// Add and Edit share this form — differ in prefill and which mutation runs.

// All 8 employee categories based on legacy system and ERP specification.
export const CATEGORIES: { label: string; category: number; prefix: string }[] = [
  { label: 'Administrative', category: 1, prefix: 'AD' },
  { label: 'Permanent Academic', category: 2, prefix: 'AC' },
  { label: 'Part Time Academic', category: 3, prefix: 'PT' },
  { label: 'Non-Teaching Staff', category: 4, prefix: 'SS' },
  { label: 'Project Staff', category: 5, prefix: 'PP' },
  { label: 'Volunteers', category: 6, prefix: 'VV' },
  { label: 'Interns', category: 7, prefix: 'IN' },
  { label: 'Temporary Administrative', category: 8, prefix: 'TA' },
]

export const TITLES = ['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Prof']

const TITLE_NUMERIC_MAP: Record<string, string> = {
  '1': 'Mr',
  '2': 'Mrs',
  '3': 'Ms',
  '4': 'Dr',
  '5': 'Prof',
  '6': 'Miss',
}

export function normalizeTitle(val?: string | number | null): string {
  if (val === null || val === undefined) return ''
  const str = String(val).trim()
  if (!str) return ''
  if (TITLE_NUMERIC_MAP[str]) return TITLE_NUMERIC_MAP[str]
  const clean = str.replace(/\.+$/, '')
  const match = TITLES.find(t => t.toLowerCase() === clean.toLowerCase() || t.toLowerCase() === str.toLowerCase())
  return match || str
}

export function findCategory(val?: string | number | null) {
  if (val === null || val === undefined || val === '') return CATEGORIES[0]
  if (typeof val === 'number') {
    return CATEGORIES.find(c => c.category === val) ?? CATEGORIES[0]
  }
  const str = String(val).trim()
  const byPrefix = CATEGORIES.find(c => c.prefix.toLowerCase() === str.toLowerCase())
  if (byPrefix) return byPrefix

  if (/^\d+$/.test(str)) {
    const num = Number(str)
    const byNum = CATEGORIES.find(c => c.category === num)
    if (byNum) return byNum
  }

  const byLabel = CATEGORIES.find(c => c.label.toLowerCase() === str.toLowerCase())
  if (byLabel) return byLabel

  if (str.toLowerCase().startsWith('admin')) return CATEGORIES[0]

  return CATEGORIES[0]
}

// Backend enum mappings: Gender (0=Male, 1=Female, 2=Other), Marital Status (0=Single, 1=Married, 2=Divorced, 3=Widowed).
const SEXES = [...EMPLOYEE_GENDERS]
const MARITAL_STATUSES = [...EMPLOYEE_MARITAL_STATUSES]
const RELIGIONS = ['Christian', 'Muslim', 'Hindu', 'Other']
// natId is a Yes/No flag, not a type: "0" = has a national ID (number
// required), "1" = no national ID (number optional).
const NAT_ID_OPTIONS = [
  { value: '0', label: 'Yes' },
  { value: '1', label: 'No' },
]

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Upper and lower case are treated as the same email.
const emailKey = (email: string) => email.trim().toLowerCase()

function sexToNumber(sex: string): number {
  const idx = EMPLOYEE_GENDERS.indexOf(sex as (typeof EMPLOYEE_GENDERS)[number])
  return idx >= 0 ? idx : -1
}

function isAtLeast18(birthDate: string): boolean {
  const dob = new Date(birthDate)
  if (Number.isNaN(dob.getTime())) return false
  const today = new Date()
  let age = today.getFullYear() - dob.getFullYear()
  const m = today.getMonth() - dob.getMonth()
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--
  return age >= 18
}

function getMaxBirthDate(): string {
  const today = new Date()
  const year = today.getFullYear() - 18
  const month = `${today.getMonth() + 1}`.padStart(2, '0')
  const day = `${today.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

interface EmployeeFormModalProps extends ModalProps {
  mode: 'new' | 'edit'
  employeeGuid: string | null
}

export function EmployeeFormModal({ isOpen, onClose, mode, employeeGuid }: EmployeeFormModalProps) {
  const isEdit = mode === 'edit'
  const [saved, setSaved] = useState(false)
  // Save failure popup; closeForm = the employee can't be edited any more, so
  // closing the popup closes the whole form too.
  const [failure, setFailure] = useState<{ msg: string; closeForm?: boolean } | null>(null)
  // Bound straight to the guids POST/PUT /employees take, from the
  // department/designation dropdown endpoints (get-departments-dropdown.md /
  // get-designations-dropdown.md). Independent of each other.
  const [deptGuid, setDeptGuid] = useState('')
  const [designationGuid, setDesignationGuid] = useState('')

  // These fields match the employee create/update payload.
  const [category, setCategory] = useState(CATEGORIES[0].label)
  const [title, setTitle] = useState('')
  const [firstName, setFirstName] = useState('')
  const [surname, setSurname] = useState('')
  const [otherName, setOtherName] = useState('')
  const [sex, setSex] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [placeOfBirth, setPlaceOfBirth] = useState('')
  // Real guid now (2026-09-15) — countryGuid replaced the old intCountryCode
  // position-index hack on both Employee and CreateEmployeeInput (confirmed
  // via get-employee-by-guid.md / post-employee.md's 2026-09-11 changelog
  // entry); the Country master (useCountries()) already returns real
  // countryGuid values, so this can bind directly with no client-side
  // index mapping any more.
  const [countryGuid, setCountryGuid] = useState('')
  const [natId, setNatId] = useState('')
  const [nationalId, setNationalId] = useState('')
  const [emailId, setEmailId] = useState('')
  // Email verification by OTP (employee-create-edit-page.md, 2027-01-01).
  // Both belong to the email in the field; editing it discards them.
  const [challenge, setChallenge] = useState<{ token: string; masked: string; expiryMinutes: number } | null>(null)
  const [otp, setOtp] = useState('')
  const [verificationToken, setVerificationToken] = useState('')
  const [phone, setPhone] = useState('')
  const [esslNo, setEsslNo] = useState('')
  const [religion, setReligion] = useState('')
  const [maritalStatus, setMaritalStatus] = useState('')
  // Real field now (2026-09-15) — campusGuids is confirmed on
  // CreateEmployeeInput (post-employee.md/put-employee.md, 2026-09-11: "the
  // employee can be assigned to one or more campuses simultaneously").
  const [campusGuids, setCampusGuids] = useState<string[]>([])
  // Add only: POST /employees takes an optional photo, but PUT /employees/{guid}
  // has no photo field and the only other photo endpoint (PUT /employees/me/photo)
  // changes the signed-in user's own photo. Edit just shows the current one.
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const { data: employee } = useEmployee(isEdit ? employeeGuid : null)
  const createEmployee = useCreateEmployee()
  const updateEmployee = useUpdateEmployee()
  const requestOtp = useRequestEmployeeEmailOtp()
  const verifyOtp = useVerifyEmployeeEmailOtp()
  const otpBusy = requestOtp.isPending || verifyOtp.isPending
  // Always on Add; on Edit only when the email really changes.
  const needsVerification = isEdit ? !!employee && emailKey(emailId) !== emailKey(employee.emailId ?? '') : true

  // Designation and department are independent (employee-create-edit-page.md,
  // 2026-11-22): any designation can go with any department, and the
  // department is saved on the employee itself. Both dropdowns load their
  // full list in one call, so SearchSelect's own filter covers search.
  const departmentsQuery = useDepartmentsDropdown(isOpen)
  const designationsQuery = useDesignationsDropdown(isOpen)
  const { data: departments = [], isLoading: departmentsLoading } = departmentsQuery
  const { data: designations = [], isLoading: designationsLoading } = designationsQuery
  const queryClient = useQueryClient()

  const countriesQuery = useCountryDropdown(isOpen)
  const { data: countries = [] } = countriesQuery
  // The campus doc explicitly calls for GET /academic/campus/dropdown, not
  // the paginated campus list useCampuses() hits.
  const { data: campuses = [] } = useCampusDropdown()
  const campusOptions = campuses.map(c => ({ value: c.campusGuid, label: c.campusName }))
  const countryOptions = useMemo(() => countries.map(c => ({ value: c.countryGuid, label: c.countryName })), [countries])
  const defaultCountryGuid = countries.find(c => c.isDefault || (c as any).defaultCountry === 1)?.countryGuid ?? ''

  // On Edit, the employee's saved department/designation is kept as an
  // option even if the list doesn't have it (e.g. since deleted), so the
  // picker shows the current value instead of going blank.
  const departmentOptions = useMemo(() => {
    const opts = departments.map(d => ({ value: d.deptGuid, label: d.deptName }))
    if (deptGuid && deptGuid === employee?.deptGuid && !opts.some(o => o.value === deptGuid)) {
      opts.unshift({ value: deptGuid, label: employee.departmentName ?? 'Current department' })
    }
    return opts
  }, [departments, deptGuid, employee])
  const designationOptions = useMemo(() => {
    const opts = designations.map(d => ({ value: d.designationGuid, label: d.designationName }))
    if (designationGuid && designationGuid === employee?.designationGuid && !opts.some(o => o.value === designationGuid)) {
      opts.unshift({ value: designationGuid, label: employee.designationName ?? 'Current designation' })
    }
    return opts
  }, [designations, designationGuid, employee])

  // Reuse the API validation messages so the form shows issues immediately.
  function validate(): Record<string, string> {
    const e: Record<string, string> = {}
    const selectedCategory = findCategory(category)
    if (!selectedCategory || selectedCategory.category <= 0) e.category = 'Select Category before proceeding!'
    if (!title.trim()) e.title = 'Select Title before proceeding!'
    if (!surname.trim()) e.surname = 'Surname cannot be left blank!'
    if (!firstName.trim()) e.firstName = 'First Name cannot be left blank!'
    if (sexToNumber(sex) < 0) e.sex = 'Select Gender before proceeding!'
    if (!birthDate) e.birthDate = 'Date Of Birth cannot be left blank!'
    else if (!isAtLeast18(birthDate)) e.birthDate = 'The minimum age should be 18 years.'
    if (!placeOfBirth.trim()) e.placeOfBirth = 'Place Of Birth cannot be left blank!'
    if (!natId.trim()) e.natId = 'Select National ID (Yes/No) before proceeding!'
    if (natId.trim() === '0' && !nationalId.trim()) e.nationalId = 'National ID cannot be left blank!'
    if (!emailId.trim()) e.emailId = 'Email ID cannot be left blank!'
    else if (!EMAIL_RE.test(emailId.trim())) e.emailId = 'Invalid Email ID!'
    if (phone.trim().length > 50) e.phone = 'Mobile no. must be 50 characters or fewer.'
    if (esslNo.trim().length > 20) e.esslNo = 'ESSL no. must be 20 characters or fewer.'
    if (!maritalStatus.trim()) e.maritalStatus = 'Select Marital Status before proceeding!'
    if (!deptGuid) e.department = 'Select Department before proceeding!'
    if (!designationGuid) e.designation = 'Select Designation before proceeding!'
    if (campusGuids.length === 0) e.campusGuids = 'Select at least one Campus before proceeding!'
    return e
  }

  function clearError(field: string) {
    setErrors(prev => (prev[field] ? { ...prev, [field]: '' } : prev))
  }

  useEffect(() => {
    if (!isOpen) return
    if (isEdit && employee) {
      const cat = findCategory(employee.category) || findCategory(employee.shortCode?.split('/')[0])
      setCategory(cat.label)
      setTitle(normalizeTitle(employee.title))
      setFirstName(employee.firstName)
      setSurname(employee.surname)
      setOtherName(employee.otherName ?? '')
      setSex(formatEmployeeGender(employee.sex, employee.genderLabel))
      setBirthDate(employee.birthDate.slice(0, 10))
      setPlaceOfBirth(employee.placeOfBirth)
      setCountryGuid(employee.countryGuid ?? '')
      setNatId((employee.natId ?? '').trim())
      setNationalId(employee.nationalId ?? '')
      setEmailId(employee.emailId)
      setPhone(employee.phone ?? '')
      setEsslNo(employee.esslNo ?? '')
      setReligion(employee.intReligion ? RELIGIONS[employee.intReligion - 1] ?? '' : '')
      setMaritalStatus(
        EMPLOYEE_MARITAL_STATUSES[employee.maritalStatus] ??
          EMPLOYEE_MARITAL_STATUSES.find(m => m.toLowerCase() === (employee.maritalStatusLabel ?? '').trim().toLowerCase()) ??
          ''
      )
      setDeptGuid(employee.deptGuid ?? '')
      setDesignationGuid(employee.designationGuid ?? '')
      setCampusGuids(employee.campusGuids ?? [])
    } else if (!isEdit) {
      setDeptGuid(''); setDesignationGuid('')
      setCategory(CATEGORIES[0].label)
      setTitle(''); setFirstName(''); setSurname(''); setOtherName('')
      setSex(''); setBirthDate(''); setPlaceOfBirth(''); setCountryGuid('')
      setNatId(''); setNationalId(''); setEmailId(''); setPhone(''); setEsslNo('')
      setReligion(''); setMaritalStatus('')
      setCampusGuids([])
    }
    setChallenge(null); setOtp(''); setVerificationToken('')
    setPhoto(null)
    setErrors({})
  }, [isOpen, isEdit, employee])

  // Frees the preview's object URL when the photo is replaced, removed, or the
  // modal unmounts.
  useEffect(() => {
    if (!photo) return
    return () => URL.revokeObjectURL(photo.preview)
  }, [photo])

  if (!isOpen) return null

  function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!PHOTO_TYPES.includes(file.type)) { setErrors(prev => ({ ...prev, photo: 'Photo must be a JPG or PNG image.' })); return }
    if (file.size === 0 || file.size > PHOTO_MAX_BYTES) { setErrors(prev => ({ ...prev, photo: 'Photo must be 2 MB or smaller.' })); return }
    clearError('photo')
    setPhoto({ file, preview: URL.createObjectURL(file) })
  }

  function handleClose() { setSaved(false); setFailure(null); setErrors({}); onClose() }

  function resetVerification() { setChallenge(null); setOtp(''); setVerificationToken('') }

  function handleSendOtp() {
    const email = emailId.trim()
    if (!EMAIL_RE.test(email)) {
      setErrors(prev => ({ ...prev, emailId: email ? 'Invalid Email ID!' : 'Email ID cannot be left blank!' }))
      return
    }
    clearError('emailId'); clearError('otp')
    requestOtp.mutate({ email, employeeGuid: isEdit && employeeGuid ? employeeGuid : undefined }, {
      onSuccess: res => {
        setChallenge({ token: res.challengeToken, masked: res.maskedEmail, expiryMinutes: res.expiryMinutes })
        setOtp('')
      },
      onError: error => setErrors(prev => ({ ...prev, emailId: extractApiErrorMessage(error, 'Could not send the OTP.') })),
    })
  }

  function handleVerifyOtp() {
    if (!challenge) return
    clearError('otp')
    verifyOtp.mutate({ email: emailId.trim(), challengeToken: challenge.token, otp }, {
      onSuccess: res => { resetVerification(); clearError('emailId'); setVerificationToken(res.verificationToken) },
      onError: error => {
        const msg = extractApiErrorMessage(error, 'Could not verify the OTP.')
        setOtp('')
        if (error instanceof AuthError && error.code === 'otp_max_attempts') {
          // This OTP is used up; only a new one from Send OTP can be verified.
          setChallenge(null)
          setErrors(prev => ({ ...prev, emailId: msg }))
        } else {
          setErrors(prev => ({ ...prev, otp: msg }))
        }
      },
    })
  }

  // Save errors per employee-create-edit-page.md. Returns true when handled.
  function handleSaveError(error: Error, fallback: string) {
    const code = error instanceof AuthError ? error.code : undefined
    if (code === 'conflict') {
      const e = { emailId: error.message || 'Another employee already uses this email.' }
      setErrors(prev => ({ ...prev, ...e }))
      scrollToFirstError(e)
      return
    }
    if (code === 'bad_request' && /^email is not verified/i.test(error.message)) {
      // Token missing or expired: the email has to be verified again.
      const e = { emailId: error.message }
      resetVerification()
      setErrors(prev => ({ ...prev, ...e }))
      scrollToFirstError(e)
      return
    }
    if (code === 'bad_request') {
      // A picked country, designation or department no longer exists.
      departmentsQuery.refetch(); designationsQuery.refetch(); countriesQuery.refetch()
      setFailure({ msg: error.message || 'Invalid country, designation, or department.' })
      return
    }
    if (code === 'not_found' && isEdit) {
      // The employee was blocked or deleted meanwhile.
      queryClient.invalidateQueries({ queryKey: ['employees'] })
      setFailure({ msg: error.message || 'This employee can no longer be edited.', closeForm: true })
      return
    }
    const list = error instanceof AuthError && error.errors?.length ? error.errors.join(' ') : ''
    setFailure({ msg: list || error.message || fallback })
  }

  function handleSubmit() {
    if (isEdit && !employeeGuid) return
    const validationErrors = validate()
    setErrors(validationErrors)
    scrollToFirstError(validationErrors)
    if (Object.keys(validationErrors).length > 0) return

    const selectedCategory = findCategory(category)
    const resolvedTitle = normalizeTitle(title) || title.trim()
    const input: CreateEmployeeInput = {
      category: selectedCategory.category,
      categoryPrefix: selectedCategory.prefix,
      title: resolvedTitle,
      surname,
      firstName,
      designationGuid,
      deptGuid,
      otherName: otherName.trim() || null,
      sex: sexToNumber(sex),
      birthDate,
      placeOfBirth,
      countryGuid: countryGuid || defaultCountryGuid,
      natId: natId.trim(),
      nationalId: natId.trim() === '1' ? null : (nationalId.trim() || null),
      emailId: emailId.trim(),
      emailVerificationToken: needsVerification ? verificationToken : undefined,
      // Send trimmed string (including "") so PUT can clear saved values when emptied.
      phone: phone.trim(),
      esslNo: esslNo.trim(),
      intReligion: religion ? RELIGIONS.indexOf(religion) + 1 : null,
      maritalStatus: Math.max(0, MARITAL_STATUSES.indexOf(maritalStatus as (typeof EMPLOYEE_MARITAL_STATUSES)[number])),
      campusGuids,
    }

    if (isEdit && employeeGuid) {
      updateEmployee.mutate(
        { id: employeeGuid, input },
        {
          onSuccess: () => setSaved(true),
          onError: (error: Error) => handleSaveError(error, 'Failed to update employee'),
        },
      )
    } else {
      createEmployee.mutate({ input, photo: photo?.file ?? null }, {
        onSuccess: () => setSaved(true),
        onError: (error: Error) => handleSaveError(error, 'Failed to add employee'),
      })
    }
  }

  const isPending = isEdit ? updateEmployee.isPending : createEmployee.isPending

  if (saved) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 400 }}>
          <SuccessPopup
            title={isEdit ? 'Employee Updated!' : 'Employee Added!'}
            subtitle={isEdit ? 'Your changes have been saved successfully.' : 'The new employee has been saved successfully.'}
            onClose={handleClose}
          />
        </div>
      </div>
    )
  }

  if (failure) {
    return (
      <div className="modal-overlay open">
        <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
          <FailurePopup
            title="Couldn't Save Employee"
            subtitle={failure.msg}
            onClose={() => { if (failure.closeForm) handleClose(); else setFailure(null) }}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="modal-overlay open" id={isEdit ? 'edit-employee-modal' : 'new-employee-modal'}>
      <div className="modal modal-80 modal-flex" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className={`lni ${isEdit ? 'lni-pencil' : 'lni-user'}`}></i> {isEdit ? 'Edit Employee' : 'Add Employee'}</div>
          <button className="modal-close" onClick={onClose}><i className="lni lni-close"></i></button>
        </div>

        <div className="modal-scroll">

          {isEdit && employee && (() => {
            const statusInfo = getEmployeeStatusInfo(employee.isApproved, employee.statusName)
            return (
              <div className="flex flex-wrap items-center gap-6 mb-4 p-3 rounded-lg" style={{ background: 'var(--g50)', border: '1px solid var(--g200)' }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--g500)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Employee Code</div>
                  <div className="font-mono text-sm font-semibold text-b700">{employee.shortCode || '—'}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--g500)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Status</div>
                  <span className={`badge ${statusInfo.badgeClass}`} title={statusInfo.hint}>
                    <span className="bdot"></span>{statusInfo.label}
                  </span>
                </div>
              </div>
            )
          })()}

          {/* Personal Details */}
          <div className="sec-divider">Personal Details</div>
          {isEdit ? (
            <div className="prof-photo-row">
              <div className={`prof-photo-zone${employee?.photoUrl ? ' has-photo' : ''}`} style={{ cursor: 'default' }}>
                <div className="prof-photo-icon"><i className="lni lni-user"></i><small>No photo</small></div>
                {employee?.photoUrl && <img className="prof-photo-preview" src={sameOriginApiUrl(employee.photoUrl) ?? employee.photoUrl} alt="Employee photo" />}
              </div>
              <div className="prof-photo-info">
                <div className="prof-photo-title">Profile Photo</div>
                <div className="prof-photo-hint">The photo can&rsquo;t be changed here. The employee can update it from their own profile.</div>
              </div>
            </div>
          ) : (
            <div className="prof-photo-row">
              <label className={`prof-photo-zone${photo ? ' has-photo' : ''}`}>
                <input type="file" accept="image/jpeg,image/png" onChange={handlePhotoPick} aria-label="Upload profile photo" />
                <div className="prof-photo-icon"><i className="lni lni-camera"></i><small>Photo</small></div>
                {photo && <img className="prof-photo-preview" src={photo.preview} alt="Selected photo" />}
              </label>
              <div className="prof-photo-info">
                <div className="prof-photo-title">Profile Photo <span style={{ fontWeight: 400, color: 'var(--g500)' }}>(optional)</span></div>
                <div className="prof-photo-hint">Click the circle to {photo ? 'choose a different photo' : 'add a passport-style photo'} · JPG / PNG · max 2 MB</div>
                {errors.photo && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.photo}</p>}
                {photo && (
                  <button type="button" className="btn btn-neu btn-sm" style={{ marginTop: 8 }} onClick={() => setPhoto(null)}>
                    <i className="lni lni-trash-can"></i> Remove
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="g3">
            <div className="fg">
              <div className="lbl">Category <span className="req">*</span></div>
              <SearchSelect
                placeholder="Select category…"
                options={CATEGORIES.map(c => c.label)}
                value={category}
                onChange={v => { setCategory(v); clearError('category') }}
              />
              {errors.category && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.category}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Title <span className="req">*</span></div>
              <SearchSelect
                placeholder="Select title…"
                options={TITLES}
                value={title}
                onChange={v => { setTitle(v); clearError('title') }}
              />
              {errors.title && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.title}</p>}
            </div>
            <div className="fg">
              <div className="lbl">First Name <span className="req">*</span></div>
              <input className="ctrl" type="text" placeholder={isEdit ? undefined : 'First name'} value={firstName} onChange={e => { setFirstName(e.target.value); clearError('firstName') }} style={errors.firstName ? { borderColor: 'var(--red)' } : undefined} />
              {errors.firstName && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.firstName}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Surname <span className="req">*</span></div>
              <input className="ctrl" type="text" placeholder={isEdit ? undefined : 'Surname'} value={surname} onChange={e => { setSurname(e.target.value); clearError('surname') }} style={errors.surname ? { borderColor: 'var(--red)' } : undefined} />
              {errors.surname && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.surname}</p>}
            </div>
            <div className="fg"><div className="lbl">Other Name</div><input className="ctrl" type="text" placeholder="Other name" value={otherName} onChange={e => setOtherName(e.target.value)} /></div>
            <div className="fg">
              <div className="lbl">Email <span className="req">*</span></div>
              <div className="flex items-center gap-2">
                <input className="ctrl" type="email" aria-label="Email" readOnly={otpBusy} value={emailId} onChange={e => { setEmailId(e.target.value); resetVerification(); clearError('emailId'); clearError('otp') }} style={{ flex: 1, minWidth: 0, ...(errors.emailId ? { borderColor: 'var(--red)' } : {}) }} />
                {needsVerification && (verificationToken
                  ? <span className="badge badge-green shrink-0" role="status"><i className="lni lni-checkmark-circle" aria-hidden="true"></i> Verified</span>
                  : <button type="button" className="btn btn-neu btn-sm shrink-0" disabled={otpBusy} onClick={handleSendOtp}>{requestOtp.isPending ? 'Sending…' : 'Send OTP'}</button>)}
              </div>
              {errors.emailId && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.emailId}</p>}
              {needsVerification && challenge && (
                <>
                  <div className="flex items-center gap-2" style={{ marginTop: 8 }}>
                    <input className="ctrl" type="text" aria-label="OTP" placeholder="6-digit OTP" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e => { setOtp(e.target.value.replace(/\D/g, '')); clearError('otp') }} style={{ flex: 1, minWidth: 0, ...(errors.otp ? { borderColor: 'var(--red)' } : {}) }} />
                    <button type="button" className="btn btn-primary btn-sm shrink-0" disabled={otpBusy || otp.length !== 6} onClick={handleVerifyOtp}>{verifyOtp.isPending ? 'Verifying…' : 'Verify'}</button>
                  </div>
                  {errors.otp && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.otp}</p>}
                  <p style={{ color: 'var(--g500)', fontSize: 12, marginTop: 4 }}>OTP sent to {challenge.masked}. It expires in {challenge.expiryMinutes} minutes.</p>
                </>
              )}
            </div>
            <div className="fg">
              <div className="lbl">Mobile no.</div>
              <input className="ctrl" type="tel" maxLength={50} placeholder="e.g. 0772123456" value={phone} onChange={e => { setPhone(e.target.value); clearError('phone') }} style={errors.phone ? { borderColor: 'var(--red)' } : undefined} />
              {errors.phone && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.phone}</p>}
            </div>
            <div className="fg">
              <div className="lbl">ESSL no.</div>
              <input className="ctrl" type="text" maxLength={20} placeholder="Biometric attendance no." value={esslNo} onChange={e => { setEsslNo(e.target.value); clearError('esslNo') }} style={errors.esslNo ? { borderColor: 'var(--red)' } : undefined} />
              {errors.esslNo && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.esslNo}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Sex <span className="req">*</span></div>
              <SearchSelect placeholder="Select…" options={SEXES} value={sex} onChange={v => { setSex(v); clearError('sex') }} />
              {errors.sex && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.sex}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Date of Birth <span className="req">*</span></div>
              <DatePicker
                value={birthDate}
                maxYmd={getMaxBirthDate()}
                // The max is 18 years ago, so a later date means under-age,
                // not a future date — use the form's own wording.
                rangeMessage="The minimum age should be 18 years."
                onChange={v => { setBirthDate(v); clearError('birthDate') }}
                hasError={!!errors.birthDate}
              />
              {errors.birthDate && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.birthDate}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Place of Birth <span className="req">*</span></div>
              <input className="ctrl" type="text" placeholder={isEdit ? undefined : 'e.g. Kampala'} value={placeOfBirth} onChange={e => { setPlaceOfBirth(e.target.value); clearError('placeOfBirth') }} style={errors.placeOfBirth ? { borderColor: 'var(--red)' } : undefined} />
              {errors.placeOfBirth && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.placeOfBirth}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Country</div>
              <SearchSelect placeholder="Select…" options={countryOptions} value={countryGuid} onChange={setCountryGuid} />
            </div>
            <div className="fg">
              <div className="lbl">Has National ID? <span className="req">*</span></div>
              <SearchSelect
                placeholder="Select…"
                options={NAT_ID_OPTIONS}
                value={natId}
                onChange={v => {
                  const trimmed = v.trim()
                  setNatId(trimmed)
                  clearError('natId')
                  if (trimmed !== '0') clearError('nationalId')
                  if (trimmed === '1') setNationalId('')
                }}
              />
              {errors.natId && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.natId}</p>}
            </div>
            {natId.trim() !== '1' && (
              <div className="fg">
                <div className="lbl">National ID Number {natId.trim() === '0' && <span className="req">*</span>}</div>
                <input className="ctrl" type="text" placeholder={isEdit ? undefined : 'e.g. CM12345678'} value={nationalId} onChange={e => { setNationalId(e.target.value); clearError('nationalId') }} style={errors.nationalId ? { borderColor: 'var(--red)' } : undefined} />
                {errors.nationalId && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.nationalId}</p>}
              </div>
            )}
            <div className="fg">
              <div className="lbl">Marital Status <span className="req">*</span></div>
              <SearchSelect placeholder="Select…" options={MARITAL_STATUSES} value={maritalStatus} onChange={v => { setMaritalStatus(v); clearError('maritalStatus') }} />
              {errors.maritalStatus && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.maritalStatus}</p>}
            </div>
          </div>

          {/* Job — designation and department are separate choices; both show
              on the employee's own profile under Job. */}
          <div className="sec-divider">Job</div>
          <div className="g3">
            <div className="fg">
              <div className="lbl">Designation <span className="req">*</span></div>
              <SearchSelect
                placeholder="Select designation…"
                options={designationOptions}
                value={designationGuid}
                onChange={v => { setDesignationGuid(v); clearError('designation') }}
                isLoading={designationsLoading}
              />
              {errors.designation && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.designation}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Department <span className="req">*</span></div>
              <SearchSelect
                placeholder="Select department…"
                options={departmentOptions}
                value={deptGuid}
                onChange={v => { setDeptGuid(v); clearError('department') }}
                isLoading={departmentsLoading}
              />
              {errors.department && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.department}</p>}
            </div>
            <div className="fg">
              <div className="lbl">Campus Assignment <span className="req">*</span></div>
              <MultiSelect
                placeholder="Select campuses…"
                options={campusOptions}
                value={campusGuids}
                onChange={vals => { setCampusGuids(vals); clearError('campusGuids') }}
              />
              {errors.campusGuids && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{errors.campusGuids}</p>}
            </div>
          </div>

        </div>

        <div className="modal-footer">
          <button className="btn btn-neu" onClick={handleClose}>Cancel</button>
          <button className="btn btn-primary" disabled={isPending || (needsVerification && !verificationToken)} onClick={handleSubmit}>
            <i className="lni lni-checkmark"></i> {isPending ? (isEdit ? 'Saving…' : 'Adding…') : (isEdit ? 'Update Employee' : 'Add Employee')}
          </button>
        </div>
      </div>
    </div>
  )
}
