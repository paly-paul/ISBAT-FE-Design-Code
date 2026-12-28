// Student Communications Panels: shared, MailList, MailDetail, Compose.
import { act, fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const listQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const recipientsQuery: Record<string, unknown> = {}
const searchQuery: Record<string, unknown> = {}
const sendMut = fakeMutation<unknown, { jobGuid: string; selectedRecipients: number }>()
const refreshRecipientsMock = vi.fn()
const searchAllPagesMock = vi.fn()
const lastSearchArgs: Array<[Record<string, unknown>, boolean]> = []
const lastListArgs: Array<Record<string, unknown>> = []

vi.mock('@/hooks/student/useBulkEmail', async o => {
  const real = await o<typeof import('@/hooks/student/useBulkEmail')>()
  return {
    ...real,
    useBulkEmails: (params: Record<string, unknown>) => {
      lastListArgs.push(params)
      return listQuery
    },
    useBulkEmail: () => detailQuery,
    useBulkEmailRecipients: () => recipientsQuery,
    useRefreshBulkEmailRecipients: () => refreshRecipientsMock,
    useBulkEmailStudentSearch: (q: Record<string, unknown>, enabled: boolean) => {
      lastSearchArgs.push([q, enabled])
      return searchQuery
    },
    useSendBulkEmail: () => sendMut,
    searchBulkEmailStudents: (...args: unknown[]) => searchAllPagesMock(...args),
  }
})
vi.mock('@/hooks/academic/useIntakes', () => ({
  useCurrentAcademicIntake: () => ({ data: { intakeCode: 20271, description: 'Spring 2027' } }),
}))
vi.mock('@/hooks/config/useFaculties', () => ({
  useFacultyDropdown: () => ({ data: [], isFetching: false }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [], isFetching: false }),
}))
vi.mock('@/hooks/academic/useSemesters', () => ({
  useSemestersForProgram: () => ({ data: [], isFetching: false }),
}))
vi.mock('@/hooks/academic/useBatches', () => ({
  useBatchDropdown: () => ({ data: [], isFetching: false }),
}))
vi.mock('@/components/InfiniteSearchSelect', () => ({
  InfiniteSearchSelect: ({ allLabel, value, onChange }: { allLabel?: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={allLabel ?? 'infinite-select'} value={value} onChange={e => onChange(e.target.value)} />
  ),
}))
vi.mock('@/components/RichTextEditor', async o => {
  const real = await o<typeof import('@/components/RichTextEditor')>()
  return {
    ...real,
    RichTextEditor: ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
      <textarea aria-label="bulk-email-body" placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
    ),
  }
})

import { MailList, EMPTY_LIST_FILTERS } from '@/app/student/communications/_components/MailList'
import { MailDetail } from '@/app/student/communications/_components/MailDetail'
import { Compose } from '@/app/student/communications/_components/Compose'
import { formatStamp, formatWhen, jobProgress, parseUtc } from '@/app/student/communications/_components/shared'

beforeEach(() => {
  vi.clearAllMocks()
  lastListArgs.length = 0
  lastSearchArgs.length = 0
  sendMut.succeedWith({ jobGuid: 'j-new', selectedRecipients: 2 })
  Object.assign(listQuery, {
    data: { items: [], totalCount: 0 },
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  })
  Object.assign(detailQuery, {
    data: undefined,
    isLoading: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  })
  Object.assign(recipientsQuery, {
    data: { items: [], totalCount: 0 },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  })
  Object.assign(searchQuery, {
    data: { items: [], totalCount: 0 },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  })
})

