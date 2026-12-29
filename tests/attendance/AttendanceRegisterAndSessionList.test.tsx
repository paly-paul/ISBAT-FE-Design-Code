import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor, renderUi } from '../helpers/ui'

const s = vi.hoisted(() => ({
  guard: vi.fn((_a: string, fn: () => unknown) => fn()),
  apiGet: vi.fn(), apiPost: vi.fn(), apiGetBlob: vi.fn(), downloadBlob: vi.fn(),
}))
vi.mock('@/hooks/users/useActionGuard', () => ({ useActionGuard: () => s.guard }))
vi.mock('@/lib/downloadBlob', () => ({ downloadBlob: s.downloadBlob }))
vi.mock('@/lib/api/client', async orig => ({
  ...(await orig<typeof import('@/lib/api/client')>()),
  apiGet: s.apiGet, apiPost: s.apiPost, apiGetBlob: s.apiGetBlob,
}))
vi.mock('@/lib/api/attendance/attendanceReports', async orig => ({
  ...(await orig<typeof import('@/lib/api/attendance/attendanceReports')>()),
  getReportIntakes: async () => [{ value: 'in1', label: 'Fall 2026' }],
  getReportTerms: async () => [{ value: '1', label: 'Term 1' }],
  getReportLecturers: async () => [{ value: 'lec1', label: 'Dr. Alice' }],
  getReportTimetables: async () => [{ timetableGuid: 'tt1', courseUnitCode: 'CS101', courseUnitName: 'Intro', batchCode: 'BIT-26', dayName: 'Monday', startTime: '09:00', endTime: '11:00', lecturerName: 'Dr. Alice' }],
}))

import { AuthError } from '@/lib/api/client'
import RegisterPage from '@/app/attendance/reports/attendance-register/page'
import SessionListPage from '@/app/attendance/reports/session-student-list/page'

type User = ReturnType<typeof renderUi>['user']
async function pickScope(user: User) {
  await pickOptionFor(user, 'Intake', 'Fall 2026')
  await waitFor(() => expect(within(fieldOf('Term')).getByRole('button')).toBeEnabled())
  await pickOptionFor(user, 'Term', 'Term 1')
}
const load = (user: User) => user.click(screen.getByRole('button', { name: /Load Report/ }))
const notFound = () => new AuthError('not_found', undefined, undefined, 404)

describe('Attendance Register', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    s.apiGet.mockResolvedValue({
      dates: ['2026-09-01', '2026-09-08', '2026-09-15'], totalCount: 60, pageNumber: 1, pageSize: 50,
      items: [{ studentGuid: 'a', studentRegNo: 'R1', studentName: 'Jane Doe', slots: [true, false, null], presentCount: 1, totalCount: 2, attendancePct: 50 }],
    })
  })

  it('lines slots up with the date columns and flags a low percentage', async () => {
    const { user } = renderUi(<RegisterPage />)
    await pickScope(user)
    await load(user)
    const row = (await screen.findByText('Jane Doe')).closest('tr')!
    expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Reg No', 'Full Name', '01/09', '08/09', '15/09', 'Present', 'Total', '%'])
    expect([...row.cells].map(c => c.textContent)).toEqual(['R1', 'Jane Doe', 'P', 'A', '-', '1', '2', '50.0%Below 75%'])
    expect(s.apiGet).toHaveBeenCalledWith('/api/v1/attendance/reports/student-pct/register/preview?intakeGuid=in1&term=1&pageNumber=1&pageSize=50')
  })

  it('downloads with get, exports with export, and reports a 404 download', async () => {
    const { user } = renderUi(<RegisterPage />)
    await pickScope(user)
    await load(user)
    await screen.findByText('Jane Doe')
    s.apiGetBlob.mockRejectedValueOnce(notFound())
    await user.click(screen.getByRole('button', { name: /Download Excel/ }))
    expect(s.guard).toHaveBeenLastCalledWith('get', expect.any(Function), 'this report')
    expect(s.apiGetBlob).toHaveBeenCalledWith('/api/v1/attendance/reports/student-pct/register/pdf?intakeGuid=in1&term=1')
    expect(await screen.findByText('No attendance records found for the selected filters.')).toBeInTheDocument()

    s.apiPost.mockResolvedValueOnce({ jobId: 'j1' })
    await user.click(screen.getByRole('button', { name: /^Export/ }))
    expect(s.guard).toHaveBeenLastCalledWith('export', expect.any(Function), 'this report')
    expect(s.apiPost).toHaveBeenCalledWith('/api/v1/attendance/reports/student-pct/register/export', { intakeGuid: 'in1', term: 1, lecturerEmployeeGuid: null, courseUnitGuid: null })
    expect(await screen.findByText('Export queued. You will be notified when the file is ready.')).toBeInTheDocument()
  })

  it('shows a 404 preview as no records', async () => {
    s.apiGet.mockRejectedValueOnce(notFound())
    const { user } = renderUi(<RegisterPage />)
    await pickScope(user)
    await load(user)
    expect(await screen.findByText('No attendance records found for the selected filters.')).toBeInTheDocument()
  })
})

