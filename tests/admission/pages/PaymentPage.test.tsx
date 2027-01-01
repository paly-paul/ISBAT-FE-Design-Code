// Application Payment: parts 1–3 "Utility functions", "Components" and "Pages"
// (docs/admission-unit-tests/2-admission-flow/APPLICATION_PAYMENT_UNIT_TESTS.md).
// The page's helpers (formatPaymentDate, formatRate, labelFor,
// findMatchingCountry, the % filled) live inside the page file, which Next.js
// won't let export them, so they're checked through what the page shows and
// sends. Every data hook is replaced with fixed data.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

// ── Navigation ──
const push = vi.fn()
let query = new URLSearchParams()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), useSearchParams: () => query }))

// ── Masters ──
const intake = { intakeGuid: 'in1', intakeCode: '20261', description: 'Jan 2026' }
const intakeState = { current: { data: intake as unknown, isLoading: false, isSuccess: true } }
vi.mock('@/hooks/academic/useIntakes', () => ({
  useCurrentAcademicIntake: () => intakeState.current,
  useCurrentAdmissionIntake: () => intakeState.current,
  useIntakesDropdown: () => ({ data: [] }),
}))
vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Kampala' }, { campusGuid: 'c2', campusName: 'Mbarara' }], isLoading: false }),
}))
const uganda = { countryGuid: 'ug', countryCode: 'UGA', countryName: 'Uganda', nationality: 'Ugandan', defaultCountry: 1, countryPrefix: '+256' }
const kenya = { countryGuid: 'ke', countryCode: 'KEN', countryName: 'Kenya', nationality: 'Kenyan', defaultCountry: 0, countryPrefix: '+254' }
vi.mock('@/hooks/config/useCountries', () => ({
  useCountriesForPicker: () => ({ countries: [uganda, kenya], home: uganda, known: [uganda, kenya], isLoading: false }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useApprovedProgramsByCampus: (campusGuid: string) => ({
    data: campusGuid === 'c1' ? [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA', applicationFee: 50000 }] : [],
    isFetching: false, isPlaceholderData: false,
  }),
}))
vi.mock('@/hooks/academic/useSemesters', () => ({
  useSemestersForProgram: (p: string) => ({ data: p ? [{ semesterGuid: 's1', semName: 'Semester 1' }] : [] }),
}))
vi.mock('@/hooks/academic/useProgramFeeStructure', () => ({
  useFeeStructureDropdown: (p: string) => ({ data: p ? [{ feeHdGuid: 'f1', feeDesc: 'App Fee', feeCode: 'AF' }] : [] }),
}))
vi.mock('@/hooks/config/useBatchTimes', () => ({ useBatchTimesDropdown: () => ({ data: [{ batchTimeGuid: 'bt1', batchTime: 'Morning' }, { batchTimeGuid: 'bt2', batchTime: 'Evening' }] }) }))
vi.mock('@/hooks/academic/useBatches', () => ({
  useAdmissionBatchDropdown: (p: string, s: string, t: string) => ({ data: p && s && t ? [{ batchGuid: 'b1', batchCode: 'B-26' }] : [] }),
}))
vi.mock('@/hooks/finance/useCurrencies', () => ({
  useCurrenciesDropdown: () => ({ data: [
    { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Shilling', isDefault: true },
    { currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'Dollar', isDefault: false },
    { currencyGuid: 'ksh', currencyCode: 'KSH', currencyName: 'Kenya Shilling', isDefault: false },
  ] }),
}))
vi.mock('@/hooks/finance/useProcBanks', () => ({ useActiveProcBankDropdown: () => ({ data: [{ procBankGuid: 'bk1', bankName: 'Stanbic' }], isLoading: false }) }))
vi.mock('@/hooks/finance/useReceiptBooks', () => ({
  useReceiptBookDropdown: () => ({ data: [{ receiptBookGuid: 'rb1', bookCode: 'RB-CASH', category: 0 }, { receiptBookGuid: 'rb2', bookCode: 'RB-BANK', category: 1 }] }),
}))

// ── Exchange rates ──
type RateQ = { isLoading: boolean; isError: boolean; isSuccess: boolean; data: unknown }
const todayRates: Record<string, RateQ> = {}
const byDate: { current: RateQ } = { current: { isLoading: false, isError: false, isSuccess: true, data: [] } }
vi.mock('@/hooks/finance/useExchangeRates', () => ({
  useExchangeRateExists: (guid: string | null) => (guid && todayRates[guid]) || { isLoading: false, isError: false, isSuccess: false, data: undefined },
  useExchangeRatesByDate: () => byDate.current,
}))
vi.mock('@/components/modals/finance/TodayExchangeRateModal', () => ({
  TodayExchangeRateModal: (p: { isOpen: boolean; initialCurrencyGuid?: string }) => p.isOpen ? <div role="dialog" aria-label="Exchange rate">rate for {p.initialCurrencyGuid}</div> : null,
}))

// ── Payment data ──
const create = fakeMutation<unknown, Record<string, unknown>>()
const enquiryDetail = {
  enquiryGuid: 'e1', enquiryCode: 'EQ20261/7', studentName: 'Kamya Brian Ssali', mobile: '772456789', email: 'kamya@x.com',
  countryGuid: 'ke', mobileCountryGuid: null, mobileCountryPrefix: null, intakeGuid: 'in1', campusGuid: 'c1', programGuid: 'p1',
  programName: 'BBA', programCode: 'BBA', remarks: 'Walk-in',
}
let enquiry: Record<string, unknown> = enquiryDetail
vi.mock('@/hooks/admission/useApplicationPayments', () => ({
  useApplicationPaymentExemptionTypes: () => ({ data: [{ exemptionTypeGuid: 'ex1', label: 'Staff child' }] }),
  useApplicationPaymentTypes: () => ({ data: [{ intPaymentType: 1, paymentTypeName: 'Cash' }, { intPaymentType: 3, paymentTypeName: 'Bank' }] }),
  useCreateApplicationPayment: () => create,
  usePaymentEnquiry: (guid: string) => ({ data: guid ? enquiry : undefined }),
  useUnconvertedEnquiriesInfinite: () => ({
    data: { pages: [{ items: [{ enquiryGuid: 'e1', studentName: 'Kamya Brian Ssali', enquiryCode: 'EQ20261/7' }] }] },
    isFetching: false, isFetchingNextPage: false, hasNextPage: false, fetchNextPage: vi.fn(),
  }),
}))

// ── Email OTP (walk-in applicants) ──
const requestOtp = fakeMutation<string>()
const verifyOtp = fakeMutation<unknown>()
const otpScopes = vi.fn()
vi.mock('@/hooks/admission/useEnquiries', () => ({
  useRequestEnquiryEmailOtp: (scope?: string) => { otpScopes(scope); return requestOtp },
  useVerifyEnquiryEmailOtp: (scope?: string) => { otpScopes(scope); return verifyOtp },
}))

// ── Permissions, side effects ──
let perms: Record<string, boolean> = {}
let filingPerm: { add: boolean } | null = null
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms, useMenuPagePermissions: () => filingPerm }))
const openPdf = vi.fn(async (..._a: unknown[]) => {})
vi.mock('@/lib/openPdf', () => ({ openPdfInNewTab: (...a: unknown[]) => openPdf(...a) }))
const setFilingPrefill = vi.fn()
vi.mock('@/lib/filingHandoff', () => ({ setFilingPrefill: (...a: unknown[]) => setFilingPrefill(...a) }))
const scrolled = vi.fn()
vi.mock('@/lib/scrollToFirstError', async o => ({ ...(await o<typeof import('@/lib/scrollToFirstError')>()), scrollToFirstError: (e: object) => scrolled(e) }))
vi.mock('@/components/modals/admission/ImportSourceModal', () => ({ ImportSourceModal: () => null }))
vi.mock('@/components/modals/admission/ImportCrmModal', () => ({ ImportCrmModal: () => null }))
vi.mock('@/components/modals/admission/ImportOdelModal', () => ({ ImportOdelModal: () => null }))

