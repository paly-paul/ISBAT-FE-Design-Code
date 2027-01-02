// Vetting Desk: part 3 "Pages"
// (docs/admission-unit-tests/2-admission-flow/VETTING_DESK_UNIT_TESTS.md).
// The three pop-ups have their own tests; here they are stand-ins that show
// what the page hands them.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { fakeMutation, renderUi } from '../../helpers/ui'

type Q = { data: unknown; isLoading: boolean }
const queue: Q = { data: undefined, isLoading: false }
const waiting: Q = { data: undefined, isLoading: false }
const rejections: Q = { data: undefined, isLoading: false }
const calls = { queue: [] as unknown[][], waiting: [] as unknown[][], rejections: [] as unknown[][] }
vi.mock('@/hooks/admission/useVetting', () => ({
  useVettingQueue: (...a: unknown[]) => { calls.queue.push(a); return queue },
  useVettingWaitingList: (...a: unknown[]) => { calls.waiting.push(a); return waiting },
  useVettingRejections: (...a: unknown[]) => { calls.rejections.push(a); return rejections },
  useVetApplication: () => fakeMutation(),
}))
vi.mock('@/lib/api/academic/intake', () => ({ searchIntakesDropdown: async () => [] }))
vi.mock('@/lib/api/academic/campus', () => ({ searchCampusDropdown: async () => [{ campusGuid: 'c1', campusName: 'Kampala' }] }))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  // Campus c1 has its own programme.
  useProgramDropdown: (_f?: string, _e?: boolean, campus?: string) => ({ data: campus === 'c1' ? [{ programGuid: 'p2', programName: 'Law', programCode: 'LLB' }] : [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }], isLoading: false }),
}))
let perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))
type ReviewProps = { isOpen: boolean; applicationGuid: string | null; canApprove: boolean; canReject: boolean; canHold: boolean; allowWait: boolean; viewOnlyNote?: string; onReject: () => void }
vi.mock('@/components/modals/admission/VettingReviewModal', () => ({
  VettingReviewModal: (p: ReviewProps) => p.isOpen ? (
    <div role="dialog" aria-label="Review">
      {p.applicationGuid} · approve {String(p.canApprove)} · reject {String(p.canReject)} · hold {String(p.canHold)} · wait {String(p.allowWait)}{p.viewOnlyNote ? ' · view-only' : ''}
      <button onClick={p.onReject}>Reject it</button>
    </div>) : null,
}))
vi.mock('@/components/modals/admission/RejectModal', () => ({
  RejectModal: (p: { isOpen: boolean; applicationGuid: string | null }) => p.isOpen ? <div role="dialog" aria-label="Reject">{p.applicationGuid}</div> : null,
}))
vi.mock('@/components/modals/admission/RevertRejectionModal', () => ({
  RevertRejectionModal: (p: { isOpen: boolean; rejection: { appRefNo: string } | null }) => p.isOpen ? <div role="dialog" aria-label="Revert">{p.rejection?.appRefNo}</div> : null,
}))

import VettingPage from '@/app/admission/vetting/page'

const qRow = { applicationGuid: 'a1', appRefNo: 'APP20261/1', studentName: 'Nakato Sarah', programName: 'BBA', type: 'ODL', documentsUploaded: 2, documentsTotal: 5, submittedDate: '2026-12-01T00:00:00' }
const wRow = { applicationGuid: 'w1', appRefNo: 'APP20261/2', studentName: 'Okello', phone: '256700', emailId: null, programName: null, type: null, submittedDate: null, waitingDate: null, remarks: 'Awaiting O-Level original' }
const rRow = { ...wRow, applicationGuid: 'r1', appRefNo: 'APP20261/3', studentName: 'Atim', rejectedDate: null, rejectionReason: 'Below minimum' }
const last = (k: keyof typeof calls) => calls[k].at(-1)!

beforeEach(() => {
  for (const k of Object.keys(calls) as (keyof typeof calls)[]) calls[k].length = 0
  perms = { approve: true, reject: true, hold: true }
  Object.assign(queue, { data: { items: [qRow], totalCount: 1, summary: { pendingCount: 14, oldestSubmittedDate: null } }, isLoading: false })
  Object.assign(waiting, { data: { items: [wRow], totalCount: 3 }, isLoading: false })
  Object.assign(rejections, { data: { items: [rRow], totalCount: 5 }, isLoading: false })
})

