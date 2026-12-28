// Learning Mode Request page (/student/learning-mode) integration tests.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const replaceMock = vi.fn()
const pushMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const guidStudentQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const applyMut = fakeMutation()
const optionsQuery: Record<string, unknown> = {}
// A second student, to switch to.
const OTHER = { data: { studentGuid: 's2', studentName: 'Other Person', learningMode: 2, learningModeLabel: 'Blended' }, isLoading: false }

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useStudents', () => ({
  useStudent: () => guidStudentQuery,
}))
vi.mock('@/hooks/student/useLearningMode', () => ({
  useStudentLearningModeDetail: (guid: string | null) => (guid === 's2' ? OTHER : guid ? detailQuery : { data: undefined, isLoading: false }),
  useLearningModeOptions: () => optionsQuery,
  useApplyLearningModeChange: () => applyMut,
}))
vi.mock('@/components/student/StudentLookup', () => ({
  StudentLookup: ({ onLoad, onClear, loaded }: { onLoad: (s: unknown) => void; onClear: () => void; loaded: boolean }) => (
    <div>
      <button type="button" onClick={() => onLoad({ studentGuid: 's1', studentName: 'Kato', studentRegNo: '2026001', programName: 'BIT', semesterName: 'Sem 1' })}>Load Student</button>
      <button type="button" onClick={() => onLoad({ studentGuid: 's2', studentName: 'Other Person' })}>Load Other</button>
      {loaded && <button type="button" onClick={onClear}>Clear Student</button>}
    </div>
  ),
}))

import { AuthError } from '@/lib/api/client'
import LearningModePage from '@/app/student/learning-mode/page'

beforeEach(() => {
  vi.clearAllMocks()
  // A test that ended with a half-filled form leaves its Back-button entry behind.
  window.history.replaceState(null, '')
  searchParamsStr = ''
  permissions = { submit: true }
  Object.assign(guidStudentQuery, { data: undefined, isError: false, error: null })
  Object.assign(optionsQuery, { data: [{ value: 1, label: 'Campus' }, { value: 2, label: 'Blended' }, { value: 3, label: 'Online' }], isError: false, error: null })
  Object.assign(detailQuery, {
    data: { studentGuid: 's1', studentName: 'Kato', programName: 'BIT', semesterName: 'Sem 1', learningMode: 1, learningModeLabel: 'Campus', learningModeChangeStatus: 0 },
    isLoading: false,
    isError: false,
    error: null,
  })
  applyMut.isPending = false
  applyMut.succeedWith({})
})

describe('Learning Mode page', () => {
  it('validates mode change, required remarks & supporting document, and submits request', async () => {
    const { user, container } = renderUi(<LearningModePage />)
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load Student' }))
    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(screen.getByText('The student is already in this learning mode.')).toBeInTheDocument()
    expect(screen.getByText('Remarks are required.')).toBeInTheDocument()
    expect(screen.getByText('A supporting document is required.')).toBeInTheDocument()

    await pickOptionFor(user, 'Learning Mode', 'Online')
    await user.type(screen.getByPlaceholderText('Reason for changing the learning mode…'), 'Relocated abroad')
    const file = new File(['doc'], 'passport.pdf', { type: 'application/pdf' })
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } })

    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(applyMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 's1', input: { requestedLearningMode: 3, remarks: 'Relocated abroad', document: file } },
      expect.any(Object),
    )
    expect(screen.getByText('Request Submitted!')).toBeInTheDocument()
  })

  it('shows pending banner with link to approval queue and clears ?studentGuid on Clear', async () => {
    searchParamsStr = 'studentGuid=s1'
    guidStudentQuery.data = { studentGuid: 's1', studentName: 'Kato', regNo: '2026001', programme: 'BIT', semester: 'Sem 1' }
    detailQuery.data = { studentGuid: 's1', studentName: 'Kato', learningMode: 3, requestedLearningModeLabel: 'Online', learningModeChangeStatus: 1 }
    const { user } = renderUi(<LearningModePage />)

    expect(screen.getByText('Pending approval')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Review it/ })).toHaveAttribute('href', '/student/learning-mode-approval?studentGuid=s1')
    expect(screen.getByRole('button', { name: /Submit for Approval/ })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Clear Student' }))
    expect(replaceMock).toHaveBeenCalledWith('/student/learning-mode')
  })
})

const remarksBox = () => screen.getByPlaceholderText('Reason for changing the learning mode…')
const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement
const detailOf = (label: string) => screen.getByText(label, { selector: '.b-lbl' }).nextElementSibling?.textContent
const dialogButton = (name: RegExp) => within(screen.getByRole('alertdialog')).getByRole('button', { name })
const DOC = new File(['doc'], 'letter.pdf', { type: 'application/pdf' })
async function load() {
  const r = renderUi(<LearningModePage />)
  await r.user.click(screen.getByRole('button', { name: 'Load Student' }))
  return r
}
async function fill(user: Awaited<ReturnType<typeof load>>['user']) {
  await pickOptionFor(user, 'Learning Mode', 'Online')
  await user.type(remarksBox(), 'Moved away')
  fireEvent.change(fileInput(), { target: { files: [DOC] } })
}

