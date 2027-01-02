// Fee Structure: docs/academic-unit-tests/3-programme-master/FEE_STRUCTURE_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { deleteProgramFeeStructureComplete, getProgramFeeStructures } from '@/lib/api/academic/programFeeStructure'
import { fieldOf, pickOptionFor, shownIn } from '../../helpers/ui'
import { ALL, fail, openFilter, params, pickFilter, rowAction, rowOf, show, wait } from '../core/helpers'
import { amountIn, descBox, fee, feeCodeBox, feeRows, footer, line, lists, paged, pickIn, setIn, type User } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
const perms = vi.hoisted(() => ({ value: {} as Record<string, boolean> }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms.value }))
import Page from '@/app/academic/fee-structure/page'

let fees: ReturnType<typeof fee>[] = []
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url); if (o !== undefined) return o
    if (url.includes('Programfee-structure?')) return Promise.resolve(paged(fees, url))
    if (url.includes('/fee-lines/')) return Promise.resolve([line(1, 100), line(2, 50)])
    if (url.includes('Programfee-structure/hd/')) return Promise.resolve(fees.find(f => url.endsWith(`/${f.feeHdGuid}`)) ?? null)
    return Promise.resolve(lists(url) ?? null)
  })
}
const listUrls = () => api.apiGet.mock.calls.map(c => c[0] as string).filter(u => u.includes('Programfee-structure?') && u.includes('pageSize=10'))
const last = () => params(listUrls().at(-1)!)
const box = () => document.querySelector('input[placeholder^="Search"]') as HTMLInputElement
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState(null, '')
  perms.value = { ...ALL }; serve()
  fees = [fee(1), fee(2, { programGuid: 'p2', localOrForeign: true, status: false, intakeGuid: null, amtPer: 9, calcType: 2 })]
  let n = 0
  api.apiPost.mockImplementation((u: string, b: object) => {
    if (u.includes('by-guids')) return Promise.resolve(lists('/program-master/dropdown'))
    const f = { ...fee(9), ...b, feeHdGuid: `new${++n}` }; fees = [f, ...fees]; return Promise.resolve(f)
  })
  api.apiPut.mockImplementation((_u: string, b: { feeHdGuid: string }) => { fees = fees.map(f => f.feeHdGuid === b.feeHdGuid ? { ...f, ...b } : f); return Promise.resolve(b) })
  api.apiDelete.mockImplementation((u: string) => { fees = fees.filter(f => !u.includes(`/${f.feeHdGuid}/`)); return Promise.resolve(true) })
})
async function open() { const ui = show(<Page />); await screen.findByText('FEE1'); return ui }
const saves = () => api.apiPost.mock.calls.filter(c => (c[0] as string).includes('save-complete')).map(c => c[1])
const saveBtn = () => screen.getByRole('button', { name: /Save Fee Structure|Saving…/ })
async function openAdd() { const ui = await open(); await ui.user.click(screen.getByRole('button', { name: /New Fee Structure/ })); return ui }
async function fill(user: User, code: string, programme = 'Info Tech 1 (BIT1)') {
  await pickOptionFor(user, 'Programme', programme)
  setIn(feeCodeBox(), code); setIn(descBox(), `${code} fees`)
  await user.click((await screen.findAllByRole('button', { name: /Add Fee Item/ }))[0])
  await pickIn(user, feeRows()[0], 'Tuition'); setIn(amountIn(feeRows()[0]), '10')
}
async function openEdit(code = 'FEE1') { const ui = await open(); await rowAction(code, 'Edit'); await waitFor(() => expect(feeRows()).toHaveLength(2)); return ui }
const pri = () => feeRows().map(r => (r.querySelector('input[placeholder="e.g. 1"]') as HTMLInputElement))

