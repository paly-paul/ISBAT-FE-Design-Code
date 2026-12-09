// Discount Allocation: parts 1 and 3 "Utility functions" and "Pages"
// (docs/finance-unit-tests/2-payment-collection/DISCOUNT_ALLOCATION_UNIT_TESTS.md).
// The status label and colour live inside the page file, so they're checked
// through what the page shows. Every data hook is replaced with fixed data.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOptionFor, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const replace = vi.fn()
const params: { current: Record<string, string> } = { current: {} }
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(params.current),
}))
const perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))

type SearchState = { data?: { pages: { items: unknown[] }[] }; fetchNextPage: () => void; hasNextPage: boolean; isFetchingNextPage: boolean; isFetching: boolean; isError: boolean; error: unknown }
const blankSearch = (): SearchState => ({ data: { pages: [{ items: [] }] }, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isFetching: false, isError: false, error: null })
const search: { current: SearchState; calls: { term: string; enabled: boolean }[] } = { current: blankSearch(), calls: [] }
const profileState: { current: { data?: unknown; isLoading: boolean; isError: boolean; error: unknown }; calls: { app: string | null; hint: string | null }[] } = { current: { isLoading: false, isError: false, error: null }, calls: [] }
vi.mock('@/hooks/finance/usePaymentConsole', async o => ({
  ...(await o<typeof import('@/hooks/finance/usePaymentConsole')>()),
  useSearchStudentsInfinite: (term: string, _s: number, enabled: boolean) => { search.calls.push({ term, enabled }); return search.current },
  useStudentProfile: (app: string | null, _e: boolean, hint: string | null) => { profileState.calls.push({ app, hint }); return app ? profileState.current : { isLoading: false, isError: false, error: null } },
}))
vi.mock('@/lib/api/finance/paymentConsole', async o => ({
  ...(await o<typeof import('@/lib/api/finance/paymentConsole')>()),
  searchStudents: vi.fn(),
}))
vi.mock('@/hooks/config/useCampuses', () => ({ useCampusDropdown: () => ({ data: [{ campusGuid: 'c1', campusName: 'Main Campus' }] }) }))
vi.mock('@/hooks/academic/useProgramMaster', () => ({ useProgramDropdown: () => ({ data: [{ programGuid: 'pg1', programName: 'Bachelor of IT' }] }) }))
vi.mock('@/hooks/academic/useBatches', () => ({ useBatch: () => ({ data: { batchCode: 'BATCH-9' } }) }))
vi.mock('@/hooks/academic/useSemesters', () => ({ useSemestersForProgram: () => ({ data: [{ semesterGuid: 'sem1', semName: 'Looked-up Sem' }] }) }))
const catalogue = [
  { discountGuid: 'd1', discountCode: 'DIS-1', discountName: 'Merit', calcType: 2, amtPer: 30, cop: null, carryForward: true },
  { discountGuid: 'd2', discountCode: 'DIS-2', discountName: 'Corporate', calcType: 1, amtPer: 500000, cop: '1', carryForward: true },
  { discountGuid: 'd3', discountCode: 'DIS-3', discountName: 'Welcome', calcType: 2, amtPer: 10, cop: null, carryForward: false },
  { discountGuid: 'd4', discountCode: 'DIS-4', discountName: 'Zero', calcType: 1, amtPer: 0, cop: null, carryForward: true },
  { discountGuid: 'd5', discountCode: 'DIS-5', discountName: 'Too Much', calcType: 2, amtPer: 150, cop: null, carryForward: true },
]
vi.mock('@/hooks/finance/useDiscounts', () => ({ useDiscountsDropdown: () => ({ data: catalogue }) }))
vi.mock('@/hooks/finance/useCooperates', () => ({ useCooperatesDropdown: () => ({ data: [{ cooperateGuid: 'co1', cooperateCode: 'CO-1', cooperateName: 'Acme Ltd' }] }) }))

const discountState: { current: { data?: unknown; isLoading: boolean; isError: boolean } } = { current: { isLoading: false, isError: false } }
const assign = fakeMutation()
const update = fakeMutation()
const cancel = fakeMutation()
vi.mock('@/hooks/student/useStudentDiscount', async o => ({
  ...(await o<typeof import('@/hooks/student/useStudentDiscount')>()),
  useStudentDiscount: (s: string | null, enabled: boolean) => (s && enabled ? discountState.current : { isLoading: false, isError: false }),
  useAssignStudentDiscount: () => assign,
  useUpdateStudentDiscount: () => update,
  useCancelStudentDiscount: () => cancel,
}))

