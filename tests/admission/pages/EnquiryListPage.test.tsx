// Enquiry List: part 3 "Pages"
// (docs/admission-unit-tests/1-enquiry/ENQUIRY_LIST_UNIT_TESTS.md).
// The Enquiry Details pop-up has its own tests; here it is a stand-in.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { fakeMutation, renderUi } from '../../helpers/ui'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const list: { data: unknown; isLoading: boolean } = { data: undefined, isLoading: false }
const counts: { data: unknown } = { data: undefined }
const listCalls: unknown[][] = []
const countCalls: unknown[] = []
vi.mock('@/hooks/admission/useEnquiries', () => ({
  useEnquiries: (...a: unknown[]) => { listCalls.push(a); return list },
  useEnquiryCounts: (f: unknown) => { countCalls.push(f); return counts },
  useUpdateEnquiry: () => fakeMutation(),
}))
vi.mock('@/hooks/admission/useEnquirySourceMasters', () => ({
  useEnquirySourceMastersDropdown: () => ({ data: [{ enquirySourceGuid: 'src1', enquirySourceName: 'Instagram' }], isLoading: false }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  // Campus c1 has its own programme.
  useProgramDropdown: (_f?: string, _e?: boolean, campus?: string) => ({ data: campus === 'c1' ? [{ programGuid: 'p2', programName: 'Law', programCode: 'LLB' }] : [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }], isLoading: false }),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [{ intakeGuid: 'in1', intakeCode: '20261', description: 'Jan 2026' }], isLoading: false }),
}))
vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Kampala' }], isLoading: false }),
}))
vi.mock('@/hooks/config/useEnquiryStatuses', () => ({
  useEnquiryStatusesDropdown: () => ({ data: [{ enquiryStatusGuid: 'st1', enquiryStatusName: 'Pending' }], isLoading: false }),
}))
let perms: Record<string, boolean> = {}
let paymentPerm: { add: boolean } | null = null
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms, useMenuPagePermissions: () => paymentPerm }))
vi.mock('@/components/modals/admission/EnquiryAssignModal', () => ({
  EnquiryAssignModal: (p: { enquiryGuid: string | null; canAssign: boolean }) => <div role="dialog" aria-label="Enquiry Details">{p.enquiryGuid} · assign {String(p.canAssign)}</div>,
}))
vi.mock('@/components/modals/admission/EnquiryFormModal', () => ({ EnquiryFormModal: () => null }))

import EnquiryListPage from '@/app/admission/enquiry-list/page'

const row = {
  enquiryGuid: 'e1', enquiryCode: 'EQ20261/12', studentName: 'Kamya Brian', mobile: '772456789', mobileDialCode: '+256', email: 'kamya@x.com',
  emailVerified: false, programGuid: 'p1', programName: null, enquirySourceName: null, sourceName: null, enquiryDate: '2026-12-01T08:00:00',
  enquiryStatusName: ' ', enquiryStatusGuid: 'st1',
}
const last = () => listCalls.at(-1)!
const lastCounts = () => countCalls.at(-1)
const pick = async (user: ReturnType<typeof renderUi>['user'], trigger: RegExp, option: string) => {
  await user.click(screen.getByRole('button', { name: trigger }))
  await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle(option))
}

beforeEach(() => {
  listCalls.length = 0; countCalls.length = 0
  perms = { edit: true }
  paymentPerm = { add: true }
  push.mockReset()
  Object.assign(list, { data: { items: [row], totalCount: 1 }, isLoading: false })
  counts.data = { totalCount: 11234, convertedCount: 900, pendingFollowUpCount: 45, closedCount: 3 }
})

