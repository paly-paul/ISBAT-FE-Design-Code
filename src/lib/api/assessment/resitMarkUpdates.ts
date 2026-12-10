import { apiGet, apiPost } from '@/lib/api/client'
import { appendGuidParam, isNonEmptyGuid } from './queryParams'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

export interface ResitMarkUpdateQueryParams {
  intakeGuid: string
  resitConfigGuid: string
  courseUnitGuid?: string
  programGuid?: string
  status?: number
  search?: string
  page?: number
  pageSize?: number
}

export interface ResitMarkUpdateCourseUnitOption {
  courseUnitGuid: string
  unitCode: string
  unitName: string
}

// currentMark / maxMark are null when the student has no exam result (or it
// lacks the maximum) — those rows come with a `warning` and can't be pushed.
export interface ResitMarkUpdatePart {
  status: number
  currentMark: number | null
  newMark: number | null
  maxMark: number | null
}

export interface ResitMarkUpdateItem {
  resitApplicationGuid: string
  studentGuid: string
  studentNum: string
  studentRegNo: string
  studentName: string
  programCode?: string | null
  programmeName: string
  courseUnitGuid: string
  unitCode: string
  unitName: string
  unitTypeName: string
  isCombined: boolean
  status: number
  ia: ResitMarkUpdatePart
  ue: ResitMarkUpdatePart
  warning: string | null
}

export interface ResitMarkUpdateSummary {
  ready: number
  pending: number
  pushed: number
}

export interface ResitMarkUpdatesResponse {
  summary: ResitMarkUpdateSummary
  rows: {
    items: ResitMarkUpdateItem[]
    totalCount: number
    pageNumber: number
    pageSize: number
  }
}

const MOCK_MARK_UPDATE_ITEMS: ResitMarkUpdateItem[] = [
  {
    resitApplicationGuid: '6fb760e9-bc05-4652-ac3f-d3cc1b15c12f',
    studentGuid: 'fae862f1-b45e-4829-b66d-73348c7de89d',
    studentNum: '011240168',
    studentRegNo: '011240168',
    studentName: 'BAGUMA STEPHEN',
    programmeName: 'BSc Networks and Cyber Security',
    courseUnitGuid: '3749c70b-3187-48fb-9054-d1d0d030f6ea',
    unitCode: 'BNCS3234',
    unitName: 'Intellectual Property Rights',
    unitTypeName: 'Theory',
    isCombined: false,
    status: 0,
    ia: { status: 2, currentMark: 0.00, newMark: 30.00, maxMark: 30.00 },
    ue: { status: 1, currentMark: 0.00, newMark: null, maxMark: 70.00 },
    warning: null
  },
  {
    resitApplicationGuid: 'a4b860e9-bc05-4652-ac3f-d3cc1b15c12a',
    studentGuid: 'fae862f1-b45e-4829-b66d-73348c7de89c',
    studentNum: '012220626',
    studentRegNo: '012220626',
    studentName: 'KATO JOSEPH',
    programmeName: 'BSc Networks and Cyber Security',
    courseUnitGuid: '3749c70b-3187-48fb-9054-d1d0d030f6eb',
    unitCode: 'BIT2116',
    unitName: 'Data Communication',
    unitTypeName: 'Combined',
    isCombined: true,
    status: 0,
    ia: { status: 0, currentMark: 0.00, newMark: null, maxMark: 30.00 },
    ue: { status: 2, currentMark: 35.00, newMark: 13.30, maxMark: 70.00 },
    warning: 'No exam result to update.'
  }
]

export function getResitMarkUpdateCourseUnits(
  intakeGuid: string,
  resitConfigGuid: string,
): Promise<ResitMarkUpdateCourseUnitOption[]> {
  if (!isNonEmptyGuid(intakeGuid) || !isNonEmptyGuid(resitConfigGuid)) {
    return Promise.resolve([])
  }
  if (MOCK_AUTH) {
    const seen = new Set<string>()
    return Promise.resolve(
      MOCK_MARK_UPDATE_ITEMS
        .filter(item => {
          if (seen.has(item.courseUnitGuid)) return false
          seen.add(item.courseUnitGuid)
          return true
        })
        .map(item => ({
          courseUnitGuid: item.courseUnitGuid,
          unitCode: item.unitCode,
          unitName: item.unitName,
        }))
        .sort((a, b) => a.unitCode.localeCompare(b.unitCode)),
    )
  }
  const qs = new URLSearchParams()
  appendGuidParam(qs, 'intakeGuid', intakeGuid)
  appendGuidParam(qs, 'resitConfigGuid', resitConfigGuid)
  return apiGet<ResitMarkUpdateCourseUnitOption[] | null>(`/api/v1/assessment/resit-mark-updates/course-units?${qs.toString()}`)
    .then(data => (Array.isArray(data) ? data : []))
}

export function getResitMarkUpdates(params: ResitMarkUpdateQueryParams) {
  if (MOCK_AUTH) {
    const q = params.search?.trim().toLowerCase() ?? ''
    const baseFiltered = MOCK_MARK_UPDATE_ITEMS.filter(item => {
      if (isNonEmptyGuid(params.courseUnitGuid) && item.courseUnitGuid !== params.courseUnitGuid.trim()) return false
      if (q && ![item.studentName, item.studentNum, item.studentRegNo, item.unitCode, item.unitName, item.programmeName].some(v => v?.toLowerCase().includes(q))) return false
      return true
    })
    const statusFiltered = params.status !== undefined
      ? baseFiltered.filter(item => item.status === params.status)
      : baseFiltered
    const page = params.page || 1
    const pageSize = params.pageSize || 10
    const mockData: ResitMarkUpdatesResponse = {
      summary: {
        ready: baseFiltered.filter(i => i.status === 0).length,
        pending: baseFiltered.filter(i => i.status === 1).length,
        pushed: baseFiltered.filter(i => i.status === 2).length,
      },
      rows: {
        items: statusFiltered.slice((page - 1) * pageSize, page * pageSize),
        totalCount: statusFiltered.length,
        pageNumber: page,
        pageSize,
      }
    }
    return Promise.resolve(mockData)
  }

  const query = new URLSearchParams()
  appendGuidParam(query, 'intakeGuid', params.intakeGuid)
  appendGuidParam(query, 'resitConfigGuid', params.resitConfigGuid)
  appendGuidParam(query, 'courseUnitGuid', params.courseUnitGuid)
  appendGuidParam(query, 'programGuid', params.programGuid)
  if (params.status !== undefined) query.append('status', String(params.status))
  if (params.search?.trim()) query.append('search', params.search.trim().slice(0, 100))
  if (params.page) query.append('page', String(params.page))
  if (params.pageSize) query.append('pageSize', String(params.pageSize))

  const qs = query.toString()
  return apiGet<ResitMarkUpdatesResponse>(`/api/v1/assessment/resit-mark-updates?${qs}`)
}

export interface PushResitMarkUpdateResponse {
  resitApplicationGuid: string
  ia: ResitMarkUpdatePart
  ue: ResitMarkUpdatePart
}

export function pushResitMarkUpdate(resitApplicationGuid: string) {
  if (MOCK_AUTH) {
    return Promise.resolve({
      resitApplicationGuid,
      ia: { status: 3, currentMark: 0.00, newMark: 30.00, maxMark: 30.00 },
      ue: { status: 1, currentMark: 0.00, newMark: null, maxMark: 70.00 }
    } as PushResitMarkUpdateResponse)
  }
  return apiPost<PushResitMarkUpdateResponse>(`/api/v1/assessment/resit-mark-updates/${resitApplicationGuid}/push`, {})
}
