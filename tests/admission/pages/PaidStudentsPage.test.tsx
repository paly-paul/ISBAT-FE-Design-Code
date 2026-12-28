// Paid Students: part 3 "Pages"
// (docs/admission-unit-tests/3-records/APPLICATION_PAYMENT_STATUS_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import { renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

type Query = { data: unknown; isLoading: boolean; isFetching: boolean; isPlaceholderData: boolean; isError: boolean; error: unknown }
const paid: Query = { data: undefined, isLoading: false, isFetching: false, isPlaceholderData: false, isError: false, error: null }
const paidCalls: Record<string, unknown>[] = []
vi.mock('@/hooks/admission/usePaidStudents', () => ({
  usePaidStudents: (f: Record<string, unknown>) => { paidCalls.push(f); return paid },
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [
    { intakeGuid: 'in0', intakeCode: '20252', description: 'Sep 2025', currentAdmissionIntake: false },
    { intakeGuid: 'in1', intakeCode: '20261', description: 'Jan 2026', currentAdmissionIntake: true },
  ] }),
}))
const programListOn: boolean[] = []
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: (_s: unknown, on: boolean) => { programListOn.push(on); return { data: [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }], isLoading: false } },
}))
let perms: Record<string, boolean> = { print: true }
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))
const openPdf = vi.fn(async (..._a: unknown[]) => {})
vi.mock('@/lib/openPdf', () => ({ openPdfInNewTab: (...a: unknown[]) => openPdf(...a) }))

import PaidStudentsPage from '@/app/admission/paid-students/page'

const row = {
  paymentGuid: 'pay1', appRefNo: ' APP20261/4 ', studentName: ' Nakato Sarah ', email: 'nakato@x.com', mobile: 256772000111,
  programGuid: 'p1', programName: 'BBA', campusGuid: 'c1', campusName: 'Kampala', amount: 50, currencyGuid: 'usd',
  currencyName: 'USD', amountUsh: 185000, payDate: '2026-12-01T00:00:00', receiptNo: 9012, paymentKind: 'Paid',
  isExempted: false, exemptionTypeGuid: null, exemptionTypeName: null, stage: 2, stageName: 'Application in progress', formStep: 'Qualifications',
}
const exempted = { ...row, paymentGuid: 'pay2', appRefNo: 'APP20261/5', payDate: '2026-12-03T00:00:00', studentName: 'Okello', amount: null, currencyGuid: null, receiptNo: null, isExempted: true, paymentKind: 'Exempted', exemptionTypeName: 'Staff child', stage: 7, stageName: 'Registered', formStep: null }

const last = () => paidCalls.at(-1)!

beforeEach(() => {
  paidCalls.length = 0; programListOn.length = 0
  perms = { print: true }
  openPdf.mockReset().mockResolvedValue(undefined)
  Object.assign(paid, { data: { items: [row, exempted], totalCount: 2 }, isLoading: false, isFetching: false, isPlaceholderData: false, isError: false, error: null })
})

