// Advanced Payments: parts 1 and 3 "Utility functions" and "Pages"
// (docs/finance-unit-tests/2-payment-collection/ADVANCED_PAYMENTS_UNIT_TESTS.md).
// The deposit status and amount format live inside the page file, so they're
// checked through what the page shows. The deposit list hook is fixed data,
// each student's profile comes from a mocked request, and the New / Edit /
// Cancel pop-ups (tested on their own) are stand-ins.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))

const list: { current: { data?: { items: unknown[]; totalCount: number }; isLoading: boolean }; calls: unknown[][] } = { current: { isLoading: false }, calls: [] }
vi.mock('@/hooks/finance/usePayments', () => ({
  usePaymentAdvances: (...args: unknown[]) => { list.calls.push(args); return list.current },
}))
vi.mock('@/lib/api/finance/paymentConsole', async o => ({
  ...(await o<typeof import('@/lib/api/finance/paymentConsole')>()),
  getStudentProfile: vi.fn(),
}))
vi.mock('@/hooks/finance/useCurrencies', () => ({
  useCurrencyDropdownOptions: () => ({ data: [
    { currencyGuid: 'ugx', currencyCode: 'UGX', currencyName: 'Uganda Shilling' },
    { currencyGuid: 'usd', currencyCode: 'USD', currencyName: 'US Dollar' },
  ], isLoading: false }),
}))
const cancelAllowed = { current: true }
const cancelMutation = { isPending: false, mutateAsync: vi.fn(async (_v?: unknown) => undefined) }
vi.mock('@/hooks/finance/usePaymentCancel', () => ({
  useCancelPayment: () => cancelMutation,
  useCancelPermissions: () => ({ get advance() { return cancelAllowed.current }, canCancel: () => cancelAllowed.current }),
}))
vi.mock('@/components/modals/finance/NewAdvanceDepositModal', () => ({
  NewAdvanceDepositModal: (p: { isOpen: boolean }) => (p.isOpen ? <div role="dialog" aria-label="New deposit" /> : null),
}))
vi.mock('@/components/modals/finance/EditAdvanceDepositModal', () => ({
  EditAdvanceDepositModal: (p: { isOpen: boolean; target: Record<string, unknown> | null }) =>
    p.isOpen ? <div role="dialog" aria-label="Edit deposit">{JSON.stringify(p.target)}</div> : null,
}))
vi.mock('@/components/modals/finance/CancelPaymentModal', () => ({
  CancelPaymentModal: (p: { target: { label: string } | null; onConfirm: (r: string) => Promise<unknown> }) =>
    p.target ? <div role="dialog" aria-label="Cancel payment">{p.target.label}<button onClick={() => p.onConfirm('why')}>confirm</button></div> : null,
}))

import * as consoleApi from '@/lib/api/finance/paymentConsole'
import Page from '@/app/finance/advanced-payments/page'

type User = ReturnType<typeof renderUi>['user']
const deposit = (over: Record<string, unknown> = {}) => ({
  paymentAdvanceGuid: 'g1', applicationGuid: 'a1', studentGuid: 's1', advPaymentCode: 'ADV-001', payDate: '2026-12-01T00:00:00',
  amount: 1234.567, balance: 1234.567, currency: { currencyGuid: 'usd', currencyCode: 'USD' }, payType: 1, receipt: 'RCP-1',
  bank: { bankGuid: 'bk1' }, remarks: 'early', isCancelled: false, ...over,
})
const profiles: Record<string, unknown> = {
  a1: { firstName: 'Alice', lastName: 'Tumukunde', appRefNo: 'APP-1', studentNum: 'STU1', programName: 'BBA' },
  a2: { firstName: 'Bob', lastName: null, appRefNo: 'APP-2', studentNum: null, programName: 'BIT' },
}
function setRows(items: unknown[], totalCount = items.length) { list.current = { data: { items, totalCount }, isLoading: false } }
const bodyRows = () => Array.from(document.querySelectorAll('tbody tr')).filter(r => r.querySelectorAll('td').length > 3)
const cells = (i = 0) => Array.from(bodyRows()[i].querySelectorAll('td')).map(c => c.textContent)
const searchBox = () => screen.getByPlaceholderText('Search by name or student no… (this page)')
const openActions = (user: User, i = 0) => user.click(document.querySelectorAll('.act-trigger')[i] as HTMLElement)

