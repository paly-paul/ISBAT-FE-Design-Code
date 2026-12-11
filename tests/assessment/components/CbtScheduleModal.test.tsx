import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CbtScheduleModal } from '@/app/assessment/ia-creation/_components/CbtScheduleModal'

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({ add: true, edit: true }),
}))

vi.mock('@/hooks/assessment/useIaTestSchedule', () => ({
  useIaTestSchedule: () => ({ data: null, isLoading: false }),
  useUpdateIaTestSchedule: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

vi.mock('@/hooks/assessment/useExamRules', () => ({
  useExamRules: () => ({ data: { items: [] }, isLoading: false, isError: false, error: null }),
  useExamRulesDropdown: () => ({ data: [], isLoading: false }),
}))

vi.mock('@/components/DatePicker', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <input
      placeholder="dd/mm/yyyy"
      value={value}
      onChange={event => onChange(event.target.value)}
    />
  ),
}))

describe('CbtScheduleModal time validation', () => {
  it('waits for the end-time picker Done button before showing an invalid-time popup', () => {
    render(
      <CbtScheduleModal
        isOpen
        onClose={() => {}}
        testGuid="test-1"
        unitCode="UNIT-1"
        unitName="Test Unit"
      />,
    )

    const futureDate = new Date()
    futureDate.setDate(futureDate.getDate() + 2)
    const dateValue = [
      futureDate.getFullYear(),
      String(futureDate.getMonth() + 1).padStart(2, '0'),
      String(futureDate.getDate()).padStart(2, '0'),
    ].join('-')

    screen.getAllByPlaceholderText('dd/mm/yyyy').forEach(input => {
      fireEvent.change(input, { target: { value: dateValue } })
    })

    const openButtons = screen.getAllByRole('button', { name: 'Open time picker' })
    fireEvent.click(openButtons[0])
    let hourColumn = document.querySelectorAll('.pk-col')[0] as HTMLElement
    fireEvent.click(within(hourColumn).getByRole('button', { name: '09' }))
    expect(screen.queryByText('Invalid Time')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    fireEvent.click(screen.getAllByRole('button', { name: 'Open time picker' })[1])
    hourColumn = document.querySelectorAll('.pk-col')[0] as HTMLElement
    fireEvent.click(within(hourColumn).getByRole('button', { name: '08' }))

    expect(screen.queryByText('Invalid Time')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))

    expect(screen.getByText('Invalid Time')).toBeInTheDocument()
    expect(screen.getByText('End Time must be after Start Time')).toBeInTheDocument()
  })
})
