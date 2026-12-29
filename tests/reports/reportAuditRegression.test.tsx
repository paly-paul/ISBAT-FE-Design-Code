import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOption, pickOptionFor, renderUi } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getAssessmentAbsenteePreview: vi.fn(),
  getExitSurveyReportYears: vi.fn(),
  getExitSurveyReportPreview: vi.fn(),
  getFinalistPreview: vi.fn(),
  getUePendingMarkEntryPreview: vi.fn(),
  getUeQpPreview: vi.fn(),
  getUeAbsenteePreview: vi.fn(),
  getGownListPreview: vi.fn(),
  getTransferReport: vi.fn(),
  getPhCourseUnits: vi.fn(),
  getPhStudentUnitStudents: vi.fn(),
  getBatchwiseIntakeHistoryPreview: vi.fn(),
  getTimeSlotSnapshotPreview: vi.fn(),
  downloadTimeSlotSnapshotExcel: vi.fn(),
  permissions: { get: true, export: true },
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [{ intakeGuid: 'int-1', intakeCode: 20262, description: 'Fall 2026', currentIntake: true }],
    isLoading: false,
    isError: false,
  }),
}))

vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({
    data: [{ campusGuid: 'camp-1', campusName: 'City Campus' }],
    isLoading: false,
    isError: false,
  }),
}))

vi.mock('@/hooks/users/useMyProfile', () => ({
  useMyProfile: () => ({
    data: { employeeGuid: 'ph-1' },
    error: null,
  }),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => state.permissions,
  useRawPagePermissions: () => state.permissions,
}))

vi.mock('@/hooks/users/useActionGuard', () => ({
  useActionGuard: () => (action: string, fn: () => void) => {
    if ((state.permissions as Record<string, boolean>)[action]) fn()
  },
}))

vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: ({ hideWithoutPermission }: { hideWithoutPermission?: boolean }) => {
    if (hideWithoutPermission && !state.permissions.export) return null
    return <button type="button">Export to Excel</button>
  },
}))

vi.mock('@/lib/api/assessment/assessmentAbsenteeReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/assessmentAbsenteeReport')>()
  return { ...actual, getAssessmentAbsenteePreview: (...args: unknown[]) => state.getAssessmentAbsenteePreview(...args) }
})

vi.mock('@/lib/api/assessment/exitSurveyReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/exitSurveyReport')>()
  return {
    ...actual,
    getExitSurveyReportYears: (...args: unknown[]) => state.getExitSurveyReportYears(...args),
    getExitSurveyReportPreview: (...args: unknown[]) => state.getExitSurveyReportPreview(...args),
  }
})

vi.mock('@/lib/api/assessment/finalistReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/finalistReport')>()
  return { ...actual, getFinalistPreview: (...args: unknown[]) => state.getFinalistPreview(...args) }
})

vi.mock('@/lib/api/assessment/uePendingMarkEntryReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/uePendingMarkEntryReport')>()
  return { ...actual, getUePendingMarkEntryPreview: (...args: unknown[]) => state.getUePendingMarkEntryPreview(...args) }
})

vi.mock('@/lib/api/assessment/ueQpReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/ueQpReport')>()
  return { ...actual, getUeQpPreview: (...args: unknown[]) => state.getUeQpPreview(...args) }
})

vi.mock('@/lib/api/assessment/ueAbsenteeReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/ueAbsenteeReport')>()
  return { ...actual, getUeAbsenteePreview: (...args: unknown[]) => state.getUeAbsenteePreview(...args) }
})

vi.mock('@/lib/api/assessment/gownListReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/gownListReport')>()
  return { ...actual, getGownListPreview: (...args: unknown[]) => state.getGownListPreview(...args) }
})

vi.mock('@/lib/api/student/transferReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/student/transferReport')>()
  return { ...actual, getTransferReport: (...args: unknown[]) => state.getTransferReport(...args) }
})

vi.mock('@/lib/api/student/phStudentUnitReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/student/phStudentUnitReport')>()
  return {
    ...actual,
    getPhCourseUnits: (...args: unknown[]) => state.getPhCourseUnits(...args),
    getPhStudentUnitStudents: (...args: unknown[]) => state.getPhStudentUnitStudents(...args),
  }
})

vi.mock('@/lib/api/admission/batchwiseIntakeHistoryReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/admission/batchwiseIntakeHistoryReport')>()
  return { ...actual, getBatchwiseIntakeHistoryPreview: (...args: unknown[]) => state.getBatchwiseIntakeHistoryPreview(...args) }
})

