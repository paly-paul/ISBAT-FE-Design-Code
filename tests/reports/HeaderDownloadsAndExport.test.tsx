import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getReportJobs: vi.fn(),
  getReportJobDownload: vi.fn(),
  startExport: vi.fn(),
  signalRStartMock: vi.fn(),
}))

vi.mock('@microsoft/signalr', () => ({
  HubConnectionState: { Disconnected: 'Disconnected' },
  HubConnectionBuilder: class {
    withUrl() { return this }
    withAutomaticReconnect() { return this }
    build() {
      return {
        state: 'Disconnected',
        on: vi.fn(),
        onreconnected: vi.fn(),
        onclose: vi.fn(),
        start: () => state.signalRStartMock(),
        stop: vi.fn(async () => {}),
      }
    }
  },
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({ get: true, export: true }),
  useRawPagePermissions: () => ({ get: true, export: true }),
}))

vi.mock('@/lib/api/finance/discountReport', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/finance/discountReport')>('@/lib/api/finance/discountReport')
  return {
    ...actual,
    getReportJobs: (...args: unknown[]) => state.getReportJobs(...args),
    getReportJobDownload: (...args: unknown[]) => state.getReportJobDownload(...args),
  }
})

vi.mock('@/lib/leaveGuard', () => ({
  allowUnload: vi.fn(),
}))

import { HeaderDownloads } from '@/components/HeaderDownloads'
import { ReportExportControls } from '@/components/finance/ReportExportControls'
import { REPORT_STATUS, type ReportJob } from '@/lib/api/finance/discountReport'
import {
  connectNotificationsHub,
  disconnectNotificationsHub,
} from '@/lib/notificationsHub'
import {
  ACTIVE_REPORT_POLL_MS,
  hasRecentActiveReportJob,
  resetReportStatusTimestampsForTests,
} from '@/lib/reportDownloads'

function makeJob(overrides: Partial<ReportJob> = {}): ReportJob {
  return {
    reportJobGuid: 'job-corp-1',
    reportType: 'CORPORATE_DISCOUNT',
    reportName: 'Corporate Discount Report - 31 Dec 2026, 15:17',
    status: { value: REPORT_STATUS.Queued, name: 'Queued' },
    isExpired: false,
    fileName: null,
    fileSizeBytes: null,
    rowCount: null,
    errorMessage: null,
    requestedAt: new Date().toISOString().replace('Z', ''),
    completedAt: null,
    expiresAt: null,
    ...overrides,
  }
}

