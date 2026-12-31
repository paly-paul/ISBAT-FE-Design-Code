import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UniversityExamMaterialPrintPage from '@/app/assessment/university-exam-material-print/page'
import { AuthError } from '@/lib/api/client'
import { MenuNode } from '@/lib/api/users/menu'
import { pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  menu: [] as MenuNode[],
  apiGetUrls: [] as string[],
  apiPostCalls: [] as Array<{ path: string; body: unknown }>,
  apiDeleteUrls: [] as string[],
  apiBlobUrls: [] as string[],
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
    theory: {
      universityExamGuid: string
      examDate: string | null
      startTime: string | null
      endTime: string | null
    } | null
    practical: {
      universityExamGuid: string
      examDate: string | null
      startTime: string | null
      endTime: string | null
    } | null
  }>>,
  blobError: null as unknown,
  postError: null as unknown,
  deleteError: null as unknown,
}))

vi.mock('@/hooks/users/useMenu', () => ({
  useMenu: () => ({
    data: { menu: state.menu },
    isLoading: false,
    isError: false,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/assessment/university-exam-material-print',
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
      if (path.startsWith('/api/v1/assessment/ue-material-print/scheduled-units?intakeGuid=')) {
        const intakeGuid = new URLSearchParams(path.split('?')[1]).get('intakeGuid') ?? ''
        return state.unitsByIntake[intakeGuid] ?? []
      }
      throw new Error(`Unexpected apiGet URL: ${path}`)
    }),
    apiPostWithMessage: vi.fn(async (path: string, body: unknown) => {
      state.apiPostCalls.push({ path, body })
      if (state.postError) throw state.postError
      if (path === '/api/v1/assessment/ue-booklet') {
        return {
          data: { confirmationRequired: false, wasReprint: false, totalStudentCount: 12, addedStudentCount: 12 },
          message: 'Booklet printed.',
        }
      }
      return { data: { outcome: 'Printed' }, message: 'Question paper printed.' }
    }),
    apiGetBlob: vi.fn(async (path: string) => {
      state.apiBlobUrls.push(path)
      if (state.blobError) throw state.blobError
      return { blob: new Blob(['ok']), filename: 'test.pdf' }
    }),
    apiDeleteWithMessage: vi.fn(async (path: string) => {
      state.apiDeleteUrls.push(path)
      if (state.deleteError) throw state.deleteError
      if (path.includes('confirm=true')) {
        return { data: true, message: 'Deleted successfully......!' }
      }
      return { data: false, message: 'You are about to delete this QP set. Do you want to continue?' }
    }),
  }
})

function buildMenu(opts: {
  materialOnly?: boolean
  theory?: Record<string, boolean>
  practical?: Record<string, boolean>
  project?: Record<string, boolean>
} = {}): MenuNode[] {
  const matLeaf: MenuNode = {
    name: 'University Exam Material Print',
    icon: 'printer',
    url: '/assessment/university-exam-material-print',
    permissions: {
      get: true,
      print: true,
      delete: true,
      printbooklet: true,
      getbooklet: true,
    },
    children: [],
  }
  const leaves: MenuNode[] = [matLeaf]
  if (!opts.materialOnly) {
    if (opts.theory !== undefined) {
      leaves.push({
        name: 'University Exam Theory QP Print',
        icon: 'printer',
        url: '/assessment/university-exam-question-print',
        permissions: opts.theory,
        children: [],
      })
    }
    if (opts.practical !== undefined) {
      leaves.push({
        name: 'UE Practical QP Print',
        icon: 'printer',
        url: '/assessment/university-exam-practical-qp-print',
        permissions: opts.practical,
        children: [],
      })
    }
    if (opts.project !== undefined) {
      leaves.push({
        name: 'UE Project Booklet Print',
        icon: 'printer',
        url: '/assessment/university-exam-project-booklet-print',
        permissions: opts.project,
        children: [],
      })
    }
  }
  return [{
    name: 'Assessment',
    icon: 'clipboard',
    url: null,
    permissions: null,
    children: [{ name: 'UE', icon: null, url: null, permissions: null, children: leaves }],
  }]
}

