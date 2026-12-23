import { apiGet, apiPostBlob } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// Provisional Transcript Print (erp-docs/pages/assessment/provisional-transcript-print-page.md).
// Docs: assessment-attendance-service/assessment/provisional-transcript/
//   get-students.md
//   post-print.md

export interface ProvisionalTranscriptParams {
  intakeGuid: string
  programGroupGuid: string
  registrationType: number
}

export interface ProvisionalTranscriptStudentRow {
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  programCode: string | null
  registrationType: number | null
}

export interface ProvisionalTranscriptPrintInput extends ProvisionalTranscriptParams {
  studentGuids?: string[]
}

const MOCK_STUDENTS: ProvisionalTranscriptStudentRow[] = [
  {
    studentGuid: 'mock-pt-stu-1',
    studentNumber: '012221279',
    studentName: 'JANE DOE SAMPLE',
    programCode: 'BBAIB',
    registrationType: 1,
  },
  {
    studentGuid: 'mock-pt-stu-2',
    studentNumber: '012221280',
    studentName: 'JOHN OKELLO',
    programCode: 'BBAIB',
    registrationType: 4,
  },
]

/**
 * Fetches eligible students for a Provisional Pass Certificate for the given filters.
 */
export function getProvisionalTranscriptStudents(
  params: ProvisionalTranscriptParams,
): Promise<ProvisionalTranscriptStudentRow[]> {
  if (MOCK_AUTH) {
    return Promise.resolve(MOCK_STUDENTS)
  }

  const qs = new URLSearchParams({
    intakeGuid: params.intakeGuid,
    programGroupGuid: params.programGroupGuid,
    registrationType: String(params.registrationType),
  })

  return apiGet<ProvisionalTranscriptStudentRow[] | null>(
    `/api/v1/assessment/provisional-transcript/students?${qs.toString()}`,
  ).then(data => data ?? [])
}

/**
 * Prints Provisional Pass Certificate(s) as a single PDF.
 * Omit studentGuids for Print All (empty array is rejected by backend validation).
 */
export function printProvisionalTranscripts(
  input: ProvisionalTranscriptPrintInput,
): Promise<{ blob: Blob; filename: string | null }> {
  if (MOCK_AUTH) {
    const content = `%PDF-1.4\n% Mock provisional certificate (${input.studentGuids?.length ? 'single' : 'all'})\n`
    return Promise.resolve({
      blob: new Blob([content], { type: 'application/pdf' }),
      filename: 'provisional-certificates.pdf',
    })
  }

  const body: Record<string, unknown> = {
    intakeGuid: input.intakeGuid,
    programGroupGuid: input.programGroupGuid,
    registrationType: input.registrationType,
  }
  if (input.studentGuids?.length) {
    body.studentGuids = input.studentGuids
  }

  return apiPostBlob('/api/v1/assessment/provisional-transcript/print', body)
}
