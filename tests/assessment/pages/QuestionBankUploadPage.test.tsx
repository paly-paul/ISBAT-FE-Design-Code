import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import QuestionBankUploadPage from '@/app/assessment/cw-qbank/page'
import * as client from '@/lib/api/client'
import { pickOption, renderUi } from '../../helpers/ui'

let perms = {
  get: true,
  view: true,
  add: true,
  edit: true,
  update: true,
  delete: true,
  download: true,
  import: true,
}

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => perms,
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [{ intakeGuid: 'intake-1', intakeCode: 20271, description: 'Spring 2027', currentIntake: true }],
    isLoading: false,
  }),
  useCurrentAcademicIntake: () => ({
    data: { intakeGuid: 'intake-1', intakeCode: 20271, description: 'Spring 2027', currentIntake: true },
  }),
}))

vi.mock('@/lib/session', () => ({
  getLoggedInUserGuid: () => 'lec-1',
  getSessionIdentity: () => ({ displayName: 'Prof. Ada', userGuid: 'lec-1' }),
}))

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(),
    apiPost: vi.fn(),
    apiPut: vi.fn(),
    apiDelete: vi.fn(),
  }
})

const mockedGet = vi.mocked(client.apiGet)
const mockedPut = vi.mocked(client.apiPut)

const sampleQuestions = [
  {
    questionGuid: 'q-1',
    questionText: '<p>What is a pointer?</p>',
    option1Text: 'Memory address',
    option2Text: 'Loop counter',
    option3Text: 'Function name',
    option4Text: 'Data file',
    answerText: 'Memory address',
    questionType: 1,
    level: 1,
    universityExamType: null,
  },
  {
    questionGuid: 'q-2',
    questionText: '<p>Explain recursion.</p>',
    option1Text: null,
    option2Text: null,
    option3Text: null,
    option4Text: null,
    answerText: '<p>A function calling itself.</p>',
    questionType: 2,
    level: null,
    universityExamType: null,
  },
]

function setupApiResponses() {
  mockedGet.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/v1/assessment/questions/categories')) {
      return [
        { value: 1, name: 'Class Test' },
        { value: 2, name: 'Course Work' },
        { value: 3, name: 'Class Activity' },
        { value: 5, name: 'University Exam' },
      ]
    }
    if (url.startsWith('/api/v1/assessment/question-bank/categories')) {
      return [
        { value: 1, name: 'CBT' },
        { value: 2, name: 'Course Work' },
        { value: 5, name: 'University Exam' },
      ]
    }
    if (
      url.startsWith('/api/v1/assessment/questions/course-units') ||
      url.startsWith('/api/v1/assessment/question-bank/course-units')
    ) {
      return [
        {
          courseUnitGuid: 'cu-1',
          courseUnitCode: 'BAI1105',
          courseUnitName: 'Programming in C - Practical',
          allowedUeTypes: [1],
        },
      ]
    }
    if (url.startsWith('/api/v1/assessment/questions?')) {
      return sampleQuestions
    }
    return []
  })
}

