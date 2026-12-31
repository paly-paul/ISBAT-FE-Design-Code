import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, renderUi, shownIn } from '../../helpers/ui'

const txnState = vi.hoisted(() => ({
  getPreview: vi.fn(),
  exportTxn: vi.fn(),
  searchStudents: vi.fn(),
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [], isLoading: false }),
}))
vi.mock('@/hooks/finance/useReportScopeOptions', () => ({
  REPORT_MAX_BATCHES: 50,
  REPORT_MAX_SEMESTERS: 20,
  useReportScopeOptions: () => ({
    campusesQuery: { data: [], isLoading: false },
    sponsorsQuery: { data: [], isLoading: false },
    programsQuery: { data: [], isFetching: false },
    semestersQuery: { data: [], isFetching: false },
    batchesQuery: { data: [], isFetching: false },
    campusOptions: [],
    programOptions: [],
    semesterOptions: [],
    batchOptions: [],
    sponsorOptions: [],
  }),
}))
vi.mock('@/lib/api/finance/receiptBook', () => ({
  getReceiptBookDropdown: vi.fn(async () => []),
}))
vi.mock('@/lib/api/finance/ledger', () => ({
  getLedgerDropdown: vi.fn(async () => []),
}))
vi.mock('@/lib/api/finance/ledgerOthersMaster', () => ({
  getLedgerOthersDropdown: vi.fn(async () => []),
}))
vi.mock('@/lib/api/admission/applicationFiling', () => ({
  searchVettedRegisteredApplications: (...args: unknown[]) => txnState.searchStudents(...args),
}))
vi.mock('@/components/finance/useReportColumnFilters', () => ({
  useReportColumnFilters: () => ({
    filters: {},
    isActive: false,
    chips: [],
    clear: vi.fn(),
    header: (k: string) => <th key={k}>{k}</th>,
  }),
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: () => <button type="button">Export to Excel</button>,
}))
vi.mock('@/lib/api/finance/transactionReport', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/finance/transactionReport')>('@/lib/api/finance/transactionReport')
  return {
    ...actual,
    getFinancePaymentTypes: vi.fn(async () => []),
    getReceiptBookCategories: vi.fn(async () => []),
    getTransactionReportPreview: (...args: unknown[]) => txnState.getPreview(...args),
    exportTransactionReport: (...args: unknown[]) => txnState.exportTxn(...args),
  }
})

import TransactionReportPage from '@/app/finance/reports/transaction/page'

describe('TransactionReportPage Phase 2 Fixes (ANL-022, ANL-029)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    txnState.searchStudents.mockResolvedValue({ items: [] })
    if (!Element.prototype.scrollTo) Element.prototype.scrollTo = vi.fn()
  })

  it('shows Discount/Net & local Cancelled On timestamp and keeps Export visible when only cancelled rows exist (ANL-022, ANL-029)', async () => {
    txnState.getPreview.mockResolvedValueOnce({
      summary: { totalRows: 0, totalReceipts: 0, totalStudents: 0, byCurrency: [] },
      rows: { items: [], totalCount: 0, pageNumber: 1, pageSize: 15 },
      cancelledRows: {
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
        items: [{
          payDate: '2026-10-15T00:00:00',
          receipt: '142999',
          receiptBook: 'MCB34',
          studentNumber: '011250401',
          studentName: 'Cancelled Student',
          programCode: 'BSCS',
          programName: 'Computer Science',
          semesterName: 'Semester 1',
          semCode: 1,
          ledgerCode: 'TF',
          ledgerName: 'Tuition Fee',
          source: { value: 1, name: 'DirectPayment' },
          payMode: { value: 1, name: 'Cash' },
          currencyCode: 'UGX',
          amount: 1000000,
          discount: 250000,
          net: 750000,
          isCancelled: true,
          cancelledDate: '2026-10-15T22:30:00',
          cancelledByName: 'Jane Bursar',
          cancelReason: 'Duplicate receipt',
        }],
      },
    })

    const { user } = renderUi(<TransactionReportPage />)
    await user.click(screen.getByRole('button', { name: /Process/ }))

    await waitFor(() => expect(screen.getByText('Cancelled transactions')).toBeInTheDocument())
    // Export button stays available even when live totalCount === 0
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument()
    expect(screen.getByText('No transactions match these filters')).toBeInTheDocument()

    // Cancelled table renders Discount & Net values
    expect(screen.getByText('250,000.00')).toBeInTheDocument()
    expect(screen.getByText('750,000.00')).toBeInTheDocument()
    expect(screen.getByText('Duplicate receipt')).toBeInTheDocument()
    // Timestamp renders via local formatDateTime (contains dd/mm/yyyy HH:mm, not raw UTC ISO)
    expect(screen.queryByText('2026-10-15T22:30:00')).not.toBeInTheDocument()
  })

  it('lists the student the server found by reg no, though the option shows only name and application ref', async () => {
    const yusuf = { applicationGuid: 'app-1', firstName: 'ABDULLA YUSUF', lastName: null, appRefNo: 'APP20222/355' }
    const other = { applicationGuid: 'app-2', firstName: 'JANE', lastName: 'DOE', appRefNo: 'APP20222/900' }
    let answerSecond!: (v: unknown) => void
    txnState.searchStudents
      .mockResolvedValueOnce({ items: [yusuf] })
      .mockImplementationOnce(() => new Promise(res => { answerSecond = res }))

    const { user } = renderUi(<TransactionReportPage />)
    await user.click(within(fieldOf('Student')).getAllByRole('button')[0])
    const search = within(document.querySelector('.ss-drop') as HTMLElement).getByPlaceholderText('Search…')
    await user.type(search, '012220171')
    await screen.findByTitle('ABDULLA YUSUF (APP20222/355)')
    expect(txnState.searchStudents).toHaveBeenLastCalledWith('012220171', 1, 20)

    // A new search: Enter picks nothing until its own results are in.
    await user.clear(search)
    await user.type(search, '0999{Enter}')
    expect(search).toBeInTheDocument()
    expect(screen.queryByTitle('ABDULLA YUSUF (APP20222/355)')).not.toBeInTheDocument()
    await waitFor(() => expect(txnState.searchStudents).toHaveBeenLastCalledWith('0999', 1, 20))
    answerSecond({ items: [other] })
    await user.click(await screen.findByTitle('JANE DOE (APP20222/900)'))

    expect(shownIn('Student')).toBe('JANE DOE (APP20222/900)')
  })
})
