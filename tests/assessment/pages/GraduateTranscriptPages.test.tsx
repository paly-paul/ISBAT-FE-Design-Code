import { screen, waitFor } from '@testing-library/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GraduateTranscriptPage from '@/app/assessment/graduate-transcript/page'
import HecGraduateTranscriptPage from '@/app/assessment/hec-graduate-transcript/page'
import GraduateTranscriptCollectionPage from '@/app/assessment/graduate-transcript/collection/page'
import { renderUi } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  permissions: { get: true, generate: true, add: true, download: true } as Record<string, boolean>,
  pendingFn: vi.fn(),
  hecPendingFn: vi.fn(),
  generateFn: vi.fn(),
  collectionListFn: vi.fn(),
  downloadPdfFn: vi.fn(),
  recordCollectionFn: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/assessment/graduate-transcript',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => state.permissions,
  useRawPagePermissions: () => state.permissions,
  useMenuPagePermissions: () => null,
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'intk-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: false },
    ],
    isLoading: false,
  }),
  useCurrentAcademicIntake: () => ({
    data: { intakeGuid: 'intk-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true },
  }),
}))

vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({
    data: [{ programGuid: 'prog-1', programCode: 'BSIT', programName: 'BSc IT' }],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/assessment/useGraduateTranscript', () => ({
  useHecIntakesDropdown: () => ({
    data: [{ value: 'intk-20261', label: 'Spring 2026 (20261)' }],
    isLoading: false,
  }),
  useHecProgramsDropdown: () => ({
    data: [{ value: 'pg-hec', label: 'Higher Education Certificate (HEC)' }],
    isLoading: false,
  }),
  useGraduateTranscriptPending: (
    academicIntakeGuid: string | null,
    filterGuid: string | null | undefined,
    enabled = true,
    isHec = false,
  ) =>
    useQuery({
      queryKey: ['graduate-transcript-pending', isHec ? 'hec' : 'regular', academicIntakeGuid, filterGuid],
      queryFn: () => (isHec ? state.hecPendingFn(academicIntakeGuid, filterGuid) : state.pendingFn(academicIntakeGuid, filterGuid)),
      enabled: Boolean(enabled && academicIntakeGuid),
    }),
  useGraduateTranscriptPendingMulti: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useGenerateGraduateTranscripts: () =>
    useMutation({
      mutationFn: (req: unknown) => state.generateFn(req),
    }),
  useGraduateTranscriptCollectionList: (params: unknown, enabled = true) =>
    useQuery({
      queryKey: ['graduate-transcript-collection-list', params],
      queryFn: () => state.collectionListFn(params),
      enabled,
    }),
  useDownloadGraduateTranscriptPdf: () =>
    useMutation({
      mutationFn: (guid: string) => state.downloadPdfFn(guid),
    }),
  useRecordGraduateTranscriptCollection: () =>
    useMutation({
      mutationFn: (req: unknown) => state.recordCollectionFn(req),
    }),
}))

