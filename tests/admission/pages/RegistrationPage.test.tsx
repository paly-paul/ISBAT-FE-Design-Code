// Registrar's Desk: part 3 "Pages"
// (docs/admission-unit-tests/2-admission-flow/REGISTRARS_DESK_UNIT_TESTS.md).
// The two pop-ups have their own tests; here they are stand-ins that show
// what the page hands them.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { renderUi } from '../../helpers/ui'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const page: { data: unknown; isLoading: boolean } = { data: undefined, isLoading: false }
const all: { data: unknown; isLoading: boolean } = { data: undefined, isLoading: false }
const pageCalls: unknown[][] = []
const allCalls: unknown[][] = []
vi.mock('@/hooks/admission/useRegistrarDesk', () => ({
  useRegistrarDeskApplications: (...a: unknown[]) => { pageCalls.push(a); return page },
  useAllRegistrarDeskApplications: (...a: unknown[]) => { allCalls.push(a); return all },
  useRegistrarDeskCounts: () => ({ data: { regFeePaidCount: 1200, regFeeNotPaidCount: 7, registeredCount: 42 } }),
}))
const intake: { isSuccess: boolean; data: unknown } = { isSuccess: true, data: null }
vi.mock('@/hooks/academic/useIntakes', () => ({ useCurrentAdmissionIntake: () => intake }))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }], isLoading: false }),
}))
let perms: Record<string, boolean> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms }))
vi.mock('@/components/modals/admission/CompleteRegistrationModal', () => ({
  CompleteRegistrationModal: (p: { isOpen: boolean; applicationGuid: string | null; onRegistered: (r: unknown, l: unknown) => void }) =>
    p.isOpen ? <div role="dialog" aria-label="Complete Registration">for {p.applicationGuid}
      <button onClick={() => p.onRegistered({ studentNo: 'S-26-001' }, { registrationTypeId: 1, documentsVerified: true })}>Finish</button>
    </div> : null,
}))
vi.mock('@/components/modals/admission/OnboardModal', () => ({
  OnboardModal: (p: { isOpen: boolean; result: { studentNo: string } | null; canPrintLetter?: boolean; nav?: (id: string) => void }) =>
    p.isOpen ? <div role="dialog" aria-label="Onboard">Registered {p.result?.studentNo} · print {String(p.canPrintLetter)}
      <button onClick={() => p.nav?.('applicants')}>Go</button>
    </div> : null,
}))

import RegistrationPage from '@/app/admission/registration/page'

const paidRow = { applicationGuid: 'a1', appRefNo: 'APP20261/1', studentName: 'Nakato Sarah', programName: 'BBA', regPaid: true }
const unpaidRow = { applicationGuid: 'a2', appRefNo: 'null', studentName: ' ', programName: null, regPaid: false }
const lastPage = () => pageCalls.at(-1)!
const lastAll = () => allCalls.at(-1)!
const search = () => screen.getByPlaceholderText('Search App. Ref / Student…')

beforeEach(() => {
  pageCalls.length = 0; allCalls.length = 0
  perms = { register: true, print: true }
  push.mockReset()
  Object.assign(intake, { isSuccess: true, data: { intakeGuid: 'in1', intakeCode: '20261', description: 'Jan 2026' } })
  Object.assign(page, { data: { items: [paidRow, unpaidRow], totalCount: 2 }, isLoading: false })
  Object.assign(all, { data: [paidRow, unpaidRow], isLoading: false })
})

