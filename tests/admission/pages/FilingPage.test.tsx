// Application Filing: parts 1–3 "Utility functions", "Components" and "Pages"
// (docs/admission-unit-tests/2-admission-flow/APPLICATION_FILING_UNIT_TESTS.md).
// The page's helpers (initials, applicantName, applicantSearchTerm,
// compressPhotoFile, emptyQualRow) live inside the page file, which Next.js
// won't let export them, so they're checked through what the page shows and
// sends. Every data hook is replaced with fixed data.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { fakeMutation, fieldOf, renderUi, shownIn } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'
import { guardLeave } from '@/lib/leaveGuard'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const uganda = { countryGuid: 'ug', countryCode: 'UGA', countryName: 'Uganda', nationality: 'Ugandan', defaultCountry: 1, countryPrefix: '+256' }
const kenya = { countryGuid: 'ke', countryCode: 'KEN', countryName: 'Kenya', nationality: 'Kenyan', defaultCountry: 0, countryPrefix: '+254' }
vi.mock('@/hooks/config/useCountries', () => ({
  useCountriesForPicker: () => ({ countries: [uganda, kenya], home: uganda, known: [uganda, kenya], isLoading: false }),
}))
vi.mock('@/hooks/config/useCampuses', () => ({ useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Kampala' }] }) }))
vi.mock('@/hooks/academic/useSemesters', () => ({ useSemestersForProgram: () => ({ data: [{ semesterGuid: 's1', semName: 'Semester 1' }] }) }))
vi.mock('@/hooks/config/useBatchTimes', () => ({ useBatchTimesDropdown: () => ({ data: [{ batchTimeGuid: 'bt1', batchTime: 'Morning' }] }) }))
vi.mock('@/hooks/academic/useBatches', () => ({ useAdmissionBatchDropdown: () => ({ data: [{ batchGuid: 'b1', batchCode: 'B-26' }] }) }))
vi.mock('@/hooks/academic/useProgramFeeStructure', () => ({ useFeeStructureDropdown: () => ({ data: [{ feeHdGuid: 'f1', feeDesc: 'App Fee', feeCode: 'AF' }] }) }))

let perms: Record<string, boolean> = {}
let menu: Record<string, { get?: boolean }> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => perms,
  useMenuPagePermissions: (path: string) => menu[path] ?? null,
}))
let prefill: unknown = null
vi.mock('@/lib/filingHandoff', () => ({ consumeFilingPrefill: () => { const p = prefill; prefill = null; return p } }))
vi.mock('@/components/modals/shared/DocumentPreviewModal', () => ({
  DocumentPreviewModal: (p: { isOpen: boolean; title?: string }) => p.isOpen ? <div role="dialog" aria-label="Preview">{p.title}</div> : null,
}))

const searchCalls: unknown[][] = []
let searchResults: Record<string, unknown>[] = []
let searchError: unknown = null
type Detail = { data: unknown; isError: boolean; isFetched: boolean; isFetching: boolean }
let detail: Detail = { data: undefined, isError: true, isFetched: true, isFetching: false }
const saveGeneral = fakeMutation<unknown, { intApplication: number }>()
const saveQual = fakeMutation<unknown, { intApplicationQual: number }>()
const updateQual = fakeMutation<unknown, unknown>()
const deleteQual = fakeMutation<number>()
const uploadPhoto = fakeMutation<unknown, unknown>()
const submitApp = fakeMutation()
vi.mock('@/hooks/admission/useApplicationFiling', () => ({
  useSearchApplicationsForFilingInfinite: (term: string, size: number, enabled: boolean) => {
    searchCalls.push([term, size, enabled])
    return {
      data: enabled && !searchError ? { pages: [{ items: searchResults }] } : undefined,
      isFetching: false, isFetchingNextPage: false, hasNextPage: false, fetchNextPage: vi.fn(),
      isError: enabled && !!searchError, error: enabled ? searchError : null,
    }
  },
  useApplicationByPaymentGuid: () => detail,
  useSaveGeneral: () => saveGeneral,
  useSaveQualification: () => saveQual,
  useUpdateQualification: () => updateQual,
  useDeleteQualification: () => deleteQual,
  useUploadPhoto: () => uploadPhoto,
  useSubmitApplication: () => submitApp,
}))

