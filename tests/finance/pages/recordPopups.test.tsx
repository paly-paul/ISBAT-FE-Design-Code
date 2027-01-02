// The shared rule for View / Edit pop-ups (src/hooks/useRecordPopups.ts) on
// NCHE & Guild Payment. There is no API for one payment, so the student's
// payment history loads on every open and again on every close.
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NEVER, fail, show } from '../../academic/core/helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiPostForm: vi.fn(), apiPutForm: vi.fn() }))
const perms = vi.hoisted(() => ({ get: true, view: true, add: true, edit: true, cancel: true }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms, useMenuPagePermissions: () => perms }))
vi.mock('@/hooks/finance/usePaymentCancel', () => ({ useCancelPayment: () => ({ isPending: false, mutateAsync: vi.fn() }), useCancelPermissions: () => ({ canCancel: () => true }) }))
import Page from '@/app/finance/nche-guild-payment/page'

type Category = 'nche' | 'guild'
const HIT = { studentGuid: 's1', studentName: 'Alice T', studentNum: 'N1', applicationGuid: 'a1', programName: 'BBA', semesterName: 'Semester 2' }
const PROFILE = { applicationGuid: 'a1', studentGuid: 's1', appRefNo: 'APP-1', firstName: 'Alice', lastName: 'T', programName: 'BBA', studentNum: 'N1', studentRegNo: 'N1' }
const payment = (more = {}) => ({ paymentNcheGuid: 'p1', paymentGuildGuid: 'p1', applicationGuid: 'a1', studentGuid: 's1', intakeGuid: 'i1', payDate: '2026-12-01T00:00:00Z', amount: 10000, pnrNumber: '111', remarks: 'old', bankDeposit: 'SLIP', receipt: null, isCancelled: false, ...more })
const HISTORY = /payment-history\/s1$/
let items: object[] = [], reply: 'ok' | 'hang' | 'fail' = 'ok'

const calls = (re = HISTORY) => api.apiGet.mock.calls.filter(c => re.test(c[0] as string)).length
const quiet = () => new Promise(r => setTimeout(r, 40))
const closeTop = () => fireEvent.click([...document.querySelectorAll('.modal-close')].at(-1)!)
const popups = () => document.querySelectorAll('.modal-overlay.open').length
const press = (name: 'View' | 'Edit') => {
  fireEvent.click(document.querySelector('tbody .act-trigger') as HTMLElement)
  fireEvent.click(screen.getAllByRole('button', { name }).at(-1)!)
}
const amount = () => document.querySelector('.modal-md input[type=number]') as HTMLInputElement

async function openHistory(category: Category = 'nche') {
  show(<Page />)
  fireEvent.click(screen.getByPlaceholderText(/Reg. no or name/))
  fireEvent.focus(screen.getByPlaceholderText(/Reg. no or name/))
  fireEvent.click(await screen.findByText('Alice T'))
  if (category === 'guild') fireEvent.click(await screen.findByRole('button', { name: /Guild/ }))
  await waitFor(() => expect(calls(new RegExp(`${category}/payment-history`))).toBe(1))
  fireEvent.click((await screen.findAllByRole('button', { name: /Payment History/ }))[0])
  await waitFor(() => expect(document.querySelector('tbody .act-trigger')).not.toBeNull())
  api.apiGet.mockClear()
}

beforeEach(() => {
  vi.clearAllMocks()
  items = [payment()]; reply = 'ok'
  api.apiGet.mockImplementation((u: string) => {
    if (HISTORY.test(u) && reply !== 'ok') return reply === 'hang' ? NEVER : fail('History is down')
    // A few ms, as on a real network: never in the same instant as the click.
    return new Promise(done => setTimeout(done, 3)).then(() =>
      HISTORY.test(u) ? { items, totalPaid: [] } : /nche-search/.test(u) ? { items: [HIT], totalCount: 1 } : /student-profile/.test(u) ? PROFILE : [])
  })
})

describe.each(['nche', 'guild'] as const)('%s', category => {
  const own = new RegExp(`finance/${category}/payment-history/s1$`)
  it.each(['View', 'Edit'] as const)('%s loads the history on each open and each close', async name => {
    await openHistory(category)
    for (const n of [1, 2]) {
      press(name)
      expect(screen.getByText('Loading payment details…')).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByText('Loading payment details…')).toBeNull())
      expect(popups()).toBe(2)
      expect(calls(own)).toBe(2 * n - 1)
      closeTop()
      await waitFor(() => expect(calls(own)).toBe(2 * n))
      await quiet()
      expect(calls()).toBe(2 * n)
      expect(popups()).toBe(1)
    }
  })
})

it('View and Edit show what another user changed', async () => {
  await openHistory()
  items = [payment({ amount: 20000, remarks: 'new' })]
  press('View')
  await waitFor(() => expect(document.querySelector('.modal-sm')).toHaveTextContent('20,000'))
  closeTop(); await quiet()
  items = [payment({ amount: 30000 })]
  press('Edit')
  await waitFor(() => expect(amount()).toHaveValue(30000))
})

it('closing while it loads opens nothing', async () => {
  await openHistory()
  press('Edit'); closeTop()
  await quiet()
  expect(popups()).toBe(1)
})

it.each([
  ['the history can’t be loaded', () => { reply = 'fail' }, 'History is down'],
  ['the payment is gone', () => { items = [] }, 'This payment is no longer in the history.'],
  ['the payment was cancelled meanwhile', () => { items = [payment({ isCancelled: true })] }, 'This payment has been cancelled, so it can’t be edited.'],
] as [string, () => void, string][])('Edit says why it didn’t open: %s', async (_n, change, message) => {
  await openHistory()
  change(); press('Edit')
  expect(await screen.findByText(message)).toBeInTheDocument()
  expect(popups()).toBe(1)
})

it('a cancelled payment can still be viewed', async () => {
  await openHistory()
  items = [payment({ isCancelled: true })]
  press('View')
  await waitFor(() => expect(document.querySelector('.modal-sm')).toHaveTextContent('10,000'))
})

it('a save reloads the history once, and the success message stays until closed', async () => {
  api.apiPut.mockImplementation(async (_u: string, b: { amount: number }) => { items = [payment({ amount: b.amount })]; return { paymentNcheGuid: 'p1', amount: b.amount, remainingBalance: 500 } })
  await openHistory()
  press('Edit')
  await waitFor(() => expect(amount()).toHaveValue(10000))
  fireEvent.change(amount(), { target: { value: '40000' } })
  fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }))
  await screen.findByText('NCHE Payment Updated!')
  await quiet()
  expect(screen.getByText('NCHE Payment Updated!')).toBeInTheDocument()
  expect(calls()).toBe(2)
  fireEvent.click(screen.getAllByRole('button', { name: /^(OK|Done|Close|Continue)$/ }).at(-1)!)
  await quiet()
  expect(calls()).toBe(2)
  expect(popups()).toBe(1)
  expect(screen.getByText('40,000')).toBeInTheDocument()
})
