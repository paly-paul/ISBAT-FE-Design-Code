import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UeAttendancePage from '@/app/assessment/ue-attendance/page'
import { pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  permissions: { get: true, save: true } as Record<string, boolean>,
  apiGetUrls: [] as string[],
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
    ueType: number
    unitCat: number
    streamGuid: string | null
    universityExamGuid: string
    examDate: string | null
    startTime: string | null
    endTime: string | null
  }>>,
  studentsByQuery: {} as Record<string, Array<{
    studentGuid: string
    studentRegNo: string
    studentName: string
    isPresent: boolean
  }>>,
  canMarkAttendance: true,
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
      if (path.startsWith('/api/v1/assessment/ue-attendance/scheduled-units?intakeGuid=')) {
        const intakeGuid = new URLSearchParams(path.split('?')[1]).get('intakeGuid') ?? ''
        return state.unitsByIntake[intakeGuid] ?? []
      }
      if (path.startsWith('/api/v1/assessment/ue-attendance/schedule?')) {
        const qs = new URLSearchParams(path.split('?')[1])
        return {
          universityExamGuid: 'exam-1',
          examDate: qs.get('ueType') === '1' ? '2026-12-09T00:00:00' : '2026-12-07T00:00:00',
          startTime: qs.get('ueType') === '1' ? '14:00:00' : '10:00:00',
          endTime: '13:00:00',
          ueType: Number(qs.get('ueType') ?? '0'),
          canMarkAttendance: state.canMarkAttendance,
        }
      }
      if (path.startsWith('/api/v1/assessment/ue-attendance/students?')) {
        const qs = new URLSearchParams(path.split('?')[1])
        const key = `${qs.get('unitGuid')}:${qs.get('ueType')}:${qs.get('streamGuid') ?? ''}`
        const items = state.studentsByQuery[key] ?? []
        return {
          items,
          totalCount: items.length,
          presentCount: items.filter(i => i.isPresent).length,
          absentCount: items.filter(i => !i.isPresent).length,
          pageNumber: 1,
          pageSize: 100,
        }
      }
      throw new Error(`Unexpected apiGet URL: ${path}`)
    }),
    apiPost: vi.fn(async (path: string, body: unknown) => {
      state.apiPostCalls.push({ path, body })
      return { savedCount: 1 }
    }),
  }
})

