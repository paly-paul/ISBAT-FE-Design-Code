// Specialization Management page (/student/specialization) integration tests.
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

let permissions: Record<string, boolean> = {}
const batchesQuery: Record<string, unknown> = {}
const contextQuery: Record<string, unknown> = {}
const studentsQuery: Record<string, unknown> = {}
const assignMut = fakeMutation()

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [{ intakeGuid: 'in1', description: 'Spring 2027' }] }),
}))
vi.mock('@/hooks/student/useSpecialization', () => ({
  useSpecializationBatchesByIntake: () => batchesQuery,
  useSpecializationBatchContext: () => contextQuery,
  useSpecializationStudentsInBatch: () => studentsQuery,
  useAssignSpecialization: () => assignMut,
}))

import SpecializationPage from '@/app/student/specialization/page'

beforeEach(() => {
  vi.clearAllMocks()
  permissions = { assign: true }
  Object.assign(batchesQuery, { data: [{ batchGuid: 'b1', batchCode: 'BIT-27' }] })
  Object.assign(contextQuery, {
    data: {
      batchGuid: 'b1',
      programName: 'BSc IT',
      semesterName: 'Sem 5',
      streams: [{ streamGuid: 'st1', streamCode: 'AI', streamName: 'Artificial Intelligence' }],
    },
  })
  Object.assign(studentsQuery, {
    data: [
      { studentGuid: 's1', studentRegNo: '2025001', studentName: 'Kato', currentStreamName: null },
      { studentGuid: 's2', studentRegNo: '2025002', studentName: 'Grace', currentStreamName: 'Networks' },
    ],
    isLoading: false,
  })
  assignMut.succeedWith(true)
})

describe('Specialization Management page', () => {
  it('validates batch, stream, and student selection before assigning stream to checked students', async () => {
    const { user } = renderUi(<SpecializationPage />)
    await user.click(screen.getByRole('button', { name: /Assign Specialization/ }))
    expect(screen.getByText('Select a batch first.')).toBeInTheDocument()
    expect(screen.getByText('Select a stream.')).toBeInTheDocument()
    expect(screen.getByText('Select at least one student.')).toBeInTheDocument()

    await pickOptionFor(user, 'Intake', 'Spring 2027')
    await pickOptionFor(user, 'Batch', 'BIT-27')
    expect(screen.getByText('BSc IT')).toBeInTheDocument()
    expect(screen.getByText('Sem 5')).toBeInTheDocument()

    await pickOptionFor(user, 'Stream', 'AI — Artificial Intelligence')
    const checkboxes = document.querySelectorAll('tbody input[type="checkbox"]')
    await user.click(checkboxes[0])
    await user.click(screen.getByRole('button', { name: /Assign Specialization \(1\)/ }))
    expect(assignMut.mutate).toHaveBeenCalledWith(
      { batchGuid: 'b1', streamGuid: 'st1', studentGuids: ['s1'] },
      expect.any(Object),
    )
    expect(screen.getByText('Specialization Assigned!')).toBeInTheDocument()
  })

  it('supports select-all toggle and disables Assign when permission is absent', async () => {
    permissions = { assign: false }
    const { user } = renderUi(<SpecializationPage />)
    expect(screen.getByRole('button', { name: /Assign Specialization/ })).toBeDisabled()

    await pickOptionFor(user, 'Intake', 'Spring 2027')
    await pickOptionFor(user, 'Batch', 'BIT-27')
    const selectAll = document.querySelector('thead input[type="checkbox"]') as HTMLInputElement
    await user.click(selectAll)
    expect(screen.getByRole('button', { name: /Assign Specialization \(2\)/ })).toBeDisabled()
  })
})
