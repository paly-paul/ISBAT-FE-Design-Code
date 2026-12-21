import { apiGet, apiPostWithMessage } from '../client'
import { mockQueueReportJob, normalizeReportJob, type ReportJob } from '../finance/discountReport'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Course Unit Repetition Matrix (erp-docs/pages/academic/course-unit-repetition-matrix-page.md).
// Docs: academic-service/academic/reports/get-course-unit-repetition-matrix-report-preview.md
// and post-course-unit-repetition-matrix-report-export.md. No filters; the
// whole matrix in one call.

export interface RepetitionMatrixRow {
  tagCode: string
  tagName: string
  programLevelName: string
  unitCodes: string[]   // [] for a tag with no units
}

export interface RepetitionMatrixPreview {
  maxUnitCount: number  // 0 when there are no tags
  rows: RepetitionMatrixRow[]
}

const MOCK_PREVIEW: RepetitionMatrixPreview = {
  maxUnitCount: 3,
  rows: [
    { tagCode: 'AI-CS/IT', tagName: 'Artificial Intelligence', programLevelName: 'Bachelors', unitCodes: ['BCS2116', 'BIT2223', 'CSE2221'] },
    { tagCode: 'BCA', tagName: 'Basic Computer Applications', programLevelName: 'Bachelors 4 Years', unitCodes: ['BLT1105', 'BMI1104'] },
    { tagCode: 'MOBIL-CSIT', tagName: 'Mobile Application Development Using Android Technology', programLevelName: 'Bachelors', unitCodes: [] },
  ],
}

// GET /academic/reports/course-unit-repetition-matrix/preview (no params)
export function getRepetitionMatrixPreview(): Promise<RepetitionMatrixPreview> {
  if (MOCK_AUTH) return new Promise(resolve => setTimeout(() => resolve(MOCK_PREVIEW), 400))
  return apiGet<RepetitionMatrixPreview>('/api/v1/academic/reports/course-unit-repetition-matrix/preview')
}

// POST /academic/reports/course-unit-repetition-matrix/export (202), no body.
export function exportRepetitionMatrixReport(): Promise<{ job: ReportJob; message: string | null }> {
  if (MOCK_AUTH) {
    return Promise.resolve({ job: mockQueueReportJob('COURSE_UNIT_REPETITION_MATRIX', 'Course Unit Repetition Matrix'), message: 'Export started. You will be notified when it is ready to download.' })
  }
  return apiPostWithMessage<Parameters<typeof normalizeReportJob>[0]>('/api/v1/academic/reports/course-unit-repetition-matrix/export', undefined)
    .then(({ data, message }) => ({ job: normalizeReportJob(data), message }))
}
