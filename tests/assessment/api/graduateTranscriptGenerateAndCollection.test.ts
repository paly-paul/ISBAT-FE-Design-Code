import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/lib/api/client'
import {
  generateGraduateTranscripts,
  getGraduateTranscriptCollectionList,
  searchGraduateTranscriptCollection,
} from '@/lib/api/assessment/graduateTranscript'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiPost: vi.fn(),
  }
})

const INTAKE_GUID = '701bb553-4c1d-48a1-b6f6-3e16647f9399'
const STUDENT_1 = '4e2f6b8e-1234-4a2b-9c3d-abcdef123456'
const STUDENT_2 = '5f3a7c9f-2345-4a2b-9c3d-abcdef234567'

describe('graduateTranscript generate & collection APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('POST /generate sends only academicIntakeGuid and studentGuids (never examMonth or examYear)', async () => {
    const apiPost = vi.mocked(client.apiPost).mockResolvedValueOnce({
      requested: 2,
      created: 1,
      refreshed: 1,
    })

    const payload = {
      academicIntakeGuid: INTAKE_GUID,
      studentGuids: [STUDENT_1, STUDENT_2],
    }
    const res = await generateGraduateTranscripts(payload)

    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/assessment/graduate-transcript/generate',
      {
        academicIntakeGuid: INTAKE_GUID,
        studentGuids: [STUDENT_1, STUDENT_2],
      },
    )
    const sentBody = apiPost.mock.calls[0][1] as Record<string, unknown>
    expect(sentBody).not.toHaveProperty('examMonth')
    expect(sentBody).not.toHaveProperty('examYear')
    expect(res).toEqual({ requested: 2, created: 1, refreshed: 1 })
  })

  it('GET /collection/search enforces 3..100 trimmed chars with exact backend validation messages', async () => {
    await expect(searchGraduateTranscriptCollection('')).rejects.toThrow(
      'Enter at least 3 characters to search.',
    )
    await expect(searchGraduateTranscriptCollection('   ')).rejects.toThrow(
      'Enter at least 3 characters to search.',
    )
    await expect(searchGraduateTranscriptCollection('  ab  ')).rejects.toThrow(
      'Enter at least 3 characters to search.',
    )
    await expect(searchGraduateTranscriptCollection('x'.repeat(101))).rejects.toThrow(
      'The search text cannot be longer than 100 characters.',
    )
    expect(client.apiGet).not.toHaveBeenCalled()

    const rows = [
      {
        transcriptGuid: '9c1e4f2a-1234-4a2b-9c3d-abcdef123456',
        studentGuid: STUDENT_1,
        studentNumber: '012221999',
        studentName: 'JANE DOE SAMPLE',
        programName: 'Bachelor of Science in Applied Information Technology',
        collectionDate: null,
        collectedByName: null,
        phone: null,
      },
    ]
    const apiGet = vi.mocked(client.apiGet).mockResolvedValueOnce(rows)

    const result = await searchGraduateTranscriptCollection('  JANE  ')
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/graduate-transcript/collection/search?searchTerm=JANE',
    )
    expect(result).toEqual(rows)
  })

  it('GET /collection/list allows optional short searchTerm (<3 chars) and batch filters', async () => {
    const paged = {
      items: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 10,
    }
    const apiGet = vi.mocked(client.apiGet).mockResolvedValueOnce(paged)

    await getGraduateTranscriptCollectionList({
      searchTerm: 'ab',
      examMonth: 6,
      examYear: 2026,
      page: 1,
      pageSize: 10,
    })

    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/graduate-transcript/collection/list?page=1&pageSize=10&searchTerm=ab&examMonth=6&examYear=2026',
    )
  })
})
