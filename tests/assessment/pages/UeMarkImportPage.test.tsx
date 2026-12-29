import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UeMarkImportPage from '@/app/assessment/ue-mark-import/page'
import { fakeMutation, pickOptionFor, renderUi } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  rawPermissions: { preview: true, import: true, download: true } as Record<string, boolean>,
  permissions: { preview: true, import: true, add: true, download: true } as Record<string, boolean>,
  downloadMut: null as unknown as ReturnType<typeof fakeMutation>,
  sheetsMut: null as unknown as ReturnType<typeof fakeMutation>,
  previewMut: null as unknown as ReturnType<typeof fakeMutation>,
  importMut: null as unknown as ReturnType<typeof fakeMutation>,
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => state.permissions,
  useRawPagePermissions: () => state.rawPermissions,
}))

vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({
    data: [{ programGuid: 'prog-1', programCode: 'BBAIBS22', programName: 'Bachelor of Business Administration' }],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/academic/useSemesters', () => ({
  useSemestersForProgram: (_programGuid: string | null, enabled: boolean) => ({
    data: enabled ? [{ semesterGuid: 'sem-1', semName: 'Year Two - Semester Two' }] : undefined,
    isLoading: false,
  }),
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [{ intakeGuid: 'intake-1', intakeCode: 20262, description: 'Fall 2026', currentIntake: true }],
    isLoading: false,
  }),
  useCurrentAcademicIntake: () => ({
    data: { intakeGuid: 'intake-1', intakeCode: 20262, description: 'Fall 2026', currentIntake: true },
  }),
}))

vi.mock('@/hooks/assessment/useUeMarkImport', () => ({
  useUeMarkImportUnits: (_programGuid: string, _semesterGuid: string, enabled: boolean) => ({
    data: enabled
      ? [{ courseUnitGuid: 'unit-1', courseUnitCode: 'BBAIB2221', courseUnitName: 'Global Strategic Management', unitType: 1 }]
      : undefined,
    isLoading: false,
    isFetching: false,
  }),
  useUeMarkImportExam: (_p: string, _s: string, _u: string, _i: string, _t: number, enabled: boolean) => ({
    data: enabled
      ? {
          universityExamGuid: 'exam-1',
          layout: 0,
          maxMarks: {
            sectionAMax: 20,
            sectionBMax: 60,
            sectionCMax: 20,
            recordMax: null,
            codingMax: null,
            outputMax: null,
            vivaMax: null,
            synopsisMax: null,
            reviewMax: null,
            methodologyMax: null,
            analysisMax: null,
          },
          examRuleTotalMark: 100,
          isVerified: false,
        }
      : undefined,
    isLoading: false,
    isFetching: false,
    error: null,
  }),
  useDownloadUeMarkImportTemplate: () => state.downloadMut,
  useUeMarkImportSheets: () => state.sheetsMut,
  useUeMarkImportPreview: () => state.previewMut,
  useUeMarkImportImport: () => state.importMut,
}))

const samplePreviewRows = [
  {
    slNo: '1',
    matchingCode: '55055063',
    studentGuid: 'std-1',
    regNo: '012250001',
    studentName: 'Student One',
    sectionAMark: 20,
    sectionBMark: 60,
    sectionCMark: 20,
    recordMark: null,
    codingMark: null,
    outputMark: null,
    vivaMark: null,
    synopsisMark: null,
    reviewMark: null,
    methodologyMark: null,
    analysisMark: null,
  },
]

