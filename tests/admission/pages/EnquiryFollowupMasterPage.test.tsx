// Enquiry Followup Master: part 3 "Pages"
// (docs/admission-unit-tests/1-enquiry/ENQUIRY_FOLLOWUP_MASTER_UNIT_TESTS.md).
// The two pop-ups have their own tests; here they are stand-ins.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { fakeMutation, renderUi } from '../../helpers/ui'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const paged: { data: unknown; isLoading: boolean; isFetching: boolean } = { data: undefined, isLoading: false, isFetching: false }
const all: { data: unknown; isLoading: boolean } = { data: undefined, isLoading: false }
const pagedCalls: unknown[][] = []
const allCalls: unknown[][] = []
const scopes: string[] = []
vi.mock('@/hooks/admission/useEnquiryFollowUps', () => ({
  useEnquiryFollowUps: (...a: unknown[]) => { pagedCalls.push(a); return paged },
  useAllEnquiryFollowUps: (...a: unknown[]) => { allCalls.push(a); return all },
  useCreateEnquiryFollowUp: (s: string) => { scopes.push('create:' + s); return fakeMutation() },
}))
vi.mock('@/hooks/admission/useEnquiries', () => ({
  useUpdateEnquiry: (s: string) => { scopes.push('update:' + s); return fakeMutation() },
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  // Campus c1 has its own programme.
  useProgramDropdown: (_f?: string, _e?: boolean, campus?: string) => ({ data: campus === 'c1' ? [{ programGuid: 'p2', programName: 'Law', programCode: 'LLB' }] : [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }], isLoading: false }),
}))
vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Kampala' }], isLoading: false }),
}))
vi.mock('@/hooks/config/useEnquiryStatuses', () => ({
  useEnquiryStatusesDropdown: () => ({ data: [{ enquiryStatusGuid: 'st1', enquiryStatusName: 'Pending', enquiryStatusCode: 'PND' }, { enquiryStatusGuid: 'st2', enquiryStatusName: 'Closed', enquiryStatusCode: 'CLS' }], isLoading: false }),
}))
vi.mock('@/hooks/config/useFollowUpStatuses', () => ({
  useFollowUpStatusesDropdown: () => ({ data: [{ followUpStatusGuid: 'f1', followUpStatusName: 'Call back', followUpStatusCode: 'CB' }, { followUpStatusGuid: 'f2', followUpStatusName: 'No answer', followUpStatusCode: 'NA' }], isLoading: false }),
}))
vi.mock('@/hooks/admission/useEnquirySourceMasters', () => ({
  useEnquirySourceMastersDropdown: () => ({ data: [{ enquirySourceGuid: 'src1', enquirySourceName: 'Instagram' }], isLoading: false }),
}))
let perms: Record<string, boolean> = {}
let paymentPerm: { add: boolean } | null = null
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms, useMenuPagePermissions: () => paymentPerm }))
vi.mock('@/components/modals/admission/EnquiryAssignModal', () => ({
  EnquiryAssignModal: (p: { isOpen: boolean; enquiryGuid: string | null; canAssign: boolean; scope: string }) =>
    p.isOpen ? <div role="dialog" aria-label="Enquiry Details">{p.enquiryGuid} · assign {String(p.canAssign)} · {p.scope}</div> : null,
}))
vi.mock('@/components/modals/admission/NewFollowUpLogModal', () => ({
  NewFollowUpLogModal: (p: { isOpen: boolean; initialData: { enquiryCode: string } | null }) =>
    p.isOpen ? <div role="dialog" aria-label="New Follow-up">{p.initialData ? p.initialData.enquiryCode : 'pick an enquiry'}</div> : null,
}))

import EnquiryFollowupMasterPage from '@/app/admission/enquiry-followup-master/page'

const mk = (n: number, extra: Record<string, unknown> = {}) => ({
  enquiryGuid: 'e' + n, enquiryCode: 'EQ20261/' + n, studentName: 'Student ' + n, programGuid: null, programName: null,
  enquiryStatusName: 'Pending', followUpStatusName: 'Call back', enquirySourceName: 'Instagram', nextFollowDate: null, ...extra,
})
const lastPaged = () => pagedCalls.at(-1)!
const lastAll = () => allCalls.at(-1)!
async function filter(user: ReturnType<typeof renderUi>['user'], column: string, option: string) {
  await user.click(screen.getByText(column, { selector: 'th' }))
  await user.click(await screen.findByRole('checkbox', { name: option }))
  await user.click(screen.getByRole('button', { name: 'OK' }))
}

beforeEach(() => {
  pagedCalls.length = 0; allCalls.length = 0; scopes.length = 0
  perms = { add: true, assign: true }
  paymentPerm = { add: true }
  push.mockReset()
  Object.assign(paged, { data: { items: [mk(1)], totalCount: 37 }, isLoading: false, isFetching: false })
  Object.assign(all, { data: [mk(1), mk(2, { enquiryStatusName: 'pending (pnd)' }), mk(3, { enquiryStatusName: 'Closed' })], isLoading: false })
})

