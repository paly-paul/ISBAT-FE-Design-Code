'use client'
import { useEffect, useState } from 'react'
import { AuthError } from '@/lib/api/client'
import { formatDate } from '@/lib/date'
import { RATE_LIMITED_MESSAGE } from '@/lib/api/assessment/publicVerify'
import type { GraduateTranscriptVerifyResult, HallTicketVerifyResult, SemesterTranscriptVerifyResult } from '@/lib/api/assessment/publicVerify'
import { usePublicVerify, type VerifyKind, type VerifyResult } from '@/hooks/assessment/usePublicVerify'

// Public pages a printed QR code opens. No login and no module layout, so no
// auth guard wraps them:
//   /verify-transcript/{uuid}            graduate and HEC certificates
//   /verify-transcript-marks/{guid}      semester transcript
//   /verify-hallticket/{uuid}            hall ticket
//   frmTrnGraduationTranscriptVerification.aspx?INTSTUDENT=…      old graduate QR
//   frmTrnHECGraduationTranscriptVerification.aspx?INTSTUDENT=…   old HEC QR
//   frmTrnTranscriptVerification.aspx?INTTRANSCRIPT=…             old transcript QR
// The static S3 build has no page for /verify-transcript/<uuid> or an
// .aspx address without a trailing slash, so it serves 404.html; not-found.tsx
// hands those addresses to this component (matchVerifyRoute).

const NOT_GENUINE = 'This QR code may not be genuine.'

const PATH_ROUTES: { segment: string; kind: VerifyKind }[] = [
  { segment: 'verify-transcript', kind: 'graduate' },
  { segment: 'verify-transcript-marks', kind: 'transcript' },
  { segment: 'verify-hallticket', kind: 'hallticket' },
]

const LEGACY_ROUTES: { page: string; param: string; kind: VerifyKind }[] = [
  { page: 'frmtrngraduationtranscriptverification.aspx', param: 'INTSTUDENT', kind: 'legacy-graduate' },
  { page: 'frmtrnhecgraduationtranscriptverification.aspx', param: 'INTSTUDENT', kind: 'legacy-hec' },
  { page: 'frmtrntranscriptverification.aspx', param: 'INTTRANSCRIPT', kind: 'legacy-transcript' },
]

const TITLES: Record<VerifyKind, string> = {
  graduate: 'Graduate certificate',
  'legacy-graduate': 'Graduate certificate',
  'legacy-hec': 'Graduate certificate',
  transcript: 'Semester transcript',
  'legacy-transcript': 'Semester transcript',
  hallticket: 'Hall ticket',
}

function segments(pathname: string): string[] {
  return pathname.split('/').filter(Boolean)
}

export function matchVerifyRoute(pathname: string): VerifyKind | null {
  const segs = segments(pathname)
  const path = PATH_ROUTES.find(r => segs[0] === r.segment)
  if (path) return path.kind
  const last = (segs[segs.length - 1] ?? '').toLowerCase()
  return LEGACY_ROUTES.find(r => r.page === last)?.kind ?? null
}

// The raw query value, percent-decoded but with '+' kept as '+' (it is part
// of the old base64 token); the API call URL-encodes it again.
function queryValue(search: string, name: string): string {
  for (const pair of search.replace(/^\?/, '').split('&')) {
    const eq = pair.indexOf('=')
    const key = eq < 0 ? pair : pair.slice(0, eq)
    if (key.toLowerCase() !== name.toLowerCase()) continue
    const raw = eq < 0 ? '' : pair.slice(eq + 1)
    try { return decodeURIComponent(raw) } catch { return raw }
  }
  return ''
}

function readIdentifier(kind: VerifyKind): string {
  const legacy = LEGACY_ROUTES.find(r => r.kind === kind)
  if (legacy) return queryValue(window.location.search, legacy.param).trim()
  const segs = segments(window.location.pathname)
  const raw = segs[1] ?? ''
  try { return decodeURIComponent(raw).trim() } catch { return raw.trim() }
}

