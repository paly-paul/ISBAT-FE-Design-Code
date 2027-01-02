// The shared rule for View / Edit pop-ups (src/hooks/useRecordPopups.ts) on the
// real Admission pages: the record loads on every open, the list on every close.
import type { ComponentType } from 'react'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NEVER, rowAction, rowOf, show } from '../../academic/core/helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiPostForm: vi.fn(), apiPutForm: vi.fn() }))
const perms = vi.hoisted(() => ({ get: true, view: true, add: true, edit: true, delete: true, assign: true, approve: true, reject: true, hold: true, register: true, print: true }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms, useMenuPagePermissions: () => perms }))
import EnquiryListPage from '@/app/admission/enquiry-list/page'
import FollowupMasterPage from '@/app/admission/enquiry-followup-master/page'
import FollowupPage from '@/app/admission/enquiry-followup/page'
import VettingPage from '@/app/admission/vetting/page'
import RegistrationPage from '@/app/admission/registration/page'
import ApplicantsPage from '@/app/admission/applicants/page'
import DashboardPage from '@/app/admission/dashboard/page'

type Serve = (url: string) => unknown
const serve = (f: Serve) => api.apiGet.mockImplementation((u: string) => {
  const r = f(u)
  if (r instanceof Promise) return r
  return Promise.resolve(r !== undefined ? r : /campus\/dropdown/.test(u) ? [{ campusGuid: 'c1', campusName: 'Kampala' }] : /genders/.test(u) ? [{ value: 1, name: 'Female' }] : /dropdown|registration-types/.test(u) ? [] : null)
})
const calls = (re: RegExp) => api.apiGet.mock.calls.filter(c => re.test(c[0] as string)).length
const page = (...items: object[]) => ({ items, totalCount: items.length, totalPages: 1 })
const closeTop = () => fireEvent.click(document.querySelector('.modal-close') as HTMLElement)
const loaded = () => waitFor(() => { expect(document.querySelector('.modal-close')).toBeTruthy(); expect(document.querySelector('.modal, .drawer')).not.toHaveTextContent(/Loading/) })
const quiet = () => new Promise(r => setTimeout(r, 30))
beforeEach(() => { vi.clearAllMocks(); })

const ENQ = { enquiryGuid: 'e1', enquiryCode: 'EQ1', studentName: 'Kamya Brian', mobile: '772456789', mobileDialCode: '+256', email: 'k@x.com', enquiryDate: '2026-12-01T00:00:00', campusGuid: 'c1', enquiryStatusName: 'Pending', advisorGuid: null, programGuid: null, programName: 'BBA', gender: 1, nextFollowDate: null, followUpStatusName: null, enquirySourceName: null }
const APP = { applicationGuid: 'a1', appRefNo: 'APP1', firstName: 'Nakato', lastName: 'Sarah', fullName: 'Nakato Sarah', studentName: 'Nakato Sarah', programName: 'BBA', status: 'Submitted', regPaid: true, documentsUploaded: 1, documentsTotal: 2, submittedDate: '2026-12-01T00:00:00' }
const DETAIL = { ...APP, documents: [], qualifications: [], feeLines: [], admissionTypes: [{ intType: 1, registrationType: 'Regular' }], gender: 1, refugee: false, intakeCode: '20261', feePaid: true }

const FUM = /enquiry-followup-master\?/, FU = /getbyadvisor/, LIST = /\/enquiries\?/, QUEUE = /vetting\/(?!applications\/|waiting|rejections).*\?|vetting\?/
const DESK = /registrar-desk\/applications\?/, APPLICANTS = /application-filling\/applicants\?/
const view = (row: string) => rowAction(row, 'View')
const review = async () => fireEvent.click(await screen.findByRole('button', { name: 'Review Nakato Sarah' }))
const CASES: [string, ComponentType, string, () => Promise<unknown>, RegExp, RegExp, object][] = [
  ['Enquiry List', EnquiryListPage, 'EQ1', () => view('EQ1'), /\/enquiries\/e1$/, LIST, ENQ],
  ['Enquiry Followup Master', FollowupMasterPage, 'EQ1', () => view('EQ1'), /\/e1$/, FUM, ENQ],
  ['Enquiry Followup', FollowupPage, 'EQ1', () => view('EQ1'), /\/e1$/, FU, ENQ],
  ['Vetting Desk', VettingPage, 'APP1', review, /vetting\/applications\/a1$/, QUEUE, APP],
  ["Registrar's Desk", RegistrationPage, 'APP1', async () => fireEvent.click(screen.getByRole('button', { name: 'Register Nakato Sarah' })), /registration-detail$/, DESK, APP],
  ['All Applicants', ApplicantsPage, 'APP1', () => view('APP1'), /all-detail$/, APPLICANTS, APP],
]
const server = (record: RegExp, list: RegExp, row: object): Serve => u => record.test(u) ? ('appRefNo' in row ? (/registration-detail/.test(u) ? { ...DETAIL, gender: 'Female' } : DETAIL) : ENQ) : list.test(u) ? page(row) : undefined