describe('Excel export fallback polling, Downloads tray, and hub recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetReportStatusTimestampsForTests()
    disconnectNotificationsHub()
    state.signalRStartMock.mockResolvedValue(undefined)
    state.getReportJobs.mockResolvedValue({ items: [], totalCount: 0 })
    state.getReportJobDownload.mockResolvedValue({
      url: '#mock-download',
      fileName: 'Corporate_Discount.xlsx',
      expiresAtUtc: new Date(Date.now() + 600_000).toISOString(),
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    disconnectNotificationsHub()
  })

  it('hasRecentActiveReportJob polls only for recent (<15m) Queued/Processing jobs', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T12:20:00Z'))

    expect(hasRecentActiveReportJob([])).toBe(false)
    expect(hasRecentActiveReportJob([
      makeJob({ status: { value: REPORT_STATUS.Completed, name: 'Completed' }, requestedAt: '2026-12-31T12:19:50Z' }),
      makeJob({ status: { value: REPORT_STATUS.Failed, name: 'Failed' }, requestedAt: '2026-12-31T12:19:50Z' }),
    ])).toBe(false)

    // Active job requested 4 minutes ago (without trailing 'Z') -> should poll
    expect(hasRecentActiveReportJob([
      makeJob({ status: { value: REPORT_STATUS.Queued, name: 'Queued' }, requestedAt: '2026-12-31T12:16:00' }),
    ])).toBe(true)

    // Active job older than 15 minutes (orphaned) -> must NOT keep polling endlessly
    expect(hasRecentActiveReportJob([
      makeJob({ status: { value: REPORT_STATUS.Processing, name: 'Processing' }, requestedAt: '2026-12-31T12:00:00Z' }),
    ])).toBe(false)
  })

  it('polls GET /notifications/reports for active jobs when SignalR misses events, updates HeaderDownloads, and stops polling after completion', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    const queuedJob = makeJob()
    const completedJob = makeJob({
      status: { value: REPORT_STATUS.Completed, name: 'Completed' },
      fileName: 'Corporate_Discount_Report.xlsx',
      fileSizeBytes: 18432,
      rowCount: 1,
      completedAt: new Date().toISOString(),
    })

    state.getReportJobs
      .mockResolvedValueOnce({ items: [queuedJob], totalCount: 1 })
      .mockResolvedValueOnce({ items: [completedJob], totalCount: 1 })

    renderUi(<HeaderDownloads />)

    // Wait for initial load showing 1 running job
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(state.getReportJobs).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /1 export in progress/i })).toBeInTheDocument()

    // Advance past fallback poll interval without any SignalR push
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_REPORT_POLL_MS + 100)
    })

    expect(state.getReportJobs).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/Corporate Discount Report - 31 Dec 2026, 15:17 is ready/i)).toBeInTheDocument()

    // Further timer ticks must NOT keep polling once Completed
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_REPORT_POLL_MS * 3)
    })
    expect(state.getReportJobs).toHaveBeenCalledTimes(2)
  })

  it('stops polling after a failed request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    state.getReportJobs
      .mockResolvedValueOnce({ items: [makeJob()], totalCount: 1 })
      .mockRejectedValue(new Error('down'))
    renderUi(<HeaderDownloads />)
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    await act(async () => { await vi.advanceTimersByTimeAsync(ACTIVE_REPORT_POLL_MS * 5) })
    expect(state.getReportJobs).toHaveBeenCalledTimes(2)
  })

  it('supports manual Refresh button and auto-refetches when opening Downloads popover with active jobs', async () => {
    const queuedJob = makeJob()
    const completedJob = makeJob({
      status: { value: REPORT_STATUS.Completed, name: 'Completed' },
      rowCount: 1,
    })

    state.getReportJobs
      .mockResolvedValueOnce({ items: [queuedJob], totalCount: 1 })
      .mockResolvedValueOnce({ items: [completedJob], totalCount: 1 })
      .mockResolvedValueOnce({ items: [completedJob], totalCount: 1 })

    renderUi(<HeaderDownloads />)

    // Opening the Downloads popover while active job exists refreshes immediately
    const trigger = await screen.findByRole('button', { name: /1 export in progress/i })
    fireEvent.click(trigger)
    await vi.waitFor(() => expect(state.getReportJobs).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: /Download$/i })).toBeInTheDocument()

    // Manual refresh button triggers another fetch
    fireEvent.click(screen.getByRole('button', { name: /Refresh downloads/i }))
    await vi.waitFor(() => expect(state.getReportJobs).toHaveBeenCalledTimes(3))
  })

  it('ReportExportControls transitions from Processing… to Ready and triggers auto-download via fallback poll without refresh', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })

    const queuedJob = makeJob()
    const completedJob = makeJob({
      status: { value: REPORT_STATUS.Completed, name: 'Completed' },
      rowCount: 1,
      completedAt: new Date().toISOString(),
    })

    state.getReportJobs
      .mockResolvedValueOnce({ items: [], totalCount: 0 })
      .mockResolvedValueOnce({ items: [completedJob], totalCount: 1 })
    state.startExport.mockResolvedValueOnce({ job: queuedJob, message: 'Export started.' })

    renderUi(
      <ReportExportControls
        startExport={() => state.startExport()}
        resetKey={1}
        mockFileName="Corporate_Discount.xlsx"
      />,
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    fireEvent.click(screen.getByRole('button', { name: /Export to Excel/i }))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })
    expect(screen.getByText(/Processing…/i)).toBeInTheDocument()

    // Next fallback poll resolves Completed without any SignalR event
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTIVE_REPORT_POLL_MS + 100)
    })

    expect(screen.getByText(/Ready · 1 rows/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download Excel/i })).toBeInTheDocument()
    expect(state.getReportJobDownload).toHaveBeenCalledWith('job-corp-1')
  })

  it('resets hub connection if start() rejects so later connectNotificationsHub calls can recover', async () => {
    state.signalRStartMock
      .mockRejectedValueOnce(new Error('502 Bad Gateway'))
      .mockResolvedValueOnce(undefined)

    connectNotificationsHub()
    // Let rejected promise settle
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    connectNotificationsHub()
    expect(state.signalRStartMock).toHaveBeenCalledTimes(2)
  })
})
