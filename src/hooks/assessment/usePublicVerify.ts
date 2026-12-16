import { useQuery } from '@tanstack/react-query'
import {
  legacyGraduateTranscript,
  legacyHecGraduateTranscript,
  legacyTranscript,
  scanTranscriptPrintQr,
  verifyGraduateTranscript,
  verifyHallTicket,
  GraduateTranscriptVerifyResult,
  HallTicketVerifyResult,
  SemesterTranscriptVerifyResult,
} from '@/lib/api/assessment/publicVerify'

// The public pages a printed QR code opens. The legacy-* kinds are the old
// system's page names, kept working for QR codes it printed.
export type VerifyKind = 'graduate' | 'transcript' | 'hallticket' | 'legacy-graduate' | 'legacy-hec' | 'legacy-transcript'

export type VerifyResult =
  | { view: 'graduate'; data: GraduateTranscriptVerifyResult }
  | { view: 'transcript'; data: SemesterTranscriptVerifyResult }
  | { view: 'hallticket'; data: HallTicketVerifyResult }

async function fetchVerify(kind: VerifyKind, id: string): Promise<VerifyResult> {
  switch (kind) {
    case 'graduate': return { view: 'graduate', data: await verifyGraduateTranscript(id) }
    case 'legacy-graduate': return { view: 'graduate', data: await legacyGraduateTranscript(id) }
    case 'legacy-hec': return { view: 'graduate', data: await legacyHecGraduateTranscript(id) }
    case 'transcript': return { view: 'transcript', data: await scanTranscriptPrintQr(id) }
    case 'legacy-transcript': return { view: 'transcript', data: await legacyTranscript(id) }
    case 'hallticket': return { view: 'hallticket', data: await verifyHallTicket(id) }
  }
}

export function usePublicVerify(kind: VerifyKind, id: string) {
  return useQuery({
    queryKey: ['public-verify', kind, id],
    queryFn: () => fetchVerify(kind, id),
    enabled: !!id,
  })
}