import PaymentPage from '@/app/admission/payment/page'

type User = ReturnType<typeof renderUi>['user']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const now = new Date()
const todayDmy = `${String(now.getDate()).padStart(2, '0')}/${MONTHS[now.getMonth()]}/${now.getFullYear()}`
const submit = () => screen.getByRole('button', { name: /Save Payment & Generate Receipt/ })
const amountBox = () => document.querySelector('.amt-val-input') as HTMLInputElement
const errorUnder = (label: string) => fieldOf(label).querySelector('.field-err')?.textContent

const emailBox = () => screen.getByPlaceholderText('applicant@email.com')
async function verifyEmail(user: User, email = 'sarah@x.com') {
  await user.type(emailBox(), email)
  await user.click(within(fieldOf('Email')).getByRole('button', { name: 'Verify' }))
  await user.click(document.querySelectorAll('.eq-otp input')[0] as HTMLElement)
  await user.keyboard('123456')
  await user.click(within(document.querySelector('.modal-footer') as HTMLElement).getByRole('button', { name: 'Verify' }))
}

async function fillAll(user: User, opts: { skipPayment?: boolean } = {}) {
  await pickOptionFor(user, 'Intake', '20261 — Jan 2026')
  await user.type(screen.getByPlaceholderText('e.g. Sarah'), 'Sarah')
  await user.type(screen.getByPlaceholderText('e.g. Nakato'), 'Nakato')
  await user.type(screen.getByPlaceholderText('700 000 000'), '772 123-456')
  await verifyEmail(user)
  await pickOptionFor(user, 'Campus', 'Kampala')
  await pickOptionFor(user, 'Interested Programme', 'BBA (BBA)')
  await pickOptionFor(user, 'Fee Structure', 'App Fee (AF)')
  await pickOptionFor(user, 'Semester', 'Semester 1')
  await pickOptionFor(user, 'Batch Time', 'Morning')
  await pickOptionFor(user, 'Batch', 'B-26')
  if (opts.skipPayment) return
  await pickOptionFor(user, 'Payment Method', 'Cash')
  await pickOptionFor(user, 'Receipt Book', 'RB-CASH')
}

