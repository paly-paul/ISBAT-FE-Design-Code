import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, renderUi } from '../../helpers/ui'

const appState = vi.hoisted(() => ({
  getPreview: vi.fn(),
}))

vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({
    data: [{ intakeGuid: 'in1', intakeCode: 20262, description: 'Fall 2026', currentIntake: true }],
    isLoading: false,
  }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({ data: [], isLoading: false }),
}))
vi.mock('@/lib/api/academic/campus', () => ({
  getCampusDropdown: vi.fn(async () => []),
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: () => <button type="button">Export to Excel</button>,
}))
vi.mock('@/lib/api/admission/applicationStatusReport', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/admission/applicationStatusReport')>('@/lib/api/admission/applicationStatusReport')
  return {
    ...actual,
    getApplicationStatusPreview: (...args: unknown[]) => appState.getPreview(...args),
    exportApplicationStatusReport: vi.fn(),
  }
})

import ApplicationStatusReportPage from '@/app/admission/reports/application-status/page'

describe('ApplicationStatusReportPage Phase 2 Fixes (ANL-023)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    if (!Element.prototype.scrollTo) Element.prototype.scrollTo = vi.fn()
  })

  it('includes Unknown (stage 0) in Stage MultiSelect and recap chip when clicked (ANL-023)', async () => {
    appState.getPreview.mockResolvedValue({
      summary: {
        totalApplicants: 1,
        byStage: [
          { stage: 0, stageName: 'Unknown', count: 1 },
          { stage: 7, stageName: 'Registered', count: 0 },
        ],
      },
      rows: {
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
        items: [{
          applicationGuid: null,
          appRefNo: 'APP001',
          paymentDate: '2026-10-01T00:00:00',
          paymentMode: 'Paid',
          amountUgx: 50000,
          studentName: 'Edge Applicant',
          phone: null,
          email: null,
          intakeName: 'Fall 2026',
          campusName: null,
          programCode: null,
          programName: null,
          stage: 0,
          stageName: 'Unknown',
          formStep: null,
          registrarRemarks: null,
        }],
      },
    })

    const { user } = renderUi(<ApplicationStatusReportPage />)
    await user.click(screen.getByRole('button', { name: /Process/ }))

    const unknownChip = await screen.findByRole('button', { name: /Unknown/ })
    await user.click(unknownChip)

    await waitFor(() => {
      expect(appState.getPreview).toHaveBeenLastCalledWith(expect.objectContaining({ stages: [0] }), 1)
    })

    // Recap chip shows Stage: Unknown (not "1 selected"), and reopening filters shows "Unknown" in MultiSelect
    expect(document.querySelector('.rpt-recap')).toHaveTextContent('StageUnknown')
    await user.click(screen.getByRole('button', { name: /Change filters/ }))
    expect(within(fieldOf('Stage')).getAllByRole('button')[0]).toHaveTextContent('Unknown')
  })
})
