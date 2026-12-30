import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UeMarkImportPage from '@/app/assessment/ue-mark-import/page'
import { fakeMutation, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const defaultIntakes = [
  { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
  { intakeGuid: 'int-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
  { intakeGuid: 'int-20261', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
  { intakeGuid: 'int-20252', intakeCode: 20252, description: 'Fall 2025', currentIntake: false, currentAdmissionIntake: false },
]

const defaultScheduledUnits = [
  {
    courseUnitGuid: 'unit-1',
    unitCode: 'BBAIB2221',
    unitName: 'Global Strategic Management',
    programGuid: 'prog-1',
    programName: 'Bachelor of Business Administration',
    semesterGuid: 'sem-1',
    semesterName: 'Year Two - Semester Two',
    theoryExamGuid: 'exam-1',
    practicalExamGuid: null,
  },
  {
    courseUnitGuid: 'cu-shared',
    unitCode: 'CSC1101',
    unitName: 'Programming Fundamentals',
    programGuid: 'prog-cs',
    programName: 'Bachelor of Science in Computer Science',
    semesterGuid: 'sem-cs-1',
    semesterName: 'Year One - Semester One',
    theoryExamGuid: 'exam-cs-th',
    practicalExamGuid: 'exam-cs-pr',
  },
  {
    courseUnitGuid: 'cu-shared',
    unitCode: 'CSC1101',
    unitName: 'Programming Fundamentals',
    programGuid: 'prog-it',
    programName: 'Bachelor of Information Technology',
    semesterGuid: 'sem-it-2',
    semesterName: 'Year One - Semester Two',
    theoryExamGuid: null,
    practicalExamGuid: 'exam-it-pr',
  },
]

const state = vi.hoisted(() => ({
  rawPermissions: { preview: true, import: true, download: true } as Record<string, boolean>,
  permissions: { preview: true, import: true, add: true, download: true } as Record<string, boolean>,
  intakes: [] as Array<{
    intakeGuid: string
    intakeCode: number
    description: string
    currentIntake: boolean
    currentAdmissionIntake?: boolean
  }>,
  scheduledUnits: [] as Array<{
    courseUnitGuid: string
    unitCode: string
    unitName: string
    programGuid: string
    programName: string
    semesterGuid: string
    semesterName: string
    theoryExamGuid: string | null
    practicalExamGuid: string | null
  }>,
  scheduledUnitsCalls: [] as Array<{ intakeGuid: string; enabled: boolean }>,
  examCalls: [] as Array<{ p: string; s: string; u: string; i: string; t: number; enabled: boolean }>,
  examError: null as unknown,
  downloadMut: null as unknown as ReturnType<typeof fakeMutation>,
  sheetsMut: null as unknown as ReturnType<typeof fakeMutation>,
  previewMut: null as unknown as ReturnType<typeof fakeMutation>,
  importMut: null as unknown as ReturnType<typeof fakeMutation>,
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => state.permissions,
  useRawPagePermissions: () => state.rawPermissions,
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: state.intakes,
    isLoading: false,
  }),
}))

vi.mock('@/hooks/assessment/useUeMarkImport', () => ({
  useUeMarkImportScheduledUnits: (intakeGuid: string, enabled: boolean) => {
    state.scheduledUnitsCalls.push({ intakeGuid, enabled })
    return {
      data: enabled && intakeGuid ? state.scheduledUnits : [],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
    }
  },
  useUeMarkImportExam: (p: string, s: string, u: string, i: string, t: number, enabled: boolean) => {
    if (enabled) state.examCalls.push({ p, s, u, i, t, enabled })
    return {
      data: enabled && !state.examError
        ? {
            universityExamGuid: t === 1 ? 'exam-cs-pr' : 'exam-1',
            layout: t === 1 ? 1 : 0,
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
      error: enabled ? state.examError : null,
    }
  },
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
  await pickOptionFor(user, 'Programme', 'Bachelor of Business Administration')
  await pickOptionFor(user, 'Semester', 'Year Two - Semester Two')
  await pickOptionFor(user, 'Course Unit', 'BBAIB2221 - Global Strategic Management')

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
    state.intakes = defaultIntakes
    state.scheduledUnits = defaultScheduledUnits
    state.scheduledUnitsCalls = []
    state.examCalls = []
    state.examError = null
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

  it('shows only Current and Previous intake options, defaulting to Current, and leaves intake empty without currentIntake', async () => {
    const { user } = renderUi(<UeMarkImportPage />)

    expect(shownIn('Academic Intake')).toBe('Fall 2026 (Current)')
    await user.click(screen.getByText('Fall 2026 (Current)'))
    expect(screen.getByText('Spring 2026')).toBeInTheDocument()
    expect(screen.queryByText(/Spring 2027/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Fall 2025/)).not.toBeInTheDocument()

    // Every enabled call to useUeMarkImportScheduledUnits must carry a non-empty intakeGuid
    expect(state.scheduledUnitsCalls.filter(c => c.enabled).every(c => Boolean(c.intakeGuid))).toBe(true)
  })

  it('leaves intake dropdown empty and does not fetch scheduled units when no intake is current', () => {
    state.intakes = [
      { intakeGuid: 'int-20271', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
      { intakeGuid: 'int-20261', intakeCode: 20261, description: 'Spring 2026', currentIntake: false, currentAdmissionIntake: false },
    ]
    renderUi(<UeMarkImportPage />)

    expect(state.scheduledUnitsCalls.some(c => c.enabled)).toBe(false)
    expect(shownIn('Academic Intake')).toBe('— Select Intake —')
  })

  it('supports Course Unit first selection, multi-program switching, part auto-selection, and Clear Selection', async () => {
    const { user } = renderUi(<UeMarkImportPage />)

    await pickOptionFor(user, 'Course Unit', 'CSC1101 - Programming Fundamentals')
    expect(shownIn('Programme')).toBe('Bachelor of Science in Computer Science')
    expect(shownIn('Semester')).toBe('Year One - Semester One')
    expect(screen.getByText('This unit is under 2 programs')).toBeInTheDocument()

    // Both Theory and Practical parts exist for prog-cs -> radio buttons visible, Theory selected
    expect(screen.getByRole('radio', { name: 'Theory' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Practical' }))
    await user.click(screen.getByRole('button', { name: /Template Download/i }))
    expect(state.downloadMut.mutate).toHaveBeenLastCalledWith('exam-cs-pr', expect.any(Object))
    await user.click(await screen.findByRole('button', { name: 'Close' }))

    // Switching Programme keeps CSC1101 selected, updates Semester, and auto-selects only Practical (theoryExamGuid is null)
    await pickOptionFor(user, 'Programme', 'Bachelor of Information Technology')
    expect(shownIn('Course Unit')).toBe('CSC1101 - Programming Fundamentals')
    expect(shownIn('Semester')).toBe('Year One - Semester Two')
    expect(screen.queryByRole('radio', { name: 'Theory' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Template Download/i }))
    expect(state.downloadMut.mutate).toHaveBeenLastCalledWith('exam-it-pr', expect.any(Object))
    await user.click(await screen.findByRole('button', { name: 'Close' }))

    // Clear Selection clears Programme, Semester, and Course Unit
    await user.click(screen.getByRole('button', { name: 'Clear Selection' }))
    expect(shownIn('Programme')).toBe('— Select Programme —')
    expect(shownIn('Semester')).toBe('Select Programme first')
    expect(shownIn('Course Unit')).toBe('— Select Course Unit —')
  })

  it('shows "No scheduled exams" when intake has zero scheduled units and surfaces backend errors[0] messages', async () => {
    state.scheduledUnits = []
    const { unmount } = renderUi(<UeMarkImportPage />)
    expect(screen.getAllByText('No scheduled exams').length).toBeGreaterThanOrEqual(1)
    unmount()

    state.scheduledUnits = defaultScheduledUnits
    state.examError = { message: 'Failed', errors: ['Attendance has not been taken for this exam yet.'] }
    const { user: user1, unmount: unmount1 } = renderUi(<UeMarkImportPage />)
    await pickOptionFor(user1, 'Course Unit', 'BBAIB2221 - Global Strategic Management')
    expect(screen.getByText('Attendance has not been taken for this exam yet.')).toBeInTheDocument()
    unmount1()

    state.examError = null
    const { user } = renderUi(<UeMarkImportPage />)
    await selectExamAndUploadFile(user)
    state.previewMut.failWith('Preview is available only after exam start time.')
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('Preview is available only after exam start time.')).toBeInTheDocument()
  })
})