describe('communications shared helpers', () => {
  it('computes job progress and parses UTC timestamps consistently', () => {
    expect(jobProgress({ sentCount: 6, failedCount: 1, suppressedCount: 3, totalRecipients: 20 })).toEqual({ done: 10, total: 20, percent: 50 })
    expect(jobProgress({ sentCount: 0, failedCount: 0, suppressedCount: 0, totalRecipients: 0 })).toEqual({ done: 0, total: 0, percent: 0 })
    expect(parseUtc('2026-09-28T11:16:00')?.toISOString()).toBe('2026-09-28T11:16:00.000Z')
    expect(formatStamp('invalid')).toBe('—')
    const now = new Date()
    expect(formatWhen(now.toISOString(), now)).toMatch(/^\d{2}:\d{2}$/)
    expect(formatWhen('2020-01-15T10:00:00Z', new Date('2026-05-01T10:00:00Z'))).toMatch(/^\d{2}\/\d{2}\/20$/)
  })
})

describe('MailList', () => {
  it('renders empty state with Compose trigger, error retry, and rows with conditional Suppressed counter', async () => {
    const onOpen = vi.fn()
    const onCompose = vi.fn()
    const onFiltersChange = vi.fn()

    listQuery.isError = true
    listQuery.data = undefined
    const { user, rerender } = renderUi(
      <MailList filters={EMPTY_LIST_FILTERS} onFiltersChange={onFiltersChange} onOpen={onOpen} onCompose={onCompose} canCompose />,
    )
    await user.click(screen.getByRole('button', { name: /Retry/ }))
    expect(listQuery.refetch).toHaveBeenCalledTimes(1)

    listQuery.isError = false
    listQuery.data = { items: [], totalCount: 0 }
    rerender(<MailList filters={EMPTY_LIST_FILTERS} onFiltersChange={onFiltersChange} onOpen={onOpen} onCompose={onCompose} canCompose />)
    expect(screen.getByText('No bulk emails have been sent yet.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Compose/ }))
    expect(onCompose).toHaveBeenCalledTimes(1)

    listQuery.data = {
      totalCount: 1,
      items: [{
        jobGuid: 'j1',
        subject: 'Tuition Reminder',
        status: 'Completed',
        hasAttachment: true,
        sentCount: 8,
        failedCount: 2,
        suppressedCount: 0,
        totalRecipients: 10,
        createdDate: '2026-10-01T08:00:00Z',
      }],
    }
    rerender(<MailList filters={{ ...EMPTY_LIST_FILTERS, status: 'Completed' }} onFiltersChange={onFiltersChange} onOpen={onOpen} onCompose={onCompose} canCompose />)
    expect(screen.getByText('Status: Completed')).toBeInTheDocument()
    expect(screen.queryByTitle('Suppressed')).not.toBeInTheDocument()

    await user.click(screen.getByText('Tuition Reminder'))
    expect(onOpen).toHaveBeenCalledWith('j1')

    await user.click(screen.getByTitle('Remove filter'))
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ status: '', page: 1 }))
  })
})

describe('MailDetail', () => {
  it('handles 404 not-found, retryable error, zero-email warning, and transition from Processing to Completed refreshing recipients', async () => {
    detailQuery.error = { code: 'not_found' }
    const onBack = vi.fn()
    const { user, rerender } = renderUi(<MailDetail jobGuid="j1" onBack={onBack} />)
    expect(screen.getByText('This bulk email was not found.')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: /Back to list/ })[1])
    expect(onBack).toHaveBeenCalledTimes(1)

    detailQuery.error = null
    detailQuery.data = {
      jobGuid: 'j1',
      subject: 'Semester Start',
      status: 'Processing',
      createdDate: '2026-10-01T08:00:00Z',
      startedDate: '2026-10-01T08:01:00Z',
      completedDate: null,
      lastError: null,
      attachmentFileName: 'calendar.pdf',
      bodyHtml: '<p>Welcome</p>',
      totalRecipients: 0,
      sentCount: 0,
      failedCount: 0,
      suppressedCount: 0,
      pendingCount: 0,
    }
    recipientsQuery.data = {
      totalCount: 1,
      items: [{ recipientGuid: 'r1', toEmail: 'stu@isbat.ac.ug', status: 'Queued', attempts: 2, lastError: 'SMTP busy', processedDate: null }],
    }
    rerender(<MailDetail jobGuid="j1" onBack={onBack} />)
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(screen.getByText('2 / 5')).toBeInTheDocument()
    expect(screen.getByText('Retrying: SMTP busy')).toBeInTheDocument()
    expect(screen.getByText('calendar.pdf')).toBeInTheDocument()

    detailQuery.data = { ...(detailQuery.data as Record<string, unknown>), status: 'Completed' }
    rerender(<MailDetail jobGuid="j1" onBack={onBack} />)
    expect(refreshRecipientsMock).toHaveBeenCalledWith('j1')
    expect(screen.getByText(/None of the selected students had an email address on file/)).toBeInTheDocument()
  })
})

