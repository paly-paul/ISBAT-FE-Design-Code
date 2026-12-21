import PublicVerify from '@/components/verify/PublicVerify'

// Public: semester transcript QR codes printed by the previous system (?INTTRANSCRIPT=…).
export default function LegacyTranscriptPage() {
  return <PublicVerify kind="legacy-transcript" />
}
