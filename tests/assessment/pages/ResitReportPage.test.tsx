import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/client'
import { pickOptionFor, renderUi } from '../../helpers/ui'

const state = vi.hoisted(() => ({
  getApprovedProgramsByCampus: vi.fn(),
  getResitReportPreview: vi.fn(),
}))

vi.mock('@/hooks/config/useCampuses', () => ({
  useCampusDropdown: () => ({
    data: [{ campusGuid: 'cmp-1', campusName: 'Main Campus' }],
    isLoading: false,
  }),
}))
vi.mock('@/hooks/academic/useProgramMaster', () => ({
  useProgramDropdown: () => ({
    data: [{ programGuid: 'prog-all', programCode: 'ALL', programName: 'All Prog' }],
    isLoading: false,
  }),
}))
vi.mock('@/lib/api/academic/programMaster', () => ({
  getApprovedProgramsByCampus: (...args: unknown[]) => state.getApprovedProgramsByCampus(...args),
}))
vi.mock('@/hooks/academic/useCourseUnits', () => ({
  useCourseUnitDropdown: () => ({ data: [], isLoading: false }),
}))
vi.mock('@/hooks/academic/useIntakes', () => ({
  useIntakesDropdown: () => ({ data: [], isLoading: false }),
}))
vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: () => <button type="button">Export to Excel</button>,
}))
vi.mock('@/lib/api/assessment/resitReport', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/assessment/resitReport')>('@/lib/api/assessment/resitReport')
  return {
    ...actual,
    getResitReportPreview: (...args: unknown[]) => state.getResitReportPreview(...args),
    exportResitReport: vi.fn(),
  }
})

import ResitReportPage from '@/app/assessment/resit-report/page'

describe('ResitReportPage Phase 1 Fixes (ANL-011, ANL-009, ANL-021)', () => {
  beforeEach(() => {
    state.getApprovedProgramsByCampus.mockReset().mockResolvedValue([
      { programGuid: 'prog-cmp', programCode: 'BSCS', programName: 'Computer Science' },
    ])
    state.getResitReportPreview.mockReset()
  })

  it('uses getApprovedProgramsByCampus on Campus select and prioritizes studentRegNo over studentNum (ANL-011, ANL-021)', async () => {
    state.getResitReportPreview.mockResolvedValueOnce({
      courseUnitCode: null,
      courseUnitName: null,
      summary: { total: 1, feePaid: 1, feeUnpaid: 0, examScheduled: 0, examNotScheduled: 1 },
      items: {
        totalCount: 1,
        pageNumber: 1,
        pageSize: 15,
        items: [
          {
            resitApplicationGuid: 'ra-1',
            studentNum: '202400999',
            studentRegNo: '012240045',
            studentName: 'Amina Nakato',
            programName: 'Computer Science',
            programCode: 'BSCS',
            campusName: 'Main Campus',
            semesterName: 'Sem 1',
            unitCode: 'CS101',
            unitName: 'Algorithms',
            unitTypeName: 'Theory',
            ueType: 0,
            cw: true,
            ue: true,
            feeStatus: 1,
            examScheduled: false,
            email: null,
            phone: null,
          },
        ],
      },
    })

    const { user } = renderUi(<ResitReportPage />)

    // Select Campus and verify dropdown-by-campus endpoint is called (not /by-campus)
    await pickOptionFor(user, 'Campus', 'Main Campus')
    await waitFor(() => {
      expect(state.getApprovedProgramsByCampus).toHaveBeenCalledWith('cmp-1')
    })

    await user.click(screen.getByRole('button', { name: 'Process' }))

    expect(await screen.findByText('012240045')).toBeInTheDocument()
    expect(screen.queryByText('202400999')).not.toBeInTheDocument()
  })

  it('shows student-service 400 bad_request errors with Try again instead of masking as No active resit period (ANL-009)', async () => {
    state.getResitReportPreview.mockRejectedValueOnce(
      new AuthError('bad_request', 'Could not load the student details. Please try again.', undefined, 400),
    )

    const { user } = renderUi(<ResitReportPage />)
    await user.click(screen.getByRole('button', { name: 'Process' }))

    expect(await screen.findByText('Could not load the student details. Please try again.')).toBeInTheDocument()
    expect(screen.queryByText('No active resit period')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Try again/ })).toBeInTheDocument()
  })

  it('keeps previous page rows and summary visible while turning pages (ANL-010)', async () => {
    let resolvePage2!: (val: unknown) => void
    const page2Promise = new Promise(res => { resolvePage2 = res })

    state.getResitReportPreview
      .mockResolvedValueOnce({
        courseUnitCode: null,
        courseUnitName: null,
        summary: { total: 20, feePaid: 15, feeUnpaid: 5, examScheduled: 10, examNotScheduled: 10 },
        items: {
          totalCount: 20,
          pageNumber: 1,
          pageSize: 15,
          items: [
            {
              resitApplicationGuid: 'ra-1',
              studentNum: null,
              studentRegNo: '012240001',
              studentName: 'Page One Student',
              programName: 'Computer Science',
              programCode: 'BSCS',
              campusName: 'Main Campus',
              semesterName: 'Sem 1',
              unitCode: 'CS101',
              unitName: 'Algorithms',
              unitTypeName: 'Theory',
              ueType: 0,
              cw: true,
              ue: true,
              feeStatus: 1,
              examScheduled: true,
              email: null,
              phone: null,
            },
          ],
        },
      })
      .mockImplementationOnce(() => page2Promise)

    const { user } = renderUi(<ResitReportPage />)
    await user.click(screen.getByRole('button', { name: 'Process' }))
    expect(await screen.findByText('Page One Student')).toBeInTheDocument()
    expect(screen.getByText('20 total')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Next/ }))
    // Page 1 data & summary remain mounted (no flicker back to "Building the report..." or "Click Process")
    expect(screen.getByText('Page One Student')).toBeInTheDocument()
    expect(screen.getByText('20 total')).toBeInTheDocument()
    expect(screen.queryByText('Building the report…')).not.toBeInTheDocument()

    resolvePage2({
      courseUnitCode: null,
      courseUnitName: null,
      summary: { total: 20, feePaid: 15, feeUnpaid: 5, examScheduled: 10, examNotScheduled: 10 },
      items: {
        totalCount: 20,
        pageNumber: 2,
        pageSize: 15,
        items: [
          {
            resitApplicationGuid: 'ra-16',
            studentNum: null,
            studentRegNo: '012240016',
            studentName: 'Page Two Student',
            programName: 'Computer Science',
            programCode: 'BSCS',
            campusName: 'Main Campus',
            semesterName: 'Sem 1',
            unitCode: 'CS101',
            unitName: 'Algorithms',
            unitTypeName: 'Theory',
            ueType: 0,
            cw: true,
            ue: true,
            feeStatus: 1,
            examScheduled: true,
            email: null,
            phone: null,
          },
        ],
      },
    })

    expect(await screen.findByText('Page Two Student')).toBeInTheDocument()

    // If turning back to page 1 fails while placeholderData still displays page 2, show inline Retry
    state.getResitReportPreview.mockRejectedValueOnce(new Error('Page 1 network failure'))
    await user.click(screen.getByRole('button', { name: /Previous/ }))
    expect(await screen.findByText('Page 1 network failure')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Try again/ })).toBeInTheDocument()
  })
})
