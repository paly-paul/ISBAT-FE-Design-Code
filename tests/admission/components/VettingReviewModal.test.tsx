// Vetting Desk: part 2 — Review pop-up
// (docs/admission-unit-tests/2-admission-flow/VETTING_DESK_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { fakeMutation, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const detailQuery: { data: unknown; isLoading: boolean; isError: boolean; error: unknown } = { data: undefined, isLoading: false, isError: false, error: null }
const wait = fakeMutation()
vi.mock('@/hooks/admission/useVetting', () => ({
  useVettingApplicationDetail: () => detailQuery,
  useWaitApplication: () => wait,
}))
const intake: { isSuccess: boolean; data: unknown } = { isSuccess: true, data: { intakeGuid: 'in1', intakeCode: '20261', description: 'Jan 2026' } }
vi.mock('@/components/modals/shared/DocumentPreviewModal', () => ({
  DocumentPreviewModal: (p: { isOpen: boolean; url: string | null }) => (p.isOpen ? <div role="dialog" aria-label="Preview">preview {p.url}</div> : null),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({ useCurrentAdmissionIntake: () => intake }))

import { VettingReviewModal } from '@/components/modals/admission/VettingReviewModal'

const detail = {
  applicationGuid: 'app1', appRefNo: 'APP20261/9', firstName: 'Okello', lastName: 'Joseph', intakeGuid: 'in1', intakeCode: '20261',
  intakeName: '20261 — Jan 2026', intake: null, admissionType: 'Direct', programName: 'BBA', campusName: 'Kampala',
  submittedDate: '2026-11-20T00:00:00', dob: null, gender: 0, nationality: 'Ugandan', countryName: 'Uganda', nationalId: null,
  phone: '256705998010', emailId: 'okello@x.com', feePaid: true, documents: [], qualifications: [],
}

function open(props: Record<string, unknown> = {}) {
  const vet = fakeMutation()
  const onClose = vi.fn()
  const onReject = vi.fn()
  const r = renderUi(<VettingReviewModal isOpen onClose={onClose} showToast={vi.fn()} applicationGuid="app1" vetApplication={vet} onReject={onReject} {...props} />)
  return { ...r, vet, onClose, onReject }
}

beforeEach(() => {
  Object.assign(detailQuery, { data: detail, isLoading: false, isError: false, error: null })
  Object.assign(intake, { isSuccess: true, data: { intakeGuid: 'in1', intakeCode: '20261', description: 'Jan 2026' } })
  wait.mutate.mockClear(); wait.isPending = false; wait.succeedWith(true)
})

describe('Review pop-up (VettingReviewModal)', () => {
  it('shows the applicant’s details', () => {
    open()
    expect(screen.getAllByText('APP20261/9').length).toBeGreaterThan(0)
    expect(screen.getAllByText('BBA').length).toBeGreaterThan(0)
  })

  it('shows "Couldn\'t Load Application" when loading fails', () => {
    Object.assign(detailQuery, { data: undefined, isError: true, error: new AuthError('not_found', 'Application not found.') })
    open()
    expect(screen.getByText("Couldn't Load Application")).toBeInTheDocument()
    expect(screen.getByText('Application not found.')).toBeInTheDocument()
  })

  it('approves and shows "Application Approved!"', async () => {
    const { user, vet } = open()
    await user.click(screen.getByRole('button', { name: /^Approve$/ }))
    expect(vet.mutate).toHaveBeenCalledWith({ applicationGuid: 'app1', input: { action: 2, justificationReg: null } }, expect.any(Object))
    expect(screen.getByText('Application Approved!')).toBeInTheDocument()
    expect(screen.getByText("Okello Joseph's application has been approved.")).toBeInTheDocument()
  })

  it('puts on hold with the trimmed remarks and shows "Application On Hold"', async () => {
    const { user } = open()
    await user.type(screen.getByPlaceholderText(/Awaiting original transcript/), '  Awaiting O-Level original  ')
    await user.click(screen.getByRole('button', { name: /Wait for Original Documents/ }))
    expect(wait.mutate).toHaveBeenCalledWith({ applicationGuid: 'app1', remarks: 'Awaiting O-Level original' }, expect.any(Object))
    expect(screen.getByText('Application On Hold')).toBeInTheDocument()
    expect(screen.getByText('Okello Joseph is now waiting on original documents.')).toBeInTheDocument()
  })

  it('sends no remarks when the hold box is empty', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Wait for Original Documents/ }))
    expect(wait.mutate).toHaveBeenCalledWith({ applicationGuid: 'app1', remarks: null }, expect.any(Object))
  })

  it('shows "Action Failed" with the server message', async () => {
    const { user, vet } = open()
    vet.failWith('Application already vetted')
    await user.click(screen.getByRole('button', { name: /^Approve$/ }))
    expect(screen.getByText('Action Failed')).toBeInTheDocument()
    expect(screen.getByText('Application already vetted')).toBeInTheDocument()
  })

  it('blocks Approve for an application from another intake, and says why', () => {
    Object.assign(detailQuery, { data: { ...detail, intakeGuid: 'old', intakeName: '20252 — Sep 2025' } })
    open()
    expect(screen.getByRole('button', { name: /^Approve$/ })).toBeDisabled()
    expect(screen.getByText(/This application is for 20252 — Sep 2025; the current admission intake is 20261 — Jan 2026\. You can still reject it or place it on hold\./)).toBeInTheDocument()
  })

  it('blocks Approve when no admission intake is set', () => {
    Object.assign(intake, { isSuccess: true, data: null })
    open()
    expect(screen.getByRole('button', { name: /^Approve$/ })).toBeDisabled()
    expect(screen.getByText(/No current admission intake is configured\./)).toBeInTheDocument()
  })

  it('leaves Approve on while the intake is still loading', () => {
    Object.assign(intake, { isSuccess: false, data: undefined })
    open()
    expect(screen.getByRole('button', { name: /^Approve$/ })).toBeEnabled()
  })

  it('opens the Reject pop-up from "Reject Application"', async () => {
    const { user, onReject } = open()
    await user.click(screen.getByRole('button', { name: /Reject Application/ }))
    expect(onReject).toHaveBeenCalled()
  })

  it('offers only Approve and Reject when opened from the Waiting List', () => {
    open({ allowWait: false })
    expect(screen.queryByRole('button', { name: /Wait for Original Documents/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Approve$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Reject Application/ })).toBeInTheDocument()
  })

  it('shows only the buttons the user is allowed', () => {
    open({ canApprove: false, canHold: false })
    expect(screen.queryByRole('button', { name: /^Approve$/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Wait for Original Documents/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Reject Application/ })).toBeInTheDocument()
  })

  it('is view-only with no permissions', () => {
    open({ canApprove: false, canReject: false, canHold: false })
    expect(screen.getByText("View only. You don't have permission to approve, reject or hold applications.")).toBeInTheDocument()
  })

  it('shows the Rejections note when opened from Rejections', () => {
    const note = 'View only. This application has been rejected — revert the rejection to vet it again.'
    open({ canApprove: false, canReject: false, canHold: false, viewOnlyNote: note })
    expect(screen.getByText(note)).toBeInTheDocument()
  })

  it('shows "Approving…" and can\'t be clicked again while saving', () => {
    const vet = fakeMutation()
    vet.isPending = true
    renderUi(<VettingReviewModal isOpen onClose={vi.fn()} showToast={vi.fn()} applicationGuid="app1" vetApplication={vet} onReject={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Approving…/ })).toBeDisabled()
  })

  it('stays open on a background click', async () => {
    const { user, onClose } = open()
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('opens an uploaded document in the preview, and lists a missing one without a View button', async () => {
    Object.assign(detailQuery, { data: { ...detail, documents: [
      { documentType: 'PASSPORT_PHOTO', uploaded: true, url: 'https://files/photo.jpg' },
      { documentType: 'TRANSCRIPT', uploaded: false, url: null },
    ] } })
    const { user } = open()
    const views = screen.getAllByRole('button', { name: /^View / })
    expect(views).toHaveLength(1)
    expect(screen.getByText('Missing')).toBeInTheDocument()
    await user.click(views[0])
    expect(screen.getByRole('dialog', { name: 'Preview' })).toHaveTextContent('preview https://files/photo.jpg')
  })

  it('falls back to "Failed to load application details." when the error has no message', () => {
    Object.assign(detailQuery, { data: undefined, isError: true, error: new Error('x') })
    open()
    expect(screen.getByText('Failed to load application details.')).toBeInTheDocument()
  })

  it('counts hold remarks without the spaces at the ends, and stops at 500', async () => {
    const { user } = open()
    const box = screen.getByPlaceholderText('e.g. Awaiting original transcript from the applicant')
    await user.type(box, '  abc  ')
    expect(screen.getByText('(optional · 3/500)')).toBeInTheDocument()
    await user.clear(box)
    await user.click(box)
    await user.paste('h'.repeat(520))
    expect(box).toHaveValue('h'.repeat(500))
  })

  it('shows "Saving…" on the hold button while it saves', () => {
    wait.isPending = true
    open()
    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
  })
})
