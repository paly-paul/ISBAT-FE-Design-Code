// Terminate Student page (/student/terminate-student) integration tests.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

let permissions: Record<string, boolean> = {}
const searchQuery: Record<string, unknown> = {}
const profileQuery: Record<string, unknown> = {}
const reasonsQuery: Record<string, unknown> = {}
const terminateMut = fakeMutation()
const searchCalls: unknown[][] = []
// A second student, to switch to.
const BRIAN = { applicationGuid: 'app-2', studentGuid: 'stu-2', studentName: 'Brian Okot', firstName: 'Brian', lastName: 'Okot', appRefNo: 'APP/002' }

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/finance/usePaymentConsole', () => ({
  useSearchStudentsInfinite: (...args: unknown[]) => {
    searchCalls.push(args)
    return searchQuery
  },
  useStudentProfile: (guid: string | null) => (guid === 'app-9' ? { data: BRIAN, isLoading: false, isError: false } : profileQuery),
}))
vi.mock('@/hooks/student/useTerminationReasons', () => ({
  useTerminationReasonsDropdown: () => reasonsQuery,
}))
vi.mock('@/hooks/student/useStudentTermination', () => ({
  useTerminateStudent: () => terminateMut,
}))
vi.mock('@/components/StudentAvatar', () => ({
  StudentAvatar: ({ initials }: { initials: string }) => <div data-testid="stu-avatar">{initials}</div>,
}))

import TerminateStudentPage from '@/app/student/terminate-student/page'

beforeEach(() => {
  vi.clearAllMocks()
  // A test that ended with a half-filled form leaves its Back-button entry behind.
  window.history.replaceState(null, '')
  searchCalls.length = 0
  permissions = { execute: true }
  Object.assign(searchQuery, {
    data: {
      pages: [{
        items: [{ applicationGuid: 'app-1', studentGuid: 'stu-1', studentName: 'Tumukunde Alice', firstName: 'Alice', appRefNo: 'APP/001', phone: '0700', emailId: 'alice@x.com' }],
      }],
    },
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetching: false,
    isError: false,
  })
  Object.assign(profileQuery, {
    data: { applicationGuid: 'app-1', studentGuid: 'stu-1', firstName: 'Alice', lastName: 'Tumukunde', appRefNo: 'APP/001', programName: 'BIT', regStatusName: 'Registered' },
    isLoading: false,
    isError: false,
    error: null,
  })
  Object.assign(reasonsQuery, {
    data: [{ terminationReasonGuid: 'tr1', reasonName: 'Disciplinary' }],
    isLoading: false,
    isError: false,
    error: null,
  })
  terminateMut.isPending = false
  terminateMut.succeedWith(true)
})

describe('Terminate Student page', () => {
  it('searches students, loads profile, confirms termination, and marks student as already terminated', async () => {
    const { user } = renderUi(<TerminateStudentPage />)
    const searchBox = screen.getByPlaceholderText(/e\.g\. APP20222\/667/)
    await user.click(searchBox)
    await user.type(searchBox, 'Ali')
    await user.keyboard('{Enter}')

    fireEvent.mouseDown(screen.getByText('Tumukunde Alice'))
    expect(screen.getByText('Alice Tumukunde')).toBeInTheDocument()

    const terminateBtn = screen.getByRole('button', { name: /Terminate Student/ })
    expect(terminateBtn).toBeDisabled()

    await pickOptionFor(user, 'Termination Reason', 'Disciplinary')
    await user.type(screen.getByPlaceholderText(/Reason detail/), 'Expelled by board')
    await user.click(terminateBtn)
    expect(screen.getByText('Confirm Termination')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Confirm & Terminate/ }))
    expect(terminateMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 'stu-1', input: { terminationReasonGuid: 'tr1', remarks: 'Expelled by board' } },
      expect.any(Object),
    )
    expect(screen.getByText('Student Terminated')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Continue/i }))
    expect(screen.getByText(/This student has already been terminated/)).toBeInTheDocument()
  })

  it('warns when an application has no linked student record', async () => {
    profileQuery.data = { applicationGuid: 'app-2', studentGuid: null, firstName: 'John', lastName: 'Doe', appRefNo: 'APP/002' }
    searchQuery.data = { pages: [{ items: [{ applicationGuid: 'app-2', studentGuid: null, studentName: 'John Doe', firstName: 'John', appRefNo: 'APP/002' }] }] }
    const { user } = renderUi(<TerminateStudentPage />)
    await user.click(screen.getByPlaceholderText(/e\.g\. APP20222\/667/))
    fireEvent.mouseDown(screen.getByText('John Doe'))
    expect(screen.getByText('No linked student record')).toBeInTheDocument()
  })
})

