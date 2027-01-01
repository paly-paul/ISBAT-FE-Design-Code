import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MarkVerifyUePage from '@/app/assessment/mark-ue-verify/page'
import { AuthError } from '@/lib/api/client'
import { pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  permissions: { get: true, edit: true, save: true, verify: true } as Record<string, boolean>,
  apiGetUrls: [] as string[],
  apiPutCalls: [] as Array<{ path: string; body: unknown }>,
  apiPostCalls: [] as Array<{ path: string; body: unknown }>,
  intakes: [] as Array<{
    intakeGuid: string
    intakeCode: number
    description: string
    currentIntake: boolean
    currentAdmissionIntake: boolean
  }>,
  unitsByIntake: {} as Record<string, Array<{
    courseUnitGuid: string
    unitCode: string
    unitName: string
    programGuid: string
    programName: string
    semesterGuid: string
    semesterName: string
    theoryExamGuid: string | null
    practicalExamGuid: string | null
  }>>,
  gridByExam: {} as Record<string, unknown>,
  putError: null as unknown,
  verifyError: null as unknown,
  notFoundMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  notFound: () => state.notFoundMock(),
  usePathname: () => '/assessment/mark-ue-verify',
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => state.permissions,
}))

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')
  return {
    ...actual,
    apiGet: vi.fn(async (path: string) => {
      state.apiGetUrls.push(path)
      if (path === '/api/v1/academic/intakes/dropdown') {
        return state.intakes
      }
      if (path.startsWith('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=')) {
        const intakeGuid = new URLSearchParams(path.split('?')[1]).get('intakeGuid') ?? ''
        return state.unitsByIntake[intakeGuid] ?? []
      }
      if (path.startsWith('/api/v1/assessment/ue-detailed-marks/')) {
        const guid = path.replace('/api/v1/assessment/ue-detailed-marks/', '')
        const entry = state.gridByExam[guid]
        if (entry instanceof Error) throw entry
        return entry
      }
      throw new Error(`Unexpected apiGet URL: ${path}`)
    }),
    apiPut: vi.fn(async (path: string, body: unknown) => {
      state.apiPutCalls.push({ path, body })
      if (state.putError) throw state.putError
      return {
        studentGuid: 'stu-1',
        matchingCode: 'MC101',
        sectionAMark: 15,
        sectionBMark: 45,
        sectionCMark: 18,
        recordMark: null,
        codingMark: null,
        outputMark: null,
        vivaMark: null,
        synopsisMark: null,
        reviewMark: null,
        methodologyMark: null,
        analysisMark: null,
        totalMark: 78,
      }
    }),
    apiPost: vi.fn(async (path: string, body: unknown) => {
      state.apiPostCalls.push({ path, body })
      if (state.verifyError) throw state.verifyError
      return { universityExamGuid: 'exam-bae-th', isVerified: true }
    }),
  }
})

function sampleGrid(overrides: Record<string, unknown> = {}) {
  return {
    universityExamGuid: 'exam-bae-th',
    courseUnitName: 'BAE1101 - Mathematical Economics',
    layout: 0,
    isVerified: false,
    examRuleTotalMark: 100,
    maxMarks: {
      sectionAMax: 20, sectionBMax: 60, sectionCMax: 20,
      recordMax: null, codingMax: null, outputMax: null, vivaMax: null,
      synopsisMax: null, reviewMax: null, methodologyMax: null, analysisMax: null,
    },
    rows: [
      {
        studentGuid: 'stu-1',
        matchingCode: 'MC101',
        isAbsent: false,
        sectionAMark: 12,
        sectionBMark: 40,
        sectionCMark: 15,
        recordMark: null,
        codingMark: null,
        outputMark: null,
        vivaMark: null,
        synopsisMark: null,
        reviewMark: null,
        methodologyMark: null,
        analysisMark: null,
        totalMark: 67,
      },
    ],
    ...overrides,
  }
}

