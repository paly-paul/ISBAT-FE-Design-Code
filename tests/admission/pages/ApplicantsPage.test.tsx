// All Applicants: part 3 "Pages"
// (docs/admission-unit-tests/3-records/ALL_APPLICANTS_UNIT_TESTS.md).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { fakeMutation, renderUi } from '../../helpers/ui'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const list: { data: unknown; isLoading: boolean; isPlaceholderData: boolean } = { data: undefined, isLoading: false, isPlaceholderData: false }
const listCalls: unknown[][] = []
const exportCsv = fakeMutation<unknown, { blob: Blob; filename: string }>()
vi.mock('@/hooks/admission/useApplicationFiling', async o => ({
  APPLICANT_STATUSES: (await o<typeof import('@/hooks/admission/useApplicationFiling')>()).APPLICANT_STATUSES,
  useApplicants: (...a: unknown[]) => { listCalls.push(a); return list },
  useExportApplicationsCsv: () => exportCsv,
}))
const listsEnabled = { programme: [] as boolean[], intake: [] as boolean[] }
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: (_s: unknown, on: boolean) => { listsEnabled.programme.push(on); return { data: [{ programGuid: 'p1', programName: 'BBA', programCode: 'BBA' }], isLoading: false } },
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: (on: boolean) => { listsEnabled.intake.push(on); return { data: [{ intakeGuid: 'in1', intakeCode: 20261, description: 'Jan 2026' }], isLoading: false } },
}))
let perms: Record<string, boolean> = { export: true }
let profilePerm: { get: boolean } | null = { get: true }
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => perms, useMenuPagePermissions: () => profilePerm }))
vi.mock('@/components/modals/admission/ViewApplicantModal', () => ({
  ViewApplicantModal: ({ applicant }: { applicant: { appRefNo: string } | null }) => <div role="dialog" data-row={JSON.stringify(applicant)}>Viewing {applicant?.appRefNo}</div>,
}))
const download = vi.fn()
vi.mock('@/lib/downloadBlob', () => ({ downloadBlob: (...a: unknown[]) => download(...a) }))

import ApplicantsPage from '@/app/admission/applicants/page'

const registered = { applicationGuid: 'a1', appRefNo: 'APP20261/1', name: 'Nakato Sarah', phone: '256772000111', email: 'n@x.com', programName: 'BBA', intakeCode: '20261', status: 'Registered', applicationDate: '2026-11-02T10:00:00', studentGuid: 's1' }
const filling = { ...registered, applicationGuid: 'a2', appRefNo: 'APP20261/2', name: null, phone: null, email: null, status: null, studentGuid: null, applicationDate: null }
const last = () => listCalls.at(-1)!

async function openActions(user: ReturnType<typeof renderUi>['user'], rowIndex: number) {
  await user.click(document.querySelectorAll('.act-trigger')[rowIndex] as HTMLElement)
}

beforeEach(() => {
  listCalls.length = 0; listsEnabled.programme.length = 0; listsEnabled.intake.length = 0
  perms = { export: true }
  profilePerm = { get: true }
  push.mockReset(); download.mockReset()
  exportCsv.mutate.mockClear(); exportCsv.isPending = false; exportCsv.succeedWith({ blob: new Blob(['x']), filename: 'applicants.csv' })
  Object.assign(list, { data: { items: [registered, filling], totalCount: 2 }, isLoading: false, isPlaceholderData: false })
})

