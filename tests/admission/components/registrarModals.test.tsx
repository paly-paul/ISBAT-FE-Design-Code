// Registrar's Desk: part 2 — Complete Registration, Letters and the
// registration success pop-up
// (docs/admission-unit-tests/2-admission-flow/REGISTRARS_DESK_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { fakeMutation, pickOption, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const detailQuery: { data: unknown; isLoading: boolean; isError: boolean; error: unknown } = { data: undefined, isLoading: false, isError: false, error: null }
const register = fakeMutation()
const sendAcceptance = fakeMutation()
const sendProvisional = fakeMutation()
const sendAdmission = fakeMutation()
vi.mock('@/hooks/admission/useRegistrarDesk', () => ({
  useRegistrationDetail: () => detailQuery,
  useRegisterStudent: () => register,
  useSendAcceptanceLetter: () => sendAcceptance,
  useSendProvisionalLetter: () => sendProvisional,
  useSendAdmissionLetter: () => sendAdmission,
}))
const openPdf = vi.fn()
vi.mock('@/lib/openPdf', () => ({ openPdfInNewTab: (...a: unknown[]) => openPdf(...a) }))
let dashboardPerm: { get: boolean } | null = { get: true }
vi.mock('@/hooks/users/usePagePermissions', () => ({ useMenuPagePermissions: () => dashboardPerm }))

import { CompleteRegistrationModal } from '@/components/modals/admission/CompleteRegistrationModal'
import { OnboardModal } from '@/components/modals/admission/OnboardModal'
import { RegistrarLetters } from '@/components/modals/admission/RegistrarLetters'

const detail = {
  applicationGuid: 'app1', appRefNo: 'APP20261/5', studentName: 'Nambi Doreen', firstName: 'Nambi', lastName: 'Doreen',
  programName: 'Diploma in Nursing', campusName: 'Kampala', intakeCode: '20261', photoUrl: null, submitted: '2026-11-01T00:00:00',
  semesterName: 'Y1S1', batchName: 'DNU-20261-D', dob: null, gender: 'Female', nationality: 'Ugandan', nationalId: null,
  phone: '256700334455', emailId: 'nambi@x.com', refugee: false, refugeeId: null,
  admissionTypes: [{ intType: 1, registrationType: 'Regular' }, { intType: 2, registrationType: 'Lateral Entry' }],
  admissionFee: 250, regFee: 250, feeLines: [], regPaymentTypeName: 'Cash', regReceiptBookCode: 'RB-1', regReceiptNo: '7',
  regPaymentAmount: 250, regPaymentDate: null, provisionalLetterIssued: true, registrationFeeConfirmed: true, academicDocumentsVerified: false,
}

beforeEach(() => {
  Object.assign(detailQuery, { data: detail, isLoading: false, isError: false, error: null })
  for (const m of [register, sendAcceptance, sendProvisional, sendAdmission]) { m.mutate.mockClear(); m.isPending = false; m.succeedWith(undefined) }
  openPdf.mockReset()
  dashboardPerm = { get: true }
})

