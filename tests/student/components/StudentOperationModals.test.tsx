// Student Operation Modals:
// StudentLearningModeModal, StudentRefugeeModal, StudentSponsorModal.
import { fireEvent, screen } from '@testing-library/react'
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
  Object.assign(refugeeDetailState, { data: null, isLoading: false })
  refugeeAssignMut.succeedWith({ studentGuid: 's1' })
  refugeeUpdateMut.succeedWith({ studentGuid: 's1' })
  refugeeRemoveMut.succeedWith(undefined)
  Object.assign(sponsorDetailState, { data: null, isLoading: false, error: null })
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
    await user.click(screen.getByRole('button', { name: /Remove Status/ }))
    expect(refugeeRemoveMut.mutate).toHaveBeenCalledWith('s1', expect.any(Object))
    expect(pushMock).toHaveBeenCalledWith('/student/fee-structure-transfer?studentGuid=s1&notice=refugee-removed')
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

  it('locks form on unauthorized/forbidden error and falls back to Unassigned on server errors', () => {
    sponsorDetailState.error = new AuthError('unauthorized', 'Not allowed for this campus')
    const { rerender } = renderUi(
      <StudentSponsorModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" />,
    )
    expect(screen.getByText('Not allowed for this campus')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Assign Sponsor/ })).not.toBeInTheDocument()

    sponsorDetailState.error = new Error('Timeout')
    rerender(<StudentSponsorModal isOpen onClose={vi.fn()} showToast={vi.fn()} studentGuid="s1" />)
    expect(screen.getByRole('button', { name: /Assign Sponsor/ })).toBeInTheDocument()
  })
})
