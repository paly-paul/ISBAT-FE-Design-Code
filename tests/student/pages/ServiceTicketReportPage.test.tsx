// Service Ticket Report (/student/reports/service-ticket): Reset.
import { act, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const getReport = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/student/serviceTicketReport', () => ({ getServiceTicketReport: getReport, exportServiceTicketReport: vi.fn() }))
vi.mock('@/hooks/student/useServiceTickets', () => ({ useTicketStatuses: () => ({ data: [{ value: 1, name: 'Open' }], isLoading: false, isError: false }) }))
vi.mock('@/components/finance/ReportExportControls', () => ({ ReportExportControls: () => <button>Export</button> }))

import ServiceTicketReportPage from '@/app/student/reports/service-ticket/page'

const ROW = { date: '10/Sep/2024', studentNumber: '012230300', studentName: 'KATO BRIAN', ticketId: 'TICK20242/312', status: 'Open' }
const HINT = 'Use the filters above and click Generate.'
const dates = () => screen.getAllByPlaceholderText('dd/mm/yyyy').map(e => (e as HTMLInputElement).value)
type User = ReturnType<typeof renderUi>['user']
const click = (user: User, name: string | RegExp) => user.click(screen.getByRole('button', { name }))

beforeEach(() => { getReport.mockReset().mockResolvedValue([ROW]) })

describe('Service Ticket Report: Reset', () => {
  it('puts the filters back and clears the report', async () => {
    const { user } = renderUi(<ServiceTicketReportPage />)
    const start = dates()
    await user.clear(screen.getAllByPlaceholderText('dd/mm/yyyy')[0])
    await user.type(screen.getAllByPlaceholderText('dd/mm/yyyy')[0], '01122023')
    await pickOptionFor(user, 'Status', 'Open')
    await click(user, /Generate/)
    expect(await screen.findByText('KATO BRIAN')).toBeInTheDocument()
    expect(getReport.mock.calls[0][0]).toMatchObject({ fromDate: '2023-12-01', status: 1 })

    await click(user, /Filters/)
    await click(user, 'Reset')
    expect(dates()).toEqual(start)
    expect(shownIn('Status')).toBe('All')
    expect(screen.queryByText('KATO BRIAN')).not.toBeInTheDocument()
    expect(screen.queryByText('Showing')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()
    expect(screen.getByText(HINT)).toBeInTheDocument()

    await click(user, /Generate/)
    expect(await screen.findByText('KATO BRIAN')).toBeInTheDocument()
  })

  it('clears a failure message', async () => {
    getReport.mockRejectedValueOnce(new Error('Server busy.'))
    const { user } = renderUi(<ServiceTicketReportPage />)
    await click(user, /Generate/)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await click(user, 'Reset')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('ignores a report that arrives after the reset', async () => {
    let arrive: (rows: unknown[]) => void = () => {}
    getReport.mockImplementationOnce(() => new Promise(r => { arrive = r }))
    const { user } = renderUi(<ServiceTicketReportPage />)
    await click(user, /Generate/)
    await click(user, 'Reset')
    await act(async () => arrive([ROW]))
    expect(screen.queryByText('KATO BRIAN')).not.toBeInTheDocument()
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })
})
