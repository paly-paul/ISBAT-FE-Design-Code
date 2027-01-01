'use client'
import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard'
import { ResultPopup, ActionResult } from '@/components/modals/shared/ResultPopup'
import { ChangeStudentEmailModal } from '@/components/modals/student/ChangeStudentEmailModal'
import { UniversityEmailModal } from '@/components/modals/student/UniversityEmailModal'
import { ActionMenu } from '@/components/ActionMenu'
import { FieldError } from '@/components/FieldError'
import { StudentLookup } from '@/components/student/StudentLookup'
import { IdCardQrImage, IdCardQrScan } from '@/components/student/IdCardQr'
import { StudentTimeline } from '@/components/student/StudentTimeline'
import { StudentAcademicRecord } from '@/components/student/StudentAcademicRecord'
import { useStudent, useStudentTimeline, useUpdateStudentPhoto } from '@/hooks/student/useStudents'
import { ChangePhotoModal } from '@/components/modals/shared/ChangePhotoModal'
import { PhotoLightbox } from '@/components/PhotoLightbox'
import { studentLoadErrorMessage } from '@/lib/loadError'
import { StudentDto, StudentDetailDto, normalizeStudentDetail } from '@/lib/api/student/student'
import { oneSemesterDiscountInForce } from '@/lib/api/student/studentDiscount'
import { useIdCard, useIssueOrRenewIdCard, useUpdateIdCardDates, currentCardIssue } from '@/hooks/student/useIdCards'
import { useSponsorDetails } from '@/hooks/student/useSponsor'
import { useDropoutStudents } from '@/hooks/student/useDropoutRejoin'
import { useCountryDropdown } from '@/hooks/config/useCountries'
import { useIntakesDropdown } from '@/hooks/academic/useIntakes'
import { formatDate } from '@/lib/date'
import { sameOriginApiUrl } from '@/lib/apiFileUrl'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { useActionGuard } from '@/hooks/users/useActionGuard'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Ported from isbat_student_module.html's Student Profile page. Identity/
// academic fields (name, programme, semester, batch, status) come from the
// real GET /api/v1/students/:guid (useStudent) once a student is loaded via
// StudentLookup. The ID Card tab is now wired to the real students/id-cards/*
// endpoints (see students/id-cards/*.md). Sponsor is read-only here and
// links through to Student Master's StudentSponsorModal (assign/change).
// Discount is read-only here (the
// StudentDetailDto discount fields useStudent already carries) — its value
// links through to Finance's Discount Allocation, which owns assign/update/
// cancel.
// Refugee status is read-only here (isRefugee / refugeeId on the student
// detail) — its value links
// through to Student Master, whose StudentRefugeeModal owns assign/remove.
// Sponsor's own dedicated GET endpoint is never fetched from this page (per
// request, 2026-09-01).
// The communication dispatch audit log still has no backend
// contract — page-local mock state only, same
// "UI-first prototype" convention as Finance's Payment Collection pages.
// The old barcode/ESSL-device and photo-upload UI had no backing endpoint at
// all (id-cards has no such fields) — commented out below rather than
// removed, in favour of the real QR-image endpoint. The Live Card Preview
// now also carries the full printed-card field set (card no./print date,
// batch, joining/expiry, embedded QR) instead of just name/programme/regno —
// Batch Time and Nationality have no field on any student/id-card response
// yet, shown as placeholders. Card History (the issue/renewal timeline) has
// been dropped from this tab entirely, per request.
// Styles: My Profile's .mp-* blocks, plus the .sp-* layer after them in
// globals.css for what only a student record has.
const PROFICIENCY_TABS = [
  { id: 'info', label: 'Profile Info', icon: 'lni-user' },
  { id: 'timeline', label: 'Timeline', icon: 'lni-calendar' },
  { id: 'academic', label: 'Academic Record', icon: 'lni-book' },
  { id: 'idcard', label: 'ID Card', icon: 'lni-credit-cards' },
  // Hidden until the backend has endpoints for it; its section below is commented out too.
  // { id: 'comms', label: 'Communication & Access', icon: 'lni-envelope' },
] as const
type TabId = typeof PROFICIENCY_TABS[number]['id']

interface AuditEntry { id: number; action: string; detail: string; dot: 'email' | 'whatsapp' | 'update' }

const AUDIT_ICON: Record<AuditEntry['dot'], string> = { email: 'lni-envelope', whatsapp: 'lni-whatsapp', update: 'lni-pencil' }

// Live validity line under a Communication tab contact field.
function ContactHint({ ok, okMsg, badMsg }: { ok: boolean; okMsg: string; badMsg: string }) {
  return (
    <div className={`mp-match${ok ? '' : ' is-bad'}`}>
      <i className={`lni ${ok ? 'lni-checkmark' : 'lni-close'}`} aria-hidden="true"></i>
      {ok ? okMsg : badMsg}
    </div>
  )
}

function initials(name: string) {
  return name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

function isValidEmail(v: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) }
function isValidPhone(v: string) { return /^\+\d[\d\s]{6,14}$/.test(v.trim()) }

// "15%" for a percentage, "Amt 600,000" for an amount. No currency — the
// discount records carry none.
function formatDiscountValue(amtPer: number, isPercentage: boolean, isAmount: boolean) {
  const value = amtPer.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (isPercentage) return `${value}%`
  if (isAmount) return `Amt ${value}`
  return value
}

// calcType is documented ("1" = Amount, "2" = Percentage) on the
// student-discounts assign/update endpoints; StudentDetailDto carries the
// same field for whatever discount is already resolved onto the student.
// A one-semester discount is stored as Cancelled but still applies to its
// own semester — shown, labelled, until the student moves on.
// The discount's name (discountName, get-student-by-guid.md 2026-12-08) is
// shown when the API sends one; the rate is the fallback when it doesn't
// (null or ''). That doc lists only discountGuid/discountName, so a name with
// no discountStatus alongside it is still shown.
function formatDiscount(detail: Pick<StudentDetailDto, 'discountName' | 'discountStatus' | 'calcType' | 'amtPer' | 'discountEffectiveFromSemesterGuid' | 'discountCancelledAtSemesterGuid' | 'currentSemesterGuid'> | undefined) {
  const name = detail?.discountName?.trim()
  if (!detail?.discountStatus) return name || 'None'
  const oneSemester = oneSemesterDiscountInForce(detail, detail.currentSemesterGuid)
  if (!oneSemester && (detail.discountStatus === 'Cancelled' || detail.discountStatus === 'CancelledImmediate')) return 'None'
  const value = name
    || (detail.amtPer != null ? formatDiscountValue(detail.amtPer, detail.calcType === '2', detail.calcType === '1') : detail.discountStatus)
  return oneSemester ? `${value} · one semester` : value
}

