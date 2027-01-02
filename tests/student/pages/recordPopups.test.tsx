// The shared rule for View / Edit pop-ups (src/hooks/useRecordPopups.ts) on the
// real Student pages: the record loads on every open, the list on every close.
import type { ComponentType } from 'react'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NEVER, rowAction, show } from '../../academic/core/helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiPostForm: vi.fn(), apiPutForm: vi.fn() }))
const perms = vi.hoisted(() => ({ get: true, view: true, add: true, edit: true, delete: true, approve: true, submit: true, learningMode: true, refugee: true, sponsor: true }))
const url = vi.hoisted(() => ({ qs: '' }))
const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => '/', useSearchParams: () => new URLSearchParams(url.qs) }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms, useMenuPagePermissions: () => perms }))
import MasterPage from '@/app/student/student-master/page'
import TicketsPage from '@/app/student/service-tickets/page'
import LearningPage from '@/app/student/learning-mode-approval/page'
import RefugeePage from '@/app/student/refugee-approval/page'
import ProfilePage from '@/app/student/profile/page'
import PassoutPage from '@/app/student/passout-confirmation/page'

type Serve = (url: string) => unknown
const serve = (f: Serve) => api.apiGet.mockImplementation((u: string) => {
  const r = f(u)
  // A few ms, as on a real network: never in the same instant as the click.
  return r instanceof Promise ? r : new Promise(done => setTimeout(done, 3)).then(() => r !== undefined ? r : /ticket-statuses/.test(u) ? [{ value: 1, name: 'Open' }] : /options|dropdown|by-semcode/.test(u) ? [] : null)
})
const calls = (re: RegExp) => api.apiGet.mock.calls.filter(c => re.test(c[0] as string)).length
const page = (...items: object[]) => ({ items, totalCount: items.length })
const quiet = () => new Promise(r => setTimeout(r, 30))
const press = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const closeTop = () => fireEvent.click(document.querySelector('.modal-close') as HTMLElement)
beforeEach(() => { vi.clearAllMocks(); url.qs = '' })

const WHO = { studentGuid: 's1', studentName: 'Nadia Grace', studentNum: 'S1', studentRegNo: '2025011', programName: 'PCSE' }
const TICKET = { ...WHO, ticketGuid: 't1', ticketCode: 'TK-1', serviceCategoryGuid: 'c1', categoryName: 'Finance', status: 1, statusName: 'Open', serviceText: 'Help', responseText: '', ticketDate: '2026-12-01T00:00:00' }
const DETAIL = { ...WHO, learningMode: 1, learningModeChangeStatus: 1, requestedLearningModeLabel: 'Online', refugeeAssignmentStatus: 1, countryGuid: 'k1', countryName: 'Uganda', refugeeId: 'R1', sponsorCategoryGuid: 'sc1' }
const LIST = /students\/filter\?/
const learning = /learning-mode\/s1$/, refugee = /refugee\/s1$/, sponsor = /sponsor-details$/
const master: Serve = u => LIST.test(u) ? { students: page(WHO) } : learning.test(u) || refugee.test(u) || sponsor.test(u) ? DETAIL : undefined

const review = async () => press(/^Review/)
const back = () => press(/Back to/)
const CASES: [string, ComponentType, string, () => Promise<unknown>, () => void, RegExp, RegExp, Serve][] = [
  ['Student Master, Learning Mode', MasterPage, '2025011', () => rowAction('2025011', 'Learning Mode'), closeTop, learning, LIST, master],
  ['Student Master, Refugee Status', MasterPage, '2025011', () => rowAction('2025011', 'Refugee Status'), closeTop, refugee, LIST, master],
  ['Student Master, Sponsor', MasterPage, '2025011', () => rowAction('2025011', 'Sponsor'), closeTop, sponsor, LIST, master],
  ['Service Tickets', TicketsPage, 'TK-1', async () => fireEvent.click(screen.getByText('TK-1').closest('tr')!.querySelector('button')!), closeTop, /service-tickets\/t1$/, /service-tickets\?/, u => /tickets\/t1$/.test(u) ? TICKET : /service-tickets\?/.test(u) ? page(TICKET) : undefined],
  ['Learning Mode Approval', LearningPage, 'Nadia Grace', review, back, /s1\/approval-view$/, /pending-approvals\?/, u => /approval-view/.test(u) ? DETAIL : /pending/.test(u) ? page(WHO) : undefined],
  ['Refugee Status Approval', RefugeePage, 'Nadia Grace', review, back, /s1\/approval-view$/, /pending-approvals\?/, u => /approval-view/.test(u) ? DETAIL : /pending/.test(u) ? page(WHO) : undefined],
  ['Passout Confirmation', PassoutPage, 'Nadia Grace', review, back, /passout-confirmation\/s1$/, /candidates\?/, u => /confirmation\/s1$/.test(u) ? DETAIL : /candidates/.test(u) ? page(WHO) : undefined],
]

