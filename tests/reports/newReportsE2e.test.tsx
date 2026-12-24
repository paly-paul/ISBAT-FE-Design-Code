import { act, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi, shownIn } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getFinalistPreview: vi.fn(),
  exportFinalistReport: vi.fn(),
  getUeExamAttendancePreview: vi.fn(),
  downloadUeExamAttendanceExcel: vi.fn(),
  exportUeExamAttendanceReport: vi.fn(),
  getCorporateDiscountPreview: vi.fn(),
  exportCorporateDiscountReport: vi.fn(),
  getDailyCollectionPreview: vi.fn(),
  exportDailyCollectionReport: vi.fn(),
  permissions: { get: true, export: false },
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'int-old', intakeCode: 20221, description: 'Spring 2022', currentIntake: false },
      { intakeGuid: 'int-cur', intakeCode: 20262, description: 'Fall 2026', currentIntake: true },
      { intakeGuid: 'int-next', intakeCode: 20271, description: 'Spring 2027', currentIntake: false },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [], isLoading: false }),
}))

vi.mock('@/hooks/academic/useCourseUnits', () => ({
  useCourseUnitDropdown: () => ({ data: [], isLoading: false }),
}))

vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Main Campus' }], isLoading: false }),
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

vi.mock('@/lib/api/finance/cooperate', () => ({
  getCooperatesDropdown: vi.fn(async () => []),
}))

vi.mock('@/lib/api/assessment/finalistReport', () => ({
  getFinalistPreview: (...args: unknown[]) => state.getFinalistPreview(...args),
  exportFinalistReport: (...args: unknown[]) => state.exportFinalistReport(...args),
}))

vi.mock('@/lib/api/assessment/ueExamAttendanceReport', () => ({
  getUeExamAttendancePreview: (...args: unknown[]) => state.getUeExamAttendancePreview(...args),
  downloadUeExamAttendanceExcel: (...args: unknown[]) => state.downloadUeExamAttendanceExcel(...args),
  exportUeExamAttendanceReport: (...args: unknown[]) => state.exportUeExamAttendanceReport(...args),
}))

vi.mock('@/lib/api/finance/corporateDiscountReport', () => ({
  getCorporateDiscountPreview: (...args: unknown[]) => state.getCorporateDiscountPreview(...args),
  exportCorporateDiscountReport: (...args: unknown[]) => state.exportCorporateDiscountReport(...args),
}))

vi.mock('@/lib/api/finance/dailyCollectionReport', () => ({
  getDailyCollectionPreview: (...args: unknown[]) => state.getDailyCollectionPreview(...args),
  exportDailyCollectionReport: (...args: unknown[]) => state.exportDailyCollectionReport(...args),
}))

import FinalistReportPage from '@/app/assessment/reports/finalist/page'
import UeExamAttendanceReportPage from '@/app/assessment/ue-attendance/report/page'
import CorporateDiscountReportPage from '@/app/finance/reports/corporate-discount/page'
import DailyCollectionReportPage from '@/app/finance/reports/daily-collection/page'
import { AuthError } from '@/lib/api/client'

