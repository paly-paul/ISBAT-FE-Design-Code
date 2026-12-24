'use client'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { SearchSelect } from '@/components/SearchSelect'
import DatePicker from '@/components/DatePicker'
import { FailurePopup } from '@/components/modals/shared/FailurePopup'
import { DocumentPreviewModal } from '@/components/modals/shared/DocumentPreviewModal'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { useCampusDropdown } from '@/hooks/config/useCampuses'
import { useSemestersForProgram } from '@/hooks/academic/useSemesters'
import { useBatchTimesDropdown } from '@/hooks/config/useBatchTimes'
import { useAdmissionBatchDropdown } from '@/hooks/academic/useBatches'
import { useCountriesForPicker } from '@/hooks/config/useCountries'
import { useFeeStructureDropdown } from '@/hooks/academic/useProgramFeeStructure'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { codeName } from '@/lib/codeName'
import { useMenuPagePermissions, usePagePermissions } from '@/hooks/users/usePagePermissions'
import { sanitizePhoneInput, sanitizeNameInput } from '@/lib/errorMessages'
import { consumeFilingPrefill } from '@/lib/filingHandoff'
import { AuthError } from '@/lib/api/client'
import { scrollToFirstError } from '@/lib/scrollToFirstError'
import {
  FilingApplicationSearchResult,
  useApplicationByPaymentGuid,
  useDeleteQualification,
  useSaveGeneral,
  useSaveQualification,
  useSearchApplicationsForFilingInfinite,
  useSubmitApplication,
  useUpdateQualification,
  useUploadPhoto,
} from '@/hooks/admission/useApplicationFiling'
import { filingResultFromNewPayment, type ApplicationDetailDto } from '@/lib/api/admission/applicationFiling'

// Family Details tab removed per the Application Filling requirements doc
// (req. 10) — sponsorship fields already live in Personal Info.
type Tab = 'personal' | 'qualifications' | 'documents'
const TABS: { id: Tab; label: string; icon: string; desc: string }[] = [
  { id: 'personal',       label: 'Personal Info',    icon: 'lni-user-4',     desc: 'Applicant, programme and passport/visa details' },
  { id: 'qualifications', label: 'Qualifications',   icon: 'lni-graduation', desc: 'Academic qualifications and proof documents' },
  { id: 'documents',      label: 'Documents',        icon: 'lni-folder-2',   desc: 'Photo, uploaded documents and final submission' },
]

// Nationality/Sponsor Country use the real, confirmed guid-bearing Country
// source — GET /api/v1/users/countries (useCountries(), same one Country
// Master uses) — not Application-Filling's own Countries.bru dropdown,
// which turned out to have no guid at all (see the note on
// CountryDropdownDto in lib/api/admission/applicationFiling.ts).
// RELIGIONS/MARITAL and the Passport Expiry/Country of Issue/Visa Number/
// Visa Type/UNHCR Case Number fields below still have no counterpart
// anywhere in the Application Filling docs — kept as decorative/local
// fields (not sent), same treatment as Application Source/Receipt Type on
// the payment page. Country of Issue keeps this local list rather than the
// real dropdown since it isn't part of any confirmed payload.
const COUNTRIES_OF_ISSUE = ['Ugandan', 'Kenyan', 'Tanzanian', 'Rwandan', 'Burundian', 'South Sudanese', 'Congolese', 'Other']
const RELIGIONS      = ['Christian', 'Muslim', 'Hindu', 'Buddhist', 'Other']
const MARITAL        = ['Single', 'Married', 'Divorced', 'Widowed']
// The backend's gender codes: 0 = Male, 1 = Female, 2 = Other — the same
// enum the enquiry forms use (GET /admissions/enums/genders). This list was
// once 0 = Female / 1 = Male, which saved every applicant with the opposite
// gender and made Vetting show it swapped.
const GENDERS        = ['Male', 'Female', 'Other']
const genderFromCode = (g: number | null | undefined) => (g != null && GENDERS[g]) || ''
const genderToCode = (label: string) => { const i = GENDERS.indexOf(label); return i === -1 ? null : i }
const SPONSOR_TYPES  = ['Self', 'Parent/Guardian', 'Government', 'Organization', 'Other']
const COUNTRY_CODES  = [
  { value: '+256', label: '+256 · Uganda' },
  { value: '+254', label: '+254 · Kenya' },
  { value: '+255', label: '+255 · Tanzania' },
  { value: '+250', label: '+250 · Rwanda' },
  { value: '+257', label: '+257 · Burundi' },
  { value: '+211', label: '+211 · South Sudan' },
  { value: '+243', label: '+243 · DR Congo' },
  { value: '+91',  label: '+91 · India' },
  { value: '+44',  label: '+44 · United Kingdom' },
  { value: '+1',   label: '+1 · USA/Canada' },
]

// The application has one free-text phone field and no separate dial code
// (post-application-general.md), so the code is saved with the number —
// "+254 712345678" — and Vetting shows it exactly as entered. Reading it
// back splits off a known code: written with "+", or a bare 11+ digit number
// that starts with one (e.g. "256772100038"). Anything else is the number
// alone (code: null), so the picker keeps its default.
const DIAL_CODES_LONGEST_FIRST = COUNTRY_CODES.map(c => c.value).sort((a, b) => b.length - a.length)
function splitSavedPhone(raw: string | null | undefined): { code: string | null; number: string } {
  const compact = (raw ?? '').replace(/[\s-]/g, '')
  if (!compact || compact === 'null') return { code: null, number: '' }
  const digits = compact.replace(/^\+/, '')
  const code = DIAL_CODES_LONGEST_FIRST.find(c => digits.startsWith(c.slice(1)))
  if (code && (compact.startsWith('+') || digits.length >= 11)) return { code, number: digits.slice(code.length - 1) }
  return { code: null, number: digits }
}

interface QualRow {
  id: number
  institution: string
  university: string
  passYear: string
  grade: string
  yearsTaken: string
  proofFile: File | null
  savedId: number | null
  // A qualification loaded from the server: its proof is already on file.
  savedProofName: string | null
  proofUrl: string | null
  // Set while a saved row is being edited: its saved values, for Cancel.
  original?: QualRow
}

type SavedDocument = NonNullable<ApplicationDetailDto['documents']>[number]

// The saved, uploaded document of one type, or null.
function savedDocument(documents: ApplicationDetailDto['documents'], type: string): SavedDocument | null {
  return documents?.find(d => d.uploaded && d.documentType?.toLowerCase() === type.toLowerCase()) ?? null
}

function emptyQualRow(id: number): QualRow {
  return { id, institution: '', university: '', passYear: '', grade: '', yearsTaken: '', proofFile: null, savedId: null, savedProofName: null, proofUrl: null }
}

// Qualification duration (yearsTaken) — whole years, per the API.
const QUAL_DURATION_MIN = 1
const QUAL_DURATION_MAX = 10
// POST /application-filling/qualifications limits.
const QUAL_TEXT_MAX = 200
const QUAL_GRADE_MAX = 50
const PASS_YEAR_MIN = 1950
// POST /application-filling/photo: extension-checked only.
const PHOTO_EXT_RE = /\.(jpe?g|png|bmp)$/i
const PHOTO_TYPE_MESSAGE = 'Only JPG, PNG, or BMP images are accepted.'
const PHOTO_COMPRESS_THRESHOLD_BYTES = 300 * 1024
const PHOTO_MAX_DIMENSION = 1200

// Downscales oversized camera/phone photos client-side before uploading so
// multi-megabyte images don't stall the photo upload and submission flow.
async function compressPhotoFile(file: File): Promise<File> {
  if (file.size <= PHOTO_COMPRESS_THRESHOLD_BYTES || typeof document === 'undefined') return file
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = err => reject(err)
      el.src = objectUrl
    })
    const { naturalWidth: w, naturalHeight: h } = img
    if (!w || !h) return file
    const scale = Math.min(1, PHOTO_MAX_DIMENSION / Math.max(w, h))
    const targetW = Math.max(1, Math.round(w * scale))
    const targetH = Math.max(1, Math.round(h * scale))
    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(img, 0, 0, targetW, targetH)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob || blob.size >= file.size) return file
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo'
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

// `error` renders the same inline field message the academic forms use
// (.field-err, picked up by scrollToFirstError).
function Field({ label, req, children, span, error }: { label: string; req?: boolean; span?: number; children: React.ReactNode; error?: string }) {
  return (
    <div className={span === 2 ? 'fg span2' : span === 3 ? 'fg span3' : 'fg'}>
      <label className="lbl">{label}{req && <span className="req">*</span>}</label>
      {children}
      {error && <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{error}</p>}
    </div>
  )
}
function Input({ placeholder, type = 'text', readOnly, value, onChange, inputMode, maxLength, hasError, minYmd, maxYmd, rangeMessage }: { placeholder?: string; type?: string; readOnly?: boolean; value?: string; onChange?: (v: string) => void; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']; maxLength?: number; hasError?: boolean; minYmd?: string; maxYmd?: string; rangeMessage?: string }) {
  if (type === 'date' && !readOnly) {
    return <DatePicker value={value} onChange={v => onChange?.(v)} placeholder={placeholder} minYmd={minYmd} maxYmd={maxYmd} rangeMessage={rangeMessage} hasError={hasError} />
  }
  // .no-spinner strips the native up/down arrows on type="number" fields
  // (Year below) — same class already used for Exchange Rates' number
  // inputs elsewhere in the app.
  const className = type === 'number' ? 'ctrl no-spinner' : 'ctrl'
  if (value !== undefined) {
    return <input className={className} type={type} placeholder={placeholder} readOnly={readOnly} inputMode={inputMode} maxLength={maxLength} value={value} onChange={e => onChange?.(e.target.value)} style={hasError ? { borderColor: 'var(--red)' } : undefined} aria-invalid={hasError || undefined} />
  }
  return <input className={className} type={type} placeholder={placeholder} readOnly={readOnly} />
}
function Select({ options, placeholder, value, onChange }: { options: string[]; placeholder?: string; value?: string; onChange?: (v: string) => void }) {
  return <SearchSelect placeholder={placeholder || 'Select...'} options={options} value={value} onChange={onChange} />
}
// `saved` is a document already on the application: the box then shows its name
// with a View button, until a new file is picked to replace it.
function FileZone({ hint = 'Click to upload', file, onChange, hasError, saved, onView }: { hint?: string; file?: File | null; onChange?: (f: File | null) => void; hasError?: boolean; saved?: SavedDocument | null; onView?: (url: string) => void }) {
  const [dragActive, setDragActive] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  // A picked file used to be replaceable but never removable. Clearing also
  // resets the native input, or re-picking the same file wouldn't fire
  // onChange. Only clears the local pick — a document already saved to the
  // application isn't deleted server-side.
  function removeFile(e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation()
    if (inputRef.current) inputRef.current.value = ''
    onChange?.(null)
  }
  const showSaved = !!saved && !file
  return (
    <div
      className={`file-zone${showSaved ? ' has-saved' : ''}${dragActive ? ' drag-active' : ''}`}
      style={hasError ? { borderColor: 'var(--red)' } : undefined}
      onDragOver={e => { e.preventDefault(); setDragActive(true) }}
      onDragLeave={() => setDragActive(false)}
      onDrop={e => {
        e.preventDefault(); setDragActive(false)
        const dropped = e.dataTransfer.files?.[0]
        if (dropped) onChange?.(dropped)
      }}
    >
      <input ref={inputRef} type="file" onChange={e => onChange?.(e.target.files?.[0] ?? null)} />
      {saved && !file ? (
        <>
          <i className="lni lni-files file-zone-icon" aria-hidden="true" />
          <div className="fz-saved-text">
            <span className="fz-saved-name" title={saved.fileName || undefined}>{saved.fileName || 'Uploaded document'}</span>
            <span className="fz-saved-hint">Click or drop a file to replace</span>
          </div>
          {saved.url && onView && (
            // z-index puts it above the invisible file input, so it views instead of replacing.
            <button type="button" className="btn btn-neu btn-sm fz-saved-view" aria-label={`View ${saved.fileName || 'document'}`} onClick={() => onView(saved.url as string)}>
              <i className="lni lni-eye" aria-hidden="true" /> View
            </button>
          )}
        </>
      ) : (
        <>
          <i className={`lni ${file ? 'lni-checkmark-circle' : 'lni-cloud-upload'} file-zone-icon`} style={file ? { color: 'var(--green)' } : undefined} />
          <p>{file ? file.name : hint}</p>
        </>
      )}
      {file && onChange && (
        // Sits above the full-size invisible file input (z-index), so this
        // click removes instead of opening the file dialog.
        <button
          type="button"
          className="btn btn-neu btn-sm"
          style={{ position: 'relative', zIndex: 1, marginTop: 8 }}
          onClick={removeFile}
          aria-label={`Remove ${file.name}`}
        >
          <i className="lni lni-trash-can" aria-hidden="true" /> Remove
        </button>
      )}
    </div>
  )
}

// Two-letter initials for the avatar chips in the applicant search dropdown
// and the selected-applicant profile strip — falls back to '?' when there's
// nothing to initial from (name still loading, or genuinely blank).
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase()
}

