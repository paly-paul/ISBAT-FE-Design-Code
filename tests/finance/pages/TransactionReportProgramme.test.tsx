// Transaction Report: a programme on its own or with semesters, and
// application fees (source 6). Down to the request, so only the client is mocked.
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { fieldOf, renderUi } from '../../helpers/ui'

const m = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/lib/api/client', async () => ({
  ...(await vi.importActual<object>('@/lib/api/client')),
  apiGet: m.get,
  apiPostWithMessage: m.post,
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: ({ startExport }: { startExport: () => void }) => <button type="button" onClick={startExport}>Export to Excel</button>,
}))
import TransactionReportPage from '@/app/finance/reports/transaction/page'

const feeRow = {
  payDate: '2026-12-01T00:00:00', receipt: '900', receiptBook: 'CASH01', studentNumber: 'APP20261/118', studentName: 'Peter S',
  programCode: 'BBA', programName: 'Business', semesterName: null, semCode: null, ledgerCode: null, ledgerName: 'Application Payment',
  source: { value: 6, name: 'ApplicationFee' }, payMode: { value: 1, name: 'Cash' }, currencyCode: 'UGX', amount: 50000, discount: 0, net: 50000,
}
const previews: URLSearchParams[] = []

beforeEach(() => {
  previews.length = 0
  m.post.mockReset().mockResolvedValue({ data: {}, message: null })
  m.get.mockReset().mockImplementation(async (url: string) => {
    if (url.includes('/transaction/preview')) {
      previews.push(new URL(`http://x${url}`).searchParams)
      return { summary: { totalRows: 1, totalReceipts: 1, totalStudents: 1, byCurrency: [], byLedger: [] }, rows: { items: [feeRow], totalCount: 1, pageNumber: 1, pageSize: 15 }, cancelledRows: null }
    }
    if (url.includes('/campus/dropdown')) return [{ campusGuid: 'c1', campusCode: 'K', campusName: 'Kampala' }]
    if (url.includes('/program-master/dropdown')) return [{ programGuid: 'p1', programCode: 'BBA', programName: 'Business' }]
    if (/semester/i.test(url)) return [{ semesterGuid: 's1', semName: 'Semester 1', semCode: 1 }]
    if (url.includes('transaction-report-sources')) return [{ value: 5, name: 'Refund' }, { value: 6, name: 'ApplicationFee' }]
    return []
  })
})

async function pickProgramme() {
  const { user } = renderUi(<TransactionReportPage />)
  await waitFor(() => expect(within(fieldOf('Campus')).getAllByRole('button')[0]).toBeEnabled())
  await user.click(within(fieldOf('Campus')).getAllByRole('button')[0])
  await user.click(await screen.findByTitle('Kampala'))
  await user.click(within(fieldOf('Programme')).getAllByRole('button')[0])
  await user.click(await screen.findByTitle('Business (BBA)'))
  return user
}

it('a programme on its own is sent to the preview and the export, with no semesters asked for', async () => {
  const user = await pickProgramme()
  expect(screen.queryByText(/A programme on its own/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Process/ }))
  await user.click(await screen.findByRole('button', { name: 'Export to Excel' }))
  expect(screen.queryByText(/Select at least one semester/)).not.toBeInTheDocument()
  expect(previews[0].get('programGuid')).toBe('p1')
  expect(previews[0].getAll('semesterGuids')).toEqual([])
  expect(m.post.mock.calls[0][1]).toMatchObject({ programGuid: 'p1', semesterGuids: [] })
})

it('sends the programme together with the semesters picked', async () => {
  const user = await pickProgramme()
  await user.click(within(fieldOf('Semesters · up to 20')).getAllByRole('button')[0])
  await user.click(await screen.findByText('Semester 1'))
  await user.click(screen.getByRole('button', { name: /Process/ }))
  await user.click(await screen.findByRole('button', { name: 'Export to Excel' }))
  expect(previews[0].get('programGuid')).toBe('p1')
  expect(previews[0].getAll('semesterGuids')).toEqual(['s1'])
  expect(m.post.mock.calls[0][1]).toMatchObject({ programGuid: 'p1', semesterGuids: ['s1'] })
})

it('labels application fees in the Source column and its filter, and filters by 6', async () => {
  const { user } = renderUi(<TransactionReportPage />)
  await user.click(screen.getByRole('button', { name: /Process/ }))
  const badge = await screen.findByText('Application fee')
  expect(badge).toHaveClass('badge')
  const head = [...document.querySelectorAll('th')].find(t => t.textContent?.includes('Source')) as HTMLElement
  await user.click(within(head).queryByRole('button') ?? head.querySelector('i') ?? head)
  await waitFor(() => expect(screen.getAllByText('Application fee')).toHaveLength(2))
  await user.click(screen.getAllByText('Application fee').find(e => e !== badge)!)
  const apply = screen.queryByRole('button', { name: /Apply|OK/ })
  if (apply) await user.click(apply)
  await waitFor(() => expect(previews.at(-1)!.getAll('sources')).toEqual(['6']))
})
