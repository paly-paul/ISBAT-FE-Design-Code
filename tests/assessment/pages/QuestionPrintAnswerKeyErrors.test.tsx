import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UniversityExamQuestionPrintPage from '@/app/assessment/university-exam-question-print/page'
import ResitQuestionPrintPage from '@/app/assessment/resit-question-print/page'
import { pickOption, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const mocks = vi.hoisted(() => ({
  idleMutation: { mutateAsync: vi.fn(), isPending: false },
  ueAnswerKey: { mutateAsync: vi.fn(), isPending: false },
  resitAnswerKey: { mutateAsync: vi.fn(), isPending: false },
  resitPracticalAnswerKey: { mutateAsync: vi.fn(), isPending: false },
  scheduledUnitsQuery: {
    data: [{
      courseUnitGuid: 'unit-1',
      unitCode: 'UNIT-1',
      unitName: 'Theory Unit',
      programGuid: 'program-1',
      programName: 'Programme One',
      semesterGuid: 'semester-1',
      semesterName: 'Semester One',
      theoryScheduled: true,
      practicalScheduled: false,
    }],
    isLoading: false,
    isError: false,
    isSuccess: true,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(),
  },
}))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useCurrentAcademicIntake: () => ({
    data: {
      intakeGuid: 'intake-1',
      intakeCode: 20271,
      description: 'Spring 2027',
      currentIntake: true,
    },
    isLoading: false,
    isError: false,
  }),
  useIntakesDropdown: () => ({
    data: [{
      intakeGuid: 'intake-1',
      intakeCode: 20271,
      description: 'Spring 2027',
      currentIntake: true,
    }],
    isLoading: false,
    isError: false,
  }),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({
    get: true,
    view: true,
    print: true,
    generate: true,
    add: true,
    edit: true,
    delete: true,
    getanswerkey: true,
  }),
}))

vi.mock('@/hooks/assessment/useUePrintPermissions', () => ({
  useUePrintPermissions: () => ({
    canGet: true,
    canPrint: true,
    canDelete: true,
    canGetAnswerKey: true,
    canPrintBooklet: true,
    canGetBooklet: true,
    canGetAttendanceSheet: true,
    canGetCoverLetter: true,
    canGetConsolidatedMarkSheet: true,
  }),
}))

vi.mock('@/hooks/assessment/useUeMaterialPrint', () => ({
  useUeMaterialPrintPrograms: () => ({
    data: [{ programGuid: 'program-1', programName: 'Programme One' }],
    isLoading: false,
  }),
  useUeMaterialPrintSemesters: () => ({
    data: [{ semesterGuid: 'semester-1', semName: 'Semester One' }],
    isLoading: false,
  }),
  useUeQuestionPrintCourseUnits: () => ({
    data: [{
      courseUnitGuid: 'unit-1',
      courseUnitCode: 'UNIT-1',
      courseUnitName: 'Theory Unit',
      allowedUeTypes: [0],
    }],
    isLoading: false,
  }),
  useUeMaterialPrintProgramUnits: () => ({
    data: [{
      courseUnitGuid: 'unit-1',
      semesterGuid: 'semester-1',
      courseUnitCode: 'UNIT-1',
      courseUnitName: 'Theory Unit',
      unitTypeName: 'Theory',
    }],
    isLoading: false,
  }),
  usePrintUeBooklet: () => mocks.idleMutation,
  useDownloadUeBookletPdf: () => mocks.idleMutation,
  useDownloadUeBookletAttendance: () => mocks.idleMutation,
  useDownloadUeBookletCover: () => mocks.idleMutation,
  useDownloadUeConsolidatedMarkSheet: () => mocks.idleMutation,
  usePrintUeQuestionTheory: () => mocks.idleMutation,
  useDownloadUeQuestionTheoryWord: () => mocks.idleMutation,
  useDownloadUeQuestionTheoryPdf: () => mocks.idleMutation,
  useDeleteUeQuestionTheory: () => mocks.idleMutation,
  useDownloadUeQuestionTheoryAnswerKey: () => mocks.ueAnswerKey,
  useDownloadUePracticalAnswerKey: () => mocks.idleMutation,
}))

vi.mock('@/hooks/assessment/useUePracticalPrint', () => ({
  usePrintUeQuestionPractical: () => mocks.idleMutation,
  useDownloadUeQuestionPracticalPdf: () => mocks.idleMutation,
  useDownloadUeQuestionPracticalWord: () => mocks.idleMutation,
  useDeleteUeQuestionPractical: () => mocks.idleMutation,
}))

