// Student Profile page (/student/profile) integration tests.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, renderUi } from '../../helpers/ui'

const pushMock = vi.fn()
const backMock = vi.fn()
const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const detailQuery: Record<string, unknown> = {}
const cardQuery: Record<string, unknown> = {}
const sponsorCacheQuery: Record<string, unknown> = {}
const dropoutQuery: Record<string, unknown> = {}
const issueMut = fakeMutation()
const updateDatesMut = fakeMutation()
const photoMut = fakeMutation()
const uniEmailMut = fakeMutation()
const timelineQuery: Record<string, unknown> = {}
const toBlobMock = vi.fn()
const downloadBlobMock = vi.fn()

vi.mock('html-to-image', () => ({ toBlob: (...a: unknown[]) => toBlobMock(...a) }))
vi.mock('@/lib/downloadBlob', () => ({ downloadBlob: (...a: unknown[]) => downloadBlobMock(...a) }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, back: backMock, replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/users/useActionGuard', () => ({
  useActionGuard: () => (action: string, fn: () => void) => {
    if (permissions[action]) fn()
  },
}))
vi.mock('@/hooks/student/useStudents', () => ({
  useStudent: () => detailQuery,
  useStudentPopupRecord: () => detailQuery,
  useStudentTimeline: () => timelineQuery,
  useUpdateStudentPhoto: () => photoMut,
  useUpdateStudentUniversityEmail: () => uniEmailMut,
}))
vi.mock('@/hooks/student/useIdCards', async o => {
  const real = await o<typeof import('@/hooks/student/useIdCards')>()
  return {
    ...real,
    useIdCard: () => cardQuery,
    useIssueOrRenewIdCard: () => issueMut,
    useUpdateIdCardDates: () => updateDatesMut,
  }
})
vi.mock('@/hooks/student/useSponsor', () => ({
  useSponsorDetails: () => sponsorCacheQuery,
}))
vi.mock('@/hooks/student/useDropoutRejoin', () => ({
  useDropoutStudents: () => dropoutQuery,
}))
vi.mock('@/hooks/config/useCountries', () => ({
  useCountryDropdown: () => ({ data: [{ countryGuid: 'ug1', nationality: 'Ugandan' }] }),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [{ intakeGuid: 'in1', intakeCode: '20252', description: 'Fall 2025', currentIntake: false }, { intakeGuid: 'in2', intakeCode: '20271', description: 'Spring 2027', currentIntake: true }] }),
}))
vi.mock('@/components/student/StudentLookup', () => ({
  StudentLookup: ({ onLoad, onClear, loaded }: { onLoad: (s: unknown) => void; onClear: () => void; loaded: boolean }) => (
    <div data-testid="student-lookup">
      <button type="button" onClick={() => onLoad({ studentGuid: 's1', studentName: 'Kato Samuel', studentRegNo: '2025001', studentNum: 'ST1', programName: 'BSc IT', batchCode: 'BIT-1', semesterName: 'Sem 2', academicIntake: '20271' })}>Mock Load Student</button>
      <button type="button" onClick={() => onLoad({ studentGuid: 's2', studentName: 'Nambi Grace', studentRegNo: '2025002' })}>Mock Load Other</button>
      {loaded && <button type="button" onClick={onClear}>Mock Clear</button>}
    </div>
  ),
}))
vi.mock('@/components/student/StudentTimeline', () => ({
  StudentTimeline: ({ studentGuid }: { studentGuid: string }) => <div data-testid="timeline-panel">{studentGuid}</div>,
}))
vi.mock('@/components/student/StudentAcademicRecord', () => ({
  StudentAcademicRecord: ({ studentGuid, source }: { studentGuid: string; source: string }) => <div data-testid="academic-panel">{studentGuid}:{source}</div>,
}))
vi.mock('@/components/modals/shared/ChangePhotoModal', () => ({
  ChangePhotoModal: ({ isOpen, onPhoto }: { isOpen: boolean; onPhoto: (f: File) => Promise<unknown> }) => isOpen
    ? <div data-testid="change-photo"><button type="button" onClick={() => { onPhoto(new File(['x'], 'a.png')).catch(() => {}) }}>Mock Save Photo</button></div>
    : null,
}))
vi.mock('@/components/PhotoLightbox', () => ({
  PhotoLightbox: ({ src, name, subtitle, action }: { src: string; name: string; subtitle?: string; action?: { label: string; onClick: () => void } }) => (
    <div data-testid="photo-view">{src}|{name}|{subtitle}{action && <button type="button" onClick={action.onClick}>{action.label}</button>}</div>
  ),
}))

