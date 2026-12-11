'use client'
import { useState } from 'react'
import { getIdCardQrImageUrl, useScanIdCardQr } from '@/hooks/student/useIdCards'
import { formatDate } from '@/lib/date'

// The QR image, or `fallback` when the API can't supply one. Key both
// components here by studentGuid so nothing carries over between students.
export function IdCardQrImage({ studentGuid, fallback }: { studentGuid: string; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <>{fallback}</>
  return <img src={getIdCardQrImageUrl(studentGuid)} alt="ID card QR code" onError={() => setFailed(true)} />
}

const CARD_STATUS: Record<number, string> = { 0: 'Active', 1: 'Expired', 2: 'Revoked' }

// Looks up what scanning this student's card returns.
export function IdCardQrScan({ studentGuid }: { studentGuid: string }) {
  const scan = useScanIdCardQr()
  const result = scan.data
  // cardStatus defaults to 0 (Active), so it only counts with a card behind it.
  const status = !result ? '' : result.hasActiveCard
    ? 'Active'
    : result.cardStatus ? CARD_STATUS[result.cardStatus] ?? 'Not active' : 'No active card'

  return (
    <>
      <div>
        <button type="button" className="btn btn-neu btn-sm" onClick={() => scan.mutate(studentGuid)} disabled={scan.isPending}>
          <i className="lni lni-checkmark-circle" aria-hidden="true"></i> {scan.isPending ? 'Verifying…' : 'Verify QR'}
        </button>
      </div>
      {scan.isError && <div className="sp-qr-note" role="alert" style={{ color: 'var(--red)' }}>{scan.error.message || 'Could not verify the QR code.'}</div>}
      {scan.isSuccess && !result && <div className="sp-qr-note">The scan returned no details.</div>}
      {result && (
        <dl className="mp-traits sp-qr-facts" aria-label="QR scan result">
          <div className="mp-trait"><dt>Scan Result</dt><dd style={{ color: result.hasActiveCard ? 'var(--green)' : 'var(--red)' }}>{status}</dd></div>
          <div className="mp-trait"><dt>Student</dt><dd title={result.studentName || undefined}>{result.studentName || '—'}</dd></div>
          <div className="mp-trait"><dt>Reg. No.</dt><dd className="font-mono" title={result.studentRegNo || undefined}>{result.studentRegNo || '—'}</dd></div>
          <div className="mp-trait"><dt>Card Expiry</dt><dd>{formatDate(result.cardExpiryDate)}</dd></div>
        </dl>
      )}
    </>
  )
}
