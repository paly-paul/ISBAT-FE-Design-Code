// Programme Master, the Add / Edit form: docs/academic-unit-tests/3-programme-master/PROGRAMME_MASTER_UNIT_TESTS.md
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { fieldOf, pickOptionFor, shownIn } from '../../helpers/ui'
import { ALL, fail, rowAction, show, wait } from '../core/helpers'
import { amountIn, codeBox, descBox, fee, feeCodeBox, feeRows, footer, fullOf, line, lists, nameBox, paged, pickIn, prog, setIn, type User } from './helpers'

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn(), apiPostForm: vi.fn(), apiPutForm: vi.fn() }))
vi.mock('@/lib/api/client', async o => ({ ...(await o<object>()), ...api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => ALL }))
import Page from '@/app/academic/programme-master/page'

const CREATED = { ...prog(9), semesters: fullOf(9).semesters }
let full: ReturnType<typeof fullOf>
function serve(over: (url: string) => unknown = () => undefined) {
  api.apiGet.mockImplementation((url: string) => {
    const o = over(url); if (o !== undefined) return o
    if (url.includes('/full-details')) return Promise.resolve(full)
    if (url.includes('/program-master?')) return Promise.resolve(paged([prog(1)], url))
    if (url.includes('/program-master/fee-structures?')) return Promise.resolve({ items: [fee(5, { programGuid: 'p2', amtPer: 9, lef: 3 })], totalCount: 1 })
    if (url.includes('/h5/fee-lines')) return Promise.resolve([line(1, 70, { semesterGuid: 'y1' }), line(1, 30, { semesterGuid: 'gone' })])
    if (url.includes('/courseunits/u1')) return Promise.resolve({ courseUnitGuid: 'u1', courseUnitCode: 'CU1', courseUnitName: 'Unit 1', syllabus: null, outlines: [] })
    return Promise.resolve(lists(url) ?? null)
  })
}
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState(null, '')
  full = fullOf(1); serve()
  api.apiPostForm.mockResolvedValue(CREATED); api.apiPutForm.mockResolvedValue({}); api.apiPut.mockResolvedValue({})
  let n = 0
  api.apiPost.mockImplementation((_u: string, b: object) => Promise.resolve({ ...b, feeHdGuid: `new${++n}` }))
})
const form = (call: unknown[]) => Object.fromEntries((call[1] as FormData).entries())
const tab = (t: string) => fireEvent.click(within(document.querySelector('.prog-steps') as HTMLElement).getByText(t))
const step = { details: 'Programme Details', units: 'Course Unit Allocation', fees: 'Semester-wise Fee Structure' }
const main = () => document.querySelector('.fsm-main') as HTMLElement
const add = () => fireEvent.click(screen.getByRole('button', { name: /Add Programme/ }))
async function openAdd() { const ui = show(<Page />); await screen.findByText('BIT1'); add(); await waitFor(() => expect(fieldOf('Intake')).toHaveTextContent('20261')); return ui }
async function openEdit() { const ui = show(<Page />); await screen.findByText('BIT1'); await rowAction('BIT1', 'Edit'); await waitFor(() => expect(codeBox()).toHaveValue('BIT1')); await wait(0); return ui }
async function pickFaculty(user: User, name: RegExp) {
  await user.click(within(fieldOf('Faculty')).getAllByRole('button')[0])
  await user.click(await waitFor(() => { const o = [...document.querySelectorAll('.ss-drop .col-filter-opt')].find(o => name.test(o.textContent!)); expect(o).toBeTruthy(); return o! }))
}
async function fill1(user: User) {
  setIn(codeBox(), ' NEW1 '); setIn(nameBox(), 'New programme'); setIn(screen.getByPlaceholderText('e.g. 24'), '2')
  await pickOptionFor(user, 'Programme Group', 'Computing'); await pickIn(user, fieldOf('Programme Level'), 'Bachelor'); await pickFaculty(user, /Science/)
}
const go = (name: RegExp | string) => fireEvent.click(footer(name))
async function toStep2(user: User) { await fill1(user); go(/Save & Continue/); await screen.findByText('No course units assigned yet') }
async function addUnit(user: User, code: string) {
  await user.click(screen.getByPlaceholderText('Search course units to add…'))
  const hit = await screen.findByText(code)
  fireEvent.mouseDown(hit); fireEvent.click(hit)
  await waitFor(() => expect(within(main()).getByText(code)).toBeInTheDocument())
  // Leave the picker, so the next click opens it again.
  fireEvent.mouseDown(document.body); (document.activeElement as HTMLElement).blur()
}
const newFee = async (user: User, code: string, amount = '10') => {
  setIn(feeCodeBox(), code); setIn(descBox(), `${code} fees`)
  await user.click(screen.getAllByRole('button', { name: /Add Fee Item/ })[0])
  await pickIn(user, feeRows()[0], 'Tuition'); setIn(amountIn(feeRows()[0]), amount)
}