function StudentProfileContent() {
  const permissions = usePagePermissions()
  const guard = useActionGuard(showToast)
  const router = useRouter()
  const searchParams = useSearchParams()
  // Student Master's "View" row action links here as
  // /student/profile?studentGuid=<guid> instead of opening its own read-only
  // modal (that modal — StudentProfileModal — is now unused; this page is
  // the single Profile view). No StudentLookup search happens in that case:
  // the guid off the URL feeds the same useStudent(...) call below that a
  // manual search would populate `student` from, so the rest of the page
  // (tabs, ID card, sponsor, etc.) behaves identically either way.
  const studentGuidParam = searchParams.get('studentGuid')
  // Student Master's View adds &from=student-master. Held in state since
  // the params get stripped (handleClear). router.back() returns to Student
  // Master's own URL, which carries its page/search/filters.
  const [cameFromStudentMaster] = useState(() => searchParams.get('from') === 'student-master')
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  const [student, setStudent] = useState<StudentDto | null>(null)
  const [tab, setTab] = useState<TabId>('info')
  const [heroPhotoError, setHeroPhotoError] = useState(false)
  const [idPhotoError, setIdPhotoError] = useState(false)

  const effectiveStudentGuid = student?.studentGuid ?? studentGuidParam
  const { data: detail, isLoading: isDetailLoading, isError: detailFailed, error: detailError } = useStudent(effectiveStudentGuid ?? null, !!effectiveStudentGuid)

  // Registration Date and Fee Structure read the student record first, then
  // the timeline's joinedDate / current history row, which both carry them.
  const { data: timeline } = useStudentTimeline(effectiveStudentGuid ?? null)
  const joinedDate = detail?.joinedDate || timeline?.joinedDate
  const feeStructure = detail?.feeStructure || timeline?.events.findLast(e => e.isActive)?.feeStructure || '—'

  // Once the deep-linked guid's detail resolves, seed `student` from it so
  // the rest of the page (which reads off `student`, not `detail`, for name/
  // programme/batch/etc.) renders exactly as if it had been picked from
  // StudentLookup. Guarded on `!student` so it only ever fires the one time
  // for the URL-driven load, not on every detail refetch.
  useEffect(() => {
    if (!student && studentGuidParam && detail) setStudent(normalizeStudentDetail(detail, effectiveStudentGuid))
  }, [student, studentGuidParam, detail, effectiveStudentGuid])
  // studentNum has come back undefined on a real response (2026-08-31) —
  // StudentDto's type still promises it as a required string, but the
  // backend isn't reliably filling it in practice. studentRegNo has been
  // reliable on every real response seen so far, so it's the fallback
  // everywhere this page used to read studentNum directly.
  const studentNo = student?.studentNum || student?.studentRegNo || '—'
  const registrationNo = student?.studentRegNo || detail?.regNo || '—'
  const programme = student?.programName || detail?.programme || '—'
  const batch = student?.batchCode || detail?.batch || '—'
  const semester = student?.semesterName || detail?.semester || '—'

  // Intakes arrive as bare codes (joinedIntake "20222" on the detail,
  // academicIntake 20241 on Student Master's list rows) or, for the detail's
  // academicIntake, as the description itself ("Spring 2027"). Either is
  // resolved against the intakes dropdown to "Spring 2027 (20271)"; a value
  // missing from it still shows raw rather than nothing.
  const { data: intakes = [] } = useIntakesDropdown()
  function intakeInfo(value: string | number | null | undefined) {
    if (value === null || value === undefined || value === '') return null
    const v = String(value).trim()
    const match = intakes.find(i => String(i.intakeCode) === v)
      ?? intakes.find(i => i.description?.trim().toLowerCase() === v.toLowerCase())
    return { label: match ? `${match.description} (${match.intakeCode})` : v, isCurrent: !!match?.currentIntake }
  }
  const joinedIntake = intakeInfo(detail?.joinedIntake)
  const academicIntake = intakeInfo(detail?.academicIntake ?? student?.academicIntake)

  // Real ID-card record — GET /students/id-cards/{studentGuid}. Resolves to
  // null when the student has no card yet (404 not_found is the common case,
  // not an error — see getIdCardDetails).
  const { data: card, isLoading: cardLoading, isError: cardLoadFailed } = useIdCard(effectiveStudentGuid ?? null, !!effectiveStudentGuid)
  // Until the card loads we can't tell "no card yet" from "card exists", so
  // the Issue Card action stays hidden; a failed load must never read as "no card".
  const cardStatusKnown = !cardLoading && !cardLoadFailed
  const issueOrRenewIdCard = useIssueOrRenewIdCard()
  const updateIdCardDates = useUpdateIdCardDates(effectiveStudentGuid ?? null)

  // Photo URL: prefer detail?.photoUrl (from GET /api/v1/students/{guid}),
  // fallback to card?.photoUrl (from GET /api/v1/students/id-cards/{guid}) or
  // student?.photoUrl.
  // sameOriginApiUrl converts absolute gateway URLs into relative /api/* URLs
  // so cookies are sent correctly on both dev server (Next.js rewrite proxy)
  // and production without cross-origin 401s.
  const rawPhotoUrl = detail?.photoUrl || card?.photoUrl || student?.photoUrl || null
  const photoUrl = sameOriginApiUrl(rawPhotoUrl)

  useEffect(() => {
    setHeroPhotoError(false)
    setIdPhotoError(false)
  }, [rawPhotoUrl])

  // PUT /students/{guid}/photo — the hero avatar opens the same Change Photo
  // popup as My Profile (upload or camera).
  const [photoModalOpen, setPhotoModalOpen] = useState(false)
  const [photoViewOpen, setPhotoViewOpen] = useState(false)
  const hasHeroPhoto = !!photoUrl && !heroPhotoError
  const updatePhoto = useUpdateStudentPhoto(effectiveStudentGuid ?? null)

  // The photo popup shows the result itself — success popup, or the
  // rejection's message in its failure popup (and stays open to try again).
  function handlePhoto(file: File) {
    return updatePhoto.mutateAsync(file).catch((err: any) => {
      throw new Error(err?.message || 'Couldn’t save the photo. Please try again.')
    })
  }

  // Sponsor is read-only here (assign/change lives in Student Master's
  // StudentSponsorModal). Never fetched from this page (per 2026-09-01, no
  // eager sponsor-details call) — enabled: false only reads the shared
  // react-query cache, so a sponsor just assigned in the modal shows here
  // straight away; otherwise it falls back to StudentDetailDto's own
  // detail?.sponsor, already fetched by useStudent above.
  const { data: sponsorDetail } = useSponsorDetails(student?.studentGuid ?? null, false)

  // The Dropout Rejoin action only applies to dropped-out students — the
  // rejoin candidate endpoint rejects anyone else ("Student is not a
  // dropout."). The student detail response carries no reg status, so this
  // checks membership in the dropout list (GET /students/dropout-rejoin),
  // the same list Dropout Rejoin itself shows — searched by reg no. (an
  // exact match server-side) so it isn't limited to the list's first page.
  const regNo = student?.studentRegNo ?? ''
  const { data: dropoutMatch } = useDropoutStudents({ searchTerm: regNo, page: 1, pageSize: 25 }, !!regNo)
  const isDropout = !!student && !!dropoutMatch?.items.some(d => d.studentGuid === student.studentGuid)
  // Resolves the ID card's Nationality — GET /students/{guid} returns
  // nationality: null alongside a populated nationalityGuid (confirmed live
  // 2026-09-28), so the name has to come from the country catalogue. Same
  // fallback chain as StudentProfileModal; the guid has been seen not to
  // match any catalogue row, in which case it stays '—'.
  const nationalityGuid = detail?.nationalityGuid ?? detail?.applicationSummary?.countryGuid ?? null
  const needsCountryLookup = !detail?.nationality && !detail?.nationalityCode && !!nationalityGuid
  const { data: countries = [] } = useCountryDropdown(needsCountryLookup)
  const nationality = detail?.nationality
    || detail?.nationalityCode
    || countries.find(c => c.countryGuid === nationalityGuid)?.nationality
    || '—'

  // Personal-info edit form — seeded from the loaded record, editable but
  // not wired to any save endpoint (none confirmed for this workflow).
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [gender, setGender] = useState('')

  // ID-card date fields — seeded from the real card record below (or left
  // blank for a first-time issue); joiningDate/expiryDate are the only
  // fields the backend actually stores (see students/id-cards/*.md).
  const [joiningDate, setJoiningDate] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [cardRemarks, setCardRemarks] = useState('')
  const [cardDatesError, setCardDatesError] = useState<string | null>(null)

  // Communications mock state — no backend contract for this workflow.
  const [stuEmail, setStuEmail] = useState('')
  const [stuPhone, setStuPhone] = useState('')
  const [parEmail, setParEmail] = useState('parent.sarah@gmail.com')
  const [parPhone, setParPhone] = useState('+256 772 987 654')
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([])

  // Old barcode/ESSL/photo-upload state — no backend contract (the id-cards
  // API has no such fields). Commented out rather than removed; re-enable if
  // a real endpoint shows up for these later.
  // const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  // const [barcode, setBarcode] = useState('')

  // The most recent cardHistory entry is the "current" card — there's no
  // separate current-card field on the real response (see idCards.ts).
  const currentCard = currentCardIssue(card)

  // Runs on every student load too: between two students with no card,
  // currentCard stays null, and the first one's input would carry over.
  useEffect(() => {
    setCardDatesError(null)
    if (currentCard) {
      setJoiningDate(currentCard.joiningDate?.slice(0, 10) ?? '')
      setExpiryDate(currentCard.expiryDate?.slice(0, 10) ?? '')
    } else {
      setJoiningDate('')
      setExpiryDate('')
      setCardRemarks('')
    }
  }, [currentCard, student])


  // "Discard changes?" for the ID card form (dates, remarks) — the only
  // editable fields here: on the browser Back button, Clear and the page's
  // own links. The starting values are taken again whenever the card record
  // (re)loads and reseeds the dates, e.g. after Issue / Save Dates.
  const unsaved = useUnsavedChangesGuard({
    isOpen: !!student,
    ready: card !== undefined,
    resetKey: `${student?.studentGuid ?? ''}|${currentCard?.joiningDate ?? ''}|${currentCard?.expiryDate ?? ''}`,
    snapshot: JSON.stringify({ joiningDate, expiryDate, cardRemarks }),
  })
  const go = (href: string) => unsaved.confirmThen(() => router.push(href))

  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }
  // Outcome of the ID card actions (issue / renew / update dates).
  const [cardResult, setCardResult] = useState<ActionResult | null>(null)
  const [emailModalOpen, setEmailModalOpen] = useState(false)
  const [uniEmailModalOpen, setUniEmailModalOpen] = useState(false)
  // The value just saved here. GET /students/{guid} doesn't return the
  // university email, so there is nothing to show before that.
  const [savedUniEmail, setSavedUniEmail] = useState<{ studentGuid: string; email: string } | null>(null)
  const uniEmail = savedUniEmail && savedUniEmail.studentGuid === student?.studentGuid ? savedUniEmail.email : ''

  useEffect(() => {
    if (!student) return
    const parts = student.studentName.trim().split(/\s+/)
    const derivedEmail = `${studentNo.toLowerCase().replace(/[^a-z0-9]/g, '.')}@isbat.ac.ug`
    setFirstName(parts[0] ?? '')
    setLastName(parts.slice(1).join(' '))
    // Gender field is display-only now — was previously a hardcoded
    // 'Female' default regardless of the actual student (never wired to
    // real data since it was editable and no save endpoint existed for it
    // either). student (StudentDto, the list/search shape) has no gender
    // field at all — only StudentDetailDto (`detail`) does — so this seeds
    // from whatever `detail` already has at the time `student` changes; the
    // effect below corrects it once `detail` itself actually resolves.
    setGender(detail?.gender || '—')
    // Communication tab's student contact seeds from the real record, same
    // as gender — the effect below corrects it once `detail` resolves.
    setStuEmail(detail?.email || '')
    setStuPhone(detail?.phone || '')
    // Same seed audit log as the mockup — illustrative dispatch/update
    // history, not real events (there's no backend for this workflow at
    // all), just re-pointed at whichever student is actually loaded.
    setAuditLog([
      { id: 1, action: 'Student credentials dispatched via Email', detail: `To: ${derivedEmail} · Admin: Registrar · Aug 19, 2026 10:33 AM`, dot: 'email' },
      { id: 2, action: 'Parent credentials dispatched via WhatsApp', detail: 'To: +256 772 987 654 · Admin: Registrar · Aug 15, 2026 2:10 PM', dot: 'whatsapp' },
      { id: 3, action: 'Student email address updated', detail: `Old: ${parts[0]?.toLowerCase() ?? 'student'}.n@gmail.com → New: ${derivedEmail} · Admin: IT Admin · Jul 2, 2026`, dot: 'update' },
      { id: 4, action: 'Parent credentials dispatched via Email', detail: 'To: parent.sarah@gmail.com · Admin: Registrar · Jan 20, 2024 9:00 AM', dot: 'email' },
    ])
    setTab('info')
  }, [student])

  // Gender specifically re-seeded off `detail` on its own, separate from the
  // reset-everything effect above — `detail` (useStudent(effectiveStudentGuid))
  // almost always resolves after `student` itself (student.gender is only
  // populated when it was seeded from a prior detail fetch via
  // normalizeStudentDetail, e.g. the URL-driven ?studentGuid= flow; a
  // StudentLookup search result typically won't carry it), so this corrects
  // gender once the real value actually arrives instead of leaving it on
  // whatever the effect above had at the time (stale, or the '—' fallback).
  useEffect(() => {
    if (detail?.gender) setGender(detail.gender)
    if (detail?.email) setStuEmail(detail.email)
    if (detail?.phone) setStuPhone(detail.phone)
  }, [detail])

  function handleLoad(s: StudentDto) { setStudent(s); showToast(`${s.studentName} profile loaded`, 'ok') }
  function handleClear() {
    setStudent(null)
    // Drop ?studentGuid= so the useEffect above doesn't immediately reload
    // the same student right after Clear.
    if (studentGuidParam) router.replace('/student/profile')
  }

  function dispatch(who: 'student' | 'parent', channel: 'email' | 'whatsapp') {
    const clbl = channel === 'email' ? 'Email' : 'WhatsApp'
    const wlbl = who === 'student' ? 'Student' : 'Parent'
    showToast(`${wlbl} credentials dispatched via ${clbl}`, 'ok')
    setAuditLog(prev => [
      { id: Date.now(), action: `${wlbl} credentials dispatched via ${clbl}`, detail: `Admin: Student Registrar · ${new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`, dot: channel },
      ...prev,
    ])
  }

  // Photo upload had no backing field on the real id-cards API — commented
  // out along with its JSX rather than removed (see the state comment above).
  // function handlePhoto(e: React.ChangeEvent<HTMLInputElement>) {
  //   const file = e.target.files?.[0]
  //   if (!file) return
  //   const reader = new FileReader()
  //   reader.onload = ev => { setPhotoUrl(ev.target?.result as string); showToast('Photo uploaded', 'ok') }
  //   reader.readAsDataURL(file)
  // }

  function handleIssueCard() {
    if (!student) return
    const payloadJoining = joiningDate ? (joiningDate.includes('T') ? joiningDate : `${joiningDate}T00:00:00`) : null
    const payloadExpiry = expiryDate ? (expiryDate.includes('T') ? expiryDate : `${expiryDate}T00:00:00`) : null
    issueOrRenewIdCard.mutate(
      { studentGuid: student.studentGuid, joiningDate: payloadJoining, expiryDate: payloadExpiry, remarks: cardRemarks || null, isRenewal: false },
      {
        onSuccess: () => setCardResult({ ok: true, title: 'ID Card Issued!', msg: "The student's ID card has been issued." }),
        onError: (err: any) => setCardResult({ ok: false, title: "Couldn't Issue ID Card", msg: err?.message || 'Could not issue ID card' }),
      },
    )
  }

  function handleSaveCard() {
    if (!student || !currentCard) return
    if (!joiningDate || !expiryDate) {
      setCardDatesError('Enter both the joining date and the expiry date.')
      return
    }
    setCardDatesError(null)
    updateIdCardDates.mutate(
      { cardIssueId: currentCard.cardIssueId, payload: { joiningDate, expiryDate } },
      {
        onSuccess: () => setCardResult({ ok: true, title: 'Card Dates Updated!', msg: 'The ID card dates have been saved.' }),
        onError: (err: any) => setCardResult({ ok: false, title: "Couldn't Update Card Dates", msg: err?.message || 'Could not update card dates' }),
      },
    )
  }

  // Renewing updates the current card's dates — same PUT as Save Dates.
  function handleRenewCard() {
    if (!student || !currentCard) return
    updateIdCardDates.mutate(
      { cardIssueId: currentCard.cardIssueId, payload: { joiningDate, expiryDate } },
      { onSuccess: () => setCardResult({ ok: true, title: 'ID Card Renewed!', msg: "The student's ID card has been renewed." }), onError: (err: any) => setCardResult({ ok: false, title: "Couldn't Renew ID Card", msg: err?.message || 'Could not renew card' }) },
    )
  }

  function cardFileName() {
    const safeId = (student?.studentRegNo || student?.studentNum || 'student').replace(/[^\w.-]+/g, '_')
    return `ID_Card_${safeId}`
  }

  function handlePrintCard() {
    // Scopes the print to the card preview only — see .printing-id-card in globals.css.
    const prevTitle = document.title
    document.title = cardFileName()
    document.body.classList.add('printing-id-card')
    window.addEventListener(
      'afterprint',
      () => {
        document.body.classList.remove('printing-id-card')
        document.title = prevTitle
      },
      { once: true }
    )
    window.print()
  }

  // Sponsor is read-only here too — assigning/changing lives in Student
  // Master's StudentSponsorModal, which this deep-links to via ?sponsorFor=.
  function handleManageSponsor() {
    if (!student) return
    go(`/student/student-master?sponsorFor=${student.studentGuid}&studentName=${encodeURIComponent(student.studentName)}`)
  }

  // Refugee status is read-only here — granting/removing lives in Student
  // Master's own StudentRefugeeModal, which this deep-links to (the modal
  // opens pre-loaded for this student via ?refugeeFor=).
  function handleManageRefugee() {
    if (!student) return
    go(`/student/student-master?refugeeFor=${student.studentGuid}&studentName=${encodeURIComponent(student.studentName)}`)
  }

  // Discount is read-only here too — assign/update/cancel lives on Finance's
  // Discount Allocation page, which this deep-links to pre-loaded with the
  // student (it searches by applicationGuid, with studentGuid as a hint).
  function handleManageDiscount() {
    if (!student) return
    const params = new URLSearchParams({ studentGuid: student.studentGuid, studentName: student.studentName })
    const applicationGuid = detail?.applicationSummary?.applicationGuid
    if (applicationGuid) params.set('applicationGuid', applicationGuid)
    go('/finance/discount-allocation?' + params.toString())
  }

  return (
    <>
      <div className="page active mp-page sp-page">
        <div className="pg-hdr">
          <div><div className="pg-title">Student Profile</div><div className="pg-sub">Search a student or navigate from Student Master to view and edit their profile</div></div>
          <div className="flex items-center gap-[10px] flex-wrap">
            <PageHelpButton />
            {cameFromStudentMaster && (
              <button className="btn btn-neu btn-sm" onClick={() => unsaved.confirmThen(() => router.back())}><i className="lni lni-arrow-left"></i> Back to Student Master</button>
            )}
          </div>
        </div>

        <StudentLookup
          onLoad={s => unsaved.confirmThen(() => handleLoad(s))}
          onClear={() => unsaved.confirmThen(handleClear, 'clear')}
          loaded={!!student}
          hint="Once loaded, all tabs populate at once — including ID card management and credential dispatch."
        />

        {!student && studentGuidParam && detailFailed && (
          <div className="danger-box" role="alert">
            <i className="lni lni-warning" aria-hidden="true"></i>
            <span>Couldn&apos;t load this student&apos;s profile. {studentLoadErrorMessage(detailError)}</span>
          </div>
        )}

        {!student && (
          <div className="empty">
            <div className="empty-icon"><i className="lni lni-user"></i></div>
            <div className="empty-title">No Student Selected</div>
            <div className="empty-sub">Search above to load a student. All tabs load simultaneously once a student is found.</div>
          </div>
        )}

        {student && (
          <div className="sp-body">
            {/* Identity banner — the same .mp-hero as My Profile (profile/page.tsx):
                navy band, avatar straddling its edge, then a facts row. The
                .sp-links row below it is Student Profile's own: the fields that
                link out to the page that manages them. */}
            <section className="mp-hero" aria-label="Student summary">
              <div className="mp-hero-top">
                {/* With a photo, the avatar opens it full size (PhotoLightbox,
                    whose "Change photo" button leads to the same popup);
                    without one, it goes straight to Change Photo. */}
                {permissions.edit ? (
                  <button
                    type="button"
                    className="mp-avatar"
                    title={hasHeroPhoto ? 'View photo' : 'Add photo'}
                    aria-label={hasHeroPhoto ? `View ${student.studentName}'s photo` : `Add ${student.studentName}'s photo`}
                    onClick={() => hasHeroPhoto ? setPhotoViewOpen(true) : setPhotoModalOpen(true)}
                  >
                    {photoUrl && !heroPhotoError ? (
                      <img src={photoUrl} alt="" onError={() => setHeroPhotoError(true)} />
                    ) : (
                      <span>{initials(student.studentName) || <i className="lni lni-user"></i>}</span>
                    )}
                    <span className="mp-avatar-cam" aria-hidden="true"><i className="lni lni-camera"></i></span>
                  </button>
                ) : hasHeroPhoto && photoUrl ? (
                  <button type="button" className="mp-avatar photo-zoom" title="View photo" aria-label={`View ${student.studentName}'s photo`} onClick={() => setPhotoViewOpen(true)}>
                    <img src={photoUrl} alt="" onError={() => setHeroPhotoError(true)} />
                  </button>
                ) : (
                  <div className="mp-avatar sp-hero-av" aria-hidden="true">
                    <span>{initials(student.studentName) || <i className="lni lni-user"></i>}</span>
                  </div>
                )}
                <div className="mp-hero-id">
                  <h1 className="mp-hero-name" title={student.studentName}>{student.studentName}</h1>
                  <div className="mp-hero-sub">
                    <span className="font-mono">{studentNo}</span> · {programme}
                  </div>
                  {detail?.campus && (
                    <div className="mp-hero-pills">
                      <span className="mp-pill"><i className="lni lni-apartment"></i> {detail.campus}</span>
                    </div>
                  )}
                </div>
                {/* Batch/Programme Transfer, Learning Mode, Intake Transfer — tucked
                    behind a single three-dot menu instead of four always-visible
                    buttons, same ActionMenu component the table rows elsewhere in
                    this app use for their own row actions. Sits on the navy band,
                    which the name block starts below, so the two never collide.
                    Each link carries ?studentGuid= so the destination page
                    preloads this same student instead of requiring a second
                    StudentLookup search — same deep-link convention Student
                    Master's own "View" action uses to reach this page. */}
                {permissions.edit && (
                  <div className="sp-hero-menu">
                    <ActionMenu tooltip="Student Actions">
                      {/* lni-transfer isn't a real LineIcons 4.0 class (silently renders
                          nothing) — lni-shuffle is what the sidebar leaf uses for this
                          same page, see menu.ts. */}
                      <button className="btn btn-neu btn-sm" onClick={() => go('/student/batch-transfer?studentGuid=' + student.studentGuid)}><i className="lni lni-shuffle"></i> Batch Transfer</button>
                      <button className="btn btn-neu btn-sm" onClick={() => go('/student/prog-transfer?studentGuid=' + student.studentGuid)}><i className="lni lni-graduation"></i> Prog. Transfer</button>
                      <button className="btn btn-neu btn-sm" onClick={() => go('/student/learning-mode?studentGuid=' + student.studentGuid)}><i className="lni lni-display"></i> Learning Mode</button>
                      {isDropout && <button className="btn btn-neu btn-sm" onClick={() => go('/student/intake-transfer?studentGuid=' + student.studentGuid)}><i className="lni lni-calendar"></i> Dropout Rejoin</button>}
                    </ActionMenu>
                  </div>
                )}
              </div>
              <dl className="mp-meta">
                <div className="mp-meta-item"><dt><i className="lni lni-bookmark"></i> Registration No.</dt><dd title={registrationNo}>{registrationNo}</dd></div>
                <div className="mp-meta-item"><dt><i className="lni lni-users"></i> Batch</dt><dd title={batch}>{batch}</dd></div>
                <div className="mp-meta-item"><dt><i className="lni lni-graduation"></i> Semester</dt><dd title={semester}>{semester}</dd></div>
                <div className="mp-meta-item"><dt><i className="lni lni-calendar"></i> Joined Intake</dt><dd title={joinedIntake?.label || '—'}>{joinedIntake?.label || '—'}</dd></div>
                <div className="mp-meta-item"><dt><i className="lni lni-display"></i> Learning Mode</dt><dd title={detail?.learningMode || '—'}>{detail?.learningMode || '—'}</dd></div>
              </dl>
              <div className="sp-links">
                <div className="sp-link">
                  <span className="mp-sec-ic" aria-hidden="true"><i className="lni lni-wallet"></i></span>
                  <span className="sp-link-txt"><span className="sp-link-lbl">Fee Structure</span><span className="sp-link-val" title={feeStructure}>{feeStructure}</span></span>
                </div>
                <button type="button" className="sp-link" onClick={handleManageSponsor} title="Assign or change sponsor in Student Master">
                  <span className="mp-sec-ic" aria-hidden="true"><i className="lni lni-handshake"></i></span>
                  <span className="sp-link-txt"><span className="sp-link-lbl">Sponsor</span><span className="sp-link-val">{sponsorDetail?.sponsorCategory || detail?.sponsor || 'Unassigned'}</span></span>
                  <i className="lni lni-arrow-right sp-link-go" aria-hidden="true"></i>
                </button>
                <button type="button" className="sp-link" onClick={handleManageDiscount} title="Manage discount in Discount Allocation">
                  <span className="mp-sec-ic" aria-hidden="true"><i className="lni lni-tag"></i></span>
                  <span className="sp-link-txt"><span className="sp-link-lbl">Discount</span><span className="sp-link-val">{formatDiscount(detail)}</span></span>
                  <i className="lni lni-arrow-right sp-link-go" aria-hidden="true"></i>
                </button>
                {isDetailLoading ? (
                  <div className="sp-link">
                    <span className="mp-sec-ic" aria-hidden="true"><i className="lni lni-shield"></i></span>
                    <span className="sp-link-txt"><span className="sp-link-lbl">Refugee Status</span><span className="sp-link-val text-g400">Checking…</span></span>
                  </div>
                ) : (
                  <button type="button" className="sp-link" onClick={handleManageRefugee} title="Manage refugee status in Student Master">
                    <span className="mp-sec-ic" aria-hidden="true"><i className="lni lni-shield"></i></span>
                    <span className="sp-link-txt"><span className="sp-link-lbl">Refugee Status</span><span className="sp-link-val">{detail?.isRefugee ? `Refugee · ID ${detail.refugeeId || '—'}` : detail?.isRefugee === false ? 'Not a refugee' : '—'}</span></span>
                    <i className="lni lni-arrow-right sp-link-go" aria-hidden="true"></i>
                  </button>
                )}
              </div>
            </section>

            <div className="ptabs" role="tablist">
              {PROFICIENCY_TABS.map(t => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} className={`ptab${tab === t.id ? ' active' : ''}`} onClick={e => { setTab(t.id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' }) }}>
                  <i className={`lni ${t.icon}`}></i> {t.label}
                </button>
              ))}
            </div>

            {tab === 'info' && (
              <div className="mp-panel">
                {/* Personal + contact facts on the left; identity drawn as an ID
                    card on the right, as on My Profile's Personal Details. */}
                <div className="card">
                  <div className="card-hdr">
                    <div>
                      <div className="card-title"><i className="lni lni-user"></i> Personal Information &amp; Contact</div>
                      <div className="card-sub">Read-only · as held on the student record</div>
                    </div>
                  </div>
                  <div className="mp-details">
                    <section className="mp-personal" aria-label="Personal and contact">
                      <dl className="mp-traits">
                        <div className="mp-trait"><dt><i className="lni lni-user" aria-hidden="true"></i>First Name</dt><dd title={firstName}>{firstName || '—'}</dd></div>
                        <div className="mp-trait"><dt><i className="lni lni-user" aria-hidden="true"></i>Last Name</dt><dd title={lastName}>{lastName || '—'}</dd></div>
                        <div className="mp-trait"><dt><i className="lni lni-users" aria-hidden="true"></i>Gender</dt><dd>{gender || '—'}</dd></div>
                        <div className="mp-trait"><dt><i className="lni lni-flag" aria-hidden="true"></i>Nationality</dt><dd title={nationality}>{nationality}</dd></div>
                        <div className="mp-trait">
                          <dt>
                            <i className="lni lni-envelope" aria-hidden="true"></i>Primary Email
                            {permissions.edit && detail && <button type="button" className="pm-link" style={{ marginLeft: 'auto' }} aria-label="Change email" onClick={() => setEmailModalOpen(true)}>Change</button>}
                          </dt>
                          <dd>{detail?.email || '—'}</dd>
                        </div>
                        {permissions.edit && detail && (
                          <div className="mp-trait">
                            <dt>
                              <i className="lni lni-envelope" aria-hidden="true"></i>University Email
                              <button type="button" className="pm-link" style={{ marginLeft: 'auto' }} aria-label="Update university email" onClick={() => setUniEmailModalOpen(true)}>Update</button>
                            </dt>
                            {uniEmail ? <dd title={uniEmail}>{uniEmail}</dd> : <dd className="sp-trait-hint">The saved university email can&rsquo;t be shown here yet.</dd>}
                          </div>
                        )}
                        <div className="mp-trait"><dt><i className="lni lni-phone" aria-hidden="true"></i>Mobile / WhatsApp</dt><dd>{detail?.phone || '—'}</dd></div>
                      </dl>
                    </section>

                    <section className="mp-idcard" aria-label="Student identity">
                      <div className="mp-idcard-top">
                        <span><i className="lni lni-postcard" aria-hidden="true"></i> Student Identity</span>
                        <span className="mp-idcard-chip" aria-hidden="true"></span>
                      </div>
                      <div className="mp-idcard-id">
                        <span className="mp-idcard-lbl">Student No.</span>
                        <span className="mp-idcard-num font-mono">{studentNo}</span>
                        <span className="mp-idcard-sub">Registration No. <span className="font-mono">{registrationNo}</span></span>
                      </div>
                      <dl className="mp-idcard-foot">
                        <div><dt><i className="lni lni-users" aria-hidden="true"></i> Current Batch</dt><dd>{batch}</dd></div>
                        <div><dt><i className="lni lni-graduation" aria-hidden="true"></i> Current Semester</dt><dd>{semester}</dd></div>
                      </dl>
                    </section>
                  </div>
                </div>

                <div className="card">
                  <div className="card-hdr">
                    <div>
                      <div className="card-title"><i className="lni lni-graduation"></i> Academic &amp; Intake Details</div>
                      <div className="card-sub">Read-only · programme and intake history</div>
                    </div>
                  </div>
                  <div className="mp-personal">
                    <div className="mp-born">
                      <span className="mp-born-ic" aria-hidden="true"><i className="lni lni-graduation"></i></span>
                      <div className="mp-born-main">
                        <span className="mp-born-lbl">Programme</span>
                        <span className="mp-born-val sp-born-val">{programme}</span>
                        {detail?.faculty && <span className="sp-born-sub">{detail.faculty}</span>}
                      </div>
                    </div>
                    {/* 2 × 2: the two intakes, then how and when the student registered. */}
                    <dl className="mp-traits">
                      <div className="mp-trait">
                        <dt><i className="lni lni-calendar" aria-hidden="true"></i>Joined Intake</dt>
                        <dd title={joinedIntake?.label || '—'}>{joinedIntake?.label || '—'}</dd>
                        <dd className="sp-trait-hint">The intake the student was admitted in.</dd>
                      </div>
                      <div className="mp-trait">
                        <dt>
                          <i className="lni lni-calendar" aria-hidden="true"></i>Academic Intake
                          {academicIntake?.isCurrent && <span className="badge badge-green sp-trait-badge">Current</span>}
                        </dt>
                        <dd title={academicIntake?.label || '—'}>{academicIntake?.label || '—'}</dd>
                        <dd className="sp-trait-hint">The intake the student is currently studying in.</dd>
                      </div>
                      <div className="mp-trait">
                        <dt><i className="lni lni-bookmark" aria-hidden="true"></i>Registration Type</dt>
                        <dd title={detail?.registrationType || '—'}>{detail?.registrationType || '—'}</dd>
                      </div>
                      <div className="mp-trait">
                        <dt><i className="lni lni-calendar" aria-hidden="true"></i>Registration Date</dt>
                        <dd>{joinedDate ? formatDate(joinedDate) : '—'}</dd>
                      </div>
                    </dl>
                  </div>
                  <p className="mp-note sp-note"><i className="lni lni-information" aria-hidden="true"></i> To change Batch, Programme, Learning Mode, or Intake — use the quick-action buttons in the banner above or navigate via the Operations section in the sidebar.</p>
                </div>
                {/* Only rendered for a refugee student.
                    Changes go through Student Master (handleManageRefugee). */}
                {detail?.isRefugee && (
                  <div className="card">
                    <div className="card-hdr">
                      <div>
                        <div className="card-title"><i className="lni lni-shield"></i> Refugee Details</div>
                        <div className="card-sub">Read-only</div>
                      </div>
                    </div>
                    <dl className="mp-traits sp-cols-3">
                      <div className="mp-trait"><dt><i className="lni lni-shield" aria-hidden="true"></i>Refugee Status</dt><dd>Refugee</dd></div>
                      <div className="mp-trait"><dt><i className="lni lni-postcard" aria-hidden="true"></i>Refugee ID</dt><dd className="font-mono" title={detail.refugeeId || undefined}>{detail.refugeeId || '—'}</dd></div>
                    </dl>
                    <p className="mp-note sp-note"><i className="lni lni-information" aria-hidden="true"></i> To grant or remove refugee status, use the Refugee Status field in the banner above — it opens Student Master.</p>
                  </div>
                )}
                {/* Profile Info is display-only for now — no update endpoint wired yet.
                    Restore these (and editable inputs in place of the tiles above)
                    once editing is supported. */}
                {/* <div className="flex gap-2" style={{ justifyContent: 'flex-end', marginBottom: 20 }}>
                  <button className="btn btn-neu">Discard</button>
                  {permissions.edit && <button className="btn btn-primary" onClick={() => showToast('Profile saved', 'ok')}><i className="lni lni-save"></i> Save Profile</button>}
                </div> */}
              </div>
            )}

            {tab === 'timeline' && <StudentTimeline studentGuid={student.studentGuid} />}

            {tab === 'academic' && <StudentAcademicRecord studentGuid={student.studentGuid} source="profile" />}

            {tab === 'idcard' && (
              <div className="mp-panel">
                <div className="g2 sp-split">
                  <div className="card sp-card-form">
                    <div className="card-hdr">
                      <div className="card-title"><i className="lni lni-credit-cards"></i> Card Details</div>
                      {cardLoadFailed
                        ? <span className="badge badge-red">Status unavailable</span>
                        : cardLoading
                          ? <span className="badge badge-grey">Loading…</span>
                          : <span className={`badge ${currentCard ? 'badge-green' : 'badge-grey'}`}>{currentCard ? 'Issued' : 'Not issued yet'}</span>}
                    </div>
                    {cardLoadFailed && (
                      <div className="danger-box" role="alert">
                        <i className="lni lni-warning" aria-hidden="true"></i>
                        <span>Couldn&apos;t load this student&apos;s ID card, so it&apos;s unclear whether one has been issued. Issuing is unavailable until the card details load. Reopen the profile to try again.</span>
                      </div>
                    )}
                    {/* Photo upload had no field on the real id-cards API (issue/renew
                        only takes studentGuid/joiningDate/expiryDate/remarks/isRenewal)
                        — commented out rather than removed. The preview below falls
                        back to a placeholder icon with no photo, same as always. */}
                    {/* <div>
                      <label className="lbl">Photo</label>
                      <label className="photo-zone">
                        <input type="file" accept="image/*" onChange={handlePhoto} style={{ display: 'none' }} />
                        <i className="lni lni-image"></i><span>Upload</span>
                      </label>
                      <div style={{ fontSize: 10.5, color: 'var(--g500)', marginTop: 6, textAlign: 'center' }}>JPG/PNG · Max 2MB</div>
                    </div> */}
                    <dl className="mp-traits sp-card-facts">
                      <div className="mp-trait"><dt><i className="lni lni-user" aria-hidden="true"></i>Name on Card</dt><dd title={student.studentName}>{student.studentName}</dd></div>
                      <div className="mp-trait"><dt><i className="lni lni-postcard" aria-hidden="true"></i>Student ID</dt><dd className="font-mono" title={studentNo}>{studentNo}</dd></div>
                      <div className="mp-trait sp-span-2"><dt><i className="lni lni-graduation" aria-hidden="true"></i>Programme</dt><dd>{programme}</dd></div>
                    </dl>
                    <div className="g2 sp-pair">
                      <div className="fg"><label className="lbl" htmlFor="sp-card-joining">Joining Date</label><input id="sp-card-joining" className="ctrl" type="date" value={joiningDate} onChange={e => setJoiningDate(e.target.value)} /></div>
                      <div className="fg"><label className="lbl" htmlFor="sp-card-expiry">Expiry Date</label><input id="sp-card-expiry" className="ctrl" type="date" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} /></div>
                    </div>
                    <FieldError msg={cardDatesError} />
                    {cardStatusKnown && !currentCard && (
                      <div className="fg"><label className="lbl" htmlFor="sp-card-remarks">Remarks</label><textarea id="sp-card-remarks" className="ctrl" rows={2} value={cardRemarks} onChange={e => setCardRemarks(e.target.value)} placeholder="Optional — only recorded on first issue" /></div>
                    )}
                    <div className="flex gap-2 sp-card-actions">
                      {permissions.edit && cardStatusKnown && !currentCard && (
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={handleIssueCard}
                          disabled={issueOrRenewIdCard.isPending}
                        >
                          <i className="lni lni-credit-cards"></i> {issueOrRenewIdCard.isPending ? 'Issuing…' : 'Issue Card'}
                        </button>
                      )}
                      {permissions.edit && currentCard && (
                        <>
                          <button className="btn btn-neu btn-sm" onClick={handleRenewCard} disabled={updateIdCardDates.isPending}>
                            <i className="lni lni-reload"></i> Renew
                          </button>
                          <button className="btn btn-neu btn-sm" onClick={handleSaveCard} disabled={updateIdCardDates.isPending}>
                            <i className="lni lni-save"></i> Save Dates
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="card sp-preview-card">
                    <div className="card-hdr">
                      <div className="card-title"><i className="lni lni-eye"></i> Live Card Preview</div>
                      <div className="flex gap-2 items-center">
                        {/* Only an issued card can be printed. */}
                        {permissions.print && currentCard && (
                          <button className="btn btn-primary btn-sm" onClick={() => guard('print', handlePrintCard, 'ID cards')}>
                            <i className="lni lni-printer"></i> Print
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="id-preview">
                      <div className="sp-id-top">
                        <div className="id-logo">ISBAT UNIVERSITY · KAMPALA</div>
                      </div>
                      <div className="sp-id-main">
                        <div className="id-photo">
                          {photoUrl && !idPhotoError ? (
                            <img src={photoUrl} alt="" onError={() => setIdPhotoError(true)} />
                          ) : (
                            <i className="lni lni-user"></i>
                          )}
                        </div>
                        <div className="sp-id-who">
                          <div className="id-name">{student.studentName}</div>
                          <div className="id-prog">{student.programName || '—'}</div>
                          <div className="id-num">Reg No: {student.studentRegNo || detail?.regNo}</div>
                        </div>
                      </div>
                      <div className="sp-id-facts">
                        <div><span>Card No.</span> {currentCard?.issueCode || '—'}</div>
                        <div><span>Batch</span> {student.batchCode || '—'}</div>
                        {/* Batch Time confirmed on the id-cards DTO itself (card.batchTimeInfo.
                            batchTime), 2026-09-07. Nationality isn't on the id-cards DTO —
                            resolved from the student detail record (see `nationality` above). */}
                        <div><span>Batch Time</span> {card?.batchTimeInfo?.batchTime || '—'}</div>
                        <div><span>Nationality</span> {nationality}</div>
                        <div><span>Joining</span> {joiningDate ? formatDate(joiningDate) : '—'}</div>
                        <div><span>Expiry</span> {expiryDate ? formatDate(expiryDate) : '—'}</div>
                      </div>
                      <div className="id-bar sp-id-bar">
                        <span>PRINTED {currentCard?.issueDate ? formatDate(currentCard.issueDate) : '—'}</span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="card">
                  <div className="card-hdr"><div className="card-title"><i className="lni lni-checkmark-circle"></i> QR Verification</div></div>
                  {/* Replaces the old free-text "Physical Barcode" + ESSL device list —
                      neither had a backing field on the real API. The QR endpoint
                      (GET /students/id-cards/{studentGuid}/qr-image) encodes a
                      link to the public card-verify page — it's not a substitute for the
                      ESSL device workflow, only for the barcode's own verification role. */}
                  <div className="sp-qr">
                    {MOCK_AUTH
                      ? <div className="sp-qr-mock">QR preview needs a live backend — not available in mock mode.</div>
                      : <IdCardQrImage key={student.studentGuid} studentGuid={student.studentGuid} fallback={<div className="sp-qr-mock">QR code not available</div>} />}
                    <div className="sp-qr-body">
                      <dl className="mp-traits sp-qr-facts">
                        <div className="mp-trait"><dt><i className="lni lni-checkmark-circle" aria-hidden="true"></i>Card Status</dt><dd>{cardLoadFailed ? 'Status unavailable' : cardLoading ? 'Loading…' : currentCard ? 'Issued' : 'Not issued yet'}</dd></div>
                        <div className="mp-trait"><dt><i className="lni lni-credit-cards" aria-hidden="true"></i>Card No.</dt><dd className="font-mono" title={currentCard?.issueCode || undefined}>{currentCard?.issueCode || '—'}</dd></div>
                        <div className="mp-trait"><dt><i className="lni lni-printer" aria-hidden="true"></i>Printed</dt><dd>{currentCard?.issueDate ? formatDate(currentCard.issueDate) : '—'}</dd></div>
                        <div className="mp-trait"><dt><i className="lni lni-calendar" aria-hidden="true"></i>Expiry</dt><dd>{expiryDate ? formatDate(expiryDate) : '—'}</dd></div>
                      </dl>
                      {!MOCK_AUTH && <IdCardQrScan key={student.studentGuid} studentGuid={student.studentGuid} />}
                    </div>
                  </div>
                  {/* <div className="fg">
                    <label className="lbl">ESSL Device Registration</label>
                    <div className="chklist">
                      <div className="chk pass"><i className="lni lni-checkmark-circle chk-icon" style={{ color: 'var(--green)' }}></i><span className="chk-text">Device F22-01 · Main Gate</span><span className="chk-status">Enrolled</span></div>
                      <div className="chk pend"><i className="lni lni-alarm-clock chk-icon" style={{ color: 'var(--amber)' }}></i><span className="chk-text">Device F22-02 · Library</span><span className="chk-status">Pending</span></div>
                      <div className="chk fail"><i className="lni lni-close chk-icon" style={{ color: 'var(--red)' }}></i><span className="chk-text">Device F22-03 · Lab Block</span><span className="chk-status">Not Enrolled</span></div>
                    </div>
                  </div>
                  <div className="flex gap-2" style={{ marginTop: 8 }}>
                    <button className="btn btn-neu btn-sm"><i className="lni lni-reload"></i> Sync Devices</button>
                  </div> */}
                </div>
              </div>
            )}

            {/* Communication & Access: no backend endpoints yet. Commented out in three
                parts because the audit log in the middle was already commented out.
            {tab === 'comms' && (
              <div className="mp-panel">
                <div className="g2 sp-split">
                  <div className="card sp-dispatch">
                    <div className="card-hdr"><div className="card-title"><i className="lni lni-user"></i> Student Profile</div></div>
                    <div className="mp-born sp-login">
                      <span className="mp-born-ic" aria-hidden="true"><i className="lni lni-lock"></i></span>
                      <div className="mp-born-main">
                        <span className="mp-born-lbl">Login ID</span>
                        <span className="mp-born-val font-mono">{studentNo}</span>
                      </div>
                    </div>
                    <div className="g2 sp-pair">
                      <div className="fg">
                        <label className="lbl" htmlFor="sp-stu-email">Student Email <span className="req">*</span></label>
                        <div className="mp-ic-ctrl"><i className="lni lni-envelope" aria-hidden="true"></i><input id="sp-stu-email" className="ctrl" value={stuEmail} onChange={e => setStuEmail(e.target.value)} /></div>
                        <ContactHint ok={isValidEmail(stuEmail)} okMsg="Valid email format" badMsg="Invalid email format" />
                      </div>
                      <div className="fg">
                        <label className="lbl" htmlFor="sp-stu-phone">WhatsApp / Mobile <span className="req">*</span></label>
                        <div className="mp-ic-ctrl"><i className="lni lni-phone" aria-hidden="true"></i><input id="sp-stu-phone" className="ctrl" value={stuPhone} onChange={e => setStuPhone(e.target.value)} /></div>
                        <ContactHint ok={isValidPhone(stuPhone)} okMsg="Valid international format" badMsg="Use format e.g. +256 701 234 567" />
                      </div>
                    </div>
                    <div className="sp-actions">
                      {permissions.send && <button className="btn btn-primary btn-sm" onClick={() => dispatch('student', 'email')}><i className="lni lni-envelope"></i> Send Credentials via Email</button>}
                      {permissions.send && <button className="btn btn-success btn-sm" onClick={() => dispatch('student', 'whatsapp')}><i className="lni lni-whatsapp"></i> Send via WhatsApp</button>}
                      {permissions.edit && <button className="btn btn-neu btn-sm ml-auto" onClick={() => showToast('Student contact saved', 'ok')}><i className="lni lni-save"></i> Save</button>}
                    </div>
                  </div>
                  <div className="card sp-dispatch">
                    <div className="card-hdr"><div className="card-title"><i className="lni lni-users"></i> Parent / Guardian Profile</div></div>
                    <div className="mp-born sp-login">
                      <span className="mp-born-ic" aria-hidden="true"><i className="lni lni-lock"></i></span>
                      <div className="mp-born-main">
                        <span className="mp-born-lbl">Auto-generated Login ID</span>
                        <span className="mp-born-val font-mono">{studentNo}_P</span>
                      </div>
                    </div>
                    <div className="g2 sp-pair">
                      <div className="fg">
                        <label className="lbl" htmlFor="sp-par-email">Parent Email <span className="req">*</span></label>
                        <div className="mp-ic-ctrl"><i className="lni lni-envelope" aria-hidden="true"></i><input id="sp-par-email" className="ctrl" value={parEmail} onChange={e => setParEmail(e.target.value)} /></div>
                        <ContactHint ok={isValidEmail(parEmail)} okMsg="Valid email format" badMsg="Invalid email format" />
                      </div>
                      <div className="fg">
                        <label className="lbl" htmlFor="sp-par-phone">Parent WhatsApp / Mobile <span className="req">*</span></label>
                        <div className="mp-ic-ctrl"><i className="lni lni-phone" aria-hidden="true"></i><input id="sp-par-phone" className="ctrl" value={parPhone} onChange={e => setParPhone(e.target.value)} /></div>
                        <ContactHint ok={isValidPhone(parPhone)} okMsg="Valid international format" badMsg="Use format e.g. +256 701 234 567" />
                      </div>
                    </div>
                    <div className="sp-actions">
                      {permissions.send && <button className="btn btn-primary btn-sm" onClick={() => dispatch('parent', 'email')}><i className="lni lni-envelope"></i> Send Parent Credentials via Email</button>}
                      {permissions.send && <button className="btn btn-success btn-sm" onClick={() => dispatch('parent', 'whatsapp')}><i className="lni lni-whatsapp"></i> Send Parent via WhatsApp</button>}
                      {permissions.edit && <button className="btn btn-neu btn-sm ml-auto" onClick={() => showToast('Parent contact saved', 'ok')}><i className="lni lni-save"></i> Save</button>}
                    </div>
                  </div>
                </div>
            */}
                {/* <div className="card">
                  <div className="card-hdr"><div className="card-title"><i className="lni lni-shield"></i> Security &amp; Dispatch Audit Log</div><span className="badge badge-grey">Last {auditLog.length} events</span></div>
                  <ul className="mp-signins sp-audit">
                    {auditLog.map(row => (
                      <li className="mp-signin" key={row.id}>
                        <span className={`mp-signin-ic sp-audit-ic ${row.dot}`} aria-hidden="true"><i className={`lni ${AUDIT_ICON[row.dot]}`}></i></span>
                        <div className="mp-signin-main">
                          <div className="mp-signin-device">{row.action}</div>
                          <div className="mp-signin-meta">{row.detail}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div> */}
            {/*
                <p className="mp-note sp-note sp-note-top"><i className="lni lni-information" aria-hidden="true"></i> <span>Parent login ID is auto-generated by appending <code>_P</code> to the Student ID. A separate password token is generated on first credential dispatch.</span></p>
              </div>
            )} */}
          </div>
        )}
      </div>

      {photoViewOpen && student && photoUrl && (
        <PhotoLightbox
          src={photoUrl}
          name={student.studentName}
          subtitle={`${studentNo} · ${programme}`}
          onClose={() => setPhotoViewOpen(false)}
          action={permissions.edit ? { label: 'Change photo', icon: 'lni-camera', onClick: () => { setPhotoViewOpen(false); setPhotoModalOpen(true) } } : undefined}
        />
      )}
      <ChangePhotoModal isOpen={photoModalOpen && !!student} onClose={() => setPhotoModalOpen(false)} onPhoto={handlePhoto} />
      <Toast toast={toast} />
      {emailModalOpen && student && (
        <ChangeStudentEmailModal
          studentGuid={student.studentGuid}
          currentEmail={detail?.email}
          onClose={() => setEmailModalOpen(false)}
          onChanged={email => {
            setEmailModalOpen(false)
            setCardResult({ ok: true, title: 'Email Changed!', msg: `The student's email has been changed to ${email}.` })
          }}
        />
      )}
      {uniEmailModalOpen && student && (
        <UniversityEmailModal
          studentGuid={student.studentGuid}
          initialEmail={uniEmail}
          onClose={() => setUniEmailModalOpen(false)}
          onSaved={email => {
            setUniEmailModalOpen(false)
            setSavedUniEmail({ studentGuid: student.studentGuid, email })
            setCardResult({ ok: true, title: 'University Email Saved!', msg: `The student's university email has been set to ${email}.` })
          }}
        />
      )}
      <ResultPopup result={cardResult} onClose={() => setCardResult(null)} />
      {unsaved.dialog}
    </>
  )
}

export default function Page() {
  return (
    <Suspense>
      <StudentProfileContent />
    </Suspense>
  )
}
