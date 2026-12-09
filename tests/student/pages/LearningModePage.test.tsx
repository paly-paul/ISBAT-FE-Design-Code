// Learning Mode Request page (/student/learning-mode) integration tests.
import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const replaceMock = vi.fn()
let searchParamsStr = ''
let permissions: Record<string, boolean> = {}
const guidStudentQuery: Record<string, unknown> = {}
const detailQuery: Record<string, unknown> = {}
const applyMut = fakeMutation()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}))
vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => permissions,
}))
vi.mock('@/hooks/student/useStudents', () => ({
  useStudent: () => guidStudentQuery,
}))
vi.mock('@/hooks/student/useLearningMode', () => ({
  useStudentLearningModeDetail: () => detailQuery,
  useLearningModeOptions: () => ({ data: [{ value: 1, label: 'Campus' }, { value: 2, label: 'Blended' }, { value: 3, label: 'Online' }] }),
  useApplyLearningModeChange: () => applyMut,
}))
vi.mock('@/components/student/StudentLookup', () => ({
  StudentLookup: ({ onLoad, onClear, loaded }: { onLoad: (s: unknown) => void; onClear: () => void; loaded: boolean }) => (
    <div>
      <button type="button" onClick={() => onLoad({ studentGuid: 's1', studentName: 'Kato', studentRegNo: '2026001', programName: 'BIT', semesterName: 'Sem 1' })}>Load Student</button>
      {loaded && <button type="button" onClick={onClear}>Clear Student</button>}
    </div>
  ),
}))

import LearningModePage from '@/app/student/learning-mode/page'

beforeEach(() => {
  vi.clearAllMocks()
  searchParamsStr = ''
  permissions = { submit: true }
  Object.assign(guidStudentQuery, { data: undefined })
  Object.assign(detailQuery, {
    data: { studentGuid: 's1', studentName: 'Kato', programName: 'BIT', semesterName: 'Sem 1', learningMode: 1, learningModeLabel: 'Campus', learningModeChangeStatus: 0 },
    isLoading: false,
  })
  applyMut.succeedWith({})
})

describe('Learning Mode page', () => {
  it('validates mode change, required remarks & supporting document, and submits request', async () => {
    const { user, container } = renderUi(<LearningModePage />)
    expect(screen.getByText('No Student Loaded')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load Student' }))
    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(screen.getByText('The student is already in this learning mode.')).toBeInTheDocument()
    expect(screen.getByText('Remarks are required.')).toBeInTheDocument()
    expect(screen.getByText('A supporting document is required.')).toBeInTheDocument()

    await pickOptionFor(user, 'Learning Mode', 'Online')
    await user.type(screen.getByPlaceholderText('Reason for changing the learning mode…'), 'Relocated abroad')
    const file = new File(['doc'], 'passport.pdf', { type: 'application/pdf' })
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } })

    await user.click(screen.getByRole('button', { name: /Submit for Approval/ }))
    expect(applyMut.mutate).toHaveBeenCalledWith(
      { studentGuid: 's1', input: { requestedLearningMode: 3, remarks: 'Relocated abroad', document: file } },
      expect.any(Object),
    )
    expect(screen.getByText('Request Submitted!')).toBeInTheDocument()
  })

  it('shows pending banner with link to approval queue and clears ?studentGuid on Clear', async () => {
    searchParamsStr = 'studentGuid=s1'
    guidStudentQuery.data = { studentGuid: 's1', studentName: 'Kato', regNo: '2026001', programme: 'BIT', semester: 'Sem 1' }
    detailQuery.data = { studentGuid: 's1', studentName: 'Kato', learningMode: 3, requestedLearningModeLabel: 'Online', learningModeChangeStatus: 1 }
    const { user } = renderUi(<LearningModePage />)

    expect(screen.getByText('Pending approval')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Review it/ })).toHaveAttribute('href', '/student/learning-mode-approval?studentGuid=s1')
    expect(screen.getByRole('button', { name: /Submit for Approval/ })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Clear Student' }))
    expect(replaceMock).toHaveBeenCalledWith('/student/learning-mode')
  })
})
