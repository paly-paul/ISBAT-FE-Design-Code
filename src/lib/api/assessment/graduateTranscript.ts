import { apiGet, apiGetBlob, apiPost } from '@/lib/api/client'
import { appendGuidParam, isNonEmptyGuid } from './queryParams'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface HecDropdownItem {
  value: string
  label: string
}

// GET /academic/intakes/hec-graduation-dropdown — intakes from 20222 on,
// newest first. Label `description (intakeCode)` (hec-graduate-transcript-page.md).
export function getHecIntakesDropdown(): Promise<HecDropdownItem[]> {
  if (MOCK_AUTH) {
    return Promise.resolve([
      { value: 'hec-intk-20261', label: 'Spring 2026 (20261)' },
      { value: 'hec-intk-20253', label: 'Fall 2025 (20253)' },
      { value: 'hec-intk-20222', label: 'Summer 2022 (20222)' },
    ])
  }
  return apiGet<any[] | null>('/api/v1/academic/intakes/hec-graduation-dropdown').then(rows =>
    (rows ?? []).map(r => ({
      value: r.value ?? r.intakeGuid ?? r.guid,
      label: r.label ?? (r.description ? `${r.description} (${r.intakeCode})` : String(r.intakeCode ?? '')),
    })),
  )
}

// GET /academic/program-groups/hec-graduation-dropdown — HEC and HECHS only.
// Label `name (id)`.
export function getHecProgramsDropdown(): Promise<HecDropdownItem[]> {
  if (MOCK_AUTH) {
    return Promise.resolve([
      { value: 'pg-hec', label: 'Higher Education Certificate (HEC)' },
      { value: 'pg-hechs', label: 'Higher Education Certificate in Health Sciences (HECHS)' },
    ])
  }
  return apiGet<any[] | null>('/api/v1/academic/program-groups/hec-graduation-dropdown').then(rows =>
    (rows ?? []).map(r => ({
      value: r.value ?? r.guid ?? r.programGroupGuid,
      label: r.label ?? (r.name && r.id ? `${r.name} (${r.id})` : r.name ?? ''),
    })),
  )
}

// GET /academic/program-groups/dropdown — every program group (the general
// Graduate Transcript page). The HEC page uses getHecProgramsDropdown.
export function getProgramGroupsDropdown(): Promise<HecDropdownItem[]> {
  if (MOCK_AUTH) {
    return Promise.resolve([
      { value: 'pg-1', label: 'Bachelor of Information Technology' },
      { value: 'pg-2', label: 'Bachelor of Business Administration' },
      { value: 'pg-3', label: 'Higher Education Certificate' },
    ])
  }
  return apiGet<any[] | null>('/api/v1/academic/program-groups/dropdown').then(rows =>
    (rows ?? []).map(r => {
      const name = r.label ?? r.name ?? r.programGroupName ?? r.description ?? ''
      const code = r.code ?? r.groupCode ?? r.programGroupCode ?? r.id ?? ''
      return {
        value: r.value ?? r.guid ?? r.programGroupGuid ?? r.id,
        label: code && name && !name.includes(code) ? `${code} — ${name}` : name,
      }
    }),
  )
}

export interface GraduateTranscriptPendingRow {
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  programGuid: string | null
  programCode?: string | null
  programName: string | null
}