type User = ReturnType<typeof renderUi>['user']
const searchBox = () => screen.getByPlaceholderText(/e\.g\. APP20222\/667/)
const remarksBox = () => screen.getByPlaceholderText(/Reason detail/)
const fact = (label: string) => screen.getByText(label, { selector: '.pc-hero-fact-lbl' }).nextElementSibling?.textContent
const dialogButton = (name: RegExp) => within(screen.getByRole('alertdialog')).getByRole('button', { name })
const ALICE = { applicationGuid: 'app-1', studentGuid: 'stu-1', studentName: 'Tumukunde Alice', firstName: 'Alice', appRefNo: 'APP/001', phone: '0700', emailId: 'alice@x.com' }
async function pick(user: User, name: string) {
  // The box keeps the cursor after a pick, so leave it before opening it again.
  await user.click(document.body)
  searchBox().blur()
  await user.click(searchBox())
  fireEvent.mouseDown(screen.getByText(name, { selector: '.font-bold' }))
}
async function load() {
  searchQuery.data = { pages: [{ items: [ALICE, { ...BRIAN, applicationGuid: 'app-9' }] }] }
  const r = renderUi(<TerminateStudentPage />)
  await pick(r.user, 'Tumukunde Alice')
  return r
}
async function toConfirm(remarks = '') {
  const r = await load()
  await pickOptionFor(r.user, 'Termination Reason', 'Disciplinary')
  if (remarks) await r.user.type(remarksBox(), remarks)
  await r.user.click(screen.getByRole('button', { name: /Terminate Student/ }))
  return r
}

describe('searching', () => {
  it('runs only while the box is in use, waits for a pause, and needs 3 characters', async () => {
    const { user } = renderUi(<TerminateStudentPage />)
    expect(searchCalls.at(-1)).toEqual(['', 20, false, 'termination'])
    await user.click(searchBox())
    expect(searchCalls.at(-1)).toEqual(['', 20, true, 'termination'])
    expect(screen.getByText('APP/001 · 0700 · alice@x.com')).toBeInTheDocument()
    await user.type(searchBox(), 'Al')
    expect(searchCalls.at(-1)?.[0]).toBe('')
    expect(await screen.findByText('Type at least 3 characters to search.')).toBeInTheDocument()
    expect(searchCalls.at(-1)?.[2]).toBe(false)
    await user.type(searchBox(), 'i')
    await waitFor(() => expect(searchCalls.at(-1)).toEqual(['Ali', 20, true, 'termination']))
    await user.click(screen.getByText('Student Search'))
    expect(screen.queryByText('Tumukunde Alice')).not.toBeInTheDocument()
  })

  it('says searching, nothing found, or failed', async () => {
    Object.assign(searchQuery, { data: undefined, isFetching: true })
    const { user, rerender } = renderUi(<TerminateStudentPage />)
    await user.click(searchBox())
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    searchQuery.isFetching = false
    rerender(<TerminateStudentPage />)
    expect(screen.getByText('No matching applications found.')).toBeInTheDocument()
    searchQuery.isError = true
    rerender(<TerminateStudentPage />)
    expect(screen.getByText(/Search failed/)).toBeInTheDocument()
  })

  it('loads more at the bottom of the list, only when there is more', async () => {
    const { user, rerender } = renderUi(<TerminateStudentPage />)
    await user.click(searchBox())
    const list = screen.getByText('Tumukunde Alice').parentElement?.parentElement as HTMLElement
    fireEvent.scroll(list, { target: { scrollTop: 50 } })
    expect(searchQuery.fetchNextPage).not.toHaveBeenCalled()
    searchQuery.hasNextPage = true
    rerender(<TerminateStudentPage />)
    fireEvent.scroll(list, { target: { scrollTop: 60 } })
    expect(searchQuery.fetchNextPage).toHaveBeenCalledTimes(1)
  })
})

