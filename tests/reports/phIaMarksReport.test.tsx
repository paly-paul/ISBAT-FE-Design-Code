import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor, renderUi, shownIn } from '../helpers/ui'

const state = vi.hoisted(() => ({
  getPrograms: vi.fn(),
  getCourseUnits: vi.fn(),
  getPreview: vi.fn(),
  exportReport: vi.fn(),
  permissions: { get: true, export: true },
}))

vi.mock('@/hooks/users/usePagePermissions', () => ({
  usePagePermissions: () => state.permissions,
  useRawPagePermissions: () => state.permissions,
}))

vi.mock('@/hooks/users/useActionGuard', () => ({
  useActionGuard: () => (action: string, fn: () => void) => {
    if ((state.permissions as Record<string, boolean>)[action]) fn()
  },
}))

vi.mock('@/components/finance/ReportExportControls', () => ({
  ReportExportControls: ({
    hideWithoutPermission,
    startExport,
  }: {
    hideWithoutPermission?: boolean
    startExport: () => Promise<unknown>
  }) => {
    if (hideWithoutPermission && !state.permissions.export) return null
    return (
      <button type="button" onClick={() => void startExport()}>
        Export to Excel
      </button>
    )
  },
}))

vi.mock('@/lib/api/assessment/phIaMarksReport', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api/assessment/phIaMarksReport')>()
  return {
    ...actual,
    getPhIaMarksPrograms: (...args: unknown[]) => state.getPrograms(...args),
    getPhIaMarksCourseUnits: (...args: unknown[]) => state.getCourseUnits(...args),
    getPhIaMarksPreview: (...args: unknown[]) => state.getPreview(...args),
    exportPhIaMarksReport: (...args: unknown[]) => state.exportReport(...args),
  }
})

import PhIaMarksReportPage from '@/app/assessment/reports/ph-ia-marks/page'
import * as apiClient from '@/lib/api/client'
import { AuthError } from '@/lib/api/client'