import FilingPage from '@/app/admission/filing/page'

type User = ReturnType<typeof renderUi>['user']
const applicant = {
  applicationGuid: 'pay1', appRefNo: 'APP20261/388', firstName: 'Masereka Elijah', lastName: null, gender: 0, dob: '2001-02-03T00:00:00',
  countryGuid: 'ug', nationalId: 'CM123', emailId: 'masereka@x.com', phone: '772000111', passportNo: null, refugee: 0, refugeeId: null,
  intakeGuid: 'in1', intakeCode: 20261, campusGuid: 'c1', programGuid: 'p1', programName: 'BBA', semesterGuid: 's1',
  batchTimeGuid: 'bt1', batchGuid: 'b1', feeHdGuid: 'f1', idUserFileName: null, passUserFileName: null, visaUserFileName: null, studUserFileName: null,
}
const searchBox = () => screen.getByPlaceholderText('e.g. APP20261/388 or Masereka Elijah')
const saveDetails = () => screen.getByRole('button', { name: /Save & Next: Qualifications/ })
const stepTitle = () => document.querySelector('.filing-step-hdr-title')?.textContent
const toastText = () => document.querySelector('.toast')?.textContent ?? ''
const stepBtn = (label: string) => [...document.querySelectorAll('.filing-step')].find(b => b.textContent?.includes(label)) as HTMLElement
const card = (i = 0) => document.querySelectorAll('.qual-card')[i] as HTMLElement
const pdf = (name = 'proof.pdf') => new File(['x'], name, { type: 'application/pdf' })
const jpg = (name = 'me.jpg') => new File(['x'], name, { type: 'image/jpeg' })

async function pick(user: User, a: Record<string, unknown> = applicant) {
  searchResults = [a]
  await user.type(searchBox(), 'Mas')
  await user.click(await screen.findByText([a.firstName, a.lastName].filter(Boolean).join(' ')))
}

async function fillQual(user: User, i: number, v: { institution?: string; university?: string; year?: string; grade?: string; years?: string; proof?: boolean } = {}) {
  const c = within(card(i))
  if (v.institution !== '') await user.type(c.getByPlaceholderText('School / University'), v.institution ?? 'Kibuli SS')
  if (v.university !== '') await user.type(c.getByPlaceholderText('e.g. Makerere University'), v.university ?? 'UNEB')
  if (v.year !== '') await user.type(c.getByPlaceholderText('2023'), v.year ?? '2020')
  if (v.grade !== '') await user.type(c.getByPlaceholderText('e.g. First Class, 4.2 CGPA'), v.grade ?? 'Division 1')
  if (v.years !== '') await user.type(c.getByPlaceholderText('1–10'), v.years ?? '2')
  if (v.proof !== false) await user.upload(card(i).querySelector('input[type=file]') as HTMLInputElement, pdf())
}

// Personal Info saved, one qualification saved, on the Documents step.
async function readyToSubmit(user: User, a: Record<string, unknown> = { ...applicant, studUserFileName: 'photo.jpg' }) {
  await pick(user, a)
  await user.click(saveDetails())
  await fillQual(user, 0)
  await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
  await user.click(screen.getByRole('button', { name: /Next: Documents/ }))
}