vi.mock('@/hooks/assessment/useResitQuestionPrint', () => ({
  useResitScheduledUnits: () => mocks.scheduledUnitsQuery,
  usePrintResitTheory: () => mocks.idleMutation,
  useDownloadResitTheoryPdf: () => mocks.idleMutation,
  useDownloadResitTheoryWord: () => mocks.idleMutation,
  useDeleteResitTheory: () => mocks.idleMutation,
  useDownloadResitTheoryAnswerKey: () => mocks.resitAnswerKey,
  useDownloadResitPracticalAnswerKey: () => mocks.resitPracticalAnswerKey,
  usePrintResitPractical: () => mocks.idleMutation,
  useDownloadResitPracticalPdf: () => mocks.idleMutation,
  useDownloadResitPracticalWord: () => mocks.idleMutation,
  useDeleteResitPractical: () => mocks.idleMutation,
  usePrintResitBooklet: () => mocks.idleMutation,
  useDownloadResitBookletPdf: () => mocks.idleMutation,
  useDownloadResitBookletAttendance: () => mocks.idleMutation,
  useDownloadResitBookletCover: () => mocks.idleMutation,
  useDownloadResitBookletConsolidated: () => mocks.idleMutation,
}))

const answerKeyError = 'Answer key can be printed only after the exam has ended.'

beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState({}, '', '/')
  mocks.scheduledUnitsQuery = {
    data: [{
      courseUnitGuid: 'unit-1',
      unitCode: 'UNIT-1',
      unitName: 'Theory Unit',
      programGuid: 'program-1',
      programName: 'Programme One',
      semesterGuid: 'semester-1',
      semesterName: 'Semester One',
      theoryScheduled: true,
      practicalScheduled: false,
    }],
    isLoading: false,
    isError: false,
    isSuccess: true,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(),
  }
  const apiError = Object.assign(new Error('bad_request'), { errors: [answerKeyError] })
  mocks.ueAnswerKey.mutateAsync.mockRejectedValue(apiError)
  mocks.resitAnswerKey.mutateAsync.mockRejectedValue(apiError)
  mocks.resitPracticalAnswerKey.mutateAsync.mockRejectedValue(apiError)
})

async function selectPrintFilters(user: ReturnType<typeof renderUi>['user']) {
  await pickOption(user, /Select Programme/i, 'Programme One')
  await pickOption(user, /Select Semester/i, 'Semester One')
  await pickOption(user, /Select Course Unit/i, 'UNIT-1 - Theory Unit')
  await user.click(screen.getByRole('button', { name: 'Answer Key' }))
}

