// University Exam Material Print: the three dropdowns come from one list of
// units with a scheduled exam (get-scheduled-units.md), and the buttons follow
// the selected part's exam time, the intake and the user's permissions.
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const s = vi.hoisted(() => ({
  menu: {} as Record<string, Record<string, boolean>>,
  intakes: [] as unknown[],
  units: {} as Record<string, unknown[]>,
  get: vi.fn(), post: vi.fn(), blob: vi.fn(), del: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/assessment/university-exam-material-print',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks/users/useMenu', () => ({
  useMenu: () => ({
    isLoading: false, isError: false,
    data: { menu: [{ name: 'Assessment', children: Object.entries(s.menu).map(([url, permissions]) => ({ name: url, url, permissions, children: [] })) }] },
  }),
}))
vi.mock('@/components/HelpPanel', () => ({ PageHelpButton: () => null }))
vi.mock('@/lib/api/client', async o => ({
  ...(await o<typeof import('@/lib/api/client')>()),
  apiGet: s.get, apiPostWithMessage: s.post, apiGetBlob: s.blob, apiDeleteWithMessage: s.del,
}))

import Page from '@/app/assessment/university-exam-material-print/page'
import { AuthError } from '@/lib/api/client'
import { hasUeExamEnded, hasUeExamStarted } from '@/lib/api/assessment/ueMaterialPrint'

const MATERIAL = '/assessment/university-exam-material-print'
const THEORY = '/assessment/university-exam-question-print'
const PRACTICAL = '/assessment/university-exam-practical-qp-print'
const OWN = { get: true, print: true, delete: true, printbooklet: true, getbooklet: true }
const part = (examDate: string | null) => ({ universityExamGuid: 'x', examDate, startTime: '10:00:00', endTime: '13:00:00' })
const FUTURE = part('2099-01-01T00:00:00')
const PAST = part('2020-01-01T00:00:00')
const row = (unit: string, prog: string, sem: string, theory: unknown, practical: unknown = null) => ({
  courseUnitGuid: `u-${unit}`, unitCode: unit, unitName: `${unit} name`, programGuid: `p-${prog}`, programName: `Prog ${prog}`,
  semesterGuid: `s-${prog}-${sem}`, semesterName: `Sem ${sem}`, theory, practical,
})
const btn = (name: string | RegExp) => screen.getByRole('button', { name })
const ready = () => waitFor(() => expect(within(fieldOf('Course Unit')).getAllByRole('button')[0]).toBeEnabled())
const options = async (user: ReturnType<typeof renderUi>['user'], label: string) => {
  await user.click(within(fieldOf(label)).getAllByRole('button')[0])
  const found = [...document.querySelectorAll('.ss-drop .col-filter-opt')].map(e => e.textContent)
  await user.keyboard('{Escape}')
  return found
}

beforeEach(() => {
  vi.clearAllMocks()
  window.URL.createObjectURL = vi.fn(() => 'blob:x')
  window.URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn()
  s.menu = { [MATERIAL]: OWN }
  s.intakes = [
    { intakeGuid: 'old', intakeCode: 20261, description: 'Spring 2026', currentIntake: false },
    { intakeGuid: 'prev', intakeCode: 20262, description: 'Summer 2026', currentIntake: false },
    { intakeGuid: 'cur', intakeCode: 20263, description: 'Fall 2026', currentIntake: true },
    { intakeGuid: 'next', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
  ]
  s.units = {
    cur: [row('A1', 'One', '1', FUTURE), row('B2', 'One', '2', PAST, FUTURE), row('C3', 'One', '1', FUTURE), row('C3', 'Two', '3', FUTURE)],
    prev: [row('A1', 'One', '1', FUTURE)],
  }
  s.get.mockImplementation(async (url: string) => {
    if (url.includes('/intakes/dropdown')) return s.intakes
    const m = url.match(/ue-material-print\/scheduled-units\?intakeGuid=(\w+)/)
    if (m) return s.units[m[1]] ?? []
    throw new Error(`unexpected ${url}`)
  })
  s.post.mockResolvedValue({ data: { outcome: 'Printed' }, message: '' })
  s.blob.mockResolvedValue({ blob: new Blob(['x']), filename: null })
})

describe('UE Material Print dropdowns', () => {
  it('offers the current and previous intake only, current selected', async () => {
    const { user } = renderUi(<Page />)
    await ready()
    expect(shownIn('Academic Intake')).toBe('Fall 2026 (Current)')
    expect(await options(user, 'Academic Intake')).toEqual(['Fall 2026 (Current)', 'Summer 2026'])
  })

  it('stays empty and loads nothing when no intake is current', async () => {
    s.intakes = [{ intakeGuid: 'a', intakeCode: 1, description: 'A', currentIntake: false, currentAdmissionIntake: true }]
    renderUi(<Page />)
    await waitFor(() => expect(shownIn('Academic Intake')).toBe('No current intake'))
    expect(s.get).toHaveBeenCalledTimes(1)
  })

  it('programme first: semesters and units follow the programme', async () => {
    const { user } = renderUi(<Page />)
    await ready()
    await pickOptionFor(user, 'Programme', 'Prog One')
    expect(await options(user, 'Semester')).toEqual(['Sem 1', 'Sem 2'])
    await pickOptionFor(user, 'Semester', 'Sem 1')
    expect(await options(user, 'Course Unit')).toEqual(['A1 - A1 name', 'C3 - C3 name'])
  })

  it('unit first: lists each unit once, fills its first row, and keeps it across its programmes', async () => {
    const { user } = renderUi(<Page />)
    await ready()
    expect(await options(user, 'Course Unit')).toEqual(['A1 - A1 name', 'B2 - B2 name', 'C3 - C3 name'])
    await pickOptionFor(user, 'Course Unit', 'C3 - C3 name')
    expect([shownIn('Programme'), shownIn('Semester')]).toEqual(['Prog One', 'Sem 1'])
    expect(screen.getByText('This unit is under 2 programs')).toBeInTheDocument()
    await pickOptionFor(user, 'Programme', 'Prog Two')
    expect([shownIn('Semester'), shownIn('Course Unit')]).toEqual(['Sem 3', 'C3 - C3 name'])
    await user.click(btn(/Clear Selection/))
    expect(shownIn('Course Unit')).toBe('— Select Course Unit —')
    expect(shownIn('Academic Intake')).toBe('Fall 2026 (Current)')
  })

  it('says so when nothing is scheduled', async () => {
    s.units = {}
    renderUi(<Page />)
    await waitFor(() => expect(shownIn('Course Unit')).toBe('No scheduled exams'))
  })
})

describe('UE Material Print buttons', () => {
  it('shows a radio per scheduled part, which switches the calls and the exam time', async () => {
    const { user } = renderUi(<Page />)
    await ready()
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    expect(screen.getAllByRole('radio')).toHaveLength(1)
    await user.click(btn(/Clear Selection/))
    await pickOptionFor(user, 'Course Unit', 'B2 - B2 name')
    expect(screen.getByRole('radio', { name: 'Theory' })).toBeChecked()
    // Theory has started: download only, nothing is printed.
    await user.click(btn('QP PDF'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toContain('/ue-question-print/theory/pdf?'))
    expect(s.post).not.toHaveBeenCalled()
    await user.click(screen.getByRole('radio', { name: 'Practical' }))
    await user.click(btn('QP Print in MS Word'))
    await waitFor(() => expect(s.post).toHaveBeenCalledWith('/api/v1/assessment/ue-question-print/practical', {
      programGuid: 'p-One', semesterGuid: 's-One-2', courseUnitGuid: 'u-B2', intakeGuid: 'cur', confirm: false,
    }))
    await waitFor(() => expect(s.blob.mock.calls[1][0]).toContain('/practical/word?'))
    expect(btn('Delete Practical QP')).toBeEnabled()
    expect(btn('Print (Booklet)')).toBeEnabled()
  })

  it('hides what Material Print permissions alone do not cover', async () => {
    const { user } = renderUi(<Page />)
    await ready()
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    for (const name of [/Delete/, /Answer Key/, /Attendance/, /Cover/, /Mark Sheet/]) expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('shows them with the other pages’ permissions; the answer key waits for the exam to end', async () => {
    s.menu[THEORY] = { delete: true, getanswerkey: true }
    s.menu[PRACTICAL] = { getattendancesheet: true, getcoverletter: true, getconsolidatedmarksheet: true }
    const { user } = renderUi(<Page />)
    await ready()
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    expect(btn('Delete Theory QP')).toBeEnabled()
    expect(btn('Answer Key')).toBeDisabled()
    for (const name of ['Attendance Sheet', 'Cover Letter', 'Consolidated Mark Sheet']) expect(btn(name)).toBeEnabled()
    await user.click(btn(/Clear Selection/))
    await pickOptionFor(user, 'Course Unit', 'B2 - B2 name')
    expect(btn('Delete Theory QP')).toBeDisabled()
    await user.click(btn('Answer Key'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toContain('/theory/answer-key?'))
    await user.click(screen.getByRole('radio', { name: 'Practical' }))
    expect(screen.queryByRole('button', { name: 'Answer Key' })).toBeNull()
  })

  it('previous intake: clears the selection and only downloads the booklet', async () => {
    const { user } = renderUi(<Page />)
    await ready()
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    await pickOptionFor(user, 'Academic Intake', 'Summer 2026')
    expect(shownIn('Programme')).toBe('— Select Programme —')
    await ready()
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    await user.click(btn('Booklet PDF'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toMatch(/ue-booklet\/pdf\?.*intakeGuid=PREV/))
    expect(s.post).not.toHaveBeenCalled()
  })
})

describe('UE Material Print edge cases', () => {
  it('booklet: closes for printing only when every exam of the unit has started', async () => {
    s.units.cur = [row('A1', 'One', '1', PAST), row('B2', 'One', '1', PAST, FUTURE)]
    const { user } = renderUi(<Page />)
    await ready()
    await pickOptionFor(user, 'Course Unit', 'B2 - B2 name')
    expect(btn('Print (Booklet)')).toBeEnabled()
    await user.click(btn(/Clear Selection/))
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    await user.click(btn('Booklet PDF'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toContain('/ue-booklet/pdf?'))
    expect(s.post).not.toHaveBeenCalled()
  })

  it('deleting a paper that was never printed does nothing', async () => {
    s.menu[THEORY] = { delete: true }
    s.del.mockRejectedValue(new AuthError('not_found', 'Could not delete....!', undefined, 404))
    const { user } = renderUi(<Page />)
    await ready()
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    await user.click(btn('Delete Theory QP'))
    await waitFor(() => expect(s.del).toHaveBeenCalled())
    await waitFor(() => expect(btn('Delete Theory QP')).toBeEnabled())
    expect(screen.queryByText('Could Not Delete Question Paper')).toBeNull()
  })
})

describe('exam start and end, in East Africa Time', () => {
  const p = (startTime: string | null, endTime: string | null) => ({ universityExamGuid: 'x', examDate: '2026-12-04T00:00:00', startTime, endTime })
  const at = (iso: string) => Date.parse(iso)
  it('uses the exact times', () => {
    expect(hasUeExamStarted(p('10:00:00', '13:00:00'), at('2026-12-04T06:59:59Z'))).toBe(false)
    expect(hasUeExamStarted(p('10:00:00', '13:00:00'), at('2026-12-04T07:00:00Z'))).toBe(true)
    expect(hasUeExamEnded(p('10:00:00', '13:00:00'), at('2026-12-04T09:59:00Z'))).toBe(false)
    expect(hasUeExamEnded(p('10:00:00', '13:00:00'), at('2026-12-04T10:00:01Z'))).toBe(true)
  })
  it('treats no start as midnight, no end as the end of the day, and no date as neither', () => {
    expect(hasUeExamStarted(p(null, null), at('2026-12-03T21:00:00Z'))).toBe(true)
    expect(hasUeExamEnded(p(null, null), at('2026-12-04T20:00:00Z'))).toBe(false)
    expect(hasUeExamEnded(p(null, null), at('2026-12-04T21:00:00Z'))).toBe(true)
    const none = { ...p('10:00:00', null), examDate: null }
    expect([hasUeExamStarted(none, Date.now()), hasUeExamEnded(none, Date.now())]).toEqual([false, false])
  })
})
