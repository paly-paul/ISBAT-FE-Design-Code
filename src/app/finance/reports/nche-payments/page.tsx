'use client'
import { RegulatoryPaymentReport } from '@/components/finance/RegulatoryPaymentReport'

// NCHE Payment Report (RPT-050) — erp-docs/pages/finance/nche-payment-report-page.md.
export default function NchePaymentReportPage() {
  return <RegulatoryPaymentReport kind="nche" />
}
