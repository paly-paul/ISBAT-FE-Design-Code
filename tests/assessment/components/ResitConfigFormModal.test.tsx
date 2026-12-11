import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ResitConfigFormModal } from '@/app/assessment/resit-configs/_components/ResitConfigFormModal'

const mutations = vi.hoisted(() => ({
  create: { mutateAsync: vi.fn(), isPending: false },
  update: { mutateAsync: vi.fn(), isPending: false },
  existingData: {
    resitConfigGuid: 'resit-1',
    refCode: 'R1',
    academicIntakeGuid: 'intake-1',
    startDate: '2027-01-01T00:00:00',
    endDate: '2027-01-31T00:00:00',
    isActive: false,
  },
}))

vi.mock('@/hooks/assessment/useResitConfigs', () => ({
  useCreateResitConfig: () => mutations.create,
  useResitConfig: () => ({
    data: mutations.existingData,
    isLoading: false,
  }),
  useUpdateResitConfig: () => mutations.update,
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [{ intakeGuid: 'intake-1', description: 'Spring 2027' }],
  }),
}))

vi.mock('@/components/SearchSelect', () => ({
  SearchSelect: ({
    options,
    value,
    onChange,
    placeholder,
  }: {
    options: { value: string; label: string }[]
    value?: string
    onChange?: (value: string) => void
    placeholder?: string
  }) => (
    <select
      aria-label={placeholder}
      value={value ?? ''}
      onChange={event => onChange?.(event.target.value)}
    >
      <option value="">{placeholder}</option>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  ),
}))

vi.mock('@/components/DatePicker', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <input
      aria-label="Resit date"
      value={value}
      onChange={event => onChange(event.target.value)}
    />
  ),
}))

const overlapMessage = "Resit master dates overlap with existing resit master 'R1' for this intake."

function apiConflictError() {
  return Object.assign(new Error('Request failed'), { errors: [overlapMessage] })
}

function completeCreateForm() {
  fireEvent.change(screen.getByPlaceholderText('e.g. Resit Spring 2026'), {
    target: { value: 'R2' },
  })
  fireEvent.change(screen.getByRole('combobox', { name: 'Select an intake' }), {
    target: { value: 'intake-1' },
  })
  screen.getAllByLabelText('Resit date').forEach((input, index) => {
    fireEvent.change(input, {
      target: { value: index === 0 ? '2027-01-01' : '2027-01-31' },
    })
  })
}

describe('ResitConfigFormModal overlap errors', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mutations.create.mutateAsync.mockReset()
    mutations.update.mutateAsync.mockReset()
  })

  it('shows errors[0] when creating an overlapping resit master', async () => {
    mutations.create.mutateAsync.mockRejectedValueOnce(apiConflictError())
    render(<ResitConfigFormModal isOpen onClose={() => {}} editingGuid={null} />)

    completeCreateForm()
    fireEvent.click(screen.getByRole('button', { name: 'Create Config' }))

    expect(await screen.findByText(overlapMessage)).toBeInTheDocument()
  })

  it('shows errors[0] when updating an overlapping resit master', async () => {
    mutations.update.mutateAsync.mockRejectedValueOnce(apiConflictError())
    render(<ResitConfigFormModal isOpen onClose={() => {}} editingGuid="resit-1" />)

    await waitFor(() => {
      expect(screen.getByPlaceholderText('e.g. Resit Spring 2026')).toHaveValue('R1')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update Config' }))

    expect(await screen.findByText(overlapMessage)).toBeInTheDocument()
  })
})