import * as consoleApi from '@/lib/api/finance/paymentConsole'
import Page from '@/app/finance/discount-allocation/page'

type User = ReturnType<typeof renderUi>['user']
const profile = (over: Record<string, unknown> = {}) => ({
  applicationGuid: 'a1', appRefNo: 'APP-1', firstName: 'Alice', lastName: 'Tumukunde', phone: '0700', emailId: 'a@x.com',
  campusGuid: 'c1', programGuid: 'pg1', programName: 'BBA', semesterGuid: 'sem1', semesterName: 'Semester 1', batchGuid: 'b1', batchCode: 'B1',
  yearCode: 'Y1', regStatusName: 'Registered', refugee: 1, studCategory: 1, isSelfPaid: true, studentGuid: 's1', universityEmail: null, ...over,
})
const applicant = { applicationGuid: 'a1', studentGuid: 's1', studentName: 'Alice Tumukunde', firstName: 'Alice', appRefNo: 'APP-1', phone: '0700', emailId: 'a@x.com' }
const assigned = (over: Record<string, unknown> = {}) => ({
  studentGuid: 's1', discountGuid: 'd1', discountCode: 'DIS-1', discountName: 'Merit', calcType: 2, amtPer: 30, cop: null, discountStatus: 1,
  discountEffectiveFromSemesterGuid: 'sem1', discountCancelledAtSemesterGuid: null, remarks: 'Top of class', ...over,
})
const box = () => screen.getByPlaceholderText('e.g. APP20222/667 or Tumukunde Alice')
async function pick(user: User) {
  search.current = { ...blankSearch(), data: { pages: [{ items: [applicant] }] } }
  await user.click(box())
  await user.click(screen.getByText('APP-1 · 0700 · a@x.com'))
}
const fieldErr = (t: string) => screen.getByText(t, { selector: '.field-err' })
const sentAssign = () => assign.mutate.mock.calls.at(-1)![0] as { studentGuid: string; payload: Record<string, unknown> }
const assignBtn = () => screen.getByRole('button', { name: /Assign Discount/ })

beforeEach(() => {
  params.current = {}
  replace.mockClear()
  for (const k of Object.keys(perms)) delete perms[k]
  Object.assign(perms, { add: true, edit: true, cancel: true })
  search.current = blankSearch(); search.calls = []
  profileState.current = { data: profile(), isLoading: false, isError: false, error: null }; profileState.calls = []
  discountState.current = { data: null, isLoading: false, isError: false }
  for (const m of [assign, update, cancel]) { m.mutate.mockClear(); m.succeedWith({}); m.isPending = false }
  vi.mocked(consoleApi.searchStudents).mockReset()
})

// ── Finding a student ───────────────────────────────────────────────────────

