import { apiGet, apiPostForm, apiPostFormWithMessage, apiGetBlob } from '../client'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface UeMarkImportUnit {
  courseUnitGuid: string
  courseUnitCode: string
  courseUnitName: string
  unitType?: number | null
}

export interface UeMarkImportExam {
  universityExamGuid: string
  layout: number
  maxMarks: {
    sectionAMax: number | null
    sectionBMax: number | null
    sectionCMax: number | null
    recordMax: number | null
    codingMax: number | null
    outputMax: number | null
    vivaMax: number | null
    synopsisMax: number | null
    reviewMax: number | null
    methodologyMax: number | null
    analysisMax: number | null
  }
  // The exam rule's total maximum — the "Maximum Marks" header (2026-10-12).
  examRuleTotalMark: number
  isVerified: boolean
}

export interface UeMarkImportTemplateResponse {
  url?: string
  expiresAtUtc?: string
  blob?: Blob
  filename?: string | null
}

export interface UeMarkImportPreviewItem {
  slNo: string
  matchingCode: string
  studentGuid: string
  regNo: string
  studentName: string
  sectionAMark: number | null
  sectionBMark: number | null
  sectionCMark: number | null
  recordMark: number | null
  codingMark: number | null
  outputMark: number | null
  vivaMark: number | null
  synopsisMark: number | null
  reviewMark: number | null
  methodologyMark: number | null
  analysisMark: number | null
}

export interface UeMarkImportFileParams {
  file: File
  sheetName?: string
  universityExamGuid: string
}

export interface UeMarkImportResult {
  success: boolean
  message: string
}

const mockUnits: UeMarkImportUnit[] = [
  { courseUnitGuid: 'dse1101-guid', courseUnitCode: 'DSE1101', courseUnitName: 'Office Automation', unitType: 1 },
  { courseUnitGuid: 'dse1102-guid', courseUnitCode: 'DSE1102', courseUnitName: 'Programming in C', unitType: 3 }
]

const mockExam: UeMarkImportExam = {
  universityExamGuid: 'mock-exam-guid',
  layout: 0, // Theory layout
  maxMarks: {
    sectionAMax: 20, sectionBMax: 50, sectionCMax: 30,
    recordMax: null, codingMax: null, outputMax: null, vivaMax: null,
    synopsisMax: null, reviewMax: null, methodologyMax: null, analysisMax: null
  },
  examRuleTotalMark: 100,
  isVerified: false
}

const mockPracticalExam: UeMarkImportExam = {
  universityExamGuid: 'mock-practical-exam-guid',
  layout: 1, // Practical layout
  maxMarks: {
    sectionAMax: null, sectionBMax: null, sectionCMax: null,
    recordMax: 10, codingMax: 30, outputMax: 10, vivaMax: 20,
    synopsisMax: null, reviewMax: null, methodologyMax: null, analysisMax: null
  },
  examRuleTotalMark: 70,
  isVerified: false
}

const mockPreview: UeMarkImportPreviewItem[] = [
  {
    slNo: '1', matchingCode: '32444493', studentGuid: 'std-1', regNo: '022240764', studentName: 'Turyasingura Joab',
    sectionAMark: 15, sectionBMark: 50, sectionCMark: 18,
    recordMark: null, codingMark: null, outputMark: null, vivaMark: null,
    synopsisMark: null, reviewMark: null, methodologyMark: null, analysisMark: null
  }
]

export interface ScheduledUeMarkImportUnitDto {
  courseUnitGuid: string
  unitCode: string
  unitName: string
  programGuid: string
  programName: string
  semesterGuid: string
  semesterName: string
  theoryExamGuid: string | null
  practicalExamGuid: string | null
}

export function getUeMarkImportScheduledUnits(intakeGuid: string): Promise<ScheduledUeMarkImportUnitDto[]> {
  if (!intakeGuid) return Promise.resolve([])
  const params = new URLSearchParams({ intakeGuid })
  return apiGet<ScheduledUeMarkImportUnitDto[] | null>(`/api/v1/assessment/ue-mark-import/scheduled-units?${params.toString()}`)
    .then(data => data ?? [])
}

export function getUeMarkImportUnits(programGuid: string, semesterGuid: string): Promise<UeMarkImportUnit[]> {
  if (MOCK_AUTH) return Promise.resolve(mockUnits)
  const params = new URLSearchParams({
    programGuid: programGuid?.toUpperCase() || '',
    semesterGuid: semesterGuid?.toUpperCase() || ''
  })
  return apiGet<any>(`/api/v1/assessment/ue-mark-import/units?${params.toString()}`)
    .then(data => {
      const list = Array.isArray(data) ? data : (data?.data ?? [])
      return list.map((item: any) => ({
        courseUnitGuid: item?.courseUnitGuid ?? item?.CourseUnitGuid ?? '',
        courseUnitCode: item?.courseUnitCode ?? item?.CourseUnitCode ?? '',
        courseUnitName: item?.courseUnitName ?? item?.CourseUnitName ?? '',
        unitType: item?.unitType ?? item?.UnitType ?? null,
      }))
    })
}