describe('Paid Students page', () => {
  it('starts on the current admission intake, paid payments only, page 1', async () => {
    renderUi(<PaidStudentsPage />)
    await waitFor(() => expect(last()).toEqual(expect.objectContaining({ intakeGuid: 'in1', paymentKind: 'Paid', page: 1, pageSize: 10 })))
    expect(screen.getByText('20261 — Jan 2026 (current admission)')).toBeInTheDocument()
  })

  it('shows the count and trims stray spaces from stored values', () => {
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('2 applicants')).toBeInTheDocument()
    expect(screen.getByText('APP20261/4')).toBeInTheDocument()
    expect(screen.getByText('Nakato Sarah')).toBeInTheDocument()
  })

  it('says "1 applicant" for a single row', () => {
    Object.assign(paid, { data: { items: [row], totalCount: 1 } })
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('1 applicant')).toBeInTheDocument()
  })

  it('shows a foreign amount with its shilling figure, and the form step while in progress', () => {
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('50 USD')).toBeInTheDocument()
    expect(screen.getByText('≈ UGX 185,000')).toBeInTheDocument()
    expect(screen.getByText('Qualifications')).toBeInTheDocument()
    expect(screen.getByText('01 Dec 2026')).toBeInTheDocument()
  })

  it('marks an exempted payment and offers no receipt for it', () => {
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('Exempted · Staff child')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Print receipt/ })).toHaveLength(1)
    expect(screen.getByTitle('Exempted — no receipt')).toBeInTheDocument()
  })

  it('prints the receipt', async () => {
    const { user } = renderUi(<PaidStudentsPage />)
    await user.click(screen.getByRole('button', { name: 'Print receipt 9012 for Nakato Sarah' }))
    expect(openPdf).toHaveBeenCalledWith(expect.any(Function), 'Receipt_9012.pdf')
  })

  it('says to try again when Finance can’t make the receipt', async () => {
    openPdf.mockRejectedValueOnce(new AuthError('receipt_generation_failed', 'x'))
    const { user } = renderUi(<PaidStudentsPage />)
    await user.click(screen.getByRole('button', { name: /Print receipt/ }))
    expect(await screen.findByText('The receipt couldn’t be generated just now. Please try again in a moment.')).toBeInTheDocument()
  })

  it('blocks printing without the print permission, and says why', async () => {
    perms = {}
    const { user } = renderUi(<PaidStudentsPage />)
    await user.click(screen.getByRole('button', { name: /Print receipt/ }))
    expect(openPdf).not.toHaveBeenCalled()
    expect(screen.getByText('You don’t have permission to print receipts. Ask an administrator to grant it.')).toBeInTheDocument()
  })

  it('searches after the user stops typing, from page 1', async () => {
    const { user } = renderUi(<PaidStudentsPage />)
    await user.type(screen.getByLabelText('Search'), '  nakato ')
    await waitFor(() => expect(last()).toEqual(expect.objectContaining({ searchTerm: 'nakato', page: 1 })))
  })

  it('filters by stage and payment kind', async () => {
    const { user } = renderUi(<PaidStudentsPage />)
    await user.click(screen.getByRole('button', { name: /All stages/ }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Registered'))
    expect(last()).toEqual(expect.objectContaining({ stage: 7 }))
    await user.click(screen.getByRole('button', { name: /^Paid$/ }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Paid & Exempted'))
    expect(last()).toEqual(expect.objectContaining({ paymentKind: 'All' }))
  })

  it('filters by programme name from the column filter', async () => {
    const { user } = renderUi(<PaidStudentsPage />)
    await user.click(screen.getByText('Programme · Campus'))
    await user.click(screen.getByRole('radio', { name: 'BBA (BBA)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last()).toEqual(expect.objectContaining({ programName: 'BBA', page: 1 }))
  })

  it('shows "No data yet" with no rows and no filters', () => {
    Object.assign(paid, { data: { items: [], totalCount: 0 } })
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('No data yet')).toBeInTheDocument()
  })

  it('offers "Clear filters" when filters hide every row, and clearing resets them', async () => {
    Object.assign(paid, { data: { items: [], totalCount: 0 } })
    const { user } = renderUi(<PaidStudentsPage />)
    await user.click(screen.getByRole('button', { name: /All stages/ }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Rejected'))
    expect(screen.getByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(last()).toEqual(expect.objectContaining({ stage: undefined, paymentKind: 'Paid', page: 1 }))
  })

  it('shows the server’s message when the list fails to load', () => {
    Object.assign(paid, { data: undefined, isError: true, error: new Error('Intake not found.') })
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText(/Intake not found\./)).toBeInTheDocument()
  })

  it('shows the title, the four filters and the "Applicants" table with its columns', () => {
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('Paid Students', { selector: '.pg-title' })).toBeInTheDocument()
    for (const l of ['Intake', 'Payment', 'Application Stage', 'Search']) expect(screen.getByText(l, { selector: '.lbl' })).toBeInTheDocument()
    expect(screen.getByText('Applicants', { selector: '.card-title' })).toBeInTheDocument()
    const heads = [...document.querySelectorAll('thead th')].map(th => th.textContent?.trim() ?? '')
    for (const h of ['Ref No', 'Student', 'Programme · Campus', 'Amount', 'Paid On', 'Receipt No', 'Payment', 'Stage']) expect(heads.some(t => t.startsWith(h))).toBe(true)
  })

  it('shows the student’s email and mobile under the name, and "Unnamed" with no name', () => {
    Object.assign(paid, { data: { items: [row, { ...exempted, studentName: '  ', email: null, mobile: null }], totalCount: 2 } })
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('nakato@x.com · 256772000111')).toBeInTheDocument()
    expect(screen.getByText('Unnamed')).toBeInTheDocument()
  })

  it('shows "—" for an exempted amount, and no "≈ UGX" line for a shilling payment', () => {
    Object.assign(paid, { data: { items: [{ ...row, amount: 50000, currencyName: 'Uganda Shilling', amountUsh: 50000 }, exempted], totalCount: 2 } })
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('50,000 Uganda Shilling')).toBeInTheDocument()
    expect(screen.queryByText(/≈ UGX/)).not.toBeInTheDocument()
    const exemptedAmount = document.querySelectorAll('tbody tr')[1].querySelectorAll('td')[4]
    expect(exemptedAmount.textContent).toBe('—')
  })

  it('shows "—" for a missing or invalid payment date', () => {
    Object.assign(paid, { data: { items: [{ ...row, payDate: 'not a date' }, { ...exempted, payDate: null }], totalCount: 2 } })
    renderUi(<PaidStudentsPage />)
    for (const tr of document.querySelectorAll('tbody tr')) expect(tr.querySelectorAll('td')[5].textContent).toBe('—')
  })

  it('explains a missing receipt that wasn’t an exemption', () => {
    Object.assign(paid, { data: { items: [{ ...row, receiptNo: null }], totalCount: 1 } })
    renderUi(<PaidStudentsPage />)
    expect(screen.queryByRole('button', { name: /Print receipt/ })).not.toBeInTheDocument()
    expect(screen.getByTitle('No receipt was issued for this payment')).toBeInTheDocument()
  })

  it.each([
    [1, 'badge-grey'], [2, 'badge-blue'], [3, 'badge-amber'], [4, 'badge-cyan'], [5, 'badge-purple'], [6, 'badge-red'], [7, 'badge-green'],
  ])('colours stage %i %s', (stage, cls) => {
    Object.assign(paid, { data: { items: [{ ...exempted, stage, stageName: `Stage ${stage}` }], totalCount: 1 } })
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText(`Stage ${stage}`, { selector: '.badge' })).toHaveClass(cls)
  })

  it('lists only exempted payments when Payment is "Exempted"', async () => {
    const { user } = renderUi(<PaidStudentsPage />)
    await user.click(screen.getByRole('button', { name: /^Paid$/ }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Exempted'))
    expect(last()).toEqual(expect.objectContaining({ paymentKind: 'Exempted', page: 1 }))
  })

  it('keeps the intake when "Clear filters" resets the rest', async () => {
    Object.assign(paid, { data: { items: [], totalCount: 0 } })
    const { user } = renderUi(<PaidStudentsPage />)
    await waitFor(() => expect(last().intakeGuid).toBe('in1'))
    await user.click(screen.getByRole('button', { name: /^Paid$/ }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Exempted'))
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(last()).toEqual(expect.objectContaining({ intakeGuid: 'in1', paymentKind: 'Paid' }))
  })

  it('falls back to "Could not load the paid students." with no message', () => {
    Object.assign(paid, { data: undefined, isError: true, error: new Error('') })
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText(/Could not load the paid students\./)).toBeInTheDocument()
  })

  it('spins the printer and turns the other printers off while a receipt opens', async () => {
    let finish = () => {}
    openPdf.mockReturnValueOnce(new Promise<void>(r => { finish = r }))
    Object.assign(paid, { data: { items: [row, { ...row, paymentGuid: 'pay3', receiptNo: 9013, studentName: 'Atim' }], totalCount: 2 } })
    const { user } = renderUi(<PaidStudentsPage />)
    const [first, second] = screen.getAllByRole('button', { name: /Print receipt/ })
    await user.click(first)
    expect(first.querySelector('.spin')).not.toBeNull()
    expect(second).toBeDisabled()
    await act(async () => { finish() })
    expect(second).toBeEnabled()
  })

  it.each([
    [new Error('Receipt book closed.'), 'Receipt book closed.'],
    [new Error(''), 'Could not load the receipt.'],
  ])('shows any other receipt error (%s)', async (err, shown) => {
    openPdf.mockRejectedValueOnce(err)
    const { user } = renderUi(<PaidStudentsPage />)
    await user.click(screen.getByRole('button', { name: /Print receipt/ }))
    expect(await screen.findByText(shown)).toBeInTheDocument()
  })

  it('loads the programme list only once its filter is opened', async () => {
    const { user } = renderUi(<PaidStudentsPage />)
    expect(programListOn.at(-1)).toBe(false)
    await user.click(screen.getByText('Programme · Campus'))
    expect(programListOn.at(-1)).toBe(true)
  })

  it('shows the programme as "code — name", ignoring stray spaces', () => {
    Object.assign(paid, { data: { items: [{ ...row, programCode: ' BBA22 ', programName: ' BBA ' }], totalCount: 1 } })
    renderUi(<PaidStudentsPage />)
    expect(screen.getByText('BBA22 — BBA')).toBeInTheDocument()
  })
})
