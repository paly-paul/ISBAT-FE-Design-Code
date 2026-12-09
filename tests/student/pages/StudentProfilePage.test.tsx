// Student Profile page (/student/profile) integration tests.
import { screen } from '@testing-library/react'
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
  useStudentTimeline: () => ({ data: { joinedDate: '2025-09-01', events: [] } }),
  useUpdateStudentPhoto: () => photoMut,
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
  ChangePhotoModal: () => null,
}))
vi.mock('@/components/PhotoLightbox', () => ({
  PhotoLightbox: () => null,
}))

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
  })
  Object.assign(cardQuery, { data: null })
  Object.assign(sponsorCacheQuery, { data: null })
  Object.assign(dropoutQuery, { data: { items: [] } })
  issueMut.succeedWith({})
  updateDatesMut.succeedWith({})
})

describe('Student Profile page', () => {
  it('shows empty prompt until a student is loaded and preloads deep-linked students with Back button & Dropout Rejoin action', async () => {
    detailQuery.data = undefined
    const { user, unmount } = renderUi(<StudentProfilePage />)
    expect(screen.getByText('No Student Selected')).toBeInTheDocument()
    unmount()

    searchParamsStr = 'studentGuid=s1&from=student-master'
    detailQuery.data = {
      studentGuid: 's1',
      studentName: 'Kato Samuel',
      regNo: '2025001',
      programme: 'BSc IT',
      batch: 'BIT-1',
      semester: 'Sem 2',
      nationalityGuid: 'ug1',
      joinedIntake: '20252',
      academicIntake: 'Spring 2027',
      sponsor: 'Self',
      discountStatus: 'Active',
      calcType: '2',
      amtPer: 25,
      isRefugee: true,
      refugeeId: 'REF-88',
      applicationSummary: { applicationGuid: 'app-1' },
    }
    dropoutQuery.data = { items: [{ studentGuid: 's1' }] }
    renderUi(<StudentProfilePage />)

    await user.click(screen.getByRole('button', { name: /Back to Student Master/ }))
    expect(backMock).toHaveBeenCalledTimes(1)

    expect(screen.getByText('Ugandan')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByText('Refugee · ID REF-88')).toBeInTheDocument()

    await user.click(document.querySelector('.sp-hero-menu .act-trigger') as HTMLButtonElement)
    expect(screen.getByRole('button', { name: /Dropout Rejoin/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Batch Transfer/ }))
    expect(pushMock).toHaveBeenCalledWith('/student/batch-transfer?studentGuid=s1')
  })

  it('deep-links to Sponsor, Discount Allocation, and Refugee status pages', async () => {
    const { user } = renderUi(<StudentProfilePage />)
    await user.click(screen.getByRole('button', { name: 'Mock Load Student' }))

    await user.click(screen.getByTitle('Assign or change sponsor in Student Master'))
    expect(pushMock).toHaveBeenCalledWith('/student/student-master?sponsorFor=s1&studentName=Kato%20Samuel')

    await user.click(screen.getByTitle('Manage discount in Discount Allocation'))
    expect(pushMock).toHaveBeenCalledWith('/finance/discount-allocation?studentGuid=s1&studentName=Kato+Samuel&applicationGuid=app-1')

    await user.click(screen.getByTitle('Manage refugee status in Student Master'))
    expect(pushMock).toHaveBeenCalledWith('/student/student-master?refugeeFor=s1&studentName=Kato%20Samuel')
  })

  it('switches across Timeline, Academic Record, ID Card (issue/renew/save dates), and Communication tabs', async () => {
    const { user } = renderUi(<StudentProfilePage />)
    await user.click(screen.getByRole('button', { name: 'Mock Load Student' }))

    await user.click(screen.getByRole('tab', { name: /Timeline/ }))
    expect(screen.getByTestId('timeline-panel')).toHaveTextContent('s1')

    await user.click(screen.getByRole('tab', { name: /Academic Record/ }))
    expect(screen.getByTestId('academic-panel')).toHaveTextContent('s1:profile')

    await user.click(screen.getByRole('tab', { name: /ID Card/ }))
    expect(screen.getAllByText('Not issued yet').length).toBeGreaterThanOrEqual(1)
    await user.click(screen.getByRole('button', { name: /Issue Card/ }))
    expect(issueMut.mutate).toHaveBeenCalledWith(expect.objectContaining({ studentGuid: 's1', isRenewal: false }), expect.any(Object))
    expect(screen.getByText('ID Card Issued!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    await user.click(screen.getByRole('tab', { name: /Communication & Access/ }))
    expect(screen.getByText('ST1_P')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Send Credentials via Email/ }))
    expect(screen.getByText('Student credentials dispatched via Email')).toBeInTheDocument()
  })
})