describe('every open and close', () => {
  it.each(CASES)('%s: the record loads each time, and closing reloads the list once', async (_n, Page, row, open, record, list, item) => {
    serve(server(record, list, item))
    show(<Page />)
    await screen.findByText(row)
    const before = calls(list)
    expect(calls(record)).toBe(0)
    for (const n of [1, 2]) {
      await open()
      await waitFor(() => expect(calls(record)).toBe(n))
      await loaded()
      closeTop()
      await waitFor(() => expect(calls(list)).toBe(before + n))
      await quiet()
      expect([calls(record), calls(list)]).toEqual([n, before + n])
    }
  })

  it('Dashboard: View loads the record each time and reloads Recent Applications only', async () => {
    serve(server(/all-detail$/, APPLICANTS, APP))
    show(<DashboardPage />)
    await screen.findByText('APP1')
    const others = calls(/vetting|registrar-desk|dashboard/)
    for (const n of [1, 2]) {
      fireEvent.click(within(rowOf('APP1')).getAllByRole('button')[0])
      const item = screen.queryByRole('button', { name: 'View' })
      if (item && !document.querySelector('.modal')) fireEvent.click(item)
      await waitFor(() => expect(calls(/all-detail$/)).toBe(n))
      await loaded()
      closeTop()
      await waitFor(() => expect(calls(APPLICANTS)).toBe(1 + n))
    }
    expect(calls(/vetting|registrar-desk|dashboard/)).toBe(others)
  })
})

describe('the cards above the table', () => {
  it.each([
    ['Enquiry List', CASES[0], /enquiries\/counts/],
    ["Registrar's Desk", CASES[4], /applications\/counts/],
  ] as const)('%s: reload with it on close', async (_n, [, Page, row, open, record, list, item], counts) => {
    serve(server(record, list, item))
    show(<Page />)
    await screen.findByText(row)
    expect(calls(counts)).toBe(1)
    await open(); await loaded(); closeTop()
    await waitFor(() => expect(calls(counts)).toBe(2))
    expect(calls(list)).toBe(2)
  })
})

describe('a second user’s change', () => {
  it('shows a loading pop-up on reopen, never the old values, then the new ones', async () => {
    let name = 'Kamya Brian'
    let hold = false
    serve(u => /\/enquiries\/e1$/.test(u) ? (hold ? NEVER : { ...ENQ, studentName: name }) : LIST.test(u) ? page({ ...ENQ, studentName: name }) : undefined)
    show(<EnquiryListPage />)
    await screen.findByText('EQ1'); await view('EQ1'); await loaded()
    expect(document.querySelector('.modal')).toHaveTextContent('Kamya Brian')
    name = 'Kamya Brenda'
    closeTop()
    await waitFor(() => expect(rowOf('EQ1')).toHaveTextContent('Kamya Brenda'))
    hold = true
    await view('EQ1')
    expect(document.querySelector('.modal')).not.toHaveTextContent('Kamya')
  })
})

describe('saving', () => {
  it.each([CASES[1], CASES[2]])('%s: an enquiry save shows in the table after closing', async (_n, Page, row, open, record, list, item) => {
    serve(server(record, list, item)); api.apiPut.mockResolvedValue({})
    show(<Page />)
    await screen.findByText(row)
    await open(); await loaded()
    fireEvent.click(await screen.findByRole('button', { name: /Save Assignment/ }))
    await screen.findByText('Enquiry Updated!')
    expect(calls(list)).toBe(1)
    fireEvent.click(screen.getAllByRole('button').at(-1)!)
    await waitFor(() => expect(calls(list)).toBe(2))
  })
  it('Enquiry List: the save already reloads the table, so closing doesn’t again', async () => {
    serve(server(/\/enquiries\/e1$/, LIST, ENQ)); api.apiPut.mockResolvedValue({})
    show(<EnquiryListPage />)
    await screen.findByText('EQ1'); await view('EQ1'); await loaded()
    fireEvent.click(await screen.findByRole('button', { name: /Save Assignment/ }))
    await screen.findByText('Enquiry Updated!')
    await waitFor(() => expect(calls(LIST)).toBe(2))
    await quiet()
    fireEvent.click(screen.getAllByRole('button').at(-1)!)
    await waitFor(() => expect(screen.queryByText('Enquiry Updated!')).toBeNull())
    await quiet()
    expect(calls(LIST)).toBe(2)
  })
})

describe('Vetting Desk', () => {
  const WAIT = /vetting\/waiting-list\?/
  it('Review → Reject doesn’t reload the queue until Reject closes', async () => {
    serve(server(/vetting\/applications\/a1$/, QUEUE, APP))
    show(<VettingPage />)
    await screen.findByText('APP1')
    const before = calls(QUEUE)
    await review(); await loaded()
    fireEvent.click(within(document.querySelector('.modal') as HTMLElement).getByRole('button', { name: /Reject/ }))
    await screen.findByText(/Reject Application/, { selector: '.modal *' })
    await quiet()
    expect(calls(QUEUE)).toBe(before)
    closeTop()
    await waitFor(() => expect(calls(QUEUE)).toBe(before + 1))
  })
  it('a review from the Waiting List reloads that tab, not the queue', async () => {
    serve(u => /vetting\/applications\/a1$/.test(u) ? DETAIL : WAIT.test(u) ? page(APP) : QUEUE.test(u) ? page() : undefined)
    show(<VettingPage />)
    fireEvent.click(await screen.findByRole('tab', { name: /Waiting List/ }))
    await screen.findByText('APP1')
    const [q, w] = [calls(QUEUE), calls(WAIT)]
    await review(); await loaded(); closeTop()
    await waitFor(() => expect(calls(WAIT)).toBe(w + 1))
    await quiet()
    expect(calls(QUEUE)).toBe(q)
  })
})
