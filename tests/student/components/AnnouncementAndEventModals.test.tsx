// Announcement & Event Modals:
// AnnouncementFormModal, AnnouncementViewModal, EventFormModal, EventViewModal.
import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const programsState: { data: Array<{ programGuid: string; programCode: string; programName: string }>; isLoading: boolean } = {
  data: [{ programGuid: 'p1', programCode: 'BCS', programName: 'BSc Computer Science' }],
  isLoading: false,
}
const announcementState: { data: Record<string, unknown> | undefined; isLoading: boolean; isError: boolean; error: unknown } = {
  data: undefined,
  isLoading: false,
  isError: false,
  error: null,
}
const eventState: { data: Record<string, unknown> | undefined; isLoading: boolean; isError: boolean; error: unknown } = {
  data: undefined,
  isLoading: false,
  isError: false,
  error: null,
}
const openDocSpy = vi.fn<(url: string) => Promise<void>>(async () => undefined)

vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => programsState,
}))
vi.mock('@/hooks/student/useAnnouncementManagement', () => ({
  useAnnouncement: () => announcementState,
}))
vi.mock('@/hooks/student/useEventManagement', () => ({
  useEvent: () => eventState,
}))
vi.mock('@/lib/documentViewer', () => ({
  openDocumentForViewing: (url: string) => openDocSpy(url),
  resolveDocumentPreview: vi.fn(async (url: string) => ({ kind: 'image', src: url, revoke: vi.fn() })),
  downloadDocument: vi.fn(),
}))
vi.mock('@/components/DatePicker', () => ({
  default: ({ value, onChange, hasError }: { value?: string; onChange: (v: string) => void; hasError?: boolean }) => (
    <input
      aria-label="mock-date-picker"
      data-has-error={String(Boolean(hasError))}
      value={value ?? ''}
      onChange={e => onChange(e.target.value)}
    />
  ),
}))
vi.mock('@/components/RichTextEditor', async o => {
  const real = await o<typeof import('@/components/RichTextEditor')>()
  return {
    ...real,
    RichTextEditor: ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
      <textarea
        aria-label="mock-rich-editor"
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    ),
  }
})

import { AnnouncementFormModal } from '@/components/modals/student/AnnouncementFormModal'
import { AnnouncementViewModal } from '@/components/modals/student/AnnouncementViewModal'
import { EventFormModal } from '@/components/modals/student/EventFormModal'
import { EventViewModal } from '@/components/modals/student/EventViewModal'

beforeEach(() => {
  vi.clearAllMocks()
  openDocSpy.mockResolvedValue(undefined)
  programsState.data = [{ programGuid: 'p1', programCode: 'BCS', programName: 'BSc Computer Science' }]
  announcementState.data = undefined
  announcementState.isLoading = false
  announcementState.isError = false
  announcementState.error = null
  eventState.data = undefined
  eventState.isLoading = false
  eventState.isError = false
  eventState.error = null
})

