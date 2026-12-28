// Enquiry Followup Master / Enquiry Followup: part 2 — Log Follow-up form
// (docs/admission-unit-tests/1-enquiry).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { fakeMutation, fieldOf, pickOptionFor, renderUi } from '../../helpers/ui'
import { AuthError } from '@/lib/api/client'

const profile = { data: { employeeGuid: 'adv-1' } as { employeeGuid: string } | undefined, isLoading: false }
vi.mock('@/hooks/users/useMyProfile', () => ({ useMyProfile: () => profile }))
vi.mock('@/hooks/config/useFollowUpStatuses', () => ({
  useFollowUpStatusesDropdown: () => ({ data: [{ followUpStatusGuid: 'fs1', followUpStatusName: 'Call Back' }] }),
}))
vi.mock('@/hooks/admission/useFollowUpModes', () => ({
  useFollowUpModesDropdown: () => ({ data: [{ followUpModeGuid: 'fm1', followUpModeName: 'Phone' }] }),
}))
vi.mock('@/hooks/config/useEnquiryStatuses', () => ({
  useEnquiryStatusesDropdown: () => ({ data: [{ enquiryStatusGuid: 'es1', enquiryStatusName: 'Interested' }] }),
}))
vi.mock('@/hooks/admission/useInterestLevels', () => ({
  useInterestLevelsDropdown: () => ({ data: [{ interestLevelGuid: 'il1', interestLevelName: 'High' }] }),
}))

const enquiryCalls: [string, boolean][] = []
const enquiries: { data: unknown; isLoading: boolean; isError: boolean } = { data: undefined, isLoading: false, isError: false }
vi.mock('@/hooks/admission/useEnquiries', () => ({
  useEnquiryDropdown: (search: string, enabled: boolean) => { enquiryCalls.push([search, enabled]); return enabled ? enquiries : { data: undefined, isLoading: false, isError: false } },
}))

import { NewFollowUpLogModal } from '@/components/modals/admission/NewFollowUpLogModal'

const ENQ = '351de06e-11db-4a01-9634-11d647348b7d'
const row = { enquiryGuid: ENQ, enquiryCode: 'EQ20261/7', studentName: 'Atim Connie' }

// Pin "today" so the read-only date and the date rules are predictable.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-08T09:00:00Z'))
  profile.data = { employeeGuid: 'adv-1' }
  profile.isLoading = false
  enquiryCalls.length = 0
  Object.assign(enquiries, { data: [{ enquiryGuid: ENQ, enquiryCode: 'EQ20261/7', studentName: 'Atim Connie' }], isLoading: false, isError: false })
})
afterEach(() => vi.useRealTimers())

function open(initialData: typeof row | null = row) {
  const create = fakeMutation()
  const onClose = vi.fn()
  const r = renderUi(<NewFollowUpLogModal isOpen onClose={onClose} showToast={vi.fn()} createFollowUp={create} initialData={initialData} />)
  return { ...r, create, onClose }
}

async function fillRequired(user: Awaited<ReturnType<typeof open>>['user']) {
  await pickOptionFor(user, 'Follow-up Status', 'Call Back')
  await pickOptionFor(user, 'Follow-up Mode', 'Phone')
  await pickOptionFor(user, 'Enquiry Status', 'Interested')
  await user.type(screen.getByPlaceholderText(/Called student/), '  Spoke to the parent  ')
}

