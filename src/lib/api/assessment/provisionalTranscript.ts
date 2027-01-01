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

// GET /print/search: eligible students by name or number, without the filters.
export interface ProvisionalTranscriptSearchParams {
  searchTerm: string
  page: number
  pageSize: number
}

export interface ProvisionalTranscriptSearchRow {
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  groupCode: string | null
  // Can be 4 (Existing Students), which /print rejects: print with
  // printRegistrationType instead.
  registrationType: number | null
  intakeGuid: string
  programGroupGuid: string
  printRegistrationType: number
}

export interface ProvisionalTranscriptSearchResult {
  items: ProvisionalTranscriptSearchRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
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
 * Searches eligible students by name (any part) or full student / registration number.
 */
export function searchProvisionalTranscriptStudents(
  params: ProvisionalTranscriptSearchParams,
): Promise<ProvisionalTranscriptSearchResult> {
  const { searchTerm, page, pageSize } = params
  if (MOCK_AUTH) {
    const q = searchTerm.toLowerCase()
    const items = MOCK_STUDENTS
      .filter(s => s.studentName?.toLowerCase().includes(q) || s.studentNumber === searchTerm)
      .map(s => ({
        studentGuid: s.studentGuid,
        studentNumber: s.studentNumber,
        studentName: s.studentName,
        groupCode: s.programCode,
        registrationType: s.registrationType,
        intakeGuid: 'mock-intake',
        programGroupGuid: 'mock-group',
        printRegistrationType: 1,
      }))
    return Promise.resolve({ items: items.slice((page - 1) * pageSize, page * pageSize), totalCount: items.length, pageNumber: page, pageSize })
  }

  const qs = new URLSearchParams({ searchTerm, page: String(page), pageSize: String(pageSize) })
  return apiGet<ProvisionalTranscriptSearchResult | null>(
    `/api/v1/assessment/provisional-transcript/print/search?${qs.toString()}`,
  ).then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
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