export interface PagedGraduateTranscriptPendingResult {
  items: GraduateTranscriptPendingRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export interface GraduateTranscriptGenerateRequest {
  academicIntakeGuid: string
  studentGuids: string[]
}

export interface GraduateTranscriptGenerateResponse {
  requested: number
  created: number
  refreshed: number
  transcriptGuids?: string[]
}

export async function getGraduateTranscriptPending(
  academicIntakeGuid: string,
  programGuid?: string,
  page = 1,
  pageSize = 10,
): Promise<PagedGraduateTranscriptPendingResult> {
  const safePage = Math.max(1, page)
  const safePageSize = Math.min(100, Math.max(1, pageSize))

  if (MOCK_AUTH) {
    const mock: GraduateTranscriptPendingRow[] = [
      { studentGuid: 'st-1', studentNumber: '012221001', studentName: 'Alice Smith', programGuid: programGuid || 'p-1', programName: 'BSc IT' },
      { studentGuid: 'st-2', studentNumber: '012221002', studentName: 'Bob Jones', programGuid: programGuid || 'p-1', programName: 'BSc IT' },
      { studentGuid: 'st-3', studentNumber: '012221003', studentName: 'Charlie Brown', programGuid: programGuid || 'p-1', programName: 'BSc IT' },
    ]
    const start = (safePage - 1) * safePageSize
    return {
      items: mock.slice(start, start + safePageSize),
      totalCount: mock.length,
      pageNumber: safePage,
      pageSize: safePageSize,
    }
  }

  const qs = new URLSearchParams({
    academicIntakeGuid: academicIntakeGuid || '',
    page: String(safePage),
    pageSize: String(safePageSize),
  })
  if (programGuid) qs.set('programGuid', programGuid)

  const res = await apiGet<PagedGraduateTranscriptPendingResult | GraduateTranscriptPendingRow[]>(
    `/api/v1/assessment/graduate-transcript/pending?${qs.toString()}`,
  )
  if (Array.isArray(res)) {
    return {
      items: res,
      totalCount: res.length,
      pageNumber: safePage,
      pageSize: safePageSize,
    }
  }
  const items = Array.isArray(res?.items) ? res.items : []
  return {
    items,
    totalCount: res?.totalCount ?? items.length,
    pageNumber: res?.pageNumber ?? safePage,
    pageSize: res?.pageSize ?? safePageSize,
  }
}

export async function getHecGraduateTranscriptPending(
  academicIntakeGuid: string,
  programGroupGuid?: string,
  page = 1,
  pageSize = 10,
): Promise<PagedGraduateTranscriptPendingResult> {
  const safePage = Math.max(1, page)
  const safePageSize = Math.min(100, Math.max(1, pageSize))

  if (MOCK_AUTH) {
    const mock: GraduateTranscriptPendingRow[] = [
      { studentGuid: 'hec-st-1', studentNumber: '012250738', studentName: 'JANE DOE SAMPLE', programGuid: 'p-hec-1', programName: 'Higher Education Certificate', programCode: 'HEC' },
    ]
    const start = (safePage - 1) * safePageSize
    return {
      items: mock.slice(start, start + safePageSize),
      totalCount: mock.length,
      pageNumber: safePage,
      pageSize: safePageSize,
    }
  }

  const qs = new URLSearchParams()
  qs.set('academicIntakeGuid', academicIntakeGuid || '')
  if (programGroupGuid) qs.set('programGroupGuid', programGroupGuid)

  const res = await apiGet<PagedGraduateTranscriptPendingResult | GraduateTranscriptPendingRow[]>(
    `/api/v1/assessment/graduate-transcript/hec/pending?${qs.toString()}`,
  )
  if (Array.isArray(res)) {
    const start = (safePage - 1) * safePageSize
    return {
      items: res.slice(start, start + safePageSize),
      totalCount: res.length,
      pageNumber: safePage,
      pageSize: safePageSize,
    }
  }
  const items = Array.isArray(res?.items) ? res.items : []
  return {
    items,
    totalCount: res?.totalCount ?? items.length,
    pageNumber: res?.pageNumber ?? safePage,
    pageSize: res?.pageSize ?? safePageSize,
  }
}

export function generateGraduateTranscripts(req: GraduateTranscriptGenerateRequest) {
  if (MOCK_AUTH) {
    return new Promise<GraduateTranscriptGenerateResponse>(resolve => {
      setTimeout(() => {
        resolve({
          requested: req.studentGuids.length,
          created: req.studentGuids.length - 1,
          refreshed: 1,
          transcriptGuids: ['tg-1'],
        })
      }, 1000)
    })
  }
  return apiPost<GraduateTranscriptGenerateResponse>(`/api/v1/assessment/graduate-transcript/generate`, req)
}

export interface GraduateTranscriptCollectionRow {
  transcriptGuid: string
  studentGuid: string | null
  studentNumber: string | null
  studentName: string | null
  programCode?: string | null
  programName: string | null
  collectionDate: string | null
  collectedByName: string | null
  phone: string | null
}

export interface GraduateTranscriptCollectionListParams {
  searchTerm?: string
  programGuid?: string
  collected?: boolean
  examMonth?: number
  examYear?: number
  page?: number
  pageSize?: number // 1–100
}

export interface PagedGraduateTranscriptCollectionResult {
  items: GraduateTranscriptCollectionRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

const MOCK_COLLECTION_ROWS: GraduateTranscriptCollectionRow[] = [
  { transcriptGuid: 'tg-1', studentGuid: 'sg-1', studentNumber: '012221999', studentName: 'JANE DOE SAMPLE', programName: 'BSc IT', collectionDate: null, collectedByName: null, phone: null },
  { transcriptGuid: 'tg-2', studentGuid: 'sg-2', studentNumber: '012222000', studentName: 'JOHN SMITH', programName: 'BSc CS', collectionDate: '2026-10-01T10:00:00Z', collectedByName: 'SELF', phone: null },
]

export function getGraduateTranscriptCollectionList(
  params?: GraduateTranscriptCollectionListParams,
): Promise<PagedGraduateTranscriptCollectionResult> {
  const page = Math.max(1, params?.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 10))
  const searchTerm = params?.searchTerm?.trim().slice(0, 100) ?? ''