describe('the student', () => {
  it('shows their details, with "—" for anything missing', async () => {
    Object.assign(profileQuery.data as object, { semesterName: 'Sem 2', intakeCode: 'null', universityEmail: 'a@uni.ac', refugee: 1, sponsorCategoryName: 'HESFB' })
    await load()
    expect(screen.getByTestId('stu-avatar')).toHaveTextContent('AT')
    expect(['Semester', 'Intake', 'Batch', 'Reg No', 'Phone', 'Email', 'Reg Status', 'Refugee', 'Category'].map(fact))
      .toEqual(['Sem 2', '—', '—', '—', '—', 'a@uni.ac', 'Registered', 'Refugee', 'HESFB'])
  })

  it.each([['Registered', 'green'], ['Drop Out', 'red'], ['Not Registered', 'amber'], ['Passed Out', 'green'], ['Pass Out', 'blue']])('status %s is %s', async (status, colour) => {
    Object.assign(profileQuery.data as object, { regStatusName: status })
    await load()
    expect(screen.getByText(status, { selector: '.badge' })).toHaveClass(`badge-${colour}`)
  })

  it("shows no termination form until their details are on screen", async () => {
    Object.assign(profileQuery, { data: undefined, isLoading: true })
    const { rerender } = await load()
    expect(screen.getByText('Loading profile…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Terminate Student/ })).not.toBeInTheDocument()
    Object.assign(profileQuery, { isLoading: false, isError: true, error: new Error('Service is down') })
    rerender(<TerminateStudentPage />)
    expect(screen.getByText(/Couldn't load this student's profile\. Service is down/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Terminate Student/ })).not.toBeInTheDocument()
  })
})

describe('terminating', () => {
  it('says when the reasons are loading, missing, or could not be loaded', async () => {
    Object.assign(reasonsQuery, { data: undefined, isLoading: true })
    const { rerender } = await load()
    expect(screen.getByText('Loading termination reasons…')).toBeInTheDocument()
    reasonsQuery.isLoading = false
    rerender(<TerminateStudentPage />)
    expect(screen.getByText(/No termination reasons configured yet/)).toBeInTheDocument()
    Object.assign(reasonsQuery, { isError: true, error: new Error('Denied') })
    rerender(<TerminateStudentPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load termination reasons: Denied')
    expect(screen.queryByText(/No termination reasons configured yet/)).not.toBeInTheDocument()
    expect(within(fieldOf('Termination Reason')).getAllByRole('button')[0]).toBeDisabled()
  })

  it('stops the remarks at 100, and sends none when blank', async () => {
    const { user } = await toConfirm('   ')
    expect(remarksBox()).toHaveAttribute('maxlength', '100')
    await user.click(screen.getByRole('button', { name: /Confirm & Terminate/ }))
    expect(terminateMut.mutate).toHaveBeenCalledWith({ studentGuid: 'stu-1', input: { terminationReasonGuid: 'tr1', remarks: null } }, expect.any(Object))
    expect(screen.getByText('Alice Tumukunde has been terminated — reason: Disciplinary.')).toBeInTheDocument()
  })

  it('confirms with the name and reason, and Cancel there keeps the form', async () => {
    const { user } = await toConfirm('Fake papers')
    const modal = screen.getByText('Confirm Termination').closest('.modal') as HTMLElement
    expect(modal).toHaveTextContent('Terminate Alice Tumukunde with reason Disciplinary? This sets the student inactive and cannot be undone from this page.')
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }))
    expect(terminateMut.mutate).not.toHaveBeenCalled()
    expect(remarksBox()).toHaveValue('Fake papers')
    expect(shownIn('Termination Reason')).toBe('Disciplinary')
  })

  it("can't be closed or sent twice while it's sending", async () => {
    const { user, rerender } = await toConfirm()
    terminateMut.isPending = true
    rerender(<TerminateStudentPage />)
    const modal = screen.getByText('Confirm Termination').closest('.modal') as HTMLElement
    for (const name of [/Terminating…/, 'Cancel', 'Close']) expect(within(modal).getByRole('button', { name })).toBeDisabled()
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Confirm Termination')).toBeInTheDocument()
  })

  it('asks to confirm again for the next student', async () => {
    const { user } = await toConfirm()
    await user.click(screen.getByRole('button', { name: /Confirm & Terminate/ }))
    await user.click(screen.getByRole('button', { name: /Continue/ }))
    await pick(user, 'Brian Okot')
    await pickOptionFor(user, 'Termination Reason', 'Disciplinary')
    await user.click(screen.getByRole('button', { name: /Terminate Student/ }))
    expect(screen.getByText('Confirm Termination').closest('.modal')).toHaveTextContent('Terminate Brian Okot')
    expect(screen.queryByText(/has been terminated/)).not.toBeInTheDocument()
    expect(terminateMut.mutate).toHaveBeenCalledTimes(1)
  })

  it("shows the server's reason and keeps the form when refused", async () => {
    terminateMut.failWith('Student is already terminated.')
    const { user } = await toConfirm('Fake papers')
    await user.click(screen.getByRole('button', { name: /Confirm & Terminate/ }))
    expect(screen.getByText("Couldn't Terminate Student")).toBeInTheDocument()
    expect(screen.getByText('Student is already terminated.')).toBeInTheDocument()
    expect(remarksBox()).toHaveValue('Fake papers')
  })

  it('has no Terminate Student button without the execute permission', async () => {
    permissions = {}
    await load()
    expect(screen.getByText('Termination')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Terminate Student/ })).not.toBeInTheDocument()
  })
})