describe('the list', () => {
  it('shows each one', async () => {
    await open(); await screen.findByText('Info Tech 1 (BIT1)')
    expect(screen.getByText('Programme Fee Structure')).toBeInTheDocument()
    expect(rowOf('FEE1')).toHaveTextContent('FEE1Fees 1Info Tech 1 (BIT1)20261LocalActive')
    expect(rowOf('FEE2')).toHaveTextContent('FEE2Fees 2Business (BBA)—ForeignInactive')
    expect(last()).toEqual({ pageNumber: '1', pageSize: '10' })
  })
  it('a failure gives the reason and a Retry, not "No data yet"', async () => {
    serve(u => u.includes('Programfee-structure?') ? fail('Service down') : undefined)
    const { user } = show(<Page />)
    expect(await screen.findByText("Couldn't load fee structures")).toBeInTheDocument()
    expect(screen.getByText('Service down')).toBeInTheDocument()
    expect(screen.queryByText('No data yet')).toBeNull()
    serve(); await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('FEE1')).toBeInTheDocument()
  })
  it('search: two letters, one request once typing stops', async () => {
    const { user } = await open()
    await user.type(box(), 'f'); await wait(450); expect(listUrls()).toHaveLength(1)
    await user.type(box(), 'ee1')
    await waitFor(() => expect(last()).toMatchObject({ search: 'fee1', pageNumber: '1' }))
    expect(listUrls()).toHaveLength(2)
    await user.click(await screen.findByRole('button', { name: /FEE1.*Fees 1/ }))
    expect(await screen.findByText('Basic Details')).toBeInTheDocument()
  })
  it('a suggested programme narrows the list, and its label can be cleared', async () => {
    const { user } = await open()
    await user.type(box(), 'business')
    await user.click(await screen.findByRole('button', { name: /Business.*Programme · BBA/ }))
    await waitFor(() => expect(last()).toMatchObject({ programGuids: 'p2' }))
    expect(screen.getByText(/Programme: Business/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear programme filter' }))
    expect(screen.queryByText(/Programme: Business/)).toBeNull()
  })
  it('filters by programme', async () => {
    await open(); await pickFilter('Programme', 'Business (BBA)')
    await waitFor(() => expect(last()).toMatchObject({ programGuids: 'p2', pageNumber: '1' }))
  })
  it.each([['Intake', '20262 — Fall 2026', 'intakeGuid', 'i2'], ['Local / Foreign', 'Foreign', 'localOrForeign', '1'], ['Status', 'Inactive', 'status', 'false']])('filters by %s', async (col, choice, key, value) => {
    await open(); openFilter(col)
    fireEvent.click(await screen.findByRole('radio', { name: choice })); fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(last()).toMatchObject({ [key]: value, pageNumber: '1' }))
  })
  it('empty: "No data yet", or "No results found" with Clear filters', async () => {
    fees = []; const { user } = show(<Page />)
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
    await user.type(box(), 'zz'); expect(await screen.findByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/i }))
    expect(await screen.findByText('No data yet')).toBeInTheDocument()
  })
  it('follows the permissions', async () => {
    perms.value = { get: true }; await open()
    expect(screen.queryByRole('button', { name: /New Fee Structure/ })).toBeNull()
    await rowAction('FEE1', 'View')
    for (const n of ['Edit', 'Delete', /Edit Details/]) expect(screen.queryByRole('button', { name: n })).toBeNull()
  })
  it('Delete asks first; one in use says where and stays', async () => {
    const { user } = await open(); await rowAction('FEE1', 'Delete'); await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.apiDelete).not.toHaveBeenCalled()
    api.apiDelete.mockRejectedValueOnce(new AuthError('fee_in_use', 'In use (Students).'))
    await rowAction('FEE1', 'Delete'); await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('In use (Students).')).toBeInTheDocument()
    expect(screen.getByText('FEE1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Fee structure deleted successfully')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('FEE1')).toBeNull())
  })
  it('deleting the only one on the last page goes back a page', async () => {
    fees = Array.from({ length: 11 }, (_, i) => fee(i + 1))
    const { user } = await open(); await user.click(screen.getByRole('button', { name: /Next/ })); await screen.findByText('FEE11')
    await rowAction('FEE11', 'Delete'); await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('FEE1')).toBeInTheDocument()
  })
})

