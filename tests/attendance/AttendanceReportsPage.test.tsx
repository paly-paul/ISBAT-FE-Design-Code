import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor, renderUi } from '../helpers/ui'

const attState = vi.hoisted(() => ({
  guardAction: vi.fn((_action: string, fn: () => unknown) => fn()),
  getAttendanceByDatePreview: vi.fn(),
  getStudentPctPreview: vi.fn(),
  getFacultyPctPreview: vi.fn(),
  downloadFacultyPctPdf: vi.fn(),
}))

vi.mock('@/hooks/users/useActionGuard', () => ({
  useActionGuard: () => attState.guardAction,
}))

vi.mock('@/lib/api/attendance/attendanceReports', () => ({
  STUDENT_ATTENDANCE_TARGET: 75,
  FACULTY_CONDUCTED_TARGET: 80,
  getReportIntakes: vi.fn(async () => [{ value: 'in1', label: 'Fall 2026' }]),
  getReportTerms: vi.fn(async () => [{ value: '1', label: 'Term 1' }]),
  getReportLecturers: vi.fn(async () => [{ value: 'lec1', label: 'Dr. Alice' }]),
  getReportCourseUnits: vi.fn(async () => [{ value: 'cu1', label: 'CS101 Intro', code: 'CS101', name: 'Intro' }]),
  getReportTimetables: vi.fn(async () => [{
    timetableGuid: 'tt1',
    courseUnitCode: 'CS101',
    courseUnitName: 'Intro',
    batchCode: 'BIT-26',
    dayName: 'Monday',
    startTime: '09:00',
    endTime: '11:00',
    lecturerName: 'Dr. Alice',
  }]),
  getReportStudent: vi.fn(),
  getAttendanceByDatePreview: (...args: unknown[]) => attState.getAttendanceByDatePreview(...args),
  getStudentPctPreview: (...args: unknown[]) => attState.getStudentPctPreview(...args),
  getFacultyPctPreview: (...args: unknown[]) => attState.getFacultyPctPreview(...args),
  downloadAttendanceByDatePdf: vi.fn(),
  downloadStudentPctPdf: vi.fn(),
  downloadFacultyPctPdf: (...args: unknown[]) => attState.downloadFacultyPctPdf(...args),
}))

import AttendanceByDatePage from '@/app/attendance/reports/by-date/page'
import StudentPctPage from '@/app/attendance/reports/student-pct/page'
import FacultyPctPage from '@/app/attendance/reports/faculty-pct/page'

describe('Attendance Reports Phase 2 Fixes (ANL-012, ANL-013, ANL-014, ANL-017)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    attState.getAttendanceByDatePreview.mockResolvedValue({ summary: null, items: [], totalCount: 0 })
    attState.getStudentPctPreview.mockResolvedValue({ summary: null, items: [], totalCount: 0 })
    attState.getFacultyPctPreview.mockResolvedValue({ summary: null, items: [], totalCount: 0 })
    attState.downloadFacultyPctPdf.mockResolvedValue({ mock: false })
  })

  it('keeps Load Report enabled when From Date clears an earlier To Date (ANL-012)', async () => {
    const { user } = renderUi(<AttendanceByDatePage />)

    await pickOptionFor(user, 'Intake', 'Fall 2026')
    await waitFor(() => expect(within(fieldOf('Term')).getByRole('button')).toBeEnabled())
    await pickOptionFor(user, 'Term', 'Term 1')
    await waitFor(() => expect(within(fieldOf('Lecturer')).getByRole('button')).toBeEnabled())
    await pickOptionFor(user, 'Lecturer', 'Dr. Alice')
    await waitFor(() => expect(within(fieldOf('Timetable')).getByRole('button')).toBeEnabled())
    await pickOptionFor(user, 'Timetable', 'CS101 Intro · BIT-26 · Mon 09:00–11:00')

    const toInput = within(fieldOf('To Date')).getByPlaceholderText('Any date')
    await user.type(toInput, '10012026')
    await user.tab()

    const fromInput = within(fieldOf('From Date')).getByPlaceholderText('Any date')
    await user.type(fromInput, '20012026')
    await user.tab()

    expect((toInput as HTMLInputElement).value).toBe('')
    expect(screen.getByRole('button', { name: /Load Report/ })).toBeEnabled()
  })

  it('locks filter controls and hides KPI skeleton cards in real mode while loading Student/Faculty % (ANL-013, ANL-017)', async () => {
    let resolvePreview!: (v: unknown) => void
    attState.getStudentPctPreview.mockImplementationOnce(() => new Promise(res => { resolvePreview = res }))

    const { user, container } = renderUi(<StudentPctPage />)
    await pickOptionFor(user, 'Intake', 'Fall 2026')
    await waitFor(() => expect(within(fieldOf('Term')).getByRole('button')).toBeEnabled())
    await pickOptionFor(user, 'Term', 'Term 1')

    await user.click(screen.getByRole('button', { name: /Load Report/ }))

    // During loading: filter dropdowns are disabled and real-mode skeleton has no 4 KPI cards
    expect(within(fieldOf('Intake')).getAllByRole('button')[0]).toBeDisabled()
    expect(container.querySelector('.fd-kpis')).not.toBeInTheDocument()

    resolvePreview({ summary: null, items: [], totalCount: 0 })
    await waitFor(() => expect(screen.getByText('No records found for the selected filters.')).toBeInTheDocument())
  })

  it('checks get permission instead of export on Faculty Attendance % Download PDF (ANL-014)', async () => {
    attState.getFacultyPctPreview.mockResolvedValueOnce({
      summary: null,
      totalCount: 1,
      items: [{
        lecturerEmployeeGuid: 'lec1',
        lecturerName: 'Dr. Alice',
        courseUnitGuid: 'cu1',
        courseUnitCode: 'CS101',
        courseUnitName: 'Intro',
        totalScheduled: 10,
        totalConducted: 9,
        totalSkipped: 1,
        attendancePct: 90,
      }],
    })

    const { user } = renderUi(<FacultyPctPage />)
    await pickOptionFor(user, 'Intake', 'Fall 2026')
    await waitFor(() => expect(within(fieldOf('Term')).getByRole('button')).toBeEnabled())
    await pickOptionFor(user, 'Term', 'Term 1')

    await user.click(screen.getByRole('button', { name: /Load Report/ }))
    expect(await screen.findByText('CS101')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Download PDF/ }))
    expect(attState.guardAction).toHaveBeenCalledWith('get', expect.any(Function), 'this report')
  })
})