beforeEach(() => {
  push.mockReset()
  perms = { add: true, delete: true }
  menu = { '/admission/payment': { get: true }, '/admission/vetting': { get: true } }
  prefill = null
  searchCalls.length = 0; searchResults = []; searchError = null
  detail = { data: undefined, isError: true, isFetched: true, isFetching: false }
  for (const m of [saveGeneral, saveQual, updateQual, deleteQual, uploadPhoto, submitApp]) {
    m.mutate.mockClear(); m.mutateAsync.mockClear(); m.isPending = false
  }
  saveGeneral.succeedWith({ intApplication: 77 })
  saveQual.succeedWith({ intApplicationQual: 501 })
  updateQual.succeedWith(undefined)
  deleteQual.succeedWith(undefined)
  uploadPhoto.succeedWith(true)
  submitApp.succeedWith(undefined)
})

describe('Application Filing page: finding the applicant', () => {
  it('opens on the applicant search, with nothing to fill yet', () => {
    renderUi(<FilingPage />)
    expect(screen.getByText('Stage 2 · Application Filing')).toBeInTheDocument()
    expect(searchBox()).toBeInTheDocument()
    expect(screen.getByText('Select an application above to begin filing.')).toBeInTheDocument()
  })

  it('prompts, then searches, then lists matches', async () => {
    const { user } = renderUi(<FilingPage />)
    await user.click(searchBox())
    expect(screen.getByText('Type a name, ref no, phone or email to search.')).toBeInTheDocument()
    searchResults = [applicant]
    await user.type(searchBox(), 'Mas')
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    expect(await screen.findByText('Masereka Elijah')).toBeInTheDocument()
    expect(screen.getByText('APP20261/388 · 772000111 · masereka@x.com')).toBeInTheDocument()
    expect(searchCalls.at(-1)).toEqual(['Mas', 20, true])
  })

  it('says when nothing matches, when the search fails, and when the user may not search', async () => {
    const { user } = renderUi(<FilingPage />)
    await user.type(searchBox(), 'zz')
    expect(await screen.findByText('No matching applications found.')).toBeInTheDocument()
    searchError = new Error('boom')
    await user.type(searchBox(), 'z')
    expect(await screen.findByText(/Search failed\. Please try again\./)).toBeInTheDocument()
    searchError = new AuthError('forbidden')
    await user.type(searchBox(), 'z')
    expect(await screen.findByText(/You don't have permission to search applications\./)).toBeInTheDocument()
  })

  it('picking an applicant loads their details and splits a full name in First Name', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    expect(screen.getByDisplayValue('APP20261/388')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('First name')).toHaveValue('Masereka')
    expect(screen.getByPlaceholderText('Last name')).toHaveValue('Elijah')
    expect(shownIn('Gender')).toBe('Male')
    expect(shownIn('Nationality')).toBe('Uganda')
    expect(screen.getByPlaceholderText('7XX XXX XXX')).toHaveValue('772000111')
    // initials() for the profile strip
    expect(document.querySelector('.av-chip')).toHaveTextContent('ME')
    expect(searchBox()).toHaveValue('Masereka Elijah (APP20261/388)')
  })

  it('shows the three steps once an applicant is picked', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    expect([...document.querySelectorAll('.filing-step')].map(b => b.textContent)).toEqual(['1Personal Info', '2Qualifications', '3Documents'])
  })

  it('editing the picked label searches by its ref no', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    await user.type(searchBox(), '{Backspace}')
    await waitFor(() => expect(searchCalls.at(-1)?.[0]).toBe('APP20261/388'))
  })

  it('opens on the applicant who just paid (Proceed to Filing)', () => {
    prefill = {
      paymentGuid: 'pay9', appRefNo: 'APP20261/9', studentName: 'Nakato Sarah', mobile: '772123456', email: null, intakeCode: '20261',
      intakeGuid: 'in1', enquiryGuid: null, countryGuid: 'ug', campusGuid: 'c1', programGuid: 'p1', programName: 'BBA',
      semesterGuid: 's1', batchTimeGuid: 'bt1', batchGuid: 'b1', feeHdGuid: 'f1', receiptNo: 1024, isExemption: false,
    }
    renderUi(<FilingPage />)
    expect(screen.getByDisplayValue('APP20261/9')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('First name')).toHaveValue('Nakato')
  })

  it('says quietly when there’s no earlier completed application to copy from', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    expect(toastText()).toContain('No prior completed application record found to pull extra details from')
  })

  it.each([
    ['the same guid in capitals', null, { countryGuid: 'UG' }],
    ['the guid, when the search sent an empty one', '00000000-0000-0000-0000-000000000000', { countryGuid: 'ug' }],
    ['the country name only', null, { countryGuid: null, countryName: 'Uganda' }],
  ])('fills Nationality from the payment: %s', async (_case, fromSearch, fromPayment) => {
    detail = { data: { applicationGuid: 'pay1', qualifications: [], ...fromPayment }, isError: false, isFetched: true, isFetching: false }
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, countryGuid: fromSearch })
    expect(shownIn('Nationality')).toBe('Uganda')
  })

  it('fills gaps from an earlier completed application', async () => {
    detail = { data: { applicationGuid: 'app1', spName: 'John', spEmail: 'null', qualifications: [] }, isError: false, isFetched: true, isFetching: false }
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    expect(screen.getByPlaceholderText('Sponsor name')).toHaveValue('John')
    expect(screen.getByPlaceholderText('sponsor@email.com')).toHaveValue('')
  })
})

