import PublicVerify from '@/components/verify/PublicVerify'

// Public: graduate and HEC certificate QR codes. The static export builds only
// /verify-transcript/; any /verify-transcript/{uuid} is served by 404.html,
// which renders this same view (see PublicVerify).
export function generateStaticParams() { return [{ uuid: [] }] }

export default function VerifyGraduateTranscriptPage() {
  return <PublicVerify kind="graduate" />
}