describe('Compose', () => {
  it('applies student filters, blocks no-email rows, validates attachments, selects across pages, and queues email after confirm', async () => {
    const showToast = vi.fn()
    const onSent = vi.fn()
    const onCancel = vi.fn()
    searchQuery.data = {
      totalCount: 2,
      items: [
        { studentGuid: 's1', studentRegNo: 'REG1', studentName: 'Kato', emailId: 'kato@x.com', programCode: 'BCS', batchCode: 'B1', semName: 'S1' },
        { studentGuid: 's2', studentRegNo: 'REG2', studentName: 'NoMail', emailId: null, programCode: 'BCS', batchCode: 'B1', semName: 'S1' },
      ],
    }

    const { user, container } = renderUi(
      <Compose onCancel={onCancel} onSent={onSent} showToast={showToast} allowSend />,
    )
    expect(screen.getByText('Select at least one filter')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(lastSearchArgs.at(-1)?.[1]).toBe(true)

    const checkboxes = container.querySelectorAll('.cm-stu-row input[type="checkbox"]')
    expect(checkboxes[0]).toBeEnabled()
    expect(checkboxes[1]).toBeDisabled()
    expect(screen.getByText(/No email/)).toBeInTheDocument()

    await user.click(screen.getByLabelText('Select page'))
    expect(screen.getByRole('button', { name: /Send to 1 Student/ })).toBeDisabled()

    await user.type(screen.getByPlaceholderText(/Reminder: Outstanding Fee Balance/), 'Fee Notice')
    fireEvent.change(screen.getByLabelText('bulk-email-body'), { target: { value: '<p>Please clear fees</p>' } })

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, { target: { files: [new File(['bad'], 'script.exe', { type: 'application/x-msdownload' })] } })
    expect(screen.getByText('Only PDF, JPEG, PNG or DOCX files can be attached.')).toBeInTheDocument()

    const pdf = new File(['ok'], 'schedule.pdf', { type: 'application/pdf' })
    fireEvent.change(fileInput, { target: { files: [pdf] } })
    expect(screen.getByText('schedule.pdf')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'View' }))
    expect(screen.getByText('Selected students (1)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Done' }))

    await user.click(screen.getByRole('button', { name: /Send to 1 Student/ }))
    expect(screen.getByText('Send "Fee Notice" to 1 student?')).toBeInTheDocument()

    const sendConfirmBtn = screen.getAllByRole('button', { name: /^Send$/ }).at(-1)!
    await act(async () => { await user.click(sendConfirmBtn) })
    expect(sendMut.mutate).toHaveBeenCalledWith(
      { subject: 'Fee Notice', body: '<p>Please clear fees</p>', studentGuids: ['s1'], file: pdf },
      expect.any(Object),
    )
    expect(onSent).toHaveBeenCalledWith(2)
  })

  it('asks confirmation before discarding dirty draft and resets cleanly', async () => {
    const onCancel = vi.fn()
    searchQuery.data = {
      totalCount: 1,
      items: [{ studentGuid: 's1', studentRegNo: 'R1', studentName: 'A', emailId: 'a@x.com' }],
    }
    const { user } = renderUi(<Compose onCancel={onCancel} onSent={vi.fn()} showToast={vi.fn()} allowSend />)
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await user.click(screen.getByLabelText('Select page'))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(onCancel).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard & close' }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    await pickOptionFor(user, 'Gender', 'Male')
  })
})
