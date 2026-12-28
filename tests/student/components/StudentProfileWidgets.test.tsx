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

describe('StudentAcademicRecord details', () => {
  const show = () => renderUi(<StudentAcademicRecord studentGuid="s1" source="profile" />)
  const semesters = () => (unitsState.data as { semesters: { units: Record<string, unknown>[] }[] }).semesters

  it('shows the summary, and each unit with its marks and result', async () => {
    semesters()[1].units.push({ courseUnitGuid: 'u4', unitCode: 'BIT1203', unitName: 'Networks', credit: 3, iaMarksScored: null, iaMaxMarks: null, ueMarksScored: null, ueMaxMarks: null, passStatus: 'RL' })
    const { user } = show()
    const stats = Array.from(document.querySelectorAll('.sp-tl-stat')).map(e => e.textContent)
    expect(stats).toEqual(['Credits Earned72 of 120 · 60%', 'Units Passed1 of 4', 'Awaiting Results2 · 1 failed', 'Current SemesterSem 2'])
    const row = (name: string) => screen.getByText(name).closest('tr') as HTMLElement
    expect(row('Databases')).toHaveTextContent('BIT1202Databases420 / 3015 / 70Fail')
    expect(row('Data Structures')).toHaveTextContent('Pending')
    expect(within(row('Networks')).getAllByLabelText('Not entered')).toHaveLength(2)
    expect(row('Networks')).toHaveTextContent('Result Late')

    const sem1 = screen.getByRole('button', { name: /Semester 1/ })
    await user.click(sem1)
    expect(row('Intro to IT')).toHaveTextContent('Pass')
    await user.click(sem1)
    expect(screen.queryByText('Intro to IT')).not.toBeInTheDocument()
  })

  it('keeps the semesters when only the credit summary fails', () => {
    Object.assign(creditState, { data: undefined, isError: true, error: new Error('x') })
    show()
    expect(screen.getByText('Couldn’t load the credit summary.')).toBeInTheDocument()
    expect(screen.getByText('Data Structures')).toBeInTheDocument()
  })

  it.each([['not_found', /record couldn’t be found/], ['failure', /no programme, semester or batch assigned yet/]] as const)('%s: the reason, without Try again', (code, message) => {
    Object.assign(unitsState, { data: undefined, isError: true, error: new AuthError(code, code) })
    show()
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Try again/ })).not.toBeInTheDocument()
  })

  it('says so when a semester has no units, or nothing is set up; one semester has no Expand all', () => {
    const data = unitsState.data as Record<string, unknown>
    unitsState.data = { ...data, autoExpandSemesterIndex: 0, semesters: [{ ...semesters()[0], units: [] }] }
    const { rerender } = show()
    expect(screen.getByText('No units in this semester.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Expand all|Collapse all/ })).not.toBeInTheDocument()
    unitsState.data = { ...data, semesters: [] }
    rerender(<StudentAcademicRecord studentGuid="s1" source="profile" />)
    expect(screen.getByText('No curriculum units are set up for this student’s programme yet.')).toBeInTheDocument()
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
    // Totals add up the statement rows per currency, never the fee summary.
    const total = (label: string) => screen.getByText(label, { selector: '.stat-lbl' }).closest('.stat-card')
    expect(total('Total Paid')).toHaveTextContent('UGX 1,500,000.00')
    expect(total('Current Outstanding')).toHaveTextContent('USD 500.00')
    expect(total('Future Payments')).toHaveTextContent('UGX 1,200,000.00')
    expect(screen.getByText('PAY-1')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Outstanding Items \(1\)/ }))
    expect(screen.getByText('Tuition Balance')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Future Payments \(1\)/ }))
    expect(screen.getByText('Sem 3 Fee')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /PDF/ }))
    expect(openSpy).toHaveBeenCalledWith(expect.stringContaining('/api/v1/students/dropout-rejoin/statement/stu-9/pdf'), '_blank')
  })
})

it('StudentFinancialRecord says when each list is empty', async () => {
  statementState.data = { paymentHistory: [], outstandingItems: [], futurePayments: [] }
  const { user } = renderUi(<StudentFinancialRecord studentGuid="s1" />)
  expect(screen.getByText('No payment history.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Outstanding Items \(0\)/ }))
  expect(screen.getByText('Fully settled — no outstanding items.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Future Payments \(0\)/ }))
  expect(screen.getByText('No future payments scheduled.')).toBeInTheDocument()
})

describe('StudentTimeline details', () => {
  const event = (over: Record<string, unknown>) => ({ eventDate: '2025-09-01', semester: 'Sem 1', programme: 'BSc IT', batch: 'BIT-A', academicIntake: 'Fall 2025', feeStructure: 'Fee', remarks: null, isActive: false, ...over })

  it('shows the summary, and marks the current record', () => {
    renderUi(<StudentTimeline studentGuid="s1" />)
    expect(Array.from(document.querySelectorAll('.sp-tl-stat')).map(e => e.textContent))
      .toEqual(['Joined01/09/2025', 'Joined IntakeFall 2025 (20252)', 'Current SemesterSem 2', 'History Records2'])
    const items = Array.from(document.querySelectorAll<HTMLElement>('.sp-tl-item'))
    expect(items[0]).toHaveTextContent('Admitted')
    expect(within(items[0]).queryByText('Current')).not.toBeInTheDocument()
    expect(within(items[1]).getByText('Current')).toBeInTheDocument()
  })

  it('a missing value on either record isn\'t marked as a change', () => {
    timelineState.data = { joinedDate: null, joinedIntake: null, events: [event({ batch: null }), event({ batch: 'BIT-B', semester: null })] }
    renderUi(<StudentTimeline studentGuid="s1" />)
    expect(screen.queryByText(/^was /)).not.toBeInTheDocument()
    expect(screen.getByText('Not recorded')).toBeInTheDocument()
  })

  it('no history, and no permission', () => {
    timelineState.data = { joinedDate: null, joinedIntake: null, events: [] }
    const { rerender } = renderUi(<StudentTimeline studentGuid="s1" />)
    expect(screen.getByText('No history has been recorded for this student since joining.')).toBeInTheDocument()
    Object.assign(timelineState, { data: undefined, isError: true, error: new AuthError('forbidden', 'forbidden') })
    rerender(<StudentTimeline studentGuid="s1" />)
    expect(screen.getByText('Couldn’t load the timeline')).toBeInTheDocument()
    expect(screen.getByText(/don’t have permission to view this student’s timeline/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Try again/ })).not.toBeInTheDocument()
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
