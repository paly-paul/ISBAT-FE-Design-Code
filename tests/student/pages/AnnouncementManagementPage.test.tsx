// Announcement Management page (/student/announcement-management) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, renderUi } from '../../helpers/ui'

let permissions: Record<string, boolean> = {}
const listQuery: Record<string, unknown> = {}
const createMut = fakeMutation()
const updateMut = fakeMutation()
const deleteMut = fakeMutation()

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useAnnouncementManagement', () => ({
  useAnnouncements: () => listQuery,
  useCreateAnnouncement: () => createMut,
  useUpdateAnnouncement: () => updateMut,
  useDeleteAnnouncement: () => deleteMut,
}))
vi.mock('@/components/modals/student/AnnouncementFormModal', () => ({
  AnnouncementFormModal: ({ isOpen, mode, announcementGuid }: { isOpen: boolean; mode: string; announcementGuid: string | null }) =>
    isOpen ? <div role="dialog" aria-label={`AnnForm ${mode}`}>{mode}:{announcementGuid ?? 'none'}</div> : null,
}))
vi.mock('@/components/modals/student/AnnouncementViewModal', () => ({
  AnnouncementViewModal: ({ isOpen, announcementGuid, onEdit }: { isOpen: boolean; announcementGuid: string | null; onEdit?: (g: string) => void }) =>
    isOpen ? (
      <div role="dialog" aria-label="AnnView">
        <span>view:{announcementGuid}</span>
        {onEdit && <button type="button" onClick={() => onEdit(announcementGuid!)}>Trigger Edit</button>}
      </div>
    ) : null,
}))
vi.mock('@/components/modals/shared/DocumentPreviewModal', () => ({
  DocumentPreviewModal: ({ isOpen, url, title }: { isOpen: boolean; url: string | null; title?: string }) =>
    isOpen ? <div role="dialog" aria-label="DocPreview">{title}:{url}</div> : null,
}))

import AnnouncementManagementPage from '@/app/student/announcement-management/page'

beforeEach(() => {
  vi.clearAllMocks()
  permissions = { add: true, edit: true, delete: true }
  Object.assign(listQuery, {
    data: {
      totalCount: 1,
      totalPages: 1,
      announcements: [{
        announcementGuid: 'a1',
        subject: 'Exam Rules',
        isGlobal: true,
        programName: null,
        announceDate: '2026-12-01T00:00:00Z',
        announcementBody: '<p>Bring <b>ID</b> cards</p>',
        attachmentUrl: 'https://cdn.example.com/rules.pdf',
      }],
    },
    isLoading: false,
    isFetching: false,
    isPlaceholderData: false,
  })
  deleteMut.succeedWith(undefined)
})

describe('Announcement Management page', () => {
  it('renders stripped HTML excerpts, attachment preview, Add/View->Edit modals, and delete flow', async () => {
    const { user } = renderUi(<AnnouncementManagementPage />)
    expect(screen.getByText('Exam Rules')).toBeInTheDocument()
    expect(screen.getByText('Bring ID cards')).toBeInTheDocument()
    expect(screen.getByText('All Programmes')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Add Announcement/ }))
    expect(screen.getByRole('dialog', { name: 'AnnForm new' })).toBeInTheDocument()

    await user.click(screen.getByLabelText('View attachment for Exam Rules'))
    expect(screen.getByRole('dialog', { name: 'DocPreview' })).toHaveTextContent('Attachment — Exam Rules:https://cdn.example.com/rules.pdf')

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: 'View' }))
    expect(screen.getByRole('dialog', { name: 'AnnView' })).toHaveTextContent('view:a1')

    await user.click(screen.getByRole('button', { name: 'Trigger Edit' }))
    expect(screen.getByRole('dialog', { name: 'AnnForm edit' })).toHaveTextContent('edit:a1')

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('Delete "Exam Rules"?')).toBeInTheDocument()

    const confirmDelete = screen.getAllByRole('button', { name: /Delete/ }).at(-1)!
    await user.click(confirmDelete)
    expect(deleteMut.mutate).toHaveBeenCalledWith('a1', expect.any(Object))
    expect(screen.getByText('Announcement deleted successfully')).toBeInTheDocument()
  })

  it('hides Add, Edit, and Delete controls when permissions lack them while keeping View accessible', async () => {
    permissions = { add: false, edit: false, delete: false }
    const { user } = renderUi(<AnnouncementManagementPage />)
    expect(screen.queryByRole('button', { name: /Add Announcement/ })).not.toBeInTheDocument()

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })
})