describe("Registrar's Desk page", () => {
  it('shows the counts and the intake it works on', () => {
    renderUi(<RegistrationPage />)
    expect(screen.getByText('1,200')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
    expect(screen.getByText(/Intake: 20261 — Jan 2026/)).toBeInTheDocument()
  })

  it('warns when no admission intake is set', () => {
    Object.assign(intake, { isSuccess: true, data: null })
    renderUi(<RegistrationPage />)
    expect(screen.getByRole('note')).toHaveTextContent('No current admission intake is configured')
  })

  it('loads page 1 of the list, not the whole list', () => {
    renderUi(<RegistrationPage />)
    expect(lastPage()).toEqual([1, 10, { appRefNo: undefined, studentName: undefined, programGuid: undefined }, true])
    expect(lastAll()[1]).toBe(false)
  })

  it('shows "—" for blank or "null" values and the fee badge', () => {
    renderUi(<RegistrationPage />)
    expect(screen.getAllByText('—').length).toBe(3)
    expect(screen.getByText('Paid', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.getByText('Not Paid', { selector: '.badge' })).toBeInTheDocument()
  })

  it.each([
    ['APP20261/7', { appRefNo: 'APP20261/7' }],
    ['ADM-26-0019', { appRefNo: 'ADM-26-0019' }],
    ['7117', { appRefNo: '7117' }],
    ['Nakato', { studentName: 'Nakato' }],
  ])('sends "%s" to the matching search field only', async (term, expected) => {
    const { user } = renderUi(<RegistrationPage />)
    await user.type(search(), term)
    // Sent once typing pauses.
    await waitFor(() => expect(lastPage()[2]).toEqual({ appRefNo: undefined, studentName: undefined, programGuid: undefined, ...expected }))
  })

  it('switches to the whole list when filtering by Reg. Fee, and pages it locally', async () => {
    const { user } = renderUi(<RegistrationPage />)
    await user.click(screen.getByText('Reg. Fee', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'Not Paid' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(lastPage()[3]).toBe(false)
    expect(lastAll()[1]).toBe(true)
    expect(screen.queryByText('APP20261/1')).not.toBeInTheDocument()
    expect(screen.getByText('Not Paid', { selector: '.badge' })).toBeInTheDocument()
  })

  it('opens Complete Registration from Register or the name', async () => {
    const { user } = renderUi(<RegistrationPage />)
    await user.click(screen.getByRole('button', { name: 'Register Nakato Sarah' }))
    expect(screen.getByRole('dialog', { name: 'Complete Registration' })).toHaveTextContent('for a1')
  })

  it('moves on to the onboarding pop-up once registered', async () => {
    const { user } = renderUi(<RegistrationPage />)
    await user.click(screen.getByRole('button', { name: 'Nakato Sarah' }))
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    expect(screen.queryByRole('dialog', { name: 'Complete Registration' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Onboard' })).toHaveTextContent('Registered S-26-001 · print true')
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(push).toHaveBeenCalledWith('/admission/applicants')
  })

  it('without the register permission, has no Register button and names are plain text', () => {
    perms = {}
    renderUi(<RegistrationPage />)
    expect(screen.queryByRole('button', { name: /Register/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nakato Sarah' })).not.toBeInTheDocument()
    expect(screen.getByText('Nakato Sarah')).toBeInTheDocument()
  })

  it('says no one is waiting when the list is empty', () => {
    Object.assign(page, { data: { items: [], totalCount: 0 } })
    renderUi(<RegistrationPage />)
    expect(screen.getByText('No one waiting to register')).toBeInTheDocument()
  })

  it('offers "Clear filters" when a search finds nothing', async () => {
    Object.assign(page, { data: { items: [], totalCount: 0 } })
    const { user } = renderUi(<RegistrationPage />)
    await user.type(search(), 'zz')
    expect(await screen.findByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    expect(lastPage()[2]).toEqual({ appRefNo: undefined, studentName: undefined, programGuid: undefined })
  })

  it('shows the title, the three count cards and the table heading', () => {
    renderUi(<RegistrationPage />)
    expect(screen.getByRole('heading', { name: 'Registrar’s Desk — Stage 4–5' })).toBeInTheDocument()
    for (const t of ['Ready to Register', 'Reg. fee paid', 'Awaiting Reg. Payment', 'Fee outstanding', 'Registered This Intake']) {
      expect(screen.getByText(t)).toBeInTheDocument()
    }
    expect(screen.getByRole('heading', { name: 'Provisionally Admitted — Awaiting Final Registration' })).toBeInTheDocument()
  })

  it('shows App. Ref, Student Name, Programme and Reg. Fee on each row', () => {
    renderUi(<RegistrationPage />)
    const cells = [...document.querySelectorAll('tbody tr')[0].querySelectorAll('td')].map(td => td.textContent?.trim())
    expect(cells).toEqual(expect.arrayContaining(['APP20261/1', 'Nakato Sarah', 'BBA', 'Paid']))
  })

  it('still offers Register when the reg. fee is not paid', () => {
    renderUi(<RegistrationPage />)
    const unpaid = document.querySelectorAll('tbody tr')[1] as HTMLElement
    expect(within(unpaid).getByText('Not Paid')).toBeInTheDocument()
    expect(within(unpaid).getByRole('button', { name: /Register/ })).toBeEnabled()
  })

  it('opens the registration picked from the search suggestions', async () => {
    const { user } = renderUi(<RegistrationPage />)
    await user.type(search(), 'APP')
    await user.click(await screen.findByRole('button', { name: /APP20261\/1/ }))
    expect(screen.getByRole('dialog', { name: 'Complete Registration' })).toHaveTextContent('for a1')
  })

  it('filters by programme on the server, from page 1', async () => {
    const { user } = renderUi(<RegistrationPage />)
    await user.click(screen.getByText('Programme', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: /BBA/ }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(lastPage()[0]).toBe(1)
    expect(lastPage()[2]).toEqual(expect.objectContaining({ programGuid: 'p1' }))
  })

  it('shows the programme as "code — name"', () => {
    Object.assign(page, { data: { items: [{ ...paidRow, programCode: 'BBA22' }], totalCount: 1 } })
    renderUi(<RegistrationPage />)
    expect(screen.getByRole('cell', { name: 'BBA22 — BBA' })).toBeInTheDocument()
  })
})
