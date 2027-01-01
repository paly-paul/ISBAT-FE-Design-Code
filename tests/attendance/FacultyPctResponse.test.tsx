// Faculty Attendance % against the response the API really sends. The backend
// renamed conductedPct to attendancePct on 2026-12-30, which crashed the page.
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldOf, pickOptionFor, renderUi } from '../helpers/ui'

const api = vi.hoisted(() => ({ row: {} as Record<string, unknown> }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/attendance/reports/faculty-pct',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks/users/useActionGuard', () => ({ useActionGuard: () => (_a: string, run: () => void) => run() }))
vi.mock('@/lib/api/client', async o => ({
  ...(await o<typeof import('@/lib/api/client')>()),
  apiGet: vi.fn(async (url: string) => {
    if (url.includes('/intakes/dropdown')) return [{ intakeGuid: 'in1', intakeCode: 20262, description: 'Fall 2026', currentIntake: true }]
    if (url.includes('/faculty-pct/preview')) return { items: [api.row], totalCount: 1, pageNumber: 1, pageSize: 15 }
    return []
  }),
}))

import FacultyPctPage from '@/app/attendance/reports/faculty-pct/page'

const ROW = { lecturerEmployeeGuid: 'lec1', courseUnitGuid: 'cu1', courseUnitCode: 'CS101', courseUnitName: 'Intro', totalScheduled: 20, totalConducted: 18, totalSkipped: 2 }

async function load() {
  const { user } = renderUi(<FacultyPctPage />)
  await waitFor(() => expect(within(fieldOf('Intake')).getByRole('button')).toBeEnabled())
  await pickOptionFor(user, 'Intake', 'Fall 2026 (20262)')
  await waitFor(() => expect(within(fieldOf('Term')).getAllByRole('button')[0]).toBeEnabled())
  await pickOptionFor(user, 'Term', 'Term 1')
  await user.click(screen.getByRole('button', { name: /Load Report/ }))
  await screen.findByText('CS101')
}

describe('Faculty Attendance % response', () => {
  beforeEach(() => { api.row = { ...ROW } })

  it('shows attendancePct under Attendance %', async () => {
    api.row = { ...ROW, attendancePct: 84.5 }
    await load()
    expect(screen.getByText('Attendance %')).toBeInTheDocument()
    expect(screen.getByText('84.5%')).toBeInTheDocument()
  })

  it('shows a dash, not a crash, for a row without a percentage', async () => {
    await load()
    expect(screen.getByLabelText('Not applicable')).toBeInTheDocument()
  })
})