describe('Application Filing: Personal Info step', () => {
  it('shows the whole Programme Details section read-only, with "—" for a missing value', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, batchTimeGuid: null })
    for (const [l, v] of [['Campus', 'Kampala'], ['Programme', 'BBA'], ['Semester', 'Semester 1'], ['Batch Time', '—'], ['Batch', 'B-26']]) {
      expect(screen.getByLabelText(l)).toHaveValue(v)
    }
    for (const l of ['Campus', 'Programme', 'Fee Structure', 'Semester', 'Batch Time', 'Batch']) {
      expect(screen.getByLabelText(l)).toHaveAttribute('readonly')
      expect(within(fieldOf(l)).queryByRole('button')).toBeNull()
    }
  })

  it('asks for first and last name', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    await user.clear(screen.getByPlaceholderText('First name'))
    await user.clear(screen.getByPlaceholderText('Last name'))
    await user.click(saveDetails())
    expect(screen.getByText('First Name is required')).toBeInTheDocument()
    expect(screen.getByText('Last Name is required')).toBeInTheDocument()
    expect(saveGeneral.mutate).not.toHaveBeenCalled()
  })

  it('rejects names with numbers that came from the record (typing drops digits)', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, firstName: 'Ali2', lastName: 'Kat0' })
    await user.click(saveDetails())
    expect(screen.getByText('First Name can’t contain numbers')).toBeInTheDocument()
    expect(screen.getByText('Last Name can’t contain numbers')).toBeInTheDocument()
    // Any edit drops every digit, including the one already there.
    await user.type(screen.getByPlaceholderText('First name'), '9')
    expect(screen.getByPlaceholderText('First name')).toHaveValue('Ali')
  })

  it('keeps Passport, Visa and Refugee locked for a Ugandan', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    expect(screen.getAllByText('Applies to non-Ugandan nationals — select a Nationality above to unlock.')).toHaveLength(2)
  })

  it('needs passport and visa details for an international student', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, countryGuid: 'ke' })
    await user.click(saveDetails())
    for (const msg of ['Passport Number is required', 'Passport Copy is required', 'Visa Start Date is required', 'Visa Expiry is required', 'Visa Copy is required']) {
      expect(screen.getByText(msg)).toBeInTheDocument()
    }
  })

  it('doesn’t ask again for a passport or visa copy already on file', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, countryGuid: 'ke', passUserFileName: 'pass.pdf', visaUserFileName: 'visa.pdf' })
    await user.click(saveDetails())
    expect(screen.queryByText('Passport Copy is required')).not.toBeInTheDocument()
    expect(screen.queryByText('Visa Copy is required')).not.toBeInTheDocument()
    expect(screen.getByText('Passport Number is required')).toBeInTheDocument()
  })

  it('rejects a visa expiry before the start date (from an earlier record)', async () => {
    detail = { data: { applicationGuid: 'app1', vStartDate: '2026-06-01T00:00:00', vEndDate: '2026-01-01T00:00:00', qualifications: [] }, isError: false, isFetched: true, isFetching: false }
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, countryGuid: 'ke' })
    await user.click(saveDetails())
    expect(screen.getByText('Visa expiry can’t be before the visa start date')).toBeInTheDocument()
  })

  it('needs a Refugee ID once refugee status is ticked', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, countryGuid: 'ke' })
    await user.click(screen.getByRole('checkbox', { name: /Refugee \/ Asylum Seeker Student\?/ }))
    await user.click(saveDetails())
    expect(screen.getByText('Refugee ID is required when refugee status is selected.')).toBeInTheDocument()
    // A refugee doesn't need passport or visa.
    expect(screen.queryByText('Passport Number is required')).not.toBeInTheDocument()
  })

  it('locks Refugee Details once a passport number is typed', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, countryGuid: 'ke' })
    await user.type(screen.getByPlaceholderText('AB1234567'), 'A1')
    expect(screen.getByText(/Locked — Passport\/Visa details were entered above\./)).toBeInTheDocument()
  })

  it('saves the details, says so, and moves to Qualifications', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    await user.click(saveDetails())
    expect(saveGeneral.mutate).toHaveBeenCalledWith(expect.objectContaining({
      appRefNo: 'APP20261/388', enquiryGuid: null, intakeCode: '20261', firstName: 'Masereka', lastName: 'Elijah', gender: 0,
      dob: '2001-02-03', countryGuid: 'ug', phone: '+256 772000111', emailId: 'masereka@x.com', campusGuid: 'c1', programGuid: 'p1',
      feeHdGuid: 'f1', semesterGuid: 's1', batchTimeGuid: 'bt1', batchGuid: 'b1', refugee: 0, refugeeId: null,
    }), expect.any(Object))
    expect(toastText()).toContain('Application details saved')
    expect(stepTitle()).toBe('Qualifications')
    expect(stepBtn('Personal Info')).toHaveClass('done')
  })

  it('shows the server’s message, or a fallback, when the save fails', async () => {
    saveGeneral.failWith('Intake is closed')
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    await user.click(saveDetails())
    expect(toastText()).toContain('Intake is closed')
    saveGeneral.failWith('')
    await user.click(saveDetails())
    expect(toastText()).toContain('Failed to save application details')
    expect(stepTitle()).toBe('Personal Info')
  })

  it('names the gap when the record has no campus, programme or fee structure', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user, { ...applicant, feeHdGuid: null })
    await user.click(saveDetails())
    expect(screen.getByRole('alert')).toHaveTextContent('This application is missing Campus/Programme/Fee Structure data — check the source record')
  })

  it('can’t be saved without the add permission', async () => {
    perms = {}
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    expect(saveDetails()).toBeDisabled()
  })
})

