// Enquiry List: part 2 — Enquiry Details pop-up
// (docs/admission-unit-tests/1-enquiry/ENQUIRY_LIST_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const enquiryQuery: { data: unknown; isLoading: boolean; isError: boolean; error: unknown } = { data: undefined, isLoading: false, isError: false, error: null }
vi.mock('@/hooks/admission/useEnquiries', () => ({
  useEnquiry: () => enquiryQuery,
  useEnquiryGenders: () => ({ data: [{ value: 0, name: 'Male' }, { value: 1, name: 'Female' }, { value: 2, name: 'Other' }] }),
}))
vi.mock('@/hooks/employee/useEmployees', () => ({
  useEmployeeDropdown: () => ({ data: [{ employeeGuid: 'adv1', displayName: 'Okello Joseph' }], isLoading: false }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [{ programGuid: 'p1', programName: 'BSc Computer Science', programCode: 'BCS' }], isLoading: false }),
}))
vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Kampala' }, { campusGuid: 'c2', campusName: 'Mbarara' }] }),
}))

import { EnquiryAssignModal } from '@/components/modals/admission/EnquiryAssignModal'

const enquiry = {
  enquiryGuid: 'g1', enquiryCode: 'EQ20261/12', studentName: 'Kamya Brian', mobile: '772456789', mobileDialCode: '+256',
  email: 'kamya@x.com', enquiryDate: '2026-12-01T00:00:00', enquirySourceName: 'Walk-in', sourceName: null, isbatSourceName: null,
  intakeCode: '20261', intakeName: 'Jan 2026', campusGuid: 'c1', enquiryStatusName: 'Pending', remarks: null,
  advisorGuid: null, advisorName: null, programGuid: null, programName: null, programCode: null, gender: null,
}

function open(props: Partial<{ canAssign: boolean }> = {}) {
  const update = fakeMutation()
  const onClose = vi.fn()
  const r = renderUi(<EnquiryAssignModal isOpen onClose={onClose} showToast={vi.fn()} enquiryGuid="g1" updateEnquiry={update} {...props} />)
  return { ...r, update, onClose }
}

beforeEach(() => {
  Object.assign(enquiryQuery, { data: enquiry, isLoading: false, isError: false, error: null })
})

describe('Enquiry Details pop-up (EnquiryAssignModal)', () => {
  it('shows the title with the enquiry code and the read-only details', () => {
    open()
    expect(screen.getByText(/Enquiry Details — EQ20261\/12/)).toBeInTheDocument()
    expect(screen.getByText('Kamya Brian')).toBeInTheDocument()
    expect(screen.getByText('+256 772456789')).toBeInTheDocument()
    expect(screen.getByText('2026-12-01')).toBeInTheDocument()
    expect(screen.getByText('Walk-in')).toBeInTheDocument()
    expect(screen.getByText('20261 — Jan 2026')).toBeInTheDocument()
  })

  it('shows a loading message while the enquiry loads', () => {
    Object.assign(enquiryQuery, { data: undefined, isLoading: true })
    open()
    expect(screen.getByText('Loading enquiry details…')).toBeInTheDocument()
  })

  it('shows "Couldn\'t Load Enquiry" when loading fails', () => {
    Object.assign(enquiryQuery, { data: undefined, isError: true, error: new AuthError('not_found', 'Enquiry not found.') })
    open()
    expect(screen.getByText("Couldn't Load Enquiry")).toBeInTheDocument()
    expect(screen.getByText('Enquiry not found.')).toBeInTheDocument()
  })

  it('asks for a gender when the enquiry has none', async () => {
    const { user, update } = open()
    await user.click(screen.getByRole('button', { name: /Save Assignment/ }))
    expect(screen.getByText('Gender is required.')).toBeInTheDocument()
    expect(update.mutate).not.toHaveBeenCalled()
  })

  it('asks for a campus when it is cleared', async () => {
    const { user } = open()
    // The editable Campus (in "Assign") comes after the read-only one.
    const campusField = screen.getAllByText('Campus', { selector: '.lbl' }).at(-1)!.closest('.fg') as HTMLElement
    await user.click(within(campusField).getByLabelText('Clear selection'))
    await user.click(screen.getByRole('button', { name: /Save Assignment/ }))
    expect(screen.getByText('Please select a Campus')).toBeInTheDocument()
  })

  it('saves the advisor, programme, campus and gender, then shows "Enquiry Updated!"', async () => {
    const { user, update } = open()
    await pickOptionFor(user, 'Advisor', 'Okello Joseph')
    await pickOptionFor(user, 'Programme', 'BSc Computer Science (BCS)')
    await pickOptionFor(user, 'Gender', 'Female')
    await user.click(screen.getByRole('button', { name: /Save Assignment/ }))
    expect(update.mutate).toHaveBeenCalledWith({ guid: 'g1', input: { advisorGuid: 'adv1', programGuid: 'p1', campusGuid: 'c1', gender: 1 } }, expect.any(Object))
    expect(screen.getByText('Enquiry Updated!')).toBeInTheDocument()
  })

  it('explains a missing permission', async () => {
    Object.assign(enquiryQuery, { data: { ...enquiry, gender: 0 } })
    const { user, update } = open()
    update.mutate.mockImplementation((_v, o) => o?.onError?.(new AuthError('forbidden')))
    await user.click(screen.getByRole('button', { name: /Save Assignment/ }))
    expect(screen.getByText("Couldn't Update Enquiry")).toBeInTheDocument()
    expect(screen.getByText('You do not have permission to assign enquiries.')).toBeInTheDocument()
  })

  it('puts an advisor error from the server under Advisor', async () => {
    Object.assign(enquiryQuery, { data: { ...enquiry, gender: 0 } })
    const { user, update } = open()
    update.mutate.mockImplementation((_v, o) => o?.onError?.(new AuthError('not_found', 'Advisor not found.')))
    await user.click(screen.getByRole('button', { name: /Save Assignment/ }))
    expect(screen.getByText('Advisor not found.')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't Update Enquiry")).not.toBeInTheDocument()
  })

  it('shows any other server error in the failure pop-up', async () => {
    Object.assign(enquiryQuery, { data: { ...enquiry, gender: 0 } })
    const { user, update } = open()
    update.failWith('Enquiry is closed')
    await user.click(screen.getByRole('button', { name: /Save Assignment/ }))
    expect(screen.getByText('Enquiry is closed')).toBeInTheDocument()
  })

  it('is view-only without the assign permission', () => {
    open({ canAssign: false })
    expect(screen.queryByRole('button', { name: /Save Assignment/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(screen.getByText(/View only/)).toBeInTheDocument()
    expect(document.querySelector('fieldset')).toBeDisabled()
  })

  it('shows "Saving…" and can\'t be clicked again while saving', () => {
    const update = fakeMutation()
    update.isPending = true
    renderUi(<EnquiryAssignModal isOpen onClose={vi.fn()} showToast={vi.fn()} enquiryGuid="g1" updateEnquiry={update} />)
    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
  })

  it('closes on Cancel and stays open on a background click', async () => {
    const { user, onClose, update } = open()
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(update.mutate).not.toHaveBeenCalled()
  })
})