async function selectExamAndUploadFile(user: ReturnType<typeof renderUi>['user']) {
  await pickOptionFor(user, 'Programme', 'BBAIBS22 — Bachelor of Business Administration')
  await pickOptionFor(user, 'Semester', 'Year Two - Semester Two')
  await pickOptionFor(user, 'Course Unit', 'BBAIB2221 — Global Strategic Management')

  const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
  const xlsx = new File(['dummy'], 'UE_Mark_Import_Template.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  fireEvent.change(fileInput, { target: { files: [xlsx] } })
}

describe('UeMarkImportPage (/assessment/ue-mark-import)', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    state.rawPermissions = { preview: true, import: true, download: true }
    state.permissions = { preview: true, import: true, add: true, download: true }
    state.downloadMut = fakeMutation()
    state.sheetsMut = fakeMutation()
    state.previewMut = fakeMutation()
    state.importMut = fakeMutation()

    state.sheetsMut.succeedWith(['Theory_Template_20261228'])
    state.previewMut.succeedWith(samplePreviewRows)
    state.importMut.succeedWith({ success: true, message: 'Marks Saved successfully......!' })
  })

  it('hides Save & Import before preview and shows it below the Preview Marks table after preview succeeds', async () => {
    const { user } = renderUi(<UeMarkImportPage />)

    // Before file upload and before Preview is clicked, Save & Import is hidden
    expect(screen.queryByRole('button', { name: /Save & Import/i })).not.toBeInTheDocument()

    await selectExamAndUploadFile(user)
    expect(screen.queryByRole('button', { name: /Save & Import/i })).not.toBeInTheDocument()

    // File Upload card only holds Preview, Cancel, and Template Download
    const uploadCard = screen.getByText('File Upload').closest('.card') as HTMLElement
    expect(within(uploadCard).getByRole('button', { name: 'Preview' })).toBeEnabled()
    expect(within(uploadCard).queryByRole('button', { name: /Save & Import/i })).not.toBeInTheDocument()

    // Click Preview -> Preview Marks table loads and Save & Import renders below the table inside the same card
    await user.click(within(uploadCard).getByRole('button', { name: 'Preview' }))
    await user.click(await screen.findByRole('button', { name: 'Close' }))

    const previewHeading = screen.getByText('Preview Marks (1 records)')
    const previewCard = previewHeading.closest('.card') as HTMLElement
    const table = within(previewCard).getByRole('table')
    const saveBtn = within(previewCard).getByRole('button', { name: 'Save & Import' })

    expect(saveBtn).toBeEnabled()
    // Verify Save & Import appears after the preview table in document order
    expect(table.compareDocumentPosition(saveBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(uploadCard).queryByRole('button', { name: /Save & Import/i })).not.toBeInTheDocument()

    // Clicking Save & Import imports the previewed marks and clears the preview/button on success
    await user.click(saveBtn)
    expect(state.importMut.mutate).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Import Successful')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save & Import' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Preview Marks/)).not.toBeInTheDocument()
  })

  it('keeps Save & Import hidden when preview returns 0 records, fails validation, or is cancelled', async () => {
    state.previewMut.succeedWith([])
    const { user } = renderUi(<UeMarkImportPage />)

    await selectExamAndUploadFile(user)
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    await user.click(await screen.findByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('button', { name: 'Save & Import' })).not.toBeInTheDocument()

    // Failed preview also keeps Save & Import hidden
    state.previewMut.failWith('Validation failed')
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    await user.click(await screen.findByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('button', { name: 'Save & Import' })).not.toBeInTheDocument()

    // Load valid preview then Cancel -> Save & Import disappears
    state.previewMut.succeedWith(samplePreviewRows)
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    await user.click(await screen.findByRole('button', { name: 'Close' }))
    expect(screen.getByRole('button', { name: 'Save & Import' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('button', { name: 'Save & Import' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Preview Marks/)).not.toBeInTheDocument()
  })

  it('does not render Save & Import after preview when user lacks import permission', async () => {
    state.rawPermissions = { preview: true, import: false, download: false }
    state.permissions = { preview: true, import: false, add: false, download: false }

    const { user } = renderUi(<UeMarkImportPage />)
    await selectExamAndUploadFile(user)
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    await user.click(await screen.findByRole('button', { name: 'Close' }))

    expect(screen.getByText('Preview Marks (1 records)')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save & Import' })).not.toBeInTheDocument()
  })
})
