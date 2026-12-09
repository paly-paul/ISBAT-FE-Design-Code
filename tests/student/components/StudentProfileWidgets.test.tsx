// Student Profile Widgets: StudentAcademicRecord, StudentFinancialRecord, StudentTimeline.
import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { renderUi } from '../../helpers/ui'

const creditState: Record<string, unknown> = {}
const unitsState: Record<string, unknown> = {}
const statementState: Record<string, unknown> = {}
const feeSummaryState: Record<string, unknown> = {}
const timelineState: Record<string, unknown> = {}

vi.mock('@/hooks/student/useAcademicRecord', () => ({
  useCreditAccumulation: () => creditState,
  useProgramUnits: () => unitsState,
}))
vi.mock('@/hooks/student/useStudentStatement', () => ({
  useStudentStatement: () => statementState,
  useStudentFeeSummary: () => feeSummaryState,
}))
vi.mock('@/hooks/student/useStudents', () => ({
  useStudentTimeline: () => timelineState,
}))

import { StudentAcademicRecord } from '@/components/student/StudentAcademicRecord'
import { StudentFinancialRecord } from '@/components/student/StudentFinancialRecord'
import { StudentTimeline } from '@/components/student/StudentTimeline'

function resetStates() {
  Object.assign(creditState, { data: { totalCredit: 120, earnedCredit: 72, creditPercentage: 60 }, isLoading: false, isError: false, error: null, refetch: vi.fn() })
  Object.assign(unitsState, {
    data: {
      studentName: 'Kato Samuel',
      studentRegNo: '2026001',
      programGroupName: 'BSc IT',
      totalProgramCredit: 120,
      currentSemesterName: 'Sem 2',
      autoExpandSemesterIndex: 1,
      semesters: [
        {
          semesterGuid: 'sem1',
          semesterName: 'Semester 1',
          isCurrentSemester: false,
          totalSemesterCredit: 18,
          units: [
            { courseUnitGuid: 'u1', unitCode: 'BIT1101', unitName: 'Intro to IT', credit: 4, iaMarksScored: 28, iaMaxMarks: 30, ueMarksScored: 50, ueMaxMarks: 70, passStatus: 'Pass' },
          ],
        },
        {
          semesterGuid: 'sem2',
          semesterName: 'Semester 2',
          isCurrentSemester: true,
          totalSemesterCredit: 15,
          units: [
            { courseUnitGuid: 'u2', unitCode: 'BIT1201', unitName: 'Data Structures', credit: 4, iaMarksScored: 10, iaMaxMarks: 30, ueMarksScored: null, ueMaxMarks: null, passStatus: 'Pending' },
            { courseUnitGuid: 'u3', unitCode: 'BIT1202', unitName: 'Databases', credit: 4, iaMarksScored: 20, iaMaxMarks: 30, ueMarksScored: 15, ueMaxMarks: 70, passStatus: 'Fail' },
          ],
        },
      ],
    },
    isLoading: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  })
  Object.assign(statementState, {
    data: {
      paymentHistory: [
        { paymentGuid: 'p1', slNo: 1, paymentCode: 'PAY-1', payDate: '2026-09-01', semesterName: 'Sem 1', payType: 'Bank', receipt: 'R-01', amount: 1500000, currencyName: 'UGX', category: 1 },
      ],
      outstandingItems: [
        { ledgerGuid: 'l1', slNo: 1, description: 'Tuition Balance', semesterName: 'Sem 2', category: 1, outstanding: 500, currencyCode: 'USD', currencyName: 'USD' },
      ],
      futurePayments: [
        { slNo: 1, description: 'Sem 3 Fee', semesterName: 'Sem 3', amountDue: 1200000, currencyCode: 'UGX', currencyName: 'UGX' },
      ],
    },
    isLoading: false,
    isError: false,
    error: null,
  })
  Object.assign(feeSummaryState, {
    data: { totalAmountPaidUgx: 2500000, totalAmountPaidUsd: 300, toBePaidUgx: 0, toBePaidUsd: 0 },
  })
  Object.assign(timelineState, {
    data: {
      joinedDate: '2025-09-01',
      joinedIntake: 'Fall 2025 (20252)',
      events: [
        { eventDate: '2025-09-01', semester: 'Sem 1', programme: 'BSc IT', batch: 'BIT-A', academicIntake: 'Fall 2025', feeStructure: 'Standard UGX', remarks: 'Admitted', isActive: false },
        { eventDate: '2026-02-01', semester: 'Sem 2', programme: 'BSc IT', batch: 'BIT-B', academicIntake: 'Spring 2026', feeStructure: 'Standard UGX', remarks: 'Batch updated', isActive: true },
      ],
    },
    isLoading: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  })
}

