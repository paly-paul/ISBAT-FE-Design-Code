import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi, pickOptionFor } from '../helpers/ui'

const shellState = vi.hoisted(() => ({
  replace: vi.fn(),
  pathname: '/analytics',
  menuData: {
    userId: 'u1',
    userName: 'Alice',
    menu: [
      {
        name: 'Analytics',
        icon: 'lni lni-bar-chart',
        url: null,
        permissions: null,
        children: [
          {
            name: 'Student',
            icon: null,
            url: null,
            permissions: null,
            children: [
              {
                name: 'Students in Programme Report',
                icon: 'lni lni-bar-chart',
                url: '/analytics/reports/students-in-programme',
                permissions: { get: true, export: true },
                children: [],
              },
            ],
          },
        ],
      },
    ],
  },
  refreshSession: vi.fn(),
  auditSources: [{ code: 'FIN', name: 'Finance', auditPath: '/api/v1/finance/audit', pages: ['Payment'] }],
  employees: [{ employeeGuid: 'emp-1', displayName: 'Jane Auditor' }],
  auditResult: {
    data: undefined as { pages: Array<{ items: unknown[]; hasMore: boolean; nextCursor: string | null }> } | undefined,
    isLoading: false,
    isError: false,
    error: null as unknown,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  },
  lastAuditFilters: null as Record<string, unknown> | null,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: shellState.replace, push: vi.fn() }),
  usePathname: () => shellState.pathname,
}))

vi.mock('@/hooks/users/useMenu', () => ({
  useMenu: () => ({ data: shellState.menuData, isLoading: false, isError: false }),
}))

vi.mock('@/lib/auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth')>('@/lib/auth')
  return {
    ...actual,
    refreshSession: (...args: unknown[]) => shellState.refreshSession(...args),
  }
})