describe('Complete Registration pop-up (CompleteRegistrationModal)', () => {
  function open(canPrintLetter = false) {
    const onClose = vi.fn()
    const onRegistered = vi.fn()
    const r = renderUi(<CompleteRegistrationModal isOpen onClose={onClose} showToast={vi.fn()} applicationGuid="app1" canPrintLetter={canPrintLetter} onRegistered={onRegistered} />)
    return { ...r, onClose, onRegistered }
  }

  it('shows the applicant, the fees and the review summary', () => {
    open()
    expect(screen.getAllByText('Nambi Doreen').length).toBeGreaterThan(0)
    expect(screen.getByText('Registration Fee')).toBeInTheDocument()
    expect(screen.getByText('Admission Fee')).toBeInTheDocument()
    expect(screen.getByText('Reg. fee confirmed')).toBeInTheDocument()
    expect(screen.getByText('Provisional letter issued')).toBeInTheDocument()
    expect(screen.getByText('Documents pending')).toBeInTheDocument()
  })

  it('shows the warning versions of the checks when they are not met', () => {
    Object.assign(detailQuery, { data: { ...detail, registrationFeeConfirmed: false, provisionalLetterIssued: false, academicDocumentsVerified: true } })
    open()
    expect(screen.getByText('Reg. fee not confirmed')).toBeInTheDocument()
    expect(screen.getByText('Letter not issued')).toBeInTheDocument()
    expect(screen.getByText('Documents verified')).toBeInTheDocument()
  })

  it('shows "Couldn\'t Load Registration Detail" when loading fails', () => {
    Object.assign(detailQuery, { data: undefined, isError: true, error: new AuthError('not_found', 'Application not found.') })
    open()
    expect(screen.getByText("Couldn't Load Registration Detail")).toBeInTheDocument()
    expect(screen.getByText('Application not found.')).toBeInTheDocument()
  })

  it('asks for a registration type', async () => {
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Complete Registration & Onboard Student/ }))
    expect(screen.getByText('Please select a Registration Type')).toBeInTheDocument()
    expect(register.mutate).not.toHaveBeenCalled()
  })

  it('asks for the Refugee ID for a refugee applicant', async () => {
    Object.assign(detailQuery, { data: { ...detail, refugee: true, refugeeId: null } })
    const { user } = open()
    await pickOption(user, /Select Registration Type/, 'Regular')
    await user.click(screen.getByRole('button', { name: /Complete Registration & Onboard Student/ }))
    expect(screen.getByText('Please enter the Refugee ID')).toBeInTheDocument()
  })

  it('registers and hands the result on', async () => {
    register.succeedWith({ studentNumber: 'S100', applicationGuid: 'app1' })
    const { user, onRegistered } = open()
    await pickOption(user, /Select Registration Type/, 'Lateral Entry')
    await user.click(screen.getByRole('button', { name: /Complete Registration & Onboard Student/ }))
    expect(register.mutate).toHaveBeenCalledWith({ applicationGuid: 'app1', input: { registrationTypeId: 2, isRefugee: false, refugeeId: null, aptech: false } }, expect.any(Object))
    expect(onRegistered).toHaveBeenCalledWith({ studentNumber: 'S100', applicationGuid: 'app1' }, { registrationTypeId: 2, documentsVerified: false })
  })

  it('shows "Couldn\'t Register Student" with the server message', async () => {
    register.failWith('Registration fee not confirmed.')
    const { user } = open()
    await pickOption(user, /Select Registration Type/, 'Regular')
    await user.click(screen.getByRole('button', { name: /Complete Registration & Onboard Student/ }))
    expect(screen.getByText("Couldn't Register Student")).toBeInTheDocument()
    expect(screen.getByText('Registration fee not confirmed.')).toBeInTheDocument()
  })

  it('shows "Registering…" and can\'t be clicked again while saving', () => {
    register.isPending = true
    open()
    expect(screen.getByRole('button', { name: /Registering…/ })).toBeDisabled()
  })

  it('offers the acceptance letter only with print permission', () => {
    open(true)
    expect(screen.getByText('Acceptance Letter')).toBeInTheDocument()
  })

  it('shows the fees with thousands separators, and "—" for a missing one', () => {
    Object.assign(detailQuery, { data: { ...detail, regFee: 250000, admissionFee: null } })
    open()
    expect(screen.getAllByText('250,000').length).toBeGreaterThan(0)
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
  })

  it('falls back to "Failed to load registration details." when the error has no message', () => {
    Object.assign(detailQuery, { data: undefined, isError: true, error: new Error('boom') })
    open()
    expect(screen.getByText('Failed to load registration details.')).toBeInTheDocument()
  })

  it('removes a field’s message once it is fixed', async () => {
    Object.assign(detailQuery, { data: { ...detail, refugee: true, refugeeId: null } })
    const { user } = open()
    await user.click(screen.getByRole('button', { name: /Complete Registration & Onboard Student/ }))
    expect(screen.getByText('Please select a Registration Type')).toBeInTheDocument()
    expect(screen.getByText('Please enter the Refugee ID')).toBeInTheDocument()
    await pickOption(user, /Select Registration Type/, 'Regular')
    await user.type(screen.getByPlaceholderText('Refugee ID number'), 'R-1')
    expect(screen.queryByText('Please select a Registration Type')).not.toBeInTheDocument()
    expect(screen.queryByText('Please enter the Refugee ID')).not.toBeInTheDocument()
  })

  it('stays open on a background click', async () => {
    const { user, onClose } = open()
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on Cancel without saving', async () => {
    const { user, onClose } = open()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(register.mutate).not.toHaveBeenCalled()
  })
})

