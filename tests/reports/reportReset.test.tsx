// Reset on the report pages: the filters go back to their defaults and the
// loaded report goes away with its chips, as if the page had just been opened.
import { ComponentType } from 'react'
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pickOptionFor, renderUi, shownIn } from '../helpers/ui'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}))

const preview = vi.hoisted(() => vi.fn())
const api = vi.hoisted(() => (load: (o: () => Promise<Record<string, unknown>>) => Promise<Record<string, unknown>>) => load)

// Every dropdown that isn't stubbed below comes back empty.
vi.mock('@/lib/api/client', async o => ({
  ...(await o<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(async () => []),
}))
vi.mock('@/hooks/academic/useIntakes', () => {
  const data = [{ intakeGuid: 'in1', intakeCode: 20262, description: 'Fall 2026', currentIntake: true }]
  return { useIntakesDropdown: () => ({ data, isLoading: false }) }
})
vi.mock('@/hooks/academic/useProgramMaster', () => {
  const data = [{ programGuid: 'p1', programCode: 'BIT', programName: 'BSc IT' }]
  return { useProgramDropdown: () => ({ data, isLoading: false }) }
})
vi.mock('@/hooks/config/useCampuses', () => {
  const data = [{ campusGuid: 'c1', campusName: 'Main Campus' }]
  return { useCampusDropdown: () => ({ data, isLoading: false }) }
})
vi.mock('@/hooks/finance/useFinanceEnum', () => {
  const data = [{ value: 1, name: 'DirectPayment' }]
  return { useFinanceEnum: () => ({ data, isLoading: false }) }
})
vi.mock('@/hooks/users/usePagePermissions', async o => ({
  ...(await o<object>()),
  usePagePermissions: () => ({ get: true, export: true }),
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: () => <button type="button">Export Excel</button>,
}))

vi.mock('@/lib/api/academic/courseUnitInventoryReport', api(async o => ({ ...(await o()), getCourseUnitInventoryPreview: preview })))
vi.mock('@/lib/api/academic/syllabusCoverageReport', api(async o => ({
  ...(await o()),
  getSyllabusCoverageLecturers: vi.fn(async () => [{ employeeGuid: 'e1', empName: 'Dr. Alice' }]),
  getSyllabusCoveragePreview: preview,
})))
vi.mock('@/lib/api/admission/applicationPaymentReport', api(async o => ({ ...(await o()), getApplicationPaymentPreview: preview })))
vi.mock('@/lib/api/admission/applicationStatusReport', api(async o => ({ ...(await o()), getApplicationStatusPreview: preview })))
vi.mock('@/lib/api/admission/enquiryReport', api(async o => ({ ...(await o()), getEnquiryReportPreview: preview })))
vi.mock('@/lib/api/admission/followUpReport', api(async o => ({ ...(await o()), getFollowUpReportPreview: preview })))
vi.mock('@/lib/api/assessment/examScheduleReport', api(async o => ({ ...(await o()), getExamScheduleReportPreview: preview })))
vi.mock('@/lib/api/assessment/iaEvaluationReport', api(async o => ({ ...(await o()), getIaEvaluationReportPreview: preview })))
vi.mock('@/lib/api/assessment/pendingQpReport', api(async o => ({ ...(await o()), getPendingQpReportPreview: preview })))
vi.mock('@/lib/api/finance/advanceUtilizationReport', api(async o => ({ ...(await o()), getAdvanceUtilizationPreview: preview })))
vi.mock('@/lib/api/finance/discountReport', api(async o => ({ ...(await o()), getDiscountReportPreview: preview })))
vi.mock('@/lib/api/finance/exchangeRateReport', api(async o => ({ ...(await o()), getExchangeRateReportPreview: preview })))
vi.mock('@/lib/api/finance/outstandingReport', api(async o => ({ ...(await o()), getOutstandingReportPreview: preview })))
vi.mock('@/lib/api/finance/outstandingSummaryReport', api(async o => ({ ...(await o()), getOutstandingSummaryPreview: preview })))
vi.mock('@/lib/api/finance/paymentPercentageReport', api(async o => ({ ...(await o()), getPaymentPercentagePreview: preview })))
vi.mock('@/lib/api/finance/regulatoryPaymentReport', api(async o => ({ ...(await o()), getRegulatoryReportPreview: preview })))
vi.mock('@/lib/api/finance/resitPaymentReport', api(async o => ({
  ...(await o()),
  getResitPaymentResits: vi.fn(async () => [{ resitGuid: 'r1', refCode: 'Resit A', intakeDescription: null }]),
  getResitPaymentStudents: vi.fn(async () => [{ studentGuid: 's1', studentNumber: 'ST1', studentName: 'Kato Samuel' }]),
  getResitPaymentPreview: preview,
})))
vi.mock('@/lib/api/finance/transactionReport', api(async o => ({ ...(await o()), getTransactionReportPreview: preview })))
vi.mock('@/lib/api/student/batchLifecycleReport', api(async o => ({ ...(await o()), getBatchLifecyclePreview: preview })))
vi.mock('@/lib/api/student/learningMode', api(async o => ({ ...(await o()), getLearningModeReport: preview })))
vi.mock('@/lib/api/student/studentListReport', api(async o => ({ ...(await o()), getStudentListPreview: preview })))
vi.mock('@/lib/api/student/studentsInProgrammeReport', api(async o => ({ ...(await o()), getStudentsInProgrammePreview: preview })))
vi.mock('@/lib/api/students/grievanceReport', api(async o => ({ ...(await o()), getGrievanceReportPreview: preview })))

import Inventory from '@/app/academic/reports/course-unit-inventory/page'
import Syllabus from '@/app/academic/reports/syllabus-coverage/page'
import ApplicationPayment from '@/app/admission/reports/application-payment/page'
import ApplicationStatus from '@/app/admission/reports/application-status/page'
import Enquiry from '@/app/admission/reports/enquiry/page'
import FollowUp from '@/app/admission/reports/follow-up/page'
import ExamSchedule from '@/app/assessment/reports/exam-schedule/page'
import IaEvaluation from '@/app/assessment/reports/ia-evaluation/page'
import PendingQp from '@/app/assessment/reports/pending-qp/page'
import AdvanceUtilization from '@/app/finance/reports/advance-utilization/page'
import Discount from '@/app/finance/reports/discount/page'
import ExchangeRate from '@/app/finance/reports/exchange-rate-history/page'
import Outstanding from '@/app/finance/reports/outstanding/page'
import OutstandingSummary from '@/app/finance/reports/outstanding-summary/page'
import PaymentPercentage from '@/app/finance/reports/payment-percentage/page'
import ResitPayment from '@/app/finance/reports/resit-payment/page'
import Transaction from '@/app/finance/reports/transaction/page'
import { RegulatoryPaymentReport } from '@/components/finance/RegulatoryPaymentReport'
import LearningMode from '@/app/student/learning-mode-report/page'
import BatchLifecycle from '@/app/student/reports/batch-lifecycle/page'
import Grievances from '@/app/student/reports/grievances/page'
import StudentList from '@/app/student/reports/student-list/page'
import StudentsInProgramme from '@/app/student/reports/students-in-programme/page'

type User = ReturnType<typeof renderUi>['user']
const EMPTY = { summary: null, rows: { totalCount: 0, items: [] }, totalCount: 0, items: [], cancelledRows: [] }
const NONE_CANCELLED = { ...EMPTY, cancelledRows: { totalCount: 0, items: [] } }
const ITEMS = { items: { totalCount: 0, items: [] } }

const runButton = () => screen.getByRole('button', { name: /^(Process|Load)$/ })
async function openFilters(user: User) {
  const toggle = screen.queryByRole('button', { name: /^Filters/ })
  if (toggle && toggle.getAttribute('aria-expanded') === 'false') await user.click(toggle)
}
async function reset(user: User) {
  await openFilters(user)
  await user.click(screen.getByRole('button', { name: 'Reset' }))
}
async function dates(user: User) {
  const [from, to] = screen.getAllByPlaceholderText('dd/mm/yyyy')
  await user.type(from, '01/12/2026')
  await user.type(to, '20/12/2026')
}
const pick = (label: string, option: string) => (user: User) => pickOptionFor(user, label, option)

interface Case { name: string; Page: ComponentType; opening: string; fill?: (u: User) => Promise<unknown>; answer?: unknown }
const CASES: Case[] = [
  { name: 'Course Unit Inventory', Page: Inventory, opening: 'Choose a term, then Process', fill: pick('Term', 'Term 1') },
  {
    name: 'Syllabus Coverage', Page: Syllabus, opening: 'Choose a term and a lecturer, then Process', answer: { rows: [] },
    fill: async u => {
      await pickOptionFor(u, 'Term', 'Term 1')
      await u.click(within(screen.getByText(/^Lecturer/, { selector: '.lbl' }).closest('.fg') as HTMLElement).getAllByRole('button')[0])
      await u.click(await screen.findByTitle('Dr. Alice'))
    },
  },
  { name: 'Application Payment', Page: ApplicationPayment, opening: 'Choose the payment dates, then Process', fill: dates },
  { name: 'Application Status', Page: ApplicationStatus, opening: 'Choose intakes, then Process' },
  { name: 'Enquiry', Page: Enquiry, opening: 'Choose intakes, then Process' },
  {
    name: 'Follow-up', Page: FollowUp, opening: 'Choose dates and type, then Process',
    fill: async u => { await dates(u); await u.click(screen.getByRole('radio', { name: 'Detailed' })) },
  },
  { name: 'Exam Schedule', Page: ExamSchedule, opening: 'Set your filters, then Process' },
  { name: 'IA Evaluation', Page: IaEvaluation, opening: 'Set your filters, then Process' },
  { name: 'Pending QP', Page: PendingQp, opening: 'Select a Category, then Process', fill: pick('Category', 'Coursework') },
  { name: 'Advance Utilization', Page: AdvanceUtilization, opening: 'Set filters, then Process' },
  { name: 'Discount', Page: Discount, opening: 'Set your filters, then Process' },
  { name: 'Exchange Rate History', Page: ExchangeRate, opening: 'Set filters, then Process' },
  { name: 'Outstanding', Page: Outstanding, opening: 'Set your filters, then Process' },
  { name: 'Outstanding Summary', Page: OutstandingSummary, opening: 'Choose Cleared, then Process', fill: pick('Cleared', '50%'), answer: { intake: null, rows: [] } },
  { name: 'Payment Percentage', Page: PaymentPercentage, opening: 'Set filters, then Process' },
  {
    name: 'Resit Payment', Page: ResitPayment, opening: 'Choose a resit and a student, then Process',
    answer: { refCode: 'Resit A', studentName: 'Kato Samuel', units: [], payments: [], totals: [] },
    fill: async u => {
      await u.click(screen.getAllByRole('button', { name: 'Select' })[0])
      await u.click(await screen.findByTitle('Resit A'))
      await waitFor(() => expect(within(screen.getByText(/^Student/, { selector: '.lbl' }).closest('.fg') as HTMLElement).getAllByRole('button')[0]).toBeEnabled())
      await u.click(within(screen.getByText(/^Student/, { selector: '.lbl' }).closest('.fg') as HTMLElement).getAllByRole('button')[0])
      await u.click(await screen.findByTitle(/Kato Samuel/))
    },
  },
  { name: 'Transaction', Page: Transaction, opening: 'Set your filters, then Process', answer: NONE_CANCELLED },
  { name: 'NCHE Payment', Page: () => <RegulatoryPaymentReport kind="nche" />, opening: 'Choose the dates, then Process', fill: dates, answer: NONE_CANCELLED },
  { name: 'Guild Payment', Page: () => <RegulatoryPaymentReport kind="guild" />, opening: 'Choose the dates, then Process', fill: dates, answer: NONE_CANCELLED },
  { name: 'Learning Mode', Page: LearningMode, opening: 'Choose filters, then Load' },
  {
    name: 'Batch Lifecycle', Page: BatchLifecycle, opening: 'Choose intakes in Filters, then Process',
    fill: async u => {
      await u.click(screen.getByRole('button', { name: /Select one or more intakes/ }))
      await u.click(screen.getByText(/Fall 2026/))
    },
  },
  { name: 'Grievances', Page: Grievances, opening: 'Choose filters, then Process', answer: ITEMS },
  { name: 'Student List', Page: StudentList, opening: 'Choose filters, then Process', answer: ITEMS },
  { name: 'Students in Programme', Page: StudentsInProgramme, opening: 'Choose a programme, then Process', fill: pick('Programme', 'BSc IT (BIT)') },
]

beforeEach(() => {
  preview.mockReset()
  if (!Element.prototype.scrollTo) Element.prototype.scrollTo = vi.fn()
})

describe('Reset clears the loaded report', () => {
  it.each(CASES)('$name', async ({ Page, opening, fill, answer = EMPTY }) => {
    preview.mockImplementation(async () => answer)
    const { user } = renderUi(<Page />)
    const chips = () => document.querySelectorAll('.rpt-recap .rpt-chip').length
    expect(screen.getAllByText(opening).length).toBeGreaterThan(0)

    await fill?.(user)
    await user.click(runButton())
    await waitFor(() => expect(screen.queryByText(opening)).not.toBeInTheDocument())
    await waitFor(() => expect(screen.queryByText('Building the report…')).not.toBeInTheDocument())
    const before = preview.mock.calls.length

    await reset(user)
    expect(screen.getAllByText(opening).length).toBeGreaterThan(0)
    expect(chips()).toBe(0)
    expect(screen.queryByRole('button', { name: 'Export Excel' })).not.toBeInTheDocument()
    expect(preview.mock.calls.length).toBe(before)

    // The same filters load a fresh report.
    await fill?.(user)
    await user.click(runButton())
    await waitFor(() => expect(preview.mock.calls.length).toBeGreaterThan(before))
    expect(screen.queryByText(opening)).not.toBeInTheDocument()
  })
})

describe('Reset, report by report', () => {
  const learner = (studentName: string) => ({
    totalCount: 1,
    items: [{ studentGuid: studentName, studentName, learningModeLabel: 'Online' }],
  })
  const qp = (courseUnitName: string) => ({
    totalCount: 1,
    rows: { totalCount: 1, items: [{ courseUnitGuid: courseUnitName, unitCode: courseUnitName, courseUnitName, lecturer: 'Dr. Alice' }] },
    items: [{ courseUnitGuid: courseUnitName, unitCode: courseUnitName, courseUnitName, lecturer: 'Dr. Alice' }],
  })

  it.each([
    { name: 'Learning Mode', Page: LearningMode, make: learner, fill: undefined },
    { name: 'Pending QP', Page: PendingQp, make: qp, fill: pick('Category', 'Coursework') },
  ])('$name: the cleared rows don’t come back while the next report loads', async ({ Page, make, fill }) => {
    preview.mockResolvedValueOnce(make('OLD1'))
    const { user } = renderUi(<Page />)
    await fill?.(user)
    await user.click(runButton())
    expect((await screen.findAllByText('OLD1')).length).toBeGreaterThan(0)

    await reset(user)
    expect(screen.queryByText('OLD1')).not.toBeInTheDocument()

    let answer!: (v: unknown) => void
    preview.mockReturnValueOnce(new Promise(r => { answer = r }))
    await fill?.(user)
    await user.click(runButton())
    expect(await screen.findByText('Building the report…')).toBeInTheDocument()
    expect(screen.queryByText('OLD1')).not.toBeInTheDocument()

    answer(make('NEW1'))
    expect((await screen.findAllByText('NEW1')).length).toBeGreaterThan(0)
  })

  it('Discount: a column heading filter is dropped too', async () => {
    preview.mockResolvedValue({
      summary: null,
      rows: { totalCount: 1, pageNumber: 1, pageSize: 15, items: [{ studentName: 'Amina Nakato', programCode: 'BSCS', discountAmount: 1, status: { value: 1, name: 'Applied' } }] },
    })
    const { user } = renderUi(<Discount />)
    await user.click(runButton())
    const heading = (await screen.findAllByRole('columnheader')).find(h => h.textContent?.includes('Source')) as HTMLElement
    await user.click(heading.querySelector('.th-fi') as Element)
    await user.click(await within(document.querySelector('.col-filter-drop') as HTMLElement).findByText('Direct payment'))
    await user.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(preview.mock.calls.at(-1)?.[0]).toMatchObject({ sources: [1] }))

    await reset(user)
    await user.click(runButton())
    await waitFor(() => expect(screen.getByText('Amina Nakato')).toBeInTheDocument())
    expect(preview.mock.calls.at(-1)?.[0].sources).toBeUndefined()
  })

  it('Pending QP: the filters go back to their defaults', async () => {
    preview.mockResolvedValue(EMPTY)
    const { user } = renderUi(<PendingQp />)
    const opened = ['Category', 'Campus', 'Term'].map(shownIn)
    await pickOptionFor(user, 'Category', 'Coursework')
    await pickOptionFor(user, 'Campus', 'Main Campus')
    await user.click(runButton())
    await waitFor(() => expect(screen.getByText('No pending course units for these filters')).toBeInTheDocument())
    await reset(user)
    expect(['Category', 'Campus', 'Term'].map(shownIn)).toEqual(opened)
  })
})