describe('Enquiry List page', () => {
  it('shows the four count cards', () => {
    renderUi(<EnquiryListPage />)
    for (const n of ['11,234', '900', '45', '3']) expect(screen.getByText(n)).toBeInTheDocument()
  })

  it('shows "—" on the cards until the counts arrive', () => {
    counts.data = undefined
    renderUi(<EnquiryListPage />)
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(5)
  })

  it('fills in a missing programme or status name from the masters, and flags an unverified email', () => {
    renderUi(<EnquiryListPage />)
    expect(screen.getByText('BBA')).toBeInTheDocument()
    expect(screen.getByText('Pending', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email not verified')).toBeInTheDocument()
    expect(screen.getByText('2026-12-01')).toBeInTheDocument()
  })

  it('waits for 2 characters, then sends the search to the list and the counts', async () => {
    const { user } = renderUi(<EnquiryListPage />)
    const box = screen.getByPlaceholderText('Search enquiries…')
    await user.type(box, 'K')
    expect(last()[2]).toBe('')
    await user.type(box, 'a')
    expect(last()[2]).toBe('Ka')
    expect(lastCounts()).toEqual(expect.objectContaining({ search: 'Ka' }))
  })

  it('sends campus, intake and status to the list; the counts leave status out', async () => {
    const { user } = renderUi(<EnquiryListPage />)
    await pick(user, /All Campuses/, 'Kampala')
    await pick(user, /All Intakes/, '20261 — Jan 2026')
    await pick(user, /All Statuses/, 'Pending')
    expect(last()).toEqual([1, 10, '', 'st1', 'in1', { programGuid: undefined, campusGuid: 'c1', enquirySourceName: undefined }])
    expect(lastCounts()).toEqual({ intakeGuid: 'in1', search: undefined, programGuid: undefined, campusGuid: 'c1', enquirySourceName: undefined })
  })

  it('Campus filters the list, narrows the Programme options and clears the picked Programme', async () => {
    const { user } = renderUi(<EnquiryListPage />)
    await user.click(screen.getByText('Programme Interest', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'BBA (BBA)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    await user.click(screen.getByRole('button', { name: /All Campuses/ }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Kampala'))
    expect(last()[5]).toMatchObject({ programGuid: undefined, campusGuid: 'c1' })
    expect(screen.getByText('BBA', { selector: 'td, td *' })).toBeInTheDocument()
    await user.click(screen.getByText('Programme Interest', { selector: 'th' }))
    expect(screen.queryByRole('radio', { name: 'BBA (BBA)' })).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Law (LLB)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last()[5]).toMatchObject({ programGuid: 'p2', campusGuid: 'c1' })
  })

  it('filters by channel using the source’s name', async () => {
    const { user } = renderUi(<EnquiryListPage />)
    await user.click(screen.getByText('Channel', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'Instagram' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last()[5]).toEqual(expect.objectContaining({ enquirySourceName: 'Instagram' }))
    expect(lastCounts()).toEqual(expect.objectContaining({ enquirySourceName: 'Instagram' }))
  })

  it('Convert opens Application Payment, only when the user can add payments', async () => {
    const { user, unmount } = renderUi(<EnquiryListPage />)
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: /Convert/ }))
    expect(push).toHaveBeenCalledWith('/admission/payment?enquiryGuid=e1')
    unmount()
    paymentPerm = { add: false }
    const again = renderUi(<EnquiryListPage />)
    await again.user.click(document.querySelector('.act-trigger') as HTMLElement)
    expect(screen.queryByRole('button', { name: /Convert/ })).not.toBeInTheDocument()
  })

  it.each([
    [{ edit: true }, 'true'],
    [{ assign: true }, 'true'],
    [{}, 'false'],
  ])('View opens the enquiry; with %o the user can assign: %s', async (p, can) => {
    perms = p
    const { user } = renderUi(<EnquiryListPage />)
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: /View/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent(`e1 · assign ${can}`)
  })

  it('pages with Previous / Next', async () => {
    Object.assign(list, { data: { items: [row], totalCount: 25 } })
    const { user } = renderUi(<EnquiryListPage />)
    expect(screen.getByText(/Page 1 of 3 · 25 enquiries/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(last()[0]).toBe(2)
  })

  it('offers "Clear filters" when a filter hides everything', async () => {
    Object.assign(list, { data: { items: [], totalCount: 0 } })
    const { user } = renderUi(<EnquiryListPage />)
    await pick(user, /All Campuses/, 'Kampala')
    expect(screen.getByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(last()[5]).toEqual(expect.objectContaining({ campusGuid: undefined }))
  })

  it('shows the title, the card labels and the "Enquiry Register" table with its count', () => {
    Object.assign(list, { data: { items: [row], totalCount: 1234 } })
    renderUi(<EnquiryListPage />)
    expect(screen.getByRole('heading', { name: 'Enquiry List' })).toBeInTheDocument()
    for (const l of ['Total Enquiries', 'Converted', 'Pending Follow-up', 'Closed']) expect(screen.getByText(l)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Enquiry Register' })).toBeInTheDocument()
    expect(screen.getByText('1,234 total')).toBeInTheDocument()
  })

  it('shows each column of a row: ref, name, phone, email ✓, programme, channel, date and status', () => {
    Object.assign(list, { data: { items: [{ ...row, emailVerified: true, programGuid: null, enquirySourceName: 'Instagram', enquiryStatusName: 'Pending' }], totalCount: 1 } })
    renderUi(<EnquiryListPage />)
    const cells = [...document.querySelectorAll('tbody tr td')].map(td => td.textContent?.trim())
    expect(cells.slice(1)).toEqual(['EQ20261/12', 'Kamya Brian', '+256 772456789', 'kamya@x.com', '—', 'Instagram', '2026-12-01', 'Pending'])
    expect(screen.getByLabelText('Email verified')).toBeInTheDocument()
  })

  it('shows "—" for a missing channel and status', () => {
    Object.assign(list, { data: { items: [{ ...row, enquiryStatusName: null, enquiryStatusGuid: null }], totalCount: 1 } })
    renderUi(<EnquiryListPage />)
    const cells = [...document.querySelectorAll('tbody tr td')].map(td => td.textContent?.trim())
    expect(cells.at(-3)).toBe('—')
    expect(cells.at(-1)).toBe('—')
  })

  it.each([
    ['Programme Interest', 'BBA (BBA)', 5, { programGuid: 'p1' }],
    ['Status', 'Pending', 3, 'st1'],
  ])('filters with the %s column filter', async (col, option, argIndex, expected) => {
    const { user } = renderUi(<EnquiryListPage />)
    await user.click(screen.getByText(col, { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: option }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    if (typeof expected === 'string') expect(last()[argIndex]).toBe(expected)
    else expect(last()[argIndex]).toEqual(expect.objectContaining(expected))
    expect(last()[0]).toBe(1)
  })

  it('turns Previous off on page 1 and Next off on the last page', async () => {
    Object.assign(list, { data: { items: [row], totalCount: 45 } })
    const { user } = renderUi(<EnquiryListPage />)
    expect(screen.getByText(/Page 1 of 5 · 45 enquiries/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Previous/ })).toBeDisabled()
    for (let i = 0; i < 4; i++) await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(screen.getByText(/Page 5 of 5/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Next/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Previous/ })).toBeEnabled()
  })

  it('hides the pager when there are no enquiries', () => {
    // The page count never drops below 1, but with 0 enquiries the pager line isn't shown at all.
    Object.assign(list, { data: { items: [], totalCount: 0 } })
    renderUi(<EnquiryListPage />)
    expect(screen.queryByText(/Page \d+ of/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Next/ })).not.toBeInTheDocument()
  })
})