describe('finding a student', () => {
  it('1 or 2 characters: after the pause, asks for 3', async () => {
    const { user } = renderUi(<Page />)
    await user.type(box(), 'Al')
    expect(await screen.findByText('Type at least 3 characters to search.')).toBeInTheDocument()
    expect(search.calls.at(-1)).toEqual({ term: 'Al', enabled: false })
  })
  it('3 characters are searched after the pause', async () => {
    const { user } = renderUi(<Page />)
    await user.type(box(), 'Ali')
    await waitFor(() => expect(search.calls.at(-1)).toEqual({ term: 'Ali', enabled: true }))
  })
  it('results: name, then "ref · phone · email"', async () => {
    search.current = { ...blankSearch(), data: { pages: [{ items: [{ ...applicant, phone: null }] }] } }
    const { user } = renderUi(<Page />)
    await user.click(box())
    expect(screen.getByText('Alice Tumukunde')).toBeInTheDocument()
    expect(screen.getByText('APP-1 · — · a@x.com')).toBeInTheDocument()
  })
  it('searching, nothing found, and failures', async () => {
    search.current = { ...blankSearch(), data: undefined, isFetching: true }
    const { user, rerender } = renderUi(<Page />)
    await user.click(box())
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    search.current = blankSearch()
    rerender(<Page />)
    expect(screen.getByText('No applications found.')).toBeInTheDocument()
    await user.type(box(), 'Zed')
    expect(await screen.findByText('No matching applications found.')).toBeInTheDocument()
    search.current = { ...blankSearch(), data: undefined, isError: true, error: new Error('Search is down') }
    rerender(<Page />)
    expect(screen.getByText('Search is down')).toBeInTheDocument()
    search.current = { ...blankSearch(), data: undefined, isError: true, error: new AuthError('forbidden') }
    rerender(<Page />)
    expect(screen.getByText(/You don't have access to search students/)).toBeInTheDocument()
  })
  it('scrolling to the bottom loads more', async () => {
    const fetchNextPage = vi.fn()
    search.current = { ...blankSearch(), data: { pages: [{ items: [applicant] }] }, hasNextPage: true, fetchNextPage }
    const { user } = renderUi(<Page />)
    await user.click(box())
    const list = screen.getByText('Alice Tumukunde').closest('[style*="overflow"]') as HTMLElement
    Object.defineProperties(list, { scrollHeight: { value: 300 }, clientHeight: { value: 260 }, scrollTop: { value: 10 } })
    list.dispatchEvent(new Event('scroll'))
    expect(fetchNextPage).toHaveBeenCalled()
  })
  it('picking a student: "Loaded: …" and the profile', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Loaded: Alice Tumukunde')).toBeInTheDocument()
    expect(profileState.calls.at(-1)).toEqual({ app: 'a1', hint: 's1' })
    expect(document.querySelector('.pc-hero-name')).toHaveTextContent('Alice Tumukunde')
  })
  it('while the profile loads: "Loading profile…"', async () => {
    profileState.current = { isLoading: true, isError: false, error: null }
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Loading profile…')).toBeInTheDocument()
  })
  it('the profile won\'t load: the message under the search', async () => {
    profileState.current = { isLoading: false, isError: true, error: new Error('Profile unavailable') }
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Profile unavailable')).toBeInTheDocument()
  })
  it('Clear empties everything and says "Form cleared."', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Clear/ }))
    expect(box()).toHaveValue('')
    expect(document.querySelector('.pc-hero-name')).not.toBeInTheDocument()
    expect(screen.getByText('Form cleared.')).toBeInTheDocument()
  })
})

// ── Opened from Student Profile ─────────────────────────────────────────────

describe('opened from Student Profile', () => {
  it('student and application in the link: loads at once and clears the link', () => {
    params.current = { studentGuid: 's1', studentName: 'Alice Tumukunde', applicationGuid: 'a1' }
    renderUi(<Page />)
    expect(profileState.calls[0]).toEqual({ app: 'a1', hint: 's1' })
    expect(box()).toHaveValue('Alice Tumukunde')
    expect(replace).toHaveBeenCalledWith('/finance/discount-allocation')
    expect(consoleApi.searchStudents).not.toHaveBeenCalled()
  })
  it('only the student: searches by name and takes the result with the same id', async () => {
    params.current = { studentGuid: 's2', studentName: 'Bob Okello' }
    vi.mocked(consoleApi.searchStudents).mockResolvedValue({ items: [applicant, { ...applicant, applicationGuid: 'a2', studentGuid: 'S2', studentName: 'Someone' }], totalCount: 2, pageNumber: 1, pageSize: 50 } as never)
    renderUi(<Page />)
    expect(screen.getByText('Loading profile…')).toBeInTheDocument()
    expect(consoleApi.searchStudents).toHaveBeenCalledWith('Bob Okello', 1, 50)
    await waitFor(() => expect(profileState.calls.at(-1)).toEqual({ app: 'a2', hint: 'S2' }))
  })
  it('no id match: the only result with exactly that name', async () => {
    params.current = { studentGuid: 'zz', studentName: 'alice  tumukunde' }
    vi.mocked(consoleApi.searchStudents).mockResolvedValue({ items: [{ ...applicant, studentGuid: null }, { ...applicant, applicationGuid: 'a3', studentName: 'Alice T' }], totalCount: 2, pageNumber: 1, pageSize: 50 } as never)
    renderUi(<Page />)
    await waitFor(() => expect(profileState.calls.at(-1)?.app).toBe('a1'))
  })
  it('no name match either: the only result', async () => {
    params.current = { studentGuid: 'zz', studentName: 'Nobody' }
    vi.mocked(consoleApi.searchStudents).mockResolvedValue({ items: [{ ...applicant, applicationGuid: 'a7' }], totalCount: 1, pageNumber: 1, pageSize: 50 } as never)
    renderUi(<Page />)
    await waitFor(() => expect(profileState.calls.at(-1)?.app).toBe('a7'))
  })
  it.each([
    ['no match', () => vi.mocked(consoleApi.searchStudents).mockResolvedValue({ items: [applicant, { ...applicant, applicationGuid: 'a9' }], totalCount: 2, pageNumber: 1, pageSize: 50 } as never)],
    ['the search fails', () => vi.mocked(consoleApi.searchStudents).mockRejectedValue(new Error('down'))],
  ])('%s: "Could not pre-load this student"', async (_, arrange) => {
    params.current = { studentGuid: 'zz', studentName: 'Nobody' }
    arrange()
    renderUi(<Page />)
    expect(await screen.findByText('Could not pre-load this student — please search for them.')).toBeInTheDocument()
    expect(screen.queryByText('Loading profile…')).not.toBeInTheDocument()
  })
})