import { AuthError } from '@/lib/api/client'
import StudentProfilePage from '@/app/student/profile/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { edit: true, send: true, download: true, print: true }
  Object.assign(detailQuery, {
    data: {
      studentGuid: 's1',
      studentName: 'Kato Samuel',
      regNo: '2025001',
      programme: 'BSc IT',
      batch: 'BIT-1',
      semester: 'Sem 2',
      gender: 'Male',
      nationalityGuid: 'ug1',
      nationality: null,
      email: 'kato@isbat.ac.ug',
      phone: '+256 701 111 222',
      joinedIntake: '20252',
      academicIntake: 'Spring 2027',
      learningMode: 'Physical',
      sponsor: 'Self',
      discountStatus: 'Active',
      calcType: '2',
      amtPer: 25,
      isRefugee: true,
      refugeeId: 'REF-88',
      applicationSummary: { applicationGuid: 'app-1' },
    },
    isLoading: false,
    isError: false,
    error: null,
  })
  Object.assign(timelineQuery, { data: { joinedDate: '2025-09-01', events: [] } })
  Object.assign(cardQuery, { data: null, isLoading: false, isError: false })
  Object.assign(sponsorCacheQuery, { data: null })
  Object.assign(dropoutQuery, { data: { items: [] } })
  issueMut.succeedWith({})
  updateDatesMut.succeedWith({})
  uniEmailMut.succeedWith({})
})


const CARD = { cardIssueId: 'c1', issueCode: 'IC-1', issueDate: '2026-01-10T00:00:00', joiningDate: '2026-01-01T00:00:00', expiryDate: '2029-04-01T00:00:00', status: 0, isRenewal: false }
const withCard = (...history: Record<string, unknown>[]) => {
  cardQuery.data = { studentGuid: 's1', batchTimeInfo: { batchTime: 'Day' }, cardHistory: history.length ? history : [CARD] }
}
const detail = (over: Record<string, unknown>) => { detailQuery.data = { ...(detailQuery.data as object), ...over } }

async function load(tab?: RegExp) {
  const r = renderUi(<StudentProfilePage />)
  await r.user.click(screen.getByRole('button', { name: 'Mock Load Student' }))
  if (tab) await r.user.click(screen.getByRole('tab', { name: tab }))
  return r
}
const setDate = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const link = (title: RegExp) => screen.getByTitle(title)
// The value shown beside a label in a <dl>.
const valueOf = (label: string, root: HTMLElement = document.body) =>
  Array.from(root.querySelectorAll('dt')).filter(d => d.textContent?.trim().startsWith(label)).map(d => d.nextElementSibling?.textContent)
const preview = () => document.querySelector('.id-preview') as HTMLElement