describe('Log Follow-up form (NewFollowUpLogModal)', () => {
  it('locks the enquiry when opened from a row', () => {
    open()
    const enquiry = screen.getByDisplayValue('EQ20261/7 — Atim Connie')
    expect(enquiry).toHaveAttribute('readonly')
    expect(enquiry).toHaveAttribute('title', 'Enquiry cannot be changed')
  })

  it('shows today as the read-only follow-up date', () => {
    open()
    expect(screen.getByDisplayValue('08 Dec 2026')).toHaveAttribute('readonly')
  })

  it('uses today’s UTC date, the date the server checks, even when it is already tomorrow in Kampala', () => {
    vi.setSystemTime(new Date('2026-12-08T22:30:00Z')) // 01:30 on 9 Dec in Kampala (UTC+3)
    open()
    expect(screen.getByDisplayValue('08 Dec 2026')).toHaveAttribute('readonly')
  })

  it('lists every required-field message when nothing is picked', async () => {
    const { user, create } = open()
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(screen.getByText('Please select a Follow-up Status')).toBeInTheDocument()
    expect(screen.getByText('Please select a Follow-up Mode')).toBeInTheDocument()
    expect(screen.getByText('Please select an Enquiry Status')).toBeInTheDocument()
    expect(screen.getByText('Remarks are required')).toBeInTheDocument()
    expect(create.mutate).not.toHaveBeenCalled()
  })

  it('asks for a valid enquiry when there is none', async () => {
    const { user } = open(null)
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(screen.getByText('Please select a valid Enquiry')).toBeInTheDocument()
  })

  it('treats Interest Level as optional', async () => {
    const { user, create } = open()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(create.mutate).toHaveBeenCalledTimes(1)
    expect(create.mutate.mock.calls[0][0]).toMatchObject({ interestLevelGuid: null })
  })

  it('saves with today’s date, the trimmed remarks and the signed-in advisor', async () => {
    const { user, create } = open()
    await fillRequired(user)
    await pickOptionFor(user, 'Interest Level', 'High')
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(create.mutate.mock.calls[0][0]).toEqual({
      enquiryGuid: ENQ, advisorGuid: 'adv-1', followUpDate: '2026-12-08T00:00:00', followUpStatusGuid: 'fs1',
      followUpModeGuid: 'fm1', enquiryStatusGuid: 'es1', interestLevelGuid: 'il1', nextFollowDate: null, remarks: 'Spoke to the parent',
    })
    expect(screen.getByText('Follow-up Logged!')).toBeInTheDocument()
  })

  it('fails with the advisor message when the account has no employee record', async () => {
    profile.data = undefined
    const { user, create } = open()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(screen.getByText("Couldn't Log Follow-up")).toBeInTheDocument()
    expect(screen.getByText('Advisor identity could not be resolved from your account.')).toBeInTheDocument()
    expect(create.mutate).not.toHaveBeenCalled()
  })

  it('explains a day change when the server says the date must be today', async () => {
    const { user, create } = open()
    create.failWith("Follow-up date must be today's date.")
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(screen.getByText('The day changed while this form was open. Close it, reopen, and save again.')).toBeInTheDocument()
  })

  it('puts a field-specific server error under that field', async () => {
    const { user, create } = open()
    create.mutate.mockImplementation((_v, opts) => opts?.onError?.(new AuthError('not_found', 'Follow-up mode not found.')))
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(screen.getByText('Follow-up mode not found.')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't Log Follow-up")).not.toBeInTheDocument()
  })

  it('shows any other server error in the failure pop-up', async () => {
    const { user, create } = open()
    create.failWith('Server unavailable')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(screen.getByText("Couldn't Log Follow-up")).toBeInTheDocument()
    expect(screen.getByText('Server unavailable')).toBeInTheDocument()
  })

  it('refuses a next follow-up date before today, naming today', async () => {
    const { user } = open()
    await user.type(within(fieldOf('Next Follow-up Date')).getByPlaceholderText('dd/mm/yyyy'), '07122026')
    expect(screen.getByText('Next follow-up date can’t be before the follow-up date (08 Dec 2026)')).toBeInTheDocument()
  })

  it('accepts today as the next follow-up date', async () => {
    const { user, create } = open()
    await fillRequired(user)
    await user.type(within(fieldOf('Next Follow-up Date')).getByPlaceholderText('dd/mm/yyyy'), '08122026')
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(create.mutate.mock.calls[0][0]).toMatchObject({ nextFollowDate: '2026-12-08T00:00:00' })
  })

  it('stops the remarks at 300 characters', async () => {
    const { user } = open()
    const box = screen.getByPlaceholderText(/Called student/)
    await user.click(box)
    await user.paste('r'.repeat(320))
    expect(box).toHaveValue('r'.repeat(300))
  })

  it('shows a live remarks count out of 300', async () => {
    const { user } = open()
    expect(screen.getByText('(0/300)')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/Called student/), 'abc')
    expect(screen.getByText('(3/300)')).toBeInTheDocument()
  })

  it('disables Save while saving or while the profile loads', () => {
    profile.isLoading = true
    open()
    expect(screen.getByRole('button', { name: /Save Follow-up/ })).toBeDisabled()
  })

  it('closes on Cancel without saving, and stays open on a background click', async () => {
    const { user, create, onClose } = open()
    await user.click(document.querySelector('.modal-overlay') as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(create.mutate).not.toHaveBeenCalled()
  })
})

describe('Log Follow-up form: finding the enquiry (Add Follow-up)', () => {
  type User = ReturnType<typeof open>['user']
  const drop = () => within(document.querySelector('.ss-drop') as HTMLElement)
  const asked = () => enquiryCalls.filter(([, enabled]) => enabled).map(([search]) => search)
  async function search(user: User, term: string) {
    await user.click(within(fieldOf('Enquiry')).getAllByRole('button')[0])
    await user.type(drop().getByPlaceholderText('Search…'), term)
  }

  it('waits for 3 characters', async () => {
    const { user } = open(null)
    await search(user, 'EQ')
    expect(drop().getByText('Type at least 3 characters to search')).toBeInTheDocument()
    await new Promise(r => setTimeout(r, 450))
    expect(asked()).toEqual([])
  })

  it('searches once typing pauses, not on every letter', async () => {
    const { user } = open(null)
    await search(user, 'Atim')
    expect(drop().getByText(/Loading results/)).toBeInTheDocument()
    expect(await drop().findByTitle('EQ20261/7 — Atim Connie')).toBeInTheDocument()
    expect([...new Set(asked())]).toEqual(['Atim'])
  })

  it('saves the follow-up against the enquiry picked', async () => {
    const { user, create } = open(null)
    await search(user, 'Atim')
    await user.click(await drop().findByTitle('EQ20261/7 — Atim Connie'))
    expect(fieldOf('Enquiry')).toHaveTextContent('EQ20261/7 — Atim Connie')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: /Save Follow-up/ }))
    expect(create.mutate.mock.calls[0][0]).toMatchObject({ enquiryGuid: ENQ })
    expect(screen.getByText('Follow-up Logged!')).toBeInTheDocument()
  })

  it('says so when nothing matches, or when the search fails', async () => {
    enquiries.data = []
    const { user } = open(null)
    await search(user, 'zzz')
    expect(await drop().findByText('No matches')).toBeInTheDocument()
    Object.assign(enquiries, { data: undefined, isError: true })
    await user.type(drop().getByPlaceholderText('Search…'), 'z')
    expect(await drop().findByText('Could not load enquiries')).toBeInTheDocument()
  })

  it('lists only the first 100 matches', async () => {
    enquiries.data = Array.from({ length: 130 }, (_, i) => ({ enquiryGuid: `g${i}`, enquiryCode: `EQ20261/${i}`, studentName: 'Atim' }))
    const { user } = open(null)
    await search(user, 'EQ2')
    await waitFor(() => expect(drop().getAllByTitle(/^EQ20261/)).toHaveLength(100))
  })

  it('doesn’t search when opened from a row', async () => {
    open()
    await new Promise(r => setTimeout(r, 450))
    expect(asked()).toEqual([])
  })
})
