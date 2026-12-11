import { afterEach, describe, expect, it, vi } from 'vitest'
import { getResitScheduledUnits } from '@/lib/api/assessment/resitQuestionPrint'

const endpoint = '/api/v1/assessment/resit-question-print/scheduled-units'
const unavailableMessage = 'Student details are unavailable right now. Please try again.'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('resit scheduled course units API', () => {
  it('loads the active resit options without query parameters', async () => {
    const option = {
      courseUnitGuid: 'unit-1',
      unitCode: 'BAF1101',
      unitName: 'Fundamentals of Management',
      programGuid: 'program-1',
      programName: 'Bachelor of Accounting',
      semesterGuid: 'semester-1',
      semesterName: 'Year One - Semester One',
      theoryScheduled: true,
      practicalScheduled: false,
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: [option],
      message: null,
      code: null,
      errors: null,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getResitScheduledUnits()).resolves.toEqual([option])
    expect(fetchMock).toHaveBeenCalledWith(
      endpoint,
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('preserves the first backend error for the retry UI', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: false,
      data: null,
      message: null,
      code: 'bad_request',
      errors: [unavailableMessage],
    }), { status: 400, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getResitScheduledUnits()).rejects.toMatchObject({
      message: unavailableMessage,
    })
  })

  it('rejects a successful response that does not contain the documented array', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true,
      data: null,
      message: null,
      code: null,
      errors: null,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getResitScheduledUnits()).rejects.toThrow(
      'The scheduled course units response was invalid.',
    )
  })
})