  if (MOCK_AUTH) {
    const q = searchTerm.toLowerCase()
    const filtered = MOCK_COLLECTION_ROWS
      .filter(row => {
        if (params?.collected !== undefined && Boolean(row.collectionDate) !== params.collected) return false
        if (q && row.studentNumber !== searchTerm && !row.studentName?.toLowerCase().includes(q)) return false
        return true
      })
      .sort((a, b) => (a.studentName ?? '').localeCompare(b.studentName ?? '', undefined, { sensitivity: 'base' }))
    const start = (page - 1) * pageSize
    return Promise.resolve({
      items: filtered.slice(start, start + pageSize),
      totalCount: filtered.length,
      pageNumber: page,
      pageSize,
    })
  }

  const qs = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (searchTerm) qs.set('searchTerm', searchTerm)
  appendGuidParam(qs, 'programGuid', params?.programGuid)
  if (params?.collected !== undefined) qs.set('collected', String(params.collected))
  if (params?.examMonth != null) qs.set('examMonth', String(params.examMonth))
  if (params?.examYear != null) qs.set('examYear', String(params.examYear))

  return apiGet<PagedGraduateTranscriptCollectionResult | null>(
    `/api/v1/assessment/graduate-transcript/collection/list?${qs.toString()}`,
  ).then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}

export const COLLECTION_SEARCH_MIN_CHARS = 3
export const COLLECTION_SEARCH_MAX_CHARS = 100

export function validateCollectionSearchTerm(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed.length < COLLECTION_SEARCH_MIN_CHARS) {
    return 'Enter at least 3 characters to search.'
  }
  if (trimmed.length > COLLECTION_SEARCH_MAX_CHARS) {
    return 'The search text cannot be longer than 100 characters.'
  }
  return null
}

export function searchGraduateTranscriptCollection(searchTerm: string) {
  const err = validateCollectionSearchTerm(searchTerm ?? '')
  if (err) return Promise.reject(new Error(err))

  const trimmedTerm = searchTerm.trim()

  if (MOCK_AUTH) {
    return Promise.resolve(
      MOCK_COLLECTION_ROWS.filter(
        x => x.studentNumber?.includes(trimmedTerm) || x.studentName?.toLowerCase().includes(trimmedTerm.toLowerCase()),
      ),
    )
  }

  const qs = new URLSearchParams()
  qs.set('searchTerm', trimmedTerm)
  return apiGet<GraduateTranscriptCollectionRow[]>(`/api/v1/assessment/graduate-transcript/collection/search?${qs.toString()}`)
}

function fetchTranscriptBlob(
  transcriptGuid: string,
  suffix: 'pdf' | 'print-pdf',
  mockFilename: (cleanGuid: string) => string,
  mockLabel: string,
): Promise<{ blob: Blob; filename: string | null }> {
  const cleanGuid = transcriptGuid.trim()
  if (!isNonEmptyGuid(cleanGuid)) {
    return Promise.reject(new Error('Transcript is required.'))
  }
  if (MOCK_AUTH) {
    return Promise.resolve({
      blob: new Blob([`%PDF-1.4 ${mockLabel}`], { type: 'application/pdf' }),
      filename: mockFilename(cleanGuid),
    })
  }
  return apiGetBlob(`/api/v1/assessment/graduate-transcript/${encodeURIComponent(cleanGuid)}/${suffix}`)
}

// GET /graduate-transcript/{transcriptGuid}/pdf — the single-page certificate
// with the QR and console number baked in.
export function getGraduateTranscriptPdf(transcriptGuid: string): Promise<{ blob: Blob; filename: string | null }> {
  return fetchTranscriptBlob(
    transcriptGuid,
    'pdf',
    cleanGuid => `Graduate_Transcript_${cleanGuid}.pdf`,
    'mock graduate transcript',
  )
}

