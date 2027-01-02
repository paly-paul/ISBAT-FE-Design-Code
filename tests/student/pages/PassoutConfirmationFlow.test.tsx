// Passout Confirmation with its real data hooks: confirming drops the student's
// details, which used to take the success message down with them.
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { renderUi } from '../../helpers/ui'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/hooks/users/usePagePermissions', () => ({ usePagePermissions: () => ({ approve: true }) }))
vi.mock('@/lib/api/student/passoutConfirmation', () => ({ getPassoutCandidates: vi.fn(), getPassoutCandidateDetail: vi.fn(), confirmPassout: vi.fn() }))

import * as api from '@/lib/api/student/passoutConfirmation'
import PassoutConfirmationPage from '@/app/student/passout-confirmation/page'

const NADIA = { studentGuid: 'p1', studentName: 'Nadia Grace', studentRegNo: '2025011', programName: 'PCSE Cert', programGroup: 'PCSE' }
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.getPassoutCandidates).mockResolvedValueOnce({ items: [NADIA], totalCount: 1 } as never).mockImplementation(async () => { await new Promise(r => setTimeout(r, 5)); return { items: [], totalCount: 0 } as never })
  vi.mocked(api.getPassoutCandidateDetail).mockResolvedValueOnce(NADIA as never).mockRejectedValue(new Error('Down'))
  vi.mocked(api.confirmPassout).mockResolvedValue(NADIA)
})

it.each(['', 'Finished'])('keeps the success message over the refreshed list (remarks: "%s")', async remarks => {
  const { user } = renderUi(<PassoutConfirmationPage />)
  await user.click(await screen.findByRole('button', { name: /Review/ }))
  await screen.findByRole('button', { name: /Confirm Passout/ })
  if (remarks) await user.type(screen.getByRole('textbox'), remarks)
  await user.click(screen.getByRole('button', { name: /Confirm Passout/ }))
  await user.click(screen.getByRole('button', { name: /Confirm & Passout/ }))
  expect(await screen.findByText('No Passout candidates')).toBeInTheDocument()
  expect(screen.getByText('Passout Confirmed')).toBeInTheDocument()
  await waitFor(() => expect(api.getPassoutCandidates).toHaveBeenCalledTimes(2))
  expect(api.getPassoutCandidateDetail).toHaveBeenCalledTimes(1)
  expect(screen.queryByText("Couldn't Load Candidate")).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Continue/ }))
  expect(screen.queryByText('Passout Confirmed')).not.toBeInTheDocument()
  expect(screen.queryByText('Discard changes?')).not.toBeInTheDocument()
})