describe('RPT-071 PH IA Marks Report', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.getPrograms.mockReset()
    state.getCourseUnits.mockReset()
    state.getPreview.mockReset()
    state.exportReport.mockReset()
    state.permissions = { get: true, export: true }
  })

  it('calls exact endpoints for programs, course units, unpaged preview, and export payload', async () => {
    const getSpy = vi
      .spyOn(apiClient, 'apiGet')
      .mockResolvedValueOnce({ intakeGuid: 'int-1', items: [] })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce({ items: [], totalCount: 0 })
    const postSpy = vi.spyOn(apiClient, 'apiPostWithMessage').mockResolvedValueOnce({
      data: null,
      message: 'Export started.',
    })

    const actual = await vi.importActual<typeof import('@/lib/api/assessment/phIaMarksReport')>(
      '@/lib/api/assessment/phIaMarksReport',
    )

    await actual.getPhIaMarksPrograms()
    expect(getSpy).toHaveBeenNthCalledWith(1, '/api/v1/assessment/reports/ph-ia-marks/programs')

    await actual.getPhIaMarksCourseUnits('prog-1', 'sem-1')
    expect(getSpy).toHaveBeenNthCalledWith(
      2,
      '/api/v1/assessment/reports/ph-ia-marks/course-units?programGuid=prog-1&semesterGuid=sem-1',
    )

    await actual.getPhIaMarksPreview({
      programGuid: 'prog-1',
      semesterGuid: 'sem-1',
      courseUnitGuid: 'cu-1',
      category: 2,
    })
    expect(getSpy).toHaveBeenNthCalledWith(
      3,
      '/api/v1/assessment/reports/ph-ia-marks/preview?programGuid=prog-1&semesterGuid=sem-1&courseUnitGuid=cu-1&category=2',
    )

    const exp = await actual.exportPhIaMarksReport({
      programGuid: 'prog-1',
      semesterGuid: 'sem-1',
      courseUnitGuid: 'cu-1',
      category: 2,
    })
    expect(postSpy).toHaveBeenCalledWith('/api/v1/assessment/reports/ph-ia-marks/export', {
      programGuid: 'prog-1',
      semesterGuid: 'sem-1',
      courseUnitGuid: 'cu-1',
      category: 2,
    })
    expect(exp.job.reportType).toBe('assessment.ph-ia-marks')

    getSpy.mockRestore()
    postSpy.mockRestore()
  })

  it('disables form and shows message when user heads no batches in current intake', async () => {
    state.getPrograms.mockResolvedValueOnce({ intakeGuid: 'int-1', items: [] })

    renderUi(<PhIaMarksReportPage />)

    await waitFor(() =>
      expect(
        screen.getAllByText('You are not the programme head of any batch in the current intake').length,
      ).toBeGreaterThanOrEqual(1),
    )
    expect(screen.getByRole('button', { name: /Process/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled()
    expect(within(fieldOf('Programme')).getAllByRole('button')[0]).toBeDisabled()
    expect(within(fieldOf('Assessment')).getAllByRole('button')[0]).toBeDisabled()
    expect(state.getCourseUnits).not.toHaveBeenCalled()
  })

  it('cascades Programme -> Semester -> Course Unit, offers only Class Test / Coursework, renders unpaged unrounded marks, uses saved filters for Export, and resets cleanly', async () => {
    state.getPrograms.mockResolvedValueOnce({
      intakeGuid: 'int-1',
      items: [
        {
          programGuid: 'prog-1',
          programCode: 'HECF24',
          programName: 'Higher Education Certificate - F24',
          semesterGuid: 'sem-1',
          semesterCode: 1,
          semesterName: 'Year One - Semester One',
        },
        {
          programGuid: 'prog-1',
          programCode: 'HECF24',
          programName: 'Higher Education Certificate - F24',
          semesterGuid: 'sem-2',
          semesterCode: 2,
          semesterName: 'Year One - Semester Two',
        },
        {
          programGuid: 'prog-2',
          programCode: 'BCS24',
          programName: 'BSc Computer Science',
          semesterGuid: 'sem-3',
          semesterCode: 1,
          semesterName: 'Year One - Semester One',
        },
      ],
    })
    state.getCourseUnits.mockResolvedValue([
      {
        courseUnitGuid: 'cu-1',
        unitCode: 'HEC1208',
        unitName: 'Foundational Statistics',
      },
    ])
    state.getPreview.mockResolvedValueOnce({
      items: [
        {
          studentGuid: 's-1',
          studentNumber: '011000001',
          studentName: 'ALICE',
          mark: 17.75,
          maxMark: 25,
        },
        {
          studentGuid: 's-2',
          studentNumber: null,
          studentName: 'BOB',
          mark: null,
          maxMark: 25,
        },
      ],
      totalCount: 2,
    })
    state.exportReport.mockResolvedValueOnce({
      job: {
        reportJobGuid: 'job-71',
        reportType: 'assessment.ph-ia-marks',
        reportName: 'PH IA Marks Report',
        status: { value: 1, name: 'Queued' },
        isExpired: false,
      },
      message: 'Export started.',
    })

    const { user } = renderUi(<PhIaMarksReportPage />)
    await waitFor(() => expect(state.getPrograms).toHaveBeenCalledTimes(1))

    expect(screen.getByRole('button', { name: /Process/ })).toBeDisabled()

    await pickOptionFor(user, 'Programme', 'HECF24 — Higher Education Certificate - F24')
    expect(state.getCourseUnits).not.toHaveBeenCalled()

    await pickOptionFor(user, 'Semester', 'Year One - Semester Two')
    await waitFor(() => expect(state.getCourseUnits).toHaveBeenCalledWith('prog-1', 'sem-2'))

    await pickOptionFor(user, 'Course Unit', 'HEC1208 — Foundational Statistics')

    // Assessment dropdown offers only Class Test and Coursework (no Class Activity)
    await user.click(within(fieldOf('Assessment')).getAllByRole('button')[0])
    const assessmentDrop = document.querySelector('.ss-drop') as HTMLElement
    expect(within(assessmentDrop).getByTitle('Class Test')).toBeInTheDocument()
    expect(within(assessmentDrop).getByTitle('Coursework')).toBeInTheDocument()
    expect(within(assessmentDrop).queryByTitle('Class Activity')).not.toBeInTheDocument()
    await user.click(within(assessmentDrop).getByTitle('Coursework'))

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('ALICE')).toBeInTheDocument())
    expect(state.getPreview).toHaveBeenCalledWith({
      programGuid: 'prog-1',
      semesterGuid: 'sem-2',
      courseUnitGuid: 'cu-1',
      category: 2,
    })

    // Unrounded mark + null studentNumber/mark as em-dash
    expect(screen.getByText('17.75')).toBeInTheDocument()
    const bobRow = screen.getByText('BOB').closest('tr') as HTMLElement
    expect(within(bobRow).getAllByText('—')).toHaveLength(2)

    // Changing live filter clears Course Unit cleanly, and Export still uses saved filters
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await pickOptionFor(user, 'Assessment', 'Class Test')
    await user.click(screen.getByRole('button', { name: 'Export to Excel' }))
    expect(state.exportReport).toHaveBeenCalledWith({
      programGuid: 'prog-1',
      semesterGuid: 'sem-2',
      courseUnitGuid: 'cu-1',
      category: 2,
    })

    // Changing Programme clears Semester and Course Unit
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await pickOptionFor(user, 'Programme', 'BCS24 — BSc Computer Science')
    expect(shownIn('Semester')).toBe('Select semester…')
    expect(shownIn('Course Unit')).toBe('Select programme and semester first')

    // Reset clears all four fields and empties results
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(shownIn('Programme')).toBe('Select programme…')
    expect(shownIn('Assessment')).toBe('Select assessment…')
    expect(screen.queryByText('ALICE')).not.toBeInTheDocument()
  })

  it('handles empty marks, exact 403 message from response, and hides Export without permission', async () => {
    state.getPrograms.mockResolvedValueOnce({
      intakeGuid: 'int-1',
      items: [
        {
          programGuid: 'prog-1',
          programCode: 'HECF24',
          programName: 'Higher Education Certificate - F24',
          semesterGuid: 'sem-2',
          semesterCode: 2,
          semesterName: 'Year One - Semester Two',
        },
      ],
    })
    state.getCourseUnits.mockResolvedValueOnce([
      { courseUnitGuid: 'cu-1', unitCode: 'HEC1208', unitName: 'Foundational Statistics' },
    ])
    state.getPreview
      .mockResolvedValueOnce({ items: [], totalCount: 0 })
      .mockRejectedValueOnce(
        new AuthError('forbidden', 'You are not the programme head for this programme and semester.', undefined, 403),
      )

    const { user } = renderUi(<PhIaMarksReportPage />)
    await waitFor(() => expect(state.getPrograms).toHaveBeenCalledTimes(1))

    await pickOptionFor(user, 'Programme', 'HECF24 — Higher Education Certificate - F24')
    await pickOptionFor(user, 'Semester', 'Year One - Semester Two')
    await waitFor(() => expect(state.getCourseUnits).toHaveBeenCalledTimes(1))
    await pickOptionFor(user, 'Course Unit', 'HEC1208 — Foundational Statistics')
    await pickOptionFor(user, 'Assessment', 'Class Test')

    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('No marks are saved for this assessment')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()

    // 403 preserves exact message from response and suppresses Retry
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() =>
      expect(screen.getByText('You are not the programme head for this programme and semester.')).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument()

    // Export hidden when permission lacks export
    state.permissions = { get: true, export: false }
    state.getPreview.mockResolvedValueOnce({
      items: [{ studentGuid: 's-1', studentNumber: '011000001', studentName: 'ALICE', mark: 20, maxMark: 25 }],
      totalCount: 1,
    })
    await user.click(screen.getByRole('button', { name: /Filters/ }))
    await user.click(screen.getByRole('button', { name: /Process/ }))
    await waitFor(() => expect(screen.getByText('ALICE')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument()
  })
})