describe('every open and close', () => {
  it.each(CASES)('%s: the record loads each time, and closing reloads the list once', async (_n, Page, row, open, close, record, list, server) => {
    serve(server)
    show(<Page />)
    await screen.findByText(row)
    const before = calls(list)
    expect(calls(record)).toBe(0)
    for (const n of [1, 2]) {
      await open()
      await waitFor(() => expect(calls(record)).toBe(n))
      await waitFor(() => expect(document.body).not.toHaveTextContent(/Loading/))
      close()
      await waitFor(() => expect(calls(list)).toBe(before + n))
      await screen.findByText(row)
      await quiet()
      expect([calls(record), calls(list)]).toEqual([n, before + n])
    }
  })
})

describe('opened from a link', () => {
  it.each([
    ['Student Master, Refugee Status', 'refugeeFor=s1&studentName=Nadia', CASES[1]],
    ['Student Master, Sponsor', 'sponsorFor=s1&studentName=Nadia', CASES[2]],
    ['Learning Mode Approval', 'studentGuid=s1', CASES[4]],
    ['Refugee Status Approval', 'studentGuid=s1', CASES[5]],
    ['Passout Confirmation', 'studentGuid=s1', CASES[6]],
  ] as const)('%s: loads the record once, and closing keeps the list that loaded with it', async (_n, qs, [, Page, row, , close, record, list, server]) => {
    url.qs = qs; serve(server)
    show(<Page />)
    await waitFor(() => expect(calls(record)).toBe(1))
    await waitFor(() => expect(calls(list)).toBeGreaterThan(0))
    await waitFor(() => expect(document.body).not.toHaveTextContent(/Loading/))
    await quiet()
    const before = calls(list)
    close()
    await screen.findByText(row)
    await quiet()
    expect([calls(record), calls(list)]).toEqual([1, before])
  })
})

it('a second user’s change: reopening waits for the new values instead of showing the old ones', async () => {
  let hold = false
  serve(u => /tickets\/t1$/.test(u) ? (hold ? NEVER : TICKET) : /service-tickets\?/.test(u) ? page(TICKET) : undefined)
  show(<TicketsPage />)
  await screen.findByText('TK-1'); await CASES[3][3]()
  await screen.findByText('Help')
  closeTop(); hold = true
  await CASES[3][3]()
  expect(screen.queryByText('Help')).toBeNull()
})

describe('Student Profile, University Email', () => {
  const STUDENT = /students\/s1$/
  const box = () => screen.getByRole('textbox', { name: /University Email/ })
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Update university email' }))
  let email = '', reply: 'ok' | 'hang' | 'fail' = 'ok'
  beforeEach(() => {
    email = 'old@isbat.com'; reply = 'ok'; url.qs = 'studentGuid=s1'
    serve(u => !STUDENT.test(u) ? undefined : reply === 'hang' ? NEVER : reply === 'fail' ? Promise.reject(new Error('Down')) : { ...WHO, universityEmail: email })
  })

  it('loads the student on each open and reloads the profile on each close', async () => {
    show(<ProfilePage />)
    await screen.findByText('old@isbat.com')
    expect(calls(STUDENT)).toBe(1)
    for (const n of [1, 2]) {
      open()
      await waitFor(() => expect(box()).toHaveValue('old@isbat.com'))
      expect(calls(STUDENT)).toBe(2 * n)
      closeTop()
      await waitFor(() => expect(calls(STUDENT)).toBe(2 * n + 1))
      await quiet()
      expect(calls(STUDENT)).toBe(2 * n + 1)
    }
  })

  it('shows another user’s change in the pop-up, then on the profile after closing', async () => {
    show(<ProfilePage />)
    await screen.findByText('old@isbat.com')
    email = 'new@isbat.com'
    open()
    await waitFor(() => expect(box()).toHaveValue('new@isbat.com'))
    closeTop()
    expect(await screen.findByText('new@isbat.com')).toBeInTheDocument()
  })

  it.each(['hang', 'fail'] as const)('can’t be typed in or saved until it has loaded (%s)', async how => {
    show(<ProfilePage />)
    await screen.findByText('old@isbat.com')
    reply = how
    open()
    if (how === 'fail') expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(box()).toHaveValue(''); expect(box()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('a save reloads the profile once', async () => {
    api.apiPost.mockImplementation(async (_u: string, b: { email: string }) => { email = b.email; return {} })
    show(<ProfilePage />)
    await screen.findByText('old@isbat.com')
    open()
    await waitFor(() => expect(box()).toBeEnabled())
    fireEvent.change(box(), { target: { value: 'mine@isbat.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('University Email Saved!')
    await waitFor(() => expect(calls(STUDENT)).toBe(3))
    await quiet()
    expect(calls(STUDENT)).toBe(3)
  })
})

it('Student Master with two programmes picked: closing reloads both lists', async () => {
  url.qs = 'prog=p1,p2&intake=all'
  serve(master)
  show(<MasterPage />)
  await screen.findAllByText('2025011')
  const before = calls(LIST)
  fireEvent.click(document.querySelector('tbody .act-trigger') as HTMLElement)
  fireEvent.click(await screen.findByRole('button', { name: 'Sponsor' }))
  await waitFor(() => expect(calls(sponsor)).toBe(1))
  await waitFor(() => expect(document.body).not.toHaveTextContent(/Loading/))
  closeTop()
  await waitFor(() => expect(calls(LIST)).toBe(before * 2))
  expect(before).toBe(2)
})
