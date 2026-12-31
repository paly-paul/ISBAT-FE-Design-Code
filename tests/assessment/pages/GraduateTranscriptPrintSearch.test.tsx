import { screen, waitFor, within } from '@testing-library/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GraduateTranscriptPrintPage from '@/app/assessment/graduate-transcript/print/page'
import { AuthError } from '@/lib/api/client'
import { renderUi } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  permissions: { get: true, generate: true, print: true } as Record<string, boolean>,
  searchFn: vi.fn(),
  listFn: vi.fn(),
  generateFn: vi.fn(),
  certPdfFn: vi.fn(),
  fullPdfFn: vi.fn(),
  printPdfBlobFn: vi.fn(),
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => state.permissions,
  useRawPagePermissions: () => state.permissions,
  useMenuPagePermissions: () => null,
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [
      { intakeGuid: 'intk-20262', intakeCode: 20262, description: 'Fall 2026', currentIntake: true, currentAdmissionIntake: true },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/hooks/admission/useRegistrarDesk', () => ({
  useRegistrationTypes: () => ({
    data: [
      { intType: 1, registrationTypeGuid: 'rt-1', registrationType: 'Regular' },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/lib/printPdf', () => ({
  printPdfBlob: (...args: unknown[]) => state.printPdfBlobFn(...args),
}))

vi.mock('@/hooks/assessment/useGraduateTranscript', () => ({
  useProgramGroupsDropdown: () => ({
    data: [{ value: 'pg-mba', label: 'Master of Business Administration' }],
    isLoading: false,
  }),
  useGraduateTranscriptPrintList: (params: unknown, enabled: boolean) =>
    useQuery({
      queryKey: ['graduate-transcript-print-list', params],
      queryFn: () => state.listFn(params),
      enabled: Boolean(enabled && params),
    }),
  useDownloadGraduateTranscriptPrintPdf: () => ({
    isPending: false,
    mutateAsync: (guid: string) => state.fullPdfFn(guid),
    mutate: (guid: string, opts?: { onSuccess?: (res: unknown) => void; onError?: (err: unknown) => void; onSettled?: () => void }) => {
      Promise.resolve(state.fullPdfFn(guid))
        .then(res => opts?.onSuccess?.(res))
        .catch(err => opts?.onError?.(err))
        .finally(() => opts?.onSettled?.())
    },
  }),
  useDownloadGraduateTranscriptPrintAllPdf: () => ({
    isPending: false,
    mutate: vi.fn(),
  }),
  useDownloadGraduateTranscriptPdf: () => ({
    isPending: false,
    mutateAsync: (guid: string) => state.certPdfFn(guid),
  }),
  useGraduateTranscriptPrintSearch: (params: { searchTerm: string; page: number; pageSize: number } | null, enabled: boolean) =>
    useQuery({
      queryKey: ['graduate-transcript-print-search', params],
      queryFn: () => state.searchFn(params),
      enabled: Boolean(enabled && params),
    }),
  useGenerateGraduateTranscripts: () =>
    useMutation({
      mutationFn: (req: unknown) => state.generateFn(req),
    }),
}))

describe('GraduateTranscriptPrintPage - Search Tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.permissions = { get: true, generate: true, print: true }
  })

  it('validates 3..100 trimmed characters, resets to page 1 on new search, paginates, and shows "No student found"', async () => {
    const { user } = renderUi(<GraduateTranscriptPrintPage />)

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()

    const searchInput = screen.getByPlaceholderText(/search by student name or number/i)
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument()

    // Trimmed < 3 characters does not call API
    await user.type(searchInput, '  JO  {Enter}')
    expect(state.searchFn).not.toHaveBeenCalled()
    expect(screen.getByText(/3 to 100 characters/i)).toBeInTheDocument()

    // Valid search returns 30 items -> page 1 of 3
    state.searchFn.mockResolvedValueOnce({
      items: [
        {
          isGenerated: true,
          transcriptGuid: 'tg-1',
          studentGuid: 'stu-1',
          studentNumber: '012221001',
          studentName: 'JOHN ALPHA',
          programName: 'MBA',
          examMonth: 6,
          examYear: 2026,
          academicIntakeGuid: null,
        },
        {
          isGenerated: false,
          transcriptGuid: null,
          studentGuid: 'stu-2',
          studentNumber: '011221002',
          studentName: 'JOHN BETA',
          programName: 'BSc IT',
          examMonth: 12,
          examYear: 2025,
          academicIntakeGuid: 'intk-1',
        },
      ],
      totalCount: 30,
      pageNumber: 1,
      pageSize: 10,
    })

    await user.clear(searchInput)
    await user.type(searchInput, '  JOHN  {Enter}')

    await waitFor(() => {
      expect(state.searchFn).toHaveBeenCalledWith({ searchTerm: 'JOHN', page: 1, pageSize: 10 })
    })
    expect(screen.getByText('JOHN ALPHA')).toBeInTheDocument()
    expect(screen.getByText('6/2026')).toBeInTheDocument()
    expect(screen.getByText('12/2025')).toBeInTheDocument()
    expect(screen.getByText(/Page 1 of 3 .* 30 students/)).toBeInTheDocument()

    // Go to page 2 via Next button (reusable Pagination component)
    state.searchFn.mockResolvedValueOnce({
      items: [
        {
          isGenerated: true,
          transcriptGuid: 'tg-11',
          studentGuid: 'stu-11',
          studentNumber: '012221011',
          studentName: 'JOHN ELEVEN',
          programName: 'BBA',
          examMonth: 6,
          examYear: 2026,
          academicIntakeGuid: null,
        },
      ],
      totalCount: 30,
      pageNumber: 2,
      pageSize: 10,
    })
    await user.click(screen.getByRole('button', { name: /Next/i }))
    await waitFor(() => {
      expect(state.searchFn).toHaveBeenLastCalledWith({ searchTerm: 'JOHN', page: 2, pageSize: 10 })
    })

    // Empty result on new search resets page to 1 and shows "No student found"
    state.searchFn.mockResolvedValueOnce({
      items: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 10,
    })
    await user.clear(searchInput)
    await user.type(searchInput, 'ZZZZZZ{Enter}')
    await waitFor(() => {
      expect(state.searchFn).toHaveBeenLastCalledWith({ searchTerm: 'ZZZZZZ', page: 1, pageSize: 10 })
      expect(screen.getByText('No student found')).toBeInTheDocument()
    })
  })

  it('prints certificate or full transcript for generated rows, shows "Not generated" with link to Graduate Transcript for ungenerated rows, and never renders Generate', async () => {
    const certBlob = new Blob(['cert'], { type: 'application/pdf' })
    const fullBlob = new Blob(['full'], { type: 'application/pdf' })
    state.certPdfFn.mockResolvedValue({ blob: certBlob, filename: 'cert.pdf' })
    state.fullPdfFn.mockResolvedValue({ blob: fullBlob, filename: 'full.pdf' })

    state.searchFn.mockResolvedValueOnce({
      items: [
        {
          isGenerated: true,
          transcriptGuid: 'tg-1',
          studentGuid: 'stu-1',
          studentNumber: '012221001',
          studentName: 'JOHN ALPHA',
          programName: 'MBA',
          examMonth: 6,
          examYear: 2026,
          academicIntakeGuid: null,
        },
        {
          isGenerated: false,
          transcriptGuid: null,
          studentGuid: 'stu-2',
          studentNumber: '011221002',
          studentName: 'JOHN BETA',
          programName: 'BSc IT',
          examMonth: 12,
          examYear: 2025,
          academicIntakeGuid: 'intk-1',
        },
        {
          isGenerated: false,
          transcriptGuid: null,
          studentGuid: 'stu-3',
          studentNumber: '011221003',
          studentName: 'JOHN GAMMA',
          programName: 'BSc CS',
          examMonth: null,
          examYear: 2025,
          academicIntakeGuid: null,
        },
      ],
      totalCount: 3,
      pageNumber: 1,
      pageSize: 10,
    })

    const { user } = renderUi(<GraduateTranscriptPrintPage />)
    await user.type(screen.getByPlaceholderText(/search by student name or number/i), 'JOHN{Enter}')

    const alphaRow = (await screen.findByText('JOHN ALPHA')).closest('tr') as HTMLElement
    const betaRow = screen.getByText('JOHN BETA').closest('tr') as HTMLElement
    const gammaRow = screen.getByText('JOHN GAMMA').closest('tr') as HTMLElement

    // Generated row has Print certificate & Print full transcript, NO Generate
    expect(within(alphaRow).queryByRole('button', { name: /Generate/i })).not.toBeInTheDocument()
    await user.click(within(alphaRow).getByRole('button', { name: /Print certificate/i }))
    await waitFor(() => {
      expect(state.certPdfFn).toHaveBeenCalledWith('tg-1')
      expect(state.printPdfBlobFn).toHaveBeenCalledWith(certBlob, 'cert.pdf')
    })

    await user.click(within(alphaRow).getByRole('button', { name: /Print full transcript/i }))
    await waitFor(() => {
      expect(state.fullPdfFn).toHaveBeenCalledWith('tg-1')
      expect(state.printPdfBlobFn).toHaveBeenCalledWith(fullBlob, 'full.pdf')
    })

    // Ungenerated rows never offer Generate; they show "Not generated" + link to Graduate Transcript page
    expect(within(betaRow).queryByRole('button', { name: /Generate/i })).not.toBeInTheDocument()
    expect(within(betaRow).getByText('Not generated')).toBeInTheDocument()
    const betaLink = within(betaRow).getByRole('link', { name: /Graduate Transcript/i })
    expect(betaLink).toHaveAttribute('href', '/assessment/graduate-transcript')

    expect(within(gammaRow).queryByRole('button', { name: /Generate/i })).not.toBeInTheDocument()
    expect(within(gammaRow).getByText('—')).toBeInTheDocument()
    expect(within(gammaRow).getByText('Not generated')).toBeInTheDocument()
    expect(within(gammaRow).getByRole('link', { name: /Graduate Transcript/i })).toHaveAttribute(
      'href',
      '/assessment/graduate-transcript',
    )
    expect(state.generateFn).not.toHaveBeenCalled()
  })

  it('denies access without get permission and maps 400/401/403 and other errors properly', async () => {
    // 1. Missing page get permission -> shows Access denied & hides search/buttons
    state.permissions = { get: false, generate: false, print: false }
    const deniedView = renderUi(<GraduateTranscriptPrintPage />)
    expect(screen.getByText(/Access denied/i)).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/search by student name or number/i)).not.toBeInTheDocument()
    deniedView.unmount()

    // 2. With get permission: maps 403 / 401 / 400 validation_error responses
    state.permissions = { get: true, generate: false, print: true }
    const { user } = renderUi(<GraduateTranscriptPrintPage />)

    // 403 error message
    state.searchFn.mockRejectedValueOnce(new AuthError('forbidden', 'forbidden', undefined, 403))
    await user.type(screen.getByPlaceholderText(/search by student name or number/i), 'ALICE{Enter}')
    expect(await screen.findByText(/Access denied/i)).toBeInTheDocument()

    // 401 session expired message
    state.searchFn.mockRejectedValueOnce(new AuthError('session_expired', 'Session expired', undefined, 401))
    await user.clear(screen.getByPlaceholderText(/search by student name or number/i))
    await user.type(screen.getByPlaceholderText(/search by student name or number/i), 'BOB{Enter}')
    expect(await screen.findByText(/Sign in again/i)).toBeInTheDocument()

    // 400 validation_error -> surfaces errors[0]
    state.searchFn.mockRejectedValueOnce({
      status: 400,
      code: 'validation_error',
      errors: ['Search text must be between 3 and 100 characters.'],
    })
    await user.clear(screen.getByPlaceholderText(/search by student name or number/i))
    await user.type(screen.getByPlaceholderText(/search by student name or number/i), 'CAROL{Enter}')
    expect(await screen.findByText('Search text must be between 3 and 100 characters.')).toBeInTheDocument()
  })

  it('automatically triggers search after typing 3+ characters without clicking Search', async () => {
    state.searchFn.mockResolvedValueOnce({
      items: [
        {
          isGenerated: true,
          transcriptGuid: 'tg-jay',
          studentGuid: 'stu-jay',
          studentNumber: '012229999',
          studentName: 'JAYESH TEST',
          programName: 'MBA',
          examMonth: 6,
          examYear: 2026,
          academicIntakeGuid: null,
        },
      ],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 10,
    })

    const { user } = renderUi(<GraduateTranscriptPrintPage />)
    await user.type(screen.getByPlaceholderText(/search by student name or number/i), 'jay')

    await waitFor(() => {
      expect(state.searchFn).toHaveBeenCalledWith({ searchTerm: 'jay', page: 1, pageSize: 10 })
    })
    expect(await screen.findByText('JAYESH TEST')).toBeInTheDocument()
  })

  it('merges Student Search and Cohort Print into a single unified screen without tabs', async () => {
    state.listFn.mockResolvedValue([
      {
        transcriptGuid: 'tg-cohort-1',
        studentGuid: 'stu-cohort-1',
        studentNumber: '012229001',
        studentName: 'COHORT STUDENT ONE',
        registrationType: 1,
      },
    ])
    state.searchFn.mockResolvedValue({
      items: [
        {
          isGenerated: true,
          transcriptGuid: 'tg-search-1',
          studentGuid: 'stu-search-1',
          studentNumber: '012229002',
          studentName: 'SEARCHED STUDENT TWO',
          programName: 'MBA',
          examMonth: 6,
          examYear: 2026,
          academicIntakeGuid: null,
        },
      ],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 10,
    })

    const { user } = renderUi(<GraduateTranscriptPrintPage />)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()

    // 1. Load a cohort directly without clicking any tab
    await user.click(screen.getByRole('button', { name: 'Select Programme' }))
    await user.click(screen.getByText('Master of Business Administration'))
    await user.click(screen.getByRole('button', { name: 'Select Registration Type' }))
    await user.click(screen.getByText('Regular'))
    await user.click(screen.getByRole('button', { name: 'Load Students' }))

    expect(await screen.findByText('COHORT STUDENT ONE')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print All' })).toBeEnabled()

    // 2. Typing 3+ chars switches the single results card to Student Search & disables Print All
    const searchInput = screen.getByPlaceholderText(/search by student name or number/i)
    await user.type(searchInput, 'SEARCHED{Enter}')
    expect(await screen.findByText('SEARCHED STUDENT TWO')).toBeInTheDocument()
    expect(screen.queryByText('COHORT STUDENT ONE')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print All' })).toBeDisabled()

    // 3. Clearing search below 3 chars returns smoothly to the loaded cohort table
    await user.clear(searchInput)
    expect(await screen.findByText('COHORT STUDENT ONE')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print All' })).toBeEnabled()

    // 4. Typing search then clicking Load Students clears search and reloads cohort
    await user.type(searchInput, 'SEARCHED{Enter}')
    expect(await screen.findByText('SEARCHED STUDENT TWO')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Load Students' }))
    expect(await screen.findByText('COHORT STUDENT ONE')).toBeInTheDocument()
    expect(searchInput).toHaveValue('')
  })
})