beforeEach(() => {
  for (const k of Object.keys(perms)) delete perms[k]
  perms.create = true
  cancelAllowed.current = true
  cancelMutation.mutateAsync.mockClear()
  list.calls = []
  setRows([deposit()])
  vi.mocked(consoleApi.getStudentProfile).mockReset().mockImplementation(async (g: string) => profiles[g] as never)
})

describe('the table', () => {
  it('while loading', () => {
    list.current = { isLoading: true }
    renderUi(<Page />)
    expect(screen.getByText('Loading records…')).toBeInTheDocument()
  })
  it('no deposits: the empty message', () => {
    setRows([])
    renderUi(<Page />)
    expect(screen.getByText('No data yet')).toBeInTheDocument()
  })
  it('each deposit: student, code, date, amount, currency, method, remaining and receipt', async () => {
    renderUi(<Page />)
    await waitFor(() => expect(cells()[1]).toBe('Alice TumukundeSTU1'))
    expect(cells().slice(2)).toEqual(['ADV-001', '01/12/2026', '1,234.57', 'USD', 'Cash', '1,234.57', 'RCP-1'])
  })
  it('the name shows "—" until the profile loads; no student no falls back to the ref', async () => {
    let finish: (v: unknown) => void = () => {}
    vi.mocked(consoleApi.getStudentProfile).mockImplementation(() => new Promise(r => { finish = r }) as never)
    setRows([deposit({ applicationGuid: 'a2' })])
    renderUi(<Page />)
    expect(cells()[1]).toBe('——')
    finish(profiles.a2)
    await waitFor(() => expect(cells()[1]).toBe('BobAPP-2'))
  })
  it('one profile request per student on the page', async () => {
    setRows([deposit(), deposit({ paymentAdvanceGuid: 'g2' }), deposit({ paymentAdvanceGuid: 'g3', applicationGuid: 'a2' })])
    renderUi(<Page />)
    await waitFor(() => expect(cells(2)[1]).toBe('BobAPP-2'))
    expect(consoleApi.getStudentProfile).toHaveBeenCalledTimes(2)
  })
  it('no access to student details: one warning above the table', async () => {
    vi.mocked(consoleApi.getStudentProfile).mockRejectedValue(new AuthError('forbidden'))
    setRows([deposit(), deposit({ paymentAdvanceGuid: 'g2', applicationGuid: 'a2' })])
    renderUi(<Page />)
    expect(await screen.findByRole('alert')).toHaveTextContent("You don't have access to view this student's details. Please contact an administrator.")
  })
  it.each([
    [0, 'Fully Drawn', '—', 'text-muted'],
    [1234.567, 'Available', '1,234.57', 'text-amber'],
    [500, 'Partially Drawn', '500', 'text-amber'],
  ])('balance %s (%s): remaining shows "%s"', (balance, _label, shown, cls) => {
    setRows([deposit({ balance })])
    renderUi(<Page />)
    const remaining = bodyRows()[0].querySelectorAll('td')[7]
    expect(remaining).toHaveTextContent(shown)
    expect(remaining).toHaveClass(cls)
  })
  it('methods: their names; an unknown one shows "Type {n}"', () => {
    setRows([deposit({ payType: 2 }), deposit({ paymentAdvanceGuid: 'g2', payType: 9 })])
    renderUi(<Page />)
    expect(cells(0)[6]).toBe('Cheque')
    expect(cells(1)[6]).toBe('Type 9')
  })
  it('no currency or receipt: "—"', () => {
    setRows([deposit({ currency: null, receipt: null })])
    renderUi(<Page />)
    expect(cells()[5]).toBe('—')
    expect(cells()[8]).toBe('—')
  })
})

