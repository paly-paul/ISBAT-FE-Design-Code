// Enquiry Followup: part 3 "Pages"
// (docs/admission-unit-tests/1-enquiry/ENQUIRY_FOLLOWUP_UNIT_TESTS.md).
// The two pop-ups have their own tests; here they are stand-ins.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { fakeMutation, renderUi } from '../../helpers/ui'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const list: { data: unknown; isLoading: boolean; isFetching: boolean } = { data: undefined, isLoading: false, isFetching: false }
const listCalls: unknown[][] = []
const scopes: string[] = []
vi.mock('@/hooks/admission/useEnquiryFollowUps', () => ({
  useEnquiryFollowUpsByAdvisor: (...a: unknown[]) => { listCalls.push(a); return list },
  useCreateEnquiryFollowUp: (scope: string) => { scopes.push('create:' + scope); return fakeMutation() },
}))
vi.mock('@/hooks/admission/useEnquiries', () => ({
  useUpdateEnquiry: (scope: string) => { scopes.push('update:' + scope); return fakeMutation() },
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  // Campus c1 has its own programme.
  useProgramDropdown: (_f?: string, _e?: boolean, campus?: string) => ({ data: campus === 'c1' ? [{ programGuid: 'p2', programName: 'Law', programCode: 'LLB' }] : [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }], isLoading: false }),
}))
vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Kampala' }], isLoading: false }),
}))
let perms: Record<string, boolean> = {}
let paymentPerm: { add: boolean } | null = null
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms, useMenuPagePermissions: () => paymentPerm }))
vi.mock('@/components/modals/admission/EnquiryAssignModal', () => ({
  EnquiryAssignModal: (p: { isOpen: boolean; enquiryGuid: string | null; canAssign: boolean; scope: string }) =>
    p.isOpen ? <div role="dialog" aria-label="Enquiry Details">{p.enquiryGuid} · assign {String(p.canAssign)} · {p.scope}</div> : null,
}))
vi.mock('@/components/modals/admission/NewFollowUpLogModal', () => ({
  NewFollowUpLogModal: (p: { isOpen: boolean; initialData: { enquiryCode: string; followUpStatusName: string } | null }) =>
    p.isOpen ? <div role="dialog" aria-label="New Follow-up">{p.initialData?.enquiryCode} · {p.initialData?.followUpStatusName}</div> : null,
}))

import EnquiryFollowupPage from '@/app/admission/enquiry-followup/page'

const row = {
  enquiryGuid: 'e1', enquiryCode: 'EQ20261/12', studentName: 'Kamya Brian', programName: null, programCode: 'BCS',
  enquiryStatusName: 'Pending', followUpStatusName: 'Call back', enquirySourceName: null, nextFollowDate: '2026-12-10T00:00:00',
}
const last = () => listCalls.at(-1)!
const searchBox = () => screen.getByPlaceholderText('Search by name, ref, mobile, email…')
async function openActions(user: ReturnType<typeof renderUi>['user']) {
  await user.click(document.querySelector('.act-trigger') as HTMLElement)
}

beforeEach(() => {
  listCalls.length = 0; scopes.length = 0
  perms = { edit: true, assign: true }
  paymentPerm = { add: true }
  push.mockReset()
  Object.assign(list, { data: { items: [row], totalCount: 1 }, isLoading: false, isFetching: false })
})

