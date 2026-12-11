'use client'
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useVerifyIdCard } from '@/hooks/student/useIdCards'
import { AuthError } from '@/lib/api/client'
import type { IdCardVerifyResult } from '@/lib/api/student/idCards'

// Public page an ID card's QR code opens (student-id-card-page.md, "QR Code
// Verify"). No login and no module layout, so no auth guard wraps it.
export default function IdCardVerifyPage() {
  return (
    <main className="idv">
      <img className="idv-logo" src="/isbat-university-logo.png" alt="ISBAT University" width={766} height={252} />
      <h1 className="idv-title">Student ID card</h1>
      <div className="idv-card" aria-live="polite">
        {/* useSearchParams needs a boundary in the static export. */}
        <Suspense fallback={<Loading />}><Verify /></Suspense>
      </div>
    </main>
  )
}

function Verify() {
  const token = useSearchParams().get('token')?.trim() ?? ''
  const { data, error, isLoading } = useVerifyIdCard(token)

  if (!token) return <Message badge="Not valid" text="Invalid QR code" />
  if (isLoading) return <Loading />
  if (data) return <CardDetails card={data} />

  // The card was checked and refused; anything else means it couldn't be checked.
  const refused = error instanceof AuthError && ['bad_request', 'failure', 'not_found'].includes(error.code)
  if (!refused) return <Message text="We couldn’t check this ID card. Please scan the QR code again." />
  const reason = error.message !== error.code ? error.message : 'This ID card is not valid.'
  return <Message badge={/expired/i.test(reason) ? 'Expired' : 'Not valid'} text={reason} />
}

function Loading() {
  return <div className="idv-msg"><i className="lni lni-spinner-arrow spin" aria-hidden="true"></i><p>Checking the ID card…</p></div>
}

function Message({ badge, text }: { badge?: string; text: string }) {
  return (
    <div className="idv-msg">
      {badge && <span className="badge badge-red idv-badge"><i className="lni lni-cross-circle" aria-hidden="true"></i> {badge}</span>}
      <p>{text}</p>
    </div>
  )
}

function CardDetails({ card }: { card: IdCardVerifyResult }) {
  const [photoFailed, setPhotoFailed] = useState(false)
  const facts: [string, string | null][] = [
    ['Student number', card.studentNumber],
    ['Programme', card.programmeName],
    ['Semester', card.semesterName],
    ['Batch', [card.batchCode, card.batchTime].filter(Boolean).join(' · ')],
    ['Nationality', card.nationality],
  ]
  return (
    <>
      <div className="idv-who">
        {card.photoUrl && !photoFailed
          ? <img className="idv-photo" src={card.photoUrl} alt={`Photo of ${card.studentName ?? 'the student'}`} onError={() => setPhotoFailed(true)} />
          : <div className="idv-photo idv-nophoto"><i className="lni lni-user" aria-hidden="true"></i><span>No photo</span></div>}
        <span className="badge badge-green idv-badge"><i className="lni lni-checkmark-circle" aria-hidden="true"></i> Valid</span>
        <h2 className="idv-name">{card.studentName || '—'}</h2>
      </div>
      <dl className="idv-facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}
      </dl>
    </>
  )
}
