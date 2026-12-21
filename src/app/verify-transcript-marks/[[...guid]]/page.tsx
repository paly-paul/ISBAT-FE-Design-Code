import PublicVerify from '@/components/verify/PublicVerify'

// Public: semester transcript QR codes (see verify-transcript for the static build note).
export function generateStaticParams() { return [{ guid: [] }] }

export default function VerifyTranscriptMarksPage() {
  return <PublicVerify kind="transcript" />
}
