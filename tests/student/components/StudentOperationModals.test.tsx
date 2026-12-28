// Student Operation Modals:
// StudentLearningModeModal, StudentRefugeeModal, StudentSponsorModal.
import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const pushMock = vi.fn()
const permissionsByPath: Record<string, Record<string, boolean>> = {}
const lmDetailState: Record<string, unknown> = {}
const lmApplyMut = fakeMutation()
const refugeeDetailState: Record<string, unknown> = {}
const refugeeAssignMut = fakeMutation()
const refugeeUpdateMut = fakeMutation()
const refugeeRemoveMut = fakeMutation()
const sponsorDetailState: Record<string, unknown> = {}
const sponsorAssignMut = fakeMutation()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: (path?: string) => permissionsByPath[path ?? ''] ?? {},
}))
vi.mock('@/hooks/student/useLearningMode', () => ({
  useStudentLearningModeDetail: () => lmDetailState,
  useLearningModeOptions: () => ({ data: [{ value: 1, label: 'Physical' }, { value: 2, label: 'Online' }, { value: 3, label: 'Hybrid' }] }),
  useApplyLearningModeChange: () => lmApplyMut,
}))
vi.mock('@/hooks/student/useRefugee', () => ({
  useStudentRefugeeDetails: () => refugeeDetailState,
  useAssignRefugeeStatus: () => refugeeAssignMut,
  useUpdateRefugeeStatus: () => refugeeUpdateMut,
  useRemoveRefugeeStatus: () => refugeeRemoveMut,
}))
vi.mock('@/hooks/config/useCountries', () => ({
  useCountryDropdown: () => ({ data: [{ countryGuid: 'cg1', countryName: 'South Sudan' }, { countryGuid: 'cg2', countryName: 'DR Congo' }] }),
}))
vi.mock('@/hooks/student/useSponsor', () => ({
  useSponsorDetails: () => sponsorDetailState,
  useSponsorCategoriesDropdown: () => ({
    data: [{ sponsorCategoryGuid: 'sp1', category: 'Government' }, { sponsorCategoryGuid: 'sp2', category: 'NGO' }],
    isLoading: false,
  }),
  useAssignSponsorCategory: () => sponsorAssignMut,
}))

import { StudentLearningModeModal } from '@/components/modals/student/StudentLearningModeModal'
import { StudentRefugeeModal } from '@/components/modals/student/StudentRefugeeModal'
import { StudentSponsorModal } from '@/components/modals/student/StudentSponsorModal'

function resetAll() {
  vi.clearAllMocks()
  permissionsByPath['/student/learning-mode'] = { submit: true }
  permissionsByPath['/finance/refugee-status'] = { add: true, edit: true, delete: true }
  Object.assign(lmDetailState, {
    data: { studentGuid: 's1', studentName: 'Kato', programName: 'BIT', semesterName: 'Sem 1', learningMode: 1, learningModeLabel: 'Physical', learningModeChangeStatus: 0 },
    isLoading: false,
    isError: false,
    error: null,
  })
  lmApplyMut.succeedWith({ studentGuid: 's1' })
  Object.assign(refugeeDetailState, { data: null, isLoading: false, isError: false, error: null, isFetching: false, refetch: vi.fn() })
  refugeeAssignMut.succeedWith({ studentGuid: 's1' })
  refugeeUpdateMut.succeedWith({ studentGuid: 's1' })
  refugeeRemoveMut.succeedWith(undefined)
  Object.assign(sponsorDetailState, { data: null, isLoading: false, error: null, isFetching: false, refetch: vi.fn() })
  sponsorAssignMut.succeedWith({})
}

beforeEach(() => {
  resetAll()
})