describe('the form as a whole', () => {
  it('opens Add empty, with the current intake', async () => {
    await openAdd()
    expect([codeBox().value, nameBox().value]).toEqual(['', ''])
    expect(fieldOf('Intake')).toHaveTextContent('20261 — Spring 2026')
    expect([codeBox().maxLength, nameBox().maxLength]).toEqual([25, 150])
  })
  it('Edit waits for the programme, then fills every step', async () => {
    let answer!: (v: unknown) => void
    serve(u => u.includes('/full-details') ? new Promise(r => { answer = r }) : undefined)
    show(<Page />); await screen.findByText('BIT1'); await rowAction('BIT1', 'Edit')
    expect(await screen.findByText('Loading programme details…')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('e.g. BCA-2031')).toBeNull()
    answer(full)
    await waitFor(() => expect(codeBox()).toHaveValue('BIT1'))
    expect([shownIn('Programme Group'), shownIn('Programme Level')]).toEqual(['Computing', 'Bachelor'])
    expect(screen.getByDisplayValue('Main')).toBeInTheDocument()
    tab(step.units)
    expect(main()).toHaveTextContent(/CU1Unit 1.*CU2Unit 2/)
    tab(step.fees)
    expect(feeCodeBox()).toHaveValue('FEE1')
    expect(feeRows().map(r => amountIn(r).value)).toEqual(['100', '50'])
  })
  it('Edit can’t load: says why, and opening it again tries again', async () => {
    serve(u => u.includes('/full-details') ? fail('Service down') : undefined)
    const { user } = show(<Page />); await screen.findByText('BIT1'); await rowAction('BIT1', 'Edit')
    expect(await screen.findByText("Couldn't Load Programme")).toBeInTheDocument()
    expect(screen.getByText('Service down')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('e.g. BCA-2031')).toBeNull()
    await user.click(screen.getByRole('button', { name: /Try Again/ }))
    serve(); await rowAction('BIT1', 'Edit')
    await waitFor(() => expect(codeBox()).toHaveValue('BIT1'))
  })
  it.each([
    ['Programme Group', '/program-groups/dropdown', 'programme groups', step.details], ['Programme Level', '/program-levels/dropdown', 'programme levels', step.details],
    ['Application Fee & Late Fee', '/currencies/dropdown', 'currencies', step.details], ['Unit Type', '/unit-types/', 'unit types', step.units], ['Unit Category', '/unit-categories/', 'unit categories', step.units],
    ['Ledger', '/ledgers/dropdown', 'ledgers', step.fees],
  ])('says so when the %s list can’t be loaded', async (_l, part, what, on) => {
    serve(u => u.includes(part) ? fail('It is down') : undefined)
    await openEdit(); tab(on)
    expect((await screen.findAllByText(`Couldn’t load ${what}: It is down`)).length).toBeGreaterThan(0)
  })
  it('closes at once when untouched, and asks when changed; a click outside does nothing', async () => {
    const { user } = await openEdit()
    fireEvent.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(codeBox()).toBeInTheDocument()
    go('Cancel'); expect(document.querySelector('#new-prog-modal')).toBeNull()
    add(); await screen.findByPlaceholderText('e.g. BCA-2031'); await wait(20)
    await user.type(codeBox(), 'x'); go('Cancel')
    expect(await screen.findByText(/Discard changes/i)).toBeInTheDocument()
  })
  it.each([['saved', true], ['refused', false]])('closed while creating, then %s: the next form is a fresh one', async (_n, ok) => {
    let done!: (v: unknown) => void, refuse!: (e: Error) => void
    const { user } = await openAdd(); await fill1(user)
    api.apiPostForm.mockReturnValueOnce(new Promise((r, j) => { done = r; refuse = j }))
    go(/Save & Continue/)
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    go('Cancel'); await user.click(await screen.findByRole('button', { name: /^Discard/ }))
    add()
    if (ok) done(CREATED); else { refuse(new Error('Too late')); expect(await screen.findByText('Too late')).toBeInTheDocument() }
    await wait(30)
    expect(codeBox()).toHaveValue('')
    expect(screen.queryByText(/already saved/)).toBeNull()
    expect(screen.queryByText("Couldn't Save Programme")).toBeNull()
  })
})

