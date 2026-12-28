// Send Communication views with their real data hooks over a fake server:
// docs/student-unit-tests/6-communications/SEND_COMMUNICATION_UNIT_TESTS.md
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { fieldOf, pickOptionFor, renderUi } from '../../helpers/ui'

const api = vi.hoisted(() => ({ getBulkEmails: vi.fn(), getBulkEmail: vi.fn(), getBulkEmailRecipients: vi.fn(), sendBulkEmail: vi.fn(), searchBulkEmailStudents: vi.fn() }))
const lookups = vi.hoisted(() => ({ schools: {} as object, programs: {} as object, semesters: {} as object, batches: {} as object }))
vi.mock('@/lib/api/student/bulkEmail', async o => ({ ...(await o<object>()), ...api }))
vi.mock('@/hooks/academic/useIntakes', () => {
  const data = { intakeCode: 20261, description: 'Spring 2026' }
  return { useCurrentAcademicIntake: () => ({ data }) }
})
vi.mock('@/hooks/config/useFaculties', () => ({ useFacultyDropdown: () => lookups.schools }))
vi.mock('@/hooks/academic/useProgramMaster', () => ({ useProgramDropdown: () => lookups.programs }))
vi.mock('@/hooks/academic/useSemesters', () => ({ useSemestersForProgram: () => lookups.semesters }))
vi.mock('@/hooks/academic/useBatches', () => ({ useBatchDropdown: () => lookups.batches }))
vi.mock('@/components/InfiniteSearchSelect', () => ({
  InfiniteSearchSelect: ({ allLabel, value, onChange }: { allLabel?: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={allLabel} value={value} onChange={e => onChange(e.target.value)} />
  ),
}))
vi.mock('@/components/RichTextEditor', async o => ({
  ...(await o<object>()),
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <textarea aria-label="message" value={value} onChange={e => onChange(e.target.value)} />,
}))

import { Compose } from '@/app/student/communications/_components/Compose'
import { MailDetail } from '@/app/student/communications/_components/MailDetail'
import { EMPTY_LIST_FILTERS, MailList, type ListFilters } from '@/app/student/communications/_components/MailList'
import { JOB_STATUS_DISPLAY, formatStamp, formatWhen } from '@/app/student/communications/_components/shared'

const JOB = {
  jobGuid: 'j1', subject: 'Fees', status: 'Completed', totalRecipients: 10, sentCount: 8, failedCount: 1, suppressedCount: 1, pendingCount: 0,
  hasAttachment: false, attachmentFileName: null as string | null, bodyHtml: '<p>Hi</p>', lastError: null as string | null,
  createdDate: '2026-09-28T08:00:00Z', startedDate: '2026-09-28T08:01:00Z', completedDate: '2026-09-28T08:05:00Z',
}
const page = (items: unknown[], totalCount = items.length) => ({ items, totalCount, pageNumber: 1, pageSize: 25 })
const students = (n: number, prefix = 's') => Array.from({ length: n }, (_, i) => ({
  studentGuid: `${prefix}${i}`, studentRegNo: `REG-${prefix}${i}`, studentName: `Name ${prefix}${i}`, emailId: `${prefix}${i}@example.test`,
  programCode: 'BIT', programName: 'IT', batchCode: 'B1', semName: 'S1',
}))
const settle = () => act(() => new Promise<void>(r => setTimeout(r, 20)))
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  window.history.replaceState(null, '')
  vi.resetAllMocks()
  for (const k of Object.keys(lookups) as (keyof typeof lookups)[]) lookups[k] = { data: [], isFetching: false }
  api.getBulkEmails.mockResolvedValue(page([JOB]))
  api.getBulkEmail.mockResolvedValue(JOB)
  api.getBulkEmailRecipients.mockResolvedValue(page([]))
})
afterEach(() => vi.useRealTimers())

describe('dates and status names', () => {
  it('formats full and short dates, and names every status', () => {
    const d = new Date(2026, 8, 28, 11, 6)
    expect(formatStamp(d.toISOString())).toBe('28 Sep 2026, 11:06')
    expect(formatWhen(d.toISOString(), new Date(2026, 8, 28, 20, 0))).toBe('11:06')
    expect(formatWhen(d.toISOString(), new Date(2026, 11, 1))).toBe('Sep 28')
    expect(formatWhen(d.toISOString(), new Date(2027, 0, 1))).toBe('28/09/26')
    expect(formatWhen(null, null)).toBe('—')
    expect(Object.values(JOB_STATUS_DISPLAY).map(s => s.label)).toEqual(['Queued', 'Preparing', 'Sending', 'Completed', 'Partially failed', 'Failed'])
  })
})

