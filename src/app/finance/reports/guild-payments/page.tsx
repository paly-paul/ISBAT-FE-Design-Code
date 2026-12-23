'use client'
import { RegulatoryPaymentReport } from '@/components/finance/RegulatoryPaymentReport'

// Guild Payment Report (RPT-049) — erp-docs/pages/finance/guild-payment-report-page.md.
export default function GuildPaymentReportPage() {
  return <RegulatoryPaymentReport kind="guild" />
}
