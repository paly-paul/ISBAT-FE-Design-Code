import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ResitSchedulingPage from '@/app/assessment/resit-scheduling/page'
import { renderUi } from '../../helpers/ui'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  canPrint: true,
  permissions: {
    get: true,
    add: false,
    edit: false,
    save: false,
  },
  resit: {
    resitConfigGuid: 'resit-1',
    refCode: 'Resit Spring',
    academicIntakeGuid: 'active-intake-1',
  },
  item: {
    resitScheduleGuid: 'schedule-1',
    courseUnitGuid: 'unit-1',
    unitCode: 'BAF1101',
    unitName: 'Fundamentals of Management',
    ueType: 0,
    examDate: '2027-01-12',
    startTime: '09:00:00',
    endTime: '12:00:00',
    maxMark: 100,
    examType: 0,
    publishStatus: 1,
    examRuleGuid: null,
    examRuleCode: null,
    examRuleName: null,
  },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  usePathname: () => '/assessment/resit-scheduling',
  useSearchParams: () => ({ get: (key: string) => key === 'tab' ? 'exam' : null }),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => mocks.permissions,
  useStrictMenuPermission: (path: string, key: string) =>
    path === '/assessment/resit-question-print' && key === 'get' && mocks.canPrint,
}))

vi.mock('@/hooks/assessment/useResitScheduling', () => {
  const schedules = {
    resit: mocks.resit,
    schedules: {
      items: [mocks.item],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 10,
    },
  }
  const query = { data: schedules, isLoading: false, isFetched: true, isError: false, error: null }
  const windowQuery = {
    data: { resit: mocks.resit, schedule: null },
    isLoading: false,
    isError: false,
  }
  return {
    RESIT_SCHEDULING_KEYS: { exams: () => ['resit-schedules'], courseUnits: () => ['resit-units'] },
    useResitSchedules: () => query,
    useResitScheduleCourseUnits: () => ({ data: [], isLoading: false, isFetched: true }),
    useCreateResitSchedule: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useUpdateResitSchedule: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useResitSchedule: () => ({ data: null, isLoading: false, isError: false }),
    useResitCwSchedule: () => windowQuery,
    useUpdateResitCwSchedule: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useResitCtSchedule: () => windowQuery,
    useUpdateResitCtSchedule: () => ({ mutateAsync: vi.fn(), isPending: false }),
  }
})

vi.mock('@/hooks/assessment/useExamRules', () => ({
  useExamRulesDropdown: () => ({ data: [], isLoading: false }),
}))

vi.mock('@/components/ActionMenu', () => ({
  ActionMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

describe('resit schedule print action', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.canPrint = true
    window.history.replaceState({}, '', '/assessment/resit-scheduling?tab=exam')
  })

  it('opens the resit print page with the unit and active resit intake', async () => {
    const { user } = renderUi(<ResitSchedulingPage />)

    await user.click(await screen.findByRole('button', { name: 'Print' }))

    expect(mocks.push).toHaveBeenCalledWith(
      '/assessment/resit-question-print?courseUnitGuid=unit-1&academicIntakeGuid=active-intake-1',
    )
  })

  it('hides the action unless the target page grants its Get permission', () => {
    mocks.canPrint = false

    renderUi(<ResitSchedulingPage />)

    expect(screen.queryByRole('button', { name: 'Print' })).not.toBeInTheDocument()
  })
})