describe('New Reports E2E Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, export: false }
  })

  it('RPT-056 Finalist: avoids duplicate GET /preview after search, supports Reset without re-selecting currentIntake, and shows search empty row', async () => {
    state.getFinalistPreview.mockResolvedValue({
      items: [{
        studentNumber: '011240000',
        studentName: 'AMIE S LAMIN',
        email: 'amie@example.com',
        mobile: '0700000000',
        programme: 'BSCAF',
        semester: 6,
        batch: 'BSCAF24',
        category: 'SELF',
        registrationType: 'Regular Student',
        campus: 'Main Campus',
        userName: 'amie',
        totalUnits: 29,
        passedUnits: 20,
        resitCount: 9,
        resitUnits: 'BAF3121',
      }],
      totalCount: 1,
    })

    const { user } = renderUi(<FinalistReportPage />)
    expect(shownIn('Academic Session')).toBe('Fall 2026 (20262)')

    await user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('AMIE S LAMIN')).toBeInTheDocument())
    expect(state.getFinalistPreview).toHaveBeenCalledTimes(1)

    state.getFinalistPreview.mockResolvedValueOnce({ items: [], totalCount: 0 })
    const searchInput = screen.getByPlaceholderText(/Search student/i)
    await user.type(searchInput, 'NONEXISTENT')
    await waitFor(() => expect(screen.getByText('No records found.')).toBeInTheDocument(), { timeout: 1500 })
    expect(state.getFinalistPreview).toHaveBeenCalledTimes(2)

    state.getFinalistPreview.mockResolvedValueOnce({
      items: [{
        studentNumber: '011240001',
        studentName: 'JOHN KATO',
        email: null,
        mobile: null,
        programme: 'BSCAF',
        semester: 6,
        batch: 'BSCAF24',
        category: null,
        registrationType: null,
        campus: null,
        userName: null,
        totalUnits: 20,
        passedUnits: 20,
        resitCount: 0,
        resitUnits: null,
      }],
      totalCount: 1,
    })
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('JOHN KATO')).toBeInTheDocument())
    await act(async () => { await new Promise(r => setTimeout(r, 350)) })
    expect(state.getFinalistPreview).toHaveBeenCalledTimes(3)

    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(shownIn('Academic Session')).toBe('Select academic session')
  })

  it('RPT-036 UE Exam Attendance: shows 404 toast on Download Excel and gates export on .get permission', async () => {
    state.getUeExamAttendancePreview.mockResolvedValueOnce({
      items: [{
        universityExamGuid: 'ue-1',
        examDate: '2026-10-29',
        intakeGuid: null,
        programGuid: null,
        courseUnitGuid: null,
        semesterGuid: null,
        examType: 0,
        startTime: '08:00:00',
        endTime: '10:00:00',
        totalEnrolled: 50,
        presentCount: 45,
        absentCount: 5,
      }],
      totalCount: 1,
    })
    state.downloadUeExamAttendanceExcel.mockRejectedValueOnce(new AuthError('not_found', 'Not found'))

    const { user } = renderUi(<UeExamAttendanceReportPage />)
    await user.type(screen.getByPlaceholderText('Select start date'), '01102026')
    await user.tab()
    await user.type(screen.getByPlaceholderText('Select end date'), '25102026')
    await user.tab()

    await user.click(screen.getByRole('button', { name: /Load Report/ }))
    await waitFor(() => expect(screen.getByText('Scheduled Exams')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Download Excel/ }))
    await waitFor(() => expect(screen.getByText('No exams found for the selected filters.')).toBeInTheDocument())
  })

  it('RPT-044 Corporate Discount: renders valid badge classes and formats Amount values', async () => {
    state.getCorporateDiscountPreview.mockResolvedValueOnce({
      items: [{
        studentGuid: 's1',
        studentNumber: '011240001',
        studentName: 'ALICE',
        semesterGuid: null,
        semesterName: 'Sem 1',
        semCode: 1,
        programGuid: null,
        programCode: 'BCS',
        programName: 'Computer Science',
        discountGuid: null,
        discountName: 'Fixed 1000',
        type: { value: 1, name: 'Amount' },
        value: 1000,
        status: { value: 1, name: 'Active' },
        cooperateGuid: null,
        cooperateName: 'ACME Corp',
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })

    const { user } = renderUi(<CorporateDiscountReportPage />)
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('ALICE')).toBeInTheDocument())
    expect(screen.getByText('Active')).toHaveClass('badge', 'badge-green')
    expect(screen.getByText('1,000.00')).toBeInTheDocument()
  })

  it('RPT-046 Daily Collection: avoids crashing on undefined numeric amounts', async () => {
    state.getDailyCollectionPreview.mockResolvedValueOnce({
      totals: [{ currencyCode: 'UGX', amount: undefined, discount: 0, net: 100 } as unknown],
      items: [{
        date: '2026-12-23T00:00:00',
        receipt: 'R-1',
        studentNumber: '011240001',
        studentName: 'BOB',
        programCode: 'BCS',
        programName: 'CS',
        semesterName: 'Sem 1',
        semCode: 1,
        ledgerName: 'Tuition',
        payMode: { value: 1, name: 'Cash' },
        currencyCode: 'UGX',
        amount: undefined,
        discount: undefined,
        net: 500,
      }],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 15,
    })

    const { user } = renderUi(<DailyCollectionReportPage />)
    await user.type(screen.getByPlaceholderText('Select start date'), '01122026')
    await user.tab()
    await user.type(screen.getByPlaceholderText('Select end date'), '24122026')
    await user.tab()

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('BOB')).toBeInTheDocument())
    expect(screen.getByText('500.00')).toBeInTheDocument()
  })
})
