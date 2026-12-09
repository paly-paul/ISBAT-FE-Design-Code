// Termination Reason Master page (/student/termination-reasons) integration tests.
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
vi.mock('@/hooks/student/useTerminationReasons', () => ({
  useTerminationReasons: () => listQuery,
  useCreateTerminationReason: () => createMut,
  useUpdateTerminationReason: () => updateMut,
  useDeleteTerminationReason: () => deleteMut,
}))

import TerminationReasonsPage from '@/app/student/termination-reasons/page'

beforeEach(() => {
  vi.clearAllMocks()
  permissions = { add: true, edit: true, delete: true }
  Object.assign(listQuery, {
    data: {
      totalCount: 2,
      items: [
        { terminationReasonGuid: 'tr1', reasonName: 'Disciplinary' },
        { terminationReasonGuid: 'tr2', reasonName: 'Medical' },
      ],
    },
    isLoading: false,
    isError: false,
  })
  createMut.succeedWith({})
  updateMut.succeedWith({})
  deleteMut.succeedWith(true)
})

describe('Termination Reason Master page', () => {
  it('renders rows newest-first, validates & creates new reason, edits, and soft-deletes a reason', async () => {
    const { user } = renderUi(<TerminationReasonsPage />)
    const rows = document.querySelectorAll('tbody tr td.font-bold')
    expect(Array.from(rows).map(td => td.textContent)).toEqual(['Medical', 'Disciplinary'])

    await user.click(screen.getByRole('button', { name: /Add Termination Reason/ }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Reason name is required.')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('e.g. Fake Certificate'), '  Fake Document  ')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(createMut.mutate).toHaveBeenCalledWith({ reasonName: 'Fake Document' }, expect.any(Object))
    expect(screen.getByText('Termination Reason Added!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const input = screen.getByPlaceholderText('e.g. Fake Certificate')
    await user.clear(input)
    await user.type(input, 'Medical Leave')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(updateMut.mutate).toHaveBeenCalledWith({ guid: 'tr2', input: { reasonName: 'Medical Leave' } }, expect.any(Object))
    expect(screen.getByText('Termination Reason Updated!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Continue/i }))

    await user.click(document.querySelector('.act-trigger') as HTMLButtonElement)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('Delete "Medical"?')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: /Delete/ }).at(-1)!)
    expect(deleteMut.mutate).toHaveBeenCalledWith('tr2', expect.any(Object))
    expect(screen.getByText('Termination reason deleted.')).toBeInTheDocument()
  })

  it('hides Add button when add permission is missing', () => {
    permissions = { add: false, edit: false, delete: false }
    renderUi(<TerminationReasonsPage />)
    expect(screen.queryByRole('button', { name: /Add Termination Reason/ })).not.toBeInTheDocument()
  })
})
