import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  previewFn: vi.fn(),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({ get: true, export: true }),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [], isLoading: false }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [], isLoading: false }),
}))
vi.mock('@/hooks/finance/useFinanceEnum', () => ({
  useFinanceEnum: () => ({ data: [{ value: 1, name: 'Applied' }, { value: 2, name: 'NotApplied' }, { value: 3, name: 'Cancelled' }], isLoading: false }),
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: () => <button type="button">Export to Excel</button>,
}))
vi.mock('@/components/finance/useReportColumnFilters', () => ({
  useReportColumnFilters: () => ({
    filters: {},
    chips: [],
    isActive: false,
    clear: vi.fn(),
    header: (key: string) => <th key={key}>{key}</th>,
  }),
}))
vi.mock('@/lib/api/finance/discountReport', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/finance/discountReport')>('@/lib/api/finance/discountReport')
  return {
    ...actual,
    getDiscountDropdown: vi.fn(async () => []),
    getDiscountReportPreview: (...args: unknown[]) => state.previewFn(...args),
    exportDiscountReport: vi.fn(),
  }
})

import DiscountReportPage from '@/app/finance/reports/discount/page'

describe('DiscountReportPage Assigned/Cancelled Rows (ANL-007)', () => {
  beforeEach(() => {
    state.previewFn.mockReset()
  })

  it('renders Status, Assigned, notApplied/cancelled header counts, assignedDate, and dash for unapplied 0 amounts', async () => {
    state.previewFn.mockResolvedValueOnce({
      summary: {
        totalRows: 2,
        totalStudents: 2,
        notAppliedCount: 1,
        cancelledCount: 1,
        byCurrency: [{ currencyCode: 'UGX', rowCount: 1, studentCount: 1, totalDiscount: 450000 }],
      },
      rows: {
        totalCount: 2,
        pageNumber: 1,
        pageSize: 15,
        items: [
          {
            payDate: '2026-09-14T00:00:00',
            receipt: '169218',
            studentNumber: '012240210',
            studentName: 'Amina Nakato',
            programCode: 'BSCS',
            programName: 'BSc Computer Science',
            semesterName: 'Semester 3',
            semCode: 3,
            discountName: 'Staff Child 20%',
            source: { value: 1, name: 'DirectPayment' },
            payMode: { value: 1, name: 'Cash' },
            currencyCode: 'UGX',
            discountAmount: 450000,
            status: { value: 1, name: 'Applied' },
            assignedCalcType: null,
            assignedAmtPer: null,
            assignedDate: null,
          },
          {
            payDate: null,
            receipt: null,
            studentNumber: '012220160',
            studentName: 'Godfrey Abasa',
            programCode: 'MBAS22',
            programName: 'MBA - S22',
            semesterName: 'Year One - Semester One',
            semCode: 1,
            discountName: 'MBA 25%',
            source: null,
            payMode: null,
            currencyCode: null,
            discountAmount: 0,
            status: { value: 2, name: 'NotApplied' },
            assignedCalcType: { value: 2, name: 'Percentage' },
            assignedAmtPer: 25,
            assignedDate: '2026-11-10T00:00:00',
          },
        ],
      },
    })

    const { user } = renderUi(<DiscountReportPage />)
    await user.click(screen.getByRole('button', { name: 'Process' }))

    expect(await screen.findByText('Amina Nakato')).toBeInTheDocument()
    const countEl = document.querySelector('.rpt-count') as HTMLElement
    expect(countEl).toHaveTextContent('2 rows · 2 students · 1 not applied · 1 cancelled')

    const table = screen.getByRole('table')
    expect(within(table).getByText('Status')).toBeInTheDocument()
    expect(within(table).getByText('Assigned')).toBeInTheDocument()
    expect(within(table).getByText('14/Sep/2026')).toBeInTheDocument()
    expect(within(table).getByText('10/Nov/2026')).toBeInTheDocument()
    expect(within(table).getByText('Not applied')).toBeInTheDocument()
    expect(within(table).getByText('Percentage 25')).toBeInTheDocument()
    // Should render dash instead of 0.00 on unapplied assigned row
    expect(within(table).queryByText('0.00')).not.toBeInTheDocument()
  })
})
