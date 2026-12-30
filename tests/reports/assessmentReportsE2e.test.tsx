import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi, shownIn } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getAssessmentAbsenteePreview: vi.fn(),
  exportAssessmentAbsenteeReport: vi.fn(),
  getExamScheduleReportPreview: vi.fn(),
  exportExamScheduleReport: vi.fn(),
  getExitSurveyReportYears: vi.fn(),
  getExitSurveyReportPreview: vi.fn(),
  exportExitSurveyReport: vi.fn(),
  getIaEvaluationReportPreview: vi.fn(),
  exportIaEvaluationReport: vi.fn(),
  getPendingQpReportPreview: vi.fn(),
  exportPendingQpReport: vi.fn(),
  getUePendingMarkEntryPreview: vi.fn(),
  exportUePendingMarkEntryReport: vi.fn(),
  getUeQpPreview: vi.fn(),
  getUeQpSummary: vi.fn(),
  exportUeQpReport: vi.fn(),
  getResitReportPreview: vi.fn(),
  exportResitReport: vi.fn(),
  getUeAbsenteePreview: vi.fn(),
  exportUeAbsenteeReport: vi.fn(),
  permissions: { get: true, export: true },
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'int-old', intakeCode: 20221, description: 'Spring 2022', currentIntake: false },
      { intakeGuid: 'int-cur', intakeCode: 20262, description: 'Fall 2026', currentIntake: true },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({
    data: [{ programGuid: 'prog-1', programCode: 'BCS', programName: 'BSc Computer Science' }],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/academic/useCourseUnits', () => ({
  useCourseUnitDropdown: () => ({
    data: [{ courseUnitGuid: 'cu-1', courseUnitCode: 'CS301', courseUnitName: 'Data Structures' }],
    isLoading: false,
    isFetching: false,
  }),
}))

vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({
    data: [{ campusGuid: 'camp-1', campusName: 'Main Campus' }],
    isLoading: false,
  }),
}))

vi.mock('@/lib/api/academic/campus', () => ({
  getCampusDropdown: vi.fn(async () => [{ campusGuid: 'camp-1', campusName: 'Main Campus' }]),
}))

vi.mock('@/lib/api/academic/programMaster', () => ({
  getApprovedProgramsByCampus: vi.fn(async () => [{ programGuid: 'prog-1', programCode: 'BCS', programName: 'BSc Computer Science' }]),
}))

vi.mock('@/lib/api/academic/semester', () => ({
  getSemestersForProgram: vi.fn(async () => []),
}))

vi.mock('@/lib/api/academic/batch', () => ({
  getBatchDropdownForSemesters: vi.fn(async () => []),
}))

vi.mock('@/lib/api/academic/programCourseUnits', () => ({
  getProgramCourseUnitsDropdown: vi.fn(async () => []),
}))

vi.mock('@/lib/api/student/sponsor', () => ({
  getSponsorCategoriesDropdown: vi.fn(async () => []),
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
  ReportExportControls: ({ canExportOverride, hideWithoutPermission }: { canExportOverride?: boolean; hideWithoutPermission?: boolean }) => {
    const allowed = canExportOverride !== undefined ? canExportOverride : Boolean(state.permissions.export)
    if (hideWithoutPermission && !allowed) return null
    return <button type="button">Export to Excel</button>
  },
}))

vi.mock('@/lib/api/assessment/assessmentAbsenteeReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/assessmentAbsenteeReport')>()
  return {
    ...actual,
    getAssessmentAbsenteePreview: (...args: unknown[]) => state.getAssessmentAbsenteePreview(...args),
    exportAssessmentAbsenteeReport: (...args: unknown[]) => state.exportAssessmentAbsenteeReport(...args),
  }
})

vi.mock('@/lib/api/assessment/examScheduleReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/examScheduleReport')>()
  return {
    ...actual,
    getExamScheduleReportPreview: (...args: unknown[]) => state.getExamScheduleReportPreview(...args),
    exportExamScheduleReport: (...args: unknown[]) => state.exportExamScheduleReport(...args),
  }
})