describe('answer-key error UI', () => {
  it('shows the backend error on the university exam print page', async () => {
    const { user } = renderUi(<UniversityExamQuestionPrintPage />)

    await selectPrintFilters(user)

    expect(await screen.findByText(answerKeyError)).toBeInTheDocument()
    expect(screen.getByText('Download Failed')).toBeInTheDocument()
    expect(mocks.ueAnswerKey.mutateAsync).toHaveBeenCalledTimes(1)
  })

  it('shows the backend error on the resit question print page', async () => {
    const { user } = renderUi(<ResitQuestionPrintPage />)

    await pickOption(user, /Select Programme/i, 'Programme One')
    await pickOption(user, /Select Semester/i, 'Semester One')
    await pickOption(user, /Select Course Unit/i, 'UNIT-1 - Theory Unit')
    await user.click(screen.getByRole('button', { name: 'Answer Key' }))

    expect(await screen.findByText(answerKeyError)).toBeInTheDocument()
    expect(screen.getByText('Download Failed')).toBeInTheDocument()
    expect(mocks.resitAnswerKey.mutateAsync).toHaveBeenCalledTimes(1)
  })

  it('lets the user select a course unit first and fills its program and semester', async () => {
    const sharedUnit = {
      courseUnitGuid: 'unit-shared',
      unitCode: 'UNIT-1',
      unitName: 'Shared Unit',
      theoryScheduled: true,
      practicalScheduled: false,
    }
    mocks.scheduledUnitsQuery.data = [
      {
        ...sharedUnit,
        programGuid: 'program-a',
        programName: 'Programme Alpha',
        semesterGuid: 'semester-a',
        semesterName: 'Semester Alpha',
      },
      {
        ...sharedUnit,
        programGuid: 'program-b',
        programName: 'Programme Beta',
        semesterGuid: 'semester-b',
        semesterName: 'Semester Beta',
      },
    ]

    const { user } = renderUi(<ResitQuestionPrintPage />)

    await pickOption(user, /Select Course Unit/i, 'UNIT-1 - Shared Unit')

    expect(shownIn('Programme')).toBe('Programme Alpha')
    expect(shownIn('Semester')).toBe('Semester Alpha')
    expect(shownIn('Course Unit')).toBe('UNIT-1 - Shared Unit')
    expect(screen.getByText(/This unit is applied under 2 programs/)).toBeInTheDocument()

    await pickOptionFor(user, 'Programme', 'Programme Beta')

    expect(shownIn('Semester')).toBe('Semester Beta')
    expect(shownIn('Course Unit')).toBe('UNIT-1 - Shared Unit')
    expect(screen.getByText(/This unit is applied under 2 programs/)).toBeInTheDocument()
  })

  it('prefills the first program for a shared unit and follows the selected program and semester', async () => {
    const sharedUnit = {
      courseUnitGuid: 'unit-shared',
      unitCode: 'UNIT-1',
      unitName: 'Shared Unit',
      theoryScheduled: true,
      practicalScheduled: false,
    }
    mocks.scheduledUnitsQuery.data = [
      {
        ...sharedUnit,
        programGuid: 'program-a',
        programName: 'Programme Alpha',
        semesterGuid: 'semester-a',
        semesterName: 'Semester Alpha',
      },
      {
        ...sharedUnit,
        programGuid: 'program-b',
        programName: 'Programme Beta',
        semesterGuid: 'semester-b',
        semesterName: 'Semester Beta',
        theoryScheduled: true,
        practicalScheduled: true,
      },
    ]
    window.history.replaceState({}, '', '/assessment/resit-question-print?courseUnitGuid=unit-shared&academicIntakeGuid=intake-1')

    const { user } = renderUi(<ResitQuestionPrintPage />)

    expect(await screen.findByText(/This unit is applied under 2 programs/)).toBeInTheDocument()
    expect(shownIn('Programme')).toBe('Programme Alpha')
    expect(shownIn('Semester')).toBe('Semester Alpha')
    expect(shownIn('Course Unit')).toBe('UNIT-1 - Shared Unit')

    await pickOptionFor(user, 'Programme', 'Programme Beta')

    expect(shownIn('Semester')).toBe('Semester Beta')
    expect(shownIn('Course Unit')).toBe('UNIT-1 - Shared Unit')
    expect(screen.getByText(/This unit is applied under 2 programs/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Practical' })).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Practical' }))
    await user.click(screen.getByRole('button', { name: 'Answer Key' }))
    expect(await screen.findByText(answerKeyError)).toBeInTheDocument()
    expect(mocks.resitPracticalAnswerKey.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({
      programGuid: 'program-b',
      semesterGuid: 'semester-b',
      courseUnitGuid: 'unit-shared',
      academicIntakeGuid: 'intake-1',
    }))
    expect(mocks.resitAnswerKey.mutateAsync).not.toHaveBeenCalled()
  })

  it('hides the shared-program note after selecting a different unit', async () => {
    mocks.scheduledUnitsQuery.data = [
      {
        courseUnitGuid: 'unit-shared',
        unitCode: 'UNIT-1',
        unitName: 'Shared Unit',
        programGuid: 'program-a',
        programName: 'Programme Alpha',
        semesterGuid: 'semester-a',
        semesterName: 'Semester Alpha',
        theoryScheduled: true,
        practicalScheduled: false,
      },
      {
        courseUnitGuid: 'unit-shared',
        unitCode: 'UNIT-1',
        unitName: 'Shared Unit',
        programGuid: 'program-b',
        programName: 'Programme Beta',
        semesterGuid: 'semester-b',
        semesterName: 'Semester Beta',
        theoryScheduled: true,
        practicalScheduled: false,
      },
      {
        courseUnitGuid: 'unit-unique',
        unitCode: 'UNIT-2',
        unitName: 'Unique Unit',
        programGuid: 'program-b',
        programName: 'Programme Beta',
        semesterGuid: 'semester-b',
        semesterName: 'Semester Beta',
        theoryScheduled: true,
        practicalScheduled: false,
      },
    ]
    window.history.replaceState({}, '', '/assessment/resit-question-print?courseUnitGuid=unit-shared')

    const { user } = renderUi(<ResitQuestionPrintPage />)

    expect(await screen.findByText(/This unit is applied under 2 programs/)).toBeInTheDocument()
    await pickOptionFor(user, 'Programme', 'Programme Beta')
    await pickOptionFor(user, 'Course Unit', 'UNIT-2 - Unique Unit')

    expect(screen.queryByText(/This unit is applied under 2 programs/)).not.toBeInTheDocument()
  })

  it('shows the scheduled-unit service error and lets the user retry', async () => {
    mocks.scheduledUnitsQuery.isError = true
    mocks.scheduledUnitsQuery.isSuccess = false
    mocks.scheduledUnitsQuery.error = Object.assign(new Error('bad_request'), {
      errors: ['Student details are unavailable right now. Please try again.'],
    })

    const { user } = renderUi(<ResitQuestionPrintPage />)

    expect(await screen.findByText('Student details are unavailable right now. Please try again.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(mocks.scheduledUnitsQuery.refetch).toHaveBeenCalledTimes(1)
  })

  it('shows an empty state when the active resit has no scheduled units', async () => {
    mocks.scheduledUnitsQuery.data = []

    renderUi(<ResitQuestionPrintPage />)

    expect(await screen.findByText('No scheduled course units')).toBeInTheDocument()
  })
})