describe('Enquiry Followup Master page', () => {
  it('loads page 1 from the server and saves through this page', () => {
    renderUi(<EnquiryFollowupMasterPage />)
    expect(lastPaged()).toEqual([1, 10, '', '', true, ''])
    expect(lastAll()[2]).toBe(false)
    expect(screen.getByText('37')).toBeInTheDocument()
    expect(scopes).toEqual(expect.arrayContaining(['update:enquiry-followup-master', 'create:enquiry-followup-master']))
  })

  it('searches after 2 characters and a short pause', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await user.type(screen.getByPlaceholderText('Search by name, ref, mobile or email…'), 'St')
    await waitFor(() => expect(lastPaged()[2]).toBe('St'))
  })

  it('filters by programme on the server', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await user.click(screen.getByText('Programme Interest', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'BBA (BBA)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(lastPaged()[3]).toBe('p1')
  })

  it('Campus filters the list, narrows the Programme options and clears the picked Programme', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await user.click(screen.getByText('Programme Interest', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'BBA (BBA)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    await user.click(screen.getByRole('button', { name: /All Campuses/ }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Kampala'))
    expect(lastPaged()).toEqual([1, 10, '', '', true, 'c1'])
    await user.click(screen.getByText('Programme Interest', { selector: 'th' }))
    expect(screen.queryByRole('radio', { name: 'BBA (BBA)' })).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Law (LLB)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(lastPaged()).toEqual([1, 10, '', 'p2', true, 'c1'])
    expect(lastAll()).toEqual(['', 'p2', false, 'c1'])
  })

  it('an Enquiry Status filter loads every follow-up and matches by name or "name (code)"', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await filter(user, 'Enquiry Status', 'Pending')
    expect(lastAll()[2]).toBe(true)
    expect(lastPaged()[4]).toBe(false)
    expect(screen.getByText('EQ20261/1')).toBeInTheDocument()
    expect(screen.getByText('EQ20261/2')).toBeInTheDocument()
    expect(screen.queryByText('EQ20261/3')).not.toBeInTheDocument()
    expect(screen.getByText('Page 1 of 1 · 2 follow-ups')).toBeInTheDocument()
  })

  it('pages a filtered list locally', async () => {
    all.data = Array.from({ length: 12 }, (_, i) => mk(i + 1))
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await filter(user, 'Source', 'Instagram')
    expect(screen.getByText('Page 1 of 2 · 12 follow-ups')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(screen.getByText('EQ20261/11')).toBeInTheDocument()
    expect(screen.queryByText('EQ20261/1')).not.toBeInTheDocument()
  })

  it('Add Follow-up starts with no enquiry picked', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await user.click(screen.getByRole('button', { name: /Add Follow-up/ }))
    expect(screen.getByRole('dialog', { name: 'New Follow-up' })).toHaveTextContent('pick an enquiry')
  })

  it('Create Follow-up Status picks that row’s enquiry', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: /Create Follow-up Status/ }))
    expect(screen.getByRole('dialog', { name: 'New Follow-up' })).toHaveTextContent('EQ20261/1')
  })

  it('without add, there is no Add Follow-up or Create Follow-up Status', async () => {
    perms = {}
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    expect(screen.queryByRole('button', { name: /Add Follow-up/ })).not.toBeInTheDocument()
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    expect(screen.queryByRole('button', { name: /Create Follow-up Status/ })).not.toBeInTheDocument()
  })

  it('View opens the enquiry with this page’s scope', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: /View/ }))
    expect(screen.getByRole('dialog', { name: 'Enquiry Details' })).toHaveTextContent('e1 · assign true · enquiry-followup-master')
  })

  it('Convert opens Application Payment', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: /Convert/ }))
    expect(push).toHaveBeenCalledWith('/admission/payment?enquiryGuid=e1')
  })

  it('shows the title, subtitle, the "Enquiries in Follow-up" card and the "Follow-up Register" table', () => {
    renderUi(<EnquiryFollowupMasterPage />)
    expect(screen.getByRole('heading', { name: 'Enquiry Followup Master' })).toBeInTheDocument()
    expect(screen.getByText('Follow-up status & next contact date across all enquiries')).toBeInTheDocument()
    expect(screen.getByText('Enquiries in Follow-up')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Follow-up Register' })).toBeInTheDocument()
  })

  it('shows the next follow-up date as a date, or "—" when there is none', () => {
    Object.assign(paged, { data: { items: [mk(1, { nextFollowDate: '2026-12-20T00:00:00' }), mk(2)], totalCount: 2 } })
    renderUi(<EnquiryFollowupMasterPage />)
    const rows = document.querySelectorAll('tbody tr')
    expect(rows[0].lastElementChild?.textContent).toBe('2026-12-20')
    expect(rows[1].lastElementChild?.textContent).toBe('—')
  })

  it('keeps rows matching any of several picked statuses', async () => {
    all.data = [mk(1), mk(2, { enquiryStatusName: 'Closed' }), mk(3, { enquiryStatusName: 'Converted' })]
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await user.click(screen.getByText('Enquiry Status', { selector: 'th' }))
    await user.click(await screen.findByRole('checkbox', { name: 'Pending' }))
    await user.click(screen.getByRole('checkbox', { name: 'Closed' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(screen.getByText('EQ20261/1')).toBeInTheDocument()
    expect(screen.getByText('EQ20261/2')).toBeInTheDocument()
    expect(screen.queryByText('EQ20261/3')).not.toBeInTheDocument()
  })

  it('filters by Follow-up Status', async () => {
    all.data = [mk(1), mk(2, { followUpStatusName: 'No answer' })]
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await filter(user, 'Follow-up Status', 'No answer')
    expect(screen.getByText('EQ20261/2')).toBeInTheDocument()
    expect(screen.queryByText('EQ20261/1')).not.toBeInTheDocument()
  })

  it('offers "Clear filters" when the filters match nothing, and clearing brings the list back', async () => {
    const { user } = renderUi(<EnquiryFollowupMasterPage />)
    await filter(user, 'Follow-up Status', 'No answer')
    expect(screen.getByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(lastAll()[2]).toBe(false)
    expect(screen.getByText('EQ20261/1')).toBeInTheDocument()
  })
})