describe('Letters (RegistrarLetters)', () => {
  const open = (letters: ('acceptance' | 'provisional' | 'admission')[]) =>
    renderUi(<RegistrarLetters applicationGuid="app1" letters={letters} entryType={2} studentNumber="S100" />)

  it('opens the letter PDF on Print / Preview', async () => {
    openPdf.mockResolvedValue(undefined)
    const { user } = open(['provisional'])
    await user.click(screen.getByRole('button', { name: /Print \/ Preview/ }))
    expect(openPdf).toHaveBeenCalledWith(expect.any(Function), 'ProvisionalLetter_app1.pdf')
  })

  it('shows "Loading…" on the button while the letter loads', async () => {
    let finish = () => {}
    openPdf.mockReturnValue(new Promise<void>(r => { finish = r }))
    const { user } = open(['provisional'])
    await user.click(screen.getByRole('button', { name: /Print \/ Preview/ }))
    expect(screen.getByRole('button', { name: /Loading…/ })).toBeInTheDocument()
    await act(async () => { finish() })
    expect(screen.getByRole('button', { name: /Print \/ Preview/ })).toBeInTheDocument()
  })

  it('shows "Couldn\'t Load …" when the letter can\'t be loaded', async () => {
    openPdf.mockRejectedValue(new Error('Not registered'))
    const { user } = open(['admission'])
    await user.click(screen.getByRole('button', { name: /Print \/ Preview/ }))
    expect(screen.getByText("Couldn't Load Admission Letter")).toBeInTheDocument()
  })

  it('emails a letter and shows "… Queued"', async () => {
    const { user } = open(['provisional'])
    await user.click(screen.getByRole('button', { name: /Email/ }))
    expect(sendProvisional.mutate).toHaveBeenCalledWith({ applicationGuid: 'app1', entryType: 2 }, expect.any(Object))
    expect(screen.getByText('Provisional Letter Queued')).toBeInTheDocument()
    expect(screen.getByText('Provisional Letter mail has been queued. It is usually delivered within a few moments.')).toBeInTheDocument()
  })

  it('asks before sending the same letter again', async () => {
    const { user } = open(['provisional'])
    await user.click(screen.getByRole('button', { name: /Email/ }))
    await user.click(screen.getByRole('button', { name: /Continue/ }))
    await user.click(screen.getByRole('button', { name: /Email/ }))
    expect(screen.getByText('Send Provisional Letter Again?')).toBeInTheDocument()
    expect(sendProvisional.mutate).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: /Send Again/ }))
    expect(sendProvisional.mutate).toHaveBeenCalledTimes(2)
  })

  it('shows "Couldn\'t Send …" when sending fails', async () => {
    sendAdmission.failWith('Mail server down')
    const { user } = open(['admission'])
    await user.click(screen.getByRole('button', { name: /Email/ }))
    expect(screen.getByText("Couldn't Send Admission Letter")).toBeInTheDocument()
    expect(screen.getByText('Mail server down')).toBeInTheDocument()
  })
})

describe('Registration success pop-up (OnboardModal)', () => {
  const result = { studentGuid: 's1', registrationNumber: 'REG-2026-1', studentNumber: 'S100', username: 'nambi.doreen', studentName: 'Nambi Doreen', email: 'nambi@x.com', applicationGuid: 'app1' }
  function open(over: Partial<typeof result> = {}, documentsVerified = false, canPrintLetter = true) {
    const onClose = vi.fn()
    const nav = vi.fn()
    const r = renderUi(<OnboardModal isOpen onClose={onClose} showToast={vi.fn()} nav={nav} result={{ ...result, ...over }} letter={{ registrationTypeId: 1, documentsVerified }} canPrintLetter={canPrintLetter} />)
    return { ...r, onClose, nav }
  }

  it('shows the new student number and "Admission Letter Issued"', () => {
    open()
    expect(screen.getByText('S100')).toBeInTheDocument()
    expect(screen.getByText('Admission Letter Issued')).toBeInTheDocument()
    expect(screen.getByText('Registration No. REG-2026-1')).toBeInTheDocument()
  })

  it('does not show the Acceptance Letter, ID Card or Biometrics', () => {
    open({}, true)
    expect(screen.queryByText('Acceptance Letter')).not.toBeInTheDocument()
    expect(screen.queryByText(/ID Card/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Biometric/)).not.toBeInTheDocument()
  })

  it('says the activation link was emailed when there is an email', () => {
    open()
    expect(screen.getByText('Activation Link Emailed')).toBeInTheDocument()
  })

  it('says no activation email was sent when there is no email', () => {
    open({ email: '' })
    expect(screen.getByText('No Activation Email Sent')).toBeInTheDocument()
  })

  it('lists the Provisional Letter always, and the Admission Letter once documents are verified', () => {
    open()
    expect(screen.getByText('Provisional Letter')).toBeInTheDocument()
    expect(screen.queryByText('Admission Letter')).not.toBeInTheDocument()
  })

  it('lists both letters when documents are verified', () => {
    open({}, true)
    expect(screen.getByText('Provisional Letter')).toBeInTheDocument()
    expect(screen.getByText('Admission Letter')).toBeInTheDocument()
  })

  it('hides the letters without print permission', () => {
    open({}, true, false)
    expect(screen.queryByText('Provisional Letter')).not.toBeInTheDocument()
  })

  it('goes back to the dashboard when the user can open it', async () => {
    const { user, onClose, nav } = open()
    await user.click(screen.getByRole('button', { name: /Back to Dashboard/ }))
    expect(onClose).toHaveBeenCalled()
    expect(nav).toHaveBeenCalledWith('dashboard')
  })

  it('just closes with Done when the user can\'t open the dashboard', async () => {
    dashboardPerm = null
    const { user, onClose, nav } = open()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalled()
    expect(nav).not.toHaveBeenCalled()
  })
})
