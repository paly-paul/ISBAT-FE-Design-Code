import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { renderUi } from '../helpers/ui'

const p2State = vi.hoisted(() => ({
  reportStatusHandler: null as null | ((e: unknown) => void),
  getReportJobs: vi.fn(),
}))

vi.mock('@/lib/notificationsHub', () => ({
  onHubReconnected: () => () => {},
  onReportStatus: (cb: (e: unknown) => void) => {
    p2State.reportStatusHandler = cb
    return () => { p2State.reportStatusHandler = null }
  },
  simulateReportStatus: vi.fn(),
}))

vi.mock('@/lib/api/finance/discountReport', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/finance/discountReport')>('@/lib/api/finance/discountReport')
  return {
    ...actual,
    getReportJobs: (...args: unknown[]) => p2State.getReportJobs(...args),
  }
})

import DatePicker from '@/components/DatePicker'
import { HeaderDownloads } from '@/components/HeaderDownloads'
import { REPORT_STATUS } from '@/lib/api/finance/discountReport'
import { resetReportStatusTimestampsForTests, shouldAcceptReportStatus } from '@/lib/reportDownloads'
import { apiGetBlob, AuthError } from '@/lib/api/client'
import { isRouteAllowed } from '@/lib/api/users/menu'

function DatePickerResetHarness() {
  const [val, setVal] = useState('')
  const [resetKey, setResetKey] = useState(0)
  return (
    <div>
      <DatePicker value={val} resetKey={resetKey} onChange={setVal} />
      <button type="button" onClick={() => { setVal(''); setResetKey(k => k + 1) }}>Reset</button>
    </div>
  )
}

describe('Analytics Phase 2 Shared Fixes (ANL-024, ANL-028, ANL-031)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetReportStatusTimestampsForTests()
    p2State.reportStatusHandler = null
    p2State.getReportJobs.mockResolvedValue({ items: [], totalCount: 0 })
  })

  it('clears invalid DatePicker text and validation error on Reset even when value remained empty (ANL-024)', async () => {
    const { user } = renderUi(<DatePickerResetHarness />)
    const input = screen.getByPlaceholderText('dd/mm/yyyy') as HTMLInputElement

    await user.type(input, '31022026')
    await user.tab()
    expect(screen.getByText('Enter a valid date as dd/mm/yyyy')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(input.value).toBe('')
    expect(screen.queryByText('Enter a valid date as dd/mm/yyyy')).not.toBeInTheDocument()
  })

  it('ignores older out-of-order occurredAtUtc SignalR reportStatus events (ANL-028)', async () => {
    expect(shouldAcceptReportStatus('job-1', '2026-10-11T07:12:41Z')).toBe(true)
    expect(shouldAcceptReportStatus('job-1', '2026-10-11T07:10:00')).toBe(false)

    renderUi(<HeaderDownloads />)
    await waitFor(() => expect(p2State.reportStatusHandler).toBeTruthy())

    p2State.reportStatusHandler?.({
      reportJobGuid: 'job-2',
      reportName: 'Discount Report',
      status: REPORT_STATUS.Completed,
      statusName: 'Completed',
      fileName: 'disc.xlsx',
      downloadUrl: null,
      downloadUrlExpiresAtUtc: null,
      errorMessage: null,
      occurredAtUtc: '2026-10-11T07:15:00Z',
    })
    // Stale Failed replay with earlier occurredAtUtc should be ignored (Completed toast stays)
    p2State.reportStatusHandler?.({
      reportJobGuid: 'job-2',
      reportName: 'Discount Report',
      status: REPORT_STATUS.Failed,
      statusName: 'Failed',
      fileName: null,
      downloadUrl: null,
      downloadUrlExpiresAtUtc: null,
      errorMessage: 'Out of order failure',
      occurredAtUtc: '2026-10-11T07:12:00Z',
    })

    expect(await screen.findByText(/Discount Report is ready/i)).toBeInTheDocument()
    expect(screen.queryByText('Out of order failure')).not.toBeInTheDocument()
  })

  it('normalizes trailing slash / casing in findLeafPermissions and maps bare 403 blobs to forbidden (ANL-031)', async () => {
    const menu = [
      {
        name: 'Analytics',
        icon: null,
        url: null,
        permissions: null,
        children: [
          {
            name: 'Finance',
            icon: null,
            url: null,
            permissions: null,
            children: [
              {
                name: 'Discount Report',
                icon: null,
                url: '/Analytics/Reports/Discount/',
                permissions: { get: false },
                children: [],
              },
            ],
          },
        ],
      },
    ]

    expect(isRouteAllowed(menu, '/analytics/reports/discount')).toBe(false)

    const origFetch = globalThis.fetch
    globalThis.fetch = vi.fn(async () => new Response(null, { status: 403 })) as typeof fetch
    try {
      await expect(apiGetBlob('/api/v1/attendance/reports/faculty-pct/pdf')).rejects.toMatchObject({
        code: 'forbidden',
      } satisfies Partial<AuthError>)
    } finally {
      globalThis.fetch = origFetch
    }
  })
})