describe('StudentLearningModeModal', () => {
  it('validates mode diff, required remarks & supporting document, and navigates to approval on submit', async () => {
    const onClose = vi.fn()
    const { user, container } = renderUi(
      <StudentLearningModeModal isOpen onClose={onClose} showToast={vi.fn()} studentGuid="s1" studentName="Kato" />,
    )

    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(screen.getByText('The student is already in this learning mode.')).toBeInTheDocument()
    expect(screen.getByText('Remarks are required.')).toBeInTheDocument()
    expect(screen.getByText('A supporting document is required.')).toBeInTheDocument()
    expect(lmApplyMut.mutate).not.toHaveBeenCalled()

    await pickOptionFor(user, 'New Learning Mode', 'Online')
    await user.type(screen.getByPlaceholderText('Reason for changing the learning mode…'), 'Work transfer')
    const file = new File(['pdf'], 'letter.pdf', { type: 'application/pdf' })
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } })

    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(lmApplyMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 's1', input: { requestedLearningMode: 2, remarks: 'Work transfer', document: file } },
      expect.any(Object),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(pushMock).toHaveBeenCalledWith('/student/learning-mode-approval?studentGuid=s1&notice=submitted')
  })

  it('blocks duplicate submission while pending, navigates via Review Request, and gates Submit by permission', async () => {
    permissionsByPath['/student/learning-mode'] = { submit: false }
    lmDetailState.data = { studentGuid: 's1', studentName: 'Kato', learningMode: 2, requestedLearningModeLabel: 'Online', learningModeChangeStatus: 1 }
    const onClose = vi.fn()
    const { user, rerender } = renderUi(
      <StudentLearningModeModal isOpen onClose={onClose} showToast={vi.fn()} studentGuid="s1" />,
    )
    expect(screen.getByText(/awaiting approval/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Review Request/ }))
    expect(pushMock).toHaveBeenCalledWith('/student/learning-mode-approval?studentGuid=s1')

    lmDetailState.data = { studentGuid: 's1', studentName: 'Kato', learningMode: 1, learningModeChangeStatus: 0 }
    rerender(<StudentLearningModeModal isOpen onClose={onClose} showToast={vi.fn()} studentGuid="s1" />)
    expect(screen.queryByRole('button', { name: /Submit for Approval/ })).not.toBeInTheDocument()
  })

  it('shows permission alert on forbidden load error and failure popup when submit rejects', async () => {
    lmDetailState.isError = true
    lmDetailState.error = new AuthError('forbidden', 'forbidden')
    lmDetailState.data = undefined
    lmApplyMut.failWith('File too large')
    const { user, container } = renderUi(
      <StudentLearningModeModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" studentName="Kato" />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent(/don’t have permission to load this student’s learning mode/)

    lmDetailState.isError = false
    await pickOptionFor(user, 'New Learning Mode', 'Hybrid')
    await user.type(screen.getByPlaceholderText('Reason for changing the learning mode…'), 'Schedule')
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(['x'], 'doc.pdf')] } })
    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(screen.getByText("Couldn't Submit Request")).toBeInTheDocument()
    expect(screen.getByText('File too large')).toBeInTheDocument()
  })
})