describe('AnnouncementFormModal', () => {
  it('validates required fields and attachment file extension before creating an announcement', async () => {
    const create = fakeMutation()
    const update = fakeMutation()
    const showToast = vi.fn()
    const onClose = vi.fn()
    const { user, container } = renderUi(
      <AnnouncementFormModal
        isOpen
        onClose={onClose}
        showToast={showToast}
        mode="new"
        announcementGuid={null}
        createAnnouncement={create}
        updateAnnouncement={update}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Add Announcement/ }))
    expect(screen.getByText('Subject is required')).toBeInTheDocument()
    expect(screen.getByText('Visible Upto is required')).toBeInTheDocument()
    expect(screen.getByText('Announcement is required')).toBeInTheDocument()
    expect(create.mutate).not.toHaveBeenCalled()

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, { target: { files: [new File(['bad'], 'noextension')] } })
    expect(showToast).toHaveBeenCalledWith('Attachment must have a file extension', 'error')

    const validFile = new File(['ok'], 'notice.pdf', { type: 'application/pdf' })
    fireEvent.change(fileInput, { target: { files: [validFile] } })
    expect(screen.getByText('notice.pdf')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText("e.g. Board Chairman's Message"), '  Exam Timetable  ')
    fireEvent.change(screen.getByLabelText('mock-date-picker'), { target: { value: '2026-12-31' } })
    await pickOptionFor(user, 'Programme', 'BCS — BSc Computer Science')
    fireEvent.change(screen.getByLabelText('mock-rich-editor'), { target: { value: '<p>Room 10</p>' } })

    await user.click(screen.getByRole('button', { name: /Add Announcement/ }))
    expect(create.mutate).toHaveBeenCalledWith(
      { subject: 'Exam Timetable', body: '<p>Room 10</p>', announceDate: '2026-12-31', programGuid: 'p1', attachment: validFile },
      expect.any(Object),
    )
    expect(screen.getByText('Announcement Added!')).toBeInTheDocument()
    expect(showToast).toHaveBeenCalledWith('Announcement added successfully', 'success')

    await user.click(screen.getByRole('button', { name: /Done|Close|OK/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows failure popup on API error and loads edit mode with read-only subject & existing attachment view', async () => {
    announcementState.data = {
      announcementGuid: 'a1',
      subject: 'Semester Break',
      isGlobal: true,
      programGuid: null,
      announceDate: '2026-11-30',
      announcementBody: '<p>Closed</p>',
      attachmentUrl: 'https://cdn.example.com/break.pdf',
    }
    const create = fakeMutation()
    const update = fakeMutation()
    update.failWith('Update rejected')
    const showToast = vi.fn()
    const { user } = renderUi(
      <AnnouncementFormModal
        isOpen
        onClose={vi.fn()}
        showToast={showToast}
        mode="edit"
        announcementGuid="a1"
        createAnnouncement={create}
        updateAnnouncement={update}
      />,
    )

    const subjectInput = screen.getByPlaceholderText("e.g. Board Chairman's Message") as HTMLInputElement
    expect(subjectInput).toHaveAttribute('readonly')
    expect(subjectInput.value).toBe('Semester Break')

    await user.click(screen.getByRole('button', { name: 'View' }))
    expect(openDocSpy).toHaveBeenCalledWith('https://cdn.example.com/break.pdf')

    await user.click(screen.getByRole('button', { name: /Update Announcement/ }))
    expect(update.mutate).toHaveBeenCalledWith(
      { guid: 'a1', input: { body: '<p>Closed</p>', announceDate: '2026-11-30', programGuid: null, attachment: null } },
      expect.any(Object),
    )
    expect(screen.getByText("Couldn't Update Announcement")).toBeInTheDocument()
    expect(screen.getByText('Update rejected')).toBeInTheDocument()
  })

  it('shows load failure when edit announcement fetch errors', () => {
    announcementState.isError = true
    announcementState.error = new AuthError('not_found', 'Not found on server')
    renderUi(
      <AnnouncementFormModal
        isOpen
        onClose={vi.fn()}
        showToast={vi.fn()}
        mode="edit"
        announcementGuid="a1"
        createAnnouncement={fakeMutation()}
        updateAnnouncement={fakeMutation()}
      />,
    )
    expect(screen.getByText("Couldn't Load Announcement")).toBeInTheDocument()
    expect(screen.getByText('Not found on server')).toBeInTheDocument()
  })
})

