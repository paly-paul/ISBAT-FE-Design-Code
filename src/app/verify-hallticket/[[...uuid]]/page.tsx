import PublicVerify from '@/components/verify/PublicVerify'

// Public: hall ticket QR codes (see verify-transcript for the static build note).
export function generateStaticParams() { return [{ uuid: [] }] }

export default function VerifyHallTicketPage() {
  return <PublicVerify kind="hallticket" />
}
