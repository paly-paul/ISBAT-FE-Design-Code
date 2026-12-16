import PublicVerify from '@/components/verify/PublicVerify'

// Public: graduate certificate QR codes printed by the previous system (?INTSTUDENT=…).
export default function LegacyGraduateTranscriptPage() {
  return <PublicVerify kind="legacy-graduate" />
}