describe('Graduate Transcript, HEC & Collection Pages', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, generate: true, add: true, download: true }
    state.pendingFn.mockResolvedValue({
      items: [
        {
          studentGuid: 'stu-1',
          studentNumber: '012221001',
          studentName: 'ALICE SMITH',
          programGuid: 'prog-1',
          programCode: 'BSIT',
          programName: 'BSc IT',
        },
      ],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 10,
    })
    state.hecPendingFn.mockResolvedValue({
      items: [
        {
          studentGuid: 'hec-stu-1',
          studentNumber: '012250738',
          studentName: 'JANE HEC',
          programGuid: 'pg-hec',
          programCode: 'HEC',
          programName: 'Higher Education Certificate',
        },
      ],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 10,
    })
    state.collectionListFn.mockResolvedValue({
      items: [
        {
          transcriptGuid: 'tg-old-1',
          studentGuid: 'stu-old-1',
          studentNumber: '012200001',
          studentName: 'OLD GRADUATE',
          programCode: 'BSIT',
          programName: 'BSc IT',
          collectionDate: null,
          collectedByName: null,
          phone: null,
        },
      ],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 10,
    })
  })

  it('Graduate Transcript omits Exam Month & Exam Year inputs, generates without them, and keeps All Months/All Years on Generated tab', async () => {
    state.generateFn.mockResolvedValueOnce({ requested: 1, created: 1, refreshed: 0 })

    const { user } = renderUi(<GraduateTranscriptPage />)

    // Exam Month and Exam Year inputs must NOT exist on Pending Generation tab
    expect(screen.queryByText(/Exam Month/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Exam Year/i)).not.toBeInTheDocument()

    const checkbox = await screen.findByLabelText(/Select ALICE SMITH/i)
    await user.click(checkbox)
    await user.click(screen.getByRole('button', { name: /Generate selected \(1\)/i }))

    await waitFor(() => {
      expect(state.generateFn).toHaveBeenCalledWith({
        academicIntakeGuid: 'intk-20262',
        studentGuids: ['stu-1'],
      })
    })
    const sent = state.generateFn.mock.calls[0][0] as Record<string, unknown>
    expect(sent).not.toHaveProperty('examMonth')
    expect(sent).not.toHaveProperty('examYear')
    expect(await screen.findByText('Certificates Generated!')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))

    // Generated Certificates tab preserves All Months and All Years filters
    expect(screen.getByRole('button', { name: 'All Months' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'All Years' })).toBeInTheDocument()
  })

  it('surfaces backend 400 errors[0] on Generate failure verbatim', async () => {
    state.generateFn.mockRejectedValueOnce({
      status: 400,
      errors: ['This academic session has no exam month and year set.'],
    })

    const { user } = renderUi(<GraduateTranscriptPage />)
    await user.click(await screen.findByLabelText(/Select ALICE SMITH/i))
    await user.click(screen.getByRole('button', { name: /Generate selected \(1\)/i }))

    expect(await screen.findByText('This academic session has no exam month and year set.')).toBeInTheDocument()

    // Also covers "Could not load the academic session. Please try again."
    await user.click(screen.getByRole('button', { name: 'Close' }))
    state.generateFn.mockRejectedValueOnce({
      status: 400,
      errors: ['Could not load the academic session. Please try again.'],
    })
    await user.click(screen.getByRole('button', { name: /Generate selected \(1\)/i }))
    expect(await screen.findByText('Could not load the academic session. Please try again.')).toBeInTheDocument()
  })

  it('HEC Graduate Transcript omits Exam Month & Exam Year inputs and generates with only intake + studentGuids', async () => {
    state.generateFn.mockResolvedValueOnce({ requested: 1, created: 1, refreshed: 0 })

    const { user } = renderUi(<HecGraduateTranscriptPage />)

    expect(screen.queryByText(/Exam Month/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Exam Year/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Select intake' }))
    await user.click(screen.getByText('Spring 2026 (20261)'))

    await user.click(await screen.findByLabelText(/Select JANE HEC/i))
    await user.click(screen.getByRole('button', { name: /Generate selected \(1\)/i }))

    await waitFor(() => {
      expect(state.generateFn).toHaveBeenCalledWith({
        academicIntakeGuid: 'intk-20261',
        studentGuids: ['hec-stu-1'],
      })
    })
    expect(state.generateFn.mock.calls[0][0]).not.toHaveProperty('examMonth')
    expect(state.generateFn.mock.calls[0][0]).not.toHaveProperty('examYear')
  })

  it('Generated Certificates & Transcript Collection show backend errors (not empty state) when search fails', async () => {
    // 1. Generated Certificates tab: search fails with 400 "Could not load the student details. Please try again."
    const { user, unmount } = renderUi(<GraduateTranscriptPage />)
    await user.click(screen.getByRole('button', { name: /Generated Certificates/i }))
    expect(await screen.findByText('OLD GRADUATE')).toBeInTheDocument()

    state.collectionListFn.mockRejectedValueOnce({
      status: 400,
      errors: ['Could not load the student details. Please try again.'],
    })
    await user.type(screen.getByPlaceholderText('Search student number or name...'), 'ab')

    expect(await screen.findByText('Could not load the student details. Please try again.')).toBeInTheDocument()
    expect(screen.queryByText(/No generated certificate matches/i)).not.toBeInTheDocument()
    unmount()

    // 2. Transcript Collection page: search fails -> shows exact error, not "No transcripts match" or stale Pagination
    state.collectionListFn.mockRejectedValueOnce({
      status: 400,
      errors: ['Could not load the student details. Please try again.'],
    })
    renderUi(<GraduateTranscriptCollectionPage />)

    expect(await screen.findByText('Could not load the student details. Please try again.')).toBeInTheDocument()
    expect(screen.queryByText(/No transcripts match your filters/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Next/i })).not.toBeInTheDocument()
  })
})