vi.mock('@/lib/api/assessment/exitSurveyReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/exitSurveyReport')>()
  return {
    ...actual,
    getExitSurveyReportYears: (...args: unknown[]) => state.getExitSurveyReportYears(...args),
    getExitSurveyReportPreview: (...args: unknown[]) => state.getExitSurveyReportPreview(...args),
    exportExitSurveyReport: (...args: unknown[]) => state.exportExitSurveyReport(...args),
  }
})

vi.mock('@/lib/api/assessment/iaEvaluationReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/iaEvaluationReport')>()
  return {
    ...actual,
    getIaEvaluationReportPreview: (...args: unknown[]) => state.getIaEvaluationReportPreview(...args),
    exportIaEvaluationReport: (...args: unknown[]) => state.exportIaEvaluationReport(...args),
  }
})

vi.mock('@/lib/api/assessment/pendingQpReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/pendingQpReport')>()
  return {
    ...actual,
    getPendingQpReportPreview: (...args: unknown[]) => state.getPendingQpReportPreview(...args),
    exportPendingQpReport: (...args: unknown[]) => state.exportPendingQpReport(...args),
  }
})

vi.mock('@/lib/api/assessment/uePendingMarkEntryReport', () => ({
  getUePendingMarkEntryPreview: (...args: unknown[]) => state.getUePendingMarkEntryPreview(...args),
  exportUePendingMarkEntryReport: (...args: unknown[]) => state.exportUePendingMarkEntryReport(...args),
}))

vi.mock('@/lib/api/assessment/ueQpReport', () => ({
  getUeQpPreview: (...args: unknown[]) => state.getUeQpPreview(...args),
  getUeQpSummary: (...args: unknown[]) => state.getUeQpSummary(...args),
  exportUeQpReport: (...args: unknown[]) => state.exportUeQpReport(...args),
}))

vi.mock('@/lib/api/assessment/resitReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/resitReport')>()
  return {
    ...actual,
    getResitReportPreview: (...args: unknown[]) => state.getResitReportPreview(...args),
    exportResitReport: (...args: unknown[]) => state.exportResitReport(...args),
  }
})

vi.mock('@/lib/api/assessment/ueAbsenteeReport', () => ({
  getUeAbsenteePreview: (...args: unknown[]) => state.getUeAbsenteePreview(...args),
  exportUeAbsenteeReport: (...args: unknown[]) => state.exportUeAbsenteeReport(...args),
}))

import AssessmentAbsenteeReportPage from '@/app/assessment/reports/assessment-absentee/page'
import ExamScheduleReportPage from '@/app/assessment/reports/exam-schedule/page'
import ExitSurveyReportPage from '@/app/assessment/reports/exit-survey/page'
import IaEvaluationReportPage from '@/app/assessment/reports/ia-evaluation/page'
import PendingQpReportPage from '@/app/assessment/reports/pending-qp/page'
import UePendingMarkEntryReportPage from '@/app/assessment/reports/ue-pending-mark-entry/page'
import UeQpReportPage from '@/app/assessment/reports/ue-qp/page'
import ResitReportPage from '@/app/assessment/resit-report/page'
import UeAbsenteeReportPage from '@/app/assessment/ue-attendance/absentee-report/page'
import { AuthError } from '@/lib/api/client'

