import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '@/lib/api/client'
import {
  getGraduateTranscriptPdf,
  getGraduateTranscriptPrintAllPdf,
  getGraduateTranscriptPrintList,
  getGraduateTranscriptPrintPdf,
  searchGraduateTranscriptPrint,
} from '@/lib/api/assessment/graduateTranscript'

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiGetBlob: vi.fn(),
  }
})

const INTAKE_GUID = 'aa7e36a0-9c81-4d1a-949f-83d3fb718c0c'
const PROGRAM_GROUP_GUID = '3fa85f64-5717-4562-b3fc-2c963f66afa6'
const TRANSCRIPT_GUID = '3171ea92-a6ca-4720-8423-d7145aa473f2'
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'

describe('graduateTranscript print API functions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls GET /graduate-transcript/print/list with required query params', async () => {
    const sample = [
      {
        transcriptGuid: TRANSCRIPT_GUID,
        studentGuid: 'be4f16ec-bafe-4dd5-a8a8-4e90e03f3e65',
        studentNumber: '012221279',
        studentName: 'JANE DOE SAMPLE',
        registrationType: 1,
      },
    ]
    const apiGet = vi.mocked(client.apiGet).mockResolvedValueOnce(sample)

    const result = await getGraduateTranscriptPrintList({
      academicIntakeGuid: INTAKE_GUID,
      programGroupGuid: PROGRAM_GROUP_GUID,
      registrationType: 1,
    })

    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/assessment/graduate-transcript/print/list?academicIntakeGuid=${INTAKE_GUID}&programGroupGuid=${PROGRAM_GROUP_GUID}&registrationType=1`,
    )
    expect(result).toEqual(sample)
  })

  it('returns an empty array when GET /graduate-transcript/print/list returns null', async () => {
    vi.mocked(client.apiGet).mockResolvedValueOnce(null)

    const result = await getGraduateTranscriptPrintList({
      academicIntakeGuid: INTAKE_GUID,
      programGroupGuid: PROGRAM_GROUP_GUID,
      registrationType: 2,
    })

    expect(result).toEqual([])
  })

  it('validates GUIDs and registrationType (1–3) before hitting print endpoints', async () => {
    await expect(
      getGraduateTranscriptPrintList({
        academicIntakeGuid: EMPTY_GUID,
        programGroupGuid: PROGRAM_GROUP_GUID,
        registrationType: 1,
      }),
    ).rejects.toThrow('Academic session is required.')

    await expect(
      getGraduateTranscriptPrintList({
        academicIntakeGuid: INTAKE_GUID,
        programGroupGuid: '',
        registrationType: 1,
      }),
    ).rejects.toThrow('Programme is required.')

    await expect(
      getGraduateTranscriptPrintList({
        academicIntakeGuid: INTAKE_GUID,
        programGroupGuid: PROGRAM_GROUP_GUID,
        registrationType: 4,
      }),
    ).rejects.toThrow('Registration type is invalid.')

    await expect(
      getGraduateTranscriptPrintAllPdf({
        academicIntakeGuid: INTAKE_GUID,
        programGroupGuid: PROGRAM_GROUP_GUID,
        registrationType: 4,
      }),
    ).rejects.toThrow('Registration type is invalid.')

    await expect(getGraduateTranscriptPrintPdf(EMPTY_GUID)).rejects.toThrow('Transcript is required.')
    await expect(getGraduateTranscriptPdf(EMPTY_GUID)).rejects.toThrow('Transcript is required.')
    await expect(getGraduateTranscriptPdf('   ')).rejects.toThrow('Transcript is required.')

    expect(client.apiGet).not.toHaveBeenCalled()
    expect(client.apiGetBlob).not.toHaveBeenCalled()
  })

  it('calls GET /graduate-transcript/{transcriptGuid}/print-pdf for single full print', async () => {
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
    const apiGetBlob = vi.mocked(client.apiGetBlob).mockResolvedValueOnce({
      blob,
      filename: 'graduate-transcript-full_3171ea92a6ca47208423d7145aa473f2.pdf',
    })

    const res = await getGraduateTranscriptPrintPdf(TRANSCRIPT_GUID)

    expect(apiGetBlob).toHaveBeenCalledWith(
      `/api/v1/assessment/graduate-transcript/${TRANSCRIPT_GUID}/print-pdf`,
    )
    expect(res.filename).toBe('graduate-transcript-full_3171ea92a6ca47208423d7145aa473f2.pdf')
  })

  it('calls GET /graduate-transcript/{transcriptGuid}/pdf for certificate-only print with trimmed GUID', async () => {
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
    const apiGetBlob = vi.mocked(client.apiGetBlob).mockResolvedValueOnce({
      blob,
      filename: 'certificate.pdf',
    })

    const res = await getGraduateTranscriptPdf(`  ${TRANSCRIPT_GUID}  `)

    expect(apiGetBlob).toHaveBeenCalledWith(
      `/api/v1/assessment/graduate-transcript/${TRANSCRIPT_GUID}/pdf`,
    )
    expect(res.filename).toBe('certificate.pdf')
  })

  it('calls GET /graduate-transcript/print/all/pdf with filters for batch merged PDF', async () => {
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
    const apiGetBlob = vi.mocked(client.apiGetBlob).mockResolvedValueOnce({
      blob,
      filename: 'graduate-transcripts_2.pdf',
    })

    const res = await getGraduateTranscriptPrintAllPdf({
      academicIntakeGuid: INTAKE_GUID,
      programGroupGuid: PROGRAM_GROUP_GUID,
      registrationType: 2,
    })

    expect(apiGetBlob).toHaveBeenCalledWith(
      `/api/v1/assessment/graduate-transcript/print/all/pdf?academicIntakeGuid=${INTAKE_GUID}&programGroupGuid=${PROGRAM_GROUP_GUID}&registrationType=2`,
    )
    expect(res.filename).toBe('graduate-transcripts_2.pdf')
  })
})

describe('searchGraduateTranscriptPrint API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls GET /graduate-transcript/print/search with trimmed searchTerm and paging params', async () => {
    const payload = {
      items: [
        {
          isGenerated: false,
          transcriptGuid: null,
          studentGuid: 'stu-1',
          studentNumber: '012221279',
          studentName: 'JOHN A',
          programName: 'MBA',
          examMonth: 6,
          examYear: 2026,
          academicIntakeGuid: INTAKE_GUID,
        },
      ],
      totalCount: 30,
      pageNumber: 2,
      pageSize: 10,
    }
    const apiGet = vi.mocked(client.apiGet).mockResolvedValueOnce(payload)

    const res = await searchGraduateTranscriptPrint({
      searchTerm: '  JOHN  ',
      page: 2,
      pageSize: 10,
    })

    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/assessment/graduate-transcript/print/search?searchTerm=JOHN&page=2&pageSize=10',
    )
    expect(res).toEqual(payload)
  })

  it('rejects searchTerm outside 3..100 trimmed characters without hitting API', async () => {
    await expect(searchGraduateTranscriptPrint({ searchTerm: '  ab  ' })).rejects.toThrow(
      /3.*100/,
    )
    await expect(searchGraduateTranscriptPrint({ searchTerm: 'a'.repeat(101) })).rejects.toThrow(
      /3.*100/,
    )
    expect(client.apiGet).not.toHaveBeenCalled()
  })
})
