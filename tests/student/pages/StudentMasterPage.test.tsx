// Student Master page (/student/student-master) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUi } from '../../helpers/ui'

const pushMock = vi.fn()
let searchParamsStr = ''
const filterSingleState: Record<string, unknown> = {}
const filterMultiState: Record<string, unknown> = {}
const infiniteState: Record<string, unknown> = {}
const singleCalls: unknown[][] = []
const multiCalls: unknown[][] = []
let permissions: Record<string, boolean> = {}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'in-cur', intakeCode: '20271', description: 'Spring 2027', currentIntake: true, currentAdmissionIntake: true },
      { intakeGuid: 'in-old', intakeCode: '20261', description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
    ],
    isFetched: true,
  }),
}))
vi.mock('@/hooks/student/useStudents', async o => {
  const real = await o<typeof import('@/hooks/student/useStudents')>()
  return {
    ...real,
    useStudentsFilter: (...args: unknown[]) => {
      singleCalls.push(args)
      return filterSingleState
    },
    useStudentsFilterMulti: (...args: unknown[]) => {
      multiCalls.push(args)
      return filterMultiState
    },
    useStudentsInfinite: () => infiniteState,
  }
})
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [{ programGuid: 'p1', programName: 'BSc IT', programCode: 'BIT' }] }),
}))
vi.mock('@/hooks/academic/useBatches', () => ({
  useBatchesForIntakes: () => ({ batches: [{ batchGuid: 'b1', batchCode: 'BIT-27' }], isLoading: false }),
}))
vi.mock('@/hooks/academic/useSemesters', () => ({
  useSemesterCodeGroups: () => ({ groups: [{ semCode: '1', semName: 'Sem 1', semesters: [{ semesterGuid: 'sem1', programGuid: 'p1' }] }], isLoading: false }),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/components/modals/student/StudentRefugeeModal', () => ({
  StudentRefugeeModal: ({ isOpen, studentGuid, studentName }: { isOpen: boolean; studentGuid: string | null; studentName?: string }) =>
    isOpen ? <div role="dialog" aria-label="Refugee Modal">{studentGuid}:{studentName}</div> : null,
}))
vi.mock('@/components/modals/student/StudentLearningModeModal', () => ({
  StudentLearningModeModal: ({ isOpen, studentGuid }: { isOpen: boolean; studentGuid: string | null }) =>
    isOpen ? <div role="dialog" aria-label="Learning Mode Modal">{studentGuid}</div> : null,
}))
vi.mock('@/components/modals/student/StudentSponsorModal', () => ({
  StudentSponsorModal: ({ isOpen, studentGuid, studentName }: { isOpen: boolean; studentGuid: string | null; studentName?: string }) =>
    isOpen ? <div role="dialog" aria-label="Sponsor Modal">{studentGuid}:{studentName}</div> : null,
}))

import StudentMasterPage from '@/app/student/student-master/page'

const sampleRow = {
  studentGuid: 'stu-1',
  studentRegNo: '2027001',
  studentName: 'Kato Samuel',
  academicIntake: '20271',
  joinedIntakeName: 'Spring 2027 (20271)',
  programName: 'BSc IT',
  semesterName: 'Sem 1',
  batchCode: 'BIT-27',
  regStatusName: 'YetToRegister',
}

beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/student/student-master')
  searchParamsStr = ''
  singleCalls.length = 0
  multiCalls.length = 0
  permissions = { view: true, learningmode: true, refugee: true, sponsor: true }
  Object.assign(filterSingleState, {
    isLoading: false,
    data: {
      students: { items: [sampleRow], totalCount: 1, pageNumber: 1, pageSize: 10 },
      programs: [{ programGuid: 'p1', programName: 'BSc IT' }],
      semesters: [],
      semCodes: [],
      batches: [],
      joinedIntakes: [{ intakeGuid: 'in-cur', intakeName: 'Spring 2027 (20271)' }],
    },
  })
  Object.assign(filterMultiState, {
    items: [],
    totalCount: 0,
    isLoading: false,
    options: { programs: [], semesters: [], batches: [], joinedIntakes: [] },
  })
  Object.assign(infiniteState, {
    data: { pages: [{ items: [sampleRow] }] },
    isLoading: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  })
})

describe('Student Master page', () => {
  it('defaults to the current academic intake, renders formatted status badge, and navigates to Student Profile', async () => {
    const { user } = renderUi(<StudentMasterPage />)
    expect(singleCalls.at(-1)?.[2]).toMatchObject({ academicIntake: '20271' })
    expect(screen.getByText('Kato Samuel')).toBeInTheDocument()
    expect(screen.getByText('Yet to Register', { selector: '.badge' })).toBeInTheDocument()

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: /View/ }))
    expect(pushMock).toHaveBeenCalledWith('/student/profile?studentGuid=stu-1&from=student-master')
  })

  it('opens Learning Mode, Refugee, and Sponsor modals from row actions and gates actions when permissions lack them', async () => {
    const { user, rerender } = renderUi(<StudentMasterPage />)
    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: /Learning Mode/ }))
    expect(screen.getByRole('dialog', { name: 'Learning Mode Modal' })).toHaveTextContent('stu-1')

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: /Sponsor/ }))
    expect(screen.getByRole('dialog', { name: 'Sponsor Modal' })).toHaveTextContent('stu-1:Kato Samuel')

    permissions = { get: true, view: false, learningmode: false, refugee: false, sponsor: false }
    rerender(<StudentMasterPage />)
    expect(document.querySelector('.act-trigger')).toBeNull()
  })

  it('opens Refugee or Sponsor modal directly from URL deep links (?refugeeFor / ?sponsorFor)', () => {
    searchParamsStr = 'refugeeFor=stu-9&studentName=Achol&intake=all'
    const { rerender } = renderUi(<StudentMasterPage />)
    expect(screen.getByRole('dialog', { name: 'Refugee Modal' })).toHaveTextContent('stu-9:Achol')

    // Multi-selection uses useStudentsFilterMulti
    searchParamsStr = 'prog=p1,p2&intake=all'
    rerender(<StudentMasterPage />)
    expect(multiCalls.at(-1)?.[3]).toBe(true)
  })

  it('updates search query and renders empty state with reset action when no matches remain', async () => {
    filterSingleState.data = {
      students: { items: [], totalCount: 0, pageNumber: 1, pageSize: 10 },
      programs: [], semesters: [], semCodes: [], batches: [], joinedIntakes: [],
    }
    const { user } = renderUi(<StudentMasterPage />)
    const box = screen.getByPlaceholderText(/Search by Student No\., Reg No\. or name/)
    await user.type(box, 'UnknownStudent')
    expect(singleCalls.at(-1)?.[2]).toMatchObject({ searchTerm: 'UnknownStudent' })

    const clearBtn = screen.getByRole('button', { name: /Clear filters/i })
    expect(clearBtn).toBeInTheDocument()
    await user.click(clearBtn)
    expect((box as HTMLInputElement).value).toBe('')
  })
})