describe('StudentLearningModeModal: a student with no mode yet', () => {
  it('shows "Not set", counts the remarks, needs a mode, and asks before input is lost', async () => {
    lmDetailState.data = { studentGuid: 's1', studentName: 'Kato', programName: 'BIT', semesterName: 'Sem 1', learningMode: null, learningModeLabel: null }
    const onClose = vi.fn()
    const { user } = renderUi(<StudentLearningModeModal isOpen onClose={onClose} showToast={vi.fn()} studentGuid="s1" />)
    for (const v of ['Kato', 'BIT', 'Sem 1', 'Not set']) expect(screen.getByDisplayValue(v)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(screen.getByText('Please select a learning mode.')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('Reason for changing the learning mode…'), 'Moved')
    expect(screen.getByText('5/500')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Discard & close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('still shows the form when the current mode can’t be loaded', () => {
    Object.assign(lmDetailState, { data: undefined, isError: true, error: new Error('x') })
    renderUi(<StudentLearningModeModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" />)
    expect(screen.getByRole('alert')).toHaveTextContent('This student’s learning mode couldn’t be loaded.')
    expect(screen.getByRole('button', { name: /Submit for Approval/ })).toBeInTheDocument()
  })
})

describe('StudentRefugeeModal', () => {
  it('validates and assigns new refugee status, routing to refugee-approval notice=submitted', async () => {
    const onClose = vi.fn()
    const { user, container } = renderUi(
      <StudentRefugeeModal isOpen onClose={onClose} showToast={vi.fn()} studentGuid="s1" studentName="Achol" />,
    )

    await user.click(screen.getByRole('button', { name: /Grant Status/ }))
    expect(screen.getByText('Country is required.')).toBeInTheDocument()
    expect(screen.getByText('Refugee ID is required.')).toBeInTheDocument()
    expect(screen.getByText('Remarks are required.')).toBeInTheDocument()
    expect(screen.getByText('A supporting document is required.')).toBeInTheDocument()

    await pickOptionFor(user, 'Country', 'South Sudan')
    await user.type(screen.getByPlaceholderText('Refugee document/registration number'), 'UNHCR-99')
    await user.type(screen.getByPlaceholderText('e.g. UNHCR verified'), 'Verified')
    const file = new File(['doc'], 'id.png', { type: 'image/png' })
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } })

    await user.click(screen.getByRole('button', { name: /Grant Status/ }))
    expect(refugeeAssignMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 's1', countryGuid: 'cg1', refugeeId: 'UNHCR-99', remarks: 'Verified', document: file },
      expect.any(Object),
    )
    expect(pushMock).toHaveBeenCalledWith('/student/refugee-approval?studentGuid=s1&notice=submitted')
  })

  it('supports viewing existing document, editing details, and removing status (routing to fee-structure-transfer)', async () => {
    refugeeDetailState.data = {
      studentGuid: 's1',
      countryGuid: 'cg1',
      countryName: 'South Sudan',
      refugeeId: 'UN-12',
      remarks: 'Active card',
      refugeeAssignmentStatus: 2,
      documentUrl: 'https://cdn.example.com/refugee.png',
    }
    const { user, container } = renderUi(
      <StudentRefugeeModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" />,
    )

    expect(screen.getByText('This student already has refugee status on record.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /View Document/ }))
    expect(screen.getByText('Refugee Supporting Document')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)

    await user.click(screen.getByRole('button', { name: /Edit/ }))
    const file = new File(['upd'], 'updated.pdf', { type: 'application/pdf' })
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } })
    await user.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(refugeeUpdateMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 's1', countryGuid: 'cg1', refugeeId: 'UN-12', remarks: 'Active card', document: file },
      expect.any(Object),
    )
    expect(pushMock).toHaveBeenCalledWith('/student/refugee-approval?studentGuid=s1&notice=updated')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard & close' }))
    await user.click(screen.getByRole('button', { name: /Remove Status/ }))
    const confirm = () => screen.getByRole('alertdialog', { name: 'Remove refugee status for this student?' })
    await user.click(within(confirm()).getByRole('button', { name: 'Cancel' }))
    expect(refugeeRemoveMut.mutate).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Remove Status/ }))
    await user.click(within(confirm()).getByRole('button', { name: /Remove Status/ }))
    expect(refugeeRemoveMut.mutate).toHaveBeenCalledWith('s1', expect.any(Object))
    expect(pushMock).toHaveBeenCalledWith('/student/fee-structure-transfer?studentGuid=s1&notice=refugee-removed')
  })
})