describe('All Applicants page', () => {
  it('loads page 1, 10 rows, with no search or filters', () => {
    renderUi(<ApplicantsPage />)
    expect(last()).toEqual([1, 10, '', { programName: undefined, intakeCode: undefined, status: undefined }])
  })

  it('lists the rows with dashes for blank values and a status badge', () => {
    renderUi(<ApplicantsPage />)
    expect(screen.getByText('APP20261/1')).toBeInTheDocument()
    expect(screen.getByText('Registered', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.getByText('2026-11-02')).toBeInTheDocument()
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3)
  })

  it('waits for 2 characters before searching', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    const box = screen.getByPlaceholderText('Ref no., name, phone, email or reg no.')
    await user.type(box, 'N')
    expect(last()[2]).toBe('')
    await user.type(box, 'a')
    expect(last()).toEqual(expect.arrayContaining([1, 10, 'Na']))
  })

  it('filters by status from the column filter', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    await user.click(screen.getByText('Status', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'Rejected' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last()[3]).toEqual(expect.objectContaining({ status: 'Rejected' }))
  })

  it('filters by programme name and intake code', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    await user.click(screen.getByText('Programme', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'BBA (BBA)' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    await user.click(screen.getByText('Intake', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: '20261 — Jan 2026' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last()[3]).toEqual({ programName: 'BBA', intakeCode: '20261', status: undefined })
  })

  it('opens the applicant from View', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    await openActions(user, 0)
    await user.click(screen.getByRole('button', { name: /View/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Viewing APP20261/1')
  })

  it('offers Student Profile only for a registered applicant', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    await openActions(user, 0)
    await user.click(screen.getByRole('button', { name: /Student Profile/ }))
    expect(push).toHaveBeenCalledWith('/student/profile?studentGuid=s1')
    await openActions(user, 1)
    expect(screen.queryByRole('button', { name: /Student Profile/ })).not.toBeInTheDocument()
  })

  it('hides Student Profile when the user can’t open that page', async () => {
    profilePerm = null
    const { user } = renderUi(<ApplicantsPage />)
    await openActions(user, 0)
    expect(screen.queryByRole('button', { name: /Student Profile/ })).not.toBeInTheDocument()
  })

  it('exports the CSV and downloads it', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    await user.click(screen.getByRole('button', { name: /Export CSV/ }))
    expect(download).toHaveBeenCalledWith(expect.any(Blob), 'applicants.csv')
    expect(screen.getByText('CSV exported successfully')).toBeInTheDocument()
  })

  it('shows the error when the export fails', async () => {
    exportCsv.failWith('Export timed out')
    const { user } = renderUi(<ApplicantsPage />)
    await user.click(screen.getByRole('button', { name: /Export CSV/ }))
    expect(screen.getByText('Export timed out')).toBeInTheDocument()
    expect(download).not.toHaveBeenCalled()
  })

  it('blocks the export without the export permission, and says why', async () => {
    perms = {}
    const { user } = renderUi(<ApplicantsPage />)
    await user.click(screen.getByRole('button', { name: /Export CSV/ }))
    expect(exportCsv.mutate).not.toHaveBeenCalled()
    expect(screen.getByText('You don’t have permission to export applicants. Ask an administrator to grant it.')).toBeInTheDocument()
  })

  it('shows "Exporting…" while the export runs', () => {
    exportCsv.isPending = true
    renderUi(<ApplicantsPage />)
    expect(screen.getByRole('button', { name: /Exporting…/ })).toBeDisabled()
  })

  it('shows "No results found" and clears the filters', async () => {
    Object.assign(list, { data: { items: [], totalCount: 0 } })
    const { user } = renderUi(<ApplicantsPage />)
    await user.type(screen.getByPlaceholderText('Ref no., name, phone, email or reg no.'), 'zz')
    expect(screen.getByText('No results found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Clear filters/ }))
    await waitFor(() => expect(last()[2]).toBe(''))
  })

  it('shows the title, subtitle, search box, Export CSV and the table', () => {
    renderUi(<ApplicantsPage />)
    expect(screen.getByRole('heading', { name: 'All Applicants' })).toBeInTheDocument()
    expect(screen.getByText('Complete list of all applications on file')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Ref no., name, phone, email or reg no.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeInTheDocument()
    const heads = [...document.querySelectorAll('thead th')].map(th => th.textContent?.trim() ?? '')
    for (const h of ['#', 'App. Ref', 'Applicant Name', 'Phone', 'Email', 'Programme', 'Intake', 'Status', 'Date']) expect(heads.some(t => t.startsWith(h))).toBe(true)
  })

  it.each([
    ['Yet to Submit', 'badge-grey'], ['Waiting', 'badge-amber'], ['Submitted', 'badge-blue'],
    ['Vetted', 'badge-cyan'], ['Rejected', 'badge-red'], ['Registered', 'badge-green'],
  ])('colours the "%s" badge %s', (status, cls) => {
    Object.assign(list, { data: { items: [{ ...registered, status }], totalCount: 1 } })
    renderUi(<ApplicantsPage />)
    expect(screen.getByText(status, { selector: '.badge' })).toHaveClass(cls)
  })

  it('shows no badge when there is no status', () => {
    Object.assign(list, { data: { items: [filling], totalCount: 1 } })
    renderUi(<ApplicantsPage />)
    expect(document.querySelector('tbody .badge')).toBeNull()
  })

  it('numbers rows across pages, and a filter goes back to page 1', async () => {
    Object.assign(list, { data: { items: [registered, filling], totalCount: 25 } })
    const { user } = renderUi(<ApplicantsPage />)
    expect(document.querySelector('tbody tr td:nth-child(2)')?.textContent).toBe('1')
    await user.click(screen.getByRole('button', { name: /Next/ }))
    expect(last()[0]).toBe(2)
    expect(document.querySelector('tbody tr td:nth-child(2)')?.textContent).toBe('11')
    await user.click(screen.getByText('Status', { selector: 'th' }))
    await user.click(screen.getByRole('radio', { name: 'Rejected' }))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    expect(last()[0]).toBe(1)
  })

  it('opens View for a search suggestion', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    await user.type(screen.getByPlaceholderText('Ref no., name, phone, email or reg no.'), 'APP')
    await user.click(screen.getByRole('button', { name: /APP20261\/1/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Viewing APP20261/1')
  })

  it('loads the programme and intake lists only once their filter is opened', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    expect(listsEnabled.programme.at(-1)).toBe(false)
    expect(listsEnabled.intake.at(-1)).toBe(false)
    await user.click(screen.getByText('Programme', { selector: 'th' }))
    expect(listsEnabled.programme.at(-1)).toBe(true)
    expect(listsEnabled.intake.at(-1)).toBe(false)
  })

  it('hands View the row’s ref no, name, phone, email, programme, intake, date and status', async () => {
    const { user } = renderUi(<ApplicantsPage />)
    await openActions(user, 0)
    await user.click(screen.getByRole('button', { name: /View/ }))
    expect(JSON.parse(screen.getByRole('dialog').dataset.row!)).toEqual({
      applicationGuid: 'a1', appRefNo: 'APP20261/1', firstName: 'Nakato Sarah', lastName: null, phone: '256772000111', emailId: 'n@x.com',
      programName: 'BBA', intakeCode: '20261', createdDate: '2026-11-02T10:00:00', actionLabel: 'Registered',
    })
  })

  it('shows the programme as "code — name", or "—" when there is neither', () => {
    Object.assign(list, { data: { items: [{ ...registered, programCode: 'BBA22' }, { ...filling, programName: null }], totalCount: 2 } })
    renderUi(<ApplicantsPage />)
    expect(screen.getByRole('cell', { name: 'BBA22 — BBA' })).toBeInTheDocument()
    expect(document.querySelectorAll('tbody tr')[1]).not.toHaveTextContent('BBA')
  })
})