beforeEach(() => {
  query = new URLSearchParams()
  perms = { add: true, print: true }
  filingPerm = { add: true }
  enquiry = enquiryDetail
  push.mockReset(); openPdf.mockReset().mockResolvedValue(undefined); setFilingPrefill.mockReset(); scrolled.mockReset()
  intakeState.current = { data: intake, isLoading: false, isSuccess: true }
  for (const k of Object.keys(todayRates)) delete todayRates[k]
  todayRates.usd = { isLoading: false, isError: false, isSuccess: true, data: { exists: true, exRate: 3700 } }
  todayRates.ksh = { isLoading: false, isError: false, isSuccess: true, data: { exists: true, exRate: 28.5 } }
  byDate.current = { isLoading: false, isError: false, isSuccess: true, data: [] }
  create.mutate.mockClear(); create.isPending = false
  requestOtp.succeedWith({ challengeToken: 'c1', maskedEmail: 'sa***@x.com', expiryMinutes: 10 })
  verifyOtp.succeedWith({ verificationToken: 'v1', validityMinutes: 30 })
  requestOtp.mutate.mockClear(); verifyOtp.mutate.mockClear(); otpScopes.mockClear()
  create.succeedWith({ appRefNo: 'APP20261/5', paymentCode: 'APP20261', receiptNo: 1024, paymentGuid: 'pay1', exRate: 1, amountUsh: 50000 })
})

describe('Application Payment page: layout', () => {
  it('shows the title and today’s rates', () => {
    renderUi(<PaymentPage />)
    expect(screen.getByText('Stage 1 · Application Payment')).toBeInTheDocument()
    expect(screen.getByText('3,700.00')).toBeInTheDocument()
    expect(screen.getByText('28.50')).toBeInTheDocument()
  })

  it('starts with Uganda, +256, UGX and today’s date', () => {
    renderUi(<PaymentPage />)
    expect(shownIn('Country')).toBe('Uganda')
    expect(within(fieldOf('Phone')).getAllByRole('button')[0]).toHaveTextContent('+256')
    expect(screen.getByRole('button', { name: 'UGX' })).toBeInTheDocument()
    expect(fieldOf('Payment Date').querySelector('input')).toHaveValue(
      `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`)
  })

  it('says when no intake is open for admission', () => {
    intakeState.current = { data: null, isLoading: false, isSuccess: true }
    renderUi(<PaymentPage />)
    expect(shownIn('Intake')).toBe('No intake open for admission')
  })
})

