import { apiGet, apiPostWithMessage } from '@/lib/api/client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '@/lib/api/finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// NCHE Programme Cluster Report (RPT-067) — erp-docs/pages/academic/nche-program-cluster-report-page.md.
//   GET  /api/v1/academic/reports/nche-program-cluster/preview  (academic.nchereport.get)
//   POST /api/v1/academic/reports/nche-program-cluster/export   (academic.nchereport.export)

// Ordered by the server: Ugandans first, then level name, then M before F.
// Only combinations with at least one student are sent.
export interface NcheProgramClusterColumn {
  nationality: string
  levelName: string
  gender: string
}

export interface NcheProgramClusterRow {
  clusterName: string
  counts: number[]   // same length and order as `columns`
}

export interface NcheProgramClusterPreview {
  columns: NcheProgramClusterColumn[]
  rows: NcheProgramClusterRow[]
}

const MOCK_PREVIEW: NcheProgramClusterPreview = {
  columns: [
    { nationality: 'Ugandans', levelName: 'Bachelors', gender: 'M' },
    { nationality: 'Ugandans', levelName: 'Bachelors', gender: 'F' },
    { nationality: 'Ugandans', levelName: 'Diploma', gender: 'F' },
    { nationality: 'Non-Ugandans', levelName: 'Diploma', gender: 'M' },
    { nationality: 'Non-Ugandans', levelName: 'Masters', gender: 'M' },
  ],
  rows: [
    { clusterName: 'Business, Administration, Management', counts: [12, 9, 4, 3, 0] },
    { clusterName: 'Information and Communication Technologies', counts: [48, 17, 0, 6, 2] },
  ],
}

// The whole report in one call, no paging.
export function getNcheProgramClusterPreview(intakeGuids: string[]): Promise<NcheProgramClusterPreview> {
  if (MOCK_AUTH) return new Promise(resolve => setTimeout(() => resolve(MOCK_PREVIEW), 400))
  const params = new URLSearchParams()
  intakeGuids.forEach(g => params.append('intakeGuids', g))
  return apiGet<NcheProgramClusterPreview | null>(`/api/v1/academic/reports/nche-program-cluster/preview?${params.toString()}`)
    .then(data => ({ columns: data?.columns ?? [], rows: data?.rows ?? [] }))
}

export function exportNcheProgramClusterReport(intakeGuids: string[]): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({
      job: mockQueueReportJob('NCHE_PROGRAM_CLUSTER', 'NCHE Programme Cluster Report'),
      message: 'Export started. You will be notified when it is ready to download.',
    })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/academic/reports/nche-program-cluster/export', { intakeGuids })
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