describe('Add', () => {
  it('needs a code, a description, and a ledger and currency for every item', async () => {
    const { user } = await openAdd()
    expect(saveBtn()).toBeDisabled()
    await pickOptionFor(user, 'Programme', 'Info Tech 1 (BIT1)')
    expect(await screen.findByText('Year One - Semester Two')).toBeInTheDocument()
    setIn(feeCodeBox(), 'A'); setIn(descBox(), '  '); expect(saveBtn()).toBeDisabled()
    setIn(descBox(), 'x'); expect(saveBtn()).toBeEnabled()
    await user.click(screen.getAllByRole('button', { name: /Add Fee Item/ })[0])
    expect(screen.getByText('Select a currency and ledger for every fee item before saving.')).toBeInTheDocument()
    expect(feeRows()[0]).toHaveTextContent('UGX — Shilling')
    await pickIn(user, feeRows()[0], 'Tuition'); setIn(amountIn(feeRows()[0]), '-1')
    expect(screen.getByText("A fee amount can't be negative.")).toBeInTheDocument(); expect(saveBtn()).toBeDisabled()
    expect([feeCodeBox().maxLength, descBox().maxLength]).toEqual([50, 100])
  })
  it('saves it, and it is in the list; an empty priority is its position', async () => {
    const { user } = await openAdd(); await fill(user, 'NEW')
    await user.click(saveBtn())
    expect(await screen.findByText('Fee Structure Saved!')).toBeInTheDocument()
    expect(screen.getByText('1 fee structure saved successfully.')).toBeInTheDocument()
    expect(saves()).toEqual([{ feeCode: 'NEW', feeDesc: 'NEW fees', status: true, localOrForeign: false, programGuid: 'p1', lef: null, cef: null, ace: null, lec: null, cec: null, acec: null, calcType: 1, amtPer: null, intakeGuid: null, feeLines: [{ semesterGuid: 'x1', ledgerGuid: 'le1', currencyGuid: 'c1', ledgerNum: 1, amount: 10 }] }])
    expect(await screen.findByText('NEW')).toBeInTheDocument()
  })
  it('another programme starts without the first one’s fee items', async () => {
    const { user } = await openAdd(); await fill(user, 'NEW')
    await pickOptionFor(user, 'Programme', 'Info Tech 1 (BIT1)')
    await pickOptionFor(user, 'Programme', 'Business (BBA)'); await waitFor(() => expect(screen.queryByText('Year One - Semester Two')).toBeNull())
    await user.click(saveBtn()); await screen.findByText('Fee Structure Saved!')
    expect(saves()[0]).toMatchObject({ programGuid: 'p2', feeCode: 'NEW', feeLines: [] })
  })
  it('several: a failure part-way, then only the rest is sent', async () => {
    const { user } = await openAdd(); await fill(user, 'A')
    await user.click(screen.getByRole('button', { name: /Add Fee Structure/ })); await fill(user, 'B', 'Business (BBA)')
    const real = api.apiPost.getMockImplementation()!
    let refused = false
    api.apiPost.mockImplementation((u: string, b: { feeCode: string }) => { if (b.feeCode === 'B' && !refused) { refused = true; return fail('Fee code already exists.') } return real(u, b) })
    await user.click(saveBtn())
    expect(await screen.findByText("Couldn't Save Fee Structure")).toBeInTheDocument()
    expect(screen.getByText('Fee code already exists.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/ }))
    setIn(feeCodeBox(), 'C'); await user.click(saveBtn())
    expect(await screen.findByText('2 fee structures saved successfully.')).toBeInTheDocument()
    expect(saves().map(s => s.feeCode)).toEqual(['A', 'B', 'C'])
    expect(api.apiPut).not.toHaveBeenCalled()
  })
  it('closed while saving, then refused: the page says so', async () => {
    const { user } = await openAdd(); await fill(user, 'A')
    let refuse!: (e: Error) => void
    api.apiPost.mockReturnValueOnce(new Promise((_, j) => { refuse = j }))
    await user.click(saveBtn()); expect(saveBtn()).toBeDisabled()
    await user.click(footer('Cancel')); await user.click(await screen.findByRole('button', { name: /^Discard/ }))
    refuse(new Error('Too late'))
    expect(await screen.findByText('Too late')).toBeInTheDocument()
  })
  it('closes at once when untouched, and asks when changed; a click outside does nothing', async () => {
    const { user } = await openAdd()
    fireEvent.click(document.querySelector('.modal-overlay') as HTMLElement); expect(saveBtn()).toBeInTheDocument()
    await user.click(footer('Cancel')); expect(document.querySelector('#new-fee-structure-modal')).toBeNull()
    await user.click(screen.getByRole('button', { name: /New Fee Structure/ })); await wait(20)
    await pickOptionFor(user, 'Programme', 'Info Tech 1 (BIT1)'); await user.click(footer('Cancel'))
    expect(await screen.findByText(/Discard changes/i)).toBeInTheDocument()
  })
  it('semesters: none, or not loaded', async () => {
    serve(u => u.includes('/semesters/') ? (u.includes('p2') ? Promise.resolve([]) : fail('It is down')) : undefined)
    const { user } = await openAdd(); await pickOptionFor(user, 'Programme', 'Info Tech 1 (BIT1)')
    expect(await screen.findByText('Couldn’t load semesters: It is down')).toBeInTheDocument()
    expect(screen.queryByText('No semesters found for this programme.')).toBeNull()
    await pickOptionFor(user, 'Programme', 'Business (BBA)')
    expect(await screen.findByText('No semesters found for this programme.')).toBeInTheDocument()
  })
  it.each([['Programme', '/program-master/dropdown', 'programmes'], ['Base Currency', '/currencies/dropdown', 'currencies']])('says when the %s list can’t be loaded', async (label, part, what) => {
    serve(u => u.includes(part) ? fail('It is down') : undefined)
    await openAdd()
    expect(await within(fieldOf(label)).findByText(`Couldn’t load ${what}: It is down`)).toBeInTheDocument()
  })
})

describe('Edit, copy and View', () => {
  it('Edit fills the form, and an inactive one stays inactive', async () => {
    serve(u => u.includes('/fee-lines/') ? Promise.resolve([line(1, 100, { semesterGuid: 'y1' }), line(2, 50, { semesterGuid: 'y1' })]) : undefined)
    const { user } = await openEdit('FEE2')
    expect(shownIn('Programme')).toBe('Business (BBA)')
    expect(fieldOf('Programme').querySelector('.ss-trigger')).toBeDisabled()
    setIn(descBox(), 'Changed'); await user.click(saveBtn())
    expect(await screen.findByText('Fee Structure Updated!')).toBeInTheDocument()
    expect(api.apiPut.mock.calls[0][0]).toBe('/api/v1/academic/Programfee-structure/hd/h2/update-complete')
    expect(api.apiPut.mock.calls[0][1]).toMatchObject({ feeDesc: 'Changed', status: false, localOrForeign: true, lec: 7, calcType: 2, amtPer: 9, feeLines: [{ ledgerNum: 1, amount: 100 }, { ledgerNum: 2, amount: 50 }] })
    expect(await screen.findByText('Changed')).toBeInTheDocument()
  })
  it('moving an item moves its priority; an own priority is kept', async () => {
    const { user } = await openEdit()
    await user.click(within(feeRows()[1]).getAllByRole('button')[0])
    expect(feeRows().map(r => amountIn(r).value)).toEqual(['50', '100']); expect(pri().map(i => i.value)).toEqual(['1', '2'])
    setIn(pri()[0], ''); setIn(pri()[1], '9'); await user.click(saveBtn()); await screen.findByText('Fee Structure Updated!')
    expect(api.apiPut.mock.calls[0][1].feeLines.map((l: { ledgerNum: number; amount: number }) => [l.ledgerNum, l.amount])).toEqual([[1, 50], [9, 100]])
  })
  it('the base currency moves the items that follow it', async () => {
    const { user } = await openEdit(); await pickIn(user, feeRows()[1], 'USD — Dollar', 1)
    await pickOptionFor(user, 'Base Currency', 'EUR (Euro)')
    expect(feeRows()[0]).toHaveTextContent('EUR')
    expect(feeRows()[1]).toHaveTextContent('USD')
  })
  it('Edit says when the fees can’t be loaded', async () => {
    serve(u => u.includes('/fee-lines/') ? fail('x') : undefined)
    await open(); await rowAction('FEE1', 'Edit')
    expect(await screen.findByText("Couldn't Load Fee Structure")).toBeInTheDocument()
  })
  it('a copy from another programme goes to the matching semester', async () => {
    serve(u => u.includes('/fee-lines/h2') ? Promise.resolve([line(1, 70, { semesterGuid: 'y1' }), line(2, 5, { semesterGuid: 'gone' })]) : undefined)
    const { user } = await openAdd(); await pickOptionFor(user, 'Programme', 'Info Tech 1 (BIT1)'); await screen.findByText('Year One - Semester Two')
    setIn(feeCodeBox(), 'MINE'); setIn(descBox(), 'Mine')
    await user.click(within(fieldOf('Copy Fee Code')).getAllByRole('button')[0]); await user.click(await screen.findByTitle('FEE2 — Business'))
    expect(await screen.findByText(/Copied fees from FEE2 — 1 fee line was skipped/)).toBeInTheDocument()
    await user.click(saveBtn()); await screen.findByText('Fee Structure Saved!')
    expect(saves()[0]).toMatchObject({ feeCode: 'MINE', localOrForeign: true, calcType: 2, amtPer: 9, feeLines: [{ semesterGuid: 'x1', amount: 70 }] })
  })
  it('a copy that can’t load says so', async () => {
    serve(u => u.includes('/fee-lines/') ? fail('No lines') : undefined)
    const { user } = await openAdd(); await pickOptionFor(user, 'Programme', 'Info Tech 1 (BIT1)')
    await user.click(within(fieldOf('Copy Fee Code')).getAllByRole('button')[0]); await user.click(await screen.findByTitle('FEE1'))
    expect(await screen.findByText('Couldn’t load that code’s fees: No lines')).toBeInTheDocument()
  })
  it('View shows the three tabs, and opens Edit', async () => {
    const { user } = await open(); await rowAction('FEE1', 'View')
    await screen.findByText('Basic Details')
    const modal = document.querySelector('.modal') as HTMLElement
    await waitFor(() => expect(modal).toHaveTextContent('ProgrammeInfo Tech 1 (BIT1)IntakeSpring 2026'))
    await user.click(screen.getByRole('tab', { name: /Fees & Discounts/ })); expect(modal).toHaveTextContent('Discount Value5')
    await user.click(screen.getByRole('tab', { name: /Semester Fees/ })); expect(modal).toHaveTextContent('2 items · 150 Shilling1.Tuition100 Shilling')
    await user.click(screen.getByRole('button', { name: /Edit Details/ }))
    await waitFor(() => expect(feeCodeBox()).toHaveValue('FEE1'))
  })
  it('View says why it can’t load', async () => {
    serve(u => u.includes('/fee-lines/') ? Promise.reject(new AuthError('x', 'Fees were removed.')) : undefined)
    await open(); await rowAction('FEE1', 'View')
    expect(await screen.findByText('Fees were removed.')).toBeInTheDocument()
  })
})

describe('requests', () => {
  it('sends only what is used, and copes with an empty answer', async () => {
    api.apiGet.mockResolvedValue(null)
    await expect(getProgramFeeStructures(2, 10, { programGuids: ['a', 'b'], status: false }, ' x ')).resolves.toMatchObject({ items: [], totalCount: 0 })
    expect(api.apiGet).toHaveBeenLastCalledWith('/api/v1/academic/Programfee-structure?pageNumber=2&pageSize=10&programGuids=a&programGuids=b&status=false&search=x')
    api.apiDelete.mockReturnValueOnce(fail('no'))
    await expect(deleteProgramFeeStructureComplete('h1')).rejects.toThrow('no')
  })
})