describe('Application Payment page: form checks', () => {
  it('lists every required field when submitted empty, and scrolls to the first', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.click(submit())
    for (const msg of ['Intake is required', 'First Name is required', 'Last Name is required', 'Phone is required', 'Campus is required',
      'Programme is required', 'Fee Structure is required', 'Semester is required', 'Batch Time is required', 'Batch is required',
      'Payment Method is required', 'Receipt Book is required']) {
      expect(screen.getByText(msg)).toBeInTheDocument()
    }
    // Amount and Currency share one line under the amount box.
    expect(screen.getByText('Application Fee Amount is required')).toBeInTheDocument()
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ intakeGuid: 'Intake is required' }))
    expect(create.mutate).not.toHaveBeenCalled()
  })

  it('asks for the payment date when it is cleared', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.clear(fieldOf('Payment Date').querySelector('input') as HTMLInputElement)
    await user.click(screen.getByText('Remarks / Notes'))
    await user.click(submit())
    expect(screen.getByText('Payment Date is required')).toBeInTheDocument()
  })

  it('leaves Country empty when it is cleared, and asks for it on save', async () => {
    const { user } = renderUi(<PaymentPage />)
    expect(shownIn('Country')).toBe('Uganda')
    await user.click(within(fieldOf('Country')).getByLabelText('Clear selection'))
    expect(shownIn('Country')).toBe('-- Select Country --')
    await user.click(submit())
    expect(within(fieldOf('Country')).getByText('Country is required')).toBeInTheDocument()
  })

  it('asks for the bank when Payment Method is Bank', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user, { skipPayment: true })
    await pickOptionFor(user, 'Payment Method', 'Bank')
    await pickOptionFor(user, 'Receipt Book', 'RB-BANK')
    await user.click(submit())
    expect(errorUnder('Bank Name')).toBe('Bank Name is required')
  })

  it('an exemption switches off the payment fields and their checks', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Exemption Type', 'Staff child')
    expect(screen.getByText('Fee waived — exemption applied.')).toBeInTheDocument()
    expect(within(fieldOf('Payment Method')).getAllByRole('button')[0]).toBeDisabled()
    expect(within(fieldOf('Receipt Book')).getAllByRole('button')[0]).toBeDisabled()
    expect(amountBox()).toBeDisabled()
    await user.click(submit())
    expect(screen.queryByText('Payment Method is required')).not.toBeInTheDocument()
    expect(screen.queryByText('Receipt Book is required')).not.toBeInTheDocument()
  })

  it('limits first and last name together to 50 characters', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.type(screen.getByPlaceholderText('e.g. Sarah'), 'A'.repeat(30))
    await user.type(screen.getByPlaceholderText('e.g. Nakato'), 'B'.repeat(25))
    await user.click(submit())
    expect(screen.getByText('First and last name together must be 50 characters or fewer (now 56)')).toBeInTheDocument()
  })

  it('drops letters from the phone as they are typed, and rejects a phone with no digits', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.type(screen.getByPlaceholderText('700 000 000'), 'abc-')
    expect(screen.getByPlaceholderText('700 000 000')).toHaveValue('-')
    await user.click(submit())
    expect(screen.getByText('Phone must contain digits only')).toBeInTheDocument()
  })

  it('rejects a phone that starts with 0', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.type(screen.getByPlaceholderText('700 000 000'), '0772123456')
    await user.click(submit())
    expect(screen.getByText('Phone must not start with 0. Drop the leading 0; the country code is picked separately')).toBeInTheDocument()
  })

  it('requires an email, and will not send a code to a malformed one', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.click(submit())
    expect(screen.getByText('Email is required')).toBeInTheDocument()
    await user.type(emailBox(), 'sarah@')
    await user.click(within(fieldOf('Email')).getByRole('button', { name: 'Verify' }))
    expect(screen.getByText('Enter a valid email.')).toBeInTheDocument()
    expect(requestOtp.mutate).not.toHaveBeenCalled()
  })

  it('rejects an amount of 0', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.type(amountBox(), '0')
    await user.click(submit())
    expect(screen.getByText('Application Fee Amount must be greater than 0')).toBeInTheDocument()
  })

  it('won’t take a payment date in the future', async () => {
    const { user } = renderUi(<PaymentPage />)
    const box = fieldOf('Payment Date').querySelector('input') as HTMLInputElement
    await user.clear(box)
    await user.type(box, `0101${now.getFullYear() + 1}`)
    expect(screen.getByText('Payment date must be within the last 3 months and not in the future.')).toBeInTheDocument()
  })

  it('fills the amount from the programme’s application fee', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Campus', 'Kampala')
    await pickOptionFor(user, 'Interested Programme', 'BBA (BBA)')
    expect(amountBox()).toHaveValue('50000')
  })
})