// firstName often carries the full name with lastName null in real data
// (see FilingApplicationSearchResult) — join whatever's present.
function applicantName(a: FilingApplicationSearchResult): string {
  return [a.firstName, a.lastName].filter(Boolean).join(' ').trim()
}

// A selected applicant shows as "NAME (APPREF)" in the search box; editing
// it (e.g. one backspace) turned that whole label into the search term,
// which the server (matching name OR appRefNo) never matches. When the text
// still carries the "(APPREF" part, search by that reference instead.
function applicantSearchTerm(text: string): string {
  const ref = text.match(/\(([^()]*)\)?\s*$/)?.[1]?.trim()
  return ref && ref.length >= 2 ? ref : text.trim()
}

// One row in the Documents tab's "Uploaded Documents" list (req. 11). Two
// sources of a document:
// - `file`: picked in this session — View opens it in the in-page preview
//   (DocumentPreviewModal handles local blob: URLs, with its own Download).
// - `savedName`: a filename the backend already has from a prior save. The
//   only retrieval endpoint (GET .../{guid}/documents) returns every ID
//   document as base64 in one large payload, so this shows "On file" with
//   the name rather than a View button.
// A missing row links back to the step where that document is attached,
// instead of a dead "Not uploaded".
// A saved qualification whose proof the API returned neither a name nor a link for.
const NO_PROOF_FILE = 'No file available'

function DocRow({ label, file, savedName, emptyText = 'Missing', onView, onAdd, addLabel }: {
  label: string
  file: File | null
  savedName?: string | null
  emptyText?: string
  onView: (file: File, title: string) => void
  onAdd?: () => void
  addLabel?: string
}) {
  const name = file?.name ?? savedName ?? null
  // Same row as the Vetting Desk's Uploaded Documents panel: a folder icon
  // when there's a file, the red "missing" row when there isn't. (The class
  // used to be `empty`, which picked up the app's global .empty empty-state
  // layout and stretched each row into a tall centred card.)
  return (
    <div className={`vd-doc${name ? '' : ' missing'}`}>
      <span className="vd-doc-icon"><i className={`lni ${name ? 'lni-folder' : 'lni-question-circle'}`} aria-hidden="true" /></span>
      <div className="vd-doc-body">
        <div className="vd-doc-name">{label}</div>
        <div className="vd-doc-sub">
          {file ? <>Attached &middot; {file.name}</> : savedName ? <>Uploaded &middot; {savedName}</> : emptyText}
        </div>
      </div>
      {file ? (
        <button type="button" className="btn btn-neu btn-sm" onClick={() => onView(file, label)} aria-label={`View ${label}`}>
          <i className="lni lni-eye" aria-hidden="true" /> View
        </button>
      ) : !name && onAdd ? (
        <button type="button" className="btn btn-neu btn-sm" onClick={onAdd}>
          <i className="lni lni-arrow-left" aria-hidden="true" /> {addLabel ?? 'Add'}
        </button>
      ) : null}
    </div>
  )
}

const PIPELINE = [
  { label: 'Payment', done: true }, { label: 'Filing', active: true },
  { label: 'Vetting', done: false }, { label: 'Registration', done: false }, { label: 'Onboarding', done: false },
]

