import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BulkScheduleModal, type BulkAssessmentType } from '@/components/modals/assessment/BulkScheduleModal'

const bulkApiMock = vi.hoisted(() => ({
  getBulkCwSchedulePreview: vi.fn(),
  updateBulkCwSchedule: vi.fn(),
  getBulkTestSchedulePreview: vi.fn(),
  updateBulkTestSchedule: vi.fn(),
  getBulkUeSchedulePreview: vi.fn(),
  updateBulkUeSchedule: vi.fn(),
  getBulkMockSchedulePreview: vi.fn(),
  updateBulkMockSchedule: vi.fn(),
  getExamRulesDropdown: vi.fn(),
}))

vi.mock('@/lib/api/assessment/iaBulkSchedule', () => bulkApiMock)
vi.mock('@/lib/api/assessment/examRule', () => ({
  getExamRulesDropdown: bulkApiMock.getExamRulesDropdown,
}))

vi.mock('@/components/DatePicker', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <input aria-label="Schedule date" value={value} onChange={event => onChange(event.target.value)} />
  ),
}))

vi.mock('@/components/TimePicker', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <input aria-label="Schedule time" value={value} onChange={event => onChange(event.target.value)} />
  ),
}))

vi.mock('@/components/TimeRangePicker', () => ({
  default: () => <div />,
}))

vi.mock('@/components/modals/shared/SuccessPopup', () => ({
  SuccessPopupModal: ({ subtitle }: { title: string; subtitle?: string }) => (
    <div role="dialog">{subtitle}</div>
  ),
}))

const scheduleScope = {
  intakeGuid: 'intake-1',
  intakeLabel: 'Intake 2026',
  term: 1,
}

function renderBulkSchedule(scheduleType: BulkAssessmentType, onSuccess = vi.fn()) {
  render(
    <BulkScheduleModal
      isOpen
      onClose={() => {}}
      onSuccess={onSuccess}
      scheduleType={scheduleType}
      scope={scheduleScope}
    />,
  )
  return onSuccess
}

async function setPublishStatus() {
  fireEvent.change(await screen.findByDisplayValue('Unpublished (Draft)'), {
    target: { value: '1' },
  })
}

async function submitBulkSchedule() {
  fireEvent.click(await screen.findByRole('button', { name: 'Execute & Save Schedule' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  bulkApiMock.getExamRulesDropdown.mockResolvedValue([
    { examRuleGuid: 'rule-1', ruleCode: 'R1', ruleName: 'Default Rule', totalMark: 15 },
  ])
  bulkApiMock.getBulkCwSchedulePreview.mockResolvedValue({
    matchCount: 10,
    scheduledCount: 0,
    unscheduledCount: 10,
    scheduledStartDateTime: null,
    scheduledEndDateTime: null,
    maxMark: 15,
    courseworkType: 0,
    publishStatus: 0,
    examRuleGuid: 'rule-1',
    examRuleCode: 'R1',
    examRuleName: 'Default Rule',
  })
  bulkApiMock.getBulkTestSchedulePreview.mockResolvedValue({
    matchCount: 10,
    scheduledCount: 0,
    unscheduledCount: 10,
    scheduledStartDateTime: null,
    scheduledEndDateTime: null,
    durationMinutes: 90,
    maxMark: 15,
    testType: 0,
    publishStatus: 0,
    examRuleGuid: 'rule-1',
    examRuleCode: 'R1',
    examRuleName: 'Default Rule',
  })
  bulkApiMock.getBulkUeSchedulePreview.mockResolvedValue({
    matchCount: 10,
    scheduledCount: 0,
    unscheduledCount: 10,
    examDate: null,
    startTime: null,
    endTime: null,
    maxMark: 70,
    examType: 0,
    publishStatus: 0,
    examRuleGuid: 'rule-1',
    examRuleCode: 'R1',
    examRuleName: 'Default Rule',
  })
  bulkApiMock.getBulkMockSchedulePreview.mockResolvedValue({
    matchCount: 10,
    scheduledCount: 0,
    unscheduledCount: 10,
    scheduledStartDateTime: null,
    scheduledEndDateTime: null,
    durationMinutes: 90,
    examRuleGuid: 'rule-1',
    examRuleCode: 'R1',
    examRuleName: 'Default Rule',
  })
  bulkApiMock.updateBulkCwSchedule.mockResolvedValue({
    success: true,
    data: 7,
    message: '7 coursework record(s) updated successfully. 3 already published record(s) were skipped.',
  })
  bulkApiMock.updateBulkTestSchedule.mockResolvedValue({
    success: true,
    data: 7,
    message: '7 class test record(s) updated successfully. 3 already published record(s) were skipped.',
  })
  bulkApiMock.updateBulkUeSchedule.mockResolvedValue({ success: true, data: 10, message: 'Updated.' })
  bulkApiMock.updateBulkMockSchedule.mockResolvedValue({ success: true, data: 10, message: 'Updated.' })
})

describe('BulkScheduleModal publish confirmation', () => {
  it.each(['CW', 'CLASS_TEST'] as const)(
    'does not submit %s until the user confirms publishing',
    async scheduleType => {
      renderBulkSchedule(scheduleType)
      await setPublishStatus()
      await submitBulkSchedule()

      const dialog = screen.getByRole('alertdialog')
      expect(dialog).toHaveTextContent(
        'Once published, this schedule cannot be unpublished or rescheduled. Do you want to publish?',
      )
      expect(bulkApiMock.updateBulkCwSchedule).not.toHaveBeenCalled()
      expect(bulkApiMock.updateBulkTestSchedule).not.toHaveBeenCalled()

      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(bulkApiMock.updateBulkCwSchedule).not.toHaveBeenCalled()
      expect(bulkApiMock.updateBulkTestSchedule).not.toHaveBeenCalled()
    },
  )

  it.each([
    {
      scheduleType: 'CW' as const,
      message: '7 coursework record(s) updated successfully. 3 already published record(s) were skipped.',
      update: () => bulkApiMock.updateBulkCwSchedule,
    },
    {
      scheduleType: 'CLASS_TEST' as const,
      message: '7 class test record(s) updated successfully. 3 already published record(s) were skipped.',
      update: () => bulkApiMock.updateBulkTestSchedule,
    },
  ])('shows the backend count and skipped-row message for $scheduleType', async ({ scheduleType, message, update }) => {
    const onSuccess = renderBulkSchedule(scheduleType)
    await setPublishStatus()
    await submitBulkSchedule()

    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(update()).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ publishStatus: 1 }),
    )
    expect(onSuccess).toHaveBeenCalledWith(7, message)
  })

  it('displays the exact all-published API error', async () => {
    const message = 'All matching coursework records are already published and cannot be rescheduled.'
    bulkApiMock.updateBulkCwSchedule.mockRejectedValueOnce({ errors: [message] })

    renderBulkSchedule('CW')
    await setPublishStatus()
    await submitBulkSchedule()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  it('keeps Continuous Assessment outside the CW/Class Test confirmation flow', async () => {
    renderBulkSchedule('CA')
    await setPublishStatus()
    await submitBulkSchedule()

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => expect(bulkApiMock.updateBulkCwSchedule).toHaveBeenCalled())
  })
})