describe('Application Payment page: dependent fields', () => {
  it('changing campus clears programme, fee structure, semester and batch', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await pickOptionFor(user, 'Campus', 'Mbarara')
    expect(shownIn('Interested Programme')).toBe('-- Select Programme --')
    expect(shownIn('Fee Structure')).toBe('-- Select Programme First --')
    expect(shownIn('Semester')).toBe('-- Select Programme First --')
    expect(shownIn('Batch')).toBe('-- Select Programme, Semester & Batch Time First --')
    expect(shownIn('Batch Time')).toBe('Morning')
  })

  it('changing programme clears fee structure, semester and batch', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(within(fieldOf('Interested Programme')).getByLabelText('Clear selection'))
    await pickOptionFor(user, 'Interested Programme', 'BBA (BBA)')
    expect(shownIn('Fee Structure')).toBe('-- Select Fee Structure --')
    expect(shownIn('Semester')).toBe('-- Select Semester --')
    expect(shownIn('Batch')).toBe('-- Select Programme, Semester & Batch Time First --')
  })

  it('changing batch time clears the batch', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await pickOptionFor(user, 'Batch Time', 'Evening')
    expect(shownIn('Batch')).toBe('-- Select Batch --')
    expect(shownIn('Semester')).toBe('Semester 1')
  })

  it('only offers receipt books for the payment method', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Payment Method', 'Cash')
    await user.click(within(fieldOf('Receipt Book')).getAllByRole('button')[0])
    const list = within(document.querySelector('.ss-drop') as HTMLElement)
    expect(list.getByTitle('RB-CASH')).toBeInTheDocument()
    expect(list.queryByTitle('RB-BANK')).not.toBeInTheDocument()
  })

  it('a different country switches the phone code', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Country', 'Kenya')
    expect(within(fieldOf('Phone')).getAllByRole('button')[0]).toHaveTextContent('+254')
  })
})

describe('Application Payment page: enquiry', () => {
  it('keeps Enquiry off until an intake is picked', () => {
    renderUi(<PaymentPage />)
    expect(within(fieldOf('Enquiry')).getAllByRole('button')[0]).toBeDisabled()
    expect(shownIn('Enquiry')).toBe('-- Select Intake First --')
  })

  it('picking an enquiry fills name, phone, email, country, campus and programme', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Intake', '20261 — Jan 2026')
    await pickOptionFor(user, 'Enquiry', 'Kamya Brian Ssali (EQ20261/7)')
    expect(screen.getByPlaceholderText('e.g. Sarah')).toHaveValue('Kamya')
    expect(screen.getByPlaceholderText('e.g. Nakato')).toHaveValue('Brian Ssali')
    expect(screen.getByPlaceholderText('700 000 000')).toHaveValue('772456789')
    expect(screen.getByPlaceholderText('applicant@email.com')).toHaveValue('kamya@x.com')
    expect(shownIn('Country')).toBe('Kenya')
    expect(shownIn('Campus')).toBe('Kampala')
    expect(shownIn('Interested Programme')).toBe('BBA (BBA)')
  })

  it('finds the country by name when the enquiry has no country id', async () => {
    enquiry = { ...enquiryDetail, countryGuid: '00000000-0000-0000-0000-000000000000', countryName: 'Kenya' }
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Intake', '20261 — Jan 2026')
    await pickOptionFor(user, 'Enquiry', 'Kamya Brian Ssali (EQ20261/7)')
    expect(shownIn('Country')).toBe('Kenya')
  })

  it('clearing the enquiry empties the fields it filled', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Intake', '20261 — Jan 2026')
    await pickOptionFor(user, 'Enquiry', 'Kamya Brian Ssali (EQ20261/7)')
    await user.click(within(fieldOf('Enquiry')).getByLabelText('Clear selection'))
    expect(screen.getByPlaceholderText('e.g. Sarah')).toHaveValue('')
    expect(screen.getByPlaceholderText('applicant@email.com')).toHaveValue('')
    expect(shownIn('Country')).toBe('Uganda')
    expect(shownIn('Campus')).toBe('-- Select Campus --')
  })

  it('opens on the enquiry from ?enquiryGuid= (Convert)', () => {
    query = new URLSearchParams('enquiryGuid=e1')
    renderUi(<PaymentPage />)
    expect(shownIn('Enquiry')).toBe('Kamya Brian Ssali (EQ20261/7)')
    expect(screen.getByPlaceholderText('e.g. Sarah')).toHaveValue('Kamya')
    expect(shownIn('Intake')).toBe('20261 — Jan 2026')
  })
})