// ── The student card ────────────────────────────────────────────────────────

describe('the student card', () => {
  const fact = (label: string) => screen.getByText(label, { selector: '.pc-hero-fact-lbl' }).nextElementSibling!.textContent
  it('name, programme, ref, facts and email', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(document.querySelector('.pc-hero-sub')).toHaveTextContent('BBA')
    expect(document.querySelector('.pc-hero-badge')).toHaveTextContent('APP-1')
    expect(fact('Campus')).toBe('Main Campus')
    expect(fact('Semester')).toBe('Semester 1')
    expect(fact('Batch')).toBe('B1')
    expect(fact('Year')).toBe('Y1')
    expect(fact('Reg Status')).toBe('Registered')
    expect(fact('Refugee')).toBe('Refugee')
    expect(fact('Category')).toBe('Self-paid')
    expect(screen.getByText('a@x.com', { selector: 'span' })).toBeInTheDocument()
  })
  it('missing names are looked up from the lists', async () => {
    profileState.current = { data: profile({ programName: null, batchCode: null, semesterName: null }), isLoading: false, isError: false, error: null }
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(document.querySelector('.pc-hero-sub')).toHaveTextContent('Bachelor of IT')
    expect(fact('Batch')).toBe('BATCH-9')
    expect(fact('Semester')).toBe('Looked-up Sem')
  })
  it('not yet a student: "Not Yet Enrolled" and no form', async () => {
    profileState.current = { data: profile({ studentGuid: null }), isLoading: false, isError: false, error: null }
    search.current = { ...blankSearch(), data: { pages: [{ items: [{ ...applicant, studentGuid: null }] }] } }
    const { user } = renderUi(<Page />)
    await user.click(box())
    await user.click(screen.getByText('Alice Tumukunde'))
    expect(screen.getByText('Not Yet Enrolled')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Assign Discount/ })).not.toBeInTheDocument()
  })
})

// ── Assigning a discount ────────────────────────────────────────────────────

