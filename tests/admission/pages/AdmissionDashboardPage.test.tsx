// Admission Dashboard: part 3 "The whole page", and the part 1 helpers, which
// live inside the page and are checked through what it shows
// (docs/admission-unit-tests/0-general/ADMISSION_DASHBOARD_UNIT_TESTS.md).
// The View Applicant pop-up has its own tests; here it is a stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

type Q = { data: unknown; isLoading: boolean; error: Error | null; refetch: ReturnType<typeof vi.fn> }
const query = (): Q => ({ data: undefined, isLoading: false, error: null, refetch: vi.fn() })
const dashboard = query(), applicants = query(), vetting = query(), regDesk = query()
const calls = { applicants: [] as unknown[][], vetting: [] as unknown[][], regDesk: [] as unknown[][], dashboard: [] as unknown[][] }
vi.mock('@/hooks/admission/useAdmissionDashboard', () => ({ useAdmissionDashboard: (...a: unknown[]) => { calls.dashboard.push(a); return dashboard } }))
vi.mock('@/hooks/admission/useApplicationFiling', () => ({ useApplicants: (...a: unknown[]) => { calls.applicants.push(a); return applicants } }))
vi.mock('@/hooks/admission/useVetting', () => ({ useVettingQueue: (...a: unknown[]) => { calls.vetting.push(a); return vetting } }))
vi.mock('@/hooks/admission/useRegistrarDesk', () => ({ useRegistrarDeskApplications: (...a: unknown[]) => { calls.regDesk.push(a); return regDesk } }))
let menu: Record<string, Record<string, boolean>> = {}
vi.mock('@/hooks/users/usePagePermissions', () => ({ useMenuPagePermissions: (path: string) => menu[path] ?? null }))
vi.mock('@/components/modals/admission/ViewApplicantModal', () => ({
  ViewApplicantModal: (p: { applicant: { applicationGuid: string } | null; onClose: () => void }) => (
    <div role="dialog" aria-label="View Applicant">{p.applicant?.applicationGuid}<button onClick={p.onClose}>Close it</button></div>
  ),
}))

import DashboardPage from '@/app/admission/dashboard/page'

const source = (n: number, name: string, count: number, percent: number) => ({ source: n, name, count, percent })
const step = (fromStage: number, fromCount: number, toCount: number, percent: number) =>
  ({ fromStage, toStage: fromStage + 1, fromCount, toCount, remaining: fromCount - toCount, percent })
const figures = {
  intakeGuid: 'in1', intakeCode: 20271, intakeName: 'Spring 2027',
  sourceMix: {
    totalApplicants: 1234,
    sources: [source(1, 'Direct (Walk-in)', 1100, 89.1), source(2, 'CRM (Merito)', 0, 0), source(3, 'ODel Online App', 100, 8.1), source(4, 'Online Enquiry', 34, 2.8)],
    counsellorDrivenPercent: 89.2, selfServicePercent: 10.8, topSource: { source: 1, name: 'Direct (Walk-in)', count: 1100 },
  },
  conversion: {
    steps: [step(1, 2000, 1600, 80), step(2, 1600, 1270, 79.4), step(3, 1270, 635, 50), step(4, 635, 317, 49.9), step(5, 317, 300, 94.6)],
    enquiryCount: 2000, activeStudentCount: 300, overallPercent: 15,
  },
}
const app = { applicationGuid: 'a1', appRefNo: 'APP20271/1', name: 'Nakato Sarah', phone: '256772000111', email: 'n@x.com', programCode: 'BBA22', programName: 'BBA', intakeCode: '20271', status: 'Submitted', applicationDate: '2026-12-02T10:00:00', studentGuid: null }
const blank = { ...app, applicationGuid: 'a2', appRefNo: 'APP20271/2', name: null, phone: null, programCode: null, programName: null, intakeCode: null, status: null, applicationDate: null }
const vetted = { ...app, applicationGuid: 'a3', appRefNo: 'APP20271/3', name: 'Okello', status: 'Vetted' }
const registered = { ...app, applicationGuid: 'a4', appRefNo: 'APP20271/4', name: 'Atim', status: 'Registered', studentGuid: 's4' }
const waiting = { applicationGuid: 'v1', appRefNo: 'APP20271/11', studentName: 'Auma Grace', programCode: 'BIT22', programName: 'BIT', documentsUploaded: 2, documentsTotal: 5, submittedDate: '2026-12-08T06:00:00Z' }
const ready = { applicationGuid: 'r1', appRefNo: 'APP20271/21', studentName: 'Mugisha Paul', programCode: 'MBA22', programName: 'MBA', regPaid: true }

