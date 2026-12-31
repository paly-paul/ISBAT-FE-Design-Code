import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GraduateTranscriptPrintPage from '@/app/assessment/graduate-transcript/print/page'
import { renderUi } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  saveBlob: vi.fn(),
  printPdf: vi.fn(),
  printAllPdf: vi.fn(),
  refetchList: vi.fn(),
  listResult: {
    data: undefined as Array<{
      transcriptGuid: string
      studentGuid: string
      studentNumber: string | null
      studentName: string | null
      registrationType: number | null
    }> | undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null as unknown,
  },
  lastListParams: null as {
    academicIntakeGuid: string
    programGroupGuid: string
    registrationType: number
  } | null,
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => ({
    get: true,
    print: true,
  }),
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'intk-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: true },
      { intakeGuid: 'intk-20222', intakeCode: 20222, description: 'Summer 2022', currentIntake: false, currentAdmissionIntake: false },
      { intakeGuid: 'intk-20221', intakeCode: 20221, description: 'Spring 2022', currentIntake: false, currentAdmissionIntake: false },
      { intakeGuid: 'intk-20212', intakeCode: 20212, description: 'Summer 2021', currentIntake: false, currentAdmissionIntake: false },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/admission/useRegistrarDesk', () => ({
  useRegistrationTypes: () => ({
    data: [
      { intType: 1, registrationTypeGuid: 'rt-1', registrationType: 'Regular' },
      { intType: 2, registrationTypeGuid: 'rt-2', registrationType: 'Lateral Entry' },
      { intType: 3, registrationTypeGuid: 'rt-3', registrationType: 'Credit Exemption' },
      { intType: 4, registrationTypeGuid: 'rt-4', registrationType: 'Existing Students' },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/assessment/useGraduateTranscript', () => ({
  useProgramGroupsDropdown: () => ({
    data: [
      { value: 'pg-mba', label: 'Master of Business Administration' },
      { value: 'pg-bscit', label: 'Bachelor of Science in Information Technology' },
    ],
    isLoading: false,
  }),
  useGraduateTranscriptPrintList: (params: typeof state.lastListParams, enabled: boolean) => {
    if (enabled && params) {
      state.lastListParams = params
    }
    return {
      data: enabled ? state.listResult.data : undefined,
      isLoading: enabled ? state.listResult.isLoading : false,
      isFetching: enabled ? state.listResult.isFetching : false,
      isError: enabled ? state.listResult.isError : false,
      error: enabled ? state.listResult.error : null,
      refetch: state.refetchList,
    }
  },
  useDownloadGraduateTranscriptPrintPdf: () => ({
    isPending: false,
    mutate: (guid: string, opts?: { onSuccess?: (res: { blob: Blob; filename: string | null }) => void; onError?: (err: unknown) => void; onSettled?: () => void }) => {
      Promise.resolve(state.printPdf(guid))
        .then(res => opts?.onSuccess?.(res))
        .catch(err => opts?.onError?.(err))
        .finally(() => opts?.onSettled?.())
    },
  }),
  useDownloadGraduateTranscriptPrintAllPdf: () => ({
    isPending: false,
    mutate: (params: NonNullable<typeof state.lastListParams>, opts?: { onSuccess?: (res: { blob: Blob; filename: string | null }) => void; onError?: (err: unknown) => void }) => {
      Promise.resolve(state.printAllPdf(params))
        .then(res => opts?.onSuccess?.(res))
        .catch(err => opts?.onError?.(err))
    },
  }),
  useDownloadGraduateTranscriptPdf: () => ({
    isPending: false,
    mutateAsync: vi.fn(),
  }),
  useGraduateTranscriptPrintSearch: () => ({
    data: undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useGenerateGraduateTranscripts: () => ({
    isPending: false,
    mutateAsync: vi.fn(),
  }),
}))

vi.mock('@/lib/xlsx', () => ({
  saveBlob: (...args: unknown[]) => state.saveBlob(...args),
}))

describe('GraduateTranscriptPrintPage', () => {

  beforeEach(() => {
    state.saveBlob.mockReset()
    state.printPdf.mockReset()
    state.printAllPdf.mockReset()
    state.refetchList.mockReset()
    state.lastListParams = null
    state.listResult = {
      data: [
        {
          transcriptGuid: 'tg-1',
          studentGuid: 'stu-1',
          studentNumber: '012221279',
          studentName: 'JANE DOE SAMPLE',
          registrationType: 1,
        },
        {
          transcriptGuid: 'tg-2',
          studentGuid: 'stu-2',
          studentNumber: '012221280',
          studentName: 'JOHN PAUL SAMPLE',
          registrationType: 1,
        },
      ],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
    }
  })

  it('filters intakes above 20221, pre-selects currentIntake, and excludes Registration Type 4', async () => {
    const { user } = renderUi(<GraduateTranscriptPrintPage />)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()

    // Current intake (> 20221) is pre-selected in the Academic Session picker.
    const intakeTrigger = screen.getByRole('button', { name: /Fall 2026 \(20262\)/ })
    await user.click(intakeTrigger)

    expect(screen.getByText('Summer 2022 (20222)')).toBeInTheDocument()
    expect(screen.queryByText('Spring 2022 (20221)')).not.toBeInTheDocument()
    expect(screen.queryByText('Summer 2021 (20212)')).not.toBeInTheDocument()

    // Registration Type excludes id 4 ("Existing Students").
    await user.click(screen.getByRole('button', { name: 'Select Registration Type' }))
    expect(screen.getByText('Regular')).toBeInTheDocument()
    expect(screen.getByText('Lateral Entry')).toBeInTheDocument()
    expect(screen.getByText('Credit Exemption')).toBeInTheDocument()
    expect(screen.queryByText('Existing Students')).not.toBeInTheDocument()
  })

  it('loads students, populates Programme client-side, prints one & prints all, and searches rows', async () => {
    const singleBlob = new Blob(['single'], { type: 'application/pdf' })
    const allBlob = new Blob(['merged'], { type: 'application/pdf' })
    state.printPdf.mockResolvedValueOnce({
      blob: singleBlob,
      filename: 'graduate-transcript-full_tg1.pdf',
    })
    state.printAllPdf.mockResolvedValueOnce({
      blob: allBlob,
      filename: 'graduate-transcripts_1.pdf',
    })

    const { user } = renderUi(<GraduateTranscriptPrintPage />)

    const loadBtn = screen.getByRole('button', { name: 'Load Students' })
    const printAllBtn = screen.getByRole('button', { name: 'Print All' })
    expect(loadBtn).toBeDisabled()
    expect(printAllBtn).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Select Programme' }))
    await user.click(screen.getByText('Master of Business Administration'))

    await user.click(screen.getByRole('button', { name: 'Select Registration Type' }))
    await user.click(screen.getByText('Regular'))

    expect(loadBtn).toBeEnabled()
    await user.click(loadBtn)

    expect(state.lastListParams).toEqual({
      academicIntakeGuid: 'intk-20262',
      programGroupGuid: 'pg-mba',
      registrationType: 1,
    })

    const table = screen.getByRole('table')
    expect(within(table).getByText('012221279')).toBeInTheDocument()
    expect(within(table).getByText('JANE DOE SAMPLE')).toBeInTheDocument()
    expect(within(table).getByText('JOHN PAUL SAMPLE')).toBeInTheDocument()
    // Programme column is populated from the selected Programme group label.
    expect(within(table).getAllByText('Master of Business Administration')).toHaveLength(2)

    // Client-side search filters loaded students.
    await user.type(screen.getByLabelText('Search loaded students'), '012221280')
    expect(within(table).queryByText('JANE DOE SAMPLE')).not.toBeInTheDocument()
    expect(within(table).getByText('JOHN PAUL SAMPLE')).toBeInTheDocument()

    // Single Print PDF
    await user.click(screen.getByRole('button', { name: 'Print graduate transcript for JOHN PAUL SAMPLE' }))
    await waitFor(() => {
      expect(state.printPdf).toHaveBeenCalledWith('tg-2')
      expect(state.saveBlob).toHaveBeenCalledWith(singleBlob, 'graduate-transcript-full_tg1.pdf')
    })
    expect(await screen.findByText('Graduate Transcript Downloaded')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))

    // Print All
    expect(printAllBtn).toBeEnabled()
    await user.click(printAllBtn)
    await waitFor(() => {
      expect(state.printAllPdf).toHaveBeenCalledWith({
        academicIntakeGuid: 'intk-20262',
        programGroupGuid: 'pg-mba',
        registrationType: 1,
      })
      expect(state.saveBlob).toHaveBeenCalledWith(allBlob, 'graduate-transcripts_1.pdf')
    })
    expect(await screen.findByText('Graduate Transcripts Downloaded')).toBeInTheDocument()
  })

  it('shows failure popup when Print All fails', async () => {
    state.printAllPdf.mockRejectedValueOnce({
      message: 'None of the transcripts could be printed. Please try again.',
    })

    const { user } = renderUi(<GraduateTranscriptPrintPage />)

    await user.click(screen.getByRole('button', { name: 'Select Programme' }))
    await user.click(screen.getByText('Master of Business Administration'))
    await user.click(screen.getByRole('button', { name: 'Select Registration Type' }))
    await user.click(screen.getByText('Regular'))
    await user.click(screen.getByRole('button', { name: 'Load Students' }))

    await user.click(screen.getByRole('button', { name: 'Print All' }))

    expect(await screen.findByText('Print All Failed')).toBeInTheDocument()
    expect(screen.getByText('None of the transcripts could be printed. Please try again.')).toBeInTheDocument()
  })

  it('Cancel clears the grid and resets Programme while preserving Academic Session and Registration Type', async () => {
    const { user } = renderUi(<GraduateTranscriptPrintPage />)

    await user.click(screen.getByRole('button', { name: 'Select Programme' }))
    await user.click(screen.getByText('Master of Business Administration'))
    await user.click(screen.getByRole('button', { name: 'Select Registration Type' }))
    await user.click(screen.getByText('Lateral Entry'))

    await user.click(screen.getByRole('button', { name: 'Load Students' }))
    expect(screen.getByText('JANE DOE SAMPLE')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    // Grid is cleared and Print All is disabled again.
    expect(screen.queryByText('JANE DOE SAMPLE')).not.toBeInTheDocument()
    expect(screen.getByText('No students loaded')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print All' })).toBeDisabled()

    // Programme dropdown reset back to placeholder.
    expect(screen.getByRole('button', { name: 'Select Programme' })).toBeInTheDocument()

    // Academic Session and Registration Type stay selected.
    expect(screen.getByRole('button', { name: /Fall 2026 \(20262\)/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Lateral Entry/ })).toBeInTheDocument()
  })

  it('shows the backend error message instead of an empty state when print/list fails', async () => {
    state.listResult = {
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: { message: 'This academic session has no exam month and year set.' },
    }

    const { user } = renderUi(<GraduateTranscriptPrintPage />)

    await user.click(screen.getByRole('button', { name: 'Select Programme' }))
    await user.click(screen.getByText('Master of Business Administration'))
    await user.click(screen.getByRole('button', { name: 'Select Registration Type' }))
    await user.click(screen.getByText('Regular'))
    await user.click(screen.getByRole('button', { name: 'Load Students' }))

    expect(screen.getByText('This academic session has no exam month and year set.')).toBeInTheDocument()
    expect(screen.queryByText('No graduate transcripts found')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print All' })).toBeDisabled()
  })
})
