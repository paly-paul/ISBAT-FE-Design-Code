// Exit Survey Master page (/student/exit-survey-master) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, renderUi } from '../../helpers/ui'

let permissions: Record<string, boolean> = {}
const currentSurveyQuery: Record<string, unknown> = {}
const saveMut = fakeMutation<unknown, { exitSurveyGuid: string; description: string }>()
const copyMut = fakeMutation<string, { message: string }>()
const addQMut = fakeMutation()
const updateQMut = fakeMutation()
const deleteQMut = fakeMutation()

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useExitSurveyMaster', async o => {
  const real = await o<typeof import('@/hooks/student/useExitSurveyMaster')>()
  return {
    ...real,
    useCurrentExitSurvey: () => currentSurveyQuery,
    useSaveExitSurvey: () => saveMut,
    useCopyPreviousExitSurvey: () => copyMut,
    useAddExitSurveyQuestion: () => addQMut,
    useUpdateExitSurveyQuestion: () => updateQMut,
    useDeleteExitSurveyQuestion: () => deleteQMut,
  }
})

import ExitSurveyMasterPage from '@/app/student/exit-survey-master/page'

beforeEach(() => {
  vi.clearAllMocks()
  permissions = { add: true, edit: true, delete: true }
  Object.assign(currentSurveyQuery, {
    data: null,
    isLoading: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  })
  saveMut.succeedWith({ exitSurveyGuid: 'es1', description: 'EXIT SURVEY 2027' })
  copyMut.succeedWith({ message: 'Copied 12 questions.' })
  addQMut.succeedWith({})
  updateQMut.succeedWith({})
  deleteQMut.succeedWith(undefined)
})

describe('Exit Survey Master page', () => {
  it('validates & creates survey header from onboarding card when no survey exists yet', async () => {
    const { user } = renderUi(<ExitSurveyMasterPage />)
    expect(screen.getByText('Not Created Yet')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Create Survey/ }))
    expect(screen.getByText('Description is required.')).toBeInTheDocument()

    await user.type(screen.getByLabelText(/Description/), 'Exit Survey 2027')
    await user.click(screen.getByRole('button', { name: /Create Survey/ }))
    expect(saveMut.mutate).toHaveBeenCalledWith({ description: 'Exit Survey 2027' }, expect.any(Object))
    expect(screen.getByText('Exit Survey Created!')).toBeInTheDocument()
  })

  it('supports Copy from Previous when empty, Add Question, and Inspect-only lock on answered questions', async () => {
    currentSurveyQuery.data = {
      exitSurveyGuid: 'es1',
      description: 'EXIT SURVEY 2027',
      intakeGuid: 'in1',
      hasQuestions: false,
      questions: [],
    }
    const { user, rerender } = renderUi(<ExitSurveyMasterPage />)
    await user.click(screen.getAllByRole('button', { name: /Copy from Previous/ })[0])
    expect(screen.getByText('Copy from previous survey?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Copy Questions/ }))
    expect(copyMut.mutate).toHaveBeenCalledWith('es1', expect.any(Object))
    expect(screen.getByText('Questions Copied!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    await user.click(screen.getAllByRole('button', { name: /Add Question/ })[0])
    await user.type(screen.getByPlaceholderText(/How did you hear/), 'Overall satisfaction?')
    await user.click(screen.getByRole('button', { name: '— Select Question Type —' }))
    await user.click(document.querySelector('.ss-drop .col-filter-opt') as HTMLElement)
    await user.click(screen.getAllByRole('button', { name: /Add Question/ }).at(-1)!)
    expect(addQMut.mutate).toHaveBeenCalledWith(
      { exitSurveyGuid: 'es1', input: { questionText: 'Overall satisfaction?', questionType: expect.any(Number) } },
      expect.any(Object),
    )
    expect(screen.getByText('Question Added!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    currentSurveyQuery.data = {
      exitSurveyGuid: 'es1',
      description: 'EXIT SURVEY 2027',
      intakeGuid: 'in1',
      hasQuestions: true,
      questions: [
        { questionGuid: 'q-lock', questionText: 'Locked item', questionType: 1.5, sectionNumber: 1, hasStudentAnswers: true },
      ],
    }
    rerender(<ExitSurveyMasterPage />)
    expect(screen.getByText('1 Locked')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Copy from Previous/ })).toBeDisabled()

    await user.click(screen.getByText('Locked item'))
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Update Question/ })).not.toBeInTheDocument()
  })
})