const forbidden = () => new AuthError('forbidden', 'No access')
const progress = () => screen.getByRole('region', { name: /^Admission Progress/ })
const recent = () => screen.getByText('Recent Applications').closest('.card') as HTMLElement
const box = (title: 'Vetting Queue' | 'Ready to Register') => screen.getByText(title).closest('.adm-queue') as HTMLElement
const metric = (label: string) => screen.getByText(label).closest('.donut-metric') as HTMLElement
const actions = async (user: ReturnType<typeof renderUi>['user'], row: number) => {
  await user.click(document.querySelectorAll('.act-trigger')[row] as HTMLElement)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-08T09:00:00Z'))
  push.mockReset()
  for (const c of Object.values(calls)) c.length = 0
  menu = {
    '/admission/payment': { add: true }, '/admission/applicants': { get: true }, '/admission/vetting': { get: true },
    '/admission/registration': { get: true, register: true }, '/student/profile': { get: true },
  }
  Object.assign(dashboard, query(), { data: figures })
  Object.assign(applicants, query(), { data: { items: [app, blank, vetted, registered], totalCount: 14 } })
  Object.assign(vetting, query(), { data: { items: [waiting], totalCount: 23 } })
  Object.assign(regDesk, query(), { data: { items: [ready], totalCount: 9 } })
})
afterEach(() => { vi.useRealTimers() })

describe('Admission Dashboard: header', () => {
  it('shows the title and what the page is for', () => {
    renderUi(<DashboardPage />)
    expect(screen.getByText('Admission Dashboard')).toBeInTheDocument()
    expect(screen.getByText('Where applicants come from, how they move through admission, and who is waiting on you')).toBeInTheDocument()
  })

  it('"New Application" and "New" go to Application Payment', async () => {
    const { user } = renderUi(<DashboardPage />)
    await user.click(screen.getByRole('button', { name: 'New Application' }))
    await user.click(within(recent()).getByRole('button', { name: 'New' }))
    expect(push.mock.calls).toEqual([['/admission/payment'], ['/admission/payment']])
  })

  it('hides both when the user can’t add payments', () => {
    menu['/admission/payment'] = { get: true }
    renderUi(<DashboardPage />)
    expect(screen.queryByRole('button', { name: /^New/ })).not.toBeInTheDocument()
  })
})