describe('assigning a discount', () => {
  it('no discount: the Apply Discount form, blank', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Apply Discount')).toBeInTheDocument()
    expect(within(fieldOf('Calculation Type')).getByRole('textbox')).toHaveValue('')
    expect(within(fieldOf('Calculation Type')).getByRole('textbox')).toHaveAttribute('placeholder', 'Select a discount first')
  })
  it('a cancelled last discount: the Apply Discount form', async () => {
    discountState.current = { data: assigned({ discountStatus: 3 }), isLoading: false, isError: false }
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Apply Discount')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Edit Discount/ })).not.toBeInTheDocument()
  })
  it('loading, then can\'t be loaded', async () => {
    discountState.current = { isLoading: true, isError: false }
    const { user, rerender } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Checking discount allocation…')).toBeInTheDocument()
    discountState.current = { isLoading: false, isError: true }
    rerender(<Page />)
    expect(screen.getByText(/Couldn't load this student's discount allocation./)).toBeInTheDocument()
  })
  it('picking a discount fills its type and amount (read-only) and the summary', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await pickOptionFor(user, 'Discount', 'DIS-1 — Merit')
    expect(within(fieldOf('Calculation Type')).getByRole('textbox')).toHaveValue('Percentage')
    expect(within(fieldOf('Percentage (%)')).getByRole('textbox')).toHaveValue('30')
    expect(within(fieldOf('Percentage (%)')).getByRole('textbox')).toHaveAttribute('readonly')
    const summary = document.querySelector('.pc-pay-summary')!
    expect(summary).toHaveTextContent('DIS-1 — Merit')
    expect(summary).toHaveTextContent('TypePercentage')
    expect(summary).toHaveTextContent('Percentage30')
    expect(summary).toHaveTextContent('DurationUntil cancelled')
  })
  it('a one-semester discount: the warning and "One semester"', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await pickOptionFor(user, 'Discount', 'DIS-3 — Welcome')
    expect(screen.getByText('Applies to one semester only').parentElement).toHaveTextContent('— Semester 1. It ends automatically')
    expect(document.querySelector('.pc-pay-summary')).toHaveTextContent('DurationOne semester')
  })
  it('a corporate discount shows Corporate; others don\'t, and send it empty', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await pickOptionFor(user, 'Discount', 'DIS-2 — Corporate')
    expect(within(fieldOf('Amount')).getByRole('textbox')).toHaveValue('500000')
    await pickOptionFor(user, 'Corporate (optional)', 'CO-1 — Acme Ltd')
    await user.click(assignBtn())
    expect(sentAssign().payload.cop).toBe('co1')
    await pickOptionFor(user, 'Discount', 'DIS-1 — Merit')
    expect(screen.queryByText('Corporate')).not.toBeInTheDocument()
    await user.click(assignBtn())
    expect(sentAssign().payload.cop).toBeNull()
  })
  it('no discount picked: "Please select a discount."', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await user.click(assignBtn())
    expect(fieldErr('Please select a discount.')).toBeInTheDocument()
    expect(assign.mutate).not.toHaveBeenCalled()
  })
  it.each([
    ['DIS-4 — Zero', 'Amount/Percentage must be greater than 0.'],
    ['DIS-5 — Too Much', 'Percentage cannot be more than 100.'],
  ])('%s: "%s"', async (option, msg) => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await pickOptionFor(user, 'Discount', option)
    await user.click(assignBtn())
    expect(fieldErr(msg)).toBeInTheDocument()
  })
  it('remarks stop at 500', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(within(fieldOf('Remarks')).getByRole('textbox')).toHaveAttribute('maxLength', '500')
  })
  it('assign sends the discount, type, amount, current semester and remarks', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await pickOptionFor(user, 'Discount', 'DIS-1 — Merit')
    await user.click(assignBtn())
    expect(sentAssign()).toEqual({ studentGuid: 's1', payload: { discountGuid: 'd1', calcType: 2, amtPer: 30, cop: null, effectiveFromSemesterGuid: 'sem1', remarks: null } })
    await user.type(within(fieldOf('Remarks')).getByRole('textbox'), ' scholarship ')
    await user.click(assignBtn())
    expect(sentAssign().payload.remarks).toBe('scholarship')
  })
  it('assigned: "Discount Assigned!"', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await pickOptionFor(user, 'Discount', 'DIS-1 — Merit')
    await user.click(assignBtn())
    expect(screen.getByText('Discount Assigned!')).toBeInTheDocument()
  })
  it.each([
    ['Percentage is out of range.', 'Percentage (%)'],
    ['Remarks are too long.', 'Remarks'],
    ['Please select a discount guid.', 'Discount'],
  ])('server says "%s": shown under %s', async (msg, label) => {
    assign.failWith(msg)
    const { user } = renderUi(<Page />)
    await pick(user)
    await pickOptionFor(user, 'Discount', 'DIS-1 — Merit')
    await user.click(assignBtn())
    expect(within(fieldOf(label)).getByText(msg)).toBeInTheDocument()
  })
  it('any other error: "Couldn\'t Assign Discount"', async () => {
    assign.failWith('Student already has a discount.')
    const { user } = renderUi(<Page />)
    await pick(user)
    await pickOptionFor(user, 'Discount', 'DIS-1 — Merit')
    await user.click(assignBtn())
    expect(screen.getByText("Couldn't Assign Discount")).toBeInTheDocument()
    expect(screen.getByText('Student already has a discount.')).toBeInTheDocument()
  })
  it('while saving: "Assigning…" and disabled', async () => {
    assign.isPending = true
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByRole('button', { name: /Assigning…/ })).toBeDisabled()
  })
  it('no add permission: no Assign Discount', async () => {
    delete perms.add
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.queryByRole('button', { name: /Assign Discount/ })).not.toBeInTheDocument()
  })
})