describe('loading a student', () => {
  it('starts with "No Student Selected", then loads the picked student on Profile Info', async () => {
    const { user } = renderUi(<StudentProfilePage />)
    expect(screen.getByText('No Student Selected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mock Load Student' }))
    expect(screen.getByText('Kato Samuel profile loaded')).toBeInTheDocument()
    expect(screen.queryByText('No Student Selected')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Profile Info/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('button', { name: /Back to Student Master/ })).not.toBeInTheDocument()
    // Hidden until the backend has endpoints for it.
    expect(screen.queryByRole('tab', { name: /Communication & Access/ })).not.toBeInTheDocument()
  })

  it('loads the student from a Student Master link, and goes back there', async () => {
    searchParamsStr = 'studentGuid=s1&from=student-master'
    const { user } = renderUi(<StudentProfilePage />)
    expect(screen.getByRole('heading', { name: 'Kato Samuel' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Back to Student Master/ }))
    expect(backMock).toHaveBeenCalledTimes(1)
  })

  it('says why when the linked student can\'t be loaded', () => {
    searchParamsStr = 'studentGuid=s1&from=student-master'
    Object.assign(detailQuery, { data: undefined, isError: true, error: new Error('Service is down') })
    const { rerender } = renderUi(<StudentProfilePage />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this student's profile. Service is down")
    detailQuery.error = new AuthError('not_found', 'not_found')
    rerender(<StudentProfilePage />)
    expect(screen.getByRole('alert')).toHaveTextContent('This student’s record couldn’t be found.')
    detailQuery.error = new AuthError('forbidden', 'forbidden')
    rerender(<StudentProfilePage />)
    expect(screen.getByRole('alert')).toHaveTextContent('You don’t have permission to view this student.')
    detailQuery.error = new AuthError('unknown', 'unknown')
    rerender(<StudentProfilePage />)
    expect(screen.getByRole('alert')).toHaveTextContent('Go back and open it again')
  })

  it('Clear empties the page and drops the link, so the student doesn\'t load again', async () => {
    searchParamsStr = 'studentGuid=s1'
    replaceMock.mockImplementationOnce(() => { searchParamsStr = '' })
    const { user } = renderUi(<StudentProfilePage />)
    await user.click(screen.getByRole('button', { name: 'Mock Clear' }))
    expect(replaceMock).toHaveBeenCalledWith('/student/profile')
    expect(screen.getByText('No Student Selected')).toBeInTheDocument()
  })

  it('another student opens on Profile Info, with nothing left over in the ID card form', async () => {
    const { user } = await load(/ID Card/)
    setDate('Expiry Date', '2029-01-01')
    await user.type(screen.getByLabelText('Remarks'), 'for Kato')
    await user.click(screen.getByRole('button', { name: 'Mock Load Other' }))
    // Asks first; Keep editing stays on the same student.
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByLabelText('Remarks')).toHaveValue('for Kato')

    await user.click(screen.getByRole('button', { name: 'Mock Load Other' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Discard/ }))
    expect(await screen.findByRole('heading', { name: 'Nambi Grace' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Profile Info/ })).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('tab', { name: /ID Card/ }))
    expect(screen.getByLabelText('Remarks')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: /Issue Card/ }))
    expect(issueMut.mutate).toHaveBeenCalledWith({ studentGuid: 's2', joiningDate: null, expiryDate: null, remarks: null, isRenewal: false }, expect.any(Object))
  })

  it('discarding by picking the same student again also empties the form', async () => {
    const { user } = await load(/ID Card/)
    await user.type(screen.getByLabelText('Remarks'), 'typo')
    await user.click(screen.getByRole('button', { name: 'Mock Load Student' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Discard/ }))
    await waitFor(() => expect(screen.getByRole('tab', { name: /Profile Info/ })).toHaveAttribute('aria-selected', 'true'))
    await user.click(screen.getByRole('tab', { name: /ID Card/ }))
    expect(screen.getByLabelText('Remarks')).toHaveValue('')
  })
})

