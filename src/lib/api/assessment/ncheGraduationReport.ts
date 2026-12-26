import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// RPT-063 NCHE Graduation Report (erp-docs/pages/assessment/nche-graduation-report-page.md)
//   GET  /api/v1/assessment/reports/nche-graduation/preview  (assessment.nchegraduationreport.get)
//   POST /api/v1/assessment/reports/nche-graduation/export   (assessment.nchegraduationreport.export)

export interface NcheGraduationColumn {
  levelName: string
  gender: string
}

export interface NcheGraduationRow {
  clusterName: string
  counts: number[]
}

export interface NcheGraduationPreviewResponse {
  columns: NcheGraduationColumn[]
  rows: NcheGraduationRow[]
  totals: number[]
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_PREVIEW: NcheGraduationPreviewResponse = {
  columns: [
    { levelName: 'Bachelors', gender: 'M' },
    { levelName: 'Bachelors', gender: 'F' },
    { levelName: 'Diploma', gender: 'M' },
  ],
  rows: [
    { clusterName: 'Business, Administration, Management', counts: [11, 8, 0] },
    { clusterName: 'Information and Communication Technologies', counts: [55, 11, 11] },
  ],
  totals: [66, 19, 11],
}

export async function getNcheGraduationPreview(
  intakeGuids: string[],
): Promise<NcheGraduationPreviewResponse> {
  if (MOCK_AUTH) {
    return MOCK_PREVIEW
  }

  const params = new URLSearchParams()
  for (const guid of intakeGuids) {
    if (guid) params.append('intakeGuids', guid)
  }

  const res = await apiGet<NcheGraduationPreviewResponse | null>(
    `/api/v1/assessment/reports/nche-graduation/preview?${params.toString()}`,
  )
  return {
    columns: res?.columns ?? [],
    rows: res?.rows ?? [],
    totals: res?.totals ?? [],
  }
}

export async function exportNcheGraduationReport(
  intakeGuids: string[],
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return {
      job: mockQueueReportJob('assessment.nche-graduation', 'NCHE Graduation Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    }
  }

  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/nche-graduation/export',
    { intakeGuids },
  )

  return {
    job: normalizeReportJob({
      reportType: 'assessment.nche-graduation',
      reportName: 'NCHE Graduation Report',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
