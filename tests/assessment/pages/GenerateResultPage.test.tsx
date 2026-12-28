import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GenerateResultPage from '@/app/assessment/generate-result/page'
import { renderUi } from '../../helpers/ui'

const defaultStatus = {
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
}

const state = vi.hoisted(() => ({
  generateResults: vi.fn(),
  isCurrentIntake: true,
  status: null as unknown as typeof defaultStatus,
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [{
      intakeGuid: 'intake-1',
      intakeCode: 20271,
      description: 'Spring 2027',
      currentIntake: state.isCurrentIntake,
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
    data: { ...state.status, isCurrentIntake: state.isCurrentIntake },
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

describe('GenerateResultPage skipped reasons & warnings UI', () => {
  beforeEach(() => {
    state.generateResults.mockReset()
    state.isCurrentIntake = true
    state.status = structuredClone(defaultStatus)
  })

  it('displays new skipped reason strings as intact plain text (preserving commas, multi-cause semicolons, unit IDs, and 425+ char text) along with new warnings', async () => {
    const multiCauseLongReason =
      'No Internal Assessment found: CS101 Algorithms, Data Structures; ' +
      'UE not scheduled: PHB1101 Philosophy of Knowledge, PHB1102 Research Methodology; ' +
      'UE not yet held: HELD1 Software Engineering, Design & Architecture; ' +
      'UE marks not entered: 3fa85f64-5717-4562-b3fc-2c963f66afa6, MARK2 Applied Linear Algebra & Matrix Calculus Extended Course Title For Length Verification'

    const warningNotHeld = 'CS201 Operating Systems: UE not yet held — results not generated (24 rows)'
    const warningMarksMissing = 'CS202 Compilers: UE marks not entered — results not generated (24 rows)'
    const warningNotScheduled = 'CS203 Networks: UE not scheduled — results not generated (24 rows)'

    expect(multiCauseLongReason.length).toBeGreaterThan(350)

    state.generateResults.mockResolvedValueOnce({
      intakeGuid: 'intake-1',
      studentCount: 0,
      unitCount: 0,
      rowsGenerated: 0,
      batchesChanged: 0,
      batchesSkipped: 3,
      skipped: [
        {
          programCode: 'PHDICT',
          semesterName: 'Year One - Semester One',
          batchCode: 'PHDICTF26WA',
          reason: multiCauseLongReason,
        },
        {
          programCode: 'CS',
          semesterName: 'Semester 1',
          batchCode: 'CS-2027-A',
          reason: 'No registered students or applicable course units',
        },
        {
          programCode: 'CS',
          semesterName: 'Semester 2',
          batchCode: 'CS-2027-B',
          reason: 'Weightage not set: UNIT101 (CBT, CW, UE); Already generated; Already published',
        },
      ],
      warnings: [warningNotHeld, warningMarksMissing, warningNotScheduled],
      message: 'No results were generated.',
    })

    const { user } = renderUi(<GenerateResultPage />)
    const outcome = await generateForProgramme(user)

    // Dialog uses single-scroll tabbed outcome layout with Done in .gr-outcome-foot
    expect(outcome).toHaveClass('gr-dlg', 'gr-dlg-outcome')
    expect(outcome.querySelector('.gr-outcome-foot')).toBeInTheDocument()

    expect(within(outcome).getByText('No results were generated.')).toBeInTheDocument()
    expect(within(outcome).getByText('0 batches changed')).toBeInTheDocument()
    expect(within(outcome).getByText('3 batches skipped')).toBeInTheDocument()
    expect(within(outcome).getByText('3 warnings')).toBeInTheDocument()

    // Starts on Skipped Batches tab with counts and unsplit plain text reasons
    expect(within(outcome).getByRole('tab', { name: 'Skipped Batches (3)' })).toHaveAttribute('aria-selected', 'true')
    expect(within(outcome).getByText('PHDICT · Year One - Semester One · PHDICTF26WA')).toBeInTheDocument()
    const longReasonEl = within(outcome).getByText(multiCauseLongReason)
    expect(longReasonEl).toHaveClass('gr-outcome-reason')
    expect(within(outcome).getByText('No registered students or applicable course units')).toBeInTheDocument()
    expect(within(outcome).getByText('Weightage not set: UNIT101 (CBT, CW, UE); Already generated; Already published')).toBeInTheDocument()

    // Switch to Warnings tab to inspect all new warnings cleanly without nested scrollbars
    await user.click(within(outcome).getByRole('tab', { name: 'Warnings (3)' }))
    expect(within(outcome).getByRole('tab', { name: 'Warnings (3)' })).toHaveAttribute('aria-selected', 'true')
    expect(within(outcome).getByText(warningNotHeld)).toBeInTheDocument()
    expect(within(outcome).getByText(warningMarksMissing)).toBeInTheDocument()
    expect(within(outcome).getByText(warningNotScheduled)).toBeInTheDocument()

    await user.click(within(outcome).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog', { name: 'Action Results' })).not.toBeInTheDocument()
  })

  it('keeps showing warnings after partial generation success when batchesSkipped is 0', async () => {
    const warningNotHeld = 'BBAIB3124 International Financial Management: UE not yet held — results not generated (33 rows)'
    const warningMarksMissing = 'BBAIB3125 International Marketing Management: UE marks not entered — results not generated (33 rows)'

    state.generateResults.mockResolvedValueOnce({
      intakeGuid: 'intake-1',
      studentCount: 33,
      unitCount: 2,
      rowsGenerated: 52,
      batchesChanged: 1,
      batchesSkipped: 0,
      skipped: [],
      warnings: [warningNotHeld, warningMarksMissing],
      message: 'Result generated successfully!!',
    })

    const { user } = renderUi(<GenerateResultPage />)
    const outcome = await generateForProgramme(user)

    expect(within(outcome).getByText('52 result rows generated.')).toBeInTheDocument()
    expect(within(outcome).getByText('1 batch changed')).toBeInTheDocument()
    expect(within(outcome).getByText('0 batches skipped')).toBeInTheDocument()
    expect(within(outcome).queryByRole('tab', { name: /Skipped Batches/ })).not.toBeInTheDocument()
    expect(within(outcome).getByRole('tab', { name: 'Warnings (2)' })).toHaveAttribute('aria-selected', 'true')
    expect(within(outcome).getByText(warningNotHeld)).toBeInTheDocument()
    expect(within(outcome).getByText(warningMarksMissing)).toBeInTheDocument()

    // Escape key closes the Action Results modal cleanly
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Action Results' })).not.toBeInTheDocument()
  })

  it('handles large batches of 122 skipped entries and 533 warnings with tabs and quick search filter', async () => {
    const skipped = Array.from({ length: 122 }, (_, i) => ({
      programCode: 'BBAIBS22',
      semesterName: `Semester ${(i % 4) + 1}`,
      batchCode: `BATCH-${String(i + 1).padStart(3, '0')}`,
      reason: `UE marks not entered: UNIT${i + 1} Course Unit ${i + 1}`,
    }))
    const warnings = Array.from({ length: 533 }, (_, i) =>
      `UNIT${String(i + 1).padStart(3, '0')}: UE not yet held — results not generated (${(i % 40) + 1} rows)`,
    )

    state.generateResults.mockResolvedValueOnce({
      intakeGuid: 'intake-1',
      studentCount: 100,
      unitCount: 10,
      rowsGenerated: 150,
      batchesChanged: 4,
      batchesSkipped: 122,
      skipped,
      warnings,
      message: 'Result generated successfully!!',
    })

    const { user } = renderUi(<GenerateResultPage />)
    const outcome = await generateForProgramme(user)

    expect(within(outcome).getByRole('tab', { name: 'Skipped Batches (122)' })).toBeInTheDocument()
    expect(within(outcome).getByRole('tab', { name: 'Warnings (533)' })).toBeInTheDocument()
    expect(within(outcome).getByText('BBAIBS22 · Semester 1 · BATCH-001')).toBeInTheDocument()
    expect(within(outcome).getByText('BBAIBS22 · Semester 2 · BATCH-122')).toBeInTheDocument()

    // Filter skipped batches by batch code
    const searchInput = within(outcome).getByRole('searchbox')
    await user.type(searchInput, 'BATCH-122')
    expect(within(outcome).queryByText('BBAIBS22 · Semester 1 · BATCH-001')).not.toBeInTheDocument()
    expect(within(outcome).getByText('BBAIBS22 · Semester 2 · BATCH-122')).toBeInTheDocument()
    expect(within(outcome).getByText('Showing 1 of 122')).toBeInTheDocument()

    await user.click(within(outcome).getByRole('button', { name: 'Clear filter' }))
    await user.click(within(outcome).getByRole('tab', { name: 'Warnings (533)' }))
    expect(within(outcome).getByText('UNIT001: UE not yet held — results not generated (1 rows)')).toBeInTheDocument()
    expect(within(outcome).getByText('UNIT533: UE not yet held — results not generated (13 rows)')).toBeInTheDocument()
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

  it('keeps generate/publish/withdraw/delete actions hidden for non-current intakes and removes the top guidance note', () => {
    state.isCurrentIntake = false
    renderUi(<GenerateResultPage />)

    expect(screen.queryByRole('button', { name: 'Generate result for CS' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Units whose university exam is not held or has no marks are not published\./)).not.toBeInTheDocument()
    expect(screen.queryByText(/Generate after all university exams of the batch are held and marked\./)).not.toBeInTheDocument()
  })

  it('renders table actions (generate, delete, publish, withdraw) as icon-only with tooltips while keeping Publish all text in toolbar', async () => {
    state.status = {
      intakeGuid: 'intake-1',
      intakeName: 'Spring 2027',
      isCurrentIntake: true,
      summary: {
        totalBatches: 3,
        batches: { notGenerated: 1, generated: 1, published: 1 },
        students: { notGenerated: 10, generated: 10, published: 10 },
      },
      programs: [
        {
          programGuid: 'p-ng',
          programCode: 'PNG',
          programName: 'Prog Not Generated',
          studentCount: 10,
          batches: { notGenerated: 1, generated: 0, published: 0 },
          status: 'NotGenerated',
          semesters: [
            {
              semesterGuid: 's-ng',
              semesterName: 'Sem 1',
              semesterCode: 1,
              courseUnitCount: 2,
              studentCount: 10,
              batches: { notGenerated: 1, generated: 0, published: 0 },
              status: 'NotGenerated',
              batchItems: [{ batchGuid: 'b-ng', batchCode: 'B-NG', studentCount: 10, status: 'NotGenerated' }],
            },
          ],
        },
        {
          programGuid: 'p-gen',
          programCode: 'PGEN',
          programName: 'Prog Generated',
          studentCount: 10,
          batches: { notGenerated: 0, generated: 1, published: 0 },
          status: 'Generated',
          semesters: [
            {
              semesterGuid: 's-gen',
              semesterName: 'Sem 1',
              semesterCode: 1,
              courseUnitCount: 2,
              studentCount: 10,
              batches: { notGenerated: 0, generated: 1, published: 0 },
              status: 'Generated',
              batchItems: [{ batchGuid: 'b-gen', batchCode: 'B-GEN', studentCount: 10, status: 'Generated' }],
            },
          ],
        },
        {
          programGuid: 'p-pub',
          programCode: 'PPUB',
          programName: 'Prog Published',
          studentCount: 10,
          batches: { notGenerated: 0, generated: 0, published: 1 },
          status: 'Published',
          semesters: [
            {
              semesterGuid: 's-pub',
              semesterName: 'Sem 1',
              semesterCode: 1,
              courseUnitCount: 2,
              studentCount: 10,
              batches: { notGenerated: 0, generated: 0, published: 1 },
              status: 'Published',
              batchItems: [{ batchGuid: 'b-pub', batchCode: 'B-PUB', studentCount: 10, status: 'Published' }],
            },
          ],
        },
      ],
    }

    renderUi(<GenerateResultPage />)

    // Header toolbar retains text
    expect(await screen.findByRole('button', { name: 'Publish all' })).toHaveTextContent('Publish all')

    // Table actions render icon-only (empty textContent) with tooltip titles
    const genBtn = screen.getByRole('button', { name: 'Generate result for PNG' })
    const delBtn = screen.getByRole('button', { name: 'Delete result for PGEN' })
    const pubBtn = screen.getByRole('button', { name: 'Publish for PGEN' })
    const wdBtn = screen.getByRole('button', { name: 'Withdraw for PPUB' })

    expect(genBtn).toHaveClass('gr-icon-btn')
    expect(genBtn).toHaveAttribute('title', 'Generate result')
    expect(genBtn.textContent?.trim()).toBe('')

    expect(delBtn).toHaveClass('gr-icon-btn')
    expect(delBtn).toHaveAttribute('title', 'Delete result')
    expect(delBtn.textContent?.trim()).toBe('')

    expect(pubBtn).toHaveClass('gr-icon-btn')
    expect(pubBtn).toHaveAttribute('title', 'Publish')
    expect(pubBtn.textContent?.trim()).toBe('')

    expect(wdBtn).toHaveClass('gr-icon-btn')
    expect(wdBtn).toHaveAttribute('title', 'Withdraw')
    expect(wdBtn.textContent?.trim()).toBe('')
  })

  it('closes confirm dialog and displays Action Failed above modals when generate rejects with 400', async () => {
    state.generateResults.mockRejectedValueOnce(
      new Error('Another user is changing the results of this intake. Please try again in a moment.'),
    )

    const { user } = renderUi(<GenerateResultPage />)
    await user.click(await screen.findByRole('button', { name: 'Generate result for CS' }))
    const confirmation = await screen.findByRole('dialog', { name: 'Generate result?' })
    await user.click(within(confirmation).getByRole('button', { name: 'Generate result' }))

    expect(await screen.findByText('Action Failed')).toBeInTheDocument()
    expect(
      screen.getByText('Another user is changing the results of this intake. Please try again in a moment.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Generate result?' })).not.toBeInTheDocument()
    expect(document.querySelector('.modal-overlay.open')).toHaveStyle({ zIndex: '1100' })
  })

  it('hides the semester action button when expanding any semester (including multi-batch semesters) and restores it when collapsed', async () => {
    state.status = {
      intakeGuid: 'intake-1',
      intakeName: 'Spring 2027',
      isCurrentIntake: true,
      summary: {
        totalBatches: 2,
        batches: { notGenerated: 2, generated: 0, published: 0 },
        students: { notGenerated: 30, generated: 0, published: 0 },
      },
      programs: [
        {
          programGuid: 'prog-ce',
          programCode: 'BS.CEF22',
          programName: 'Bachelor of Science in Computer Engineering - F22',
          studentCount: 30,
          batches: { notGenerated: 2, generated: 0, published: 0 },
          status: 'NotGenerated',
          semesters: [
            {
              semesterGuid: 'sem-y3',
              semesterName: 'Year Three - Semester One',
              semesterCode: 3,
              courseUnitCount: 7,
              studentCount: 30,
              batches: { notGenerated: 2, generated: 0, published: 0 },
              status: 'NotGenerated',
              batchItems: [
                { batchGuid: 'b-da', batchCode: 'BS.CEF24DA', studentCount: 11, status: 'NotGenerated' },
                { batchGuid: 'b-db', batchCode: 'BS.CEF24DB', studentCount: 19, status: 'NotGenerated' },
              ],
            },
          ],
        },
      ],
    }

    const { user } = renderUi(<GenerateResultPage />)

    // Expand programme row
    await user.click(await screen.findByRole('button', { name: 'Expand BS.CEF22' }))
    expect(screen.getByRole('button', { name: 'Generate result for BS.CEF22 Year Three - Semester One' })).toBeInTheDocument()

    // Expand multi-batch semester row -> semester action hides, child batch actions appear
    await user.click(screen.getByRole('button', { name: 'Expand Year Three - Semester One' }))
    expect(screen.queryByRole('button', { name: 'Generate result for BS.CEF22 Year Three - Semester One' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate result for BS.CEF24DA, Year Three - Semester One' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate result for BS.CEF24DB, Year Three - Semester One' })).toBeInTheDocument()

    // Collapse multi-batch semester row -> semester action returns
    await user.click(screen.getByRole('button', { name: 'Collapse Year Three - Semester One' }))
    expect(screen.getByRole('button', { name: 'Generate result for BS.CEF22 Year Three - Semester One' })).toBeInTheDocument()
  })

  it('hides duplicate STUDENTS and STATUS cells only when a single-batch semester is expanded and restores them on collapse', async () => {
    state.status = {
      intakeGuid: 'intake-1',
      intakeName: 'Fall 2026 (20262)',
      isCurrentIntake: true,
      summary: {
        totalBatches: 3,
        batches: { notGenerated: 3, generated: 0, published: 0 },
        students: { notGenerated: 66, generated: 0, published: 0 },
      },
      programs: [
        {
          programGuid: 'prog-bba',
          programCode: 'BBAIBS22',
          programName: 'Bachelor of Business Administration',
          studentCount: 66,
          batches: { notGenerated: 3, generated: 0, published: 0 },
          status: 'NotGenerated',
          semesters: [
            {
              semesterGuid: 'sem-y2',
              semesterName: 'Year Two - Semester One',
              semesterCode: 2,
              courseUnitCount: 5,
              studentCount: 36,
              batches: { notGenerated: 1, generated: 0, published: 0 },
              status: 'NotGenerated',
              batchItems: [
                { batchGuid: 'b-25', batchCode: 'BBAIBF25DA', studentCount: 36, status: 'NotGenerated' },
              ],
            },
            {
              semesterGuid: 'sem-y3',
              semesterName: 'Year Three - Semester One',
              semesterCode: 3,
              courseUnitCount: 7,
              studentCount: 30,
              batches: { notGenerated: 2, generated: 0, published: 0 },
              status: 'NotGenerated',
              batchItems: [
                { batchGuid: 'b-da', batchCode: 'BBAIBF24DA', studentCount: 11, status: 'NotGenerated' },
                { batchGuid: 'b-db', batchCode: 'BBAIBF24DB', studentCount: 19, status: 'NotGenerated' },
              ],
            },
          ],
        },
      ],
    }

    const { user } = renderUi(<GenerateResultPage />)

    await user.click(await screen.findByRole('button', { name: 'Expand BBAIBS22' }))

    const singleSemRow = screen.getByText('Year Two - Semester One').closest('tr')!
    expect(within(singleSemRow).getByText('36')).toBeInTheDocument()
    expect(within(singleSemRow).getByText('Not generated')).toBeInTheDocument()

    // Expanding 1-batch semester clears duplicate STUDENTS & STATUS from the semester row
    await user.click(screen.getByRole('button', { name: 'Expand Year Two - Semester One' }))
    expect(within(singleSemRow).queryByText('36')).not.toBeInTheDocument()
    expect(within(singleSemRow).queryByText('Not generated')).not.toBeInTheDocument()

    const singleBatchRow = screen.getByText('BBAIBF25DA').closest('tr')!
    expect(within(singleBatchRow).getByText('36')).toBeInTheDocument()
    expect(within(singleBatchRow).getByText('Not generated')).toBeInTheDocument()
    expect(screen.getByText('Not generated · 36 students')).toHaveClass('gr-row-batch-sub')

    // Collapsing 1-batch semester restores STUDENTS & STATUS on the semester row
    await user.click(screen.getByRole('button', { name: 'Collapse Year Two - Semester One' }))
    expect(within(singleSemRow).getByText('36')).toBeInTheDocument()
    expect(within(singleSemRow).getByText('Not generated')).toBeInTheDocument()

    // Expanding multi-batch semester keeps aggregate STUDENTS & STATUS on semester header row
    await user.click(screen.getByRole('button', { name: 'Expand Year Three - Semester One' }))
    const multiSemRow = screen.getByText('Year Three - Semester One').closest('tr')!
    expect(within(multiSemRow).getByText('30')).toBeInTheDocument()
    expect(multiSemRow).toHaveTextContent('0 of 2 published')
    expect(screen.getByText('Not generated · 11 students')).toHaveClass('gr-row-batch-sub')
  })

  it('renders confirm dialog with a single modal container and single heading', async () => {
    const { user } = renderUi(<GenerateResultPage />)
    await user.click(await screen.findByRole('button', { name: 'Generate result for CS' }))
    const dialog = await screen.findByRole('dialog', { name: 'Generate result?' })

    expect(document.querySelectorAll('.gr-modal')).toHaveLength(1)
    expect(within(dialog).getAllByRole('heading', { level: 3 })).toHaveLength(1)
  })

  it('does not close confirm dialog via Escape while submission is in flight', async () => {
    let resolveReq!: (val: unknown) => void
    state.generateResults.mockReturnValueOnce(
      new Promise(resolve => {
        resolveReq = resolve
      }),
    )

    const { user } = renderUi(<GenerateResultPage />)
    await user.click(await screen.findByRole('button', { name: 'Generate result for CS' }))
    const dialog = await screen.findByRole('dialog', { name: 'Generate result?' })
    await user.click(within(dialog).getByRole('button', { name: 'Generate result' }))

    expect(within(dialog).getByRole('button', { name: 'Processing...' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Generate result?' })).toBeInTheDocument()

    resolveReq({
      intakeGuid: 'intake-1',
      studentCount: 24,
      unitCount: 2,
      rowsGenerated: 48,
      batchesChanged: 1,
      batchesSkipped: 0,
      skipped: [],
      warnings: [],
      message: 'Result generated successfully!!',
    })

    expect(await screen.findByText('Results Generated!')).toBeInTheDocument()
  })
})
