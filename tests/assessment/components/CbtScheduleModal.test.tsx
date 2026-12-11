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
  it('waits to report a partial typed time until Save is clicked', () => {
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

    const [startTimeInput, endTimeInput] = screen.getAllByPlaceholderText('hh:mm')
    fireEvent.change(startTimeInput, { target: { value: '9:' } })
    fireEvent.blur(startTimeInput)

    expect(screen.queryByText('Enter a time like 09:30 AM')).not.toBeInTheDocument()
    expect(screen.queryByText('Please complete or correct the Start and End Time fields.')).not.toBeInTheDocument()

    fireEvent.change(endTimeInput, { target: { value: '10:00 AM' } })
    fireEvent.blur(endTimeInput)
    fireEvent.click(screen.getByRole('button', { name: 'Save Schedule' }))

    expect(screen.getByText('Please complete or correct the Start and End Time fields.')).toBeInTheDocument()
  })

  it('reports an end time before the start time only when Save is clicked', () => {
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

    expect(screen.queryByText('Invalid Time')).not.toBeInTheDocument()
    expect(screen.queryByText('End Date/Time must be after Start Date/Time')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save Schedule' }))
    expect(screen.getByText('End Date/Time must be after Start Date/Time')).toBeInTheDocument()
  })
})