vi.mock('@/lib/api/attendance/attendanceReports', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/attendance/attendanceReports')>()
  return {
    ...actual,
    getTimeSlotSnapshotPreview: (...args: unknown[]) => state.getTimeSlotSnapshotPreview(...args),
    downloadTimeSlotSnapshotExcel: (...args: unknown[]) => state.downloadTimeSlotSnapshotExcel(...args),
  }
})

import AssessmentAbsenteeReportPage from '@/app/assessment/reports/assessment-absentee/page'
import ExitSurveyReportPage from '@/app/assessment/reports/exit-survey/page'
import FinalistReportPage from '@/app/assessment/reports/finalist/page'
import GownCollectedReportPage from '@/app/assessment/reports/gown-list/page'
import UePendingMarkEntryReportPage from '@/app/assessment/reports/ue-pending-mark-entry/page'
import UeQpReportPage from '@/app/assessment/reports/ue-qp/page'
import UeAbsenteeReportPage from '@/app/assessment/ue-attendance/absentee-report/page'
import TimeSlotSnapshotReportPage from '@/app/attendance/reports/time-slot-snapshot/page'
import BatchwiseIntakeHistoryReportPage from '@/app/student/reports/batchwise-intake-history/page'
import PhStudentUnitAliasPage from '@/app/students/reports/ph-student-unit/page'
import TransferReportPage from '@/app/students/reports/transfers/page'
import * as apiClient from '@/lib/api/client'
import { AuthError } from '@/lib/api/client'

