// Student Master page (/student/student-master) integration tests.
import { screen, within } from '@testing-library/react'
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
const INTAKES = [
  { intakeGuid: 'in-cur', intakeCode: '20271', description: 'Spring 2027', currentIntake: true, currentAdmissionIntake: true },
  { intakeGuid: 'in-old', intakeCode: '20261', description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
]
const intakesState: { data: typeof INTAKES | undefined; isFetched: boolean } = { data: INTAKES, isFetched: true }
const semCodeState: Record<string, unknown> = {}
const batchCalls: unknown[][] = []

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => intakesState,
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
  useBatchesForIntakes: (...args: unknown[]) => {
    batchCalls.push(args)
    return { batches: [{ batchGuid: 'b1', batchCode: 'BIT-27' }], isLoading: false }
  },
}))
vi.mock('@/hooks/academic/useSemesters', () => ({
  useSemesterCodeGroups: () => semCodeState,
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
  academicIntakeGuid: 'in-cur',
  academicIntakeName: 'Spring 2027',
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
  batchCalls.length = 0
  Object.assign(intakesState, { data: INTAKES, isFetched: true })
  Object.assign(semCodeState, {
    groups: [{ semCode: '1', semName: 'Sem 1', semesters: [{ semesterGuid: 'sem1', programGuid: 'p1' }] }],
    isLoading: false, failedCodes: [], error: null, refetch: vi.fn(),
  })
  multiCalls.length = 0
  permissions = { view: true, learningmode: true, refugee: true, sponsor: true }
  Object.assign(filterSingleState, {
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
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
    isError: false, error: null, refetch: vi.fn(),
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
    expect(singleCalls.at(-1)?.[2]).toMatchObject({ academicIntakeGuid: 'in-cur' })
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
const listOf = (...items: object[]) => ({ students: { items, totalCount: items.length, pageNumber: 1, pageSize: 10 }, programs: [], semesters: [], semCodes: [], batches: [], joinedIntakes: [] })
const lastSingle = () => singleCalls.at(-1) as [number, number, Record<string, string | undefined>, boolean]
const qs = () => Object.fromEntries(new URLSearchParams(window.location.search))
type User = ReturnType<typeof renderUi>['user']
const panel = () => document.querySelector('.col-filter-drop') as HTMLElement
const openFilter = (user: User, column: string) => user.click(screen.getByText(column, { selector: 'th' }))
const optionsShown = () => within(panel()).getAllByRole('checkbox').slice(1).map(o => (o.closest('label') as HTMLElement).textContent)
async function applyFilter(user: User, column: string, ...options: string[]) {
  await openFilter(user, column)
  for (const o of options) await user.click(within(panel()).getByLabelText(o))
  await user.click(screen.getByRole('button', { name: 'OK' }))
}

describe('Student Master: the list', () => {
  it('waits for the current intake before loading', () => {
    Object.assign(intakesState, { data: undefined, isFetched: false })
    const { rerender } = renderUi(<StudentMasterPage />)
    expect(lastSingle()[3]).toBe(false)
    expect(screen.queryByText('Kato Samuel')).not.toBeInTheDocument()
    Object.assign(intakesState, { data: INTAKES, isFetched: true })
    rerender(<StudentMasterPage />)
    expect(singleCalls.filter(c => c[3]).every(c => (c[2] as { academicIntakeGuid?: string }).academicIntakeGuid === 'in-cur')).toBe(true)
    expect(screen.getByText('Kato Samuel')).toBeInTheDocument()
  })

  it('lists every intake when none is marked as current', () => {
    Object.assign(intakesState, { data: undefined, isFetched: false })
    const { rerender } = renderUi(<StudentMasterPage />)
    Object.assign(intakesState, { data: INTAKES.map(i => ({ ...i, currentIntake: false })), isFetched: true })
    rerender(<StudentMasterPage />)
    expect(lastSingle()).toEqual([1, 10, expect.objectContaining({ academicIntakeGuid: undefined }), true])
  })

  it('does the same when the intakes are already loaded, and after a sidebar click', () => {
    intakesState.data = INTAKES.map(i => ({ ...i, currentIntake: false }))
    const { rerender } = renderUi(<StudentMasterPage />)
    expect(lastSingle()).toEqual([1, 10, expect.objectContaining({ academicIntakeGuid: undefined }), true])
    expect(screen.getByText('Kato Samuel')).toBeInTheDocument()
    searchParamsStr = 'page=2&intake=in-old'
    rerender(<StudentMasterPage />)
    expect(lastSingle()[0]).toBe(2)
    searchParamsStr = ''
    rerender(<StudentMasterPage />)
    expect(lastSingle()).toEqual([1, 10, expect.objectContaining({ academicIntakeGuid: undefined }), true])
  })

  it('shows every column, and "—" for missing values', () => {
    filterSingleState.data = listOf({ ...sampleRow, programCode: 'BIT' }, { studentGuid: 'stu-2', studentRegNo: 'R2', studentName: 'Achol' })
    renderUi(<StudentMasterPage />)
    const rows = [...document.querySelectorAll('tbody tr')].map(r => [...r.querySelectorAll('td')].slice(1).map(td => td.textContent))
    expect(rows).toEqual([
      ['2027001', 'Kato Samuel', 'Spring 2027', 'Spring 2027 (20271)', 'BIT — BSc IT', 'Sem 1', 'BIT-27', 'Yet to Register'],
      ['R2', 'Achol', '—', '—', '—', '—', '—', '—'],
    ])
  })

  it.each([
    ['Registered', 'Registered', 'badge-green'], ['YetToRegister', 'Yet to Register', 'badge-amber'], ['DropOut', 'Drop Out', 'badge-grey'],
    ['YetToClear', 'Yet to Clear', 'badge-red'], ['Passout', 'Passout', 'badge-blue'],
  ])('shows status %s as "%s" in its colour', (regStatusName, label, badge) => {
    filterSingleState.data = listOf({ ...sampleRow, regStatusName })
    renderUi(<StudentMasterPage />)
    expect(screen.getByText(label, { selector: '.badge' })).toHaveClass(badge)
  })

  it('tells an empty list from one the filters emptied', async () => {
    searchParamsStr = 'intake=all'
    filterSingleState.data = listOf()
    const { user } = renderUi(<StudentMasterPage />)
    expect(screen.getByText('No data yet')).toBeInTheDocument()
    await applyFilter(user, 'Status', 'Passout')
    expect(screen.getByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(lastSingle()[2]).toMatchObject({ regStatus: undefined, academicIntakeGuid: undefined })
  })

  it('offers Retry when the list fails to load', async () => {
    Object.assign(filterSingleState, { data: undefined, isError: true, error: new Error('Timed out') })
    const { user } = renderUi(<StudentMasterPage />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load studentsTimed out")
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(filterSingleState.refetch).toHaveBeenCalledTimes(1)
  })
})

describe('Student Master: search and filters', () => {
  it('searches from page 1, and picking a match fills the box', async () => {
    searchParamsStr = 'page=3&intake=all'
    const { user } = renderUi(<StudentMasterPage />)
    expect(lastSingle()[0]).toBe(3)
    const box = screen.getByPlaceholderText(/Search by Student No/)
    await user.type(box, 'Kat')
    expect(lastSingle()).toEqual([1, 10, expect.objectContaining({ searchTerm: 'Kat' }), true])
    await user.click(screen.getByRole('button', { name: /Kato Samuel/ }))
    expect(box).toHaveValue('Kato Samuel')
  })

  it('lists no matches under the box while a column filter is on, but still searches the table', async () => {
    const { user } = renderUi(<StudentMasterPage />)
    await user.type(screen.getByPlaceholderText(/Search by Student No/), 'Kat')
    expect(screen.queryByRole('button', { name: /Kato Samuel/ })).not.toBeInTheDocument()
    expect(lastSingle()[2]).toMatchObject({ searchTerm: 'Kat', academicIntakeGuid: 'in-cur' })
  })

  it('applies a column filter from page 1', async () => {
    searchParamsStr = 'page=3&intake=in-cur'
    const { user } = renderUi(<StudentMasterPage />)
    await applyFilter(user, 'Status', 'Passout')
    expect(lastSingle()).toEqual([1, 10, expect.objectContaining({ regStatus: '5', academicIntakeGuid: 'in-cur' }), true])
  })

  it('offers only the picked intake’s programmes and joined intakes, and every one without it', async () => {
    filterSingleState.data = { ...listOf(sampleRow), programs: [{ guid: 'p9', label: 'Nursing' }], joinedIntakes: [{ guid: 'in-old', label: 'Spring 2026' }] }
    const { user } = renderUi(<StudentMasterPage />)
    await openFilter(user, 'Programme')
    expect(optionsShown()).toEqual(['Nursing'])
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await openFilter(user, 'Joined Intake')
    expect(optionsShown()).toEqual(['Spring 2026'])
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await openFilter(user, 'Academic Intake')
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(lastSingle()[2].academicIntakeGuid).toBeUndefined()
    expect(qs()).toEqual({ intake: 'all' })
    await openFilter(user, 'Programme')
    expect(optionsShown()).toEqual(['BIT — BSc IT'])
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await openFilter(user, 'Joined Intake')
    expect(optionsShown()).toEqual(['Spring 2026 (20261)', 'Spring 2027 (20271)'])
  })

  it('clears the Batch, and keeps the Semester, when the Programme changes', async () => {
    searchParamsStr = 'intake=all&sem=1&batch=b1'
    const { user } = renderUi(<StudentMasterPage />)
    expect(lastSingle()[2]).toMatchObject({ semesterGuid: 'sem1', batchGuid: 'b1' })
    await applyFilter(user, 'Programme', 'BIT — BSc IT')
    expect(lastSingle()[2]).toMatchObject({ programGuid: 'p1', semCode: '1', batchGuid: undefined })
  })

  it('takes batches from the filtered intakes, else the current admission intake', async () => {
    searchParamsStr = 'intake=in-old'
    const { user, unmount } = renderUi(<StudentMasterPage />)
    await openFilter(user, 'Batch')
    expect(batchCalls.at(-1)).toEqual([['in-old'], true, []])
    expect(optionsShown()).toEqual(['BIT-27'])
    unmount()
    searchParamsStr = 'intake=all'
    const second = renderUi(<StudentMasterPage />)
    await openFilter(second.user, 'Batch')
    expect(batchCalls.at(-1)).toEqual([['in-cur'], true, []])
  })

  it('narrows the batches to the picked Programme when no Semester is picked', async () => {
    searchParamsStr = 'intake=in-old&prog=p1'
    const { user } = renderUi(<StudentMasterPage />)
    await openFilter(user, 'Batch')
    expect(batchCalls.at(-1)).toEqual([['in-old'], true, ['p1']])
  })

  it('joins several values of a column into one list', async () => {
    Object.assign(filterMultiState, { items: [{ ...sampleRow, studentName: 'Joined Row' }], totalCount: 27 })
    const { user } = renderUi(<StudentMasterPage />)
    await applyFilter(user, 'Status', 'Registered', 'Passout')
    expect((multiCalls.at(-1)?.[0] as { regStatus: string }[]).map(f => f.regStatus)).toEqual(['1', '5'])
    expect(lastSingle()[3]).toBe(false)
    expect(screen.getByText('Joined Row')).toBeInTheDocument()
    expect(screen.getByText(/27 students/)).toBeInTheDocument()
  })

  it('shows an error, not "No results found", when the picked semester’s lookup fails', async () => {
    searchParamsStr = 'intake=all&sem=1,2'
    Object.assign(semCodeState, { failedCodes: ['2'], error: new Error('Service is down') })
    const { user } = renderUi(<StudentMasterPage />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load studentsService is down")
    expect(screen.queryByText('No results found')).not.toBeInTheDocument()
    expect(screen.queryByText('Kato Samuel')).not.toBeInTheDocument()
    expect(lastSingle()[3]).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(semCodeState.refetch).toHaveBeenCalledTimes(1)
  })

  it('ignores a failed semester lookup that isn’t needed', () => {
    searchParamsStr = 'intake=all&sem=1'
    Object.assign(semCodeState, { failedCodes: ['2'], error: new Error('Service is down') })
    renderUi(<StudentMasterPage />)
    expect(screen.getByText('Kato Samuel')).toBeInTheDocument()
  })
})

describe('Student Master: coming back and actions', () => {
  it('keeps the page, search and filters in the address, and opens from it', async () => {
    searchParamsStr = 'page=2&q=Kat&prog=p1&intake=in-old&status=5'
    filterSingleState.data = { ...listOf(sampleRow), students: { items: [sampleRow], totalCount: 40, pageNumber: 2, pageSize: 10 } }
    const { user } = renderUi(<StudentMasterPage />)
    expect(lastSingle()).toEqual([2, 10, expect.objectContaining({ searchTerm: 'Kat', programGuid: 'p1', academicIntakeGuid: 'in-old', regStatus: '5' }), true])
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(qs()).toEqual({ page: '3', q: 'Kat', prog: 'p1', intake: 'in-old', status: '5' })
  })

  it('a link saved with an intake code opens on the current intake', () => {
    searchParamsStr = 'q=Kat&intake=20261'
    renderUi(<StudentMasterPage />)
    expect(lastSingle()).toEqual([1, 10, expect.objectContaining({ searchTerm: 'Kat', academicIntakeGuid: 'in-cur' }), true])
    expect(qs()).toEqual({ q: 'Kat', intake: 'in-cur' })
  })

  it('goes back to the default list when Student Master is clicked in the sidebar', () => {
    searchParamsStr = 'page=2&q=Kat&intake=all'
    const { rerender } = renderUi(<StudentMasterPage />)
    searchParamsStr = ''
    rerender(<StudentMasterPage />)
    expect(lastSingle()).toEqual([1, 10, expect.objectContaining({ searchTerm: undefined, academicIntakeGuid: 'in-cur' }), true])
  })

  it.each([
    ['View', 'view'], ['Learning Mode', 'learningmode'], ['Refugee Status', 'refugee'], ['Sponsor', 'sponsor'],
  ])('hides only %s without its permission', async (label, key) => {
    permissions = { ...permissions, [key]: false }
    const { user } = renderUi(<StudentMasterPage />)
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    expect(['View', 'Learning Mode', 'Refugee Status', 'Sponsor'].filter(l => screen.queryByRole('button', { name: l })))
      .toEqual(['View', 'Learning Mode', 'Refugee Status', 'Sponsor'].filter(l => l !== label))
  })

  it.each([['refugeeFor', 'Refugee Modal', 'refugee'], ['sponsorFor', 'Sponsor Modal', 'sponsor']])(
    'opens the pop-up from Student Profile’s ?%s link once, and not without the permission', (param, name, key) => {
      searchParamsStr = `${param}=stu-9&studentName=Achol`
      const { unmount } = renderUi(<StudentMasterPage />)
      expect(screen.getByRole('dialog', { name })).toHaveTextContent('stu-9:Achol')
      expect(qs()).toEqual({ intake: 'in-cur' })
      unmount()
      permissions = { ...permissions, [key]: false }
      renderUi(<StudentMasterPage />)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
})
