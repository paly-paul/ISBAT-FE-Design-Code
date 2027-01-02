// Event Management page (/student/event-management) integration tests.
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, renderUi } from '../../helpers/ui'

let permissions: Record<string, boolean> = {}
const eventsQuery: Record<string, unknown> = {}
const useEventsSpy = vi.fn()
const createMut = fakeMutation()
const updateMut = fakeMutation()
const deleteMut = fakeMutation()

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useEventManagement', () => ({
  useEvents: (...args: unknown[]) => { useEventsSpy(...args); return eventsQuery },
  useCreateEvent: () => createMut,
  useUpdateEvent: () => updateMut,
  useDeleteEvent: () => deleteMut,
}))
vi.mock('@/components/modals/student/EventFormModal', () => ({
  EventFormModal: ({ isOpen, mode, eventGuid }: { isOpen: boolean; mode: string; eventGuid: string | null }) =>
    isOpen ? <div role="dialog" aria-label={`EventForm ${mode}`}>{mode}:{eventGuid ?? 'none'}</div> : null,
}))
vi.mock('@/components/modals/student/EventViewModal', () => ({
  EventViewModal: ({ isOpen, eventGuid, onEdit }: { isOpen: boolean; eventGuid: string | null; onEdit?: (g: string) => void }) =>
    isOpen ? (
      <div role="dialog" aria-label="EventView">
        <span>view:{eventGuid}</span>
        {onEdit && <button type="button" onClick={() => onEdit(eventGuid!)}>Trigger Event Edit</button>}
      </div>
    ) : null,
}))

import EventManagementPage from '@/app/student/event-management/page'

beforeEach(() => {
  vi.clearAllMocks()
  permissions = { add: true, edit: true, delete: true }
  Object.assign(eventsQuery, {
    data: {
      totalCount: 2,
      totalPages: 1,
      events: [
        { eventGuid: 'e1', subject: 'Sports Gala', eventDate: '2026-10-15T00:00:00Z', eventBody: 'Main Ground' },
        { eventGuid: 'e2', subject: 'Science Fair', eventDate: '2026-11-20T00:00:00Z', eventBody: 'Innovation Hall' },
      ],
    },
    isLoading: false,
  })
  deleteMut.succeedWith(undefined)
})

describe('Event Management page', () => {
  it('searches events on the server, opens Add/View->Edit modals, and confirms event deletion', async () => {
    const { user } = renderUi(<EventManagementPage />)
    expect(screen.getByText('Sports Gala')).toBeInTheDocument()
    expect(screen.getByText('Science Fair')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('Search topic or event…'), 'Gala')
    await waitFor(() => expect(useEventsSpy).toHaveBeenLastCalledWith(1, 10, 'Gala'))
    // The server's rows are shown as returned, not filtered again here.
    expect(screen.getByText('Main Ground')).toBeInTheDocument()
    expect(screen.getByText('Innovation Hall')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Add Event/ }))
    expect(screen.getByRole('dialog', { name: 'EventForm new' })).toBeInTheDocument()

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: 'View' }))
    expect(screen.getByRole('dialog', { name: 'EventView' })).toHaveTextContent('view:e1')

    await user.click(screen.getByRole('button', { name: 'Trigger Event Edit' }))
    expect(screen.getByRole('dialog', { name: 'EventForm edit' })).toHaveTextContent('edit:e1')

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('Delete "Sports Gala"?')).toBeInTheDocument()

    const confirmBtn = screen.getAllByRole('button', { name: /Delete/ }).at(-1)!
    await user.click(confirmBtn)
    expect(deleteMut.mutate).toHaveBeenCalledWith('e1', expect.any(Object))
    expect(screen.getByText('Event deleted successfully')).toBeInTheDocument()
  })

  it('respects permissions by hiding Add/Edit/Delete buttons', async () => {
    permissions = { add: false, edit: false, delete: false }
    const { user } = renderUi(<EventManagementPage />)
    expect(screen.queryByRole('button', { name: /Add Event/ })).not.toBeInTheDocument()
    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })
})