describe('UeAttendancePage (/assessment/ue-attendance)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, save: true }
    state.apiGetUrls = []
    state.apiPostCalls = []
    state.canMarkAttendance = true
    state.intakes = [
      { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
      { intakeGuid: 'int-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
      { intakeGuid: 'int-20261', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
      { intakeGuid: 'int-20252', intakeCode: 20252, description: 'Fall 2025', currentIntake: false, currentAdmissionIntake: false },
    ]
    state.unitsByIntake = {
      'int-20262': [
        {
          courseUnitGuid: 'cu-combined',
          unitCode: 'CSC1101',
          unitName: 'Programming Fundamentals',
          programGuid: 'prog-cs',
          programName: 'Bachelor of Science in Computer Science',
          semesterGuid: 'sem-1',
          semesterName: 'Year One - Semester One',
          ueType: 0,
          unitCat: 1,
          streamGuid: null,
          universityExamGuid: 'exam-cs-th',
          examDate: '2026-12-07T00:00:00',
          startTime: '10:00:00',
          endTime: '13:00:00',
        },
        {
          courseUnitGuid: 'cu-combined',
          unitCode: 'CSC1101',
          unitName: 'Programming Fundamentals',
          programGuid: 'prog-cs',
          programName: 'Bachelor of Science in Computer Science',
          semesterGuid: 'sem-1',
          semesterName: 'Year One - Semester One',
          ueType: 1,
          unitCat: 1,
          streamGuid: null,
          universityExamGuid: 'exam-cs-pr',
          examDate: '2026-12-09T00:00:00',
          startTime: '14:00:00',
          endTime: '16:00:00',
        },
        {
          courseUnitGuid: 'cu-spec',
          unitCode: 'CSC2201',
          unitName: 'Cloud Electives',
          programGuid: 'prog-cs',
          programName: 'Bachelor of Science in Computer Science',
          semesterGuid: 'sem-2',
          semesterName: 'Year One - Semester Two',
          ueType: 0,
          unitCat: 2,
          streamGuid: 'stream-a',
          universityExamGuid: 'exam-spec-a',
          examDate: '2026-12-08T00:00:00',
          startTime: '09:00:00',
          endTime: '12:00:00',
        },
        {
          courseUnitGuid: 'cu-spec',
          unitCode: 'CSC2201',
          unitName: 'Cloud Electives',
          programGuid: 'prog-cs',
          programName: 'Bachelor of Science in Computer Science',
          semesterGuid: 'sem-2',
          semesterName: 'Year One - Semester Two',
          ueType: 0,
          unitCat: 2,
          streamGuid: 'stream-b',
          universityExamGuid: 'exam-spec-b',
          examDate: '2026-12-08T00:00:00',
          startTime: '09:00:00',
          endTime: '12:00:00',
        },
      ],
      'int-20261': [],
    }
    state.studentsByQuery = {
      'cu-combined:0:': [
        { studentGuid: 'stu-th-1', studentRegNo: '01224001', studentName: 'Theory Student', isPresent: false },
      ],
      'cu-combined:1:': [
        { studentGuid: 'stu-pr-1', studentRegNo: '01224002', studentName: 'Practical Student', isPresent: false },
      ],
      'cu-spec:0:stream-b': [
        { studentGuid: 'stu-sb-1', studentRegNo: '01224009', studentName: 'Stream B Student', isPresent: true },
      ],
    }
  })

  it('uses intakes dropdown (Current + Previous) + ue-attendance/scheduled-units and omits init/semesters/units/programs', async () => {
    const { user } = renderUi(<UeAttendancePage />)

    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/academic/intakes/dropdown')
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-attendance/scheduled-units?intakeGuid=int-20262')
    })

    expect(state.apiGetUrls.some(u => u.includes('/ue-attendance/init'))).toBe(false)
    expect(state.apiGetUrls.some(u => u.includes('/ue-attendance/semesters'))).toBe(false)
    expect(state.apiGetUrls.some(u => u.includes('/ue-attendance/units'))).toBe(false)
    expect(state.apiGetUrls.some(u => u.includes('/programs'))).toBe(false)

    expect(shownIn('Intake')).toBe('Fall 2026 (Current)')
    await user.click(within(screen.getByText('Intake').closest('div') as HTMLElement).getAllByRole('button')[0])
    const drop = document.querySelector('.ss-drop') as HTMLElement
    expect(within(drop).getByTitle('Fall 2026 (Current)')).toBeInTheDocument()
    expect(within(drop).getByTitle('Spring 2026')).toBeInTheDocument()
    expect(within(drop).queryByTitle('Spring 2027')).not.toBeInTheDocument()
    expect(within(drop).queryByTitle('Fall 2025')).not.toBeInTheDocument()
  })

  it('leaves Intake empty when no currentIntake exists and shows "No scheduled exams" on empty scheduled-units', async () => {
    state.intakes = [
      { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
    ]
    const view1 = renderUi(<UeAttendancePage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/academic/intakes/dropdown')
    })
    expect(state.apiGetUrls.some(u => u.includes('scheduled-units'))).toBe(false)
    expect(shownIn('Intake')).toBe('Select Intake')
    view1.unmount()

    // Now return Current intake with empty scheduled units
    state.apiGetUrls = []
    state.intakes = [
      { intakeGuid: 'int-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
      { intakeGuid: 'int-20261', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
    ]
    state.unitsByIntake['int-20262'] = []
    renderUi(<UeAttendancePage />)
    await vi.waitFor(() => {
      expect(shownIn('Programme')).toBe('No scheduled exams')
      expect(shownIn('Course Unit')).toBe('No scheduled exams')
    })
  })

  it('reloads students & clears unsaved ticks when switching Theory/Practical and sends matching ueType on Save', async () => {
    const { user } = renderUi(<UeAttendancePage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-attendance/scheduled-units?intakeGuid=int-20262')
    })

    await pickOptionFor(user, 'Programme', 'Bachelor of Science in Computer Science')
    await pickOptionFor(user, 'Semester', 'Year One - Semester One')
    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')

    await screen.findByText('Theory Student')
    // Toggle unsaved tick to Present on Theory
    await user.click(screen.getByRole('button', { name: 'Absent' }))
    expect(screen.getByRole('button', { name: 'Present' })).toBeInTheDocument()

    // Switch Report Type to Practical -> reloads Practical student list with clean server state & saves with ueType: 1
    await pickOptionFor(user, 'Report Type', 'Practical')
    await screen.findByText('Practical Student')
    await user.click(screen.getByRole('button', { name: 'Absent' }))
    await user.click(screen.getByRole('button', { name: /Save Attendance/i }))

    expect(state.apiPostCalls).toHaveLength(1)
    expect(state.apiPostCalls[0].body).toEqual(expect.objectContaining({
      programGuid: 'prog-cs',
      semesterGuid: 'sem-1',
      unitGuid: 'cu-combined',
      intakeGuid: 'int-20262',
      ueType: 1,
      students: [{ studentGuid: 'stu-pr-1', isPresent: true }],
    }))
  })

  it('offers Stream selector for multi-stream units, passes streamGuid to students API, and clears on downstream/intake changes', async () => {
    const { user } = renderUi(<UeAttendancePage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-attendance/scheduled-units?intakeGuid=int-20262')
    })

    await pickOptionFor(user, 'Programme', 'Bachelor of Science in Computer Science')
    await pickOptionFor(user, 'Semester', 'Year One - Semester Two')
    await pickOptionFor(user, 'Course Unit', 'CSC2201 - Cloud Electives')

    // Stream picker renders and no students load until stream is picked
    expect(screen.getByText('Stream')).toBeInTheDocument()
    expect(state.apiGetUrls.some(u => u.includes('/ue-attendance/students'))).toBe(false)

    await pickOptionFor(user, 'Stream', 'Stream 2 (stream-b)')
    await screen.findByText('Stream B Student')
    expect(state.apiGetUrls.some(u => u.includes('streamGuid=stream-b'))).toBe(true)

    // Changing Intake to Previous (empty units) clears selection and student list and shows "No scheduled exams"
    await pickOptionFor(user, 'Intake', 'Spring 2026')
    await vi.waitFor(() => {
      expect(shownIn('Programme')).toBe('No scheduled exams')
    })
    expect(screen.queryByText('Stream B Student')).not.toBeInTheDocument()
  })

  it('disables Save Attendance when exam has not started (canMarkAttendance=false)', async () => {
    state.canMarkAttendance = false
    const { user } = renderUi(<UeAttendancePage />)
    await vi.waitFor(() => {
      expect(state.apiGetUrls).toContain('/api/v1/assessment/ue-attendance/scheduled-units?intakeGuid=int-20262')
    })

    await pickOptionFor(user, 'Programme', 'Bachelor of Science in Computer Science')
    await pickOptionFor(user, 'Semester', 'Year One - Semester One')
    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')

    await screen.findByText('Theory Student')
    expect(screen.getByRole('button', { name: /Save Attendance/i })).toBeDisabled()
  })
})
