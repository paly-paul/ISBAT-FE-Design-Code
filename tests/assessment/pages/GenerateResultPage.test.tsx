import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GenerateResultPage from '@/app/assessment/generate-result/page'
import { renderUi } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  generateResults: vi.fn(),
  status: {
    intakeGuid: 'intake-1',
    intakeName: 'Spring 2027',
    isCurrentIntake: true,
    summary: {
      totalBatches: 1,
      batches: { notGenerated: 1, generated: 0, published: 0 },
      students: { notGenerated: 24, generated: 0, published: 0 },
    },
    programs: [
      {
        programGuid: 'program-1',
        programCode: 'CS',
        programName: 'Computer Science',
        studentCount: 24,
        batches: { notGenerated: 1, generated: 0, published: 0 },
        status: 'NotGenerated',
        semesters: [
          {
            semesterGuid: 'semester-1',
            semesterName: 'Semester 1',
            semesterCode: 1,
            courseUnitCount: 2,
            studentCount: 24,
            batches: { notGenerated: 1, generated: 0, published: 0 },
            status: 'NotGenerated',
            batchItems: [
              {
                batchGuid: 'batch-1',
                batchCode: 'CS-2027',
                studentCount: 24,
                status: 'NotGenerated',
              },
            ],
          },
        ],
      },
    ],
  },
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [{
      intakeGuid: 'intake-1',
      intakeCode: 20271,
      description: 'Spring 2027',
      currentIntake: true,
    }],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({
    get: true,
    generate: true,
    publish: true,
    withdraw: true,
    delete: true,
  }),
}))

vi.mock('@/hooks/assessment/useGenerateResult', () => ({
  useGenerateResultStatus: () => ({
    data: state.status,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGenerateResultsScope: () => ({ mutateAsync: state.generateResults }),
  usePublishResultsScope: () => ({ mutateAsync: vi.fn() }),
  useWithdrawResultsScope: () => ({ mutateAsync: vi.fn() }),
  useDeleteResultsScope: () => ({ mutateAsync: vi.fn() }),
}))

async function generateForProgramme(user: ReturnType<typeof renderUi>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Generate result for CS' }))
  const confirmation = await screen.findByRole('dialog', { name: 'Generate result?' })
  await user.click(within(confirmation).getByRole('button', { name: 'Generate result' }))
  return screen.findByRole('dialog', { name: 'Action Results' })
}

describe('GenerateResultPage UE skip feedback', () => {
  beforeEach(() => {
    state.generateResults.mockReset()
  })

  it('shows the empty-result message, skipped batch reason, and raw warnings', async () => {
    const warning = 'CS101 Data Structures: UE not scheduled — results not generated (24 rows)'
    state.generateResults.mockResolvedValueOnce({
      intakeGuid: 'intake-1',
      studentCount: 0,
      unitCount: 0,
      rowsGenerated: 0,
      batchesChanged: 0,
      batchesSkipped: 1,
      skipped: [{
        programCode: 'CS',
        semesterName: 'Semester 1',
        batchCode: 'CS-2027',
        reason: 'UE not yet held or marks not entered for its units',
      }],
      warnings: [warning],
      message: 'No results were generated.',
    })

    const { user } = renderUi(<GenerateResultPage />)
    const outcome = await generateForProgramme(user)

    expect(within(outcome).getByText('No results were generated.')).toBeInTheDocument()
    expect(within(outcome).getByText(warning)).toBeInTheDocument()
    expect(within(outcome).getByText('UE not yet held or marks not entered for its units')).toBeInTheDocument()
    expect(state.generateResults).toHaveBeenCalledWith({
      intakeGuid: 'intake-1',
      programGuid: 'program-1',
      semesterGuid: undefined,
      batchGuid: undefined,
    })
  })

  it('shows the empty-result message even when no warnings or skipped batches are returned', async () => {
    state.generateResults.mockResolvedValueOnce({
      intakeGuid: 'intake-1',
      studentCount: 0,
      unitCount: 0,
      rowsGenerated: 0,
      batchesChanged: 0,
      batchesSkipped: 0,
      skipped: [],
      warnings: [],
      message: 'No results were generated.',
    })

    const { user } = renderUi(<GenerateResultPage />)
    const outcome = await generateForProgramme(user)

    expect(within(outcome).getByText('No results were generated.')).toBeInTheDocument()
  })

  it('shows the generated row count alongside warnings when some units generate', async () => {
    const warning = 'CS205 Databases: UE not yet held or marks not entered — results not generated (24 rows)'
    state.generateResults.mockResolvedValueOnce({
      intakeGuid: 'intake-1',
      studentCount: 24,
      unitCount: 1,
      rowsGenerated: 24,
      batchesChanged: 1,
      batchesSkipped: 0,
      skipped: [],
      warnings: [warning],
    })

    const { user } = renderUi(<GenerateResultPage />)
    const outcome = await generateForProgramme(user)

    expect(within(outcome).getByText('24 result rows generated.')).toBeInTheDocument()
    expect(within(outcome).getByText(warning)).toBeInTheDocument()
  })

  it('keeps the publish and late-generation guidance visible on the page', () => {
    renderUi(<GenerateResultPage />)

    expect(screen.getByText(/Units whose university exam is not held or has no marks are not published\./)).toBeInTheDocument()
    expect(screen.getByText(/Generate after all university exams of the batch are held and marked\./)).toBeInTheDocument()
    expect(screen.getByText(/delete and regenerate the batch to include it\./)).toBeInTheDocument()
  })
})