export default function PublicVerify({ kind }: { kind: VerifyKind }) {
  // Read after mount: in the static build the same HTML serves every code.
  const [id, setId] = useState<string | null>(null)
  useEffect(() => { setId(readIdentifier(kind)) }, [kind])
  const wide = kind !== 'hallticket'

  return (
    <main className="idv">
      <img className="idv-logo" src="/isbat-university-logo.png" alt="ISBAT University" width={766} height={252} />
      <h1 className="idv-title">{TITLES[kind]}</h1>
      <div className={`idv-card${wide ? ' idv-wide' : ''}`} aria-live="polite">
        {id === null ? <Loading /> : id === '' ? <Message text={NOT_GENUINE} /> : <Verify kind={kind} id={id} />}
      </div>
    </main>
  )
}

function Verify({ kind, id }: { kind: VerifyKind; id: string }) {
  const { data, error, isLoading } = usePublicVerify(kind, id)
  if (isLoading) return <Loading />
  if (data) return <Result result={data} />
  if (error instanceof AuthError && error.status === 429) return <Message text={RATE_LIMITED_MESSAGE} />
  if (error instanceof AuthError && (error.status === 404 || error.code === 'not_found')) return <Message badge="Not valid" text={NOT_GENUINE} />
  return <Message text="We couldn’t check this QR code. Please scan it again." />
}

function Result({ result }: { result: VerifyResult }) {
  if (result.view === 'graduate') return <GraduateView data={result.data} />
  if (result.view === 'transcript') return <TranscriptView data={result.data} />
  return <HallTicketView data={result.data} />
}

function Loading() {
  return <div className="idv-msg"><i className="lni lni-spinner-arrow spin" aria-hidden="true"></i><p>Checking the QR code…</p></div>
}

function Message({ badge, text }: { badge?: string; text: string }) {
  return (
    <div className="idv-msg">
      {badge && <span className="badge badge-red idv-badge"><i className="lni lni-cross-circle" aria-hidden="true"></i> {badge}</span>}
      <p>{text}</p>
    </div>
  )
}

// photoBytes is base64 with no type; pick it from the file signature.
function photoSrc(base64: string): string {
  const type = base64.startsWith('iVBOR') ? 'image/png' : base64.startsWith('R0lG') ? 'image/gif' : base64.startsWith('UklG') ? 'image/webp' : 'image/jpeg'
  return `data:${type};base64,${base64}`
}

function Who({ name, photoBytes }: { name: string | null; photoBytes: string | null }) {
  const [photoFailed, setPhotoFailed] = useState(false)
  return (
    <div className="idv-who">
      {photoBytes && !photoFailed
        ? <img className="idv-photo" src={photoSrc(photoBytes)} alt={`Photo of ${name ?? 'the student'}`} onError={() => setPhotoFailed(true)} />
        : <div className="idv-photo idv-nophoto"><i className="lni lni-user" aria-hidden="true"></i><span>No photo</span></div>}
      <span className="badge badge-green idv-badge"><i className="lni lni-checkmark-circle" aria-hidden="true"></i> Valid</span>
      <h2 className="idv-name">{name || '—'}</h2>
    </div>
  )
}

function Facts({ facts }: { facts: [string, string | number | null | undefined][] }) {
  return (
    <dl className="idv-facts">
      {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value === null || value === undefined || value === '' ? '—' : value}</dd></div>)}
    </dl>
  )
}

const num = (v: number | null | undefined) => (v == null ? '—' : String(v))
const gpa = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(2))
const date = (v: string | null) => (v ? formatDate(v) : null)