describe('Session Student List', () => {
  beforeEach(() => vi.clearAllMocks())

  it('needs a timetable and date, and keeps no record apart from absent', async () => {
    const base = { regStatusName: 'Registered', category: 'Regular' }
    s.apiGet.mockResolvedValue({
      totalCount: 3, pageNumber: 1, pageSize: 50,
      items: [
        { ...base, studentGuid: 'a', studentRegNo: 'R1', studentName: 'Ann', isPresent: true },
        { ...base, studentGuid: 'b', studentRegNo: 'R2', studentName: 'Ben', isPresent: false },
        { ...base, studentGuid: 'c', studentRegNo: 'R3', studentName: 'Cat', isPresent: null, category: 'Online' },
      ],
    })
    const { user } = renderUi(<SessionListPage />)
    await pickScope(user)
    await waitFor(() => expect(within(fieldOf('Lecturer')).getByRole('button')).toBeEnabled())
    await pickOptionFor(user, 'Lecturer', 'Dr. Alice')
    await waitFor(() => expect(within(fieldOf('Timetable')).getByRole('button')).toBeEnabled())
    await pickOptionFor(user, 'Timetable', 'CS101 Intro · BIT-26 · Mon 09:00–11:00')
    expect(screen.getByRole('button', { name: /Load Report/ })).toBeDisabled()
    await user.type(within(fieldOf('Date')).getByPlaceholderText('dd/mm/yyyy'), '14122026')
    await user.tab()
    await load(user)

    const cells = (name: string) => [...screen.getByText(name).closest('tr')!.cells].map(c => c.textContent)
    await screen.findByText('Ann')
    expect(cells('Ann')).toEqual(['1', 'R1', 'Ann', 'Registered', 'Regular', 'Present'])
    expect(cells('Ben')[5]).toBe('Absent')
    expect(cells('Cat').slice(4)).toEqual(['Online', '-'])
    expect(s.apiGet).toHaveBeenCalledWith('/api/v1/attendance/reports/by-date/session-detail/preview?timetableGuid=tt1&date=2026-12-14&pageNumber=1&pageSize=50')

    s.apiGetBlob.mockRejectedValueOnce(notFound())
    await user.click(screen.getByRole('button', { name: /Download Excel/ }))
    expect(s.guard).toHaveBeenLastCalledWith('get', expect.any(Function), 'this report')
    expect(await screen.findByText('No session found for the selected timetable and date.')).toBeInTheDocument()

    s.apiPost.mockResolvedValueOnce({ jobId: 'j2' })
    await user.click(screen.getByRole('button', { name: /^Export/ }))
    expect(s.apiPost).toHaveBeenCalledWith('/api/v1/attendance/reports/by-date/session-detail/export', { timetableGuid: 'tt1', date: '2026-12-14' })
  })
})