export function getUeMarkImportExam(
  programGuid: string,
  semesterGuid: string,
  courseUnitGuid: string,
  intakeGuid: string,
  ueType: number
): Promise<UeMarkImportExam> {
  if (MOCK_AUTH) return Promise.resolve(ueType === 1 ? mockPracticalExam : mockExam)
  const params = new URLSearchParams({
    programGuid: programGuid?.toUpperCase() || '',
    semesterGuid: semesterGuid?.toUpperCase() || '',
    courseUnitGuid: courseUnitGuid?.toUpperCase() || '',
    intakeGuid: intakeGuid?.toUpperCase() || '',
    ueType: String(ueType),
  })
  return apiGet<UeMarkImportExam>(`/api/v1/assessment/ue-mark-import/exam?${params.toString()}`)
    .then(data => ({
      ...data,
      maxMarks: data?.maxMarks ?? ({} as UeMarkImportExam['maxMarks']),
      examRuleTotalMark: data?.examRuleTotalMark ?? 0,
    }))
}

export async function getUeMarkImportTemplate(universityExamGuid: string): Promise<UeMarkImportTemplateResponse> {
  if (MOCK_AUTH) return { url: 'https://example.com/mock-template.xlsx', expiresAtUtc: new Date(Date.now() + 3600000).toISOString() }
  const params = new URLSearchParams({ universityExamGuid: universityExamGuid?.toUpperCase() || '' })
  const res = await fetch(`/api/v1/assessment/ue-mark-import/template?${params.toString()}`, {
    method: 'GET',
    headers: { 'ngrok-skip-browser-warning': 'true' },
    credentials: 'include',
  })

  const contentType = res.headers.get('content-type') || ''

  if (contentType.includes('application/json')) {
    const json = await res.json().catch(() => null)
    if (!res.ok || (json && json.success === false)) {
      const firstErr = Array.isArray(json?.errors)
        ? json.errors.find((e: unknown) => typeof e === 'string' && e.trim())
        : null
      const errMsg = firstErr || json?.message || json?.title || `Error ${res.status}`
      throw new Error(errMsg)
    }
    const downloadUrl = json?.data?.url || json?.url || (typeof json?.data === 'string' ? json.data : null) || json?.data?.downloadUrl
    if (downloadUrl) {
      // Backend files (e.g. /api/v1/assessment/files/...) answer 401 without
      // the login cookie, so window.open or navigating to the remote domain fails
      // (localhost cookies are not sent to erp-dev). Fetch through the app's own
      // origin proxy with credentials via apiGetBlob.
      let relativePath: string | null = null
      if (typeof downloadUrl === 'string') {
        if (downloadUrl.startsWith('/api/')) {
          relativePath = downloadUrl
        } else {
          try {
            const u = new URL(downloadUrl)
            if (u.pathname.startsWith('/api/')) {
              relativePath = u.pathname + u.search
            }
          } catch {}
        }
      }

      if (relativePath) {
        const { blob, filename } = await apiGetBlob(relativePath)
        return { blob, filename: filename || 'UE_Mark_Import_Template.xlsx' }
      }

      try {
        const fileRes = await fetch(downloadUrl)
        if (fileRes.ok) {
          const blob = await fileRes.blob()
          const disposition = fileRes.headers.get('content-disposition') ?? ''
          const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)"?/i)
          const filename = match ? decodeURIComponent(match[1]) : 'UE_Mark_Import_Template.xlsx'
          return { blob, filename }
        }
      } catch {}

      return { url: downloadUrl, expiresAtUtc: json?.data?.expiresAtUtc || json?.expiresAtUtc || '' }
    }
  }

  if (!res.ok) {
    const errorText = await res.text().catch(() => '')
    let extractedMsg = errorText
    try {
      const parsed = JSON.parse(errorText)
      const firstErr = Array.isArray(parsed?.errors)
        ? parsed.errors.find((e: unknown) => typeof e === 'string' && e.trim())
        : null
      extractedMsg = firstErr || parsed?.message || parsed?.title || errorText
    } catch {
      // plain text error
    }
    throw new Error(extractedMsg || `Failed to download template (HTTP ${res.status})`)
  }

  const disposition = res.headers.get('content-disposition') ?? ''
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)"?/i)
  const filename = match ? decodeURIComponent(match[1]) : 'UE_Mark_Import_Template.xlsx'
  const blob = await res.blob()
  return { blob, filename }
}

export function postUeMarkImportSheets(file: File): Promise<string[]> {
  if (MOCK_AUTH) return Promise.resolve(['Theory_Template_20260928', 'Project_Template_20260928'])
  const formData = new FormData()
  formData.append('file', file)
  return apiPostForm<string[]>('/api/v1/assessment/ue-mark-import/sheets', formData)
    .then(data => data ?? [])
}

export function postUeMarkImportPreview(params: UeMarkImportFileParams): Promise<UeMarkImportPreviewItem[]> {
  if (MOCK_AUTH) return Promise.resolve(mockPreview)
  const formData = new FormData()
  formData.append('file', params.file)
  formData.append('SheetName', params.sheetName || '')
  formData.append('UniversityExamGuid', params.universityExamGuid?.toUpperCase() || '')

  return apiPostForm<UeMarkImportPreviewItem[]>('/api/v1/assessment/ue-mark-import/preview', formData)
    .then(data => data ?? [])
}

export function postUeMarkImportImport(params: UeMarkImportFileParams): Promise<UeMarkImportResult> {
  if (MOCK_AUTH) return Promise.resolve({ success: true, message: 'Marks Saved successfully......! (Mocked)' })
  const formData = new FormData()
  formData.append('file', params.file)
  formData.append('SheetName', params.sheetName || '')
  formData.append('UniversityExamGuid', params.universityExamGuid?.toUpperCase() || '')

  return apiPostFormWithMessage<boolean>('/api/v1/assessment/ue-mark-import/import', formData)
    .then(({ data, message }) => ({
      success: Boolean(data),
      // Backend's own success message first; old text only as a fallback.
      message: message?.trim() || 'Marks Saved successfully......!',
    }))
}