describe('Enquiry Followup page', () => {
  it('loads the advisor’s own follow-ups, page 1, and saves through this page', () => {
    renderUi(<EnquiryFollowupPage />)
    expect(last()).toEqual([1, 10, '', '', ''])
    expect(scopes).toEqual(expect.arrayContaining(['update:enquiry-followups', 'create:enquiry-followups']))
  })

  it('shows the programme code when there’s no name, a dash for a missing badge, and the date only', () => {
    renderUi(<EnquiryFollowupPage />)
    expect(screen.getByText('BCS')).toBeInTheDocument()
    expect(screen.getByText('—', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.getByText('2026-12-10')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 1 · 1 follow-ups')).toBeInTheDocument()
  })

  it('searches after 2 characters and a short pause', async () => {
    const { user } = renderUi(<EnquiryFollowupPage />)
    await user.type(searchBox(), 'K')
    await new Promise(r => setTimeout(r, 450))
    expect(last()[2]).toBe('')
    await user.type(searchBox(), 'a')
    await waitFor(() => expect(last()).toEqual([1, 10, 'Ka', '', '']))
  })

  it('filters by programme', async () => {
    const { user } = renderUi(<EnquiryFollowupPage />)
    await user.click(screen.getByText('Programme Interest', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'BBA (BBA)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last()).toEqual([1, 10, '', 'p1', ''])
  })

  it('Campus filters the list, narrows the Programme options and clears the picked Programme', async () => {
    const { user } = renderUi(<EnquiryFollowupPage />)
    await user.click(screen.getByText('Programme Interest', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'BBA (BBA)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    await user.click(screen.getByRole('button', { name: /All Campuses/ }))
    await user.click(within(document.querySelector('.ss-drop') as HTMLElement).getByTitle('Kampala'))
    expect(last()).toEqual([1, 10, '', '', 'c1'])
    await user.click(screen.getByText('Programme Interest', { selector: 'th' }))
    expect(screen.queryByRole('radio', { name: 'BBA (BBA)' })).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Law (LLB)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last()).toEqual([1, 10, '', 'p2', 'c1'])
  })

  it('Convert opens Application Payment for that enquiry', async () => {
    const { user } = renderUi(<EnquiryFollowupPage />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Convert/ }))
    expect(push).toHaveBeenCalledWith('/admission/payment?enquiryGuid=e1')
  })

  it('hides Convert when the user can’t add payments, and Create Follow-up without edit', async () => {
    paymentPerm = null
    perms = {}
    const { user } = renderUi(<EnquiryFollowupPage />)
    await openActions(user)
    expect(screen.queryByRole('button', { name: /Convert/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Create Follow-up Status/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /View/ })).toBeInTheDocument()
  })

  it('Create Follow-up Status opens the log pop-up with the row filled in', async () => {
    const { user } = renderUi(<EnquiryFollowupPage />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Create Follow-up Status/ }))
    expect(screen.getByRole('dialog', { name: 'New Follow-up' })).toHaveTextContent('EQ20261/12 · Call back')
  })

  it('View opens the enquiry, and allows assigning only with that permission', async () => {
    perms = { edit: true }
    const { user } = renderUi(<EnquiryFollowupPage />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /View/ }))
    expect(screen.getByRole('dialog', { name: 'Enquiry Details' })).toHaveTextContent('e1 · assign false · enquiry-followups')
  })

  it('shows "No data yet" when nothing is allocated', () => {
    Object.assign(list, { data: { items: [], totalCount: 0 } })
    renderUi(<EnquiryFollowupPage />)
    expect(screen.getByText('No data yet')).toBeInTheDocument()
    expect(screen.queryByText(/Page 1 of/)).not.toBeInTheDocument()
  })

  it('pages with Previous / Next', async () => {
    Object.assign(list, { data: { items: [row], totalCount: 25 } })
    const { user } = renderUi(<EnquiryFollowupPage />)
    expect(screen.getByRole('button', { name: /Previous/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(last()[0]).toBe(2)
  })

  it('steps back when the last page empties', async () => {
    Object.assign(list, { data: { items: [row], totalCount: 11 } })
    const { user, rerender } = renderUi(<EnquiryFollowupPage />)
    await user.click(screen.getByRole('button', { name: /Next/ }))
    Object.assign(list, { data: { items: [], totalCount: 10 } })
    rerender(<EnquiryFollowupPage />)
    await waitFor(() => expect(last()[0]).toBe(1))
  })

  it('shows the subtitle, the "Allocated Follow-ups" table and its columns', () => {
    renderUi(<EnquiryFollowupPage />)
    expect(screen.getByText('Track & log follow-ups allocated to staff')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Allocated Follow-ups' })).toBeInTheDocument()
    const heads = [...document.querySelectorAll('thead th')].map(th => th.textContent?.trim()).filter(Boolean)
    for (const h of ['Enq. Ref', 'Student Name', 'Programme', 'Enquiry Status', 'Follow-up Status', 'Source', 'Next Follow-up']) {
      expect(heads.some(t => t!.startsWith(h))).toBe(true)
    }
  })

  it('offers "Clear filters" when the search matches nothing, and clearing resets it', async () => {
    const { user } = renderUi(<EnquiryFollowupPage />)
    Object.assign(list, { data: { items: [], totalCount: 0 } })
    await user.type(searchBox(), 'zz')
    await waitFor(() => expect(last()[2]).toBe('zz'))
    expect(screen.getByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(searchBox()).toHaveValue('')
    await waitFor(() => expect(last()).toEqual([1, 10, '', '', '']))
  })
})