describe('Application Payment page: exchange rates', () => {
  async function pickUsd(user: User) {
    await user.click(screen.getByRole('button', { name: 'UGX' }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('USD'))
  }

  it('says it’s checking the rate for the payment date', async () => {
    byDate.current = { isLoading: true, isError: false, isSuccess: false, data: undefined }
    const { user } = renderUi(<PaymentPage />)
    await pickUsd(user)
    expect(screen.getByText(/^Checking the USD rate for \d{2}\/\d{2}\/\d{4}…$/)).toBeInTheDocument()
  })

  it('shows the rate and the converted amount', async () => {
    byDate.current = { isLoading: false, isError: false, isSuccess: true, data: [{ currencyGuid: 'usd', exRate: 3712.5 }] }
    const { user } = renderUi(<PaymentPage />)
    await pickUsd(user)
    await user.type(amountBox(), '50')
    expect(screen.getByText(/Rate on .*: 1 USD = 3,712\.50 UGX · ≈ 185,625\.00 UGX/)).toBeInTheDocument()
  })

  it('blocks Submit when there is no rate for that date', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickUsd(user)
    expect(screen.getByText('No exchange rate for this currency on this date.')).toBeInTheDocument()
    expect(submit()).toBeDisabled()
  })

  it('keeps Submit on when the rate can’t be loaded', async () => {
    byDate.current = { isLoading: false, isError: true, isSuccess: false, data: undefined }
    const { user } = renderUi(<PaymentPage />)
    await pickUsd(user)
    expect(screen.getByText(/Couldn't load the exchange rate\. The server will still check it on save\./)).toBeInTheDocument()
    expect(submit()).toBeEnabled()
  })

  it('offers "Set KSH rate" when today’s KSH rate is missing', () => {
    todayRates.ksh = { isLoading: false, isError: false, isSuccess: true, data: { exists: false } }
    renderUi(<PaymentPage />)
    expect(screen.getByRole('button', { name: /Set KSH rate/ })).toBeInTheDocument()
  })

  it('asks for today’s USD rate straight away when it is missing', () => {
    todayRates.usd = { isLoading: false, isError: false, isSuccess: true, data: { exists: false } }
    renderUi(<PaymentPage />)
    expect(screen.getByRole('button', { name: /Set USD rate/ })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Exchange rate' })).toHaveTextContent('rate for usd')
  })

  it('"Set Exchange Rate" opens on the missing currency', async () => {
    todayRates.ksh = { isLoading: false, isError: false, isSuccess: true, data: { exists: false } }
    const { user } = renderUi(<PaymentPage />)
    await user.click(screen.getByRole('button', { name: /Set Exchange Rate/ }))
    expect(screen.getByRole('dialog', { name: 'Exchange rate' })).toHaveTextContent('rate for ksh')
  })

  it('"Set Exchange Rate" just notes that both rates are already set', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.click(screen.getByRole('button', { name: /Set Exchange Rate/ }))
    expect(screen.getByText('Today’s USD and KSH rates are already set.'.replace('’', "'"))).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Application Payment page: progress', () => {
  it('shows how much is filled, then "Ready to submit"', async () => {
    const { user } = renderUi(<PaymentPage />)
    // Country, currency and payment date start filled: 3 of 17.
    expect(screen.getByText('18% filled')).toBeInTheDocument()
    await fillAll(user)
    expect(screen.getByText('Ready to submit')).toBeInTheDocument()
  })

  it('the preview shows the picked labels', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Campus', 'Kampala')
    const row = screen.getByText('Campus', { selector: '.prev-lbl' }).parentElement as HTMLElement
    expect(row).toHaveTextContent('Kampala')
  })
})

describe('Application Payment page: saving', () => {
  it('sends the payment, with the date as dd/MMM/yyyy and the phone as digits only', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(create.mutate).toHaveBeenCalledWith(expect.objectContaining({
      enquiryGuid: null, studentName: 'Sarah Nakato', intakeGuid: 'in1', campusGuid: 'c1', programGuid: 'p1', semesterGuid: 's1',
      batchGuid: 'b1', batchTimeGuid: 'bt1', feeHdGuid: 'f1', countryGuid: 'ug', mobile: '772123456', email: 'sarah@x.com', emailVerificationToken: 'v1',
      exemptionTypeGuid: null, payDate: todayDmy, payType: 1, amount: 50000, currencyGuid: 'ugx', bankGuid: null, receiptBookGuid: 'rb1',
    }), expect.any(Object))
  })

  it('sends an exempted payment with no method, amount, currency or receipt book', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user, { skipPayment: true })
    await pickOptionFor(user, 'Exemption Type', 'Staff child')
    await user.click(submit())
    expect(create.mutate).toHaveBeenCalledWith(expect.objectContaining({
      exemptionTypeGuid: 'ex1', payType: null, amount: null, currencyGuid: null, receiptBookGuid: null,
    }), expect.any(Object))
  })

  it('shows "Payment Saved!", the receipt, and clears the form', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(screen.getByText('Payment Saved!')).toBeInTheDocument()
    expect(screen.getByText(/^APP20261\/5 has been recorded and a receipt generated below\./)).toBeInTheDocument()
    const receipt = screen.getByText('Generated Receipt').closest('.card') as HTMLElement
    for (const v of ['1024', 'APP20261', 'Sarah Nakato', 'BBA (BBA)', 'Kampala', '20261 — Jan 2026', '50000 UGX', '1.00', '50,000.00 UGX', 'Cash']) {
      expect(within(receipt).getByText(v)).toBeInTheDocument()
    }
    expect(screen.getByPlaceholderText('e.g. Sarah')).toHaveValue('')
  })

  it('mentions the confirmation email when one was entered', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(screen.getByText(/A confirmation is being sent to sarah@x.com — it can take up to about two minutes\./)).toBeInTheDocument()
  })

  it('prints the receipt', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    await user.click(screen.getByRole('button', { name: /Print Receipt/ }))
    expect(openPdf).toHaveBeenCalledWith(expect.any(Function), 'Receipt_1024.pdf')
  })

  it('offers Try again when the receipt service is down', async () => {
    openPdf.mockRejectedValueOnce(new AuthError('receipt_generation_failed', 'Receipt could not be generated.'))
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    await user.click(screen.getByRole('button', { name: /Print Receipt/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Receipt could not be generated. The receipt service may be temporarily unavailable.')
    await user.click(screen.getByRole('button', { name: /Try again/ }))
    expect(openPdf).toHaveBeenCalledTimes(2)
  })

  it('has no Print Receipt without the print permission', async () => {
    perms = { add: true }
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(screen.queryByRole('button', { name: /Print Receipt/ })).not.toBeInTheDocument()
  })

  it('"Proceed to Filing" hands the payment to Filing', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    await user.click(screen.getByRole('button', { name: /Proceed to Filing/ }))
    expect(setFilingPrefill).toHaveBeenCalledWith(expect.objectContaining({ paymentGuid: 'pay1', appRefNo: 'APP20261/5', studentName: 'Sarah Nakato', intakeCode: '20261' }))
    expect(push).toHaveBeenCalledWith('/admission/filing')
  })

  it('hides "Proceed to Filing" when the user can’t file', async () => {
    filingPerm = null
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(screen.queryByRole('button', { name: /Proceed to Filing/ })).not.toBeInTheDocument()
  })

  it.each([
    ['Payments are allowed for the current intake only.', 'Intake', 'Payments are allowed for the current intake only.'],
    ['This enquiry belongs to a previous intake.', 'Enquiry', 'This enquiry belongs to a previous intake. Clear the enquiry and enter the payment manually, or create a new enquiry in the current intake.'],
    ['Enquiry has already been converted.', 'Enquiry', 'Enquiry has already been converted. Pick another enquiry, or clear it and enter the payment manually.'],
  ])('puts "%s" under %s', async (msg, label, shown) => {
    create.failWith(msg)
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(errorUnder(label)).toBe(shown)
    expect(screen.queryByText("Couldn't Save Payment")).not.toBeInTheDocument()
  })

  it('puts "Currency not found" under the amount', async () => {
    create.failWith('Currency not found.')
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(screen.getByText('Currency not found.')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't Save Payment")).not.toBeInTheDocument()
  })

  it('shows "Couldn\'t Save Payment" for any other error', async () => {
    create.failWith('Applicant already exists for this intake.')
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(screen.getByText("Couldn't Save Payment")).toBeInTheDocument()
    expect(screen.getByText('Applicant already exists for this intake.')).toBeInTheDocument()
  })

  it('falls back to "Failed to save payment. Please try again." with no message', async () => {
    create.failWith('')
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    expect(screen.getByText('Failed to save payment. Please try again.')).toBeInTheDocument()
  })

  it('shows "Saving…" and can’t be clicked again while saving', () => {
    create.isPending = true
    renderUi(<PaymentPage />)
    expect(screen.getByRole('button', { name: /Saving…/ })).toBeDisabled()
  })

  it('has no Submit without the add permission', () => {
    perms = {}
    renderUi(<PaymentPage />)
    expect(screen.queryByRole('button', { name: /Save Payment/ })).not.toBeInTheDocument()
  })
})

describe('Application Payment page: leaving and clearing', () => {
  it('asks before leaving with unsaved changes, and stays if told to', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.type(screen.getByPlaceholderText('e.g. Sarah'), 'S')
    await user.click(screen.getByRole('button', { name: /Cancel \/ Close/ }))
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toHaveTextContent('If you leave this page now, they\'ll be lost.')
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('e.g. Sarah')).toHaveValue('S')
    expect(push).not.toHaveBeenCalled()
  })

  it('leaves for the dashboard once confirmed', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.type(screen.getByPlaceholderText('e.g. Sarah'), 'S')
    await user.click(screen.getByRole('button', { name: /Cancel \/ Close/ }))
    await user.click(screen.getByRole('button', { name: 'Discard & leave' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/admission/dashboard'))
  })

  it('leaves straight away when nothing has been entered', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.click(screen.getByRole('button', { name: /Cancel \/ Close/ }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => expect(push).toHaveBeenCalledWith('/admission/dashboard'))
  })

  it('Clear puts Uganda back after Country was cleared', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.click(within(fieldOf('Country')).getByLabelText('Clear selection'))
    await user.click(screen.getByRole('button', { name: /Clear$/ }))
    expect(shownIn('Country')).toBe('Uganda')
  })

  it('Clear after picking another country puts Uganda back', async () => {
    const { user } = renderUi(<PaymentPage />)
    await pickOptionFor(user, 'Country', 'Kenya')
    expect(shownIn('Country')).toBe('Kenya')
    await user.click(screen.getByRole('button', { name: /Clear$/ }))
    expect(shownIn('Country')).toBe('Uganda')
  })

  it('Clear resets the form, the receipt and the messages', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    await user.click(submit())
    await user.click(screen.getByRole('button', { name: /Continue/ }))
    await user.click(screen.getByRole('button', { name: /Clear$/ }))
    expect(screen.queryByText('Generated Receipt')).not.toBeInTheDocument()
    expect(screen.getByText('Live Application Preview')).toBeInTheDocument()
  })
})

