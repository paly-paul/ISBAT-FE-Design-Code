// Feedback Master page (/student/feedback-master) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

let permissions: Record<string, boolean> = {}
const feedbacksQuery: Record<string, unknown> = {}
const feedbackDetailQuery: Record<string, unknown> = {}
const questionsQuery: Record<string, unknown> = {}
const createFbMut = fakeMutation<unknown, { feedbackGuid: string }>()
const updateFbMut = fakeMutation()
const deleteFbMut = fakeMutation()
const addQMut = fakeMutation()
const updateQMut = fakeMutation()
const deleteQMut = fakeMutation()
const fetchQuestionsApiMock = vi.fn()

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [{ intakeGuid: 'in1', intakeCode: 20271, description: 'Spring 2027', currentIntake: true }] }),
}))
vi.mock('@/hooks/student/useFeedbackMaster', async o => {
  const real = await o<typeof import('@/hooks/student/useFeedbackMaster')>()
  return {
    ...real,
    useFeedbackTypes: () => ({ data: [{ assessmentTypeGuid: 'at1', assessmentName: 'Course Work' }, { assessmentTypeGuid: 'at2', assessmentName: 'Final Exam' }] }),
    useFeedbacks: () => feedbacksQuery,
    useFeedback: () => feedbackDetailQuery,
    useFeedbackQuestions: () => questionsQuery,
    useCreateFeedback: () => createFbMut,
    useUpdateFeedback: () => updateFbMut,
    useDeleteFeedback: () => deleteFbMut,
    useAddFeedbackQuestion: () => addQMut,
    useUpdateFeedbackQuestion: () => updateQMut,
    useDeleteFeedbackQuestion: () => deleteQMut,
  }
})
vi.mock('@/lib/api/student/feedbackMaster', async o => ({
  ...(await o<typeof import('@/lib/api/student/feedbackMaster')>()),
  getFeedbackQuestions: (...args: unknown[]) => fetchQuestionsApiMock(...args),
}))

import FeedbackMasterPage from '@/app/student/feedback-master/page'

beforeEach(() => {
  vi.clearAllMocks()
  permissions = { add: true, edit: true, delete: true }
  Object.assign(feedbacksQuery, {
    data: [{ feedbackGuid: 'fb1', code: 'CW27', description: 'Course Work Survey', assessmentTypeGuid: 'at1', assessmentTypeName: 'Course Work' }],
    isLoading: false,
    isError: false,
  })
  Object.assign(feedbackDetailQuery, {
    data: { feedbackGuid: 'fb1', code: 'CW27', intakeGuid: 'in1', description: 'Course Work Survey', assessmentTypeGuid: 'at1' },
    isLoading: false,
    isError: false,
  })
  Object.assign(questionsQuery, {
    data: [],
    isLoading: false,
  })
  fetchQuestionsApiMock.mockResolvedValue([])
  createFbMut.succeedWith({ feedbackGuid: 'fb2' })
  updateFbMut.succeedWith({})
  deleteFbMut.succeedWith(undefined)
  addQMut.succeedWith({})
  updateQMut.succeedWith({})
  deleteQMut.succeedWith(undefined)
})

describe('Feedback Master page', () => {
  it('validates & creates a new feedback form and adds/edits questions', async () => {
    const { user } = renderUi(<FeedbackMasterPage />)
    expect(screen.getByText('No Feedback Form Selected')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /New Feedback/ }))
    await user.click(screen.getByRole('button', { name: /^Save$/ }))
    expect(screen.getByText('Code is required.')).toBeInTheDocument()
    expect(screen.getByText('Description is required.')).toBeInTheDocument()
    expect(screen.getByText('Feedback Type is required.')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('e.g. CW2026'), 'EX27')
    await user.type(screen.getByPlaceholderText('e.g. Course Work 2026 Feedback'), 'Exam Feedback')
    await pickOptionFor(user, 'Feedback Type', 'Final Exam')
    await user.click(screen.getByRole('button', { name: /^Save$/ }))
    expect(createFbMut.mutate).toHaveBeenCalledWith(
      { code: 'EX27', description: 'Exam Feedback', assessmentTypeGuid: 'at2', intakeGuid: 'in1' },
      expect.any(Object),
    )
    expect(screen.getByText('Feedback Created!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    await user.type(screen.getByPlaceholderText(/How would you rate/), 'Clarity of paper?')
    await pickOptionFor(user, 'Question Type', 'Rating')
    await user.click(screen.getByRole('button', { name: /^Add$/ }))
    expect(addQMut.mutate).toHaveBeenCalledWith(
      { feedbackGuid: 'fb2', input: { questionText: 'Clarity of paper?', questionType: 1, sortOrder: 10 } },
      expect.any(Object),
    )
    expect(screen.getByText('Question Added!')).toBeInTheDocument()
  })

  it('locks type and question text/type when answers exist and blocks deleting forms with questions', async () => {
    questionsQuery.data = [{ questionGuid: 'q1', questionText: 'Answered Q', questionType: 1, questionTypeLabel: 'Rating', sortOrder: 10, hasAnswers: true }]
    fetchQuestionsApiMock.mockResolvedValue(questionsQuery.data)
    const { user } = renderUi(<FeedbackMasterPage />)

    await user.click(screen.getByRole('button', { name: 'CW27' }))
    expect(screen.getByText(/Type cannot be changed once students have submitted responses/)).toBeInTheDocument()

    // Deleting a form with questions warns cleanly
    await user.click(screen.getAllByRole('button', { name: /Delete/ })[1])
    expect(screen.getByText('Delete all questions before deleting this feedback form.')).toBeInTheDocument()

    // Editing answered question sends null text/type and updates sortOrder only
    const editButtons = screen.getAllByTitle('Edit')
    await user.click(editButtons.at(-1)!)
    expect(screen.getByText(/This question has student responses/)).toBeInTheDocument()
    const sortInput = document.querySelector('input[type="number"]') as HTMLInputElement
    await user.clear(sortInput)
    await user.type(sortInput, '30')
    await user.click(screen.getByRole('button', { name: /^Update$/ }))
    expect(updateQMut.mutate).toHaveBeenCalledWith(
      { feedbackGuid: 'fb1', questionGuid: 'q1', input: { questionText: null, questionType: null, sortOrder: 30 } },
      expect.any(Object),
    )
  })
})