describe('Admission Dashboard: Admission Progress', () => {
  it('names the current intake, with the totals under it', () => {
    renderUi(<DashboardPage />)
    expect(calls.dashboard[0]).toEqual([])
    expect(screen.getByRole('heading', { name: 'Admission Progress — Spring 2027 (20271)' })).toBeInTheDocument()
    expect(within(progress()).getByText('Application source mix + stage-to-stage conversion · 1,234 applicants, 300 active')).toBeInTheDocument()
    expect(within(progress()).getByText('Current intake')).toBeInTheDocument()
  })

  it('shows just the code when the intake has no name', () => {
    dashboard.data = { ...figures, intakeName: null }
    renderUi(<DashboardPage />)
    expect(screen.getByRole('heading', { name: 'Admission Progress — 20271' })).toBeInTheDocument()
  })

  it('shows a placeholder while loading', () => {
    Object.assign(dashboard, { data: undefined, isLoading: true })
    renderUi(<DashboardPage />)
    expect(screen.getByLabelText('Loading admission progress')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText('Application Source Mix')).not.toBeInTheDocument()
  })

  it('explains when no admission intake is open', () => {
    Object.assign(dashboard, { data: undefined, error: new AuthError('validation_error', 'No active admission intake found.') })
    renderUi(<DashboardPage />)
    expect(screen.getByText('No admission intake is open')).toBeInTheDocument()
    expect(screen.getByText('Progress appears here once an intake is set as the current admission intake.')).toBeInTheDocument()
    expect(within(progress()).queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['the server’s message', new Error('Service is down'), 'Service is down'],
    ['a fallback when there is none', null, 'The dashboard service didn’t return any data.'],
  ])('says it couldn’t load, with %s', (_what, error, text) => {
    Object.assign(dashboard, { data: undefined, error })
    renderUi(<DashboardPage />)
    const alert = within(progress()).getByRole('alert')
    expect(alert).toHaveTextContent('Admission progress couldn’t load')
    expect(alert).toHaveTextContent(text)
  })
})

describe('Admission Dashboard: Application Source Mix', () => {
  const legend = () => [...document.querySelectorAll('.donut-legend-item')] as HTMLElement[]
  const centre = () => [document.querySelector('.donut-center-num')?.textContent, document.querySelector('.donut-center-lbl')?.textContent]

  it('lists each source as sent, greying out one with no applicants', () => {
    renderUi(<DashboardPage />)
    expect(legend().map(l => l.textContent)).toEqual(['Direct (Walk-in)1,10089.1%', 'CRM (Merito)00%', 'ODel Online App1008.1%', 'Online Enquiry342.8%'])
    expect(legend().map(l => l.classList.contains('is-zero'))).toEqual([false, true, false, false])
  })

  it('draws a slice only for sources with applicants', () => {
    renderUi(<DashboardPage />)
    expect(document.querySelectorAll('.donut-seg')).toHaveLength(3)
  })

  it('shows the total in the centre, and a source’s own figures while pointing at it', () => {
    renderUi(<DashboardPage />)
    expect(centre()).toEqual(['1,234', 'APPLICANTS'])
    fireEvent.mouseEnter(legend()[2])
    expect(centre()).toEqual(['100', '8.1% OF TOTAL'])
    fireEvent.mouseLeave(legend()[2])
    expect(centre()).toEqual(['1,234', 'APPLICANTS'])
    fireEvent.mouseEnter(document.querySelectorAll('.donut-seg')[0])
    expect(centre()).toEqual(['1,100', '89.1% OF TOTAL'])
  })

  it('shows the counsellor-driven and self-service shares and the top source', () => {
    renderUi(<DashboardPage />)
    expect(metric('Counsellor-Driven')).toHaveTextContent('89.2%Direct + CRM')
    expect(metric('Self-Service')).toHaveTextContent('10.8%ODel + Online')
    expect(metric('Top Source')).toHaveTextContent('Direct (Walk-in)1,100 applicants')
  })

  it('hides Top Source when there are no applicants', () => {
    dashboard.data = { ...figures, sourceMix: { ...figures.sourceMix, totalApplicants: 0, sources: figures.sourceMix.sources.map(s => ({ ...s, count: 0, percent: 0 })), topSource: null } }
    renderUi(<DashboardPage />)
    expect(screen.queryByText('Top Source')).not.toBeInTheDocument()
    expect(document.querySelectorAll('.donut-seg')).toHaveLength(0)
    expect(centre()).toEqual(['0', 'APPLICANTS'])
  })
})

describe('Admission Dashboard: Stage-to-Stage Conversion', () => {
  const steps = () => [...document.querySelectorAll('.conv-item')] as HTMLElement[]

  it('lists the five steps in order, with "lost" on the first and "pending" on the rest', () => {
    renderUi(<DashboardPage />)
    expect(steps().map(s => s.textContent)).toEqual([
      'Enquiry → App. Payment2,000 → 1,600 · 400 lost80%',
      'App. Payment → App. Filing1,600 → 1,270 · 330 pending79.4%',
      'App. Filing → Vetting1,270 → 635 · 635 pending50%',
      'Vetting → Reg. Payment635 → 317 · 318 pending49.9%',
      'Reg. Payment → Active Student317 → 300 · 17 pending94.6%',
    ])
  })

  it('colours a step green from 80%, amber from 50% and red below', () => {
    renderUi(<DashboardPage />)
    expect(steps().map(s => [...s.classList].find(c => c.startsWith('tone-')))).toEqual(['tone-strong', 'tone-fair', 'tone-fair', 'tone-weak', 'tone-strong'])
  })

  it('shows the overall conversion', () => {
    renderUi(<DashboardPage />)
    const summary = document.querySelector('.conv-summary')
    expect(summary).toHaveTextContent('Overall Conversion (Enquiry → Active)')
    expect(summary).toHaveTextContent('2,000 enquiries · 300 active students')
    expect(summary).toHaveTextContent('15%')
  })
})

describe('Admission Dashboard: Recent Applications', () => {
  const cells = (row: number) => [...recent().querySelectorAll('tbody tr')[row].querySelectorAll('td')].slice(1).map(td => td.textContent?.trim())

  it('loads 6 per page and shows each column, with "—" for missing values', () => {
    renderUi(<DashboardPage />)
    expect(calls.applicants.at(-1)).toEqual([1, 6])
    expect(cells(0)).toEqual(['APP20271/1', 'Nakato Sarah', '256772000111', 'BBA22 — BBA', '20271', 'Submitted', '2026-12-02'])
    expect(cells(1)).toEqual(['APP20271/2', '—', '—', '—', '—', '—', '—'])
  })

  it('loads the next page', async () => {
    const { user } = renderUi(<DashboardPage />)
    expect(within(recent()).getByText('Page 1 of 3 · 14 applications')).toBeInTheDocument()
    await user.click(within(recent()).getByRole('button', { name: /Next/ }))
    expect(calls.applicants.at(-1)).toEqual([2, 6])
  })

  it('opens the applicant from the ref no., the name or Actions → View', async () => {
    const { user } = renderUi(<DashboardPage />)
    for (const open of [
      () => user.click(screen.getByRole('button', { name: 'APP20271/3' })),
      () => user.click(screen.getByRole('button', { name: 'Okello' })),
      async () => { await actions(user, 2); await user.click(screen.getByRole('button', { name: 'View' })) },
    ]) {
      await open()
      expect(screen.getByRole('dialog', { name: 'View Applicant' })).toHaveTextContent('a3')
      await user.click(screen.getByRole('button', { name: 'Close it' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }
  })

  it.each([
    ['Review', 'a Submitted application', 0, /Review/, '/admission/vetting'],
    ['Register', 'a Vetted application', 2, /^Register/, '/admission/registration'],
    ['Student Profile', 'a registered student', 3, /Student Profile/, '/student/profile?studentGuid=s4'],
  ])('offers %s only for %s', async (_action, _who, row, name, path) => {
    const { user } = renderUi(<DashboardPage />)
    for (const other of [0, 1, 2, 3].filter(r => r !== row)) {
      await actions(user, other)
      expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
      await actions(user, other)
    }
    await actions(user, row)
    await user.click(screen.getByRole('button', { name }))
    expect(push).toHaveBeenCalledWith(path)
  })

  it.each([
    ['Review', 0, /Review/, () => { menu['/admission/vetting'] = {} }],
    ['Register', 2, /^Register/, () => { menu['/admission/registration'] = { get: true } }],
    ['Student Profile', 3, /Student Profile/, () => { menu['/student/profile'] = {} }],
  ])('hides %s when the user isn’t allowed it', async (_action, row, name, restrict) => {
    restrict()
    const { user } = renderUi(<DashboardPage />)
    await actions(user, row)
    expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
  })

  it('"View All" goes to All Applicants, and is hidden when the user can’t open it', async () => {
    const { user, unmount } = renderUi(<DashboardPage />)
    await user.click(screen.getByRole('button', { name: 'View All' }))
    expect(push).toHaveBeenCalledWith('/admission/applicants')
    unmount()
    menu['/admission/applicants'] = {}
    renderUi(<DashboardPage />)
    expect(screen.queryByRole('button', { name: 'View All' })).not.toBeInTheDocument()
  })

  it('says when there are no applications', () => {
    applicants.data = { items: [], totalCount: 0 }
    renderUi(<DashboardPage />)
    expect(screen.getByText('No applications found')).toBeInTheDocument()
  })

  it('offers Retry when the list fails to load', async () => {
    Object.assign(applicants, { data: undefined, error: new Error('Timed out') })
    const { user } = renderUi(<DashboardPage />)
    expect(within(recent()).getByRole('alert')).toHaveTextContent("Couldn't load recent applicationsTimed out")
    await user.click(within(recent()).getByRole('button', { name: 'Retry' }))
    expect(applicants.refetch).toHaveBeenCalledTimes(1)
  })

  it('is hidden when the server refuses access', () => {
    Object.assign(applicants, { data: undefined, error: forbidden() })
    renderUi(<DashboardPage />)
    expect(screen.queryByText('Recent Applications')).not.toBeInTheDocument()
    expect(box('Vetting Queue')).toBeInTheDocument()
  })
})

describe('Admission Dashboard: Vetting Queue and Ready to Register', () => {
  it('shows each total and asks for the first 5', () => {
    renderUi(<DashboardPage />)
    expect(calls.vetting.at(-1)).toEqual([1, 5])
    expect(calls.regDesk.at(-1)).toEqual([1, 5])
    expect(within(box('Vetting Queue')).getByText('23')).toBeInTheDocument()
    expect(within(box('Ready to Register')).getByText('9')).toBeInTheDocument()
  })

  it('shows who is waiting for vetting, their documents and how long ago they submitted', () => {
    renderUi(<DashboardPage />)
    const row = within(box('Vetting Queue')).getByRole('link')
    for (const t of ['AG', 'Auma Grace', 'APP20271/11', 'BIT22 — BIT', 'Docs 2/5', '3h ago']) expect(within(row).getByText(t)).toBeInTheDocument()
  })

  it('shows the registration fee as Paid or Pending', () => {
    regDesk.data = { items: [ready, { ...ready, applicationGuid: 'r2', regPaid: false }], totalCount: 2 }
    renderUi(<DashboardPage />)
    const [paid, unpaid] = within(box('Ready to Register')).getAllByRole('link')
    for (const t of ['MP', 'Mugisha Paul', 'APP20271/21', 'MBA22 — MBA', 'Paid']) expect(within(paid).getByText(t)).toBeInTheDocument()
    expect(within(unpaid).getByText('Pending')).toBeInTheDocument()
  })

  it.each([
    ['2026-12-08T08:59:30Z', 'just now'], ['2026-12-08T08:55:00Z', '5m ago'], ['2026-12-08T06:00:00Z', '3h ago'], ['2026-12-06T08:00:00Z', '2d ago'],
    [null, '—'], ['2026-12-09T09:00:00Z', 'recently'], ['not a date', 'recently'],
  ])('shows a submitted date of %s as "%s"', (submittedDate, text) => {
    vetting.data = { items: [{ ...waiting, submittedDate }], totalCount: 1 }
    renderUi(<DashboardPage />)
    expect(within(box('Vetting Queue')).getByText(text)).toBeInTheDocument()
  })

  it.each([
    ['Nakato Sarah', 'NS'], ['MACHIRAJU  DEVI NEELA', 'MN'], ['Okello', 'O'], ['123', '?'], [null, 'A'],
  ])('shows initials for %s as "%s" (the ref is used when there is no name)', (studentName, text) => {
    vetting.data = { items: [{ ...waiting, studentName }], totalCount: 1 }
    renderUi(<DashboardPage />)
    expect(document.querySelector('.adm-avatar')).toHaveTextContent(new RegExp(`^${text.replace('?', '\\?')}$`))
  })

  it.each([
    ['Vetting Queue', '/admission/vetting'],
    ['Ready to Register', '/admission/registration'],
  ] as const)('%s: a row click, Enter or Open goes to its page', async (title, path) => {
    const { user } = renderUi(<DashboardPage />)
    const row = within(box(title)).getByRole('link')
    await user.click(row)
    row.focus()
    await user.keyboard('{Enter}')
    await user.click(within(box(title)).getByRole('button', { name: 'Open' }))
    expect(push.mock.calls).toEqual([[path], [path], [path]])
  })

  it.each([
    ['Vetting Queue', '/admission/vetting', 'Auma Grace'],
    ['Ready to Register', '/admission/registration', 'Mugisha Paul'],
  ] as const)('%s: rows are plain and Open is hidden when the user can’t open that page', async (title, path, name) => {
    menu[path] = {}
    const { user } = renderUi(<DashboardPage />)
    expect(within(box(title)).queryByRole('button', { name: 'Open' })).not.toBeInTheDocument()
    expect(within(box(title)).queryByRole('link')).not.toBeInTheDocument()
    await user.click(within(box(title)).getByText(name))
    expect(push).not.toHaveBeenCalled()
  })

  it('says when they are loading, and when nobody is waiting', () => {
    Object.assign(vetting, { data: undefined, isLoading: true })
    Object.assign(regDesk, { data: undefined, isLoading: true })
    const { unmount } = renderUi(<DashboardPage />)
    expect(screen.getAllByText('Loading queue…')).toHaveLength(2)
    unmount()
    Object.assign(vetting, { data: { items: [], totalCount: 0 }, isLoading: false })
    Object.assign(regDesk, { data: { items: [], totalCount: 0 }, isLoading: false })
    renderUi(<DashboardPage />)
    expect(screen.getByText('No applicants in vetting queue')).toBeInTheDocument()
    expect(screen.getByText('No applicants waiting to register')).toBeInTheDocument()
  })

  it.each([
    ['Vetting Queue', vetting, regDesk, "Couldn't load the vetting queue."],
    ['Ready to Register', regDesk, vetting, "Couldn't load the registration queue."],
  ] as const)('%s: Retry loads only that box again', async (title, failed, other, text) => {
    Object.assign(failed, { data: undefined, error: new Error('x') })
    const { user } = renderUi(<DashboardPage />)
    expect(within(box(title)).getByRole('alert')).toHaveTextContent(text)
    await user.click(within(box(title)).getByRole('button', { name: 'Retry' }))
    expect(failed.refetch).toHaveBeenCalledTimes(1)
    expect(other.refetch).not.toHaveBeenCalled()
  })

  it.each([
    ['Vetting Queue', 'Ready to Register', vetting],
    ['Ready to Register', 'Vetting Queue', regDesk],
  ] as const)('hides %s when the server refuses access, and %s takes the full width', (hidden, left, refused) => {
    Object.assign(refused, { data: undefined, error: forbidden() })
    renderUi(<DashboardPage />)
    expect(screen.queryByText(hidden)).not.toBeInTheDocument()
    expect(box(left).parentElement).toHaveStyle({ gridTemplateColumns: '1fr' })
  })

  it('shows neither when the server refuses both', () => {
    Object.assign(vetting, { data: undefined, error: forbidden() })
    Object.assign(regDesk, { data: undefined, error: forbidden() })
    renderUi(<DashboardPage />)
    expect(document.querySelector('.adm-queue')).not.toBeInTheDocument()
  })
})