function GraduateView({ data }: { data: GraduateTranscriptVerifyResult }) {
  const semesters = data.semesters ?? []
  return (
    <>
      <Who name={data.studentName} photoBytes={data.photoBytes} />
      <Facts facts={[
        ['Student number', data.studentNumber],
        ['Programme', data.programName],
        ['Award', data.classification],
        ['Nationality', data.nationality],
        ['Date of birth', date(data.dateOfBirth)],
        ['Registered session', data.registeredSession],
        ['Graduation year', data.graduationYear],
        ['Console number', data.consoleNumber],
        ['Issue date', date(data.issueDate)],
      ]} />
      {semesters.length > 0 && (
        <section className="idv-marks" aria-label="Marks">
          {semesters.map((s, i) => (
            <details key={`${s.semesterCode ?? ''}-${i}`} className="idv-sem">
              <summary>
                <span className="idv-sem-name">{s.semesterName || (s.semesterCode != null ? `Semester ${s.semesterCode}` : '—')}</span>
                <span className="idv-sem-gpa">GPA {gpa(s.gpa)}</span>
                <i className="lni lni-chevron-down" aria-hidden="true"></i>
              </summary>
              <div className="idv-tbl-wrap">
                <table className="idv-tbl">
                  <thead><tr><th>Code</th><th>Unit</th><th className="num">Credit</th><th className="num">Marks</th></tr></thead>
                  <tbody>
                    {(s.units ?? []).map((u, j) => (
                      <tr key={`${u.unitCode ?? ''}-${j}`}>
                        <td className="font-mono">{u.unitCode || '—'}</td>
                        <td>{u.unitName || '—'}</td>
                        <td className="num">{num(u.credit)}</td>
                        <td className="num">{num(u.marksScored)} / {num(u.maxMarks)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
          <div className="idv-total"><span>CGPA</span><strong>{gpa(data.cgpa)}</strong></div>
        </section>
      )}
      {semesters.length === 0 && <Facts facts={[['CGPA', data.cgpa == null ? null : gpa(data.cgpa)]]} />}
    </>
  )
}

function TranscriptView({ data }: { data: SemesterTranscriptVerifyResult }) {
  const courses = data.courses ?? []
  return (
    <>
      <Who name={data.studentName} photoBytes={data.photoBytes} />
      <Facts facts={[
        ['Student number', data.studentRegNo],
        ['Programme', data.programName],
        ['Semester', data.semesterName || (data.semesterCode != null ? `Semester ${data.semesterCode}` : null)],
        ['Term', data.termLabel],
        ['Printed', date(data.printedDate)],
      ]} />
      <section className="idv-marks" aria-label="Marks">
        <div className="idv-tbl-wrap">
          <table className="idv-tbl">
            <thead><tr><th>Code</th><th>Course</th><th className="num">CU</th><th className="num">Marks</th><th>Result</th></tr></thead>
            <tbody>
              {courses.length === 0 && <tr><td colSpan={5} className="idv-empty">No marks on this transcript.</td></tr>}
              {courses.map((c, i) => (
                <tr key={`${c.courseCode ?? ''}-${i}`}>
                  <td className="font-mono">{c.courseCode || '—'}</td>
                  <td>{c.courseName || '—'}</td>
                  <td className="num">{num(c.creditUnits)}</td>
                  <td className="num">{c.isAbsent ? 'AB' : `${num(c.scoredMark)} / ${num(c.maxMark)}`}</td>
                  <td>{c.result || '—'}</td>
                </tr>
              ))}
            </tbody>
            {courses.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>Total</td>
                  <td className="num">{num(data.totalCreditUnits)}</td>
                  <td className="num">{num(data.totalScoredMarks)} / {num(data.totalMaxMarks)}</td>
                  <td></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <div className="idv-total"><span>GPA</span><strong>{gpa(data.gpa)}</strong></div>
      </section>
    </>
  )
}

function HallTicketView({ data }: { data: HallTicketVerifyResult }) {
  return (
    <>
      <Who name={data.studentName} photoBytes={data.photoBytes} />
      <Facts facts={[
        ['Student number', data.studentNumber],
        ['Programme', [data.programmeName, data.programCode ? `(${data.programCode})` : null].filter(Boolean).join(' ')],
        ['Semester', data.semesterName],
        ['Term', data.term],
        ['Batch', [data.batchCode, data.batchTime].filter(Boolean).join(' · ')],
        ['Nationality', data.nationality],
        ['Issue date', date(data.issueDate)],
      ]} />
    </>
  )
}