export interface RecordCollectionRequest {
  transcriptGuid: string
  collectedByName: string
  phone: string | null
}

export function recordGraduateTranscriptCollection(req: RecordCollectionRequest) {
  if (MOCK_AUTH) {
    return Promise.resolve(true)
  }
  return apiPost<boolean>(`/api/v1/assessment/graduate-transcript/${req.transcriptGuid}/collection`, {
    collectedByName: req.collectedByName,
    phone: req.phone
  })
}

// ── Graduate Transcript Print (/assessment/graduate-transcript/print) ────────
export interface GraduateTranscriptPrintRow {
  transcriptGuid: string
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  registrationType: number | null
}

export interface GraduateTranscriptPrintParams {
  academicIntakeGuid: string
  programGroupGuid: string
  registrationType: number
}

const MOCK_PRINT_ROWS: GraduateTranscriptPrintRow[] = [
  { transcriptGuid: '3171ea92-a6ca-4720-8423-d7145aa473f2', studentGuid: 'be4f16ec-bafe-4dd5-a8a8-4e90e03f3e65', studentNumber: '012221279', studentName: 'JANE DOE SAMPLE', registrationType: 1 },
  { transcriptGuid: '4171ea92-a6ca-4720-8423-d7145aa473f3', studentGuid: 'ce4f16ec-bafe-4dd5-a8a8-4e90e03f3e66', studentNumber: '012221280', studentName: 'JOHN PAUL SAMPLE', registrationType: 1 },
  { transcriptGuid: '5171ea92-a6ca-4720-8423-d7145aa473f4', studentGuid: 'de4f16ec-bafe-4dd5-a8a8-4e90e03f3e67', studentNumber: '012221281', studentName: 'MARY ANNE SAMPLE', registrationType: 2 },
  { transcriptGuid: '6171ea92-a6ca-4720-8423-d7145aa473f5', studentGuid: 'ee4f16ec-bafe-4dd5-a8a8-4e90e03f3e68', studentNumber: '012221282', studentName: 'PETER MARK SAMPLE', registrationType: 3 },
]

function buildPrintFilterParams(params: GraduateTranscriptPrintParams): URLSearchParams {
  if (!isNonEmptyGuid(params.academicIntakeGuid)) {
    throw new Error('Academic session is required.')
  }
  if (!isNonEmptyGuid(params.programGroupGuid)) {
    throw new Error('Programme is required.')
  }
  if (!Number.isInteger(params.registrationType) || params.registrationType < 1 || params.registrationType > 3) {
    throw new Error('Registration type is invalid.')
  }
  return new URLSearchParams({
    academicIntakeGuid: params.academicIntakeGuid.trim(),
    programGroupGuid: params.programGroupGuid.trim(),
    registrationType: String(params.registrationType),
  })
}

/**
 * GET /api/v1/assessment/graduate-transcript/print/list
 * Lists graduates with a generated transcript matching the intake's exam month/year,
 * programme group, and printable registration type (1–3).
 */
export function getGraduateTranscriptPrintList(
  params: GraduateTranscriptPrintParams,
): Promise<GraduateTranscriptPrintRow[]> {
  let qs: URLSearchParams
  try {
    qs = buildPrintFilterParams(params)
  } catch (err) {
    return Promise.reject(err)
  }

  if (MOCK_AUTH) {
    return Promise.resolve(
      MOCK_PRINT_ROWS.filter(row => row.registrationType === params.registrationType),
    )
  }

  return apiGet<GraduateTranscriptPrintRow[] | null>(
    `/api/v1/assessment/graduate-transcript/print/list?${qs.toString()}`,
  ).then(rows => (Array.isArray(rows) ? rows : []))
}

/**
 * GET /api/v1/assessment/graduate-transcript/{transcriptGuid}/print-pdf
 * Downloads the full graduate transcript (statement of marks where applicable + certificate).
 */
export function getGraduateTranscriptPrintPdf(
  transcriptGuid: string,
): Promise<{ blob: Blob; filename: string | null }> {
  return fetchTranscriptBlob(
    transcriptGuid,
    'print-pdf',
    cleanGuid => `graduate-transcript-full_${cleanGuid.replace(/-/g, '')}.pdf`,
    'mock full graduate transcript',
  )
}

/**
 * GET /api/v1/assessment/graduate-transcript/print/all/pdf
 * Downloads one merged PDF containing the full graduate transcript of every student in the grid.
 */