describe('UniversityExamMaterialPrintPage (/assessment/university-exam-material-print)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-07T08:00:00+03:00'))
    window.URL.createObjectURL = vi.fn(() => 'blob:mock')
    window.URL.revokeObjectURL = vi.fn()

    state.blobError = null
    state.postError = null
    state.deleteError = null
    state.apiGetUrls = []
    state.apiPostCalls = []
    state.apiDeleteUrls = []
    state.apiBlobUrls = []
    state.menu = buildMenu({
      theory: { get: true, delete: true, getanswerkey: true, getattendancesheet: true, getcoverletter: true, getconsolidatedmarksheet: true },
      practical: { get: true, delete: true, getanswerkey: true, getattendancesheet: true, getcoverletter: true, getconsolidatedmarksheet: true },
      project: { get: true, print: true, getattendancesheet: true, getcoverletter: true, getconsolidatedmarksheet: true },
    })
    state.intakes = [
      { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
      { intakeGuid: 'int-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
      { intakeGuid: 'int-20261', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
    ]
    state.unitsByIntake = {
      'int-20262': [
        {
          courseUnitGuid: 'cu-future',
          unitCode: 'BAE2115',
          unitName: 'Computer Skills for Economists',
          programGuid: 'prog-ae',
          programName: 'Bachelor of Science in Applied Economics - F24',
          semesterGuid: 'sem-1',
          semesterName: 'Year Two - Semester One',
          theory: {
            universityExamGuid: 'ex-bae-th',
            examDate: '2026-12-07T00:00:00',
            startTime: '10:00:00',
            endTime: '13:00:00',
          },
          practical: {
            universityExamGuid: 'ex-bae-pr',
            examDate: '2026-12-08T00:00:00',
            startTime: '10:00:00',
            endTime: '13:00:00',
          },
        },
        {
          courseUnitGuid: 'cu-shared',
          unitCode: 'CSC1101',
          unitName: 'Programming Fundamentals',
          programGuid: 'prog-cs',
          programName: 'Bachelor of Science in Computer Science',
          semesterGuid: 'sem-1',
          semesterName: 'Year One - Semester One',
          theory: {
            universityExamGuid: 'ex-cs-th',
            examDate: '2026-12-06T00:00:00',
            startTime: '10:00:00',
            endTime: '13:00:00',
          },
          practical: null,
        },
        {
          courseUnitGuid: 'cu-shared',
          unitCode: 'CSC1101',
          unitName: 'Programming Fundamentals',
          programGuid: 'prog-it',
          programName: 'Bachelor of Information Technology',
          semesterGuid: 'sem-2',
          semesterName: 'Year One - Semester Two',
          theory: {
            universityExamGuid: 'ex-it-th',
            examDate: null,
            startTime: null,
            endTime: null,
          },
          practical: null,
        },
      ],
      'int-20261': [
        {
          courseUnitGuid: 'cu-prev',
          unitCode: 'ENG1101',
          unitName: 'Communication Skills',
          programGuid: 'prog-ae',
          programName: 'Bachelor of Science in Applied Economics - F24',
          semesterGuid: 'sem-1',
          semesterName: 'Year One - Semester One',
          theory: {
            universityExamGuid: 'ex-prev-th',
            examDate: null,
            startTime: null,
            endTime: null,
          },
          practical: null,
        },
      ],
    }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('uses Intake (Current + Previous) + ue-material-print/scheduled-units and shows non-null Theory/Practical radios + Clear + multi-program note', async () => {
    const { user } = renderUi(<UniversityExamMaterialPrintPage />)

    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/academic/intakes/dropdown')
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-material-print/scheduled-units?intakeGuid=int-20262')
    })
    expect(state.apiGetUrls.some(u => u.includes('/ue-question-print/course-units'))).toBe(false)
    expect(shownIn('Intake')).toBe('Fall 2026 (Current)')

    // Unit first on multi-program Theory-only unit -> fills Program & Semester, shows note, renders ONLY Theory radio
    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')
    expect(shownIn('Programme')).toBe('Bachelor of Science in Computer Science')
    expect(shownIn('Semester')).toBe('Year One - Semester One')
    expect(screen.getByText('This unit is under 2 programs')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Theory' })).toBeChecked()
    expect(screen.queryByRole('radio', { name: 'Practical' })).not.toBeInTheDocument()

    // Switch Programme -> keeps Course Unit, updates Semester
    await pickOptionFor(user, 'Programme', 'Bachelor of Information Technology')
    expect(shownIn('Course Unit')).toBe('CSC1101 - Programming Fundamentals')
    expect(shownIn('Semester')).toBe('Year One - Semester Two')

    // Clear resets Programme/Semester/Unit while preserving Intake
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(shownIn('Intake')).toBe('Fall 2026 (Current)')
    expect(shownIn('Programme')).toBe('— Select Programme —')
    expect(shownIn('Course Unit')).toBe('— Select Course Unit —')
  })

  it('enforces Section 4 time windows, Previous intake Booklet lock, and routes Theory vs Practical buttons', async () => {
    const { user } = renderUi(<UniversityExamMaterialPrintPage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-material-print/scheduled-units?intakeGuid=int-20262')
    })

    // 1. Before start (08:00 EAT vs 10:00-13:00 EAT): QP Print + QP Delete enabled, Answer Key disabled
    await pickOptionFor(user, 'Course Unit', 'BAE2115 - Computer Skills for Economists')
    expect(screen.getByRole('radio', { name: 'Theory' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Practical' })).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'QP Print' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'QP Delete' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Word' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Answer Key' })).toBeDisabled()

    // Switch radio to Practical -> routes QP Print & PDF & Answer Key to practical endpoints
    await user.click(screen.getByRole('radio', { name: 'Practical' }))
    await user.click(screen.getByRole('button', { name: 'QP Print' }))
    expect(state.apiPostCalls).toContainEqual({
      path: '/api/v1/assessment/ue-question-print/practical',
      body: expect.objectContaining({ courseUnitGuid: 'cu-future', intakeGuid: 'int-20262' }),
    })
    await user.click(screen.getByRole('button', { name: 'Word' }))
    expect(state.apiBlobUrls.some(u => u.startsWith('/api/v1/assessment/ue-question-print/practical/word?'))).toBe(true)

    // Switch back to Theory for past exam CSC1101 (ended 2026-12-06 13:00 EAT):
    // QP Print & QP Delete disabled, PDF/Word stay enabled, Answer Key enabled!
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')
    expect(screen.getByRole('button', { name: 'QP Print' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'QP Delete' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Word' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Answer Key' })).toBeEnabled()

    // Previous intake disables Print Booklet while keeping Booklet PDF and downloads enabled
    await pickOptionFor(user, 'Intake', 'Spring 2026')
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-material-print/scheduled-units?intakeGuid=int-20261')
    })
    await pickOptionFor(user, 'Course Unit', 'ENG1101 - Communication Skills')
    expect(screen.getByRole('button', { name: /Print Booklet/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Booklet PDF/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Attendance Sheet/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Cover Letter/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Consolidated Mark Sheet/i })).toBeEnabled()
  })

  it('hides or disables Theory Delete, Answer Keys, Attendance, Cover Letter and Mark Sheet when user has only uematerialprint permissions', async () => {
    state.menu = buildMenu({ materialOnly: true })
    // Set clock past BAE2115 end so time isn't the reason Answer Key is disabled
    vi.setSystemTime(new Date('2026-12-09T15:00:00+03:00'))

    const { user } = renderUi(<UniversityExamMaterialPrintPage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-material-print/scheduled-units?intakeGuid=int-20262')
    })

    await pickOptionFor(user, 'Course Unit', 'BAE2115 - Computer Skills for Economists')

    // PDF, Word, Booklet PDF allowed for uematerialprint-only user
    expect(screen.getByRole('button', { name: 'PDF' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Word' })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Booklet PDF/i })).toBeEnabled()

    // Theory Delete, Theory Answer Key, Attendance, Cover Letter, Consolidated Mark Sheet blocked (hidden or disabled)
    const isHiddenOrDisabled = (name: RegExp) => {
      const btn = screen.queryByRole('button', { name })
      return !btn || (btn as HTMLButtonElement).disabled
    }
    expect(isHiddenOrDisabled(/^QP Delete$/i)).toBe(true)
    expect(isHiddenOrDisabled(/^Answer Key$/i)).toBe(true)
    expect(isHiddenOrDisabled(/Attendance Sheet/i)).toBe(true)
    expect(isHiddenOrDisabled(/Cover Letter/i)).toBe(true)
    expect(isHiddenOrDisabled(/Consolidated Mark Sheet/i)).toBe(true)

    // Switch to Practical on combined unit -> Practical QP Delete IS permitted by uematerialprint (though time-gated),
    // while Practical Answer Key still needs Practical QP Print (answer key) permission!
    await user.click(screen.getByRole('radio', { name: 'Practical' }))
    expect(isHiddenOrDisabled(/^Answer Key$/i)).toBe(true)
  })

  it('leaves Intake empty without currentIntake, shows "No scheduled exams" when empty, and searches 500+ units', async () => {
    state.intakes = [
      { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
    ]
    const v1 = renderUi(<UniversityExamMaterialPrintPage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/academic/intakes/dropdown')
    })
    expect(state.apiGetUrls.some(u => u.includes('scheduled-units'))).toBe(false)
    expect(shownIn('Intake')).toBe('— Select Intake —')
    v1.unmount()

    state.apiGetUrls = []
    state.intakes = [
      { intakeGuid: 'int-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
    ]
    state.unitsByIntake['int-20262'] = []
    const v2 = renderUi(<UniversityExamMaterialPrintPage />)
    await vi.waitFor(() => {
      expect(shownIn('Course Unit')).toBe('No scheduled exams')
      expect(shownIn('Programme')).toBe('No scheduled exams')
    })
    v2.unmount()

    // 520 scheduled units search check
    state.apiGetUrls = []
    state.unitsByIntake['int-20262'] = Array.from({ length: 520 }, (_, i) => ({
      courseUnitGuid: `cu-${i}`,
      unitCode: `MAT${1000 + i}`,
      unitName: `Material Unit ${i}`,
      programGuid: 'prog-ae',
      programName: 'Bachelor of Science in Applied Economics - F24',
      semesterGuid: 'sem-1',
      semesterName: 'Year Two - Semester One',
      theory: { universityExamGuid: `ex-${i}`, examDate: null, startTime: null, endTime: null },
      practical: null,
    }))
    const { user } = renderUi(<UniversityExamMaterialPrintPage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-material-print/scheduled-units?intakeGuid=int-20262')
    })
    const unitField = screen.getByText((_, el) => !!el && el.classList.contains('lbl') && el.textContent?.includes('Course Unit')).closest('.fg') as HTMLElement
    await user.click(within(unitField).getAllByRole('button')[0])
    const drop = document.querySelector('.ss-drop') as HTMLElement
    await user.type(within(drop).getByPlaceholderText('Search…'), 'MAT1519')
    expect(within(drop).getByTitle('MAT1519 - Material Unit 519')).toBeInTheDocument()
  })

  it('treats QP Delete 404 (not printed yet) as a no-op without showing a failure modal', async () => {
    state.deleteError = new AuthError(
      'not_found',
      'Could not delete....!',
      ['Could not delete....!'],
      404,
    )

    const { user } = renderUi(<UniversityExamMaterialPrintPage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-material-print/scheduled-units?intakeGuid=int-20262')
    })

    await pickOptionFor(user, 'Course Unit', 'BAE2115 - Computer Skills for Economists')
    await user.click(screen.getByRole('button', { name: 'QP Delete' }))

    await vi.waitFor(() => {
      expect(state.apiDeleteUrls.some(u => u.startsWith('/api/v1/assessment/ue-question-print/theory?'))).toBe(true)
    })
    expect(screen.queryByText(/Could Not Delete Question Paper/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Try Again/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Question Paper Deleted/i)).not.toBeInTheDocument()
  })
})