beforeEach(() => {
  resetStates()
})

describe('StudentAcademicRecord', () => {
  it('shows loading and final vs retryable error states accurately', async () => {
    unitsState.isLoading = true
    const { user, rerender } = renderUi(<StudentAcademicRecord studentGuid="s1" source="profile" />)
    expect(screen.getByText('Loading academic record…')).toBeInTheDocument()

    unitsState.isLoading = false
    unitsState.isError = true
    unitsState.data = undefined
    unitsState.error = new AuthError('forbidden', 'forbidden')
    rerender(<StudentAcademicRecord studentGuid="s1" source="profile" />)
    expect(screen.getByText(/don’t have permission to view this student’s academic record/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Try again/ })).not.toBeInTheDocument()

    unitsState.error = new Error('Temporary gateway timeout')
    creditState.isError = true
    rerender(<StudentAcademicRecord studentGuid="s1" source="profile" />)
    expect(screen.getByText('Temporary gateway timeout')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try again/ }))
    expect(unitsState.refetch).toHaveBeenCalledTimes(1)
    expect(creditState.refetch).toHaveBeenCalledTimes(1)
  })

  it('auto-expands the server-flagged semester, renders credit meter & marks, and supports Expand all / Collapse all', async () => {
    const { user } = renderUi(<StudentAcademicRecord studentGuid="s1" source="profile" />)
    expect(screen.getByRole('progressbar', { name: 'Programme credits earned' })).toHaveAttribute('aria-valuenow', '60')
    expect(screen.getByText('Data Structures')).toBeInTheDocument()
    expect(screen.queryByText('Intro to IT')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Expand all/ }))
    expect(screen.getByText('Intro to IT')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Collapse all/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Collapse all/ }))
    expect(screen.queryByText('Data Structures')).not.toBeInTheDocument()
  })
})

describe('StudentFinancialRecord', () => {
  it('shows loading/error states, renders multi-currency summaries, switches tabs, and opens statement PDF', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    statementState.isLoading = true
    const { user, rerender } = renderUi(<StudentFinancialRecord studentGuid="stu-9" />)
    expect(screen.getByText('Loading financial statement…')).toBeInTheDocument()

    statementState.isLoading = false
    statementState.isError = true
    statementState.data = undefined
    statementState.error = new AuthError('not_found', 'not_found')
    rerender(<StudentFinancialRecord studentGuid="stu-9" />)
    expect(screen.getByText('No statement is available for this student.')).toBeInTheDocument()

    resetStates()
    rerender(<StudentFinancialRecord studentGuid="stu-9" />)
    expect(screen.getByText(/2,500,000\.00/)).toBeInTheDocument()
    expect(screen.getByText('PAY-1')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Outstanding Items \(1\)/ }))
    expect(screen.getByText('Tuition Balance')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Future Payments \(1\)/ }))
    expect(screen.getByText('Sem 3 Fee')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /PDF/ }))
    expect(openSpy).toHaveBeenCalledWith(expect.stringContaining('/api/v1/students/dropout-rejoin/statement/stu-9/pdf'), '_blank')
  })
})

describe('StudentTimeline', () => {
  it('hides retry on forbidden/not_found, retries otherwise, and renders diff "was ..." indicators for changed attributes', async () => {
    timelineState.isError = true
    timelineState.data = undefined
    timelineState.error = new AuthError('not_found', 'not_found')
    const { user, rerender } = renderUi(<StudentTimeline studentGuid="s1" />)
    expect(screen.getByText(/This student’s record couldn’t be found/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Try again/ })).not.toBeInTheDocument()

    timelineState.error = new Error('Network error')
    rerender(<StudentTimeline studentGuid="s1" />)
    await user.click(screen.getByRole('button', { name: /Try again/ }))
    expect(timelineState.refetch).toHaveBeenCalledTimes(1)

    resetStates()
    rerender(<StudentTimeline studentGuid="s1" />)
    expect(screen.getByText('Batch updated')).toBeInTheDocument()
    const items = document.querySelectorAll('.sp-tl-item')
    expect(items).toHaveLength(2)
    expect(within(items[1] as HTMLElement).getByText('was Sem 1')).toBeInTheDocument()
    expect(within(items[1] as HTMLElement).getByText('was BIT-A')).toBeInTheDocument()
    expect(within(items[1] as HTMLElement).getByText('was Fall 2025')).toBeInTheDocument()
  })
})