describe('MarkVerifyUePage (/assessment/mark-ue-verify)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, edit: true, save: true, verify: true }
    state.apiGetUrls = []
    state.apiPutCalls = []
    state.apiPostCalls = []
    state.putError = null
    state.verifyError = null
    state.intakes = [
      { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
      { intakeGuid: 'int-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
      { intakeGuid: 'int-20261', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
      { intakeGuid: 'int-20252', intakeCode: 20252, description: 'Fall 2025', currentIntake: false, currentAdmissionIntake: false },
    ]
    state.unitsByIntake = {
      'int-20262': [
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
      'int-20261': [
        {
          courseUnitGuid: 'cu-prev',
          unitCode: 'ENG1100',
          unitName: 'Communication Skills',
          programGuid: 'prog-ae',
          programName: 'Bachelor of Science in Applied Economics - F24',
          semesterGuid: 'sem-1',
          semesterName: 'Year One - Semester One',
          theoryExamGuid: 'exam-prev-th',
          practicalExamGuid: null,
        },
      ],
    }
    state.gridByExam = {
      'exam-bae-th': sampleGrid(),
      'exam-cs-th': sampleGrid({ universityExamGuid: 'exam-cs-th', courseUnitName: 'CSC1101 Theory' }),
      'exam-cs-pr': sampleGrid({
        universityExamGuid: 'exam-cs-pr',
        courseUnitName: 'CSC1101 Practical',
        layout: 1,
        maxMarks: {
          sectionAMax: null, sectionBMax: null, sectionCMax: null,
          recordMax: 25, codingMax: 25, outputMax: 25, vivaMax: 25,
          synopsisMax: null, reviewMax: null, methodologyMax: null, analysisMax: null,
        },
      }),
      'exam-it-pr': sampleGrid({
        universityExamGuid: 'exam-it-pr',
        courseUnitName: 'CSC1101 Practical IT',
        layout: 1,
        maxMarks: {
          sectionAMax: null, sectionBMax: null, sectionCMax: null,
          recordMax: 25, codingMax: 25, outputMax: 25, vivaMax: 25,
          synopsisMax: null, reviewMax: null, methodologyMax: null, analysisMax: null,
        },
      }),
      'exam-verified-th': sampleGrid({
        universityExamGuid: 'exam-verified-th',
        isVerified: true,
        examRuleTotalMark: 70,
      }),
    }
  })

  it('calls ue-mark-verify/scheduled-units with Current intake and omits legacy endpoints', async () => {
    renderUi(<MarkVerifyUePage />)

    await screen.findByText('No scheduled exams') .catch(() => null)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/academic/intakes/dropdown')
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20262')
    })

    expect(state.apiGetUrls.some(u => u.includes('/ue-detailed-marks/scheduled-units'))).toBe(false)
    expect(state.apiGetUrls.some(u => u.includes('/ue-attendance/'))).toBe(false)
    expect(state.apiGetUrls.some(u => u.includes('/ue-mark-import/'))).toBe(false)
    expect(shownIn('Intake')).toBe('Fall 2026 (Current)')
  })

  it('leaves Intake empty and never calls scheduled-units when no intake has currentIntake=true', async () => {
    state.intakes = [
      { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
      { intakeGuid: 'int-20261', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
    ]

    renderUi(<MarkVerifyUePage />)

    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/academic/intakes/dropdown')
    })
    expect(state.apiGetUrls.some(u => u.includes('scheduled-units'))).toBe(false)
    expect(shownIn('Intake')).toBe('— Select Intake —')
  })

  it('shows "No scheduled exams" when scheduled-units returns empty array', async () => {
    state.unitsByIntake['int-20262'] = []

    renderUi(<MarkVerifyUePage />)

    await vi.waitFor(() => {
      expect(shownIn('Course Unit')).toBe('No scheduled exams')
      expect(shownIn('Programme')).toBe('No scheduled exams')
    })
  })

  it('always renders Theory / Practical radio buttons, enables only non-null exam guids, and auto-selects single part', async () => {
    const { user } = renderUi(<MarkVerifyUePage />)

    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20262')
    })

    // Before selecting a unit: both radio buttons are shown and disabled
    const theoryRadio = screen.getByRole('radio', { name: 'Theory' })
    const practicalRadio = screen.getByRole('radio', { name: 'Practical' })
    expect(theoryRadio).toBeDisabled()
    expect(practicalRadio).toBeDisabled()

    // Theory-only unit: Theory enabled & checked, Practical disabled
    await pickOptionFor(user, 'Course Unit', 'BAE1101 - Mathematical Economics')
    expect(theoryRadio).toBeEnabled()
    expect(theoryRadio).toBeChecked()
    expect(practicalRadio).toBeDisabled()
    expect(practicalRadio).not.toBeChecked()

    // Click Clear before picking another Course Unit (Step 9)
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(theoryRadio).toBeDisabled()
    expect(practicalRadio).toBeDisabled()

    // Combined unit under CS: both enabled, Theory checked
    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')
    expect(screen.getByText('This unit is under 2 programs')).toBeInTheDocument()
    expect(theoryRadio).toBeEnabled()
    expect(practicalRadio).toBeEnabled()
    expect(theoryRadio).toBeChecked()

    // Switch to Practical on combined unit and verify Show Mark Sheet loads practicalExamGuid
    await user.click(practicalRadio)
    expect(practicalRadio).toBeChecked()
    await user.click(screen.getByRole('button', { name: /Show Mark Sheet/i }))
    expect(await screen.findByText('CSC1101 Practical')).toBeInTheDocument()
    await user.click(theoryRadio)
    expect(screen.queryByText('CSC1101 Practical')).not.toBeInTheDocument()

    // Switch Programme to IT (only practicalExamGuid): Practical enabled & checked, Theory disabled, unit kept
    await pickOptionFor(user, 'Programme', 'Bachelor of Information Technology')
    expect(shownIn('Course Unit')).toBe('CSC1101 - Programming Fundamentals')
    expect(shownIn('Semester')).toBe('Year One - Semester Two')
    expect(theoryRadio).toBeDisabled()
    expect(practicalRadio).toBeEnabled()
    expect(practicalRadio).toBeChecked()

    // Switch Programme to AE (does NOT offer CSC1101): clears Semester and Course Unit
    await pickOptionFor(user, 'Programme', 'Bachelor of Science in Applied Economics - F24')
    expect(shownIn('Semester')).toBe('— Select Semester —')
    expect(shownIn('Course Unit')).toBe('— Select Course Unit —')
    expect(theoryRadio).toBeDisabled()
    expect(practicalRadio).toBeDisabled()
  })

  it('supports Program-first flow, clears Course Unit on Semester change, and verifies exam after confirmation', async () => {
    state.unitsByIntake['int-20262'].push({
      courseUnitGuid: 'cu-cs-2',
      unitCode: 'CSC1202',
      unitName: 'Data Structures',
      programGuid: 'prog-cs',
      programName: 'Bachelor of Science in Computer Science',
      semesterGuid: 'sem-2',
      semesterName: 'Year One - Semester Two',
      theoryExamGuid: 'exam-cs2-th',
      practicalExamGuid: null,
    })
    const { user } = renderUi(<MarkVerifyUePage />)

    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20262')
    })

    await pickOptionFor(user, 'Programme', 'Bachelor of Science in Computer Science')
    await pickOptionFor(user, 'Semester', 'Year One - Semester One')
    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')

    // Changing Semester clears Course Unit
    await pickOptionFor(user, 'Semester', 'Year One - Semester Two')
    expect(shownIn('Course Unit')).toBe('— Select Course Unit —')

    await pickOptionFor(user, 'Programme', 'Bachelor of Science in Applied Economics - F24')
    await pickOptionFor(user, 'Semester', 'Year One - Semester One')
    await pickOptionFor(user, 'Course Unit', 'BAE1101 - Mathematical Economics')
    await user.click(screen.getByRole('button', { name: /Show Mark Sheet/i }))
    await screen.findByText('MC101')

    // Cancel verify confirmation does not call POST .../verify
    await user.click(screen.getByRole('button', { name: /^Verify$/i }))
    const dialog1 = await screen.findByRole('dialog')
    await user.click(within(dialog1).getByRole('button', { name: 'No' }))
    expect(state.apiPostCalls).toHaveLength(0)

    // Confirm verify calls POST .../verify, shows success popup, and clears selection
    await user.click(screen.getByRole('button', { name: /^Verify$/i }))
    const dialog2 = await screen.findByRole('dialog')
    await user.click(within(dialog2).getByRole('button', { name: /^Verify$/i }))
    expect(state.apiPostCalls).toEqual([
      { path: '/api/v1/assessment/ue-detailed-marks/exam-bae-th/verify', body: {} },
    ])
    expect(await screen.findByText('Record verified successfully')).toBeInTheDocument()
    expect(shownIn('Programme')).toBe('— Select Programme —')
    expect(shownIn('Course Unit')).toBe('— Select Course Unit —')
  })

  it('calls notFound and skips scheduled-units when user lacks get permission', () => {
    state.permissions = { get: false, edit: false, verify: false }
    renderUi(<MarkVerifyUePage />)
    expect(state.notFoundMock).toHaveBeenCalled()
    expect(state.apiGetUrls.some(u => u.includes('scheduled-units'))).toBe(false)
  })

  it('resets selections cleanly on Intake/Semester/Clear while keeping selected Intake on Clear, and searches 650+ units', async () => {
    state.unitsByIntake['int-20262'] = [
      ...state.unitsByIntake['int-20262'],
      ...Array.from({ length: 650 }, (_, idx) => ({
        courseUnitGuid: `cu-extra-${idx}`,
        unitCode: `EXT${1000 + idx}`,
        unitName: `Extra Unit ${idx}`,
        programGuid: 'prog-ae',
        programName: 'Bachelor of Science in Applied Economics - F24',
        semesterGuid: 'sem-1',
        semesterName: 'Year One - Semester One',
        theoryExamGuid: `exam-extra-${idx}`,
        practicalExamGuid: null,
      })),
    ]

    const { user } = renderUi(<MarkVerifyUePage />)

    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20262')
    })

    // Switch to Previous intake -> picks unit there -> click Clear -> stays on Previous intake
    await pickOptionFor(user, 'Intake', 'Spring 2026')
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20261')
    })
    await pickOptionFor(user, 'Course Unit', 'ENG1100 - Communication Skills')
    expect(shownIn('Programme')).toBe('Bachelor of Science in Applied Economics - F24')

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(shownIn('Intake')).toBe('Spring 2026')
    expect(shownIn('Programme')).toBe('— Select Programme —')
    expect(shownIn('Course Unit')).toBe('— Select Course Unit —')

    // Switch back to Current intake and search inside 650+ units list
    await pickOptionFor(user, 'Intake', 'Fall 2026 (Current)')
    const unitField = screen.getByText((_, el) => !!el && el.classList.contains('lbl') && el.textContent?.includes('Course Unit')).closest('.fg') as HTMLElement
    await user.click(within(unitField).getAllByRole('button')[0])
    const drop = document.querySelector('.ss-drop') as HTMLElement
    const searchInput = within(drop).getByPlaceholderText('Search…')
    await user.type(searchInput, 'EXT1649')
    expect(within(drop).getByTitle('EXT1649 - Extra Unit 649')).toBeInTheDocument()
  })

  it('hides Edit and Verify when exam is already verified or user lacks permissions', async () => {
    state.unitsByIntake['int-20262'][0].theoryExamGuid = 'exam-verified-th'
    const { user, unmount } = renderUi(<MarkVerifyUePage />)

    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20262')
    })

    await pickOptionFor(user, 'Course Unit', 'BAE1101 - Mathematical Economics')
    await user.click(screen.getByRole('button', { name: /Show Mark Sheet/i }))

    await screen.findByText('MC101')
    expect(screen.getByText('Verified')).toBeInTheDocument()
    expect(screen.getByText('70')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Verify/i })).not.toBeInTheDocument()
    unmount()

    // Lacking verify/edit permissions hides both buttons even on unverified exam
    state.apiGetUrls = []
    state.permissions = { get: true, edit: false, verify: false }
    state.unitsByIntake['int-20262'][0].theoryExamGuid = 'exam-bae-th'
    const view2 = renderUi(<MarkVerifyUePage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20262')
    })
    await pickOptionFor(view2.user, 'Course Unit', 'BAE1101 - Mathematical Economics')
    await view2.user.click(screen.getByRole('button', { name: /Show Mark Sheet/i }))
    await screen.findByText('MC101')
    expect(screen.queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Verify/i })).not.toBeInTheDocument()
  })

  it('handles attendance_not_taken, no_marks_entered, already_verified (as info), and exam_verified (reload) using errors[0]', async () => {
    state.gridByExam['exam-bae-th'] = new AuthError(
      'attendance_not_taken',
      'Attendance has not been recorded for this UE exam yet.',
      ['Attendance has not been recorded for this UE exam yet.'],
      400,
    )

    const { user } = renderUi(<MarkVerifyUePage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-mark-verify/scheduled-units?intakeGuid=int-20262')
    })

    await pickOptionFor(user, 'Course Unit', 'BAE1101 - Mathematical Economics')
    await user.click(screen.getByRole('button', { name: /Show Mark Sheet/i }))
    expect(await screen.findByText('Attendance has not been recorded for this UE exam yet.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()

    // Now provide valid sheet and test exam_verified on PUT (shows errors[0] + reloads grid)
    state.gridByExam['exam-bae-th'] = sampleGrid()
    await user.click(screen.getByRole('button', { name: /Show Mark Sheet/i }))
    await screen.findByText('MC101')

    const getsBeforeSave = state.apiGetUrls.filter(u => u.endsWith('/exam-bae-th')).length
    state.gridByExam['exam-bae-th'] = sampleGrid({ isVerified: true })
    state.putError = new AuthError(
      'exam_verified',
      'Envelope fallback',
      ['Exam was verified by another reviewer.'],
      409,
    )
    await user.click(screen.getByRole('button', { name: /Edit/i }))
    await user.click(screen.getByRole('button', { name: 'Update' }))
    expect(await screen.findByText('Exam was verified by another reviewer.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try Again' }))
    await vi.waitFor(() => {
      expect(state.apiGetUrls.filter(u => u.endsWith('/exam-bae-th')).length).toBeGreaterThan(getsBeforeSave)
    })

    // Test no_marks_entered on Verify -> shows "Please enter marks before proceeding"
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    state.gridByExam['exam-cs-th'] = sampleGrid({ universityExamGuid: 'exam-cs-th' })
    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')
    await user.click(screen.getByRole('button', { name: /Show Mark Sheet/i }))
    await screen.findByText('MC101')

    state.verifyError = new AuthError('no_marks_entered', 'Backend message', ['Backend message'], 400)
    await user.click(screen.getByRole('button', { name: /^Verify$/i }))
    const confirmDialog = await screen.findByRole('dialog')
    await user.click(within(confirmDialog).getByRole('button', { name: /^Verify$/i }))
    expect(await screen.findByText('Please enter marks before proceeding')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try Again' }))

    // Test already_verified -> shown as information dialog (OK, NOT Try Again failure)
    state.verifyError = new AuthError(
      'already_verified',
      'Fallback msg',
      ['This exam is already verified cleanly from server.'],
      409,
    )
    await user.click(screen.getByRole('button', { name: /^Verify$/i }))
    const confirmDialog2 = await screen.findByRole('dialog')
    await user.click(within(confirmDialog2).getByRole('button', { name: /^Verify$/i }))

    expect(await screen.findByText('This exam is already verified cleanly from server.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Try Again/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^OK$/i }))
  })
})