describe('Application Filing: Qualifications step', () => {
  async function toQuals(user: User) {
    await pick(user)
    await user.click(saveDetails())
  }

  it('starts with one empty row', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    expect(document.querySelectorAll('.qual-card')).toHaveLength(1)
    expect(within(card()).getByPlaceholderText('School / University')).toHaveValue('')
  })

  it('lists every missing field of an empty row', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    for (const msg of ['Institution is required', 'University / Awarding Board is required', 'Year is required', 'Grade is required', 'Duration is required', 'Proof Document is required']) {
      expect(screen.getByText(msg)).toBeInTheDocument()
    }
    expect(saveQual.mutateAsync).not.toHaveBeenCalled()
  })

  it('rejects an institution or university that is only numbers', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0, { institution: '12345', university: '678' })
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    expect(screen.getByText('Institution name must contain letters and cannot be only numbers.')).toBeInTheDocument()
    expect(screen.getByText('University / board name must contain letters and cannot be only numbers.')).toBeInTheDocument()
  })

  it('only lets a duration of 1 to 10 be typed, and shows the server’s duration message under it', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0, { years: '11' })
    expect(within(card()).getByPlaceholderText('1–10')).toHaveValue('1')
    saveQual.failWith('Duration must be between 1 and 10 years.')
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    expect(within(fieldOf('Duration (Years)')).getByText('Duration must be between 1 and 10 years.')).toBeInTheDocument()
  })

  it('saves a row, says so, and locks it', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0)
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    expect(saveQual.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({
      appRefNo: 'APP20261/388', institution: 'Kibuli SS', university: 'UNEB', passYear: 2020, grade: 'Division 1', yearsTaken: 2,
    }))
    expect(toastText()).toContain('1 qualification saved successfully')
    expect(within(card()).getByText('Saved')).toBeInTheDocument()
    expect(within(card()).getByPlaceholderText('School / University')).toHaveAttribute('readonly')
    expect(screen.getByRole('button', { name: /Next: Documents/ })).toBeInTheDocument()
  })

  it('saves several rows at once', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0)
    await user.click(screen.getByRole('button', { name: /Add Row/ }))
    await fillQual(user, 1, { institution: 'Makerere' })
    await user.click(screen.getByRole('button', { name: /Save Qualifications \(2\)/ }))
    expect(saveQual.mutateAsync).toHaveBeenCalledTimes(2)
    expect(toastText()).toContain('2 qualifications saved successfully')
    await user.click(screen.getByRole('button', { name: /Next: Documents/ }))
    expect(stepTitle()).toBe('Documents')
  })

  it('shows the server’s message, or a fallback, when a row fails', async () => {
    saveQual.failWith('Server busy')
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0)
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    expect(toastText()).toContain('Server busy')
    saveQual.failWith('')
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    expect(toastText()).toContain('Failed to save one or more qualifications')
  })

  const deletePopup = () => screen.getByRole('alertdialog', { name: 'Delete Kibuli SS?' })

  it('asks before removing a saved row, and keeps it on Cancel', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0)
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    await user.click(within(card()).getByRole('button', { name: /Delete/ }))
    await user.click(within(deletePopup()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(deleteQual.mutate).not.toHaveBeenCalled()
    expect(within(card()).getByPlaceholderText('School / University')).toHaveValue('Kibuli SS')
  })

  it('removes a saved row', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0)
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    await user.click(within(card()).getByRole('button', { name: /Delete/ }))
    await user.click(within(deletePopup()).getByRole('button', { name: 'Delete' }))
    expect(deleteQual.mutate).toHaveBeenCalledWith(501, expect.any(Object))
    expect(toastText()).toContain('Qualification removed')
    expect(within(card()).getByPlaceholderText('School / University')).toHaveValue('')
  })

  it('shows the server’s message, or a fallback, when removing fails', async () => {
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0)
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    deleteQual.failWith('')
    await user.click(within(card()).getByRole('button', { name: /Delete/ }))
    await user.click(within(deletePopup()).getByRole('button', { name: 'Delete' }))
    expect(toastText()).toContain('Failed to delete qualification')
    // Still open, so it can be tried again.
    expect(deletePopup()).toBeInTheDocument()
  })

  it('a saved row can’t be deleted without the delete permission', async () => {
    perms = { add: true }
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    await fillQual(user, 0)
    await user.click(screen.getByRole('button', { name: /^Save Qualification$/ }))
    expect(within(card()).getByRole('button', { name: /Delete/ })).toBeDisabled()
  })

  it('loads the saved qualifications of an earlier application', async () => {
    detail = { data: { applicationGuid: 'app1', qualifications: [
      { intApplicationQual: 9, institution: 'Kibuli SS', university: 'UNEB', passYear: 2019, grade: 'D1', yearsTaken: 2, proofUserFileName: 'proof.pdf', proofUrl: 'https://f/p.pdf' },
    ] }, isError: false, isFetched: true, isFetching: false }
    const { user } = renderUi(<FilingPage />)
    await toQuals(user)
    expect(within(card()).getByPlaceholderText('School / University')).toHaveValue('Kibuli SS')
    expect(within(card()).getByText('Saved')).toBeInTheDocument()
    await user.click(within(card()).getByRole('button', { name: /View/ }))
    expect(screen.getByRole('dialog', { name: 'Preview' })).toHaveTextContent('Qualification Proof #1')
  })
})