describe('Application Payment page: email verification', () => {
  it('walk-in: Save stays off until the email is verified, through the payment endpoints', async () => {
    const { user } = renderUi(<PaymentPage />)
    await user.type(emailBox(), 'sarah@x.com')
    expect(submit()).toBeDisabled()
    expect(screen.getByText('Verify the applicant’s email to enable saving.')).toBeInTheDocument()
    await user.clear(emailBox())
    expect(submit()).toBeEnabled()
    await verifyEmail(user)
    expect(otpScopes.mock.calls.every(([scope]) => scope === 'application-payments')).toBe(true)
    expect(verifyOtp.mutate).toHaveBeenCalledWith({ email: 'sarah@x.com', challengeToken: 'c1', otp: '123456' }, expect.any(Object))
    expect(submit()).toBeEnabled()
    expect(screen.queryByText('Verify the applicant’s email to enable saving.')).toBeNull()
  })

  it('changing a verified email drops the verification', async () => {
    const { user } = renderUi(<PaymentPage />)
    await verifyEmail(user)
    await user.type(emailBox(), 'm')
    expect(emailBox()).toHaveValue('sarah@x.comm')
    expect(submit()).toBeDisabled()
  })

  it('a linked enquiry needs no code and sends no token', async () => {
    query = new URLSearchParams('enquiryGuid=e1')
    const { user } = renderUi(<PaymentPage />)
    expect(emailBox()).toHaveValue('kamya@x.com')
    expect(within(fieldOf('Email')).queryByRole('button', { name: 'Verify' })).toBeNull()
    expect(submit()).toBeEnabled()
    await pickOptionFor(user, 'Fee Structure', 'App Fee (AF)')
    await pickOptionFor(user, 'Semester', 'Semester 1')
    await pickOptionFor(user, 'Batch Time', 'Morning')
    await pickOptionFor(user, 'Batch', 'B-26')
    await pickOptionFor(user, 'Payment Method', 'Cash')
    await pickOptionFor(user, 'Receipt Book', 'RB-CASH')
    create.failWith('The enquiry email has not been verified. Please complete OTP verification first.')
    await user.click(submit())
    expect(create.mutate).toHaveBeenCalledWith(expect.objectContaining({ enquiryGuid: 'e1', email: 'kamya@x.com', emailVerificationToken: null }), expect.any(Object))
    expect(errorUnder('Enquiry')).toMatch(/Create the enquiry again from the enquiry form/)
  })

  it('a refused token asks for the email to be verified again', async () => {
    const { user } = renderUi(<PaymentPage />)
    await fillAll(user)
    create.failWith('Email is not verified. Please complete OTP verification before submitting.')
    await user.click(submit())
    expect(errorUnder('Email')).toMatch(/^Email is not verified/)
    expect(submit()).toBeDisabled()
  })
})
