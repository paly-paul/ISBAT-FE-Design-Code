import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  downloadUePracticalAnswerKey,
  downloadUeQuestionTheoryAnswerKey,
} from '@/lib/api/assessment/ueMaterialPrint'
import {
  getResitPracticalAnswerKey,
  getResitTheoryAnswerKey,
} from '@/lib/api/assessment/resitQuestionPrint'
import { createResitConfig, updateResitConfig } from '@/lib/api/assessment/resitConfig'

const ueParams = {
  programGuid: 'program-1',
  semesterGuid: 'semester-1',
  courseUnitGuid: 'unit-1',
  intakeGuid: 'intake-1',
}

const resitParams = {
  programGuid: 'program-1',
  semesterGuid: 'semester-1',
  courseUnitGuid: 'unit-1',
  academicIntakeGuid: 'intake-1',
}

const answerKeyError = 'Answer key can be printed only after the exam has ended.'
const overlapError = "Resit master dates overlap with existing resit master 'R1' for this intake."

function errorResponse(message: string, status: number) {
  return new Response(JSON.stringify({
    success: false,
    data: null,
    message: null,
    code: status === 409 ? 'conflict' : 'bad_request',
    errors: [message],
  }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('answer-key PDF error responses', () => {
  it.each([
    {
      label: 'UE theory',
      path: '/api/v1/assessment/ue-question-print/theory/answer-key',
      request: () => downloadUeQuestionTheoryAnswerKey(ueParams),
    },
    {
      label: 'UE practical',
      path: '/api/v1/assessment/ue-question-print/practical/answer-key',
      request: () => downloadUePracticalAnswerKey(ueParams),
    },
    {
      label: 'resit theory',
      path: '/api/v1/assessment/resit-question-print/theory/answer-key',
      request: () => getResitTheoryAnswerKey(resitParams),
    },
    {
      label: 'resit practical',
      path: '/api/v1/assessment/resit-question-print/practical/answer-key',
      request: () => getResitPracticalAnswerKey(resitParams),
    },
  ])('rejects the $label API error instead of returning it as a PDF', async ({ path, request }) => {
    const fetchMock = vi.fn().mockResolvedValue(errorResponse(answerKeyError, 400))
    vi.stubGlobal('fetch', fetchMock)

    await expect(request()).rejects.toMatchObject({
      message: answerKeyError,
      errors: [answerKeyError],
    })
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(path),
      expect.objectContaining({ method: 'GET' }),
    )
  })
})

describe('resit master overlap API responses', () => {
  it('surfaces errors[0] from both create and update responses', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(errorResponse(overlapError, 409))
      .mockResolvedValueOnce(errorResponse(overlapError, 409))
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'log').mockImplementation(() => {})

    const input = {
      refCode: 'R2',
      academicIntakeGuid: 'intake-1',
      startDate: '2027-01-01T00:00:00.000Z',
      endDate: '2027-01-31T00:00:00.000Z',
      isActive: false,
    }

    await expect(createResitConfig(input)).rejects.toMatchObject({
      message: overlapError,
      errors: [overlapError],
    })
    await expect(updateResitConfig('resit-1', input)).rejects.toMatchObject({
      message: overlapError,
      errors: [overlapError],
    })
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/assessment/resit-configs',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/assessment/resit-configs/resit-1',
      expect.objectContaining({ method: 'PUT' }),
    )
  })
})