describe('MailList', () => {
  const show = (filters: Partial<ListFilters> = {}) => {
    const onFiltersChange = vi.fn()
    return { onFiltersChange, ...renderUi(<MailList filters={{ ...EMPTY_LIST_FILTERS, ...filters }} onFiltersChange={onFiltersChange} onOpen={vi.fn()} onCompose={vi.fn()} canCompose={false} />) }
  }

  it('asks for 20 a page with whole-day dates, and shows the position', async () => {
    api.getBulkEmails.mockResolvedValue(page([JOB], 45))
    const { user, onFiltersChange } = show({ from: '2026-09-01', to: '2026-09-30', status: 'Failed' })
    expect(await screen.findByText('1–20 of 45')).toBeInTheDocument()
    expect(api.getBulkEmails).toHaveBeenCalledWith({
      page: 1, size: 20, status: 'Failed', search: '',
      from: new Date(2026, 8, 1).toISOString(), to: new Date(2026, 8, 30, 23, 59, 59, 999).toISOString(),
    })
    expect(screen.getByTitle('Newer')).toBeDisabled()
    await user.click(screen.getByTitle('Older'))
    expect(onFiltersChange).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, status: 'Failed' }))
  })

  it('cannot go past the last page', async () => {
    api.getBulkEmails.mockResolvedValue(page([JOB], 45))
    show({ page: 3 })
    expect(await screen.findByText('41–45 of 45')).toBeInTheDocument()
    expect(screen.getByTitle('Older')).toBeDisabled()
  })

  it('searches once typing stops, from page 1, and removes a filter by its chip', async () => {
    const { user, onFiltersChange } = show({ page: 2, from: '2026-09-01' })
    await user.type(screen.getByPlaceholderText('Search by subject'), 'fee')
    expect(onFiltersChange).not.toHaveBeenCalled()
    await waitFor(() => expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ search: 'fee', page: 1 })))
    expect(onFiltersChange).toHaveBeenCalledTimes(1)
    await user.click(within(screen.getByText(/^Created:/)).getByTitle('Remove filter'))
    expect(onFiltersChange).toHaveBeenLastCalledWith(expect.objectContaining({ from: '', to: '', page: 1 }))
  })

  it('shows rows: no subject, attachment, being prepared, suppressed', async () => {
    api.getBulkEmails.mockResolvedValue(page([
      { ...JOB, subject: '', hasAttachment: true },
      { ...JOB, jobGuid: 'j2', subject: 'New', status: 'Resolving', totalRecipients: 0, sentCount: 0, failedCount: 0, suppressedCount: 0 },
    ]))
    show()
    const row = (await screen.findByText('(no subject)')).closest('.cm-row') as HTMLElement
    expect(within(row).getByTitle('Has an attachment')).toBeInTheDocument()
    expect(within(row).getByText('10 / 10')).toBeInTheDocument()
    expect(within(row).getByTitle('Suppressed')).toHaveTextContent('1')
    const preparing = screen.getByText('New').closest('.cm-row') as HTMLElement
    expect(within(preparing).getByText('—')).toBeInTheDocument()
    expect(preparing.querySelector('.cm-bar-indet')).not.toBeNull()
  })

  it('has no Compose for those not allowed, and says when no email matches', async () => {
    api.getBulkEmails.mockResolvedValue(page([]))
    const first = show()
    expect(await screen.findByText('No bulk emails have been sent yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Compose/ })).not.toBeInTheDocument()
    first.unmount()
    show({ status: 'Failed' })
    expect(await screen.findByText('No bulk emails match these filters')).toBeInTheDocument()
  })

  it.each([[new AuthError('forbidden', 'No permission.'), 'No permission.'], [new AuthError('unknown'), 'Check your connection and try again.']])('says why loading failed (%s)', async (err, text) => {
    api.getBulkEmails.mockRejectedValue(err)
    show()
    expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('says updates have stopped after one fails, sends nothing by itself, and Refresh starts them again', async () => {
    vi.useFakeTimers()
    api.getBulkEmails.mockResolvedValue(page([{ ...JOB, status: 'Processing' }])).mockResolvedValueOnce(page([{ ...JOB, status: 'Processing' }])).mockRejectedValueOnce(new AuthError('unknown'))
    show()
    await advance(5100)
    expect(screen.getByText(/Updates have stopped/)).toBeInTheDocument()
    expect(screen.getByText('Fees')).toBeInTheDocument()
    await advance(60_000)
    expect(api.getBulkEmails).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await advance(50)
    expect(screen.queryByText(/Updates have stopped/)).not.toBeInTheDocument()
    await advance(5100)
    expect(api.getBulkEmails).toHaveBeenCalledTimes(4)
  })
})

describe('MailDetail', () => {
  const show = () => renderUi(<MailDetail jobGuid="j1" onBack={vi.fn()} />)

  it('shows the message sealed off, the file name without a false note, and the reason preparing failed', async () => {
    api.getBulkEmail.mockResolvedValue({ ...JOB, status: 'Failed', attachmentFileName: 'fees.pdf', lastError: 'Students service unreachable.' })
    show()
    expect(await screen.findByText('fees.pdf')).toBeInTheDocument()
    expect(screen.queryByText(/not yet included/)).not.toBeInTheDocument()
    expect(screen.getByText(/Students service unreachable\./)).toBeInTheDocument()
    expect(screen.getByText('100% processed')).toBeInTheDocument()
    const frame = screen.getByTitle('Email body preview')
    expect(frame).toHaveAttribute('sandbox', '')
    expect(frame.getAttribute('srcdoc')).toContain('<p>Hi</p>')
  })

  it('shows "—" for the counts and the end time while the list is prepared', async () => {
    api.getBulkEmail.mockResolvedValue({ ...JOB, status: 'Resolving', totalRecipients: 0, sentCount: 0, failedCount: 0, suppressedCount: 0 })
    show()
    expect(await screen.findByText('Preparing the recipient list…')).toBeInTheDocument()
    expect(screen.getByText('Recipients', { selector: '.cm-stat' })).toHaveTextContent('—')
    expect(screen.getByText('Pending', { selector: '.cm-stat' })).toHaveTextContent('—')
    expect(screen.getByText('Completed', { selector: 'strong' }).parentElement).toHaveTextContent('Completed —')
    expect(await screen.findByText('Recipients appear once the list is prepared')).toBeInTheDocument()
  })

  it('says why the email or its recipients did not load; Retry loads the email', async () => {
    api.getBulkEmail.mockRejectedValueOnce(new AuthError('forbidden', 'No permission.'))
    api.getBulkEmailRecipients.mockRejectedValue(new AuthError('unknown', 'Recipients are busy.'))
    const { user } = show()
    expect(await screen.findByText('No permission.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('Fees')).toBeInTheDocument()
    expect(screen.getByText('Recipients are busy.')).toBeInTheDocument()
  })

  it('filters and searches recipients from page 1, 50 at a time', async () => {
    const row = { recipientGuid: 'r', toEmail: 'a@example.test', status: 'Sending', attempts: 1, lastError: null, processedDate: null }
    api.getBulkEmailRecipients.mockResolvedValue(page([row], 120))
    const { user } = show()
    const cells = (await screen.findByText('a@example.test')).closest('tr')!.querySelectorAll('td')
    expect([cells[2].textContent, cells[4].textContent]).toEqual(['1', '—'])
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await waitFor(() => expect(api.getBulkEmailRecipients).toHaveBeenLastCalledWith('j1', { page: 2, size: 50, status: null, search: '' }))
    await user.click(screen.getByRole('button', { name: 'Failed' }))
    await waitFor(() => expect(api.getBulkEmailRecipients).toHaveBeenLastCalledWith('j1', { page: 1, size: 50, status: 'Failed', search: '' }))
    api.getBulkEmailRecipients.mockResolvedValue(page([]))
    await user.type(screen.getByPlaceholderText('Search email address'), 'zz')
    await waitFor(() => expect(api.getBulkEmailRecipients).toHaveBeenLastCalledWith('j1', { page: 1, size: 50, status: 'Failed', search: 'zz' }))
    expect(await screen.findByText('No recipients match')).toBeInTheDocument()
  })

  it.each(['the email', 'its recipients'])('stops updating %s after a failure and offers Refresh', async which => {
    vi.useFakeTimers()
    const failing = which === 'the email' ? api.getBulkEmail : api.getBulkEmailRecipients
    api.getBulkEmail.mockResolvedValue({ ...JOB, status: 'Processing', sentCount: 3 })
    show()
    await advance(50)
    expect(screen.getByText('Live')).toBeInTheDocument()
    failing.mockRejectedValueOnce(new AuthError('unknown'))
    await advance(5100)
    expect(screen.getByText(/Updates have stopped/)).toBeInTheDocument()
    expect(screen.getByText('Fees')).toBeInTheDocument()
    if (which === 'the email') expect(screen.queryByText('Live')).not.toBeInTheDocument()
    const calls = failing.mock.calls.length
    await advance(30_000)
    expect(failing).toHaveBeenCalledTimes(calls)
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await advance(50)
    expect(failing).toHaveBeenCalledTimes(calls + 1)
    expect(screen.queryByText(/Updates have stopped/)).not.toBeInTheDocument()
  })

  it('loads the recipients once more when sending finishes, then stops', async () => {
    vi.useFakeTimers()
    api.getBulkEmail.mockResolvedValue({ ...JOB, status: 'Completed' }).mockResolvedValueOnce({ ...JOB, status: 'Processing' })
    show()
    await advance(4900)
    const before = api.getBulkEmailRecipients.mock.calls.length
    await advance(300)
    expect(api.getBulkEmailRecipients.mock.calls.length).toBeGreaterThan(before)
    const [jobs, recipients] = [api.getBulkEmail.mock.calls.length, api.getBulkEmailRecipients.mock.calls.length]
    await advance(30_000)
    expect(api.getBulkEmail).toHaveBeenCalledTimes(jobs)
    expect(api.getBulkEmailRecipients).toHaveBeenCalledTimes(recipients)
  })
})

describe('Compose', () => {
  type User = ReturnType<typeof renderUi>['user']
  const onSent = vi.fn()
  const onCancel = vi.fn()
  const show = (allowSend = true) => renderUi(<Compose onCancel={onCancel} onSent={onSent} showToast={vi.fn()} allowSend={allowSend} />)
  const apply = async (user: User, count: string) => {
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await screen.findByText(`${count} students match`)
  }
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>('.cm-stu-row input')]
  const sendButton = () => screen.getByRole('button', { name: /^Send to/ })
  const write = (subject = ' Fees due ', body = '<p>Pay</p>') => {
    fireEvent.change(screen.getByPlaceholderText(/Reminder/), { target: { value: subject } })
    fireEvent.change(screen.getByLabelText('message'), { target: { value: body } })
  }
  const attach = (file: File) => fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } })
  const pdf = () => new File(['x'], 'fees.pdf', { type: 'application/pdf' })
  // The students list answers per page; "Select all" asks 200 at a time.
  const serve = (all: ReturnType<typeof students>) => api.searchBulkEmailStudents.mockImplementation(async ({ pageNumber, pageSize }: { pageNumber: number; pageSize: number }) =>
    page(all.slice((pageNumber - 1) * pageSize, pageNumber * pageSize), all.length))

  describe('filters', () => {
    it('starts on the current intake with nothing loaded; Apply sends only the filters set', async () => {
      serve(students(1))
      const { user } = show()
      expect(screen.getByLabelText('All intakes')).toHaveValue('20261')
      expect(api.searchBulkEmailStudents).not.toHaveBeenCalled()
      await pickOptionFor(user, 'Gender', 'Male')
      await pickOptionFor(user, 'Refugee', 'Non-refugees')
      await user.type(screen.getAllByPlaceholderText('Partial match')[1], '  Kato ')
      await apply(user, '1')
      expect(api.searchBulkEmailStudents).toHaveBeenCalledWith({
        campusGuid: null, schoolGuid: null, programGuid: null, semesterGuid: null, batchGuid: null, intakeCode: 20261, sponsorCategoryGuid: null,
        countryGuid: null, gender: 0, refugee: false, studentRegNo: null, studentName: 'Kato', pageNumber: 1, pageSize: 25,
      })
      await user.click(screen.getByRole('button', { name: 'Reset' }))
      expect(screen.getByLabelText('All intakes')).toHaveValue('20261')
      expect(screen.getAllByPlaceholderText('Partial match')[1]).toHaveValue('')
      expect(screen.getByText('Select at least one filter')).toBeInTheDocument()
    })

    it('needs a filter', async () => {
      const { user } = show()
      fireEvent.change(screen.getByLabelText('All intakes'), { target: { value: '' } })
      expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()
      const reg = screen.getAllByPlaceholderText('Partial match')[0]
      expect(reg).toHaveAttribute('maxlength', '50')
      await user.type(reg, '{Enter}')
      expect(screen.getByText('Select at least one filter.')).toBeInTheDocument()
      expect(api.searchBulkEmailStudents).not.toHaveBeenCalled()
    })

    it('clears what depends on a changed filter, and unlocks Semester then Batch', async () => {
      lookups.semesters = { data: [{ semesterGuid: 'sem1', semName: 'Sem 1' }] }
      lookups.batches = { data: [{ batchGuid: 'b1', batchCode: 'B1' }] }
      const { user } = show()
      const button = (label: string) => within(fieldOf(label)).getAllByRole('button')[0]
      expect(button('Semester')).toBeDisabled()
      fireEvent.change(screen.getByLabelText('All programmes'), { target: { value: 'p1' } })
      expect(button('Batch')).toBeDisabled()
      await pickOptionFor(user, 'Semester', 'Sem 1')
      await pickOptionFor(user, 'Batch', 'B1')
      expect(fieldOf('Batch')).toHaveTextContent('B1')
      fireEvent.change(screen.getByLabelText('All campuses'), { target: { value: 'c1' } })
      expect(screen.getByLabelText('All programmes')).toHaveValue('')
      expect(button('Semester')).toBeDisabled()
      expect(fieldOf('Batch')).not.toHaveTextContent('B1')
    })

    it('says why a dropdown did not load', async () => {
      const failed = { isError: true, error: new AuthError('forbidden', 'No access.') }
      lookups.schools = { data: [{ facultyGuid: 'f1', facultyName: 'Computing' }] }
      lookups.programs = lookups.semesters = lookups.batches = failed
      const { user } = show()
      expect(screen.queryByText(/programmes: No access/)).not.toBeInTheDocument()
      await pickOptionFor(user, 'School', 'Computing')
      for (const what of ['programmes', 'semesters', 'batches']) expect(screen.getByText(`Couldn’t load ${what}: No access.`)).toBeInTheDocument()
    })
  })

  describe('picking students', () => {
    it('does not let the old students be picked while new filters load', async () => {
      serve(students(3, 'old'))
      const { user } = show()
      await apply(user, '3')
      await user.click(boxes()[0])
      let arrive: (v: unknown) => void = () => {}
      api.searchBulkEmailStudents.mockImplementationOnce(() => new Promise(r => { arrive = r }))
      await pickOptionFor(user, 'Gender', 'Female')
      await user.click(screen.getByRole('button', { name: 'Apply' }))
      expect(screen.getByText('Loading…')).toBeInTheDocument()
      expect(screen.getByLabelText('Select page')).toBeDisabled()
      expect(boxes().every(b => b.disabled)).toBe(true)
      await act(async () => arrive(page(students(2, 'new'))))
      await screen.findByText('2 students match')
      expect(boxes().every(b => !b.disabled)).toBe(true)
      expect(sendButton()).toHaveTextContent('Send to 1 Student')
    })

    it('Select page picks and unpicks only those with an email', async () => {
      const all = students(3)
      serve([all[0], { ...all[1], emailId: null as never }, all[2]])
      const { user } = show()
      await apply(user, '3')
      await user.click(screen.getByLabelText('Select page'))
      expect(sendButton()).toHaveTextContent('Send to 2 Students')
      await user.click(screen.getByLabelText('Select page'))
      expect(sendButton()).toHaveTextContent('Send to 0 Students')
    })

    it('Select all goes through every page', async () => {
      serve(students(450))
      const { user } = show()
      await apply(user, '450')
      await user.click(screen.getByLabelText('Select page'))
      await user.click(screen.getByRole('button', { name: 'Select all 450 matching' }))
      await waitFor(() => expect(sendButton()).toHaveTextContent('Send to 450 Students'))
      expect(api.searchBulkEmailStudents.mock.calls.filter(([f]) => f.pageSize === 200).map(([f]) => f.pageNumber)).toEqual([1, 2, 3])
    })

    async function startSelectAll(total = 60) {
      let finish: (v: unknown) => void = () => {}
      let refuse: (e: Error) => void = () => {}
      const all = students(total)
      api.searchBulkEmailStudents.mockImplementation(({ pageSize }: { pageSize: number }) => pageSize === 200
        ? new Promise((res, rej) => { finish = res; refuse = rej })
        : Promise.resolve(page(all.slice(0, 25), total)))
      const { user } = show()
      await apply(user, String(total))
      await user.click(screen.getByLabelText('Select page'))
      await user.click(screen.getByRole('button', { name: `Select all ${total} matching` }))
      expect(screen.getByText(/Selecting… 0/)).toBeInTheDocument()
      return { user, finish: () => act(async () => finish(page(all))), refuse: (e: Error) => act(async () => refuse(e)) }
    }

    it('a student unpicked while it runs stays unpicked; one picked again stays picked', async () => {
      const { user, finish } = await startSelectAll()
      await user.click(boxes()[0])
      await user.click(boxes()[1])
      await user.click(boxes()[1])
      await user.click(screen.getByRole('button', { name: 'View' }))
      await user.click(within(document.querySelector('.cm-selected-list') as HTMLElement).getAllByTitle('Remove')[0])
      await finish()
      await settle()
      expect(boxes()[0]).not.toBeChecked()
      expect(boxes()[1]).toBeChecked()
      expect(sendButton()).toHaveTextContent('Send to 58 Students')
    })

    it('Clear all while it runs leaves nobody picked', async () => {
      const { user, finish } = await startSelectAll()
      await user.click(screen.getByRole('button', { name: 'View' }))
      await user.click(screen.getByRole('button', { name: 'Clear all' }))
      expect(screen.getByText('No students selected')).toBeInTheDocument()
      await finish()
      await settle()
      expect(sendButton()).toHaveTextContent('Send to 0 Students')
    })

    it('Cancel, or a failure, keeps the students as they were', async () => {
      const a = await startSelectAll()
      await a.user.click(within(document.querySelector('.cm-select-all') as HTMLElement).getByRole('button', { name: 'Cancel' }))
      await a.finish()
      expect(sendButton()).toHaveTextContent('Send to 25 Students')
      await a.user.click(screen.getByRole('button', { name: 'Select all 60 matching' }))
      await a.refuse(new AuthError('unknown', 'Search timed out.'))
      expect(await screen.findByText('Search timed out.')).toBeInTheDocument()
      expect(sendButton()).toHaveTextContent('Send to 25 Students')
    })

    it('stops past 10,000', async () => {
      const first = students(25)
      api.searchBulkEmailStudents.mockImplementation(async ({ pageNumber, pageSize }: { pageNumber: number; pageSize: number }) =>
        page(pageSize === 200 ? students(200, `p${pageNumber}-`) : first, 20_000))
      const { user } = show()
      await apply(user, '20,000')
      await user.click(screen.getByLabelText('Select page'))
      await user.click(screen.getByRole('button', { name: 'Select all 20,000 matching' }))
      expect(await screen.findByText(/at most 10,000 students\. Narrow the filters/)).toBeInTheDocument()
      expect(sendButton()).toHaveTextContent('Send to 25 Students')
    })

    it('says when nobody matches, and why students did not load', async () => {
      serve([])
      const { user } = show()
      await apply(user, '0')
      expect(screen.getByText('No students match these filters.')).toBeInTheDocument()
      api.searchBulkEmailStudents.mockRejectedValue(new AuthError('forbidden', 'No permission.'))
      await pickOptionFor(user, 'Gender', 'Male')
      await user.click(screen.getByRole('button', { name: 'Apply' }))
      expect(await screen.findByText('No permission.')).toBeInTheDocument()
      serve(students(1))
      await user.click(screen.getByRole('button', { name: /Retry/ }))
      expect(await screen.findByText('1 students match')).toBeInTheDocument()
    })
  })

  describe('the message and sending', () => {
    async function ready(count = 1, allowSend = true) {
      serve(students(count))
      const r = show(allowSend)
      await apply(r.user, String(count))
      await r.user.click(screen.getByLabelText('Select page'))
      return r
    }

    it('needs a student, a subject and a real message', async () => {
      await ready()
      expect(screen.getByPlaceholderText(/Reminder/)).toHaveAttribute('maxlength', '998')
      write('Fees', '<p>&nbsp;</p>')
      expect(sendButton()).toBeDisabled()
      write('  ', '<p>x</p>')
      expect(sendButton()).toBeDisabled()
      write()
      expect(sendButton()).toBeEnabled()
    })

    it('refuses a file over 8 MB, and no longer says files are left out', async () => {
      const { user } = await ready()
      expect(screen.getByText('PDF, JPEG, PNG or DOCX, up to 8 MB.')).toBeInTheDocument()
      const big = pdf()
      Object.defineProperty(big, 'size', { value: 8 * 1024 * 1024 + 1 })
      attach(big)
      expect(screen.getByText('The attachment must be 8 MB or smaller.')).toBeInTheDocument()
      attach(pdf())
      write()
      await user.click(sendButton())
      expect(document.querySelector('.perm-delete-card')).toHaveTextContent('The attachment fees.pdf is sent with every email.')
    })

    it.each([[500, true], [501, false]])('with a file, %i students can be sent to: %s', async (count, allowed) => {
      serve(students(count))
      const { user } = show()
      await apply(user, String(count))
      await user.click(screen.getByLabelText('Select page'))
      await user.click(screen.getByRole('button', { name: `Select all ${count} matching` }))
      await waitFor(() => expect(sendButton()).toHaveTextContent(`Send to ${count} Students`))
      write()
      attach(pdf())
      const limit = () => screen.queryByText(/An email with an attachment can go to at most 500 students/)
      expect((sendButton() as HTMLButtonElement).disabled).toBe(!allowed)
      expect(!!limit()).toBe(!allowed)
      if (allowed) return
      await user.click(boxes()[0])
      expect(sendButton()).toBeEnabled()
      await user.click(boxes()[0])
      expect(sendButton()).toBeDisabled()
      await user.click(screen.getByTitle('Remove attachment'))
      expect(sendButton()).toBeEnabled()
      expect(limit()).toBeNull()
    })

    it('asks first; Cancel sends nothing; confirming sends once', async () => {
      let done: (v: unknown) => void = () => {}
      api.sendBulkEmail.mockImplementation(() => new Promise(r => { done = r }))
      const { user } = await ready(2)
      write()
      await user.click(sendButton())
      const card = document.querySelector('.perm-delete-card') as HTMLElement
      expect(card).toHaveTextContent('Send "Fees due" to 2 students?')
      expect(card).toHaveTextContent('This cannot be cancelled once started.')
      await user.click(within(card).getByRole('button', { name: 'Cancel' }))
      expect(api.sendBulkEmail).not.toHaveBeenCalled()
      await user.click(sendButton())
      await user.click(screen.getByRole('button', { name: 'Send' }))
      expect(await screen.findByRole('button', { name: 'Sending…' })).toBeDisabled()
      expect(api.sendBulkEmail).toHaveBeenCalledTimes(1)
      expect(api.sendBulkEmail).toHaveBeenCalledWith({ subject: 'Fees due', body: '<p>Pay</p>', studentGuids: ['s0', 's1'], file: null })
      await act(async () => done({ jobGuid: 'j', selectedRecipients: 2 }))
      await waitFor(() => expect(onSent).toHaveBeenCalledWith(2))
    })

    it.each([
      [new AuthError('validation_error', 'Subject is required.'), 'Subject is required.'],
      [new AuthError('unknown'), 'Could not queue the email.'],
      [new AuthError('bad_request', 'x'), 'Your session has expired. Please log in again.'],
      [new AuthError('unauthorized', 'x'), 'Your session has expired. Please log in again.'],
    ])('refused (%s): shows the reason and keeps everything', async (err, text) => {
      api.sendBulkEmail.mockRejectedValue(err)
      const { user } = await ready()
      write()
      attach(pdf())
      await user.click(sendButton())
      await user.click(screen.getByRole('button', { name: 'Send' }))
      expect(await screen.findByText(text)).toBeInTheDocument()
      expect(screen.getByPlaceholderText(/Reminder/)).toHaveValue(' Fees due ')
      expect(screen.getByLabelText('message')).toHaveValue('<p>Pay</p>')
      expect(screen.getByText('fees.pdf')).toBeInTheDocument()
      expect(sendButton()).toHaveTextContent('Send to 1 Student')
    })

    it('has no Send without the send permission', async () => {
      await ready(1, false)
      expect(screen.queryByRole('button', { name: /^Send to/ })).not.toBeInTheDocument()
    })

    it('goes back straight away when nothing was entered', async () => {
      const { user } = show()
      await user.click(screen.getByTitle('Back to list'))
      await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
  })
})