describe('AnnouncementViewModal', () => {
  it('renders visibility badge, attachment preview action, and onEdit callback', async () => {
    announcementState.data = {
      announcementGuid: 'a9',
      subject: 'Convocation',
      isGlobal: false,
      programName: 'MBA',
      announceDate: '2099-12-31T00:00:00Z',
      announcementBody: '<p>Welcome graduates</p>',
      attachmentUrl: 'https://cdn.example.com/invite.png',
    }
    const onEdit = vi.fn()
    const { user, rerender } = renderUi(
      <AnnouncementViewModal isOpen onClose={vi.fn()} showToast={vi.fn()} announcementGuid="a9" onEdit={onEdit} />,
    )
    expect(screen.getByText('Convocation')).toBeInTheDocument()
    expect(screen.getByText('MBA')).toBeInTheDocument()
    expect(screen.getByText('Visible to students')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /View attachment/ }))
    expect(screen.getByText(/Attachment — Convocation/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Edit/ }))
    expect(onEdit).toHaveBeenCalledWith('a9')

    announcementState.data = {
      announcementGuid: 'a10',
      subject: 'Old Notice',
      isGlobal: true,
      programName: null,
      announceDate: '2020-01-01T00:00:00Z',
      announcementBody: '',
      attachmentUrl: null,
    }
    rerender(<AnnouncementViewModal isOpen onClose={vi.fn()} showToast={vi.fn()} announcementGuid="a10" />)
    expect(screen.getByText('All Programmes')).toBeInTheDocument()
    expect(screen.getByText('No longer visible')).toBeInTheDocument()
    expect(screen.getByText('No message.')).toBeInTheDocument()
  })
})

describe('EventFormModal & EventViewModal', () => {
  it('validates and creates a new event with ISO midnight date payload', async () => {
    const create = fakeMutation()
    const update = fakeMutation()
    const showToast = vi.fn()
    const { user } = renderUi(
      <EventFormModal
        isOpen
        onClose={vi.fn()}
        showToast={showToast}
        mode="new"
        eventGuid={null}
        createEvent={create}
        updateEvent={update}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Add Event/ }))
    expect(screen.getByText('Topic is required')).toBeInTheDocument()
    expect(screen.getByText('Event Date is required')).toBeInTheDocument()
    expect(screen.getByText('Event is required')).toBeInTheDocument()

    await user.type(screen.getAllByPlaceholderText('e.g. Commencement of Term II Examinations')[0], 'Orientation Day')
    fireEvent.change(screen.getByLabelText('mock-date-picker'), { target: { value: '2026-08-15' } })
    await user.type(document.querySelector('textarea.ctrl') as HTMLTextAreaElement, 'Main Auditorium')

    await user.click(screen.getByRole('button', { name: /Add Event/ }))
    expect(create.mutate).toHaveBeenCalledWith(
      { subject: 'Orientation Day', eventBody: 'Main Auditorium', eventDate: '2026-08-15T00:00:00Z' },
      expect.any(Object),
    )
    expect(screen.getByText('Event Added!')).toBeInTheDocument()
  })

  it('prefills EventFormModal in edit mode and displays Upcoming/Past state in EventViewModal', async () => {
    eventState.data = {
      eventGuid: 'e1',
      subject: 'Graduation',
      eventDate: '2099-05-01T00:00:00Z',
      eventBody: 'Details here',
    }
    const update = fakeMutation()
    const { user } = renderUi(
      <EventFormModal
        isOpen
        onClose={vi.fn()}
        showToast={vi.fn()}
        mode="edit"
        eventGuid="e1"
        createEvent={fakeMutation()}
        updateEvent={update}
      />,
    )
    expect((screen.getAllByPlaceholderText('e.g. Commencement of Term II Examinations')[0] as HTMLInputElement).value).toBe('Graduation')
    await user.click(screen.getByRole('button', { name: /Update Event/ }))
    expect(update.mutate).toHaveBeenCalledWith(
      { guid: 'e1', input: { subject: 'Graduation', eventBody: 'Details here', eventDate: '2099-05-01T00:00:00Z' } },
      expect.any(Object),
    )

    const onEdit = vi.fn()
    renderUi(<EventViewModal isOpen onClose={vi.fn()} showToast={vi.fn()} eventGuid="e1" onEdit={onEdit} />)
    expect(screen.getByText('Upcoming')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    expect(onEdit).toHaveBeenCalledWith('e1')
  })
})