describe('loading a student', () => {
  it('shows their current details and mode, falling back to the search result', async () => {
    const { rerender } = await load()
    expect(['Student', 'Programme', 'Semester', 'Current Mode'].map(detailOf)).toEqual(['Kato', 'BIT', 'Sem 1', 'Campus'])
    expect(shownIn('Learning Mode')).toBe('Campus')
    detailQuery.data = { studentGuid: 's1', learningMode: null, learningModeLabel: null }
    rerender(<LearningModePage />)
    expect(['Student', 'Programme', 'Current Mode'].map(detailOf)).toEqual(['Kato', 'BIT', 'Not set'])
    expect(shownIn('Learning Mode')).toBe('— Select mode —')
  })

  it("says why a linked student can't be loaded", () => {
    searchParamsStr = 'studentGuid=s1'
    Object.assign(guidStudentQuery, { isError: true, error: new AuthError('not_found') })
    renderUi(<LearningModePage />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this student. This student’s record couldn’t be found.")
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })

  it("shows no form when their learning mode can't be loaded", async () => {
    Object.assign(detailQuery, { data: undefined, isError: true, error: new Error('Down') })
    await load()
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this student's learning mode. Down")
    expect(screen.queryByText('Not set')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Submit for Approval/ })).not.toBeInTheDocument()
  })
})

describe('the form', () => {
  it("says when the modes can't be loaded", async () => {
    Object.assign(optionsQuery, { data: undefined, isError: true, error: new Error('Denied') })
    await load()
    expect(within(fieldOf('Learning Mode')).getByRole('alert')).toHaveTextContent('Couldn’t load learning modes: Denied')
  })

  it('needs a mode, and clears each message once its field is fixed', async () => {
    detailQuery.data = { studentGuid: 's1', learningMode: null }
    const { user } = await load()
    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(screen.getByText('Please select a learning mode.')).toBeInTheDocument()
    expect(applyMut.mutate).not.toHaveBeenCalled()
    await fill(user)
    for (const t of ['Please select a learning mode.', 'Remarks are required.', 'A supporting document is required.']) expect(screen.queryByText(t)).not.toBeInTheDocument()
    expect(screen.getByText('letter.pdf')).toBeInTheDocument()
    expect(screen.getByText('10/500')).toBeInTheDocument()
    expect(remarksBox()).toHaveAttribute('maxlength', '500')
  })

  it('empties the remarks and document after submitting', async () => {
    const { user } = await load()
    await fill(user)
    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(remarksBox()).toHaveValue('')
    expect(screen.queryByText('letter.pdf')).not.toBeInTheDocument()
  })

  it("keeps what was entered when refused, and can't be sent twice", async () => {
    applyMut.failWith('Student is not active.')
    const { user, rerender } = await load()
    await fill(user)
    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(screen.getByText("Couldn't Submit Request")).toBeInTheDocument()
    expect(screen.getByText('Student is not active.')).toBeInTheDocument()
    expect(remarksBox()).toHaveValue('Moved away')
    expect(screen.getByText('letter.pdf')).toBeInTheDocument()
    applyMut.isPending = true
    rerender(<LearningModePage />)
    expect(screen.getByRole('button', { name: /Submitting…/ })).toBeDisabled()
  })

  it('has no Submit button without the submit permission', async () => {
    permissions = {}
    await load()
    expect(screen.queryByRole('button', { name: /Submit for Approval/ })).not.toBeInTheDocument()
  })

  it('is locked while a change is waiting', async () => {
    Object.assign(detailQuery.data as object, { learningModeChangeStatus: 1, requestedLearningModeLabel: 'Online' })
    await load()
    expect(detailOf('Requested Mode')).toContain('Online')
    expect(remarksBox()).toBeDisabled()
    expect(fileInput()).toBeDisabled()
    expect(within(fieldOf('Learning Mode')).getAllByRole('button')[0]).toBeDisabled()
  })
})

describe('leaving with unsaved changes', () => {
  it('asks before switching students, then starts with the next one\'s own mode', async () => {
    const { user } = await load()
    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    await user.click(dialogButton(/Keep editing/))
    expect(remarksBox()).toHaveValue('Moved away')
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    await user.click(dialogButton(/Discard/))
    await waitFor(() => expect(detailOf('Student')).toBe('Other Person'))
    expect(shownIn('Learning Mode')).toBe('Blended')
    expect(remarksBox()).toHaveValue('')
    expect(screen.queryByText('letter.pdf')).not.toBeInTheDocument()
  })

  it('goes back to the current mode when the same student is picked again', async () => {
    const { user } = await load()
    await pickOptionFor(user, 'Learning Mode', 'Online')
    await user.click(screen.getByRole('button', { name: 'Load Student' }))
    await user.click(dialogButton(/Discard/))
    await waitFor(() => expect(shownIn('Learning Mode')).toBe('Campus'))
  })

  it('switches, and Cancel clears, straight away when nothing was changed', async () => {
    const { user } = await load()
    await user.click(screen.getByRole('button', { name: 'Load Other' }))
    expect(detailOf('Student')).toBe('Other Person')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()
  })

  it.each(['Cancel', 'Clear Student'])('%s asks first when something changed', async name => {
    const { user } = await load()
    await user.type(remarksBox(), 'x')
    await user.click(screen.getByRole('button', { name }))
    await user.click(dialogButton(/Discard/))
    expect(await screen.findByText('No Student Loaded')).toBeInTheDocument()
  })

  it('Approvals asks first when something changed, and is an ordinary link otherwise', async () => {
    const { user } = await load()
    const link = screen.getByRole('link', { name: /Approvals/ })
    expect(link).toHaveAttribute('href', '/student/learning-mode-approval')
    await user.click(link)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await user.type(remarksBox(), 'x')
    await user.click(link)
    expect(pushMock).not.toHaveBeenCalled()
    await user.click(dialogButton(/Discard/))
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/student/learning-mode-approval'))
  })
})