// ── A discount on record ────────────────────────────────────────────────────

describe('a discount on record', () => {
  beforeEach(() => { discountState.current = { data: assigned(), isLoading: false, isError: false } })
  it('active: name, "type · amount%", remarks and the Active badge', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Discount Allocation', { selector: '.card-title' })).toBeInTheDocument()
    expect(screen.getByText('Active')).toHaveClass('badge-green')
    expect(document.querySelector('.pc-ledger-sub')).toHaveTextContent('Percentage · 30%')
    expect(screen.getByText('Top of class')).toBeInTheDocument()
  })
  it('an amount discount has no %; no amount reads "inherited from discount"', async () => {
    discountState.current = { data: assigned({ calcType: 1, amtPer: 5000 }), isLoading: false, isError: false }
    const { user, rerender } = renderUi(<Page />)
    await pick(user)
    expect(document.querySelector('.pc-ledger-sub')).toHaveTextContent(/^Amount · 5000$/)
    discountState.current = { data: assigned({ amtPer: null }), isLoading: false, isError: false }
    rerender(<Page />)
    expect(document.querySelector('.pc-ledger-sub')).toHaveTextContent('Percentage · inherited from discount')
  })
  it('a corporate discount shows its corporate', async () => {
    discountState.current = { data: assigned({ discountGuid: 'd2', discountName: 'Corporate', cop: 'co1' }), isLoading: false, isError: false }
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Acme Ltd')).toBeInTheDocument()
  })
  it('Edit opens the form, discount locked, terms filled in', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Edit Discount/ }))
    expect(within(fieldOf('Discount')).getAllByRole('button')[0]).toBeDisabled()
    expect(within(fieldOf('Calculation Type')).getByRole('textbox')).toHaveValue('Percentage')
    expect(within(fieldOf('Percentage (%)')).getByRole('textbox')).toHaveValue('30')
    expect(within(fieldOf('Remarks')).getByRole('textbox')).toHaveValue('Top of class')
  })
  it('save the edit: sends the terms; "Discount Updated!"', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Edit Discount/ }))
    await user.clear(within(fieldOf('Remarks')).getByRole('textbox'))
    await user.type(within(fieldOf('Remarks')).getByRole('textbox'), 'Renewed')
    await user.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(update.mutate.mock.calls[0][0]).toEqual({ studentGuid: 's1', payload: { calcType: 2, amtPer: 30, cop: null, remarks: 'Renewed' } })
    expect(screen.getByText('Discount Updated!')).toBeInTheDocument()
  })
  it('edit fails: "Couldn\'t Update Discount"', async () => {
    update.failWith('A cancelled discount cannot be updated.')
    const { user } = renderUi(<Page />)
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Edit Discount/ }))
    await user.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(screen.getByText("Couldn't Update Discount")).toBeInTheDocument()
  })
  it('edit fails on remarks: the message under Remarks', async () => {
    update.failWith('Remarks are too long.')
    const { user } = renderUi(<Page />)
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Edit Discount/ }))
    await user.click(screen.getByRole('button', { name: /Save Changes/ }))
    expect(within(fieldOf('Remarks')).getByText('Remarks are too long.')).toBeInTheDocument()
  })
  it('Discard closes the form without saving', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Edit Discount/ }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(update.mutate).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Edit Discount/ })).toBeInTheDocument()
  })
  it('no edit permission: no Edit; no cancel permission: no Cancel', async () => {
    delete perms.edit
    delete perms.cancel
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.queryByRole('button', { name: /Edit Discount/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cancel Discount/ })).not.toBeInTheDocument()
  })
})

// ── Cancelling a discount ───────────────────────────────────────────────────

