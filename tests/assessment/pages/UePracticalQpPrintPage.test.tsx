// University Exam Practical QP Print: the three dropdowns come from one list of
// units with a scheduled practical exam, and the buttons follow the exam's
// start, the intake and the page's own permissions.
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const s = vi.hoisted(() => ({
  permissions: {} as Record<string, boolean>,
  intakes: [] as unknown[],
  units: {} as Record<string, unknown[]>,
  get: vi.fn(), post: vi.fn(), blob: vi.fn(), del: vi.fn(),
}))
const URL_PATH = '/assessment/university-exam-practical-qp-print'
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/assessment/university-exam-practical-qp-print',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks/users/useMenu', () => ({
  useMenu: () => ({
    isLoading: false, isError: false,
    data: { menu: [{ name: 'Assessment', children: [{ name: 'P', url: URL_PATH, permissions: s.permissions, children: [] }] }] },
  }),
}))
vi.mock('@/components/HelpPanel', () => ({ PageHelpButton: () => null }))
vi.mock('@/lib/api/client', async o => ({
  ...(await o<typeof import('@/lib/api/client')>()),
  apiGet: s.get, apiPostWithMessage: s.post, apiGetBlob: s.blob, apiDeleteWithMessage: s.del,
}))

import Page from '@/app/assessment/university-exam-practical-qp-print/page'

const row = (unit: string, prog: string, sem: string, examDate = '2099-01-01T00:00:00') => ({
  courseUnitGuid: `u-${unit}`, unitCode: unit, unitName: `${unit} name`, programGuid: `p-${prog}`, programName: `Prog ${prog}`,
  semesterGuid: `s-${prog}-${sem}`, semesterName: `Sem ${sem}`, universityExamGuid: 'x', examDate, startTime: null, endTime: null,
})
const btn = (name: string) => screen.getByRole('button', { name })
const ready = () => waitFor(() => expect(within(fieldOf('Course Unit')).getAllByRole('button')[0]).toBeEnabled())
const options = async (user: ReturnType<typeof renderUi>['user'], label: string) => {
  await user.click(within(fieldOf(label)).getAllByRole('button')[0])
  const found = [...document.querySelectorAll('.ss-drop .col-filter-opt')].map(e => e.textContent)
  await user.keyboard('{Escape}')
  return found
}
const open = async (unit?: string) => {
  const { user } = renderUi(<Page />)
  await ready()
  if (unit) await pickOptionFor(user, 'Course Unit', `${unit} - ${unit} name`)
  return user
}

beforeEach(() => {
  vi.clearAllMocks()
  window.URL.createObjectURL = vi.fn(() => 'blob:x')
  window.URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn()
  s.permissions = { get: true, print: true, delete: true, printbooklet: true, getbooklet: true, getattendancesheet: true, getcoverletter: true, getconsolidatedmarksheet: true }
  s.intakes = [
    { intakeGuid: 'old', intakeCode: 20261, description: 'Spring 2026', currentIntake: false },
    { intakeGuid: 'prev', intakeCode: 20262, description: 'Summer 2026', currentIntake: false },
    { intakeGuid: 'cur', intakeCode: 20263, description: 'Fall 2026', currentIntake: true },
    { intakeGuid: 'next', intakeCode: 20271, description: 'Spring 2027', currentIntake: false, currentAdmissionIntake: true },
  ]
  s.units = {
    cur: [row('A1', 'One', '1'), row('B2', 'One', '2', '2020-01-01T00:00:00'), row('C3', 'One', '1'), row('C3', 'Two', '3')],
    prev: [row('A1', 'One', '1')],
  }
  s.get.mockImplementation(async (url: string) => {
    if (url.includes('/intakes/dropdown')) return s.intakes
    const m = url.match(/ue-practical-qp-print\/scheduled-units\?intakeGuid=(\w+)/)
    if (m) return s.units[m[1]] ?? []
    throw new Error(`unexpected ${url}`)
  })
  s.post.mockResolvedValue({ data: { outcome: 'Printed' }, message: '' })
  s.blob.mockResolvedValue({ blob: new Blob(['x']), filename: null })
})