describe('leaving with unsaved changes', () => {
  it('asks before switching students, then starts with an empty form', async () => {
    const { user } = await load()
    await pickOptionFor(user, 'Termination Reason', 'Disciplinary')
    await user.type(remarksBox(), 'for Alice')
    await pick(user, 'Brian Okot')
    await user.click(dialogButton(/Keep editing/))
    expect(screen.getByText('Alice Tumukunde')).toBeInTheDocument()
    expect(remarksBox()).toHaveValue('for Alice')
    await pick(user, 'Brian Okot')
    await user.click(dialogButton(/Discard/))
    expect(await screen.findByText('Loaded: Brian Okot')).toBeInTheDocument()
    expect(remarksBox()).toHaveValue('')
    expect(shownIn('Termination Reason')).toBe('— Select a reason —')
  })

  it('switches, and New Search clears, straight away when nothing was entered', async () => {
    const { user } = await load()
    await pick(user, 'Brian Okot')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('Loaded: Brian Okot')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /New Search/ }))
    expect(screen.queryByText('APP/002')).not.toBeInTheDocument()
    expect(searchBox()).toHaveValue('')
  })

  it.each([/New Search/, /^Cancel$/])('%s asks first when something was entered', async name => {
    const { user } = await load()
    await user.type(remarksBox(), 'x')
    await user.click(screen.getByRole('button', { name }))
    await user.click(dialogButton(/Discard/))
    if (String(name).includes('Search')) await waitFor(() => expect(screen.queryByText('Alice Tumukunde')).not.toBeInTheDocument())
    else await waitFor(() => expect(remarksBox()).toHaveValue(''))
  })
})
