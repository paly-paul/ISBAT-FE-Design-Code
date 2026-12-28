// On-Desk Enquiry: part 3 "Pages"
// (docs/admission-unit-tests/1-enquiry/ON_DESK_ENQUIRY_UNIT_TESTS.md).
// The email-code step has its own tests (EnquiryEmailVerifyModal); here the
// email field is a stand-in with a "Verify" button that hands back a token.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'
import { yearsAgoYmd } from '@/lib/date'
import { AuthError } from '@/lib/api/client'

const create = fakeMutation<unknown, { enquiryCode: string }>()
const reload = vi.fn()
vi.mock('@/hooks/admission/useEnquiries', () => ({
  useCreateEnquiry: () => create,
  useEnquiryGenders: () => ({ data: [{ value: 0, name: 'Male' }, { value: 1, name: 'Female' }] }),
  useReloadEnquiryDropdowns: () => reload,
}))
const intake: { data: unknown; isLoading: boolean } = { data: undefined, isLoading: false }
vi.mock('@/hooks/academic/useIntakes', () => ({ useCurrentAdmissionIntake: () => intake }))
vi.mock('@/hooks/config/useCampuses', () => ({ useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Kampala' }, { campusGuid: 'c2', campusName: 'Entebbe' }], isLoading: false }) }))
const scrolled = vi.fn()
vi.mock('@/lib/scrollToFirstError', async o => ({ ...(await o<typeof import('@/lib/scrollToFirstError')>()), scrollToFirstError: (e: object) => scrolled(e) }))
const uganda = { countryGuid: 'ug', countryName: 'Uganda' }
vi.mock('@/hooks/config/useCountries', () => ({
  useCountriesForPicker: () => ({ countries: [uganda, { countryGuid: 'ke', countryName: 'Kenya' }], home: uganda, known: [uganda], isLoading: false }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useApprovedProgramsByCampus: (campusGuid: string) => ({ data: campusGuid ? [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }] : [], isLoading: false }),
}))
let sources = [{ enquirySourceGuid: 'src-direct', enquirySourceName: 'Direct Walk-in' }, { enquirySourceGuid: 'src-ig', enquirySourceName: 'Instagram' }]
vi.mock('@/hooks/admission/useEnquirySourceMasters', () => ({ useEnquirySourceMastersDropdown: () => ({ data: sources }) }))
vi.mock('@/hooks/admission/useEnquirySources', () => ({ useEnquirySourcesDropdown: () => ({ data: [] }) }))
let perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))
vi.mock('@/components/EnquiryEmailField', async o => ({
  ...(await o<typeof import('@/components/EnquiryEmailField')>()),
  EnquirySaveStatus: () => null,
  EnquiryEmailField: (p: { email: string; error?: string; onEmailChange: (v: string) => void; onVerifiedChange: (v: unknown) => void }) => (
    <div>
      <input aria-label="Email" value={p.email} onChange={e => p.onEmailChange(e.target.value)} />
      <button type="button" onClick={() => p.onVerifiedChange({ email: p.email, token: 'tok-1', expiresAt: Date.now() + 60_000 })}>Verify</button>
      {p.error && <p>{p.error}</p>}
    </div>
  ),
}))

import OnDeskEnquiryPage from '@/app/admission/ondesk-enquiry/page'

type User = ReturnType<typeof renderUi>['user']
const save = () => screen.getByRole('button', { name: 'Save Enquiry' })
const phoneBox = () => screen.getAllByPlaceholderText('e.g. 772123456')[0]

async function fill(user: User, skip: string[] = []) {
  if (!skip.includes('first')) await user.type(screen.getByPlaceholderText('e.g. Brian'), 'Brian')
  if (!skip.includes('last')) await user.type(screen.getByPlaceholderText('e.g. Kamya'), 'Kamya')
  if (!skip.includes('gender')) await pickOptionFor(user, 'Gender', 'Male')
  if (!skip.includes('phone')) await user.type(phoneBox(), '772123456')
  await user.type(screen.getByLabelText('Email'), 'brian@x.com')
  await user.click(screen.getByRole('button', { name: 'Verify' }))
  if (!skip.includes('dob')) await user.type(screen.getAllByPlaceholderText('dd/mm/yyyy')[0], '01012000')
  if (!skip.includes('campus')) await pickOptionFor(user, 'Campus', 'Kampala')
  if (!skip.includes('programme')) await pickOptionFor(user, 'Programme Interest', 'BBA (BBA)')
}

beforeEach(() => {
  perms = { add: true }
  sources = [{ enquirySourceGuid: 'src-direct', enquirySourceName: 'Direct Walk-in' }, { enquirySourceGuid: 'src-ig', enquirySourceName: 'Instagram' }]
  reload.mockReset(); scrolled.mockReset()
  create.mutate.mockClear(); create.isPending = false; create.succeedWith({ enquiryCode: 'EQ20261/99' })
  Object.assign(intake, { data: { intakeGuid: 'in1', intakeCode: '20261', description: 'Jan 2026' }, isLoading: false })
})

describe('On-Desk Enquiry page', () => {
  it('fixes the intake to the current admission intake and the source to "Direct"', () => {
    renderUi(<OnDeskEnquiryPage />)
    expect(screen.getByDisplayValue('20261 — Jan 2026')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Direct Walk-in')).toBeInTheDocument()
  })

  it('keeps Save off until the email is verified', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    expect(save()).toBeDisabled()
    await user.type(screen.getByLabelText('Email'), 'brian@x.com')
    await user.click(screen.getByRole('button', { name: 'Verify' }))
    expect(save()).toBeEnabled()
    await user.type(screen.getByLabelText('Email'), 'x')
    expect(save()).toBeDisabled()
  })

  it('lists every missing required field', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user, ['first', 'last', 'gender', 'phone', 'dob', 'campus', 'programme'])
    await user.click(save())
    for (const msg of ['First Name is required', 'Last Name is required', 'Gender is required.', 'Phone is required',
      'Date of Birth is required', 'Please select a Campus', 'Programme is required.']) {
      expect(screen.getByText(msg)).toBeInTheDocument()
    }
    expect(create.mutate).not.toHaveBeenCalled()
  })

  it('needs at least 7 phone digits and keeps only digits', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user, ['phone'])
    await user.type(phoneBox(), '77-21a')
    expect(phoneBox()).toHaveValue('7721')
    await user.click(save())
    expect(screen.getByText('Phone must be 7 to 15 digits')).toBeInTheDocument()
  })

  it('keeps the programme list off until a campus is picked', () => {
    renderUi(<OnDeskEnquiryPage />)
    expect(screen.getByRole('button', { name: /Select a campus first/ })).toBeDisabled()
  })

  it('says when no admission intake is open', async () => {
    Object.assign(intake, { data: null })
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(screen.getByText('No admission intake is open right now. Please contact the admissions office.')).toBeInTheDocument()
  })

  it('says when there is no "Direct" enquiry source', async () => {
    sources = [{ enquirySourceGuid: 'src-ig', enquirySourceName: 'Instagram' }]
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(screen.getByText('No "Direct" enquiry source exists — add it in Config › Enquiry Source first')).toBeInTheDocument()
  })

  it('saves the enquiry with the verified token and shows "Enquiry Saved!"', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(create.mutate).toHaveBeenCalledWith(expect.objectContaining({
      intakeGuid: 'in1', campusGuid: 'c1', enquirySourceGuid: 'src-direct', studentName: 'Brian Kamya',
      mobile: '772123456', mobileCountryGuid: 'ug', countryGuid: 'ug', email: 'brian@x.com', emailVerificationToken: 'tok-1',
      dob: '2000-01-01', gender: 0, programGuid: 'p1', remarks: null, isbatSourceGuid: null, sourceName: null, enquiryTag: null,
    }), expect.any(Object))
    expect(screen.getByText('Enquiry Saved!')).toBeInTheDocument()
    expect(screen.getByText('Enquiry EQ20261/99 has been recorded.')).toBeInTheDocument()
  })

  it('clears the form after the success pop-up closes', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    await user.click(screen.getByRole('button', { name: /Close|OK|Done/ }))
    expect(screen.getByPlaceholderText('e.g. Brian')).toHaveValue('')
    expect(save()).toBeDisabled()
  })

  it('sends the user back to verify when the token has expired', async () => {
    create.failWith('Email is not verified.')
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(screen.getByText('Email verification expired or doesn’t match this email. Verify it again, then save.')).toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  it('puts a server field error under its field', async () => {
    create.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('validation_error', 'Mobile number is invalid for Uganda.')))
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(screen.getByText('Mobile number is invalid for Uganda.')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't Save Enquiry")).not.toBeInTheDocument()
  })

  it('reloads the pickers when the intake was removed meanwhile', async () => {
    create.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('not_found', 'Intake not found.')))
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(reload).toHaveBeenCalled()
    expect(screen.getByText('Intake not found.')).toBeInTheDocument()
  })

  it('shows "Couldn\'t Save Enquiry" for any other error', async () => {
    create.failWith('Database unavailable')
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(screen.getByText("Couldn't Save Enquiry")).toBeInTheDocument()
    expect(screen.getByText('Database unavailable')).toBeInTheDocument()
  })

  it('has no Save button without the add permission', () => {
    perms = {}
    renderUi(<OnDeskEnquiryPage />)
    expect(screen.queryByRole('button', { name: 'Save Enquiry' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument()
  })

  it('shows "Saving…" while saving', () => {
    create.isPending = true
    renderUi(<OnDeskEnquiryPage />)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
  })

  // ── Single-field checks (part 2) ──
  it('rejects a name with symbols, using the server’s wording', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user, ['first'])
    await user.type(screen.getByPlaceholderText('e.g. Brian'), "O'Brien7")
    expect(screen.getByPlaceholderText('e.g. Brian')).toHaveValue("O'Brien") // digits are dropped while typing
    await user.click(save())
    expect(screen.getByText('Student name must contain only letters and spaces.')).toBeInTheDocument()
    expect(create.mutate).not.toHaveBeenCalled()
  })

  it('limits first and last name together to 50 characters', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user, ['first', 'last'])
    await user.type(screen.getByPlaceholderText('e.g. Brian'), 'A'.repeat(30))
    await user.type(screen.getByPlaceholderText('e.g. Kamya'), 'B'.repeat(25))
    await user.click(save())
    expect(screen.getByText('First and last name together must be 50 characters or fewer (now 56)')).toBeInTheDocument()
  })

  it('stops the phone at 15 digits', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await user.type(phoneBox(), '1234567890123456789')
    expect(phoneBox()).toHaveValue('123456789012345')
  })

  it('checks the email typed, then that it is verified (server says the token is missing)', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.clear(screen.getByLabelText('Email'))
    await user.type(screen.getByLabelText('Email'), 'brian@x')
    await user.click(screen.getByRole('button', { name: 'Verify' }))
    await user.click(save())
    expect(screen.getByText('Enter a valid email')).toBeInTheDocument()

    create.failWith('Email verification token is required.')
    await user.type(screen.getByLabelText('Email'), '.com')
    await user.click(screen.getByRole('button', { name: 'Verify' }))
    await user.click(save())
    expect(screen.getByText('Verify the email before saving')).toBeInTheDocument()
  })

  it('asks for a Country and an Enquiry Date once they are cleared', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(within(fieldOf('Country')).getByRole('button', { name: 'Clear selection' }))
    await user.clear(within(fieldOf('Enquiry Date')).getByPlaceholderText('dd/mm/yyyy'))
    await user.click(save())
    expect(screen.getByText('Please select a Country')).toBeInTheDocument()
    expect(screen.getByText('Enquiry date is required.')).toBeInTheDocument()
  })

  it.each([
    ['less than 10 years ago', 5],
    ['more than 100 years ago', 101],
  ])('refuses a date of birth %s, naming both cutoffs', async (_case, yearsBack) => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    const year = new Date().getFullYear() - yearsBack
    await user.type(within(fieldOf('Date of Birth')).getByPlaceholderText('dd/mm/yyyy'), `0101${year}`)
    const long = (ymd: string) => new Date(ymd + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    expect(screen.getByText(`Date of birth must be between ${long(yearsAgoYmd(100))} and ${long(yearsAgoYmd(10))}.`)).toBeInTheDocument()
  })

  it('places every entry of a 400’s errors list, and shows the rest in the failure pop-up', async () => {
    create.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('validation_error', 'Please enter a valid date of birth.',
      ['Please enter a valid date of birth.', 'Mobile number is invalid for Uganda.', 'Something else went wrong.'])))
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(within(fieldOf('Date of Birth')).getByText('Please enter a valid date of birth.')).toBeInTheDocument()
    expect(within(fieldOf('Phone')).getByText('Mobile number is invalid for Uganda.')).toBeInTheDocument()
    expect(screen.getByText("Couldn't Save Enquiry")).toBeInTheDocument()
    expect(screen.getByText('Something else went wrong.')).toBeInTheDocument()
  })

  it.each([
    'Date of birth cannot be in the future.',
    'Age must be at least 10 years.',
    'Date of birth cannot be more than 100 years ago.',
  ])('shows the server’s "%s" under Date of Birth', async msg => {
    create.mutate.mockImplementationOnce((_v, o) => o?.onError?.(new AuthError('validation_error', msg, [msg])))
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(within(fieldOf('Date of Birth')).getByText(msg)).toBeInTheDocument()
    expect(screen.queryByText("Couldn't Save Enquiry")).not.toBeInTheDocument()
  })

  it.each([
    ['in the future', 1],
    ['older than 3 months', -1],
  ])('refuses an enquiry date %s', async (_case, dir) => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    const d = new Date(); d.setMonth(d.getMonth() + (dir > 0 ? 1 : -4))
    const typed = `${String(d.getDate()).padStart(2, '0')}${String(d.getMonth() + 1).padStart(2, '0')}${d.getFullYear()}`
    const box = within(fieldOf('Enquiry Date')).getByPlaceholderText('dd/mm/yyyy')
    await user.clear(box)
    await user.type(box, typed)
    expect(screen.getByText('Enquiry date must be within the last 3 months and not in the future.')).toBeInTheDocument()
  })

  it('stops the notes at 100 characters', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await user.type(screen.getByPlaceholderText('Additional notes about the enquiry...'), 'n'.repeat(120))
    expect(screen.getByPlaceholderText('Additional notes about the enquiry...')).toHaveValue('n'.repeat(100))
  })

  it('checks the sponsor phone and email, when filled in', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.type(screen.getAllByPlaceholderText('e.g. 772123456')[1], '12345')
    await user.type(screen.getByPlaceholderText('sponsor@email.com'), 'sponsor@')
    await user.click(save())
    expect(screen.getByText('Sponsor phone must be 7 to 15 digits')).toBeInTheDocument()
    expect(screen.getByText('Enter a valid sponsor email')).toBeInTheDocument()
    expect(create.mutate).not.toHaveBeenCalled()
  })

  it('saves with the sponsor section left empty, sending it as blanks', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user)
    await user.click(save())
    expect(create.mutate).toHaveBeenCalledTimes(1)
    expect(create.mutate).toHaveBeenCalledWith(expect.objectContaining({ spName: null, spPhone: null, spPhoneCountryGuid: null, spEmail: null, spCountryGuid: null }), expect.any(Object))
  })

  it('clears the picked programme when the campus changes', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await pickOptionFor(user, 'Campus', 'Kampala')
    await pickOptionFor(user, 'Programme Interest', 'BBA (BBA)')
    expect(shownIn('Programme Interest')).toBe('BBA (BBA)')
    await pickOptionFor(user, 'Campus', 'Entebbe')
    expect(shownIn('Programme Interest')).toBe('— select —')
  })

  it('removes a field’s message once it is fixed, and scrolls to the first error', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user, ['first', 'campus', 'programme'])
    await user.click(save())
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'First Name is required', campusGuid: 'Please select a Campus' }))
    await user.type(screen.getByPlaceholderText('e.g. Brian'), 'B')
    expect(screen.queryByText('First Name is required')).not.toBeInTheDocument()
    expect(screen.getByText('Please select a Campus')).toBeInTheDocument()
  })

  // ── Whole page (part 3) ──
  it('fills the gender, campus and country lists from the server', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    for (const [label, options] of [['Gender', ['Male', 'Female']], ['Campus', ['Kampala', 'Entebbe']], ['Country', ['Uganda', 'Kenya']]] as const) {
      await user.click(within(fieldOf(label)).getAllByRole('button')[0])
      const list = document.querySelector('.ss-drop') as HTMLElement
      for (const o of options) expect(within(list).getByTitle(o)).toBeInTheDocument()
      await user.keyboard('{Escape}')
    }
  })

  it('Clear resets every field and message, including the verified email', async () => {
    const { user } = renderUi(<OnDeskEnquiryPage />)
    await fill(user, ['campus', 'programme'])
    await user.type(screen.getByPlaceholderText('Additional notes about the enquiry...'), 'note')
    await user.click(save())
    expect(screen.getByText('Please select a Campus')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    // It asks first; "Keep editing" loses nothing.
    await user.click(within(screen.getByRole('alertdialog', { name: 'Discard changes?' })).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByPlaceholderText('e.g. Brian')).toHaveValue('Brian')
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await user.click(screen.getByRole('button', { name: 'Discard & clear' }))
    expect(screen.getByPlaceholderText('e.g. Brian')).toHaveValue('')
    expect(screen.getByPlaceholderText('e.g. Kamya')).toHaveValue('')
    expect(phoneBox()).toHaveValue('')
    expect(screen.getByLabelText('Email')).toHaveValue('')
    expect(screen.getByPlaceholderText('Additional notes about the enquiry...')).toHaveValue('')
    expect(shownIn('Gender')).toBe('— select —')
    expect(screen.queryByText('Please select a Campus')).not.toBeInTheDocument()
    expect(save()).toBeDisabled()
  })
})
