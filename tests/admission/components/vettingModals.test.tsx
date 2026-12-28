// Vetting Desk: part 2 "The forms and pop-ups" — Reject and Revert rejection
// (docs/admission-unit-tests/2-admission-flow/VETTING_DESK_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { fakeMutation, pickOption, renderUi } from '../../helpers/ui'

const revert = fakeMutation<string>()
vi.mock('@/hooks/admission/useVetting', () => ({ useRevertApplicationRejection: () => revert }))

import { RejectModal } from '@/components/modals/admission/RejectModal'
import { RevertRejectionModal } from '@/components/modals/admission/RevertRejectionModal'

const common = { showToast: vi.fn() }

describe('Reject pop-up (RejectModal)', () => {
  let vet: ReturnType<typeof fakeMutation>
  let onClose: ReturnType<typeof vi.fn<() => void>>
  beforeEach(() => {
    vet = fakeMutation()
    onClose = vi.fn<() => void>()
  })
  const open = () => renderUi(<RejectModal {...common} isOpen onClose={onClose} applicationGuid="app1" vetApplication={vet} />)

  it('renders nothing when closed', () => {
    const { container } = renderUi(<RejectModal {...common} isOpen={false} onClose={onClose} applicationGuid="app1" vetApplication={vet} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('asks for a reason and remarks when nothing is filled in', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Confirm Rejection/ }))
    expect(screen.getByText('Please select a Rejection Reason')).toBeInTheDocument()
    expect(screen.getByText('Detailed Remarks are required')).toBeInTheDocument()
    expect(vet.mutate).not.toHaveBeenCalled()
  })

  it('clears a field’s message once it is fixed', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Confirm Rejection/ }))
    await pickOption(user, /Select reason/, 'Incomplete documentation')
    expect(screen.queryByText('Please select a Rejection Reason')).not.toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/detailed remarks/i), 'x')
    expect(screen.queryByText('Detailed Remarks are required')).not.toBeInTheDocument()
  })

  it('shows a live remarks count that shrinks by the reason’s length', async () => {
    const { user } = open()
    expect(screen.getByText('(0/500)')).toBeInTheDocument()
    await pickOption(user, /Select reason/, 'Other')
    expect(screen.getByText(`(0/${500 - 'Other — '.length})`)).toBeInTheDocument()
  })

  it('rejects with the reason and remarks joined, then shows "Application Rejected"', async () => {
    const { user } = open()
    await pickOption(user, /Select reason/, 'Incomplete documentation')
    await user.type(screen.getByPlaceholderText(/detailed remarks/i), '  Transcript missing  ')
    await user.click(screen.getByRole('button', { name: /Confirm Rejection/ }))
    expect(vet.mutate).toHaveBeenCalledWith(
      { applicationGuid: 'app1', input: { action: 3, justificationReg: 'Incomplete documentation — Transcript missing' } },
      expect.any(Object),
    )
    expect(screen.getByText('Application Rejected')).toBeInTheDocument()
    expect(screen.getByText('The applicant has been notified of the outcome.')).toBeInTheDocument()
  })

  it('shows "Couldn\'t Reject Application" with the server message on failure', async () => {
    vet.failWith('Application already vetted')
    const { user } = open()
    await pickOption(user, /Select reason/, 'Other')
    await user.type(screen.getByPlaceholderText(/detailed remarks/i), 'x')
    await user.click(screen.getByRole('button', { name: /Confirm Rejection/ }))
    expect(screen.getByText("Couldn't Reject Application")).toBeInTheDocument()
    expect(screen.getByText('Application already vetted')).toBeInTheDocument()
  })

  it('shows "Rejecting…" and can\'t be clicked again while saving', () => {
    vet.isPending = true
    open()
    expect(screen.getByRole('button', { name: /Rejecting…/ })).toBeDisabled()
  })

  it('closes on Cancel or ✕ without saving', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(vet.mutate).not.toHaveBeenCalled()
  })

  it('stops the remarks at the maximum left after the reason', async () => {
    const { user } = open()
    await pickOption(user, /Select reason/, 'Other')
    const box = screen.getByPlaceholderText(/detailed remarks/i)
    await user.click(box)
    await user.paste('r'.repeat(520))
    expect(box).toHaveValue('r'.repeat(500 - 'Other — '.length))
  })

  it('clears the form when closed with Cancel', async () => {
    const { user, rerender } = open()
    await pickOption(user, /Select reason/, 'Other')
    await user.type(screen.getByPlaceholderText(/detailed remarks/i), 'half written')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard & close' }))
    rerender(<RejectModal {...common} isOpen onClose={onClose} applicationGuid="app1" vetApplication={vet} />)
    expect(screen.getByPlaceholderText(/detailed remarks/i)).toHaveValue('')
    expect(screen.getByText('(0/500)')).toBeInTheDocument()
  })

  it('stays open when the background is clicked', async () => {
    const { user } = open()
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('Revert rejection pop-up (RevertRejectionModal)', () => {
  const rejection = {
    applicationGuid: 'app9', appRefNo: 'APP-2025-0031', studentName: 'Namuli Esther', phone: null, emailId: null,
    programGuid: 'p1', programName: 'BSc CS', type: 'Direct', submittedDate: null, rejectedDate: null,
    rejectionReason: 'O-Level certificate is unreadable.',
  }
  let onClose: ReturnType<typeof vi.fn<() => void>>
  beforeEach(() => {
    onClose = vi.fn<() => void>()
    revert.mutate.mockClear()
    revert.isPending = false
    revert.succeedWith(true)
  })
  const open = () => renderUi(<RevertRejectionModal {...common} isOpen onClose={onClose} rejection={rejection} />)

  it('shows the applicant and the current rejection reason', () => {
    open()
    expect(screen.getByText('Namuli Esther')).toBeInTheDocument()
    expect(screen.getByText('(APP-2025-0031)')).toBeInTheDocument()
    expect(screen.getByText('O-Level certificate is unreadable.')).toBeInTheDocument()
  })

  it('shows — when there is no reason', () => {
    renderUi(<RevertRejectionModal {...common} isOpen onClose={onClose} rejection={{ ...rejection, rejectionReason: 'null' }} />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('reverts and shows "Rejection Reverted"', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Revert to Queue/ }))
    expect(revert.mutate).toHaveBeenCalledWith('app9', expect.any(Object))
    expect(screen.getByText('Rejection Reverted')).toBeInTheDocument()
    expect(screen.getByText("Namuli Esther's application is back in the Vetting Queue.")).toBeInTheDocument()
  })

  it('shows "Couldn\'t Revert Rejection" on failure', async () => {
    revert.failWith('Only rejected applications can be reverted.')
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Revert to Queue/ }))
    expect(screen.getByText("Couldn't Revert Rejection")).toBeInTheDocument()
    expect(screen.getByText('Only rejected applications can be reverted.')).toBeInTheDocument()
  })

  it('shows "Reverting…" and can\'t be clicked again while saving', () => {
    revert.isPending = true
    open()
    expect(screen.getByRole('button', { name: /Reverting…/ })).toBeDisabled()
  })

  it('closes on Cancel without reverting', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(revert.mutate).not.toHaveBeenCalled()
  })
})
