import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MarkEntryUePage from '@/app/assessment/mark-ue/page'
import { pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  intakes: [
    { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
    { intakeGuid: 'int-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
    { intakeGuid: 'int-20261', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
    { intakeGuid: 'int-20252', intakeCode: 20252, description: 'Fall 2025', currentIntake: false, currentAdmissionIntake: false },
  ],
  scheduledUnits: [
    {
      courseUnitGuid: 'cu-bae',
      unitCode: 'BAE1101',
      unitName: 'Mathematical Economics',
      programGuid: 'prog-ae',
      programName: 'Bachelor of Science in Applied Economics - F24',
      semesterGuid: 'sem-1',
      semesterName: 'Year One - Semester One',
      theoryExamGuid: 'exam-bae-th',
      practicalExamGuid: null,
    },
    {
      courseUnitGuid: 'cu-shared',
      unitCode: 'CSC1101',
      unitName: 'Programming Fundamentals',
      programGuid: 'prog-cs',
      programName: 'Bachelor of Science in Computer Science',
      semesterGuid: 'sem-1',
      semesterName: 'Year One - Semester One',
      theoryExamGuid: 'exam-cs-th',
      practicalExamGuid: 'exam-cs-pr',
    },
    {
      courseUnitGuid: 'cu-shared',
      unitCode: 'CSC1101',
      unitName: 'Programming Fundamentals',
      programGuid: 'prog-it',
      programName: 'Bachelor of Information Technology',
      semesterGuid: 'sem-2',
      semesterName: 'Year One - Semester Two',
      theoryExamGuid: null,
      practicalExamGuid: 'exam-it-pr',
    },
  ],
  lastSheetGuid: null as string | null,
}))

vi.mock('next/navigation', () => ({
  notFound: vi.fn(),
  usePathname: () => '/assessment/mark-ue',
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({ get: true, save: true, edit: true, verify: true }),
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: state.intakes, isLoading: false }),
}))

vi.mock('@/hooks/assessment/useUeMarks', () => ({
  useScheduledUeUnits: (intakeGuid: string) => ({
    data: intakeGuid ? state.scheduledUnits : [],
    isLoading: false,
    isFetching: false,
  }),
  useUeDetailedMarks: (guid: string | null) => {
    state.lastSheetGuid = guid
    return {
      data: guid
        ? {
            universityExamGuid: guid,
            courseUnitName: 'Mock Unit',
            layout: 'Theory' as const,
            maxMarks: {
              sectionAMax: 20, sectionBMax: 60, sectionCMax: 20,
              recordMax: null, codingMax: null, outputMax: null, vivaMax: null,
              synopsisMax: null, reviewMax: null, methodologyMax: null, analysisMax: null,
            },
            examRuleTotalMark: 100,
            isVerified: false,
            rows: [],
          }
        : undefined,
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    }
  },
  useSaveUeMark: () => ({ mutate: vi.fn(), isPending: false }),
  useVerifyUeMarks: () => ({ mutate: vi.fn(), isPending: false }),
}))

describe('UeMarkSheet (/assessment/mark-ue)', () => {
  beforeEach(() => {
    state.lastSheetGuid = null
    state.scheduledUnits = [
      {
        courseUnitGuid: 'cu-bae',
        unitCode: 'BAE1101',
        unitName: 'Mathematical Economics',
        programGuid: 'prog-ae',
        programName: 'Bachelor of Science in Applied Economics - F24',
        semesterGuid: 'sem-1',
        semesterName: 'Year One - Semester One',
        theoryExamGuid: 'exam-bae-th',
        practicalExamGuid: null,
      },
      {
        courseUnitGuid: 'cu-shared',
        unitCode: 'CSC1101',
        unitName: 'Programming Fundamentals',
        programGuid: 'prog-cs',
        programName: 'Bachelor of Science in Computer Science',
        semesterGuid: 'sem-1',
        semesterName: 'Year One - Semester One',
        theoryExamGuid: 'exam-cs-th',
        practicalExamGuid: 'exam-cs-pr',
      },
      {
        courseUnitGuid: 'cu-shared',
        unitCode: 'CSC1101',
        unitName: 'Programming Fundamentals',
        programGuid: 'prog-it',
        programName: 'Bachelor of Information Technology',
        semesterGuid: 'sem-2',
        semesterName: 'Year One - Semester Two',
        theoryExamGuid: null,
        practicalExamGuid: 'exam-it-pr',
      },
    ]
  })

  it('shows only Current and highest-lower Previous intake, defaulting to Current', async () => {
    const { user } = renderUi(<MarkEntryUePage />)

    expect(shownIn('Intake')).toBe('Fall 2026 (Current)')

    await user.click(within(screen.getByText('Intake').closest('.fg') as HTMLElement).getAllByRole('button')[0])
    const drop = document.querySelector('.ss-drop') as HTMLElement
    expect(within(drop).getByTitle('Fall 2026 (Current)')).toBeInTheDocument()
    expect(within(drop).getByTitle('Spring 2026')).toBeInTheDocument()
    expect(within(drop).queryByTitle('Spring 2027')).not.toBeInTheDocument()
    expect(within(drop).queryByTitle('Fall 2025')).not.toBeInTheDocument()
  })

  it('supports Course Unit first with multi-program note, keeps unit on Program change, and loads exam GUID directly', async () => {
    const { user } = renderUi(<MarkEntryUePage />)

    // Course Unit first -> auto-fills first matching Program & Semester and shows multi-program note
    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')
    expect(shownIn('Programme')).toBe('Bachelor of Science in Computer Science')
    expect(shownIn('Semester')).toBe('Year One - Semester One')
    expect(screen.getByText('This unit is under 2 programs')).toBeInTheDocument()

    // Combined unit (both theory & practical non-null) shows Report Type toggle
    expect(screen.getByRole('radio', { name: 'Theory' })).toBeChecked()

    // Switching Program keeps Course Unit selected, updates Semester, and auto-selects Practical-only exam
    await pickOptionFor(user, 'Programme', 'Bachelor of Information Technology')
    expect(shownIn('Course Unit')).toBe('CSC1101 - Programming Fundamentals')
    expect(shownIn('Semester')).toBe('Year One - Semester Two')
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Show Mark Sheet/i }))
    expect(state.lastSheetGuid).toBe('exam-it-pr')
  })

  it('shows "No scheduled exams" when scheduled-units returns empty', () => {
    state.scheduledUnits = []
    renderUi(<MarkEntryUePage />)
    expect(shownIn('Course Unit')).toBe('No scheduled exams')
    expect(shownIn('Programme')).toBe('No scheduled exams')
  })
})