describe('banner', () => {
  it('shows the student\'s details', async () => {
    detail({ campus: 'City Campus', feeStructure: 'Standard UGX' })
    await load()
    const hero = screen.getByRole('region', { name: 'Student summary' })
    expect(hero.querySelector('.mp-hero-sub')).toHaveTextContent('ST1 · BSc IT')
    expect(hero).toHaveTextContent('City Campus')
    expect(valueOf('Registration No.', hero)).toEqual(['2025001'])
    expect(valueOf('Batch', hero)).toEqual(['BIT-1'])
    expect(valueOf('Semester', hero)).toEqual(['Sem 2'])
    expect(valueOf('Joined Intake', hero)).toEqual(['Fall 2025 (20252)'])
    expect(valueOf('Learning Mode', hero)).toEqual(['Physical'])
    expect(within(hero).getByText('Standard UGX')).toBeInTheDocument()
    expect(within(hero).getByText('KS')).toBeInTheDocument()
  })

  it('falls back to the reg no. for the student number, and to the current timeline record for the fee structure', async () => {
    timelineQuery.data = { joinedDate: null, events: [{ isActive: false, feeStructure: 'Old Fee' }, { isActive: true, feeStructure: 'Current Fee' }] }
    const { user } = renderUi(<StudentProfilePage />)
    await user.click(screen.getByRole('button', { name: 'Mock Load Other' }))
    expect(document.querySelector('.mp-hero-sub')).toHaveTextContent('2025002')
    expect(screen.getByText('Current Fee')).toBeInTheDocument()
  })

  it.each([
    ['its name', { discountName: 'Staff dependant 10%' }, 'Staff dependant 10%'],
    ['a name with no status', { discountName: 'Merit', discountStatus: null }, 'Merit'],
    ['a percentage', {}, '25%'],
    ['an amount', { calcType: '1', amtPer: 600000 }, 'Amt 600,000'],
    ['cancelled', { discountName: 'Merit', discountStatus: 'Cancelled' }, 'None'],
    ['none', { discountStatus: null }, 'None'],
    ['one semester, still in it', { discountStatus: 'Cancelled', discountEffectiveFromSemesterGuid: 'a', discountCancelledAtSemesterGuid: 'a', currentSemesterGuid: 'a' }, '25% · one semester'],
    ['one semester, now past it', { discountStatus: 'Cancelled', discountEffectiveFromSemesterGuid: 'a', discountCancelledAtSemesterGuid: 'a', currentSemesterGuid: 'b' }, 'None'],
  ])('discount: %s', async (_n, over, shown) => {
    detail(over)
    await load()
    expect(link(/Manage discount/).querySelector('.sp-link-val')).toHaveTextContent(new RegExp(`^${shown.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
  })

  it('sponsor: the one just assigned, else the student\'s, else "Unassigned"', async () => {
    sponsorCacheQuery.data = { sponsorCategory: 'Government' }
    const { rerender } = await load()
    expect(link(/change sponsor/)).toHaveTextContent('Government')
    sponsorCacheQuery.data = null
    rerender(<StudentProfilePage />)
    expect(link(/change sponsor/)).toHaveTextContent('Self')
    detail({ sponsor: null })
    rerender(<StudentProfilePage />)
    expect(link(/change sponsor/)).toHaveTextContent('Unassigned')
  })

  it('refugee status: checking, refugee, not a refugee, or unknown', async () => {
    detailQuery.isLoading = true
    const { rerender } = await load()
    expect(screen.getByText('Checking…')).toBeInTheDocument()
    detailQuery.isLoading = false
    rerender(<StudentProfilePage />)
    expect(link(/Manage refugee/)).toHaveTextContent('Refugee · ID REF-88')
    detail({ isRefugee: false })
    rerender(<StudentProfilePage />)
    expect(link(/Manage refugee/)).toHaveTextContent('Not a refugee')
    detail({ isRefugee: null })
    rerender(<StudentProfilePage />)
    expect(link(/Manage refugee/)).toHaveTextContent('—')
  })

  it('sponsor, discount and refugee status open the page that manages them', async () => {
    const { user } = await load()
    await user.click(link(/change sponsor/))
    expect(pushMock).toHaveBeenLastCalledWith('/student/student-master?sponsorFor=s1&studentName=Kato%20Samuel')
    await user.click(link(/Manage discount/))
    expect(pushMock).toHaveBeenLastCalledWith('/finance/discount-allocation?studentGuid=s1&studentName=Kato+Samuel&applicationGuid=app-1')
    await user.click(link(/Manage refugee/))
    expect(pushMock).toHaveBeenLastCalledWith('/student/student-master?refugeeFor=s1&studentName=Kato%20Samuel')
  })

  it.each([
    [/Batch Transfer/, 'batch-transfer'],
    [/Prog\. Transfer/, 'prog-transfer'],
    [/Learning Mode/, 'learning-mode'],
    [/Dropout Rejoin/, 'intake-transfer'],
  ])('Student Actions: %s', async (name, path) => {
    dropoutQuery.data = { items: [{ studentGuid: 's1' }] }
    const { user } = await load()
    await user.click(document.querySelector('.sp-hero-menu .act-trigger') as HTMLElement)
    await user.click(screen.getByRole('button', { name }))
    expect(pushMock).toHaveBeenCalledWith(`/student/${path}?studentGuid=s1`)
  })

  it('offers Dropout Rejoin only for a student who has dropped out', async () => {
    dropoutQuery.data = { items: [{ studentGuid: 'someone-else' }] }
    const { user } = await load()
    await user.click(document.querySelector('.sp-hero-menu .act-trigger') as HTMLElement)
    expect(screen.getByRole('button', { name: /Batch Transfer/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Dropout Rejoin/ })).not.toBeInTheDocument()
  })

  it('without edit permission there\'s no Actions menu and no way to change the photo', async () => {
    permissions.edit = false
    detail({ photoUrl: '/api/p.png' })
    const { user } = await load()
    expect(document.querySelector('.sp-hero-menu')).toBeNull()
    await user.click(screen.getByRole('button', { name: "View Kato Samuel's photo" }))
    expect(screen.getByTestId('photo-view')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change photo' })).not.toBeInTheDocument()
  })

  it('the photo opens full size, and "Change photo" leads to the pop-up', async () => {
    detail({ photoUrl: 'https://erp.example/api/p.png?sig=1' })
    const { user } = await load()
    await user.click(screen.getByRole('button', { name: "View Kato Samuel's photo" }))
    expect(screen.getByTestId('photo-view')).toHaveTextContent('/api/p.png?sig=1|Kato Samuel|ST1 · BSc IT')
    await user.click(screen.getByRole('button', { name: 'Change photo' }))
    expect(screen.queryByTestId('photo-view')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mock Save Photo' }))
    expect(photoMut.mutateAsync).toHaveBeenCalledWith(expect.any(File))
  })

  it('no photo, or one that can\'t be loaded, shows initials and opens Change Photo', async () => {
    detail({ photoUrl: '/api/p.png' })
    const { user } = await load()
    fireEvent.error(screen.getByRole('button', { name: /View Kato/ }).querySelector('img') as HTMLElement)
    const add = screen.getByRole('button', { name: "Add Kato Samuel's photo" })
    expect(add).toHaveTextContent('KS')
    await user.click(add)
    expect(screen.getByTestId('change-photo')).toBeInTheDocument()
  })
})

describe('Profile Info tab', () => {
  it('shows the personal and academic details, read-only', async () => {
    detail({ faculty: 'Faculty of ICT', registrationType: 'New' })
    await load()
    const personal = screen.getByRole('region', { name: 'Personal and contact' })
    expect(['First Name', 'Last Name', 'Gender', 'Nationality', 'Primary Email', 'Mobile'].map(l => valueOf(l, personal)[0]))
      .toEqual(['Kato', 'Samuel', 'Male', 'Ugandan', 'kato@isbat.ac.ug', '+256 701 111 222'])
    expect(screen.getByText('Faculty of ICT')).toBeInTheDocument()
    expect(valueOf('Academic Intake')).toEqual(['Spring 2027 (20271)'])
    expect(screen.getByText('Current')).toBeInTheDocument()
    expect(valueOf('Registration Type')).toEqual(['New'])
    // Not on the student: the timeline's joining date.
    expect(valueOf('Registration Date')).toEqual(['01/09/2025'])
    expect(within(personal).queryByRole('textbox')).toBeNull()
  })

  it('shows the university email, and prefills it when updating', async () => {
    detail({ universityEmail: 'kato@isbatuniversity.com' })
    const { user } = await load()
    expect(valueOf('University Email')).toEqual(['kato@isbatuniversity.com'])
    await user.click(screen.getByRole('button', { name: 'Update university email' }))
    const input = within(screen.getByRole('dialog', { name: /University Email/ })).getByRole('textbox')
    expect(input).toHaveValue('kato@isbatuniversity.com')
    await user.clear(input)
    await user.type(input, 'new@isbatuniversity.com')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(uniEmailMut.mutate).toHaveBeenCalledWith('new@isbatuniversity.com', expect.anything())
    expect(screen.getByText('University Email Saved!')).toBeInTheDocument()
  })

  it('shows "—" when no university email is assigned', async () => {
    detail({ universityEmail: null })
    const { user } = await load()
    expect(valueOf('University Email')).toEqual(['—'])
    await user.click(screen.getByRole('button', { name: 'Update university email' }))
    expect(within(screen.getByRole('dialog', { name: /University Email/ })).getByRole('textbox')).toHaveValue('')
  })

  it('without edit permission the university email is read-only', async () => {
    permissions.edit = false
    detail({ universityEmail: 'kato@isbatuniversity.com' })
    await load()
    expect(valueOf('University Email')).toEqual(['kato@isbatuniversity.com'])
    expect(screen.queryByRole('button', { name: 'Update university email' })).not.toBeInTheDocument()
  })

  it('uses what the server sends, and "—" for a nationality not in the list', async () => {
    detail({ joinedDate: '2024-02-05', joinedIntake: '19991', nationalityGuid: 'nope' })
    const { rerender } = await load()
    expect(valueOf('Registration Date')).toEqual(['05/02/2024'])
    expect(valueOf('Joined Intake')).toEqual(['19991', '19991'])
    expect(valueOf('Nationality')).toEqual(['—'])
    detail({ nationality: 'Kenyan' })
    rerender(<StudentProfilePage />)
    expect(valueOf('Nationality')).toEqual(['Kenyan'])
  })

  it('shows Refugee Details only for a refugee', async () => {
    const { rerender } = await load()
    expect(screen.getByText('Refugee Details')).toBeInTheDocument()
    expect(valueOf('Refugee ID')).toEqual(['REF-88'])
    detail({ isRefugee: false })
    rerender(<StudentProfilePage />)
    expect(screen.queryByText('Refugee Details')).not.toBeInTheDocument()
  })
})

it('Timeline and Academic Record open for the loaded student', async () => {
  const { user } = await load(/Timeline/)
  expect(screen.getByTestId('timeline-panel')).toHaveTextContent('s1')
  await user.click(screen.getByRole('tab', { name: /Academic Record/ }))
  expect(screen.getByTestId('academic-panel')).toHaveTextContent('s1:profile')
})

describe('ID Card tab', () => {
  it('no card yet: empty dates, Remarks, and Issue Card sends them', async () => {
    const { user } = await load(/ID Card/)
    expect(screen.getAllByText('Not issued yet')).toHaveLength(2)
    expect(screen.getByLabelText('Joining Date')).toHaveValue('')
    expect(screen.queryByRole('button', { name: /Renew|Save Dates/ })).not.toBeInTheDocument()
    setDate('Joining Date', '2026-09-01')
    setDate('Expiry Date', '2029-08-31')
    await user.type(screen.getByLabelText('Remarks'), 'First card')
    await user.click(screen.getByRole('button', { name: /Issue Card/ }))
    expect(issueMut.mutate).toHaveBeenCalledWith({ studentGuid: 's1', joiningDate: '2026-09-01T00:00:00', expiryDate: '2029-08-31T00:00:00', remarks: 'First card', isRenewal: false }, expect.any(Object))
    expect(screen.getByText('ID Card Issued!')).toBeInTheDocument()
  })

  it('a card exists: its dates, no Remarks and no Issue Card', async () => {
    withCard()
    await load(/ID Card/)
    expect(screen.getAllByText('Issued')).toHaveLength(2)
    expect(screen.getByLabelText('Joining Date')).toHaveValue('2026-01-01')
    expect(screen.getByLabelText('Expiry Date')).toHaveValue('2029-04-01')
    expect(screen.queryByLabelText('Remarks')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Issue Card/ })).not.toBeInTheDocument()
  })

  it.each([
    [/Save Dates/, 'Card Dates Updated!', "Couldn't Update Card Dates"],
    [/Renew/, 'ID Card Renewed!', "Couldn't Renew ID Card"],
  ])('%s saves the dates on the current card, and shows the server\'s reason when refused', async (name, done, failed) => {
    // Newest first, as the docs describe.
    withCard({ ...CARD, cardIssueId: 'new', issueDate: '2026-06-01T00:00:00' }, CARD)
    const { user } = await load(/ID Card/)
    setDate('Expiry Date', '2030-01-01')
    updateDatesMut.failWith('Card is revoked')
    await user.click(screen.getByRole('button', { name }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(failed)
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Card is revoked')
    updateDatesMut.succeedWith({})
    await user.click(screen.getByRole('button', { name }))
    expect(updateDatesMut.mutate).toHaveBeenLastCalledWith({ cardIssueId: 'new', payload: { joiningDate: '2026-01-01', expiryDate: '2030-01-01' } }, expect.any(Object))
    expect(screen.getByText(done)).toBeInTheDocument()
    expect(issueMut.mutate).not.toHaveBeenCalled()
  })

  it('Save Dates asks for both dates', async () => {
    withCard()
    const { user } = await load(/ID Card/)
    setDate('Expiry Date', '')
    await user.click(screen.getByRole('button', { name: /Save Dates/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter both the joining date and the expiry date.')
    expect(updateDatesMut.mutate).not.toHaveBeenCalled()
    setDate('Expiry Date', '2030-01-01')
    await user.click(screen.getByRole('button', { name: /Save Dates/ }))
    expect(updateDatesMut.mutate).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/Enter both/)).not.toBeInTheDocument()
  })

  it('shows the server\'s reason when issuing is refused', async () => {
    issueMut.failWith('Student already has an ID card')
    const { user } = await load(/ID Card/)
    await user.click(screen.getByRole('button', { name: /Issue Card/ }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent("Couldn't Issue ID Card")
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Student already has an ID card')
  })

  it('no Issue Card while the card is loading, or when it can\'t be loaded', async () => {
    Object.assign(cardQuery, { data: undefined, isLoading: true })
    const { rerender } = await load(/ID Card/)
    expect(screen.getAllByText('Loading…')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Issue Card/ })).not.toBeInTheDocument()
    Object.assign(cardQuery, { isLoading: false, isError: true })
    rerender(<StudentProfilePage />)
    expect(screen.getAllByText('Status unavailable')).toHaveLength(2)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this student's ID card")
    expect(screen.queryByRole('button', { name: /Issue Card/ })).not.toBeInTheDocument()
  })

  it('without edit permission, nothing can be issued or saved', async () => {
    permissions.edit = false
    const { rerender } = await load(/ID Card/)
    expect(screen.queryByRole('button', { name: /Issue Card/ })).not.toBeInTheDocument()
    withCard()
    rerender(<StudentProfilePage />)
    expect(screen.queryByRole('button', { name: /Renew|Save Dates/ })).not.toBeInTheDocument()
  })

  it('the preview shows the card, and follows the dates', async () => {
    withCard()
    detail({ photoUrl: '/api/p.png' })
    await load(/ID Card/)
    for (const t of ['Kato Samuel', 'BSc IT · Sem 2', 'REG NO 2025001', 'Card No. IC-1', 'Batch BIT-1', 'Batch Time Day', 'Nationality Ugandan', 'Joining 01/01/2026', 'Expiry 01/04/2029', 'PRINTED 10/01/2026'])
      expect(preview()).toHaveTextContent(t)
    expect(preview().querySelector('.id-photo img')).toHaveAttribute('src', '/api/p.png')
    expect(within(preview()).getByAltText('ID card QR code')).toHaveAttribute('src', '/api/v1/students/id-cards/s1/qr-image')
    setDate('Expiry Date', '2030-12-31')
    expect(preview()).toHaveTextContent('Expiry 31/12/2030')
  })

  it('Download saves the preview as a picture, or says it couldn\'t', async () => {
    const blob = new Blob(['x'])
    toBlobMock.mockResolvedValueOnce(blob)
    const { user } = await load(/ID Card/)
    await user.click(screen.getByRole('button', { name: /Download/ }))
    await waitFor(() => expect(downloadBlobMock).toHaveBeenCalledWith(blob, 'ID_Card_2025001.png'))
    expect(toBlobMock.mock.calls[0][0]).toBe(preview())
    toBlobMock.mockResolvedValueOnce(null)
    await user.click(await screen.findByRole('button', { name: /^\s*Download/ }))
    expect(await screen.findByText('Could not download the ID card')).toBeInTheDocument()
  })

  it('Print prints only the card', async () => {
    const title = document.title
    const seen: unknown[] = []
    const print = vi.fn(() => { seen.push(document.body.classList.contains('printing-id-card'), document.title) })
    vi.stubGlobal('print', print)
    const { user } = await load(/ID Card/)
    await user.click(screen.getByRole('button', { name: /Print/ }))
    expect(seen).toEqual([true, 'ID_Card_2025001'])
    act(() => { window.dispatchEvent(new Event('afterprint')) })
    expect(document.body).not.toHaveClass('printing-id-card')
    expect(document.title).toBe(title)
    vi.unstubAllGlobals()
  })

  it('hides Download and Print without their permissions', async () => {
    permissions = { edit: true }
    await load(/ID Card/)
    expect(screen.queryByRole('button', { name: /Download|Print/ })).not.toBeInTheDocument()
  })
})

describe('leaving with unsaved changes', () => {
  const ACTIONS: [string, (u: Awaited<ReturnType<typeof load>>['user']) => Promise<void>, () => void][] = [
    ['Clear', u => u.click(screen.getByRole('button', { name: 'Mock Clear' })), () => expect(screen.getByText('No Student Selected')).toBeInTheDocument()],
    ['Back to Student Master', u => u.click(screen.getByRole('button', { name: /Back to Student Master/ })), () => expect(backMock).toHaveBeenCalled()],
    ['a banner link', u => u.click(link(/Manage discount/)), () => expect(pushMock).toHaveBeenCalledTimes(1)],
    ['an action', async u => {
      await u.click(document.querySelector('.sp-hero-menu .act-trigger') as HTMLElement)
      await u.click(screen.getByRole('button', { name: /Batch Transfer/ }))
    }, () => expect(pushMock).toHaveBeenCalledTimes(1)],
  ]
  it.each(ACTIONS)('%s asks "Discard changes?" first', async (_n, act_, done) => {
    searchParamsStr = 'from=student-master'
    const { user } = await load(/ID Card/)
    setDate('Joining Date', '2026-09-01')
    await act_(user)
    expect(pushMock).not.toHaveBeenCalled()
    expect(backMock).not.toHaveBeenCalled()
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Discard/ }))
    await waitFor(done)
  })
  it.each(ACTIONS)('%s goes straight there when nothing changed', async (_n, act_, done) => {
    searchParamsStr = 'from=student-master'
    const { user } = await load(/ID Card/)
    await act_(user)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    done()
  })
})