describe('cancelling a discount', () => {
  beforeEach(() => { discountState.current = { data: assigned(), isLoading: false, isError: false } })
  async function openCancel(user: User) {
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Cancel Discount/ }))
  }
  it('the pop-up shows the discount and two choices', async () => {
    const { user } = renderUi(<Page />)
    await openCancel(user)
    expect(screen.getByText(/This will cancel the student's current discount allocation/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel from Next Semester' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel Immediately' })).toBeInTheDocument()
  })
  it('from next semester', async () => {
    const { user } = renderUi(<Page />)
    await openCancel(user)
    await user.click(screen.getByRole('button', { name: 'Cancel from Next Semester' }))
    expect(cancel.mutate.mock.calls[0][0]).toEqual({ studentGuid: 's1', includeCurrentSemester: false })
    expect(screen.getByText('The discount will be cancelled from next semester.')).toBeInTheDocument()
  })
  it('immediately', async () => {
    const { user } = renderUi(<Page />)
    await openCancel(user)
    await user.click(screen.getByRole('button', { name: 'Cancel Immediately' }))
    expect(cancel.mutate.mock.calls[0][0]).toEqual({ studentGuid: 's1', includeCurrentSemester: true })
    expect(screen.getByText('The discount has been cancelled immediately.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel Immediately' })).not.toBeInTheDocument()
  })
  it('after a cancel the form is blank', async () => {
    const { user, rerender } = renderUi(<Page />)
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Edit Discount/ }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    await user.click(screen.getByRole('button', { name: /Cancel Discount/ }))
    await user.click(screen.getByRole('button', { name: 'Cancel Immediately' }))
    discountState.current = { data: assigned({ discountStatus: 3 }), isLoading: false, isError: false }
    rerender(<Page />)
    expect(screen.getByText('Apply Discount')).toBeInTheDocument()
    expect(within(fieldOf('Calculation Type')).getByRole('textbox')).toHaveValue('')
    expect(within(fieldOf('Remarks')).getByRole('textbox')).toHaveValue('')
  })
  it('cancel fails: the pop-up closes and "Couldn\'t Cancel Discount" shows', async () => {
    cancel.failWith('Discount is already cancelled.')
    const { user } = renderUi(<Page />)
    await openCancel(user)
    await user.click(screen.getByRole('button', { name: 'Cancel Immediately' }))
    expect(screen.queryByRole('button', { name: 'Cancel Immediately' })).not.toBeInTheDocument()
    expect(screen.getByText("Couldn't Cancel Discount")).toBeInTheDocument()
    expect(screen.getByText('Discount is already cancelled.')).toBeInTheDocument()
  })
  it('✕ closes it and nothing is cancelled', async () => {
    const { user } = renderUi(<Page />)
    await openCancel(user)
    await user.click(screen.getByRole('button', { name: '✕' }))
    expect(screen.queryByRole('button', { name: 'Cancel Immediately' })).not.toBeInTheDocument()
    expect(cancel.mutate).not.toHaveBeenCalled()
  })
})

// ── One-semester discounts ──────────────────────────────────────────────────

describe('one-semester discounts', () => {
  const oneSem = () => assigned({ discountGuid: 'd3', discountName: 'Welcome', discountStatus: 2, discountCancelledAtSemesterGuid: 'sem1' })
  beforeEach(() => { discountState.current = { data: oneSem(), isLoading: false, isError: false } })
  it('still in that semester: "Active · One semester", applies-to row, no Edit or Cancel', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Active · One semester')).toHaveClass('badge-green')
    expect(screen.getByText('Semester 1 only')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Edit Discount/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cancel Discount/ })).not.toBeInTheDocument()
  })
  it('Assign New Discount opens the form with the replace note; Back returns', async () => {
    const { user } = renderUi(<Page />)
    await pick(user)
    await user.click(screen.getByRole('button', { name: /Assign New Discount/ }))
    expect(screen.getByText('Welcome', { selector: 'strong' }).parentElement).toHaveTextContent('This replaces the current one-semester discount, Welcome.')
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Active · One semester')).toBeInTheDocument()
  })
  it('moved to a later semester: treated as no discount', async () => {
    profileState.current = { data: profile({ semesterGuid: 'sem2' }), isLoading: false, isError: false, error: null }
    const { user } = renderUi(<Page />)
    await pick(user)
    expect(screen.getByText('Apply Discount')).toBeInTheDocument()
    expect(screen.queryByText('Active · One semester')).not.toBeInTheDocument()
  })
})