describe('Application Filing: Documents step', () => {
  async function toDocs(user: User, a: Record<string, unknown> = applicant) {
    await pick(user, a)
    await user.click(stepBtn('Documents'))
  }
  const photoInput = () => document.querySelector('input[accept=".jpg,.jpeg,.png,.bmp"]') as HTMLInputElement

  it('refuses a photo that isn’t JPG, PNG or BMP', async () => {
    const { user } = renderUi(<FilingPage />)
    await toDocs(user)
    fireEvent.change(photoInput(), { target: { files: [new File(['x'], 'me.gif', { type: 'image/gif' })] } })
    expect(screen.getByText('Only JPG, PNG, or BMP images are accepted.')).toBeInTheDocument()
    expect(uploadPhoto.mutateAsync).not.toHaveBeenCalled()
  })

  it('uploads a picked photo straight away, unchanged when it is small', async () => {
    const { user } = renderUi(<FilingPage />)
    await toDocs(user)
    const file = jpg()
    await user.upload(photoInput(), file)
    await waitFor(() => expect(uploadPhoto.mutateAsync).toHaveBeenCalledWith({ appRefNo: 'APP20261/388', photo: file }))
    expect(await screen.findByRole('status')).toHaveTextContent('Photo saved')
  })

  it('also takes a dropped photo', async () => {
    const { user } = renderUi(<FilingPage />)
    await toDocs(user)
    fireEvent.drop(document.querySelector('.filing-photo') as HTMLElement, { dataTransfer: { files: [jpg('drop.png')] } })
    await waitFor(() => expect(uploadPhoto.mutateAsync).toHaveBeenCalled())
  })

  it('shows "Uploading photo…" while the upload runs', async () => {
    uploadPhoto.isPending = true
    const { user } = renderUi(<FilingPage />)
    await toDocs(user)
    expect(screen.getByRole('status')).toHaveTextContent('Uploading photo…')
  })

  it('lists the documents, and sends a missing one back to Personal Info', async () => {
    const { user } = renderUi(<FilingPage />)
    await toDocs(user, { ...applicant, idUserFileName: 'id.pdf' })
    expect(screen.getByText(/Uploaded · id\.pdf/)).toBeInTheDocument()
    expect(screen.getByText('Passport Copy')).toBeInTheDocument()
    expect(screen.getByText('Visa Copy')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: /Add in Personal Info/ })[0])
    expect(stepTitle()).toBe('Personal Info')
  })

  it('opens a document picked this session in the preview', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    await user.upload(fieldOf('National ID Copy').querySelector('input[type=file]') as HTMLInputElement, pdf('nid.pdf'))
    await user.click(stepBtn('Documents'))
    await user.click(screen.getByRole('button', { name: 'View National ID' }))
    expect(screen.getByRole('dialog', { name: 'Preview' })).toHaveTextContent('National ID — nid.pdf')
  })

  it('lists everything missing when Submit is clicked too early', async () => {
    const { user } = renderUi(<FilingPage />)
    await toDocs(user)
    await user.click(screen.getByRole('button', { name: /Submit Application for Vetting/ }))
    expect(screen.getByText('Please save Personal & Programme Details first.')).toBeInTheDocument()
    expect(screen.getByText('Please add and save at least one qualification before submitting.')).toBeInTheDocument()
    expect(screen.getByText('Applicant profile photo is required. Please upload the photo before submitting.')).toBeInTheDocument()
    expect(submitApp.mutate).not.toHaveBeenCalled()
  })

  it('explains why Submit is off without permission', async () => {
    perms = {}
    const { user } = renderUi(<FilingPage />)
    await toDocs(user)
    const btn = screen.getByRole('button', { name: /Submit Application for Vetting/ })
    expect(btn).toBeDisabled()
    expect(btn).toHaveAttribute('title', 'You don’t have permission to submit applications for vetting.')
  })

  it('submits and shows "Application Submitted!", then goes to the Vetting Desk', async () => {
    const { user } = renderUi(<FilingPage />)
    await readyToSubmit(user)
    await user.click(screen.getByRole('button', { name: /Submit Application for Vetting/ }))
    expect(submitApp.mutate).toHaveBeenCalledWith({ intApplication: 77, appRefNo: 'APP20261/388' }, expect.any(Object))
    expect(screen.getByText('Application Submitted!')).toBeInTheDocument()
    expect(screen.getByText('APP20261/388 has been submitted for vetting.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue to Vetting/ }))
    expect(push).toHaveBeenCalledWith('/admission/vetting')
  })

  it('without Vetting Desk access, "File another application" resets the page', async () => {
    menu = { '/admission/payment': { get: true } }
    const { user } = renderUi(<FilingPage />)
    await readyToSubmit(user)
    await user.click(screen.getByRole('button', { name: /Submit Application for Vetting/ }))
    await user.click(screen.getByRole('button', { name: 'File another application' }))
    expect(screen.queryByText('Application Submitted!')).not.toBeInTheDocument()
    expect(screen.getByText('Select an application above to begin filing.')).toBeInTheDocument()
  })

  it('waits for a photo still uploading, then submits', async () => {
    let finish!: (v: unknown) => void
    uploadPhoto.mutateAsync.mockImplementationOnce(() => new Promise(r => { finish = r }))
    const { user } = renderUi(<FilingPage />)
    await readyToSubmit(user, applicant)
    await user.upload(photoInput(), jpg())
    await user.click(screen.getByRole('button', { name: /Submit Application for Vetting/ }))
    expect(screen.getByRole('button', { name: /Submitting…/ })).toBeDisabled()
    expect(submitApp.mutate).not.toHaveBeenCalled()
    finish(true)
    await waitFor(() => expect(submitApp.mutate).toHaveBeenCalled())
  })

  it('shows "Couldn\'t Submit Application" with the server’s message, or a fallback', async () => {
    submitApp.failWith('Application already submitted')
    const { user } = renderUi(<FilingPage />)
    await readyToSubmit(user)
    await user.click(screen.getByRole('button', { name: /Submit Application for Vetting/ }))
    expect(screen.getByText("Couldn't Submit Application")).toBeInTheDocument()
    expect(screen.getByText('Application already submitted')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try Again' }))
    submitApp.failWith('')
    await user.click(screen.getByRole('button', { name: /Submit Application for Vetting/ }))
    expect(screen.getByText('Failed to submit application')).toBeInTheDocument()
  })
})

describe('Application Filing: leaving the page', () => {
  // A sidebar or header link: the app shell sends it through guardLeave.
  const leave = () => act(() => guardLeave(() => push('/admission/payment')))

  it('asks before leaving with an applicant picked, and stays if told to', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    leave()
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toHaveTextContent('If you leave this page now')
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })

  it('leaves once "Discard & leave" is clicked', async () => {
    const { user } = renderUi(<FilingPage />)
    await pick(user)
    leave()
    await user.click(screen.getByRole('button', { name: 'Discard & leave' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/admission/payment'))
  })

  it('doesn’t ask before an applicant is picked', () => {
    renderUi(<FilingPage />)
    leave()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(push).toHaveBeenCalledWith('/admission/payment')
  })

  it('doesn’t ask after a successful submit', async () => {
    const { user } = renderUi(<FilingPage />)
    await readyToSubmit(user)
    await user.click(screen.getByRole('button', { name: /Submit Application for Vetting/ }))
    leave()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(push).toHaveBeenCalledWith('/admission/payment')
  })
})