export function getGraduateTranscriptPrintAllPdf(
  params: GraduateTranscriptPrintParams,
): Promise<{ blob: Blob; filename: string | null }> {
  let qs: URLSearchParams
  try {
    qs = buildPrintFilterParams(params)
  } catch (err) {
    return Promise.reject(err)
  }

  if (MOCK_AUTH) {
    return Promise.resolve({
      blob: new Blob(['%PDF-1.4 mock merged graduate transcripts'], { type: 'application/pdf' }),
      filename: `graduate-transcripts_${params.registrationType}.pdf`,
    })
  }
  return apiGetBlob(`/api/v1/assessment/graduate-transcript/print/all/pdf?${qs.toString()}`)
}

// ── Graduate Transcript Print Search ───────────────────────────────────────
export const PRINT_SEARCH_MIN_CHARS = 3
export const PRINT_SEARCH_MAX_CHARS = 100
export const PRINT_SEARCH_PAGE_SIZE = 10

export interface GraduateTranscriptPrintSearchRow {
  isGenerated: boolean
  transcriptGuid: string | null
  studentGuid: string
  studentNumber: string | null
  studentName: string | null
  programName: string | null
  examMonth: number | null
  examYear: number | null
  academicIntakeGuid: string | null
}

export interface GraduateTranscriptPrintSearchParams {
  searchTerm: string
  page?: number
  pageSize?: number
}

export interface PagedGraduateTranscriptPrintSearchResult {
  items: GraduateTranscriptPrintSearchRow[]
  totalCount: number
  pageNumber: number
  pageSize: number
}

export function validatePrintSearchTerm(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed.length < PRINT_SEARCH_MIN_CHARS || trimmed.length > PRINT_SEARCH_MAX_CHARS) {
    return `Search term must be ${PRINT_SEARCH_MIN_CHARS} to ${PRINT_SEARCH_MAX_CHARS} characters.`
  }
  return null
}

const MOCK_PRINT_SEARCH_ROWS: GraduateTranscriptPrintSearchRow[] = [
  {
    isGenerated: true,
    transcriptGuid: '3171ea92-a6ca-4720-8423-d7145aa473f2',
    studentGuid: 'be4f16ec-bafe-4dd5-a8a8-4e90e03f3e65',
    studentNumber: '012221279',
    studentName: 'JOHN ALPHA SAMPLE',
    programName: 'Master of Business Administration',
    examMonth: 6,
    examYear: 2026,
    academicIntakeGuid: null,
  },
  {
    isGenerated: false,
    transcriptGuid: null,
    studentGuid: 'ce4f16ec-bafe-4dd5-a8a8-4e90e03f3e66',
    studentNumber: '011221280',
    studentName: 'JOHN BETA SAMPLE',
    programName: 'Bachelor of Science in Information Technology',
    examMonth: 12,
    examYear: 2025,
    academicIntakeGuid: 'aa7e36a0-9c81-4d1a-949f-83d3fb718c0c',
  },
]

/**
 * GET /api/v1/assessment/graduate-transcript/print/search
 * Searches graduating students by partial name or exact student/registration number.
 */
export function searchGraduateTranscriptPrint(
  params: GraduateTranscriptPrintSearchParams,
): Promise<PagedGraduateTranscriptPrintSearchResult> {
  const err = validatePrintSearchTerm(params.searchTerm ?? '')
  if (err) return Promise.reject(new Error(err))

  const trimmedTerm = params.searchTerm.trim()
  const page = Math.max(1, Math.trunc(params.page ?? 1))
  const pageSize = Math.min(100, Math.max(1, Math.trunc(params.pageSize ?? PRINT_SEARCH_PAGE_SIZE)))

  if (MOCK_AUTH) {
    const q = trimmedTerm.toLowerCase()
    const filtered = MOCK_PRINT_SEARCH_ROWS.filter(
      r => r.studentNumber === trimmedTerm || (r.studentName ?? '').toLowerCase().includes(q),
    )
    const start = (page - 1) * pageSize
    return Promise.resolve({
      items: filtered.slice(start, start + pageSize),
      totalCount: filtered.length,
      pageNumber: page,
      pageSize,
    })
  }

  const qs = new URLSearchParams({
    searchTerm: trimmedTerm,
    page: String(page),
    pageSize: String(pageSize),
  })
  return apiGet<PagedGraduateTranscriptPrintSearchResult | null>(
    `/api/v1/assessment/graduate-transcript/print/search?${qs.toString()}`,
  ).then(data => data ?? { items: [], totalCount: 0, pageNumber: page, pageSize })
}
