import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CbtScheduleModal } from '@/app/assessment/ia-creation/_components/CbtScheduleModal'

const testScheduleMock = vi.hoisted(() => ({
  data: null as {
    scheduledStartDateTime: string | null
    scheduledEndDateTime: string | null
    durationMinutes: number | null
    maxMark: number | null
    testType: number | null
    publishStatus: number
    examRuleGuid: string | null
  } | null,
  mutateAsync: vi.fn(),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({ add: true, edit: true }),
}))

vi.mock('@/hooks/assessment/useIaTestSchedule', () => ({
  useIaTestSchedule: () => ({ data: testScheduleMock.data, isLoading: false }),
  useUpdateIaTestSchedule: () => ({ mutateAsync: testScheduleMock.mutateAsync, isPending: false }),
}))

vi.mock('@/hooks/assessment/useExamRules', () => ({
  useExamRules: () => ({ data: { items: [] }, isLoading: false, isError: false, error: null }),
  useExamRulesDropdown: () => ({
    data: [{ examRuleGuid: 'rule-1', ruleCode: 'R1', ruleName: 'Default Rule' }],
    isLoading: false,
  }),
}))

vi.mock('@/components/DatePicker', () => ({
  default: ({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) => (
    <input
      placeholder="dd/mm/yyyy"
      value={value}
      disabled={disabled}
      onChange={event => onChange(event.target.value)}
    />
  ),
}))

beforeEach(() => {
  testScheduleMock.data = null
  testScheduleMock.mutateAsync.mockReset().mockResolvedValue(undefined)
})

function setSchedule(publishStatus: number) {
  testScheduleMock.data = {
    scheduledStartDateTime: '2030-01-02T09:00:00',
    scheduledEndDateTime: '2030-01-02T10:30:00',
    durationMinutes: 90,
    maxMark: 15,
    testType: 0,
    publishStatus,
    examRuleGuid: 'rule-1',
  }
}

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

describe('CbtScheduleModal publishing', () => {
  it('requires confirmation before publishing and does not save when cancelled', async () => {
    setSchedule(0)
    render(
      <CbtScheduleModal
        isOpen
        onClose={() => {}}
        testGuid="test-1"
        unitCode="UNIT-1"
        unitName="Test Unit"
      />,
    )

    fireEvent.click(screen.getByRole('radio', { name: 'Publish to student' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Schedule' }))

    let dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent(
      'Once published, this schedule cannot be unpublished or rescheduled. Do you want to publish?',
    )
    expect(testScheduleMock.mutateAsync).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(testScheduleMock.mutateAsync).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Save Schedule' }))
    dialog = screen.getByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))

    await waitFor(() => {
      expect(testScheduleMock.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ publishStatus: 1 }),
      )
    })
  })

  it('locks fields and save action for an already-published schedule', () => {
    setSchedule(1)
    render(
      <CbtScheduleModal
        isOpen
        onClose={() => {}}
        testGuid="test-1"
        unitCode="UNIT-1"
        unitName="Test Unit"
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Published - locked')
    expect(screen.getAllByPlaceholderText('dd/mm/yyyy')[0]).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Online' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Publish to student' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Published - locked' })).toBeDisabled()
  })

  it('displays the exact API rejection message', async () => {
    setSchedule(0)
    const apiMessage = 'This class test is published and cannot be rescheduled or unpublished.'
    testScheduleMock.mutateAsync.mockRejectedValueOnce({ errors: [apiMessage] })

    render(
      <CbtScheduleModal
        isOpen
        onClose={() => {}}
        testGuid="test-1"
        unitCode="UNIT-1"
        unitName="Test Unit"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Save Schedule' }))
    expect(await screen.findByText(apiMessage)).toBeInTheDocument()
  })
})