describe('step 1', () => {
  it('checks every field', async () => {
    const { user } = await openAdd()
    go(/Save & Continue/)
    for (const m of ['Programme Code is required', 'Programme Name is required', 'Please select a Programme Group', 'Please select a Programme Level', 'Please select a Faculty', 'No. of Course Units is required', 'Application Fee is required']) expect(screen.getByText(m)).toBeInTheDocument()
    for (const v of ['0', '-1', '2.5']) { setIn(screen.getByPlaceholderText('e.g. 24'), v); go(/Save & Continue/); expect(screen.getByText('No. of Course Units must be a whole number greater than 0')).toBeInTheDocument() }
    setIn(screen.getByPlaceholderText('Application Fee'), '0'); go(/Save & Continue/)
    expect(screen.getByText('Late Fee is required')).toBeInTheDocument()
    setIn(screen.getByPlaceholderText('Late Fee'), '-1'); go(/Save & Continue/)
    expect(screen.getByText("Late Fee can't be negative")).toBeInTheDocument()
    setIn(screen.getByPlaceholderText('Late Fee'), '0'); go(/Save & Continue/)
    expect(screen.getByText('Please select a Currency')).toBeInTheDocument()
    setIn(screen.getByPlaceholderText('Application Fee'), '-1'); go(/Save & Continue/)
    expect(screen.getByText("Application Fee can't be negative")).toBeInTheDocument()
    await pickFaculty(user, /Arts/); go(/Save & Continue/)
    expect(await screen.findByText('This faculty has no campus. Set one in Faculty Master first.')).toBeInTheDocument()
    expect(api.apiPostForm).not.toHaveBeenCalled()
  })
  it('a level fills in its fees, currency and semesters; a faculty its campus', async () => {
    const { user } = await openAdd(); await fill1(user)
    expect([screen.getByPlaceholderText('Application Fee'), screen.getByPlaceholderText('Late Fee')].map(i => (i as HTMLInputElement).value)).toEqual(['50', '0'])
    expect(fieldOf('Application Fee & Late Fee')).toHaveTextContent('UGX — Shilling')
    expect(screen.getByDisplayValue('Main')).toHaveAttribute('readonly')
    expect(document.querySelector('#new-prog-modal')).toHaveTextContent('No. of Years1No. of Semesters2Min. Credits60')
  })
  it('Add saves the details once, then locks them', async () => {
    const { user } = await openAdd(); await toStep2(user)
    expect(screen.getByText('Programme details saved')).toBeInTheDocument()
    expect(form(api.apiPostForm.mock.calls[0])).toEqual({ programCode: 'NEW1', programName: 'New programme', programLevelGuid: 'l1', pgmStatus: 'true', noIa: 'false', programGroupGuid: 'g1', unitCount: '2', appFee: '50', lateFee: '0', facultyGuid: 'f1', currencyGuid: 'c1', intakeGuid: 'i1' })
    go(/Back/)
    expect(screen.getByText(/Programme details already saved/)).toBeInTheDocument()
    go(/Save & Continue/); await screen.findByText('No course units assigned yet')
    expect(api.apiPostForm).toHaveBeenCalledTimes(1)
  })
  it('Edit saves changes, and only changes', async () => {
    await openEdit()
    go(/Update Basic Details/); await waitFor(() => expect(main()).toHaveTextContent('CU1'))
    expect(api.apiPutForm).not.toHaveBeenCalled()
    go(/Back/); setIn(nameBox(), 'Renamed'); go(/Update Basic Details/)
    expect(await screen.findByText('Basic details updated successfully')).toBeInTheDocument()
    expect(api.apiPutForm.mock.calls[0][0]).toBe('/api/v1/academic/program-master/p1')
    expect(form(api.apiPutForm.mock.calls[0])).toMatchObject({ programName: 'Renamed', programCode: 'BIT1', dateAcc: '2026-01-05T00:00:00', facultyGuid: 'f1', currencyGuid: 'c1', 'streamGuids[0]': 's1', 'streamGuids[1]': 's2' })
  })
  it('Edit shows a saved fee of 0 and accepts it; a missing one stays blank', async () => {
    full = fullOf(1, { lateFee: 0, appFee: null }); await openEdit()
    expect(screen.getByPlaceholderText('Late Fee')).toHaveValue(0)
    expect(screen.getByPlaceholderText('Application Fee')).toHaveValue(null)
    setIn(screen.getByPlaceholderText('Application Fee'), '0'); go(/Update Basic Details/)
    await waitFor(() => expect(form(api.apiPutForm.mock.calls[0])).toMatchObject({ appFee: '0', lateFee: '0' }))
  })
  it.each([
    [new AuthError('duplicate_program_code', 'Program code NEW1 already exists.'), 'Program code NEW1 already exists.'],
    [new AuthError('not_found', 'Program level not found.'), 'This programme level no longer exists. Pick another one.'],
    [new AuthError('not_found', 'Specialization not found.'), 'One of the selected specializations no longer exists. Remove it and try again.'],
  ])('a refusal goes to its field: %s', async (e, msg) => {
    const { user } = await openAdd(); await fill1(user)
    api.apiPostForm.mockRejectedValueOnce(e); go(/Save & Continue/)
    expect(await screen.findByText(msg)).toBeInTheDocument()
    expect(codeBox()).toBeInTheDocument()
  })
  it('any other failure gives the reason, and Try Again keeps the form', async () => {
    const { user } = await openAdd(); await fill1(user)
    api.apiPostForm.mockRejectedValueOnce(new Error('Server is down')); go(/Save & Continue/)
    expect(await screen.findByText("Couldn't Save Programme")).toBeInTheDocument()
    expect(screen.getByText('Server is down')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/ }))
    expect(nameBox()).toHaveValue('New programme')
  })
})