describe('E2E Report Audit Regressions & Coverage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, export: true }
  })

  it('RPT-034 export accepts both unwrapped 202 and wrapped envelope, plus null-safe export wrappers', async () => {
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      jobId: 'job-unwrapped',
      reportType: 'assessment.ue-absentee-report',
      status: 'queued',
    })
    const actualUeAbsentee = await vi.importActual<typeof import('@/lib/api/assessment/ueAbsenteeReport')>(
      '@/lib/api/assessment/ueAbsenteeReport',
    )
    const unwrapped = await actualUeAbsentee.exportUeAbsenteeReport({ dateFrom: '2026-10-01', dateTo: '2026-10-31' })
    expect(unwrapped.job.reportJobGuid).toBe('job-unwrapped')

    postSpy.mockResolvedValueOnce({
      success: true,
      data: { reportJobGuid: 'job-wrapped', reportType: 'assessment.ue-absentee-report', status: 1 },
      message: 'Queued',
    })
    const wrapped = await actualUeAbsentee.exportUeAbsenteeReport({ dateFrom: '2026-10-01', dateTo: '2026-10-31' })
    expect(wrapped.job.reportJobGuid).toBe('job-wrapped')
    expect(wrapped.message).toBe('Queued')
    postSpy.mockRestore()

    const msgSpy = vi.spyOn(apiClient, 'apiPostWithMessage').mockResolvedValue({ data: null, message: null })
    const actualInv = await vi.importActual<typeof import('@/lib/api/academic/courseUnitInventoryReport')>(
      '@/lib/api/academic/courseUnitInventoryReport',
    )
    const invJob = await actualInv.exportCourseUnitInventoryReport({ term: 1 })
    expect(invJob.job.reportType).toBe('COURSE_UNIT_INVENTORY')

    const actualBatchHist = await vi.importActual<typeof import('@/lib/api/admission/batchwiseIntakeHistoryReport')>(
      '@/lib/api/admission/batchwiseIntakeHistoryReport',
    )
    const bhJob = await actualBatchHist.exportBatchwiseIntakeHistoryReport('int-1')
    expect(bhJob.job.reportType).toBe('BATCHWISE_INTAKE_HISTORY')
    msgSpy.mockRestore()
  })

  it('RPT-033 and Exit Survey clear stale rows on failed re-Process and hide Export for empty years during search', async () => {
    state.getAssessmentAbsenteePreview
      .mockResolvedValueOnce({
        items: [{
          studentGuid: 's-1', studentNumber: '0122', studentName: 'PRIOR ABSENTEE',
          programCode: 'BBA', programName: 'BBA', semesterName: 'Sem 1',
          courseUnitGuid: 'u-1', courseUnitCode: 'BBA101', courseUnitName: 'Mgmt', phone: null, email: null,
        }],
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
      })
      .mockRejectedValueOnce(new AuthError('forbidden', 'forbidden', undefined, 403))

    const absUi = renderUi(<AssessmentAbsenteeReportPage />)
    await pickOptionFor(absUi.user, 'Assessment Type', 'Class Test')
    await absUi.user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('PRIOR ABSENTEE')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    await absUi.user.click(screen.getByRole('button', { name: /Filters/ }))
    await absUi.user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('Access denied')).toBeInTheDocument())
    expect(screen.queryByText('PRIOR ABSENTEE')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
    absUi.unmount()

    state.getExitSurveyReportYears.mockResolvedValueOnce({ currentYear: 2026, years: [2026, 2025] })
    state.getExitSurveyReportPreview.mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 1, pageSize: 15 })
    const exitUi = renderUi(<ExitSurveyReportPage />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Report' })).toBeEnabled())
    await exitUi.user.click(screen.getByRole('button', { name: 'Report' }))
    await waitFor(() => expect(screen.getByText('No exit survey records found')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Search number/)).not.toBeInTheDocument()
  })

  it('RPT-056 Finalist clearing search while earlier query is in flight aborts stale results', async () => {
    state.getFinalistPreview.mockResolvedValueOnce({
      items: [{
        studentGuid: 's-base', studentNumber: '001', studentName: 'BASE STUDENT',
        email: null, mobile: null, programCode: 'BBA', semester: 1, batchCode: 'B1',
        studentCategory: 'SELF', registrationType: 'Full', campus: 'City', userName: 'u1',
        totalUnits: 5, passedUnits: 5, resitCount: 0, resitUnits: '',
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })

    let resolveJohn!: (v: unknown) => void
    const johnPromise = new Promise(resolve => { resolveJohn = resolve })
    state.getFinalistPreview
      .mockReturnValueOnce(johnPromise as ReturnType<typeof state.getFinalistPreview>)
      .mockResolvedValueOnce({
        items: [{
          studentGuid: 's-restored', studentNumber: '002', studentName: 'RESTORED ALL',
          email: null, mobile: null, programCode: 'BBA', semester: 1, batchCode: 'B1',
          studentCategory: 'SELF', registrationType: 'Full', campus: 'City', userName: 'u2',
          totalUnits: 5, passedUnits: 5, resitCount: 0, resitUnits: '',
        }],
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
      })

    const { user } = renderUi(<FinalistReportPage />)
    await waitFor(() => expect(screen.getByRole('button', { name: /Load Report/ })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('BASE STUDENT')).toBeInTheDocument())

    const searchBox = screen.getByPlaceholderText(/Search student/)
    await user.type(searchBox, 'john')
    await waitFor(() => expect(state.getFinalistPreview).toHaveBeenCalledWith('int-1', 'john', 1, 15))

    await user.clear(searchBox)
    await waitFor(() => expect(state.getFinalistPreview).toHaveBeenCalledWith('int-1', '', 1, 15))
    await waitFor(() => expect(screen.getByText('RESTORED ALL')).toBeInTheDocument())

    await act(async () => {
      resolveJohn({
        items: [{
          studentGuid: 's-stale', studentNumber: '999', studentName: 'STALE JOHN',
          email: null, mobile: null, programCode: 'BBA', semester: 1, batchCode: 'B1',
          studentCategory: 'SELF', registrationType: 'Full', campus: 'City', userName: 'u9',
          totalUnits: 1, passedUnits: 0, resitCount: 0, resitUnits: '',
        }],
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
      })
    })
    expect(screen.getByText('RESTORED ALL')).toBeInTheDocument()
    expect(screen.queryByText('STALE JOHN')).not.toBeInTheDocument()
  })

  it('RPT-034, RPT-037, RPT-038 render Retry buttons and clean fallbacks on error', async () => {
    state.getUePendingMarkEntryPreview.mockRejectedValueOnce(new AuthError('forbidden', 'forbidden', undefined, 403))
    const pUi = renderUi(<UePendingMarkEntryReportPage />)
    await pUi.user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('Failed to load UE mark entry pending list. Please try again.')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
    pUi.unmount()

    state.getUeQpPreview.mockRejectedValueOnce(new Error('unknown'))
    const qpUi = renderUi(<UeQpReportPage />)
    await pickOption(qpUi.user, 'Select campus', 'City Campus')
    await pickOption(qpUi.user, 'Select term', 'Term 1')
    await qpUi.user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('Failed to load UE QP report. Please try again.')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
    qpUi.unmount()

    state.getUeAbsenteePreview.mockRejectedValueOnce(new Error('unknown'))
    const absUi = renderUi(<UeAbsenteeReportPage />)
    const [fromInput, toInput] = screen.getAllByPlaceholderText(/Select (start|end) date/)
    await absUi.user.type(fromInput, '01/10/2026')
    fireEvent.blur(fromInput)
    await absUi.user.type(toInput, '10/10/2026')
    fireEvent.blur(toInput)
    await absUi.user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('Failed to load UE absentee report. Please try again.')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
  })

  it('RPT-017 Time-Slot Snapshot shows toast on Download Excel 404, and RPT-090/072/084/Gown render cleanly', async () => {
    state.getTimeSlotSnapshotPreview.mockResolvedValueOnce({
      items: [{
        timetableGuid: 'tt-1',
        roomGuid: 'r-1',
        roomCode: null,
        courseUnitGuid: 'u-1',
        courseUnitCode: 'CS101',
        courseUnitName: 'Programming',
        lecturerEmployeeGuid: 'e-1',
        lecturerName: 'Dr. Smith',
        batchGuid: 'b-1',
        batchName: 'CS26',
        term: 1,
        startTime: '08:00:00',
        endTime: '10:00:00',
        totalStudents: 20,
        presentCount: 18,
        absentCount: 2,
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 50,
    })
    state.downloadTimeSlotSnapshotExcel.mockRejectedValueOnce(
      new AuthError('not_found', 'Not found', undefined, 404),
    )

    const tsUi = renderUi(<TimeSlotSnapshotReportPage />)
    const dateInput = screen.getByPlaceholderText(/dd\/mm\/yyyy/i)
    await tsUi.user.type(dateInput, '15/10/2026')
    fireEvent.blur(dateInput)
    const timeInput = screen.getByPlaceholderText(/hh:mm|select time/i)
    await tsUi.user.type(timeInput, '08:00 AM')
    fireEvent.blur(timeInput)
    await tsUi.user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('CS101')).toBeInTheDocument())
    expect(screen.getByText('-')).toBeInTheDocument()

    await tsUi.user.click(screen.getByRole('button', { name: /Download Excel/ }))
    await waitFor(() =>
      expect(screen.getByText('No sessions found for the selected date and time slot.')).toBeInTheDocument(),
    )
    tsUi.unmount()

    state.getTransferReport.mockResolvedValueOnce({
      totalCount: 1,
      rows: {
        items: [{
          transferGuid: 'tg-1',
          transferCode: 'TR-001',
          transferType: 3,
          transferName: 'Programme Transfer',
          studentNumber: '0126001',
          studentName: 'ALICE',
          transferDate: '2026-10-12T00:00:00',
          oldFee: null,
          newFee: null,
          oldBatch: null,
          newBatch: null,
          oldProgramme: 'Diploma IT',
          newProgramme: 'BSc IT',
          oldSemester: null,
          newSemester: null,
        }],
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
      },
    })
    const trUi = renderUi(<TransferReportPage />)
    await trUi.user.click(screen.getByRole('button', { name: /Search/ }))
    await waitFor(() => expect(screen.getByText('TR-001')).toBeInTheDocument())
    expect(screen.getByText('Diploma IT')).toBeInTheDocument()
    expect(screen.getByText('BSc IT')).toBeInTheDocument()
    trUi.unmount()

    state.getPhCourseUnits.mockResolvedValueOnce([{ courseUnitGuid: 'cu-1', displayName: 'IoT (BAI2220)' }])
    state.getPhStudentUnitStudents.mockResolvedValueOnce({
      items: [{
        studentNumber: '012240747',
        studentName: 'AARYAN SHARMA',
        registrationStatus: 'Registered',
        phone: '+256700',
        email: 'a@x.com',
        learningMode: 'Campus Mode',
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 25,
    })
    const phUi = renderUi(<PhStudentUnitAliasPage />)
    await waitFor(() => expect(state.getPhCourseUnits).toHaveBeenCalled())
    await pickOptionFor(phUi.user, 'Course Unit', 'IoT (BAI2220)')
    await phUi.user.click(screen.getByRole('button', { name: /Search/ }))
    await waitFor(() => expect(screen.getByText('AARYAN SHARMA')).toBeInTheDocument())
    phUi.unmount()

    state.getBatchwiseIntakeHistoryPreview.mockResolvedValueOnce({
      intakeGuid: 'int-1',
      intakeCode: 20262,
      intakeName: 'Fall 2026',
      rows: [{
        batchGuid: 'b-1',
        batchCode: 'BBAF26',
        activeStudents: 40,
        passedOut: 0,
        yetToRegister: 5,
        dropOut: 1,
        programmeTransfer: 0,
        dropOutRejoin: 0,
        resumedStudents: 0,
        lateralEntry: 0,
        creditExemption: 0,
        semesterName: 'Year 1 Sem 1',
        academicSessionCode: 20262,
      }],
    })
    const bhUi = renderUi(<BatchwiseIntakeHistoryReportPage />)
    await pickOption(bhUi.user, /Select/i, 'Fall 2026')
    await bhUi.user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('BBAF26')).toBeInTheDocument())
    bhUi.unmount()

    state.getGownListPreview.mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 1, pageSize: 15 })
    const glUi = renderUi(<GownCollectedReportPage />)
    await pickOption(glUi.user, /Select/i, 'Fall 2026 (20262)')
    await glUi.user.click(screen.getByRole('button', { name: /Search/ }))
    await waitFor(() => expect(screen.getByText('No Student found!!')).toBeInTheDocument())
  })
})