describe('StudentRefugeeModal: states and failures', () => {
  const saved = { studentGuid: 's1', studentName: 'Achol', countryGuid: 'cg1', countryName: 'South Sudan', refugeeId: 'UN-12', remarks: 'Card', refugeeAssignmentStatus: 2, documentUrl: 'https://cdn.example.com/refugee.pdf' }
  const open = () => renderUi(<StudentRefugeeModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" studentName="Achol" />)

  it('says when a request is waiting, and shows a document that is not an image in a viewer', async () => {
    refugeeDetailState.data = { ...saved, refugeeAssignmentStatus: 1 }
    const { user } = open()
    expect(screen.getByText('A refugee status request for this student is pending approval.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /View Document/ }))
    expect(screen.getByTitle('Refugee supporting document')).toHaveAttribute('src', saved.documentUrl)
  })

  it('offers Retry, and no form, when the status can’t be loaded', async () => {
    Object.assign(refugeeDetailState, { data: undefined, isError: true, error: new Error('Timeout') })
    const { user } = open()
    expect(screen.getByText("Couldn't load this student's refugee status")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Grant Status/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refugeeDetailState.refetch).toHaveBeenCalledTimes(1)
  })

  it('hides Grant, Edit and Remove without their permissions', () => {
    permissionsByPath['/finance/refugee-status'] = {}
    const { unmount } = open()
    expect(screen.queryByRole('button', { name: /Grant Status/ })).not.toBeInTheDocument()
    unmount()
    refugeeDetailState.data = saved
    open()
    expect(screen.queryByRole('button', { name: /Edit|Remove Status/ })).not.toBeInTheDocument()
  })

  it.each([
    ['grant', "Couldn't Grant Refugee Status"],
    ['update', "Couldn't Update Refugee Status"],
    ['remove', "Couldn't Remove Refugee Status"],
  ])('shows the server’s message when it refuses to %s', async (what, title) => {
    refugeeDetailState.data = what === 'grant' ? null : saved
    for (const m of [refugeeAssignMut, refugeeUpdateMut, refugeeRemoveMut]) m.failWith('Not possible now')
    const { user, container } = open()
    if (what === 'remove') {
      await user.click(screen.getByRole('button', { name: /Remove Status/ }))
      const dialog = screen.getByRole('alertdialog', { name: 'Remove refugee status for Achol?' })
      await user.click(within(dialog).getByRole('button', { name: /Remove Status/ }))
    } else {
      if (what === 'update') await user.click(screen.getByRole('button', { name: /Edit/ }))
      else {
        await pickOptionFor(user, 'Country', 'South Sudan')
        await user.type(screen.getByPlaceholderText('Refugee document/registration number'), 'R1')
        await user.type(screen.getByPlaceholderText('e.g. UNHCR verified'), 'ok')
      }
      fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(['x'], 'd.pdf')] } })
      await user.click(screen.getByRole('button', { name: what === 'update' ? /Save Changes/ : /Grant Status/ }))
    }
    expect(screen.getByText(title)).toBeInTheDocument()
    expect(screen.getByText('Not possible now')).toBeInTheDocument()
    expect(pushMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})

describe('StudentSponsorModal', () => {
  it('validates unassigned save, disables save when unchanged, and updates existing sponsor category', async () => {
    const { user, rerender } = renderUi(
      <StudentSponsorModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" studentName="Kato" />,
    )

    await user.click(screen.getByRole('button', { name: /Assign Sponsor/ }))
    expect(screen.getByText('Please select a sponsor category.')).toBeInTheDocument()

    await pickOptionFor(user, 'Sponsor Category', 'Government')
    await user.click(screen.getByRole('button', { name: /Assign Sponsor/ }))
    expect(sponsorAssignMut.mutate).toHaveBeenCalledWith({ studentGuid: 's1', sponsorCategoryGuid: 'sp1' }, expect.any(Object))
    expect(screen.getByText('Sponsor Category Assigned!')).toBeInTheDocument()

    sponsorDetailState.data = { sponsorCategoryGuid: 'sp1', sponsorCategory: 'Government' }
    rerender(<StudentSponsorModal isOpen={false} onClose={vi.fn()} showToast={vi.fn()} studentGuid="s2" studentName="Grace" />)
    rerender(<StudentSponsorModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s2" studentName="Grace" />)
    expect(screen.getByRole('button', { name: /Update Sponsor/ })).toBeDisabled()
    await pickOptionFor(user, 'Change To', 'NGO')
    const updBtn = screen.getByRole('button', { name: /Update Sponsor/ })
    expect(updBtn).toBeEnabled()
    await user.click(updBtn)
    expect(screen.getByText('Sponsor Category Updated!')).toBeInTheDocument()
  })

  it('locks the form on an access error, and offers Retry instead of "Unassigned" on any other load error', async () => {
    sponsorDetailState.error = new AuthError('unauthorized', 'Not allowed for this campus')
    const { user, rerender } = renderUi(
      <StudentSponsorModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" />,
    )
    expect(screen.getByText('Not allowed for this campus')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Assign Sponsor/ })).not.toBeInTheDocument()

    sponsorDetailState.error = new Error('Timeout')
    rerender(<StudentSponsorModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this student's sponsorTimeout")
    expect(screen.queryByDisplayValue('Unassigned')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Assign Sponsor/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(sponsorDetailState.refetch).toHaveBeenCalledTimes(1)

    sponsorDetailState.error = null
    rerender(<StudentSponsorModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" />)
    expect(screen.getByDisplayValue('Unassigned')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Assign Sponsor/ })).toBeInTheDocument()
  })

  it('shows the server’s message when the save is refused, and asks before a changed category is lost', async () => {
    sponsorAssignMut.failWith('Category is inactive')
    const onClose = vi.fn()
    const { user } = renderUi(<StudentSponsorModal isOpen onClose={onClose} showToast={vi.fn()} studentGuid="s1" />)
    await pickOptionFor(user, 'Sponsor Category', 'NGO')
    await user.click(screen.getByRole('button', { name: /Assign Sponsor/ }))
    expect(screen.getByText("Couldn't Save Sponsor Category")).toBeInTheDocument()
    expect(screen.getByText('Category is inactive')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try Again' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Discard & close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