describe('Vetting Desk page', () => {
  it('shows the tab counts from page load', () => {
    renderUi(<VettingPage />)
    expect(screen.getByRole('tab', { name: /Vetting Queue/ })).toHaveTextContent('14')
    expect(screen.getByRole('tab', { name: /Waiting List/ })).toHaveTextContent('3')
    expect(screen.getByRole('tab', { name: /Rejections/ })).toHaveTextContent('5')
    expect(screen.getByText('14 Pending')).toBeInTheDocument()
  })

  it('shows the document count and the type badge in the queue', () => {
    renderUi(<VettingPage />)
    expect(screen.getByText('2/5 · 3 missing')).toBeInTheDocument()
    expect(screen.getByText('ODL', { selector: '.badge' })).toBeInTheDocument()
  })

  it.each([
    ['APP20261/7', { appRefNo: 'APP20261/7' }],
    ['Nakato', { studentName: 'Nakato' }],
  ])('sends the queue search "%s" to the right field', async (term, expected) => {
    const { user } = renderUi(<VettingPage />)
    await user.type(screen.getByPlaceholderText('Search Application Ref No. / Student…'), term)
    // Sent once typing pauses.
    await waitFor(() => expect(last('queue')).toEqual([1, 10, { ...expected, programName: undefined, type: undefined }]))
  })

  it('filters the queue by programme name and type', async () => {
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByText('Programme', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'BBA' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    await user.click(screen.getByText('Type', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'Direct' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last('queue')[2]).toEqual(expect.objectContaining({ programName: 'BBA', type: 'Direct' }))
  })

  it('Review from the queue offers every action the user has, including Wait', async () => {
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('button', { name: 'Review Nakato Sarah' }))
    expect(screen.getByRole('dialog', { name: 'Review' })).toHaveTextContent('a1 · approve true · reject true · hold true · wait true')
  })

  it('passes only the permissions the user has', async () => {
    perms = { reject: true }
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('button', { name: 'Nakato Sarah' }))
    expect(screen.getByRole('dialog', { name: 'Review' })).toHaveTextContent('approve false · reject true · hold false')
  })

  it('Reject in the review swaps to the Reject pop-up for the same application', async () => {
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('button', { name: 'Review Nakato Sarah' }))
    await user.click(screen.getByRole('button', { name: 'Reject it' }))
    expect(screen.queryByRole('dialog', { name: 'Review' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Reject' })).toHaveTextContent('a1')
  })

  it('Waiting List: shows contact and remarks, and Review hides Wait', async () => {
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('tab', { name: /Waiting List/ }))
    expect(screen.getByRole('link', { name: /256700/ })).toHaveAttribute('href', 'tel:256700')
    expect(screen.getByText('Awaiting O-Level original')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Review Okello' }))
    expect(screen.getByRole('dialog', { name: 'Review' })).toHaveTextContent('w1 · approve true · reject true · hold true · wait false')
  })

  it('Waiting List: searches after a short pause', async () => {
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('tab', { name: /Waiting List/ }))
    await user.type(screen.getByPlaceholderText('Ref no, phone, email or name…'), ' oke ')
    await waitFor(() => expect(last('waiting')[2]).toEqual(expect.objectContaining({ search: 'oke' })))
  })

  it.each([['Waiting List', 'waiting'], ['Rejections', 'rejections']] as const)('%s: Campus narrows the Programme options and clears the picked Programme', async (tab, key) => {
    const { user } = renderUi(<VettingPage />)
    const filters = () => calls[key].at(-1)![2]
    await user.click(screen.getByRole('tab', { name: new RegExp(tab) }))
    await user.click(screen.getByText('Programme', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'BBA' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(filters()).toMatchObject({ programGuid: 'p1' })
    await user.click(screen.getByText('All campuses'))
    await user.click(await screen.findByText('Kampala'))
    expect(filters()).toMatchObject({ programGuid: undefined, campusGuid: 'c1' })
    await user.click(screen.getByText('Programme', { selector: 'th' }))
    expect(screen.queryByRole('radio', { name: 'BBA' })).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'LLB — Law' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(filters()).toMatchObject({ programGuid: 'p2', campusGuid: 'c1' })
  })

  it('Rejections: View Profile is view-only', async () => {
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('tab', { name: /Rejections/ }))
    expect(screen.getByText('Below minimum')).toBeInTheDocument()
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'View profile of Atim' }))
    expect(screen.getByRole('dialog', { name: 'Review' })).toHaveTextContent('r1 · approve false · reject false · hold false · wait false · view-only')
  })

  it('Rejections: Revert opens for that rejection, only with the reject permission', async () => {
    const { user, unmount } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('tab', { name: /Rejections/ }))
    await user.click(document.querySelector('.act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name: 'Revert rejection of Atim' }))
    expect(screen.getByRole('dialog', { name: 'Revert' })).toHaveTextContent('APP20261/3')
    unmount()

    perms = { approve: true }
    const again = renderUi(<VettingPage />)
    await again.user.click(screen.getByRole('tab', { name: /Rejections/ }))
    await again.user.click(document.querySelector('.act-trigger') as HTMLElement)
    expect(screen.queryByRole('button', { name: /Revert rejection/ })).not.toBeInTheDocument()
  })

  it('shows the empty messages for each tab', async () => {
    Object.assign(queue, { data: { items: [], totalCount: 0, summary: { pendingCount: 0 } } })
    Object.assign(waiting, { data: { items: [], totalCount: 0 } })
    Object.assign(rejections, { data: { items: [], totalCount: 0 } })
    const { user } = renderUi(<VettingPage />)
    expect(screen.getByText('No data yet')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Waiting List/ }))
    expect(screen.getByText('No applications on hold')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Rejections/ }))
    expect(screen.getByText('No rejected applications')).toBeInTheDocument()
  })

  it('shows the title, the subtitle and the three tabs', () => {
    renderUi(<VettingPage />)
    expect(screen.getByRole('heading', { name: 'Stage 3 · Application Vetting Desk' })).toBeInTheDocument()
    expect(screen.getByText('Assistant Registrar reviews documents & minimum standards')).toBeInTheDocument()
    for (const t of [/Vetting Queue/, /Waiting List/, /Rejections/]) expect(screen.getByRole('tab', { name: t })).toBeInTheDocument()
  })

  it('opens the Review pop-up from the applicant’s name', async () => {
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('button', { name: 'Nakato Sarah' }))
    expect(screen.getByRole('dialog', { name: 'Review' })).toHaveTextContent(/^a1 ·/)
  })

  it('Rejections: lists applicant, contact, submitted, rejected and reason', async () => {
    const { user } = renderUi(<VettingPage />)
    await user.click(screen.getByRole('tab', { name: /Rejections/ }))
    const heads = [...document.querySelectorAll('thead th')].map(th => th.textContent?.trim() ?? '')
    for (const h of ['Applicant', 'Contact', 'Submitted', 'Rejected', 'Reason']) expect(heads.some(t => t.startsWith(h))).toBe(true)
  })

  it('offers "Clear filters" when the queue filters match nothing', async () => {
    Object.assign(queue, { data: { items: [], totalCount: 0, summary: { pendingCount: 0 } } })
    const { user } = renderUi(<VettingPage />)
    await user.type(screen.getByPlaceholderText('Search Application Ref No. / Student…'), 'zz')
    expect(screen.getByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(screen.getByPlaceholderText('Search Application Ref No. / Student…')).toHaveValue('')
    expect(last('queue')).toEqual([1, 10, { programName: undefined, type: undefined }])
  })

  it('shows the programme as "code — name" on all three tabs', async () => {
    const programme = { programCode: 'BBA22', programName: 'BBA' }
    Object.assign(queue, { data: { items: [{ ...qRow, ...programme }], totalCount: 1, summary: { pendingCount: 1, oldestSubmittedDate: null } } })
    Object.assign(waiting, { data: { items: [{ ...wRow, ...programme }], totalCount: 1 } })
    Object.assign(rejections, { data: { items: [{ ...rRow, ...programme }], totalCount: 1 } })
    const { user } = renderUi(<VettingPage />)
    for (const [tab, ref] of [[/Vetting Queue/, 'APP20261/1'], [/Waiting List/, 'APP20261/2'], [/Rejections/, 'APP20261/3']] as const) {
      await user.click(screen.getByRole('tab', { name: tab }))
      expect(screen.getByText(ref).closest('tr')).toHaveTextContent('BBA22 — BBA')
    }
  })
})