describe('step 2', () => {
  const cards = () => [...main().querySelectorAll('.btn-danger')].map(b => b.closest('[style*="flex-direction: column"]') as HTMLElement)
  it('Edit keeps a unit’s own specialization', async () => {
    const { user } = await openEdit(); tab(step.units)
    await waitFor(() => expect(cards()[0]).toHaveTextContent('AI'))
    await user.click(main().querySelectorAll('.btn-danger')[1]); go(/Update Course Units/)
    expect(await screen.findByText('Course units updated successfully')).toBeInTheDocument()
    expect(api.apiPut).toHaveBeenCalledWith('/api/v1/academic/program-course-units/p1', { programGuid: 'p1', programName: 'Info Tech 1', units: [{ semesterGuid: 'x1', courseUnitGuid: 'u1', streamGuid: 's2', unitTypeGuid: 't1', unitCatGuid: 'cs', flag: 1 }] })
  })
  it('the Specialization box follows the category', async () => {
    const { user } = await openEdit(); tab(step.units)
    await waitFor(() => expect(cards()[0]).toHaveTextContent('AI'))
    expect(cards()[1].querySelectorAll('.ss-trigger')[2]).toBeDisabled()
    await pickIn(user, cards()[0], 'Core', 1)
    expect(cards()[0]).toHaveTextContent('Only for Specialization units')
    await pickIn(user, cards()[0], 'Specialization', 1)
    expect(cards()[0]).toHaveTextContent('— Select specialization —')
  })
  it('Edit with nothing changed goes on without saving', async () => {
    await openEdit(); tab(step.units); go(/Update Course Units/)
    await screen.findByText('Copy Fee Code')
    expect(api.apiPut).not.toHaveBeenCalled()
  })
  it('Add saves the units in one go', async () => {
    const { user } = await openAdd(); await toStep2(user)
    await addUnit(user, 'CU3'); await addUnit(user, 'CU4')
    go(/Save & Continue/)
    expect(await screen.findByText('Course units saved')).toBeInTheDocument()
    expect(api.apiPost).toHaveBeenCalledTimes(1)
    expect(api.apiPost.mock.calls[0][0]).toBe('/api/v1/academic/program-course-units')
    expect(api.apiPost.mock.calls[0][1].units.map((u: Record<string, unknown>) => [u.semesterGuid, u.courseUnitGuid])).toEqual([['x1', 'u3'], ['x1', 'u4']])
    go(/Back/); expect(screen.getByText(/Course units already saved/)).toBeInTheDocument()
    go(/Save & Continue/); await screen.findByText('Copy Fee Code')
    expect(api.apiPost).toHaveBeenCalledTimes(1)
  })
  it('units added after going on without any are still saved', async () => {
    const { user } = await openAdd(); await toStep2(user)
    go(/Save & Continue/); await screen.findByText('Copy Fee Code')
    expect(api.apiPost).not.toHaveBeenCalled()
    go(/Back/); expect(screen.queryByText(/Course units already saved/)).toBeNull()
    await addUnit(user, 'CU3'); go(/Save & Continue/)
    await waitFor(() => expect(api.apiPost).toHaveBeenCalledTimes(1))
  })
  it('Save Programme won’t skip unsaved units', async () => {
    const { user } = await openAdd(); await toStep2(user); await addUnit(user, 'CU3')
    tab(step.fees); go(/Save Programme/)
    expect(await screen.findByText(/These course units aren’t saved yet/)).toBeInTheDocument()
    expect(screen.queryByText('Programme Saved!')).toBeNull()
    go(/Save & Continue/); await screen.findByText('Copy Fee Code'); go(/Save Programme/)
    expect(await screen.findByText('Programme Saved!')).toBeInTheDocument()
  })
  it('semesters fill in order and are removed from the end', async () => {
    const { user } = await openEdit(); tab(step.units)
    await user.click(screen.getByLabelText('Remove Year One - Semester One'))
    expect(screen.getByText(/Remove Year One - Semester Two first/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Add Semester/ }))
    expect(main()).toHaveTextContent('Year One - Semester Two has no course units.')
    await user.click(screen.getByLabelText('Remove Semester 3'))
    expect(screen.getByText('This semester has no course units or fees.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.queryByLabelText('Remove Semester 3')).toBeNull()
  })
  it('a specialization removed in step 1 is cleared from its units', async () => {
    const { user } = await openEdit()
    await user.click(within(fieldOf('Specialization(s)')).getAllByRole('button')[0])
    await user.click(await within(document.querySelector('.ss-drop') as HTMLElement).findByText('AI'))
    tab(step.units)
    await waitFor(() => expect(cards()[0]).toHaveTextContent('— Select specialization —'))
  })
  it('removing a semester says what goes with it', async () => {
    full.programUnits[1].semCode = 2; full.feeStructures[0].feeLines[1] = line(1, 50, { semCode: 2, semesterGuid: 'x2' })
    const { user } = await openEdit(); tab(step.units)
    await user.click(screen.getByLabelText('Remove Year One - Semester Two'))
    expect(screen.getByText(/1 course unit .*1 fee line/)).toBeInTheDocument()
  })
  it('ⓘ shows a unit’s syllabus, teachers and outline', async () => {
    const { user } = await openEdit(); tab(step.units)
    await user.click(screen.getAllByTitle(/Syllabus, outline/)[0])
    expect(await screen.findByText('No syllabus uploaded')).toBeInTheDocument()
    expect(screen.getByText('No chapters added yet')).toBeInTheDocument()
  })
})

describe('step 3', () => {
  const update = () => go(/Update Fee Structure|Updating/)
  async function fees() { const ui = await openEdit(); tab(step.fees); return ui }
  const sent = (m: typeof api.apiPut) => m.mock.calls.map(c => c[1])
  it('is optional when adding', async () => {
    const { user } = await openAdd(); await toStep2(user); go(/Save & Continue/); await screen.findByText('Copy Fee Code')
    go(/Save Programme/)
    expect(await screen.findByText('Programme Saved!')).toBeInTheDocument()
    expect(screen.getByText(/pending approval/)).toBeInTheDocument()
    expect(api.apiPost).not.toHaveBeenCalled()
  })
  it('saves a new one; the code, description, ledger and currency are needed', async () => {
    const { user } = await openAdd(); await toStep2(user); go(/Save & Continue/); await screen.findByText('Copy Fee Code')
    expect([feeCodeBox().maxLength, descBox().maxLength]).toEqual([50, 100])
    setIn(feeCodeBox(), 'F9'); expect(footer(/Save Programme/)).toBeDisabled()
    setIn(descBox(), 'Nine'); expect(footer(/Save Programme/)).toBeEnabled()
    await user.click(screen.getAllByRole('button', { name: /Add Fee Item/ })[0])
    expect(screen.getByText('Select a currency and ledger for every fee item before saving')).toBeInTheDocument()
    expect(feeRows()[0]).toHaveTextContent('UGX — Shilling')
    await pickIn(user, feeRows()[0], 'Tuition'); setIn(amountIn(feeRows()[0]), '-5')
    expect(screen.getByText("A fee amount can't be negative")).toBeInTheDocument()
    expect(footer(/Save Programme/)).toBeDisabled()
    setIn(amountIn(feeRows()[0]), '5'); go(/Save Programme/)
    expect(await screen.findByText('Programme Saved!')).toBeInTheDocument()
    expect(api.apiPost).toHaveBeenCalledWith('/api/v1/academic/program-master/fee-structures', { programGuid: 'p9', feeCode: 'F9', feeDesc: 'Nine', status: true, localOrForeign: false, lef: null, cef: null, ace: null, lec: null, cec: null, acec: null, calcType: 1, amtPer: null, intakeGuid: 'i1', feeLines: [{ semesterGuid: 'x1', ledgerGuid: 'le1', currencyGuid: 'c1', ledgerNum: 1, amount: 5 }] })
  })
  it('the base currency moves the items that follow it', async () => {
    const { user } = await fees()
    await pickIn(user, feeRows()[1], 'EUR — Euro', 1)
    await pickOptionFor(user, 'Base Currency', 'USD')
    expect(feeRows()[0]).toHaveTextContent('USD')
    expect(feeRows()[1]).toHaveTextContent('EUR')
  })
  it.each([true, false])('Edit keeps the status (%s) and sends the new order', async status => {
    full = fullOf(1, { feeStructures: [{ ...fee(1, { status }), feeLines: [line(1, 100), line(2, 50)] }] })
    const { user } = await fees()
    await user.click(within(feeRows()[1]).getAllByRole('button')[0])
    expect(feeRows().map(r => amountIn(r).value)).toEqual(['50', '100'])
    update()
    expect(await screen.findByText('Programme Updated!')).toBeInTheDocument()
    expect(api.apiPut.mock.calls[0][0]).toBe('/api/v1/academic/program-master/fee-structures/h1')
    expect(sent(api.apiPut)[0]).toMatchObject({ feeHdGuid: 'h1', programGuid: 'p1', status, lec: 7, amtPer: 5, feeLines: [{ ledgerNum: 1, amount: 50 }, { ledgerNum: 2, amount: 100 }] })
    expect(api.apiPutForm).not.toHaveBeenCalled()
  })
  it('a saved one has no remove button; a new one does', async () => {
    const { user } = await fees()
    const list = () => screen.getByRole('button', { name: /Add Fee Structure/ }).parentElement!.parentElement!
    await user.click(screen.getByRole('button', { name: /Add Fee Structure/ }))
    expect(list().querySelectorAll('.lni-trash-can')).toHaveLength(1)
    await user.click(list().querySelector('.lni-trash-can')!)
    expect(list()).not.toHaveTextContent('Structure 2')
  })
  it('trying again sends only what wasn’t saved; the button is locked meanwhile', async () => {
    const { user } = await fees()
    await user.click(screen.getByRole('button', { name: /Add Fee Structure/ })); await newFee(user, 'NEW')
    await user.click(screen.getByRole('button', { name: /Add Fee Structure/ })); await newFee(user, 'DUP')
    let done!: (v: unknown) => void
    api.apiPost.mockReturnValueOnce(new Promise(r => { done = r })).mockRejectedValueOnce(new Error('Fee code already exists.'))
    update()
    await waitFor(() => expect(api.apiPost).toHaveBeenCalledTimes(1))
    expect(footer(/Updating…/)).toBeDisabled()
    done({ feeHdGuid: 'made' })
    expect(await screen.findByText('Fee code already exists.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/ }))
    setIn(feeCodeBox(), 'OK'); update()
    expect(await screen.findByText('Programme Updated!')).toBeInTheDocument()
    expect(sent(api.apiPost).map(b => b.feeCode)).toEqual(['NEW', 'DUP', 'OK'])
    expect(api.apiPut).toHaveBeenCalledTimes(1)
  })
  it('one created earlier and then changed is updated, not created again', async () => {
    const { user } = await openAdd(); await toStep2(user); go(/Save & Continue/); await screen.findByText('Copy Fee Code')
    await newFee(user, 'A'); await user.click(screen.getByRole('button', { name: /Add Fee Structure/ })); await newFee(user, 'B')
    api.apiPost.mockResolvedValueOnce({ feeHdGuid: 'made' }).mockRejectedValueOnce(new Error('No'))
    go(/Save Programme/); await user.click(await screen.findByRole('button', { name: /Try Again/ }))
    await user.click(screen.getByText('Structure 1')); setIn(descBox(), 'Changed'); go(/Save Programme/)
    expect(await screen.findByText('Programme Saved!')).toBeInTheDocument()
    expect(api.apiPut.mock.calls.map(c => [c[0], c[1].feeDesc])).toEqual([['/api/v1/academic/program-master/fee-structures/made', 'Changed']])
    expect(sent(api.apiPost).map(b => b.feeCode)).toEqual(['A', 'B', 'B'])
  })
  it('finishing Edit points at a step with unsaved changes', async () => {
    const { user } = await openEdit()
    setIn(nameBox(), 'Renamed'); go(/^Next/)
    await user.click(main().querySelectorAll('.btn-danger')[1]); go(/^Next/); update()
    expect(await screen.findByText(/Programme Details has changes that aren’t saved yet/)).toBeInTheDocument()
    expect(nameBox()).toHaveValue('Renamed')
    go(/Update Basic Details/); await waitFor(() => expect(main()).toHaveTextContent('CU1')); tab(step.fees); update()
    expect(await screen.findByText(/Course Unit Allocation has changes that aren’t saved yet/)).toBeInTheDocument()
    go(/Update Course Units/); await screen.findByText('Copy Fee Code'); update()
    await waitFor(() => expect(document.querySelector('#new-prog-modal')).toBeNull())
    expect(api.apiPutForm).toHaveBeenCalledTimes(1)
  })
  it('finishing Edit with nothing changed just closes', async () => {
    await fees(); update()
    await waitFor(() => expect(document.querySelector('#new-prog-modal')).toBeNull())
    expect(api.apiPut).not.toHaveBeenCalled()
  })
  it('Copy Fee Code brings the fees, not the code, and counts what had no match', async () => {
    const { user } = await fees()
    await user.click(within(fieldOf('Copy Fee Code')).getAllByRole('button')[0])
    await user.click(await screen.findByTitle('FEE5 — Fees 5'))
    expect(await screen.findByText(/Copied fees from FEE5 — 1 fee line was skipped/)).toBeInTheDocument()
    expect(feeCodeBox()).toHaveValue('FEE1')
    expect(feeRows().map(r => amountIn(r).value)).toEqual(['70'])
  })
  it('a copy that can’t load says so', async () => {
    serve(u => u.includes('/h5/fee-lines') ? fail('No lines') : undefined)
    const { user } = await fees()
    await user.click(within(fieldOf('Copy Fee Code')).getAllByRole('button')[0])
    await user.click(await screen.findByTitle('FEE5 — Fees 5'))
    expect(await screen.findByText('Couldn’t load that code’s fees: No lines')).toBeInTheDocument()
  })
})
