import { fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CwScheduleModal } from '@/app/assessment/ia-creation/_components/CwScheduleModal'

const cwScheduleMock = vi.hoisted(() => ({
  data: null as {
    scheduledStartDateTime: string | null
    scheduledEndDateTime: string | null
    maxMark: number | null
    courseworkType: number | null
    publishStatus: number
    examRuleGuid: string | null
    courseUnitCode: string
    courseUnitName: string
  } | null,
  mutateAsync: vi.fn(),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({ add: true, edit: true }),
}))

vi.mock('@/hooks/assessment/useIaCwSchedule', () => ({
  useIaCwSchedule: () => ({ data: cwScheduleMock.data, isLoading: false }),
  useUpdateIaCwSchedule: () => ({ mutateAsync: cwScheduleMock.mutateAsync, isPending: false }),
}))

vi.mock('@/hooks/assessment/useExamRules', () => ({
  useExamRulesDropdown: () => ({ data: [], isLoading: false }),
}))

vi.mock('@/components/DatePicker', () => ({
  default: ({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) => (
    <input
      aria-label="Schedule date"
      value={value}
      disabled={disabled}
      onChange={event => onChange(event.target.value)}
    />
  ),
}))

vi.mock('@/components/TimePicker', () => ({
  default: ({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) => (
    <input
      aria-label="Schedule time"
      value={value}
      disabled={disabled}
      onChange={event => onChange(event.target.value)}
    />
  ),
}))

vi.mock('@/components/SearchSelect', () => ({
  SearchSelect: ({ disabled }: { disabled?: boolean }) => (
    <button type="button" disabled={disabled}>Exam Rule</button>
  ),
}))

vi.mock('@/app/assessment/ia-creation/_components/ExamRuleLookupModal', () => ({
  ExamRuleLookupModal: () => null,
}))

beforeEach(() => {
  cwScheduleMock.data = null
  cwScheduleMock.mutateAsync.mockReset().mockResolvedValue(undefined)
})

function setSchedule(publishStatus: number) {
  cwScheduleMock.data = {
    scheduledStartDateTime: '2030-01-02T09:00:00',
    scheduledEndDateTime: '2030-01-02T10:30:00',
    maxMark: 15,
    courseworkType: 0,
    publishStatus,
    examRuleGuid: 'rule-1',
    courseUnitCode: 'UNIT-1',
    courseUnitName: 'Test Unit',
  }
}

describe('CwScheduleModal published schedule handling', () => {
  it('requires confirmation before publishing and only submits after confirmation', async () => {
    setSchedule(0)
    render(<CwScheduleModal isOpen onClose={() => {}} courseworkGuid="cw-1" />)

    fireEvent.click(screen.getByRole('radio', { name: 'Publish to student' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Schedule' }))

    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent(
      'Once published, this schedule cannot be unpublished or rescheduled. Do you want to publish?',
    )
    expect(cwScheduleMock.mutateAsync).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))

    await waitFor(() => {
      expect(cwScheduleMock.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ publishStatus: 1 }),
      )
    })
  })

  it('locks editing and save controls when the schedule is already published', () => {
    setSchedule(1)
    render(<CwScheduleModal isOpen onClose={() => {}} courseworkGuid="cw-1" />)

    expect(screen.getByRole('status')).toHaveTextContent('Published - locked')
    expect(screen.getAllByLabelText('Schedule date')[0]).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Online' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Publish to student' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Exam Rule' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Published - locked' })).toBeDisabled()
  })
})
