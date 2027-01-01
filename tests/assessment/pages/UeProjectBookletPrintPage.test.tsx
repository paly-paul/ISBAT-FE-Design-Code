// University Exam Project Booklet Print: the three dropdowns come from one list
// of Project units with a scheduled exam; Print is for the current intake before
// the exam starts, and the downloads always stay available.
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor, renderUi, shownIn } from '../../helpers/ui'

const s = vi.hoisted(() => ({
  permissions: {} as Record<string, boolean>,
  intakes: [] as unknown[],
  units: {} as Record<string, unknown[]>,
  get: vi.fn(), post: vi.fn(), blob: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/assessment/university-exam-project-booklet-print',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks/users/useMenu', () => ({
  useMenu: () => ({
    isLoading: false, isError: false,
    data: { menu: [{ name: 'Assessment', children: [{ name: 'P', url: '/assessment/university-exam-project-booklet-print', permissions: s.permissions, children: [] }] }] },
  }),
}))
vi.mock('@/components/HelpPanel', () => ({ PageHelpButton: () => null }))
vi.mock('@/lib/api/client', async o => ({
  ...(await o<typeof import('@/lib/api/client')>()),
  apiGet: s.get, apiPostWithMessage: s.post, apiGetBlob: s.blob,
}))

import Page from '@/app/assessment/university-exam-project-booklet-print/page'

const UNIT = 'Course Unit (Project)'
const DOWNLOADS = ['Booklet PDF', 'Attendance', 'Cover Letter', 'Mark Sheet']
const row = (unit: string, prog: string, sem: string, examDate = '2099-01-01T00:00:00') => ({
  courseUnitGuid: `u-${unit}`, unitCode: unit, unitName: `${unit} name`, programGuid: `p-${prog}`, programName: `Prog ${prog}`,
  semesterGuid: `s-${prog}-${sem}`, semesterName: `Sem ${sem}`, universityExamGuid: 'x', examDate, startTime: null, endTime: null,
})
const btn = (name: string) => screen.getByRole('button', { name })
const ready = () => waitFor(() => expect(within(fieldOf(UNIT)).getAllByRole('button')[0]).toBeEnabled())
const options = async (user: ReturnType<typeof renderUi>['user'], label: string) => {
  await user.click(within(fieldOf(label)).getAllByRole('button')[0])
  const found = [...document.querySelectorAll('.ss-drop .col-filter-opt')].map(e => e.textContent)
  await user.keyboard('{Escape}')
  return found
}
const open = async (unit?: string) => {
  const { user } = renderUi(<Page />)
  await ready()
  if (unit) await pickOptionFor(user, UNIT, `${unit} - ${unit} name`)
  return user
}

beforeEach(() => {
  vi.clearAllMocks()
  window.URL.createObjectURL = vi.fn(() => 'blob:x')
  window.URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn()
  s.permissions = { get: true, print: true, getattendancesheet: true, getcoverletter: true, getconsolidatedmarksheet: true }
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
    const m = url.match(/ue-project-booklet\/scheduled-units\?intakeGuid=(\w+)/)
    if (m) return s.units[m[1]] ?? []
    throw new Error(`unexpected ${url}`)
  })
  s.post.mockResolvedValue({ data: { confirmationRequired: false }, message: 'Booklet printed.' })
  s.blob.mockResolvedValue({ blob: new Blob(['x']), filename: null })
})

describe('dropdowns', () => {
  it('offers the current and previous intake only', async () => {
    const user = await open()
    expect(shownIn('Academic Intake')).toBe('Fall 2026 (Current)')
    expect(await options(user, 'Academic Intake')).toEqual(['Fall 2026 (Current)', 'Summer 2026'])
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
    expect(await options(user, UNIT)).toEqual(['A1 - A1 name', 'C3 - C3 name'])
    await pickOptionFor(user, UNIT, 'A1 - A1 name')
    await pickOptionFor(user, 'Semester', 'Sem 2')
    expect(shownIn(UNIT)).toBe('— Select Project Unit —')
    await pickOptionFor(user, 'Programme', 'Prog Two')
    expect(shownIn('Semester')).toBe('— Select Semester —')
    await pickOptionFor(user, 'Academic Intake', 'Summer 2026')
    expect(shownIn('Programme')).toBe('— Select Programme —')
    await user.click(btn('Cancel'))
    expect(shownIn('Academic Intake')).toBe('Fall 2026 (Current)')
  })

  it('unit first: lists each unit once and fills its first row, programme still editable', async () => {
    const user = await open()
    expect(await options(user, UNIT)).toEqual(['A1 - A1 name', 'B2 - B2 name', 'C3 - C3 name'])
    await pickOptionFor(user, UNIT, 'C3 - C3 name')
    expect([shownIn('Programme'), shownIn('Semester')]).toEqual(['Prog One', 'Sem 1'])
    expect(await options(user, 'Programme')).toEqual(['Prog One', 'Prog Two'])
  })

  it('says so when nothing is scheduled', async () => {
    s.units = {}
    renderUi(<Page />)
    await waitFor(() => expect(shownIn(UNIT)).toBe('No scheduled exams'))
  })
})

describe('buttons', () => {
  it('Print asks before a reprint, then downloads the booklet', async () => {
    s.post.mockResolvedValueOnce({ data: { confirmationRequired: true, wasReprint: true }, message: 'Already printed?' })
    const user = await open('A1')
    await user.click(btn('Print Booklet'))
    await screen.findByText('Already printed?')
    expect(s.blob).not.toHaveBeenCalled()
    await user.click(btn('Yes, reprint'))
    expect(await screen.findByText('Booklet printed.')).toBeInTheDocument()
    const body = { programGuid: 'p-One', semesterGuid: 's-One-1', courseUnitGuid: 'u-A1', intakeGuid: 'cur' }
    expect(s.post.mock.calls).toEqual([false, true].map(confirm => ['/api/v1/assessment/ue-booklet', { ...body, confirm }]))
    expect(s.blob.mock.calls[0][0]).toContain('/ue-booklet/pdf?')
  })

  it('shows the backend’s refusal', async () => {
    s.post.mockRejectedValue(new Error('No eligible students found for this program/semester/unit.'))
    const user = await open('A1')
    await user.click(btn('Print Booklet'))
    expect(await screen.findByText('No eligible students found for this program/semester/unit.')).toBeInTheDocument()
  })

  it('once the exam has started: no print, downloads still work', async () => {
    const user = await open('B2')
    expect(btn('Print Booklet')).toBeDisabled()
    for (const name of DOWNLOADS) expect(btn(name)).toBeEnabled()
    await user.click(btn('Attendance'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toContain('/ue-booklet/attendance/pdf?'))
  })

  it('previous intake: no print, downloads still work', async () => {
    const user = await open()
    await pickOptionFor(user, 'Academic Intake', 'Summer 2026')
    await ready()
    await pickOptionFor(user, UNIT, 'A1 - A1 name')
    expect(btn('Print Booklet')).toBeDisabled()
    for (const name of DOWNLOADS) expect(btn(name)).toBeEnabled()
    await user.click(btn('Mark Sheet'))
    await waitFor(() => expect(s.blob.mock.calls[0][0]).toMatch(/consolidated-mark-sheet\/pdf\?.*intakeGuid=PREV/))
  })
})