describe('search and filters', () => {
  beforeEach(() => {
    setRows([deposit(), deposit({ paymentAdvanceGuid: 'g2', applicationGuid: 'a2', advPaymentCode: 'ADV-002', receipt: 'RCP-2' })])
  })
  it('1 character doesn\'t narrow the table', async () => {
    const { user } = renderUi(<Page />)
    await waitFor(() => expect(cells(1)[1]).toBe('BobAPP-2'))
    await user.type(searchBox(), 'B')
    expect(bodyRows()).toHaveLength(2)
  })
  it.each([['bob', 'BobAPP-2'], ['stu1', 'Alice TumukundeSTU1'], ['adv-002', 'BobAPP-2'], ['rcp-1', 'Alice TumukundeSTU1']])('"%s" narrows this page', async (q, who) => {
    const { user } = renderUi(<Page />)
    await waitFor(() => expect(cells(1)[1]).toBe('BobAPP-2'))
    await user.type(searchBox(), q)
    expect(bodyRows()).toHaveLength(1)
    expect(cells()[1]).toBe(who)
  })
  it('nothing matches: the empty message, and Clear filters clears it', async () => {
    const { user } = renderUi(<Page />)
    await user.type(searchBox(), 'zzz')
    expect(screen.getByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(searchBox()).toHaveValue('')
    expect(bodyRows()).toHaveLength(2)
  })
  it('the currency filter asks the server and goes back to page 1; clearing shows all', async () => {
    setRows([deposit()], 25)
    const { user } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(list.calls.at(-1)).toEqual([2, 10, true, null, null])
    await user.click(screen.getByRole('columnheader', { name: /Cur\./ }))
    await user.click(screen.getByLabelText('USD — US Dollar'))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(list.calls.at(-1)).toEqual([1, 10, true, null, 'usd'])
    await user.click(screen.getByRole('columnheader', { name: /Cur\./ }))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(list.calls.at(-1)).toEqual([1, 10, true, null, null])
  })
  it('more than 10: pages of 10', async () => {
    setRows([deposit()], 25)
    const { user } = renderUi(<Page />)
    expect(list.calls.at(-1)).toEqual([1, 10, true, null, null])
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(list.calls.at(-1)![0]).toBe(2)
  })
})

describe('actions', () => {
  it('New Deposit opens the pop-up; no create permission hides it', async () => {
    const { user, unmount } = renderUi(<Page />)
    await user.click(screen.getByRole('button', { name: /New Deposit/ }))
    expect(screen.getByRole('dialog', { name: 'New deposit' })).toBeInTheDocument()
    unmount()
    delete perms.create
    renderUi(<Page />)
    expect(screen.queryByRole('button', { name: /New Deposit/ })).not.toBeInTheDocument()
  })
  it('Edit opens the pop-up with that deposit', async () => {
    const { user } = renderUi(<Page />)
    await waitFor(() => expect(cells()[1]).toBe('Alice TumukundeSTU1'))
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    expect(JSON.parse(screen.getByRole('dialog', { name: 'Edit deposit' }).textContent!)).toEqual({
      paymentAdvanceGuid: 'g1', advPaymentCode: 'ADV-001', amount: 1234.567, balance: 1234.567, payDate: '2026-12-01T00:00:00',
      bankGuid: 'bk1', remarks: 'early', currencyCode: 'USD', studentLabel: 'Alice Tumukunde · STU1',
    })
  })
  it('no Advanced Payments cancel permission: no Cancel', async () => {
    cancelAllowed.current = false
    const { user } = renderUi(<Page />)
    await openActions(user)
    expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
  })
  it('Cancel names the deposit; confirming cancels it as category 5', async () => {
    const { user } = renderUi(<Page />)
    await waitFor(() => expect(cells()[1]).toBe('Alice TumukundeSTU1'))
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Cancel/ }))
    expect(screen.getByRole('dialog', { name: 'Cancel payment' })).toHaveTextContent('Advance deposit ADV-001 · RCP-1 · 1,234.57 USD · Alice Tumukunde')
    await user.click(screen.getByRole('button', { name: 'confirm' }))
    expect(cancelMutation.mutateAsync).toHaveBeenCalledWith({ category: 5, guid: 'g1', reason: 'why' })
  })
  it('a deposit with no receipt says "no receipt"', async () => {
    setRows([deposit({ receipt: null })])
    const { user } = renderUi(<Page />)
    await openActions(user)
    await user.click(screen.getByRole('button', { name: /Cancel/ }))
    expect(screen.getByRole('dialog', { name: 'Cancel payment' })).toHaveTextContent('ADV-001 · no receipt ·')
  })
  it('a cancelled deposit: the badge and no Actions menu', () => {
    setRows([deposit({ isCancelled: true, cancelReason: 'Duplicate' })])
    renderUi(<Page />)
    expect(screen.getByText('Duplicate')).toBeInTheDocument()
    expect(within(bodyRows()[0] as HTMLElement).queryByRole('button')).not.toBeInTheDocument()
    expect(document.querySelector('.act-trigger')).not.toBeInTheDocument()
  })
})