vi.mock('@/components/Header', () => ({ Header: () => <header>Header</header> }))
vi.mock('@/components/Sidebar', () => ({ Sidebar: () => <aside>Sidebar</aside> }))
vi.mock('@/components/RouteGuard', () => ({
  RouteGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock('@/hooks/audit/useAudit', () => ({
  useAuditSources: () => ({
    data: shellState.auditSources,
    isLoading: false,
    isError: false,
    error: null,
  }),
  useAuditLogs: (filters: Record<string, unknown>, enabled: boolean) => {
    if (enabled) shellState.lastAuditFilters = filters
    return shellState.auditResult
  },
}))

vi.mock('@/hooks/employee/useEmployees', () => ({
  useEmployeeDropdown: () => ({
    data: shellState.employees,
    isLoading: false,
    isError: false,
    error: null,
  }),
}))

import { findCatalogPage, isRouteAllowed } from '@/lib/api/users/menu'
import AnalyticsRootPage from '@/app/analytics/page'
import AnalyticsLayout from '@/app/analytics/layout'
import ActivityLogPage from '@/app/activity-log/logs/page'

describe('Analytics Shell & Activity Log Phase 1 Fixes', () => {
  beforeEach(() => {
    shellState.replace.mockReset()
    shellState.refreshSession.mockReset()
    shellState.auditResult.refetch.mockReset()
    shellState.lastAuditFilters = null
    shellState.auditResult.data = undefined
    shellState.auditResult.isLoading = false
    shellState.auditResult.isError = false
    shellState.auditResult.error = null
    sessionStorage.clear()
    window.scrollTo = vi.fn()
  })

  it('includes Batch Lifecycle Report & Resit Report in mockMenu catalog and blocks unauthorized Batch Lifecycle access (ANL-001)', () => {
    expect(findCatalogPage('/analytics/reports/batch-lifecycle')).toMatchObject({
      name: 'Batch Lifecycle Report',
      url: '/analytics/reports/batch-lifecycle',
      module: 'Analytics',
    })
    expect(findCatalogPage('/analytics/resit-report')).toMatchObject({
      name: 'Resit Report',
      url: '/analytics/resit-report',
    })

    // User has Analytics -> Student -> Students in Programme, NOT Batch Lifecycle Report
    expect(isRouteAllowed(shellState.menuData.menu, '/analytics/reports/students-in-programme')).toBe(true)
    expect(isRouteAllowed(shellState.menuData.menu, '/analytics/reports/batch-lifecycle')).toBe(false)
  })

  it('redirects /analytics to the first accessible Analytics route (ANL-002)', async () => {
    renderUi(<AnalyticsRootPage />)
    await waitFor(() => {
      expect(shellState.replace).toHaveBeenCalledWith('/analytics/reports/students-in-programme')
    })
  })

  it('calls refreshSession on mount when opening /analytics/* in a fresh tab with empty sessionStorage (ANL-003)', async () => {
    shellState.refreshSession.mockResolvedValueOnce({ displayName: 'Alice' })
    renderUi(
      <AnalyticsLayout>
        <div>Analytics Child</div>
      </AnalyticsLayout>,
    )

    expect(await screen.findByText('Analytics Child')).toBeInTheDocument()
    expect(shellState.refreshSession).toHaveBeenCalledTimes(1)
  })

  it('parses UTC audit timestamps without Z as UTC, enforces 90-day employee limit, and shows explicit errors (ANL-025/026/027)', async () => {
    shellState.auditResult.isError = true
    shellState.auditResult.error = new Error('The date range cannot exceed 90 days.')

    const { user } = renderUi(<ActivityLogPage />)

    // Select Employee + >90 day range: validation warning prevents Apply Filters from hitting backend
    await pickOptionFor(user, 'Employee (User)', 'Jane Auditor')
    const dateInputs = screen.getAllByPlaceholderText('dd/mm/yyyy')
    await user.type(dateInputs[0], '01/01/2026')
    await user.type(dateInputs[1], '01/05/2026')

    expect(screen.getByText('Employee audit log searches cannot exceed 90 days.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Apply Filters' }))
    expect(shellState.lastAuditFilters).toBeNull()

    // Now shrink to valid <=90 day range and apply
    await user.clear(dateInputs[1])
    await user.type(dateInputs[1], '15/01/2026')
    const applyBtn = screen.getByRole('button', { name: 'Apply Filters' })
    expect(applyBtn).toBeEnabled()
    await user.click(applyBtn)

    // Backend error renders explicit message + Retry instead of EmptyState
    expect(screen.getByText('The date range cannot exceed 90 days.')).toBeInTheDocument()
    expect(screen.queryByText('No audit records match the selected filters.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(shellState.auditResult.refetch).toHaveBeenCalledTimes(1)

    // Verify UTC timestamp formatting (without trailing Z) matches Date('...Z') local hours
    shellState.auditResult.isError = false
    shellState.auditResult.error = null
    const rawUtc = '2026-09-06T08:05:00'
    const expectedDate = new Date(`${rawUtc}Z`)
    let expectedHour = expectedDate.getHours()
    const expectedAmPm = expectedHour >= 12 ? 'PM' : 'AM'
    expectedHour = expectedHour % 12 || 12
    const expectedMins = String(expectedDate.getMinutes()).padStart(2, '0')
    const expectedFormatted = `06 Sep 2026, ${expectedHour}:${expectedMins}${expectedAmPm}`

    shellState.auditResult.data = {
      pages: [
        {
          items: [
            {
              module: 'Finance',
              userName: 'Jane Auditor',
              action: 'Create',
              entityType: 'Payment',
              summary: 'Recorded payment',
              changes: null,
              ipAddress: '10.0.0.5',
              timestamp: rawUtc,
              cursor: 'c1',
            },
          ],
          hasMore: false,
          nextCursor: null,
        },
      ],
    }

    await user.click(screen.getByRole('button', { name: 'Apply Filters' }))
    expect(screen.getByText(expectedFormatted)).toBeInTheDocument()
  })

  it('styles Action column chips semantically by Create, Update, Delete, and default actions', async () => {
    shellState.auditResult.data = {
      pages: [
        {
          items: [
            {
              module: 'Finance',
              userName: 'Administrator',
              action: 'DeleteDiscount',
              entityType: 'Discount',
              summary: 'Discount deleted successfully.',
              changes: null,
              ipAddress: '10.0.0.5',
              timestamp: '2026-12-28T10:32:00',
              cursor: 'c-del',
            },
            {
              module: 'Finance',
              userName: 'Administrator',
              action: 'CreateDiscount',
              entityType: 'Discount',
              summary: 'Discount created successfully.',
              changes: null,
              ipAddress: '10.0.0.5',
              timestamp: '2026-12-28T10:29:00',
              cursor: 'c-add',
            },
            {
              module: 'Finance',
              userName: 'Administrator',
              action: 'UpdateDiscount',
              entityType: 'Discount',
              summary: 'Discount updated successfully.',
              changes: null,
              ipAddress: '10.0.0.5',
              timestamp: '2026-12-28T10:28:00',
              cursor: 'c-upd',
            },
            {
              module: 'Users & Roles',
              userName: 'Administrator',
              action: 'BulkRemoveUsers',
              entityType: 'User',
              summary: 'Removed users.',
              changes: null,
              ipAddress: '10.0.0.5',
              timestamp: '2026-12-28T10:20:00',
              cursor: 'c-bulk-del',
            },
            {
              module: 'Identity',
              userName: 'Administrator',
              action: 'Login',
              entityType: 'Session',
              summary: 'Signed in.',
              changes: null,
              ipAddress: '10.0.0.5',
              timestamp: '2026-12-28T10:10:00',
              cursor: 'c-login',
            },
          ],
          hasMore: false,
          nextCursor: null,
        },
      ],
    }

    const { user } = renderUi(<ActivityLogPage />)
    await pickOptionFor(user, 'Module Entity', 'Finance — Payment')
    await user.click(screen.getByRole('button', { name: 'Apply Filters' }))

    expect(screen.getByText('DeleteDiscount')).toHaveClass('al-action', 'al-action--delete')
    expect(screen.getByText('CreateDiscount')).toHaveClass('al-action', 'al-action--create')
    expect(screen.getByText('UpdateDiscount')).toHaveClass('al-action', 'al-action--update')
    expect(screen.getByText('BulkRemoveUsers')).toHaveClass('al-action', 'al-action--delete')
    expect(screen.getByText('Login')).toHaveClass('al-action', 'al-action--default')
  })
})