describe('Assessment Reports E2E Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, export: true }
  })

  it('RPT-025 Assessment Absentee: requires Assessment Type, loads rows, gates export, and resets', async () => {
    state.getAssessmentAbsenteePreview.mockResolvedValueOnce({
      items: [{
        studentGuid: 's-1',
        studentNumber: '012250610',
        studentName: 'JOHN OKELLO',
        programmeCode: 'BCS',
        semesterCode: 2,
        courseUnitGuid: 'cu-1',
        unitCode: 'CS301',
        unitName: 'Data Structures',
        phone: '0700000001',
        email: 'john@example.com',
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })

    const { user } = renderUi(<AssessmentAbsenteeReportPage />)
    const processBtn = screen.getByRole('button', { name: /Process/ })
    expect(processBtn).toBeDisabled()

    await pickOptionFor(user, 'Assessment Type', 'Class Test')
    expect(processBtn).toBeEnabled()

    await user.click(processBtn)
    await waitFor(() => expect(screen.getByText('JOHN OKELLO')).toBeInTheDocument())
    expect(state.getAssessmentAbsenteePreview).toHaveBeenCalledTimes(1)
    expect(state.getAssessmentAbsenteePreview).toHaveBeenCalledWith(
      { category: 1, campusGuid: undefined, term: 0 },
      1,
      15,
    )
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Choose Assessment Type, then Process')).toBeInTheDocument()
  })

  it('Exam Schedule Report: loads rows + summary counts and validates date range', async () => {
    state.getExamScheduleReportPreview.mockResolvedValueOnce({
      summary: {
        totalRows: 1,
        byScheduleType: [{ scheduleType: 1, scheduleTypeName: 'University Exam', rowCount: 1 }],
      },
      rows: {
        items: [{
          scheduleType: 1,
          scheduleTypeName: 'University Exam',
          scheduleGuid: 'sch-1',
          isScheduled: true,
          date: '2026-10-29',
          dayOfWeek: 'Thursday',
          startTime: '09:00:00',
          endTime: '12:00:00',
          intakeName: 'Fall 2026 (20262)',
          programCode: 'BCS',
          programName: 'BSc Computer Science',
          semesterName: 'Year 2 Sem 1',
          unitCode: 'CS301',
          unitName: 'Data Structures',
          ueType: 0,
          mode: 1,
          maxMark: 100,
          publishStatus: 1,
          scheduledByName: 'Admin',
          scheduledDate: '2026-10-01T08:00:00',
          questionCount: 40,
          questionsLastUploadedDate: '2026-10-15T10:30:00',
          questionsLastUploadedByName: 'Lecturer',
          questionVerification: 2,
          courseUnitGuid: 'cu-1',
          applicantCount: 12,
          questionsRequired: 20,
          questionsAvailable: 40,
          questionsReady: true,
        }],
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
      },
    })

    const { user } = renderUi(<ExamScheduleReportPage />)
    await user.click(screen.getByRole('button', { name: /Process/ }))

    await waitFor(() => expect(screen.getByText('CS301')).toBeInTheDocument())
    expect(state.getExamScheduleReportPreview).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Verified', { selector: 'span.badge' })).toHaveClass('badge', 'badge-green')
    expect(screen.getByText('Ready', { selector: 'span.badge' })).toHaveClass('badge', 'badge-green')
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    state.getExamScheduleReportPreview.mockResolvedValueOnce({
      summary: { totalRows: 0, byScheduleType: [] },
      rows: { items: [], totalCount: 0, pageNumber: 1, pageSize: 15 },
    })

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    const dateInputs = screen.getAllByPlaceholderText('dd/mm/yyyy')
    await user.type(dateInputs[0], '01102026')
    await user.tab()
    await user.type(dateInputs[1], '31102026')
    await user.tab()
    await user.click(screen.getByRole('button', { name: /Process/ }))

    await waitFor(() => expect(screen.getByText('No schedules match these filters')).toBeInTheDocument())
    expect(state.getExamScheduleReportPreview).toHaveBeenCalledTimes(2)
    expect(state.getExamScheduleReportPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({ fromDate: '2026-10-01', toDate: '2026-10-31', schedulingStatus: 0 }),
      1,
    )
    expect(screen.getByText('01 Oct 2026 – 31 Oct 2026')).toBeInTheDocument()
  })

  it('Exit Survey Student List: preselects currentYear, loads preview, searches, and cancels', async () => {
    state.getExitSurveyReportYears.mockResolvedValue({ years: [2025, 2026], currentYear: 2026 })
    state.getExitSurveyReportPreview.mockResolvedValueOnce({
      items: [{
        studentNumber: '012220000',
        studentName: 'STUDENT ONE',
        exitSurvey: 'Completed',
        collectionDate: '2026-01-15T10:00:00',
        collectedBy: 'REGISTRAR',
        phone: '0700000000',
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })

    const { user } = renderUi(<ExitSurveyReportPage />)
    await waitFor(() => expect(shownIn('Graduation Year')).toBe('2026'))

    await user.click(screen.getByRole('button', { name: 'Report' }))
    await waitFor(() => expect(screen.getByText('STUDENT ONE')).toBeInTheDocument())
    expect(state.getExitSurveyReportPreview).toHaveBeenCalledWith(2026, undefined, 1, 15)
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    state.getExitSurveyReportPreview.mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 1, pageSize: 15 })
    await user.type(screen.getByPlaceholderText(/Search number, name/i), 'NOPE')
    await waitFor(() => expect(screen.getByText('No exit survey records found')).toBeInTheDocument(), { timeout: 1500 })
    expect(state.getExitSurveyReportPreview).toHaveBeenCalledWith(2026, 'NOPE', 1, 15)

    await user.click(screen.getByRole('button', { name: /^Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Select Graduation Year, then click Report')).toBeInTheDocument()
  })

  it('IA Evaluation Report: preselects currentIntake, renders unit summary + rows, and validates min search length', async () => {
    state.getIaEvaluationReportPreview.mockResolvedValueOnce({
      summary: {
        totalRows: 1,
        totalStudents: 1,
        evaluatedCount: 1,
        pendingCount: 2,
        averagePercent: 78,
        byUnit: [{
          programCode: 'BBA',
          programName: 'Business Admin',
          semesterName: 'Year 1 Sem 1',
          unitCode: 'BBA1101',
          unitName: 'Management',
          enrolledStudents: 20,
          submittedStudents: 15,
          evaluatedCount: 13,
          pendingCount: 2,
          averagePercent: 78,
        }],
      },
      rows: {
        items: [{
          studentGuid: 's-ia-1',
          studentNumber: '012240040',
          studentName: 'NAMBAFU JEMIMAH',
          campusCode: '01',
          campusName: 'Main Campus',
          programCode: 'BBA',
          programName: 'Business Admin',
          semesterName: 'Year 1 Sem 1',
          batchCode: 'BBA24',
          sponsorCategory: 'SELF',
          unitCode: 'BBA1101',
          unitName: 'Management',
          category: 1,
          categoryName: 'Class Test',
          status: 1,
          statusName: 'Evaluated',
          mark: 39,
          maxMark: 50,
          evaluatedByName: 'DR. TEST',
          evaluatedDate: '2026-09-12T15:35:00',
          comment: 'Good work',
        }],
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
      },
    })

    const { user } = renderUi(<IaEvaluationReportPage />)
    await waitFor(() => expect(shownIn('Intake')).toContain('Fall 2026'))

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('NAMBAFU JEMIMAH')).toBeInTheDocument())
    expect(state.getIaEvaluationReportPreview).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/By unit · 1 unit/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Most pending' }))
    expect(screen.getByRole('button', { name: 'Most pending' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.type(screen.getByPlaceholderText(/Name, reg no, student number/i), 'ab')
    await user.click(screen.getByRole('button', { name: /Process/ }))
    expect(screen.getByText(/Type at least 3 characters/i)).toBeInTheDocument()
    expect(state.getIaEvaluationReportPreview).toHaveBeenCalledTimes(1)
  })

  it('Pending QP Upload Report: requires Category, shows Class Activity hint, and gates export without permission', async () => {
    state.permissions = { get: true, export: false }
    state.getPendingQpReportPreview.mockResolvedValueOnce({
      items: [{
        courseUnitGuid: 'cu-1',
        unitCode: 'BAI1212-1',
        unitName: 'Portfolio Development using Python(BAI1212-1)',
        lecturer: 'LECTURER NAME',
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })

    const { user } = renderUi(<PendingQpReportPage />)
    const processBtn = screen.getByRole('button', { name: /Process/ })
    expect(processBtn).toBeDisabled()

    await pickOptionFor(user, 'Category', 'Class Activity')
    expect(screen.getByText(/Class Activity is not in use at present/i)).toBeInTheDocument()
    expect(processBtn).toBeEnabled()

    await user.click(processBtn)
    await waitFor(() => expect(screen.getByText('BAI1212-1')).toBeInTheDocument())
    expect(state.getPendingQpReportPreview).toHaveBeenCalledWith({ category: 3, campusGuid: undefined, term: 0 }, 1, 15)
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
  })

  it('RPT-037 UE Mark Entry Pending List: loads rows, handles empty state, and resets', async () => {
    state.getUePendingMarkEntryPreview.mockResolvedValueOnce({
      items: [{
        programmeCode: 'BBAIBS22',
        semesterCode: 3,
        courseUnit: 'Global Business Environment - BBA2111',
        type: '',
        lecturer: 'NICHOLAS SSEBIYONGA',
        pendingCount: 28,
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })

    const { user } = renderUi(<UePendingMarkEntryReportPage />)
    await user.click(screen.getByRole('button', { name: /Load Report/ }))

    await waitFor(() => expect(screen.getByText('NICHOLAS SSEBIYONGA')).toBeInTheDocument())
    expect(state.getUePendingMarkEntryPreview).toHaveBeenCalledWith({ campusGuid: null, term: 0 }, 1, 15)
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    state.getUePendingMarkEntryPreview.mockResolvedValueOnce({ items: [], totalCount: 0, pageNumber: 1, pageSize: 15 })
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('No pending mark entries found for the selected filters.')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Run the report to view pending UE mark entries.')).toBeInTheDocument()
  })

  it('RPT-038 UE QP Details Report: supports Detailed preview and Summary mode', async () => {
    state.getUeQpPreview.mockResolvedValueOnce({
      items: [{
        courseUnitGuid: 'cu-1',
        unitCode: 'DCS1103',
        unitName: 'Computer Hardware',
        faculty: 'JAMES ITUNGO',
        submitted: true,
        verified: false,
        printed: true,
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })
    state.getUeQpSummary.mockResolvedValueOnce({
      unitCount: 283,
      submitted: 279,
      verified: 201,
      printed: 269,
    })

    const { user } = renderUi(<UeQpReportPage />)
    const loadBtn = screen.getByRole('button', { name: /Load Report/ })
    expect(loadBtn).toBeDisabled()

    await pickOptionFor(user, 'Campus', 'Main Campus')
    await pickOptionFor(user, 'Term', 'Term 1')
    expect(loadBtn).toBeEnabled()

    await user.click(loadBtn)
    await waitFor(() => expect(screen.getByText('UE QP Detailed List')).toBeInTheDocument())
    expect(state.getUeQpPreview).toHaveBeenCalledWith('camp-1', 1, 1, 15)
    expect(screen.getByText('No')).toHaveClass('badge', 'badge-red')

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByLabelText('Summary'))
    await user.click(screen.getByRole('button', { name: /Load Report/ }))

    await waitFor(() => expect(screen.getByText('UE QP Summary')).toBeInTheDocument())
    expect(state.getUeQpSummary).toHaveBeenCalledWith('camp-1', 1)
    expect(screen.getByText('283')).toBeInTheDocument()
  })

  it('Resit Application Report: loads summary + badges and handles no-active-resit 400 error', async () => {
    state.getResitReportPreview.mockResolvedValueOnce({
      summary: {
        total: 10,
        feePaid: 6,
        feeUnpaid: 4,
        examScheduled: 7,
        examNotScheduled: 3,
      },
      items: {
        items: [{
          resitApplicationGuid: 'res-1',
          studentGuid: 's-1',
          studentRegNo: '012240100',
          studentNum: '012240100',
          studentName: 'AMINA NAKATO',
          programName: 'BSc Computer Science',
          programCode: 'BCS',
          campusName: 'Main Campus',
          semesterName: 'Sem 2',
          semesterCode: 2,
          courseUnitGuid: 'cu-1',
          unitCode: 'CS301',
          unitName: 'Data Structures',
          unitTypeName: 'Core',
          ueType: 0,
          cw: true,
          ue: true,
          feeStatus: 1,
          email: 'amina@example.com',
          phone: '0700000000',
          examScheduled: true,
        }],
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
      },
      courseUnitCode: null,
      courseUnitName: null,
    })

    const { user } = renderUi(<ResitReportPage />)
    await user.click(screen.getByRole('button', { name: /Process/ }))

    await waitFor(() => expect(screen.getByText('AMINA NAKATO')).toBeInTheDocument())
    expect(screen.getByText('10 total')).toBeInTheDocument()
    expect(screen.getByText('Paid')).toHaveClass('badge', 'badge-green')

    state.getResitReportPreview.mockRejectedValueOnce(new AuthError('bad_request', 'No active resit period for this intake', undefined, 400))
    await user.click(screen.getByRole('button', { name: /Change filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('No active resit period')).toBeInTheDocument())
  })

  it('UE Absentee Report: requires valid date range, loads rows, and resets', async () => {
    state.getUeAbsenteePreview.mockResolvedValueOnce({
      items: [{
        studentNumber: '012240336',
        studentName: 'AMIE S LAMIN',
        phone: '+256700000001',
        email: 'amie@example.com',
        examDate: '2026-10-29',
        intakeName: 'Fall 2026 (20262)',
        programName: 'BSc Computer Science',
        unitCode: 'CS301',
        unitName: 'Data Structures',
        examType: 0,
      }],
      totalCount: 1,
    })

    const { user } = renderUi(<UeAbsenteeReportPage />)
    const loadBtn = screen.getByRole('button', { name: /Load Report/ })
    expect(loadBtn).toBeDisabled()

    await user.type(screen.getByPlaceholderText('Select start date'), '01102026')
    await user.tab()
    await user.type(screen.getByPlaceholderText('Select end date'), '31102026')
    await user.tab()
    expect(loadBtn).toBeEnabled()

    await user.click(loadBtn)
    await waitFor(() => expect(screen.getByText('AMIE S LAMIN')).toBeInTheDocument())
    expect(state.getUeAbsenteePreview).toHaveBeenCalledWith(
      {
        dateFrom: '2026-10-01',
        dateTo: '2026-10-31',
        intakeGuid: null,
        programGuid: null,
        courseUnitGuid: null,
        ueType: null,
      },
      1,
      50,
    )
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Select a date range to view UE absentees.')).toBeInTheDocument()
  })

  it('UE Absentee Report: says when the dates cover more than 365 days, and clears it once they fit', async () => {
    const { user } = renderUi(<UeAbsenteeReportPage />)
    const loadBtn = screen.getByRole('button', { name: /Load Report/ })
    const from = screen.getByPlaceholderText('Select start date')
    await user.type(from, '01122025')
    await user.tab()
    await user.type(screen.getByPlaceholderText('Select end date'), '28122026')
    await user.tab()
    expect(screen.getByRole('alert')).toHaveTextContent('The dates cover 392 days. The most allowed is 365.')
    expect(loadBtn).toBeDisabled()

    await user.clear(from)
    await user.type(from, '28122025')
    await user.tab()
    expect(screen.queryByText(/The dates cover/)).not.toBeInTheDocument()
    expect(loadBtn).toBeEnabled()
  })
})
