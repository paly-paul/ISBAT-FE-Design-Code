import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// RPT-062 NCHE Cohort Report (erp-docs/pages/assessment/nche-cohort-report-page.md)
//   GET  /api/v1/assessment/reports/nche-cohort/preview  (assessment.nchecohortreport.get)
//   POST /api/v1/assessment/reports/nche-cohort/export   (assessment.nchecohortreport.export)

export interface NcheCohortRow {
  title: string
  threeYearMale: number
  threeYearFemale: number
  fourYearMale: number
  fourYearFemale: number
}

export interface NcheCohortPreviewResponse {
  rows: NcheCohortRow[]
}

type RawExportResp = Parameters<typeof normalizeReportJob>[0]

const MOCK_PREVIEW: NcheCohortPreviewResponse = {
  rows: [
    { title: 'Enrolment in 20212', threeYearMale: 0, threeYearFemale: 0, fourYearMale: 18, fourYearFemale: 9 },
    { title: 'Enrolment in 20222', threeYearMale: 92, threeYearFemale: 44, fourYearMale: 0, fourYearFemale: 0 },
    { title: 'Completed on time - 20251', threeYearMale: 74, threeYearFemale: 38, fourYearMale: 14, fourYearFemale: 7 },
  ],
}

export async function getNcheCohortPreview(
  intakeGuids: string[],
): Promise<NcheCohortPreviewResponse> {
  if (MOCK_AUTH) {
    return MOCK_PREVIEW
  }

  const params = new URLSearchParams()
  for (const guid of intakeGuids) {
    if (guid) params.append('intakeGuids', guid)
  }

  const res = await apiGet<NcheCohortPreviewResponse | null>(
    `/api/v1/assessment/reports/nche-cohort/preview?${params.toString()}`,
  )
  return {
    rows: res?.rows ?? [],
  }
}

export async function exportNcheCohortReport(
  intakeGuids: string[],
): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return {
      job: mockQueueReportJob('assessment.nche-cohort', 'Cohort Enrolment and Completion'),
      message: 'Export started. You will be notified when it is ready to download.',
    }
  }

  const { data, message } = await apiPostWithMessage<RawExportResp | null>(
    '/api/v1/assessment/reports/nche-cohort/export',
    { intakeGuids },
  )

  return {
    job: normalizeReportJob({
      reportType: 'assessment.nche-cohort',
      reportName: 'Cohort Enrolment and Completion',
      ...(data ?? {}),
      reportJobGuid: data?.reportJobGuid ?? '',
    }),
    message,
  }
}