export default function FilingPage() {
  const router = useRouter()
  const permissions = usePagePermissions()
  // Hand-offs to the neighbouring stages, offered only when the user's menu
  // lets them open those pages (docs/CROSS_PAGE_ACTION_PERMISSIONS.md).
  const canOpenPayment = !!useMenuPagePermissions('/admission/payment')?.get
  const canOpenVetting = !!useMenuPagePermissions('/admission/vetting')?.get
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [activeTab, setActiveTab] = useState<Tab>('personal')
  // Result of the final Submit Application action — shown as FailurePopup,
  // same "success/failure both get the shared popup" pairing as SuccessPopup
  // below and the Payment page's Save Payment action.
  const [failure, setFailure] = useState<string | null>(null)

  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  // ── Link to Payment Record ──────────────────────────────────────────────
  const [applicantSearch, setApplicantSearch] = useState('')
  const [showApplicantDropdown, setShowApplicantDropdown] = useState(false)
  const [selectedApplication, setSelectedApplication] = useState<FilingApplicationSearchResult | null>(null)
  const [submitted, setSubmitted] = useState(false)
  // searchTerm is CONFIRMED real server-side on this endpoint (2026-09-08) —
  // debounced the same 300ms as the other real-server-search pickers in this
  // app (CourseUnitSearchPicker, Payment Console's student search) so it
  // isn't fired on every single keystroke.
  const [committedApplicantSearch, setCommittedApplicantSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setCommittedApplicantSearch(applicantSearchTerm(applicantSearch)), 300)
    return () => clearTimeout(t)
  }, [applicantSearch])

  // Real server-paginated, scroll-to-load-more applicant search — replaces
  // the old single pageSize=12000 "fetch nearly everything up front, filter
  // client-side" fetch (which, combined with rendering every single result
  // into the dropdown below with no cap, was slow/heavy enough on a real
  // ~442+-row intake to look like results were silently going missing, when
  // really the browser was just choking on the sheer volume) with real
  // server-side filtering (APPLICANT_PAGE_SIZE at a time, scrolled to load
  // more matches).
  const APPLICANT_PAGE_SIZE = 20
  const {
    data: applicantPages, fetchNextPage: fetchNextApplicantPage, hasNextPage: hasMoreApplicants,
    isFetchingNextPage: isFetchingMoreApplicants, isFetching: isSearchingApplicants, isError: isApplicantSearchError,
    error: applicantSearchError,
  } = useSearchApplicationsForFilingInfinite(
    committedApplicantSearch, APPLICANT_PAGE_SIZE, showApplicantDropdown && !!committedApplicantSearch,
  )
  // A 403 from the search (the user's role lacks the search permission) is
  // explained in plain words instead of the generic "Search failed".
  const applicantSearchForbidden = applicantSearchError instanceof AuthError && applicantSearchError.code === 'forbidden'
  const loadedApplicants = applicantPages?.pages.flatMap(p => p.items) ?? []
  // Server already filtered by committedApplicantSearch — no client-side
  // re-filter needed (the server is the source of truth for what matches).

  // Same scrollTop > 0 guard the other infinite-scroll dropdowns in this
  // app use — a plain distance-to-bottom check alone fires spuriously on a
  // short list right after a new page loads.
  function handleApplicantScroll(e: React.UIEvent<HTMLDivElement>) {
    if (!hasMoreApplicants || isFetchingMoreApplicants) return
    const el = e.currentTarget
    if (el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 48) fetchNextApplicantPage()
  }

  // Closes the results on an outside click, same as Payment Console's search.
  const applicantBoxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!showApplicantDropdown) return
    function handle(e: MouseEvent) {
      if (!applicantBoxRef.current?.contains(e.target as Node)) setShowApplicantDropdown(false)
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [showApplicantDropdown])

  // Payment's "Proceed to Filing" hands over the just-saved payment itself
  // (lib/filingHandoff.ts). Select it directly, the same as a dropdown pick:
  // no search, because a just-paid applicant has no application row yet.
  // Read once on mount and consumed, so a refresh or later visit doesn't
  // reopen it.
  useEffect(() => {
    const payment = consumeFilingPrefill()
    if (payment) selectApplication(filingResultFromNewPayment(payment))
  }, [])

  // Once an application is picked, ask before leaving until it's actually
  // been submitted for vetting ("Discard changes?"): the browser Back button
  // and the "Stage 1" button below. After a submit nothing asks, so the
  // Submitted popup's links go straight on.
  const hasUnsavedWork = !!selectedApplication && !submitted
  const guard = useUnsavedChangesGuard({ changed: hasUnsavedWork })

  // Prefills the editable Personal Info fields from the search result —
  // this data is already known server-side, no reason to make the counsellor
  // retype it. Everything set here stays a normal controlled input
  // afterward, so it can still be corrected before saving. Uses the raw
  // Programme Details setters (not the cascade-reset wrappers) since those
  // wrappers would otherwise clear semesterGuid/feeHdGuid right back out
  // immediately after this sets them.
  function selectApplication(a: FilingApplicationSearchResult) {
    setSelectedApplication(a); setShowApplicantDropdown(false); setApplicantSearch('')

    let fName = a.firstName?.trim() ?? ''
    let lName = a.lastName?.trim() ?? ''
    if (fName && !lName && fName.includes(' ')) {
      const parts = fName.split(/\s+/)
      fName = parts[0]
      lName = parts.slice(1).join(' ')
    }
    setFirstName(fName)
    setLastName(lName)
    setGender(genderFromCode(a.gender))
    setDob(a.dob ? a.dob.slice(0, 10) : '')
    setCountryGuid(a.countryGuid ?? '')
    setNationalId(a.nationalId ?? '')
    setEmail(a.emailId ?? '')
    const savedPhone = splitSavedPhone(a.phone)
    setPhone(savedPhone.number)
    setPhoneCode(savedPhone.code ?? '+256')
    setPassportNo(a.passportNo ?? '')
    setIsRefugee(a.refugee === 1)
    setRefugeeId(a.refugeeId ?? '')

    // A missing date of birth (and country) is filled from the by-payment
    // detail, which falls back to the linked enquiry's dob.
    setIntakeGuid(a.intakeGuid ?? '')
    setCampusGuid(a.campusGuid ?? '')
    setProgramGuidState(a.programGuid ?? '')
    setSemesterGuidState(a.semesterGuid ?? '')
    setBatchTimeGuidState(a.batchTimeGuid ?? '')
    setBatchGuid(a.batchGuid ?? '')
    setFeeHdGuid(a.feeHdGuid ?? '')
  }

  // ── General (Personal Info tab) ─────────────────────────────────────────
  // enquiryGuid dropped from this page's own state entirely per request,
  // 2026-09-07 — no longer tracked, prefilled, or picked here; the save
  // payload below now always sends enquiryGuid: null. Flagged deliberately:
  // SaveGeneral.bru marks it "(optional)", but the identical claim on
  // Application-Payments' Create.bru turned out to be false (confirmed by
  // reproducing a real 400 with only that field removed from an otherwise-
  // working payload) — that was never independently re-confirmed here, so if
  // SaveGeneral 400s on a null enquiryGuid, this is the first place to look.
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [gender, setGender] = useState('')
  const [dob, setDob] = useState('')
  const [countryGuid, setCountryGuid] = useState('')
  const [nationalId, setNationalId] = useState('')
  const [nationalIdFile, setNationalIdFile] = useState<File | null>(null)
  const [email, setEmail] = useState('')
  const [phoneCode, setPhoneCode] = useState('+256')
  const [phone, setPhone] = useState('')
  const [passportNo, setPassportNo] = useState('')
  const [passportFile, setPassportFile] = useState<File | null>(null)
  const [vStartDate, setVStartDate] = useState('')
  const [vEndDate, setVEndDate] = useState('')
  // Inline errors on the General tab (currently just the visa date pair).
  const [generalErrors, setGeneralErrors] = useState<Record<string, string>>({})
  const [visaFile, setVisaFile] = useState<File | null>(null)
  const [isRefugee, setIsRefugee] = useState(false)
  const [refugeeId, setRefugeeId] = useState('')
  const [refugeeFile, setRefugeeFile] = useState<File | null>(null)

  const [intakeGuid, setIntakeGuid] = useState('')
  const [campusGuid, setCampusGuid] = useState('')
  const [programGuid, setProgramGuidState] = useState('')
  const [semesterGuid, setSemesterGuidState] = useState('')
  const [batchTimeGuid, setBatchTimeGuidState] = useState('')
  const [batchGuid, setBatchGuid] = useState('')
  const [feeHdGuid, setFeeHdGuid] = useState('')

  function setProgramGuid(v: string) { setProgramGuidState(v); setSemesterGuidState(''); setBatchGuid(''); setFeeHdGuid('') }
  function setSemesterGuid(v: string) { setSemesterGuidState(v); setBatchGuid('') }
  function setBatchTimeGuid(v: string) { setBatchTimeGuidState(v); setBatchGuid('') }

  const [generalSaved, setGeneralSaved] = useState(false)
  const [intApplication, setIntApplication] = useState<number | null>(null)

  // Country and Campus from their dropdown APIs (GET /countries/dropdown,
  // /campus/dropdown): one cached call each, filtered in the browser.
  const { home: homeCountry, known: knownCountries, isLoading: countriesLoading } = useCountriesForPicker()
  const { data: campuses = [] } = useCampusDropdown(!!selectedApplication)
  const { data: semesters = [] }  = useSemestersForProgram(programGuid, !!programGuid)
  const { data: batchTimes = [] } = useBatchTimesDropdown(!!selectedApplication)
  // Active batches of the current admission intake, and the programme's active
  // fee structures. The application's own batch / fee may be in neither list;
  // their labels come from the by-payment detail (see batchOptions, feeOptions).
  const { data: batches = [] } = useAdmissionBatchDropdown(programGuid, semesterGuid, batchTimeGuid, !!selectedApplication)
  const { data: fees = [] } = useFeeStructureDropdown(programGuid, !!selectedApplication)

  const campusOptions    = campuses.map(c => ({ value: c.campusGuid, label: c.campusName }))
  const semesterOptions  = semesters.map(s => ({ value: s.semesterGuid, label: s.semName }))
  const batchTimeOptions = batchTimes.map(bt => ({ value: bt.batchTimeGuid, label: bt.batchTime }))

  // Passport/Visa/Refugee sections only apply to non-home-country nationals.
  // findDefaultCountry (in useCountriesForPicker), not "first flagged": the live
  // master flags BOTH Equatorial Guinea and Uganda as default (EG first), which
  // made Uganda look foreign and Equatorial Guinea look like home.
  const homeCountryGuid = homeCountry?.countryGuid
  const isForeign = countryGuid !== '' && !!homeCountryGuid && countryGuid !== homeCountryGuid

  // Per the requirements doc (req. 8): entering any Passport or Visa detail
  // locks out Refugee Details entirely. Clearing isRefugee/refugeeId/
  // refugeeFile the moment this flips true keeps what's saved consistent
  // with what the locked-out UI shows, rather than silently submitting
  // stale refugee data the user can no longer see or edit.
  const hasPassportOrVisa = !!(passportNo.trim() || passportFile || vStartDate || vEndDate || visaFile)
  useEffect(() => {
    if (!hasPassportOrVisa) return
    setIsRefugee(false); setRefugeeId(''); setRefugeeFile(null)
  }, [hasPassportOrVisa])

  // Passport and visa are mandatory for non-Ugandan applicants — except
  // refugees, who record Refugee Details instead (the two are mutually
  // exclusive above, so requiring both would make a refugee unsaveable).
  const passportVisaRequired = isForeign && !isRefugee

  // ── Sponsor (Family tab fields that actually map to the API) ────────────
  const [spName, setSpName] = useState('')
  const [spEmail, setSpEmail] = useState('')
  const [spCountryGuid, setSpCountryGuid] = useState('')
  const [spPhone, setSpPhone] = useState('')

  // Best-effort enrichment from GET
  // /application-filling/by-payment/{paymentGuid} (get-application-by-guid.md)
  // — the search source above (application-payments) doesn't carry every
  // personal-detail field (see FilingApplicationSearchResult's own notes),
  // and this endpoint's full ApplicationDetailDto can fill in what it left
  // null. Confirmed by the backend team (2026-09-10) to be a genuinely
  // narrow window: it only returns data while the application's Action ==
  // Submitted. It 400s both for the ordinary "still being filled in" case
  // this page mostly handles AND for one that has already been vetted/
  // rejected/registered — so this realistically only ever enriches an
  // applicant who was fully filed and submitted in a prior session and
  // hasn't been vetted yet. Either 400 is expected and handled as "nothing
  // to enrich with", not an error. selectedApplication.applicationGuid is
  // actually backed by the payment record's paymentGuid, not a real
  // application-filling guid (see mapApplicationPaymentToSearchResult's own
  // comment) — this by-payment route is what that value is genuinely meant
  // for, replacing an earlier call to the plain {applicationGuid} route that
  // only "worked" by coincidence (a mismatched guid there 400s the same way
  // a not-yet-submitted application does).
  const {
    data: applicationDetail,
    isError: applicationDetailFailed,
    isFetched: applicationDetailFetched,
    isFetching: applicationDetailFetching,
  } = useApplicationByPaymentGuid(
    selectedApplication?.applicationGuid,
    // Re-enabled (2026-09-10) per request. Still expected to 400 for the
    // vast majority of selections (see the comment above) — that's handled
    // as a quiet no-op by the enrichment effect below, not a real failure.
    !!selectedApplication,
  )

  // Programme is locked to the application's own, so its one option is labelled
  // from the by-payment detail (or the search result until that loads).
  // Neither carries the programme code; it comes from the shared programme list.
  const { data: allPrograms = [] } = useProgramDropdown()
  const programCode = allPrograms.find(p => p.programGuid.toLowerCase() === programGuid.toLowerCase())?.programCode
  const programLabel = codeName(programCode, (applicationDetail?.programGuid === programGuid ? applicationDetail?.programName : null)
    || selectedApplication?.programName) || 'Selected Programme'
  const programOptions = programGuid ? [{ value: programGuid, label: programLabel }] : []

  // The application's own batch, when it isn't in the current-intake list.
  // Only while its batch time is unchanged: picking another clears the batch.
  const batchOptions = batches.map(b => ({ value: b.batchGuid, label: b.batchCode }))
  if (batchGuid && batchGuid === applicationDetail?.batchGuid && applicationDetail.batchCode && !batchOptions.some(o => o.value === batchGuid)) {
    batchOptions.push({ value: batchGuid, label: applicationDetail.batchCode })
  }

  // Country pickers: the full country dropdown, so a saved country (the
  // applicant's or the sponsor's) is always in the list.
  const countryOptions = useMemo(
    () => knownCountries.map(c => ({ value: c.countryGuid, label: c.countryName })),
    [knownCountries],
  )
  const spCountryOptions = countryOptions

  // The sponsor phone's dial-code country, when spPhone came from the
  // enquiry (null when it's the application's own). The save request has no
  // dial-code field, so it's shown as a hint rather than stored.
  const spPhoneCountryHint = applicationDetail?.spPhoneCountryName && spPhone && spPhone === applicationDetail.spPhone
    ? applicationDetail.spPhoneCountryName
    : null

  // The locked Fee Structure's label: by-payment now returns feeName/feeCode
  // for the application's own fee head, so it's added here whenever the
  // general fee-structure list (one page, filtered client-side) doesn't
  // carry it — otherwise the field rendered blank. Both fields are nullable.
  const feeOptions = useMemo(() => {
    const options = fees.map(f => ({ value: f.feeHdGuid, label: `${f.feeDesc} (${f.feeCode})` }))
    const detailFeeGuid = applicationDetail?.feeHdGuid
    const detailFeeLabel = applicationDetail?.feeName
      ? (applicationDetail.feeCode && applicationDetail.feeCode !== applicationDetail.feeName ? `${applicationDetail.feeName} (${applicationDetail.feeCode})` : applicationDetail.feeName)
      : applicationDetail?.feeCode
    if (detailFeeGuid && detailFeeLabel && !options.some(o => o.value === detailFeeGuid)) {
      options.unshift({ value: detailFeeGuid, label: detailFeeLabel })
    }
    return options
  }, [fees, applicationDetail?.feeHdGuid, applicationDetail?.feeName, applicationDetail?.feeCode])

  const savedNationalId = savedDocument(applicationDetail?.documents, 'NationalId')
  const savedPassport = savedDocument(applicationDetail?.documents, 'Passport')
  const savedVisa = savedDocument(applicationDetail?.documents, 'Visa')

  const [enrichedForGuid, setEnrichedForGuid] = useState<string | null>(null)
  useEffect(() => {
    if (!selectedApplication || !applicationDetailFetched) return
    if (enrichedForGuid === selectedApplication.applicationGuid) return
    setEnrichedForGuid(selectedApplication.applicationGuid)

    if (applicationDetail) {
      // Backend quirk confirmed live (2026-09-11): some nullable string
      // fields come back as the literal string "null" instead of a real
      // JSON null (spName/spEmail/spPhone/refugeeId seen so far) — treated
      // the same as an actual null here so an "only fill if empty" guard
      // below doesn't end up prefilling a field with the text "null".
      const orNull = (s: string | null | undefined) => (s && s !== 'null' ? s : null)

      if (!firstName && orNull(applicationDetail.firstName)) setFirstName(applicationDetail.firstName as string)
      if (!lastName && orNull(applicationDetail.lastName)) setLastName(applicationDetail.lastName as string)
      if (!email && orNull(applicationDetail.emailId)) setEmail(applicationDetail.emailId as string)
      if (!phone && orNull(applicationDetail.phone)) {
        const savedPhone = splitSavedPhone(applicationDetail.phone)
        setPhone(savedPhone.number)
        if (savedPhone.code) setPhoneCode(savedPhone.code)
      }
      if (!dob && applicationDetail.dob) setDob(applicationDetail.dob.slice(0, 10))
      // by-payment can send only genderLabel ("Female"/"Male") with no
      // numeric gender — fall back to the label so the field isn't left blank.
      const genderFromLabel = GENDERS.find(g => g.toLowerCase() === (applicationDetail.genderLabel ?? '').trim().toLowerCase())
      if (!gender && applicationDetail.gender != null) setGender(genderFromCode(applicationDetail.gender))
      else if (!gender && genderFromLabel) setGender(genderFromLabel)
      if (!countryGuid && orNull(applicationDetail.countryGuid)) setCountryGuid(applicationDetail.countryGuid as string)
      if (!nationalId && orNull(applicationDetail.nationalId)) setNationalId(applicationDetail.nationalId as string)
      if (!passportNo && orNull(applicationDetail.passportNo)) setPassportNo(applicationDetail.passportNo as string)
      // Visa dates — ApplicationListItem-only fields (not on
      // FilingApplicationSearchResult, so selectApplication() above never
      // had these to prefill from) — first genuinely new data this
      // enrichment call adds rather than just filling a gap selectApplication
      // already tried to.
      if (!vStartDate && applicationDetail.vStartDate) setVStartDate(applicationDetail.vStartDate.slice(0, 10))
      if (!vEndDate && applicationDetail.vEndDate) setVEndDate(applicationDetail.vEndDate.slice(0, 10))
      // Same label-only case as gender: refugeeLabel "Yes" with no numeric refugee.
      if (!isRefugee && (applicationDetail.refugee === 1 || applicationDetail.refugeeLabel?.trim().toLowerCase() === 'yes')) {
        setIsRefugee(true)
        setRefugeeId(orNull(applicationDetail.refugeeId) ?? '')
      }
      // Sponsor (Family tab) — same "genuinely new, not on
      // FilingApplicationSearchResult" case as the visa dates above.
      if (!spName && orNull(applicationDetail.spName)) setSpName(applicationDetail.spName as string)
      if (!spEmail && orNull(applicationDetail.spEmail)) setSpEmail(applicationDetail.spEmail as string)
      if (!spCountryGuid && orNull(applicationDetail.spCountryGuid)) setSpCountryGuid(applicationDetail.spCountryGuid as string)
      if (!spPhone && orNull(applicationDetail.spPhone)) setSpPhone(applicationDetail.spPhone as string)
      // Programme Details — the locked/disabled Campus/Programme/Fee
      // Structure/Semester/Batch Time/Batch dropdowns (see
      // handleSaveGeneralAndAdvance's own comment) read straight off this
      // state, normally set by selectApplication() from the payment-search
      // result. Confirmed live (2026-09-11) that source can come back with
      // these still null even though this by-payment endpoint has the real
      // guids — filled in here the same "only if still empty" way, using
      // the raw setters (not setProgramGuid/setSemesterGuid/
      // setBatchTimeGuid, which cascade-clear the fields below them and
      // would fight each other run back-to-back here).
      if (!intakeGuid && orNull(applicationDetail.intakeGuid)) setIntakeGuid(applicationDetail.intakeGuid as string)
      if (!campusGuid && orNull(applicationDetail.campusGuid)) setCampusGuid(applicationDetail.campusGuid as string)
      if (!programGuid && orNull(applicationDetail.programGuid)) setProgramGuidState(applicationDetail.programGuid as string)
      if (!semesterGuid && orNull(applicationDetail.semesterGuid)) setSemesterGuidState(applicationDetail.semesterGuid as string)
      if (!batchTimeGuid && orNull(applicationDetail.batchTimeGuid)) setBatchTimeGuidState(applicationDetail.batchTimeGuid as string)
      if (!batchGuid && orNull(applicationDetail.batchGuid)) setBatchGuid(applicationDetail.batchGuid as string)
      if (!feeHdGuid && orNull(applicationDetail.feeHdGuid)) setFeeHdGuid(applicationDetail.feeHdGuid as string)
      // Previously-uploaded document file names — merged onto
      // selectedApplication itself (not its own form state) since the
      // Documents tab's DocRow reads savedName straight off
      // selectedApplication.*UserFileName; FilingApplicationSearchResult
      // (the payment record this came from) never carries these, so they're
      // always empty until this enrichment fills them in.
      setSelectedApplication(prev => (prev ? {
        ...prev,
        idUserFileName: prev.idUserFileName ?? orNull(applicationDetail.idUserFileName),
        passUserFileName: prev.passUserFileName ?? orNull(applicationDetail.passUserFileName),
        visaUserFileName: prev.visaUserFileName ?? orNull(applicationDetail.visaUserFileName),
        studUserFileName: prev.studUserFileName ?? orNull(applicationDetail.studUserFileName),
      } : prev))
    } else if (applicationDetailFailed) {
      // Quiet, non-blocking — this is the expected outcome for the vast
      // majority of selections (still-mid-filing applications), not a
      // real failure the counsellor needs to act on.
      showToast('No prior completed application record found to pull extra details from', 'info')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApplication, applicationDetail, applicationDetailFailed, applicationDetailFetched, enrichedForGuid])

  const saveGeneral = useSaveGeneral()

  function handleSaveGeneralAndAdvance() {
    if (!selectedApplication) { showToast('Select an application above first', 'error'); return }
    // Campus/Programme/Fee Structure are locked, auto-filled from the
    // selected application — if one is still missing here, the selected
    // application itself doesn't carry it and there's no picker left on
    // this page to fix it; surface that plainly instead of a generic
    // "required" message the user can't act on. Shown inline above the Save
    // button so it stays on screen until the user has read it.
    if (!campusGuid || !programGuid || !feeHdGuid) {
      const fe = { sourceData: 'This application is missing Campus/Programme/Fee Structure data — check the source record' }
      setGeneralErrors(fe)
      scrollToFirstError(fe)
      return
    }
    const e: Record<string, string> = {}
    // Typing can't add digits (sanitizeNameInput), but names prefilled from
    // the enquiry or an earlier record can still contain them.
    if (!firstName.trim()) e.firstName = 'First Name is required'
    else if (/\d/.test(firstName)) e.firstName = 'First Name can’t contain numbers'
    if (!lastName.trim()) e.lastName = 'Last Name is required'
    else if (/\d/.test(lastName)) e.lastName = 'Last Name can’t contain numbers'
    // The pickers already block an out-of-order pair, but dates prefilled
    // from an earlier record can still arrive that way.
    if (vStartDate && vEndDate && vStartDate > vEndDate) e.vEndDate = 'Visa expiry can’t be before the visa start date'
    // A copy already saved on the application counts — re-uploading isn't required.
    if (passportVisaRequired) {
      if (!passportNo.trim()) e.passportNo = 'Passport Number is required'
      if (!passportFile && !selectedApplication?.passUserFileName && !savedPassport) e.passportFile = 'Passport Copy is required'
      if (!vStartDate) e.vStartDate = 'Visa Start Date is required'
      if (!vEndDate) e.vEndDate ??= 'Visa Expiry is required'
      if (!visaFile && !selectedApplication?.visaUserFileName && !savedVisa) e.visaFile = 'Visa Copy is required'
    }
    // API: refugeeId required when refugee = 1.
    if (isRefugee && !refugeeId.trim()) e.refugeeId = 'Refugee ID is required when refugee status is selected.'
    setGeneralErrors(e)
    if (Object.keys(e).length) { scrollToFirstError(e); return }

    // The selected application already carries the real intakeCode from the
    // server-side search response; no separate intake list lookup is needed.
    saveGeneral.mutate(
      {
        appRefNo: selectedApplication.appRefNo,
        // Always null now — see the note above this component's state
        // declarations for why the field itself was dropped.
        enquiryGuid: null,
        intakeCode: selectedApplication.intakeCode ? String(selectedApplication.intakeCode) : null,
        emailId: email.trim() || null,
        dob: dob || null,
        firstName: firstName.trim() || null,
        lastName: lastName.trim() || null,
        gender: genderToCode(gender),
        countryGuid: countryGuid || null,
        // Saved with its dial code (see splitSavedPhone) so Vetting shows the
        // number exactly as entered, not as a Ugandan one.
        phone: phone.trim() ? `${phoneCode} ${phone.trim()}` : null,
        nationalId: nationalId.trim() || null,
        nationalIdFile,
        passportNo: passportNo.trim() || null,
        passportFile,
        vStartDate: vStartDate || null,
        vEndDate: vEndDate || null,
        visaFile,
        spName: spName.trim() || null,
        spEmail: spEmail.trim() || null,
        spCountryGuid: spCountryGuid || null,
        spPhone: spPhone.trim() || null,
        campusGuid, programGuid, feeHdGuid,
        semesterGuid: semesterGuid || null,
        batchTimeGuid: batchTimeGuid || null,
        batchGuid: batchGuid || null,
        refugee: isRefugee ? 1 : 0,
        refugeeId: isRefugee ? refugeeId.trim() || null : null,
        refugeeFile,
      } as const,
      {
        onSuccess: res => {
          setIntApplication(res.intApplication); setGeneralSaved(true)
          showToast('Application details saved', 'success'); setActiveTab('qualifications')
        },
        onError: (error: Error) => {
          if (/refugee id/i.test(error.message)) {
            const fe = { refugeeId: error.message }
            setGeneralErrors(prev => ({ ...prev, ...fe }))
            scrollToFirstError(fe)
            return
          }
          showToast(error.message || 'Failed to save application details', 'error')
        },
      },
    )
  }

  // ── Qualifications ──────────────────────────────────────────────────────
  const [qualRows, setQualRows] = useState<QualRow[]>([emptyQualRow(1)])
  const [experienceRows, setExperienceRows] = useState([{ id: 1 }])
  const saveQualification = useSaveQualification()
  const updateQualification = useUpdateQualification()
  const deleteQualification = useDeleteQualification()

  // Inline field errors per qualification row, keyed by row id then field.
  const [qualErrors, setQualErrors] = useState<Record<number, Record<string, string>>>({})

  // Saved qualifications of an existing application, from the by-payment
  // detail. It has no applicationGuid (so nothing saved) for a new filing.
  const realApplicationGuid = applicationDetail?.applicationGuid ?? null
  const [qualsLoadedFor, setQualsLoadedFor] = useState<string | null>(null)

  // A different applicant starts from a blank form, not the last one's rows.
  useEffect(() => {
    setQualRows([emptyQualRow(1)])
    setQualErrors({})
    setQualsLoadedFor(null)
  }, [selectedApplication?.applicationGuid])

  useEffect(() => {
    // Not while refetching: a reselected applicant's cached list can be out of date.
    if (!applicationDetail || !realApplicationGuid || applicationDetailFetching) return
    if (qualsLoadedFor === realApplicationGuid) return
    setQualsLoadedFor(realApplicationGuid)
    const saved = applicationDetail.qualifications ?? []
    if (!saved.length) return
    const text = (s: string | null | undefined) => (s && s !== 'null' ? s : '')
    const loaded: QualRow[] = saved.map(q => ({
      id: q.intApplicationQual,
      institution: text(q.institution),
      university: text(q.university),
      passYear: q.passYear != null ? String(q.passYear) : '',
      grade: text(q.grade),
      yearsTaken: q.yearsTaken != null ? String(q.yearsTaken) : '',
      proofFile: null,
      savedId: q.intApplicationQual,
      savedProofName: q.proofUserFileName || (q.proofUrl ? 'Proof document' : null),
      proofUrl: q.proofUrl ?? null,
    }))
    // Keep anything already typed into an unsaved row.
    setQualRows(rows => {
      const typed = rows.filter(r => r.savedId == null && (r.institution || r.university || r.passYear || r.grade || r.yearsTaken || r.proofFile))
      return [...loaded, ...typed]
    })
  }, [applicationDetail, applicationDetailFetching, realApplicationGuid, qualsLoadedFor])

  function updateQualRow(id: number, patch: Partial<QualRow>) {
    setQualRows(rows => rows.map(r => (r.id === id ? { ...r, ...patch } : r)))
    // Editing a field clears its own message, like the academic forms.
    setQualErrors(prev => {
      const rowErrs = prev[id]
      if (!rowErrs || !Object.keys(patch).some(k => rowErrs[k])) return prev
      const next = { ...rowErrs }
      for (const k of Object.keys(patch)) delete next[k]
      return { ...prev, [id]: next }
    })
  }

  // Required checks plus the POST /application-filling/qualifications rules
  // (2026-10 handoff). Rule messages match the API's own wording.
  function qualRowErrors(row: QualRow): Record<string, string> {
    const e: Record<string, string> = {}
    if (!row.institution.trim()) e.institution = 'Institution is required'
    else if (!/\p{L}/u.test(row.institution)) e.institution = 'Institution name must contain letters and cannot be only numbers.'
    else if (row.institution.trim().length > QUAL_TEXT_MAX) e.institution = `Institution must be ${QUAL_TEXT_MAX} characters or fewer`
    if (!row.university.trim()) e.university = 'University / Awarding Board is required'
    else if (!/\p{L}/u.test(row.university)) e.university = 'University / board name must contain letters and cannot be only numbers.'
    else if (row.university.trim().length > QUAL_TEXT_MAX) e.university = `University / Awarding Board must be ${QUAL_TEXT_MAX} characters or fewer`
    // Server checks against the current UTC year.
    const passYear = Number(row.passYear)
    const thisYear = new Date().getUTCFullYear()
    if (!row.passYear) e.passYear = 'Year is required'
    else if (!Number.isInteger(passYear) || passYear < PASS_YEAR_MIN || passYear > thisYear) e.passYear = `Year must be between ${PASS_YEAR_MIN} and ${thisYear}`
    if (!row.grade.trim()) e.grade = 'Grade is required'
    else if (row.grade.trim().length > QUAL_GRADE_MAX) e.grade = `Grade must be ${QUAL_GRADE_MAX} characters or fewer`
    const years = Number(row.yearsTaken)
    if (!row.yearsTaken) e.yearsTaken = 'Duration is required'
    else if (!Number.isInteger(years) || years < QUAL_DURATION_MIN || years > QUAL_DURATION_MAX) e.yearsTaken = 'Duration must be between 1 and 10 years.'
    // An edit with no new file keeps the one already on the server.
    if (!row.proofFile && row.savedId == null) e.proofFile = 'Proof Document is required'
    return e
  }

  // Server-side rule failures that belong to a specific field.
  function qualServerFieldError(message: string): Record<string, string> | null {
    if (/institution name/i.test(message)) return { institution: message }
    if (/university \/ board name/i.test(message)) return { university: message }
    if (/duration must be/i.test(message)) return { yearsTaken: message }
    if (/pass ?year|year of completion/i.test(message)) return { passYear: message }
    if (/grade/i.test(message)) return { grade: message }
    if (/proof document/i.test(message)) return { proofFile: message }
    return null
  }

  function handleSaveQualRow(row: QualRow) {
    if (!selectedApplication) { showToast('Select an application above first', 'error'); return }
    const errs = qualRowErrors(row)
    if (Object.keys(errs).length) {
      setQualErrors(prev => ({ ...prev, [row.id]: errs }))
      scrollToFirstError(errs)
      return
    }
    saveQualification.mutate(
      {
        appRefNo: selectedApplication.appRefNo,
        institution: row.institution.trim(),
        university: row.university.trim(),
        passYear: Number(row.passYear),
        grade: row.grade.trim(),
        yearsTaken: Number(row.yearsTaken),
        // Non-null: qualRowErrors above requires a proof file.
        proofFile: row.proofFile!,
      },
      {
        onSuccess: res => { updateQualRow(row.id, { savedId: res.intApplicationQual }); showToast('Qualification saved', 'success') },
        onError: (error: Error) => {
          const fieldErr = qualServerFieldError(error.message || '')
          if (fieldErr) { setQualErrors(prev => ({ ...prev, [row.id]: { ...prev[row.id], ...fieldErr } })); scrollToFirstError(fieldErr); return }
          showToast(error.message || 'Failed to save qualification', 'error')
        },
      },
    )
  }

  function startEditQualRow(row: QualRow) {
    // A file uploaded in this visit is already on the server, so it becomes
    // the saved document rather than being sent again.
    const base: QualRow = { ...row, proofFile: null, savedProofName: row.proofFile?.name ?? row.savedProofName }
    setQualRows(rows => rows.map(r => (r.id === row.id ? { ...base, original: row } : r)))
  }

  function cancelEditQualRow(row: QualRow) {
    setQualRows(rows => rows.map(r => (r.id === row.id && r.original ? r.original : r)))
    setQualErrors(prev => ({ ...prev, [row.id]: {} }))
  }

  function handleUpdateQualRow(row: QualRow) {
    if (row.savedId == null) return
    const errs = qualRowErrors(row)
    if (Object.keys(errs).length) {
      setQualErrors(prev => ({ ...prev, [row.id]: errs }))
      scrollToFirstError(errs)
      return
    }
    updateQualification.mutate(
      {
        intApplicationQual: row.savedId,
        institution: row.institution.trim(),
        university: row.university.trim(),
        passYear: Number(row.passYear),
        grade: row.grade.trim(),
        yearsTaken: Number(row.yearsTaken),
        proofFile: row.proofFile,
      },
      {
        onSuccess: res => {
          // The old link only still fits when the file wasn't replaced.
          updateQualRow(row.id, {
            institution: row.institution.trim(),
            university: row.university.trim(),
            grade: row.grade.trim(),
            // Kept so the document uploaded in this visit can still be viewed.
            proofFile: row.proofFile ?? row.original?.proofFile ?? null,
            savedProofName: res?.proofUserFileName || row.proofFile?.name || row.savedProofName,
            proofUrl: res?.proofUrl ?? (row.proofFile ? null : row.proofUrl),
            original: undefined,
          })
          showToast('Qualification updated', 'success')
        },
        onError: (error: Error) => {
          const fieldErr = qualServerFieldError(error.message || '')
          if (fieldErr) { setQualErrors(prev => ({ ...prev, [row.id]: { ...prev[row.id], ...fieldErr } })); scrollToFirstError(fieldErr); return }
          showToast(error.message || 'Failed to update qualification', 'error')
        },
      },
    )
  }

  // A saved qualification is deleted on the server, so it asks first
  // (popup below); an unsaved row is only on screen and goes at once.
  const [qualToDelete, setQualToDelete] = useState<QualRow | null>(null)

  // Always leave one row: the tab renders qualRows[0] as the highest qualification.
  function withoutQualRow(row: QualRow) {
    return (rows: QualRow[]) => { const rest = rows.filter(r => r.id !== row.id); return rest.length ? rest : [emptyQualRow(Date.now())] }
  }

  function handleDeleteQualRow(row: QualRow) {
    if (row.savedId == null) { setQualRows(withoutQualRow(row)); return }
    setQualToDelete(row)
  }

  function confirmDeleteQualRow() {
    const row = qualToDelete
    if (row?.savedId == null) return
    deleteQualification.mutate(row.savedId, {
      onSuccess: () => { setQualRows(withoutQualRow(row)); setQualToDelete(null); showToast('Qualification removed', 'success') },
      // The popup stays open on failure, so Delete can be tried again.
      onError: (error: Error) => showToast(error.message || 'Failed to delete qualification', 'error'),
    })
  }

  const [isSavingAllQuals, setIsSavingAllQuals] = useState(false)
  const unsavedCount = qualRows.filter(r => r.savedId == null).length
  const allQualsSaved = qualRows.length > 0 && unsavedCount === 0

  async function handleSaveAllQualifications() {
    if (!selectedApplication) {
      showToast('Select an application above first', 'error')
      return
    }

    const unsavedRows = qualRows.filter(r => r.savedId == null)
    if (unsavedRows.length === 0) {
      setActiveTab('documents')
      return
    }

    // Validate every unsaved row at once and show each problem under its own
    // field, scrolling to the first one.
    const allErrors: Record<number, Record<string, string>> = {}
    for (const row of unsavedRows) {
      const errs = qualRowErrors(row)
      if (Object.keys(errs).length) allErrors[row.id] = errs
    }
    if (Object.keys(allErrors).length) {
      setQualErrors(allErrors)
      scrollToFirstError(allErrors)
      return
    }
    setQualErrors({})

    setIsSavingAllQuals(true)
    // allSettled, not all: when one row fails, the rows that did save must
    // still get their savedId, or the next Save would post them again and
    // duplicate them on the server.
    const outcomes = await Promise.allSettled(
      unsavedRows.map(row =>
        saveQualification.mutateAsync({
          appRefNo: selectedApplication.appRefNo,
          institution: row.institution.trim(),
          university: row.university.trim(),
          passYear: Number(row.passYear),
          grade: row.grade.trim(),
          yearsTaken: Number(row.yearsTaken),
          proofFile: row.proofFile!,
        })
      )
    )
    setIsSavingAllQuals(false)

    const savedIds = new Map<number, number>()
    const failed: { rowId: number; message: string }[] = []
    outcomes.forEach((o, i) => {
      const rowId = unsavedRows[i].id
      if (o.status === 'fulfilled') savedIds.set(rowId, o.value.intApplicationQual)
      else failed.push({ rowId, message: (o.reason as Error)?.message || '' })
    })

    if (savedIds.size) {
      setQualRows(prev => prev.map(r => savedIds.has(r.id) ? { ...r, savedId: savedIds.get(r.id)! } : r))
    }
    if (!failed.length) {
      showToast(`${savedIds.size} qualification${savedIds.size > 1 ? 's' : ''} saved successfully`, 'success')
      return
    }

    // Each failure goes under its own row when it's about a field; anything
    // else is summed up in one toast, saying how many did save.
    const fieldErrs: Record<number, Record<string, string>> = {}
    const otherMessages: string[] = []
    for (const f of failed) {
      const fieldErr = qualServerFieldError(f.message)
      if (fieldErr) fieldErrs[f.rowId] = fieldErr
      else otherMessages.push(f.message)
    }
    if (Object.keys(fieldErrs).length) {
      setQualErrors(prev => {
        const next = { ...prev }
        for (const [id, errs] of Object.entries(fieldErrs)) next[Number(id)] = { ...prev[Number(id)], ...errs }
        return next
      })
      scrollToFirstError(Object.values(fieldErrs)[0])
    }
    if (otherMessages.length) {
      const savedNote = savedIds.size ? `${savedIds.size} saved, ${failed.length} failed. ` : ''
      showToast(savedNote + (otherMessages[0] || 'Failed to save one or more qualifications'), 'error')
    } else if (savedIds.size) {
      showToast(`${savedIds.size} saved, ${failed.length} need${failed.length > 1 ? '' : 's'} fixing`, 'warn')
    }
  }

  function renderQualRow(row: QualRow, index: number) {
    const saved = row.savedId != null
    const editing = !!row.original
    const locked = saved && !editing
    const isUpdating = updateQualification.isPending && updateQualification.variables?.intApplicationQual === row.savedId
    const err = qualErrors[row.id] ?? {}
    const proofTitle = `Qualification Proof #${index + 1}`
    // The saved proof, when it was uploaded in this visit. An edit clears
    // proofFile for its replacement, so the saved one is on `original`.
    const savedProofFile = (editing ? row.original?.proofFile : row.proofFile) ?? null
    return (
      <div key={row.id} className={`qual-card mb-3 p-3 rounded-lg border border-g200${locked ? ' saved' : ''}`}>
        <div className="flex items-center gap-2 mb-2">
          <span className="qual-num">{index + 1}</span>
          <span className="text-xs font-semibold text-g500">Qualification {index + 1}</span>
        </div>
        <div className="g3">
          <Field label="Institution" req error={err.institution}><Input placeholder="School / University" maxLength={QUAL_TEXT_MAX} value={row.institution} onChange={v => updateQualRow(row.id, { institution: v })} readOnly={locked || isUpdating} hasError={!!err.institution} /></Field>
          <Field label="University / Awarding Board" req error={err.university}><Input placeholder="e.g. Makerere University" maxLength={QUAL_TEXT_MAX} value={row.university} onChange={v => updateQualRow(row.id, { university: v })} readOnly={locked || isUpdating} hasError={!!err.university} /></Field>
          <Field label="Year" req error={err.passYear}><Input type="number" placeholder="2023" value={row.passYear} onChange={v => updateQualRow(row.id, { passYear: v })} readOnly={locked || isUpdating} hasError={!!err.passYear} /></Field>
        </div>
        <div className="g3 mt-3">
          <Field label="Grade" req error={err.grade}><Input placeholder="e.g. First Class, 4.2 CGPA" maxLength={QUAL_GRADE_MAX} value={row.grade} onChange={v => updateQualRow(row.id, { grade: v })} readOnly={locked || isUpdating} hasError={!!err.grade} /></Field>
          <Field label="Duration (Years)" req error={err.yearsTaken}>
            {/* Whole years 1–10 only (API rule). Text + numeric keypad rather
                than type="number", which lets through "e", decimals and
                negatives; keystrokes that would leave 1–10 are ignored. */}
            <Input
              inputMode="numeric"
              maxLength={2}
              placeholder="1–10"
              value={row.yearsTaken}
              readOnly={locked || isUpdating}
              hasError={!!err.yearsTaken}
              onChange={v => {
                const digits = v.replace(/\D/g, '')
                const n = Number(digits)
                if (digits === '' || (n >= QUAL_DURATION_MIN && n <= QUAL_DURATION_MAX)) updateQualRow(row.id, { yearsTaken: digits })
              }}
            />
          </Field>
          <Field label="Proof Document" req error={err.proofFile}>
            {saved
              ? (
                <p className="text-sm text-g500 mt-1 flex items-center gap-2">
                  <span className="truncate">{(editing ? row.savedProofName : row.proofFile?.name ?? row.savedProofName) ?? NO_PROOF_FILE}</span>
                  {(savedProofFile || row.proofUrl) && (
                    <button
                      type="button"
                      className="btn btn-neu btn-sm"
                      onClick={() => (savedProofFile ? viewDocument(savedProofFile, proofTitle) : setDocPreview({ url: row.proofUrl!, title: proofTitle }))}
                    >
                      <i className="lni lni-eye" aria-hidden="true" /> View
                    </button>
                  )}
                </p>
              )
              : null}
            {!locked && <FileZone hint={editing ? 'Click to replace (optional)' : undefined} file={row.proofFile} onChange={f => updateQualRow(row.id, { proofFile: f })} hasError={!!err.proofFile} />}
            {!locked && row.proofFile && (
              <button type="button" className="btn btn-neu btn-sm mt-2" onClick={() => viewDocument(row.proofFile!, proofTitle)}>
                <i className="lni lni-eye" aria-hidden="true" /> {editing ? 'View new file' : 'View'}
              </button>
            )}
          </Field>
        </div>
        <div className="flex justify-end items-center gap-2 mt-3">
          {editing ? (
            <>
              <button type="button" className="btn btn-neu text-xs" disabled={isUpdating} onClick={() => cancelEditQualRow(row)}>Cancel</button>
              <button type="button" className="btn btn-primary text-xs" disabled={updateQualification.isPending} onClick={() => handleUpdateQualRow(row)}>
                {isUpdating ? 'Updating…' : 'Update'}
              </button>
            </>
          ) : (
            <>
              {saved && (
                <span className="badge badge-green"><i className="lni lni-checkmark-circle" /> Saved</span>
              )}
              {saved && permissions.edit && (
                <button type="button" className="btn btn-neu text-xs" disabled={deleteQualification.isPending} onClick={() => startEditQualRow(row)}>
                  <i className="lni lni-pencil" /> Edit
                </button>
              )}
              <button
                type="button"
                className="btn btn-neu text-xs"
                disabled={deleteQualification.isPending || (saved && !permissions.delete)}
                onClick={() => handleDeleteQualRow(row)}
              >
                <i className="lni lni-trash-can" /> {saved ? 'Delete' : 'Remove'}
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  // ── Documents / Photo / Submit ──────────────────────────────────────────
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [photoSaved, setPhotoSaved] = useState(false)
  const [awaitingPhotoBeforeSubmit, setAwaitingPhotoBeforeSubmit] = useState(false)
  // Submit was tried with something missing — the details/qualification
  // messages show under the status checklist, the photo one under Photo.
  const [submitTried, setSubmitTried] = useState(false)
  const [photoMissing, setPhotoMissing] = useState(false)
  const photoUploadPromiseRef = useRef<Promise<boolean> | null>(null)
  const uploadPhoto = useUploadPhoto()
  const submitApplication = useSubmitApplication()

  useEffect(() => {
    setPhotoSaved(!!selectedApplication?.studUserFileName)
    setPhotoFile(null); setPhotoError(null)
    setSubmitTried(false); setPhotoMissing(false)
    photoUploadPromiseRef.current = null
    setAwaitingPhotoBeforeSubmit(false)
  }, [selectedApplication])

  const hasPhoto = photoSaved || !!selectedApplication?.studUserFileName
  // As soon as a valid photo is picked (with no validation/upload error),
  // treat the photo step as ready in the UI so the Submit Application button
  // becomes active immediately instead of staying dimmed during network upload.
  const isPhotoReady = hasPhoto || (!!photoFile && !photoError)
  const qualifiedCount = qualRows.filter(r => r.savedId != null).length
  const canSubmit = generalSaved && intApplication != null && qualifiedCount > 0 && isPhotoReady
  // Drives the progress strip under the pipeline — same three checkpoints as
  // the Documents tab's own "Application Status" checklist, so the two
  // never disagree about what "done" means. Was four checkpoints including
  // a declaration/consent checkbox, removed 2026-09-15 per request.
  const filingProgressPct = Math.round(
    ([generalSaved, qualifiedCount > 0, isPhotoReady].filter(Boolean).length / 3) * 100,
  )

  // Picking (or dropping) a photo uploads it straight away. It used to need
  // a second click on a separate "Upload Photo" button, which people missed
  // and then hit "photo required" on submit.
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [photoDrag, setPhotoDrag] = useState(false)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!photoFile) { setPhotoUrl(null); return }
    const url = URL.createObjectURL(photoFile)
    setPhotoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  function uploadPhotoFile(file: File) {
    if (!selectedApplication) return
    const appRefNo = selectedApplication.appRefNo
    const promise = (async () => {
      try {
        const prepared = await compressPhotoFile(file)
        await uploadPhoto.mutateAsync({ appRefNo, photo: prepared })
        setPhotoSaved(true)
        showToast('Photo saved', 'success')
        return true
      } catch (error: any) {
        setPhotoError(error?.message || "Couldn't upload the photo.")
        return false
      }
    })()
    photoUploadPromiseRef.current = promise
    promise.finally(() => {
      if (photoUploadPromiseRef.current === promise) {
        photoUploadPromiseRef.current = null
      }
    })
  }

  function handlePhotoPicked(file: File | null) {
    if (photoInputRef.current) photoInputRef.current.value = ''
    if (!file) return
    if (!PHOTO_EXT_RE.test(file.name)) { setPhotoError(PHOTO_TYPE_MESSAGE); scrollToFirstError({ photo: 'x' }); return }
    setPhotoError(null)
    setPhotoMissing(false)
    setPhotoFile(file)
    setPhotoSaved(false)
    uploadPhotoFile(file)
  }

  // Documents picked this session open in the in-page preview, same as the
  // vetting desk, instead of a new tab.
  const [docPreview, setDocPreview] = useState<{ url: string; title: string } | null>(null)
  function viewDocument(file: File, title: string) {
    setDocPreview({ url: URL.createObjectURL(file), title: `${title} — ${file.name}` })
  }
  function viewSavedDocument(url: string, title: string) {
    setDocPreview({ url, title })
  }
  function closeDocPreview() {
    if (docPreview) URL.revokeObjectURL(docPreview.url)
    setDocPreview(null)
  }

  async function handleSubmitApplication() {
    // Every missing piece is flagged at once, each under its own section.
    setSubmitTried(true)
    const missing = {
      details: !selectedApplication || intApplication == null,
      qual: qualifiedCount === 0,
      photo: !isPhotoReady,
    }
    setPhotoMissing(missing.photo)
    if (missing.details || missing.qual || missing.photo) { scrollToFirstError(missing); return }
    if (!selectedApplication || intApplication == null) return
    if (qualRows.some(r => r.original)) {
      setActiveTab('qualifications')
      showToast('Update or cancel the qualification you are editing first', 'warn')
      return
    }
    if (photoUploadPromiseRef.current) {
      setAwaitingPhotoBeforeSubmit(true)
      const ok = await photoUploadPromiseRef.current
      setAwaitingPhotoBeforeSubmit(false)
      if (!ok) return
    } else if (!hasPhoto) {
      setPhotoMissing(true)
      scrollToFirstError({ photo: true })
      return
    }

    submitApplication.mutate({ intApplication, appRefNo: selectedApplication.appRefNo }, {
      // setSubmitted(true) both stops the unsaved-changes warning and
      // triggers the full-screen success popup below — the actual redirect
      // happens from the popup's own onClose (click Continue, or its
      // auto-close timer) rather than immediately, matching the
      // confirmation pattern used elsewhere in this app (e.g. NewBatchModal).
      onSuccess: () => setSubmitted(true),
      // FailurePopup instead of a toast — same "success/failure both get the
      // shared popup, not just success" pattern as the Payment page's Save
      // Payment action, for the equivalent final-submission step here.
      onError: (error: Error) => setFailure(error.message || 'Failed to submit application'),
    })
  }

  // Left-side identity panel shared by all three stages (Personal Info,
  // Qualifications, Documents) — a single definition rather than
  // duplicating the same avatar/name/facts/progress markup three times.
  // null before an application is selected, but that's fine: every place
  // this is actually rendered already sits behind its own `!selectedApplication`
  // guard.
  // Commented out per request (2026-09-10) — the student card is hidden on
  // Application Filing for now. Left in place, not deleted, so it's a
  // one-line revert (just uncomment the JSX below and drop the `null`).
  const summaryPanel = null
  // selectedApplication && (
  //   <aside className="filing-summary-panel">
  //     <div className="filing-summary-avatar-wrap">
  //       <div className="filing-summary-avatar">{initials(`${firstName} ${lastName}`.trim() || applicantName(selectedApplication))}</div>
  //       <label className="filing-summary-avatar-edit" title="Upload profile photo">
  //         <input
  //           type="file"
  //           accept="image/*"
  //           onChange={e => {
  //             const file = e.target.files?.[0]
  //             if (file && selectedApplication) {
  //               setPhotoFile(file)
  //               uploadPhoto.mutate({ appRefNo: selectedApplication.appRefNo, photo: file }, {
  //                 onSuccess: () => { setPhotoSaved(true); showToast('Photo uploaded successfully', 'success') },
  //                 onError: (error: Error) => showToast(error.message || 'Failed to upload photo', 'error'),
  //               })
  //             }
  //           }}
  //         />
  //         {/* lni-camera-2 isn't a real LineIcons 4.0 class (confirmed: every
  //             other camera icon in this app — profile/page.tsx,
  //             odel-student-preview/page.tsx — uses plain lni-camera and
  //             renders) — the glyph never painted, leaving a blank white
  //             circle with no visible cue that this was an upload control. */}
  //         <i className="lni lni-camera" />
  //       </label>
  //     </div>
  //     <div className="filing-summary-name">{`${firstName} ${lastName}`.trim() || applicantName(selectedApplication) || 'Applicant'}</div>
  //     <span className="badge badge-blue">{selectedApplication.appRefNo}</span>

  //     <div className="filing-summary-meta">
  //       <div className="filing-summary-meta-row"><i className="lni lni-envelope" /> <span>{email || '—'}</span></div>
  //       <div className="filing-summary-meta-row"><i className="lni lni-phone" /> <span>{phone ? `${phoneCode} ${phone}` : '—'}</span></div>
  //     </div>

  //     <div className="filing-summary-facts">
  //       <div className="filing-summary-fact"><span>Nationality</span><strong>{countryOptions.find(c => c.value === countryGuid)?.label ?? '—'}</strong></div>
  //       <div className="filing-summary-fact"><span>Campus</span><strong>{campusOptions.find(c => c.value === campusGuid)?.label ?? '—'}</strong></div>
  //       <div className="filing-summary-fact"><span>Programme</span><strong>{programOptions.find(p => p.value === programGuid)?.label ?? '—'}</strong></div>
  //     </div>

  //     <div className="filing-summary-progress">
  //       <div className="prog-bar-track"><div className="prog-bar-fill" style={{ width: `${filingProgressPct}%` }} /></div>
  //       <span className="filing-progress-label">{filingProgressPct}% complete</span>
  //     </div>
  //   </aside>
  // )

  return (
    <div id="page-filing">
      <div className="pg-hdr">
        <div>
          <h1 className="text-xl font-bold text-g900">Stage 2 &middot; Application Filing</h1>
          <p className="text-sm text-g500 mt-1">Counsellor enters applicant details, qualifications, family info and uploads documents.</p>
        </div>
        <div className="flex items-center gap-[10px] flex-wrap">
          <PageHelpButton />
          {canOpenPayment && <button className="btn" onClick={() => guard.confirmThen(() => router.push('/admission/payment'))}><i className="lni lni-arrow-left" /> Stage 1</button>}
        </div>
      </div>

      <div className="pipeline">
        {PIPELINE.map((s, i) => (
          <div key={i} className={`pip-step${s.done ? ' done' : ''}${(s as any).active ? ' active' : ''}`}>
            <div className="pip-circle">{s.done ? <i className="lni lni-checkmark" /> : i + 1}</div>
            <span className="text-sm font-semibold text-g700">{s.label}</span>
          </div>
        ))}
      </div>

      {selectedApplication && (
        <div className="filing-progress">
          <div className="prog-bar-track"><div className="prog-bar-fill" style={{ width: `${filingProgressPct}%` }} /></div>
          <span className="filing-progress-label">{filingProgressPct}% complete</span>
        </div>
      )}

      <div className="card mb-4 p-5">
        <h2 className="font-bold text-g800 mb-3 flex items-center gap-2">
          <span className="sec-icon-badge"><i className="lni lni-link" /></span>
          Link to Payment Record
        </h2>
        <div className="g2">
          <div className="fg">
            <label className="lbl">Applicant<span className="req">*</span></label>
            {/* Same search bar + results list as Payment Console's Student
                Search: icon input, floating list, name over ref · phone · email.
                Server-searched (debounced 300ms), scroll to load more. */}
            <div style={{ position: 'relative' }} ref={applicantBoxRef}>
              <div className="inp-wrap">
                <span className="inp-icon"><i className="lni lni-search-alt"></i></span>
                <input
                  className="ctrl"
                  type="text"
                  placeholder="e.g. APP20261/388 or Masereka Elijah"
                  value={selectedApplication ? `${applicantName(selectedApplication) || '—'} (${selectedApplication.appRefNo})` : applicantSearch}
                  onChange={e => { setApplicantSearch(e.target.value); setShowApplicantDropdown(true); setSelectedApplication(null) }}
                  onFocus={() => setShowApplicantDropdown(true)}
                />
              </div>
              {showApplicantDropdown && (
                <div
                  className="mt-1"
                  style={{
                    position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20,
                    background: 'var(--white)', border: '1.5px solid var(--b200)', borderRadius: 'var(--rsm)',
                    boxShadow: 'var(--neu-out)', maxHeight: 260, overflowY: 'auto',
                  }}
                  onScroll={handleApplicantScroll}
                >
                  {!applicantSearch.trim() ? (
                    <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>Type a name, ref no, phone or email to search.</div>
                  ) : (isSearchingApplicants || applicantSearch.trim() !== committedApplicantSearch) && loadedApplicants.length === 0 ? (
                    <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>Searching…</div>
                  ) : isApplicantSearchError && loadedApplicants.length === 0 ? (
                    applicantSearchForbidden ? (
                      <div className="text-clr-red px-3 py-2" style={{ fontSize: 12.5 }}>
                        <i className="lni lni-lock"></i> You don&apos;t have permission to search applications. Ask your administrator to give your role access.
                      </div>
                    ) : (
                      <div className="text-clr-red px-3 py-2" style={{ fontSize: 12.5 }}><i className="lni lni-warning"></i> Search failed. Please try again.</div>
                    )
                  ) : loadedApplicants.length === 0 ? (
                    <div className="text-g400 px-3 py-2" style={{ fontSize: 12.5 }}>No matching applications found.</div>
                  ) : (
                    <>
                      {loadedApplicants.map(a => (
                        <div
                          key={a.appRefNo}
                          className="cursor-pointer px-3 py-2 hover:bg-b50 border-b border-g100 last:border-b-0"
                          onClick={() => selectApplication(a)}
                        >
                          <div className="font-bold">{applicantName(a) || '—'}</div>
                          <div className="text-g500" style={{ fontSize: 11 }}>{a.appRefNo} · {a.phone || '—'} · {a.emailId || '—'}</div>
                        </div>
                      ))}
                      {isFetchingMoreApplicants && (
                        <div className="text-g400 px-3 py-2" style={{ fontSize: 12 }}>Loading more…</div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          {/* Hidden until an application is selected, per the Application Filling
              requirements doc — the ref number box has nothing useful to show
              (or edit — it's always read-only) before that point. */}
          {selectedApplication && (
            <Field label="Application Reference Number">
              <input className="ctrl" readOnly value={selectedApplication.appRefNo} />
            </Field>
          )}
        </div>
        {selectedApplication && (
          // Save Status intentionally not shown here — requirements doc says
          // not to display it in the UI at all.
          <div className="applicant-profile-strip">
            <span className="av-chip">{initials(applicantName(selectedApplication))}</span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-g900">{applicantName(selectedApplication) || 'Applicant'}</span>
                <span className="badge badge-blue">{selectedApplication.appRefNo}</span>
              </div>
              <div className="flex items-center gap-4 mt-1 flex-wrap">
                <span className="text-xs text-g500 flex items-center gap-1"><i className="lni lni-envelope text-g400" /> {selectedApplication.emailId ?? '—'}</span>
                <span className="text-xs text-g500 flex items-center gap-1"><i className="lni lni-phone text-g400" /> {selectedApplication.phone ?? '—'}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="card p-0 overflow-hidden">
        {!selectedApplication ? (
          <div className="filing-empty-state">
            <div className="filing-empty-icon"><i className="lni lni-search-alt" /></div>
            <p className="text-g500 font-medium">Select an application above to begin filing.</p>
            <p className="text-xs text-g400 mt-1">Search by reference number, name, email or phone.</p>
          </div>
        ) : (
          <>
            <div className="filing-stepper-wrap">
              <div className="filing-stepper">
                {TABS.map((t, i) => {
                  const tabDone = t.id === 'personal' ? generalSaved : t.id === 'qualifications' ? qualifiedCount > 0 : hasPhoto
                  const isActive = activeTab === t.id
                  const currentIndex = TABS.findIndex(x => x.id === activeTab)
                  return (
                    <Fragment key={t.id}>
                      <button
                        type="button"
                        className={`filing-step${isActive ? ' active' : ''}${tabDone ? ' done' : ''}`}
                        onClick={() => setActiveTab(t.id)}
                      >
                        <span className="filing-step-circle">
                          {tabDone ? <i className="lni lni-checkmark" /> : i + 1}
                        </span>
                        <span className="filing-step-label">{t.label}</span>
                      </button>
                      {i < TABS.length - 1 && (
                        <span className={`filing-step-connector${i < currentIndex ? ' done' : ''}`} />
                      )}
                    </Fragment>
                  )
                })}
              </div>
            </div>

            <div className="p-5 tab-panel-in" key={activeTab}>
              <div className="filing-step-hdr">
                <i className={`lni ${TABS.find(t => t.id === activeTab)?.icon}`} />
                <div>
                  <div className="filing-step-hdr-title">{TABS.find(t => t.id === activeTab)?.label}</div>
                  <div className="filing-step-hdr-desc">{TABS.find(t => t.id === activeTab)?.desc}</div>
                </div>
              </div>
              {activeTab === 'personal' && (
                <div className="filing-stage-layout">
                  {summaryPanel}
                  <div className="filing-form-col">
                    <div className="g3">
                      <Field label="First Name" req error={generalErrors.firstName}><Input placeholder="First name" value={firstName} onChange={v => { setFirstName(sanitizeNameInput(v)); setGeneralErrors(p => ({ ...p, firstName: '' })) }} hasError={!!generalErrors.firstName} /></Field>
                      {/* <Field label="Middle Name"><Input placeholder="Middle name" /></Field> */}
                      <Field label="Last Name" req error={generalErrors.lastName}><Input placeholder="Last name" value={lastName} onChange={v => { setLastName(sanitizeNameInput(v)); setGeneralErrors(p => ({ ...p, lastName: '' })) }} hasError={!!generalErrors.lastName} /></Field>
                      <Field label="Gender" req><Select options={GENDERS} value={gender} onChange={setGender} /></Field>
                    </div>
                    <div className="g3 mt-3">
                      <Field label="Date of Birth" req><Input type="date" value={dob} onChange={setDob} /></Field>
                      <Field label="Nationality" req>
                        <SearchSelect
                          options={countryOptions}
                          value={countryGuid}
                          placeholder="-- Select Country --"
                          onChange={setCountryGuid}
                          isLoading={countriesLoading}
                        />
                      </Field>
                      <Field label="National ID"><Input placeholder="CM-XXXXX-XXXX" value={nationalId} onChange={setNationalId} /></Field>
                    </div>
                    <div className="g3 mt-3">
                      <Field label="Email" req><Input type="email" placeholder="email@example.com" value={email} onChange={setEmail} /></Field>
                      <Field label="Phone" req>
                        <div className="flex gap-2">
                          <SearchSelect options={COUNTRY_CODES} value={phoneCode} onChange={setPhoneCode} style={{ width: 108, flexShrink: 0 }} />
                          <input className="ctrl flex-1" type="tel" inputMode="numeric" placeholder="7XX XXX XXX" value={phone} onChange={e => setPhone(sanitizePhoneInput(e.target.value, false))} />
                        </div>
                      </Field>
                      <Field label="National ID Copy">
                        <FileZone saved={savedNationalId} onView={url => viewSavedDocument(url, 'National ID Copy')} file={nationalIdFile} onChange={setNationalIdFile} />
                      </Field>
                    </div>
                    {/* <div className="g3 mt-3"><Field label="University Email"><Input readOnly placeholder="Auto-generated" /></Field><Field label="Religion"><Select options={RELIGIONS} /></Field><Field label="Marital Status"><Select options={MARITAL} /></Field></div> */}

                    <div className="sec-divider mt-5">Programme Details</div>
                    {/* Intake picker stays hidden — intakeGuid prefills fine from the
                        selected application. Enquiry dropped from this page entirely per
                        request, 2026-09-07 — see the note above this component's state
                        declarations (enquiryGuid is no longer tracked here at all; the save
                        payload always sends enquiryGuid: null). Previously this was an
                        editable, required picker, restored specifically because the search
                        source (/application-payments) only ever carries intEnquiry (a raw
                        int, no confirmed guid mapping), never a real enquiryGuid, which was
                        hitting a "missing Enquiry" save-blocking toast for every application
                        selected from search — if SaveGeneral turns out to actually require a
                        real enquiryGuid, that exact failure mode is back. */}
                    {/* Campus/Programme/Fee Structure/Semester are locked read-only per the
                        same doc (req. 7) — all four are confirmed present on the selected
                        application's search result and prefill correctly; `disabled` keeps
                        them visible but non-editable. Batch Time/Batch are NOT locked, despite
                        req. 7 listing them too — confirmed via a real save that
                        FilingApplicationSearchResult doesn't actually carry batchTimeGuid/
                        batchGuid on the wire (Semester prefills, these two don't), so locking
                        them left the picker permanently empty with no way to fix it. Left
                        editable until there's a confirmed source to prefill+lock them from. */}
                    <div className="g3 mt-3">
                      <Field label="Campus" req><SearchSelect options={campusOptions} value={campusGuid} placeholder="-- Select Campus --" onChange={setCampusGuid} disabled /></Field>
                      <Field label="Programme" req><SearchSelect options={programOptions} value={programGuid} placeholder="-- Select Programme --" onChange={setProgramGuid} disabled /></Field>
                      <Field label="Fee Structure" req><SearchSelect options={feeOptions} value={feeHdGuid} placeholder={programGuid ? '-- Select Fee Structure --' : '-- Select Programme First --'} onChange={setFeeHdGuid} disabled /></Field>
                    </div>
                    <div className="g3 mt-3">
                      <Field label="Semester"><SearchSelect options={semesterOptions} value={semesterGuid} placeholder={programGuid ? '-- Select Semester --' : '-- Select Programme First --'} onChange={setSemesterGuid} disabled /></Field>
                      <Field label="Batch Time"><SearchSelect options={batchTimeOptions} value={batchTimeGuid} placeholder="-- Select --" onChange={setBatchTimeGuid} /></Field>
                      <Field label="Batch">
                        <SearchSelect
                          options={batchOptions}
                          value={batchGuid}
                          placeholder={programGuid && semesterGuid && batchTimeGuid ? '-- Select Batch --' : '-- Select Programme, Semester & Batch Time First --'}
                          onChange={setBatchGuid}
                        />
                      </Field>
                    </div>

                    <div className="sec-divider mt-5">Passport &amp; Visa Details</div>
                    {!isForeign ? (
                      <p className="text-g400 mt-2" style={{ fontSize: 'var(--fs-xs)' }}>Applies to non-Ugandan nationals — select a Nationality above to unlock.</p>
                    ) : (
                      <>
                        {/* One consistent 3-column grid for the whole
                            section (was a 2-col Passport row followed by a
                            separate 3-col Visa row — uneven, and the odd
                            column count out of step with the rest of the
                            form's own g3 rows). */}
                        {passportVisaRequired && (
                          <p className="text-g400 mt-2" style={{ fontSize: 'var(--fs-xs)' }}>Required for non-Ugandan applicants. Refugees: leave these empty and fill in Refugee Details below instead.</p>
                        )}
                        <div className="g3 mt-3">
                          <Field label="Passport Number" req={passportVisaRequired} error={generalErrors.passportNo}>
                            <Input placeholder="AB1234567" value={passportNo} onChange={v => { setPassportNo(v); setGeneralErrors(p => ({ ...p, passportNo: '' })) }} hasError={!!generalErrors.passportNo} />
                          </Field>
                          <Field label="Passport Copy" req={passportVisaRequired} error={generalErrors.passportFile}>
                            <FileZone saved={savedPassport} onView={url => viewSavedDocument(url, 'Passport Copy')} file={passportFile} onChange={f => { setPassportFile(f); setGeneralErrors(p => ({ ...p, passportFile: '' })) }} hasError={!!generalErrors.passportFile} />
                          </Field>
                          {/* <Field label="Passport Expiry"><Input type="date" /></Field><Field label="Country of Issue"><Select options={COUNTRIES_OF_ISSUE} /></Field>
                          <Field label="Visa Number"><Input placeholder="VIS-XXXX" /></Field>
                          <Field label="Visa Type"><Select options={['Student', 'Work', 'Tourist', 'Diplomatic']} /></Field> */}
                          {/* Start can't be after expiry and expiry can't be before
                              start (same day is fine) — each picker is bounded by
                              the other's value. */}
                          <Field label="Visa Start Date" req={passportVisaRequired} error={generalErrors.vStartDate}>
                            <Input
                              type="date"
                              value={vStartDate}
                              onChange={v => { setVStartDate(v); setGeneralErrors(p => ({ ...p, vStartDate: '', vEndDate: '' })) }}
                              maxYmd={vEndDate || undefined}
                              rangeMessage="Visa start date can’t be after the visa expiry"
                              hasError={!!generalErrors.vStartDate}
                            />
                          </Field>
                          <Field label="Visa Expiry" req={passportVisaRequired} error={generalErrors.vEndDate}>
                            <Input
                              type="date"
                              value={vEndDate}
                              onChange={v => { setVEndDate(v); setGeneralErrors(p => ({ ...p, vStartDate: '', vEndDate: '' })) }}
                              minYmd={vStartDate || undefined}
                              rangeMessage="Visa expiry can’t be before the visa start date"
                              hasError={!!generalErrors.vEndDate}
                            />
                          </Field>
                          <Field label="Visa Copy" req={passportVisaRequired} error={generalErrors.visaFile}>
                            <FileZone saved={savedVisa} onView={url => viewSavedDocument(url, 'Visa Copy')} file={visaFile} onChange={f => { setVisaFile(f); setGeneralErrors(p => ({ ...p, visaFile: '' })) }} hasError={!!generalErrors.visaFile} />
                          </Field>
                        </div>
                      </>
                    )}

                    <div className="sec-divider mt-5">Refugee Details</div>
                    {!isForeign ? (
                      <p className="text-g400 mt-2" style={{ fontSize: 'var(--fs-xs)' }}>Applies to non-Ugandan nationals — select a Nationality above to unlock.</p>
                    ) : hasPassportOrVisa ? (
                      <p className="text-g400 mt-2" style={{ fontSize: 'var(--fs-xs)' }}>Locked — Passport/Visa details were entered above. Clear them to record Refugee details instead.</p>
                    ) : (
                      <>
                        <label className="flex items-center gap-2 mt-3" style={{ fontSize: 'var(--fs-sm)', cursor: 'pointer' }}>
                          <input type="checkbox" checked={isRefugee} onChange={e => setIsRefugee(e.target.checked)} style={{ width: 16, height: 16 }} />
                          <span className="font-medium text-g700">Refugee / Asylum Seeker Student?</span>
                        </label>
                        {isRefugee && (
                          <div className="g3 mt-3">
                            <Field label="Refugee ID" req error={generalErrors.refugeeId}><Input placeholder="Refugee ID number" value={refugeeId} onChange={v => { setRefugeeId(v); setGeneralErrors(p => ({ ...p, refugeeId: "" })) }} hasError={!!generalErrors.refugeeId} /></Field>
                            {/* <Field label="UNHCR Case Number"><Input placeholder="UNH-XXXX" /></Field> */}
                            <Field label="Refugee Certificate"><FileZone file={refugeeFile} onChange={setRefugeeFile} /></Field>
                          </div>
                        )}
                      </>
                    )}

                    <div className="sec-divider mt-5">Sponsorship Details</div>
                    <div className="g3 mt-3">
                      <Field label="Sponsor Name"><Input placeholder="Sponsor name" value={spName} onChange={setSpName} /></Field>
                      <Field label="Sponsor Phone">
                        <Input type="tel" placeholder="+256 7XX XXX XXX" value={spPhone} onChange={v => setSpPhone(sanitizePhoneInput(v))} />
                        {spPhoneCountryHint && <p className="text-xs text-g500 mt-1">From the enquiry · dial code country: {spPhoneCountryHint}</p>}
                      </Field>
                      <Field label="Sponsor Email"><Input type="email" placeholder="sponsor@email.com" value={spEmail} onChange={setSpEmail} /></Field>
                    </div>
                    <div className="g3 mt-3">
                      <Field label="Sponsor Country">
                        <SearchSelect
                          options={spCountryOptions}
                          value={spCountryGuid}
                          placeholder="-- Select Country --"
                          onChange={setSpCountryGuid}
                          isLoading={countriesLoading}
                        />
                      </Field>
                      <div className="fg" />
                      <div className="fg" />
                    </div>

                    {generalErrors.sourceData && (
                      <p className="field-err" role="alert" style={{ color: 'var(--red)', fontSize: 12, marginTop: 16, textAlign: 'right' }}>{generalErrors.sourceData}</p>
                    )}
                    <div className="flex justify-end mt-5">
                      <button className="btn btn-primary" disabled={saveGeneral.isPending || !permissions.add} onClick={handleSaveGeneralAndAdvance}>
                        {saveGeneral.isPending ? 'Saving…' : <>Save &amp; Next: Qualifications <i className="lni lni-arrow-right" /></>}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'qualifications' && (
                <div className="filing-stage-layout">
                  {summaryPanel}
                  <div className="filing-form-col">
                    <div className="sec-divider">Highest Qualification</div>
                    {renderQualRow(qualRows[0], 0)}
                    {qualRows.length > 1 && (
                      <>
                        <div className="sec-divider mt-5">Additional Qualifications</div>
                        {qualRows.slice(1).map((row, i) => renderQualRow(row, i + 1))}
                      </>
                    )}
                    {/* <div className="sec-divider mt-5 flex items-center justify-between">
                      <span>Work Experience</span>
                      <button className="btn text-xs" onClick={() => setExperienceRows(r => [...r, { id: Date.now() }])}><i className="lni lni-plus" /> Add Entry</button>
                    </div>
                    {experienceRows.map(row => (
                      <div key={row.id} className="g3 mt-3"><Field label="Organization"><Input placeholder="Company / Organization" /></Field><Field label="Role"><Input placeholder="Job title" /></Field><Field label="Duration"><Input placeholder="e.g. 2 years" /></Field></div>
                    ))} */}
                    <div className="flex justify-end mt-3">
                      <button
                        type="button"
                        className="btn btn-neu text-xs flex items-center gap-1.5 text-blue font-semibold"
                        onClick={() => setQualRows(rows => [...rows, emptyQualRow(Date.now())])}
                      >
                        <i className="lni lni-plus" /> Add Row
                      </button>
                    </div>
                    <div className="flex justify-between mt-5">
                      <button className="btn" onClick={() => setActiveTab('personal')}><i className="lni lni-arrow-left" /> Personal Info</button>
                      {!allQualsSaved ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={isSavingAllQuals || saveQualification.isPending || !permissions.add}
                          onClick={handleSaveAllQualifications}
                        >
                          {isSavingAllQuals ? 'Saving Qualifications…' : `Save Qualification${unsavedCount > 1 ? `s (${unsavedCount})` : ''}`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => setActiveTab('documents')}
                        >
                          Next: Documents <i className="lni lni-arrow-right" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Family Details tab removed per the Application Filling requirements
                  doc (req. 10) — sponsorship fields already live in Personal Info. */}

              {activeTab === 'documents' && (
                <div className="filing-stage-layout">
                  {summaryPanel}
                  <div className="filing-form-col">
                    <div className="sec-divider">Student Photo</div>
                    <Field label="Photo" req error={photoError ?? (photoMissing && !hasPhoto ? 'Applicant profile photo is required. Please upload the photo before submitting.' : undefined)}>
                      {/* One step: choose or drop a photo and it's saved. */}
                      <div
                        className={`filing-photo${photoDrag ? ' drag-active' : ''}${photoError ? ' has-error' : ''}`}
                        onDragOver={e => { e.preventDefault(); if (permissions.add) setPhotoDrag(true) }}
                        onDragLeave={() => setPhotoDrag(false)}
                        onDrop={e => {
                          e.preventDefault(); setPhotoDrag(false)
                          if (permissions.add && !uploadPhoto.isPending) handlePhotoPicked(e.dataTransfer.files?.[0] ?? null)
                        }}
                      >
                        <div className="filing-photo-thumb">
                          {photoUrl
                            ? <img src={photoUrl} alt="Selected applicant photo" />
                            : <i className={`lni ${hasPhoto ? 'lni-checkmark-circle' : 'lni-user'}`} aria-hidden="true" />}
                        </div>
                        <div className="filing-photo-body">
                          <div className="filing-photo-title" role="status" aria-live="polite">
                            {uploadPhoto.isPending
                              ? 'Uploading photo…'
                              : photoError && photoFile
                                ? 'Photo not saved'
                                : photoSaved && photoFile
                                  ? <><i className="lni lni-checkmark-circle" aria-hidden="true" style={{ color: 'var(--green)' }} /> Photo saved</>
                                  : hasPhoto
                                    ? <><i className="lni lni-checkmark-circle" aria-hidden="true" style={{ color: 'var(--green)' }} /> Photo on file</>
                                    : 'No photo yet'}
                          </div>
                          <div className="filing-photo-sub">
                            {photoFile?.name ?? (hasPhoto ? selectedApplication.studUserFileName : null) ?? 'Passport-style, JPG, PNG or BMP. Drag it here or choose a file.'}
                          </div>
                          <div className="flex gap-2 flex-wrap mt-2.5">
                            <input
                              ref={photoInputRef}
                              type="file"
                              accept=".jpg,.jpeg,.png,.bmp"
                              className="sr-only"
                              tabIndex={-1}
                              aria-hidden="true"
                              onChange={e => handlePhotoPicked(e.target.files?.[0] ?? null)}
                            />
                            <button
                              type="button"
                              className={`btn btn-sm ${hasPhoto ? 'btn-neu' : 'btn-primary'}`}
                              disabled={uploadPhoto.isPending || !permissions.add}
                              onClick={() => photoInputRef.current?.click()}
                            >
                              <i className="lni lni-cloud-upload" aria-hidden="true" /> {hasPhoto || photoFile ? 'Replace Photo' : 'Choose Photo'}
                            </button>
                            {photoError && photoFile && !uploadPhoto.isPending && (
                              <button type="button" className="btn btn-sm btn-neu" onClick={() => { setPhotoError(null); uploadPhotoFile(photoFile) }}>
                                <i className="lni lni-reload" aria-hidden="true" /> Try Again
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </Field>

                    <div className="sec-divider mt-5">Uploaded Documents</div>
                    {/* The photo isn't repeated here — it has its own section above. */}
                    <div className="vd-list mt-3">
                      <DocRow label="National ID" file={nationalIdFile} savedName={selectedApplication.idUserFileName ?? (savedNationalId && (savedNationalId.fileName || 'Uploaded'))} onView={viewDocument} onAdd={() => setActiveTab('personal')} addLabel="Add in Personal Info" />
                      <DocRow label="Passport Copy" file={passportFile} savedName={selectedApplication.passUserFileName ?? (savedPassport && (savedPassport.fileName || 'Uploaded'))} onView={viewDocument} onAdd={() => setActiveTab('personal')} addLabel="Add in Personal Info" />
                      <DocRow label="Visa Copy" file={visaFile} savedName={selectedApplication.visaUserFileName ?? (savedVisa && (savedVisa.fileName || 'Uploaded'))} onView={viewDocument} onAdd={() => setActiveTab('personal')} addLabel="Add in Personal Info" />
                      {isRefugee && (
                        <DocRow label="Refugee Certificate" file={refugeeFile} savedName={null} onView={viewDocument} onAdd={() => setActiveTab('personal')} addLabel="Add in Personal Info" />
                      )}
                      {qualRows.map((row, i) => (
                        <DocRow key={row.id} label={`Qualification Proof #${i + 1}`} file={row.proofFile} savedName={row.savedProofName} emptyText={row.savedId != null ? NO_PROOF_FILE : undefined} onView={viewDocument} onAdd={row.savedId != null ? undefined : () => setActiveTab('qualifications')} addLabel="Add in Qualifications" />
                      ))}
                    </div>

                    <div className="sec-divider mt-5">Application Status</div>
                    <div className="checklist mt-3">
                      <div className={`chk-item ${generalSaved ? 'pass' : 'pending'}`}>
                        <i className={`lni ${generalSaved ? 'lni-checkmark-circle' : 'lni-timer'}`} />
                        <span className="flex-1 text-sm text-g700">Personal &amp; Programme Details</span>
                        <span className="chk-status text-xs">{generalSaved ? 'Saved' : 'Not saved yet'}</span>
                      </div>
                      <div className={`chk-item ${qualifiedCount > 0 ? 'pass' : 'pending'}`}>
                        <i className={`lni ${qualifiedCount > 0 ? 'lni-checkmark-circle' : 'lni-timer'}`} />
                        <span className="flex-1 text-sm text-g700">Qualifications</span>
                        <span className="chk-status text-xs">{qualifiedCount} saved</span>
                      </div>
                      <div className={`chk-item ${isPhotoReady ? 'pass' : 'pending'}`}>
                        <i className={`lni ${isPhotoReady ? 'lni-checkmark-circle' : 'lni-timer'}`} />
                        <span className="flex-1 text-sm text-g700">Student Photo</span>
                        <span className="chk-status text-xs">{hasPhoto ? 'Uploaded' : uploadPhoto.isPending ? 'Uploading…' : 'Required — Pending'}</span>
                      </div>
                    </div>
                    {submitTried && intApplication == null && (
                      <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 6 }}>Please save Personal &amp; Programme Details first.</p>
                    )}
                    {submitTried && qualifiedCount === 0 && (
                      <p className="field-err" style={{ color: 'var(--red)', fontSize: 12, marginTop: 6 }}>Please add and save at least one qualification before submitting.</p>
                    )}

                    <div className="flex justify-between items-center mt-5">
                      <button className="btn" onClick={() => setActiveTab('qualifications')}><i className="lni lni-arrow-left" /> Qualifications</button>
                      <div className="flex flex-col items-end gap-1">
                        {!isPhotoReady && (
                          <span className="text-xs text-clr-red font-medium flex items-center gap-1">
                            <i className="lni lni-warning" /> Applicant profile photo is required before submitting
                          </span>
                        )}
                        <button
                          className={`btn btn-primary btn-submit-ready${!canSubmit ? ' opacity-75' : ''}`}
                          disabled={submitApplication.isPending || awaitingPhotoBeforeSubmit || !permissions.add}
                          title={!permissions.add ? 'You don’t have permission to submit applications for vetting.' : undefined}
                          onClick={handleSubmitApplication}
                        >
                          <i className="lni lni-checkmark" /> {submitApplication.isPending || awaitingPhotoBeforeSubmit ? 'Submitting…' : 'Submit Application for Vetting'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <DocumentPreviewModal isOpen={!!docPreview} onClose={closeDocPreview} url={docPreview?.url ?? null} title={docPreview?.title} />
      {guard.dialog}
      <Toast toast={toast} />

      {/* No onClick on the overlay — only Cancel closes it (app-wide rule). */}
      {qualToDelete && (
        <div className="perm-delete-overlay" style={{ position: 'fixed', zIndex: 500 }}>
          <div className="perm-delete-card tab-panel-in" role="alertdialog" aria-modal="true" aria-labelledby="qual-delete-title">
            <div className="perm-delete-icon"><i className="lni lni-trash-can"></i></div>
            <div className="perm-delete-title" id="qual-delete-title">
              Delete {qualToDelete.institution.trim() || 'this qualification'}?
            </div>
            <div className="perm-delete-sub">
              This removes the saved qualification and its proof document from the application. It can&apos;t be undone.
            </div>
            <div className="perm-delete-actions">
              <button className="btn btn-neu" disabled={deleteQualification.isPending} onClick={() => setQualToDelete(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={deleteQualification.isPending} onClick={confirmDeleteQualRow}>
                <i className="lni lni-trash-can"></i> {deleteQualification.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* No auto-close (unlike SuccessPopup): the user moves on to Vetting
          when ready. The application payment receipt isn't offered here — it's
          already printed on the Application Payment page. */}
      {submitted && (
        <div className="modal-overlay open">
          <div className="modal" style={{ maxWidth: 420 }} role="dialog" aria-modal="true" aria-labelledby="filing-submitted-title">
            <div style={{ textAlign: 'center', padding: '32px 28px 26px' }}>
              <div className="pc-receipt-check" style={{ fontSize: 30, marginBottom: 10 }}><i className="lni lni-checkmark-circle"></i></div>
              <div id="filing-submitted-title" className="font-bold text-g900" style={{ fontSize: 'var(--fs-lg)' }}>Application Submitted!</div>
              <p className="text-g500 mt-1" style={{ fontSize: 13 }}>
                {selectedApplication?.appRefNo ?? 'The application'} has been submitted for vetting.
              </p>
              <div className="flex gap-2 justify-center mt-5 flex-wrap">
                {canOpenVetting ? (
                  <button className="btn btn-primary" onClick={() => router.push('/admission/vetting')}>
                    Continue to Vetting <i className="lni lni-arrow-right" />
                  </button>
                ) : (
                  // Without Vetting Desk access the pop-up still needs a way
                  // out: back to an empty Filing page, ready for the next one.
                  <button className="btn btn-primary" onClick={() => { setSubmitted(false); setSelectedApplication(null); setApplicantSearch('') }}>
                    File another application
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {failure && (
        <div className="modal-overlay open">
          <div className="modal" style={{ maxWidth: 400 }}>
            <FailurePopup title="Couldn't Submit Application" subtitle={failure} onClose={() => setFailure(null)} />
          </div>
        </div>
      )}
    </div>
  )
}