describe('QuestionBankUploadPage (/assessment/cw-qbank)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    perms = {
      get: true,
      view: true,
      add: true,
      edit: true,
      update: true,
      delete: true,
      download: true,
      import: true,
    }
    setupApiResponses()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('removes Class Activity, shows Class Test instead of CBT, and hides redundant filter helper labels', async () => {
    const { user } = renderUi(<QuestionBankUploadPage />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Select category/i })).toBeEnabled()
    })
    expect(screen.queryByText(/Class Activity/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Active:\s*/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Options:/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/course unit\(s\) available/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Select a course unit/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Select category/i }))
    const repoDrop = document.querySelector('.ss-drop') as HTMLElement
    expect(within(repoDrop).getByTitle('Class Test')).toBeInTheDocument()
    expect(within(repoDrop).getByTitle('Course Work')).toBeInTheDocument()
    expect(within(repoDrop).getByTitle('University Exam')).toBeInTheDocument()
    expect(within(repoDrop).queryByTitle('Class Activity')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Bulk Excel Import/i }))
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /Select category/i })).toBeEnabled()
      },
      { timeout: 1500 },
    )
    expect(screen.queryByText(/\bCBT\b/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Target:/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Options:/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Select category/i }))
    const importDrop = document.querySelector('.ss-drop') as HTMLElement
    expect(within(importDrop).getByTitle('Class Test')).toBeInTheDocument()
    expect(within(importDrop).queryByTitle('CBT')).not.toBeInTheDocument()
  }, 15_000)

  it('shows accurate All Questions count, renders Edit Question for saved questions, and calls update API', async () => {
    mockedPut.mockResolvedValueOnce({ ...sampleQuestions[0], option1Text: 'Variable address', answerText: 'Variable address' })
    const { user } = renderUi(<QuestionBankUploadPage />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Select category/i })).toBeEnabled()
    })

    await pickOption(user, /Select category/i, 'Class Test')
    await pickOption(user, /Select course unit/i, 'BAI1105 — Programming in C - Practical')

    await waitFor(() => {
      expect(screen.getByText('What is a pointer?')).toBeInTheDocument()
    })

    // Non-UE category shows total live questions count on "All Questions" (2, not 0)
    const allBtn = screen.getByRole('button', { name: /All Questions/i })
    expect(allBtn).toHaveTextContent('2')

    const triggers = document.querySelectorAll('.act-trigger')
    expect(triggers.length).toBeGreaterThan(0)
    await user.click(triggers[0] as HTMLElement)

    const editBtn = await screen.findByRole('button', { name: /Edit Question/i })
    await user.click(editBtn)

    expect(await screen.findByRole('button', { name: /Update Question/i })).toBeInTheDocument()
    const opt1Input = screen.getByDisplayValue('Memory address')
    fireEvent.change(opt1Input, { target: { value: 'Variable address' } })

    await user.click(screen.getByRole('button', { name: /Update Question/i }))

    await waitFor(() => {
      expect(mockedPut).toHaveBeenCalledWith(
        '/api/v1/assessment/questions/q-1',
        expect.objectContaining({
          questionType: 1,
          level: 1,
          option1Text: 'Variable address',
          answerText: 'Variable address',
        }),
      )
    })
  }, 15_000)

  it('hides Edit Question action when user lacks edit permission', async () => {
    perms = { ...perms, edit: false, update: false }
    const { user } = renderUi(<QuestionBankUploadPage />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Select category/i })).toBeEnabled()
    })

    await pickOption(user, /Select category/i, 'Class Test')
    await pickOption(user, /Select course unit/i, 'BAI1105 — Programming in C - Practical')

    await waitFor(() => {
      expect(screen.getByText('What is a pointer?')).toBeInTheDocument()
    })

    const triggers = document.querySelectorAll('.act-trigger')
    await user.click(triggers[0] as HTMLElement)

    expect(await screen.findByRole('button', { name: /View Details/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Edit Question/i })).not.toBeInTheDocument()
  }, 15_000)

  it('shows a clean gateway error message instead of raw HTML when CloudFront blocks sheet upload', async () => {
    const cloudFrontHtml = `<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN" "http://www.w3.org/TR/html4/loose.dtd"><HTML><HEAD><TITLE>ERROR: The request could not be satisfied</TITLE></HEAD><BODY><H1>403 ERROR</H1><H2>Request blocked.</H2><PRE>Generated by cloudfront (CloudFront) Request ID: abc==</PRE></BODY></HTML>`
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(cloudFrontHtml, {
          status: 403,
          headers: { 'content-type': 'text/html; charset=iso-8859-1' },
        }),
      ),
    )

    const { user } = renderUi(<QuestionBankUploadPage />)
    await user.click(screen.getByRole('button', { name: /Bulk Excel Import/i }))

    const fileInput = document.querySelector('input[type="file"][accept=".xlsx"]') as HTMLInputElement
    expect(fileInput).toBeTruthy()
    const xlsxFile = new File(['dummy-xlsx'], 'UE_QuestionBank.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    fireEvent.change(fileInput, { target: { files: [xlsxFile] } })

    expect(await screen.findByText('Sheet Load Failed')).toBeInTheDocument()
    expect(
      screen.getByText('Request was blocked by the server security gateway (CloudFront 403). Please try again or contact IT support.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/<!DOCTYPE/i)).not.toBeInTheDocument()
  }, 15_000)
})