describe('dropdowns', () => {
  it('offers the current and previous intake only, with no Theory/Practical radio', async () => {
    const user = await open('A1')
    expect(await options(user, 'Academic Intake')).toEqual(['Fall 2026 (Current)', 'Summer 2026'])
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  it('stays empty and loads nothing when no intake is current', async () => {
    s.intakes = [{ intakeGuid: 'a', intakeCode: 1, description: 'A', currentIntake: false, currentAdmissionIntake: true }]
    renderUi(<Page />)
    await waitFor(() => expect(shownIn('Academic Intake')).toBe('No current intake'))
    expect(s.get).toHaveBeenCalledTimes(1)
  })

  it('programme first, and each change clears what follows it', async () => {
    const user = await open()
    await pickOptionFor(user, 'Programme', 'Prog One')
    expect(await options(user, 'Semester')).toEqual(['Sem 1', 'Sem 2'])
    await pickOptionFor(user, 'Semester', 'Sem 1')
    expect(await options(user, 'Course Unit')).toEqual(['A1 - A1 name', 'C3 - C3 name'])
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    await pickOptionFor(user, 'Semester', 'Sem 2')
    expect(shownIn('Course Unit')).toBe('— Select Course Unit —')
    await pickOptionFor(user, 'Programme', 'Prog Two')
    expect(shownIn('Semester')).toBe('— Select Semester —')
    await pickOptionFor(user, 'Academic Intake', 'Summer 2026')
    expect(shownIn('Programme')).toBe('— Select Programme —')
  })

  it('unit first: lists each unit once and fills its first row, programme still editable', async () => {
    const user = await open()
    expect(await options(user, 'Course Unit')).toEqual(['A1 - A1 name', 'B2 - B2 name', 'C3 - C3 name'])
    await pickOptionFor(user, 'Course Unit', 'C3 - C3 name')
    expect([shownIn('Programme'), shownIn('Semester')]).toEqual(['Prog One', 'Sem 1'])
    expect(await options(user, 'Programme')).toEqual(['Prog One', 'Prog Two'])
  })

  it('says so when nothing is scheduled', async () => {
    s.units = {}
    renderUi(<Page />)
    await waitFor(() => expect(shownIn('Course Unit')).toBe('No scheduled exams'))
  })
})

describe('buttons', () => {
  it('QP Print asks before a reprint, then downloads', async () => {
    s.post.mockResolvedValueOnce({ data: { outcome: 'ConfirmationRequired' }, message: 'Already printed?' })
    const user = await open('A1')
    await user.click(btn('QP Print'))
    expect(await screen.findByText('Already printed?')).toBeInTheDocument()
    expect(s.blob).not.toHaveBeenCalled()
    await user.click(btn('Continue'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toContain('/ue-question-print/practical/pdf?'))
    const body = { programGuid: 'p-One', semesterGuid: 's-One-1', courseUnitGuid: 'u-A1', intakeGuid: 'cur' }
    expect(s.post.mock.calls).toEqual([false, true].map(confirm => ['/api/v1/assessment/ue-question-print/practical', { ...body, confirm }]))
  })

  it('shows the not-scheduled message and downloads nothing', async () => {
    s.post.mockResolvedValue({ data: { outcome: 'ExamRuleNotSet' }, message: 'University Exam not yet Scheduled!!' })
    const user = await open('A1')
    await user.click(btn('QP Print in MS Word'))
    expect(await screen.findByText('University Exam not yet Scheduled!!')).toBeInTheDocument()
    expect(s.blob).not.toHaveBeenCalled()
  })

  it('QP Delete asks first, then sends confirm=true', async () => {
    s.del.mockResolvedValueOnce({ data: false, message: 'Delete the set?' }).mockResolvedValueOnce({ data: true, message: 'Gone' })
    const user = await open('A1')
    await user.click(btn('QP Delete'))
    await screen.findByText('Delete the set?')
    await user.click(btn('Continue'))
    expect(await screen.findByText('Gone')).toBeInTheDocument()
    expect(s.del.mock.calls.map(c => /confirm=(\w+)/.exec(c[0])![1])).toEqual(['false', 'true'])
  })

  it('once the exam has started: no print or delete, downloads still work', async () => {
    const user = await open('B2')
    expect(btn('QP Delete')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'QP Print' })).toBeNull()
    await user.click(btn('QP Word'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toContain('/practical/word?'))
    expect(s.post).not.toHaveBeenCalled()
  })

  it('follows the page permissions for the booklet, registers and delete', async () => {
    s.permissions = { get: true, print: true }
    await open('A1')
    expect(btn('Booklet')).toBeDisabled()
    expect(btn('Attendance')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'QP Delete' })).toBeNull()
  })

  it('prints the booklet and downloads the registers; shows the backend’s refusal', async () => {
    s.post.mockResolvedValue({ data: { confirmationRequired: false }, message: 'Booklet printed.' })
    const user = await open('A1')
    await user.click(btn('Booklet'))
    expect(await screen.findByText('Booklet printed.')).toBeInTheDocument()
    expect(s.post.mock.calls[0][0]).toBe('/api/v1/assessment/ue-booklet')
    for (const name of ['Attendance', 'Cover Letter', 'Consolidated Mark Sheet']) await user.click(btn(name))
    await waitFor(() => expect(s.blob).toHaveBeenCalledTimes(4))
    expect(s.blob.mock.calls.map(c => c[0].split('?')[0].replace('/api/v1/assessment/', ''))).toEqual([
      'ue-booklet/pdf', 'ue-booklet/attendance/pdf', 'ue-booklet/cover/pdf', 'consolidated-mark-sheet/pdf',
    ])
    s.post.mockRejectedValue(new Error('The exam has already started. Printing is no longer allowed.'))
    await user.click(btn('Booklet'))
    expect(await screen.findByText('The exam has already started. Printing is no longer allowed.')).toBeInTheDocument()
  })

  it('previous intake: the booklet is not printed, only downloaded', async () => {
    const user = await open()
    await pickOptionFor(user, 'Academic Intake', 'Summer 2026')
    await ready()
    await pickOptionFor(user, 'Course Unit', 'A1 - A1 name')
    await user.click(btn('Booklet PDF'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toMatch(/ue-booklet\/pdf\?.*intakeGuid=PREV/))
    expect(s.post).not.toHaveBeenCalled()
  })
})
